import { vi } from "vitest";
import type { Mock } from "vitest";
import { ConfigService } from "@nestjs/config";
import * as crypto from "crypto";
import { CredentialCryptoService } from "./credential-crypto.service.ts";
import {
  CredentialKeyRotation,
  CredentialRotationRepository,
} from "./credential-key-rotation.ts";
import {
  parseRotationCliOptions,
  resolveRotationCliConfig,
} from "../../../scripts/rotate-credential-key.ts";

const KEY_V1_HEX = "11".repeat(32);
const KEY_V2_HEX = "22".repeat(32);
const LEGACY_JWT_SECRET = "legacy-jwt-secret-for-rotation-tests";

function makeCrypto(
  values: Record<string, unknown> = {},
): CredentialCryptoService {
  const defaults: Record<string, unknown> = {
    "credentials.encryptionKey": KEY_V2_HEX,
    "credentials.encryptionKeys": `1:${KEY_V1_HEX}`,
    "credentials.activeVersion": 2,
    "credentials.legacyJwtSecret": LEGACY_JWT_SECRET,
  };
  const merged = { ...defaults, ...values };
  return new CredentialCryptoService({
    get: (key: string) => merged[key],
  } as unknown as ConfigService);
}

function buildLegacyPayload(plain: string, jwtSecret: string): string {
  const key = crypto.createHash("sha256").update(jwtSecret).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plain, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ciphertext]).toString("base64");
}

interface StoredRow {
  id: string;
  encryptedValue: string;
  encryptionKeyVersion: number;
}

function makeRepo(rows: StoredRow[]): {
  repo: CredentialRotationRepository;
  find: Mock;
  update: Mock;
  rows: StoredRow[];
} {
  const store = rows.map((row) => ({ ...row }));
  const find = vi.fn(
    (options: { take: number; where?: { id?: { value?: string } } }) => {
      const sorted = [...store].sort((a, b) => a.id.localeCompare(b.id));
      const lastId = options.where?.id?.value;
      const start = lastId ? sorted.findIndex((row) => row.id > lastId) : 0;
      if (start === -1) return Promise.resolve([]);
      return Promise.resolve(sorted.slice(start, start + options.take));
    },
  );
  const update = vi.fn(
    (
      criteria: { id: string },
      partial: Partial<
        Pick<StoredRow, "encryptedValue" | "encryptionKeyVersion">
      >,
    ) => {
      const row = store.find((item) => item.id === criteria.id);
      if (row) Object.assign(row, partial);
      return Promise.resolve({ affected: 1 });
    },
  );
  return {
    repo: { find, update } as unknown as CredentialRotationRepository,
    find,
    update,
    rows: store,
  };
}

describe("CredentialKeyRotation", () => {
  afterEach(() => vi.clearAllMocks());

  it("migrates legacy and old-version rows to the active key", async () => {
    const cryptoService = makeCrypto();
    const legacy = buildLegacyPayload('{"token":"legacy"}', LEGACY_JWT_SECRET);
    const old = cryptoService.encrypt('{"token":"v1"}', 1);
    const active = cryptoService.encrypt('{"token":"v2"}');
    const { repo, update, rows } = makeRepo([
      { id: "a", encryptedValue: legacy, encryptionKeyVersion: 0 },
      { id: "b", encryptedValue: old.encryptedValue, encryptionKeyVersion: 1 },
      {
        id: "c",
        encryptedValue: active.encryptedValue,
        encryptionKeyVersion: 2,
      },
    ]);

    const rotation = new CredentialKeyRotation(repo, cryptoService);
    const summary = await rotation.rotate();

    expect(summary.scanned).toBe(3);
    expect(summary.rotated).toBe(2);
    expect(summary.skipped).toBe(1);
    expect(summary.failed).toBe(0);
    expect(update).toHaveBeenCalledTimes(2);
    expect(rows[0].encryptionKeyVersion).toBe(2);
    expect(rows[0].encryptedValue.startsWith("v2:")).toBe(true);
    expect(cryptoService.decrypt(rows[0].encryptedValue, 2)).toBe(
      '{"token":"legacy"}',
    );
    expect(cryptoService.decrypt(rows[1].encryptedValue, 2)).toBe(
      '{"token":"v1"}',
    );
    expect(rows[2].encryptedValue).toBe(active.encryptedValue);
  });

  it("handles an empty credential table", async () => {
    const cryptoService = makeCrypto();
    const { repo, update } = makeRepo([]);
    const rotation = new CredentialKeyRotation(repo, cryptoService);

    const summary = await rotation.rotate();

    expect(summary.scanned).toBe(0);
    expect(summary.rotated).toBe(0);
    expect(summary.failed).toBe(0);
    expect(update).not.toHaveBeenCalled();
  });

  it("supports dry-run without writing changes", async () => {
    const cryptoService = makeCrypto();
    const legacy = buildLegacyPayload('{"token":"legacy"}', LEGACY_JWT_SECRET);
    const { repo, update, rows } = makeRepo([
      { id: "a", encryptedValue: legacy, encryptionKeyVersion: 0 },
    ]);

    const rotation = new CredentialKeyRotation(repo, cryptoService);
    const summary = await rotation.rotate({ dryRun: true });

    expect(summary.dryRun).toBe(true);
    expect(summary.scanned).toBe(1);
    expect(summary.rotated).toBe(1);
    expect(update).not.toHaveBeenCalled();
    expect(rows[0].encryptionKeyVersion).toBe(0);
    expect(rows[0].encryptedValue).toBe(legacy);
  });

  it("is idempotent on repeated runs", async () => {
    const cryptoService = makeCrypto();
    const legacy = buildLegacyPayload('{"token":"legacy"}', LEGACY_JWT_SECRET);
    const { repo, update, rows } = makeRepo([
      { id: "a", encryptedValue: legacy, encryptionKeyVersion: 0 },
    ]);
    const rotation = new CredentialKeyRotation(repo, cryptoService);

    const first = await rotation.rotate();
    expect(first.rotated).toBe(1);
    expect(update).toHaveBeenCalledTimes(1);

    const rotatedValue = rows[0].encryptedValue;
    const second = await rotation.rotate();
    expect(second.rotated).toBe(0);
    expect(second.skipped).toBe(1);
    expect(second.failed).toBe(0);
    expect(update).toHaveBeenCalledTimes(1);
    expect(rows[0].encryptedValue).toBe(rotatedValue);
  });

  it("processes rows in multiple batches", async () => {
    const cryptoService = makeCrypto();
    const rows = ["a", "b", "c", "d", "e"].map((id) => ({
      id,
      encryptedValue: cryptoService.encrypt(`secret-${id}`, 1).encryptedValue,
      encryptionKeyVersion: 1,
    }));
    const { repo, find, update, rows: store } = makeRepo(rows);
    const rotation = new CredentialKeyRotation(repo, cryptoService);

    const summary = await rotation.rotate({ batchSize: 2 });

    expect(summary.scanned).toBe(5);
    expect(summary.rotated).toBe(5);
    expect(summary.failed).toBe(0);
    expect(find).toHaveBeenCalledTimes(3);
    expect(update).toHaveBeenCalledTimes(5);
    expect(store.every((row) => row.encryptionKeyVersion === 2)).toBe(true);
  });

  it("records failures for undecryptable rows and continues processing", async () => {
    const cryptoService = makeCrypto();
    const good = cryptoService.encrypt('{"token":"good"}', 1);
    const { repo, update, rows } = makeRepo([
      {
        id: "a",
        encryptedValue: "v1:not-valid-base64!!",
        encryptionKeyVersion: 1,
      },
      { id: "b", encryptedValue: good.encryptedValue, encryptionKeyVersion: 1 },
    ]);
    const rotation = new CredentialKeyRotation(repo, cryptoService);

    const summary = await rotation.rotate();

    expect(summary.scanned).toBe(2);
    expect(summary.rotated).toBe(1);
    expect(summary.failed).toBe(1);
    expect(summary.errors[0].credentialId).toBe("a");
    expect(summary.errors[0].error).toMatch(/Malformed|Failed/);
    expect(update).toHaveBeenCalledTimes(1);
    expect(rows[1].encryptionKeyVersion).toBe(2);
  });

  it("fails rows whose legacy payload has no configured legacy secret", async () => {
    const cryptoService = makeCrypto({
      "credentials.legacyJwtSecret": "",
    });
    const legacy = buildLegacyPayload("legacy", LEGACY_JWT_SECRET);
    const { repo, update } = makeRepo([
      { id: "a", encryptedValue: legacy, encryptionKeyVersion: 0 },
    ]);
    const rotation = new CredentialKeyRotation(repo, cryptoService);

    const summary = await rotation.rotate();

    expect(summary.failed).toBe(1);
    expect(summary.errors[0].error).toContain(
      "CREDENTIAL_LEGACY_JWT_SECRET is not configured",
    );
    expect(update).not.toHaveBeenCalled();
  });

  it("rejects an invalid batch size", async () => {
    const cryptoService = makeCrypto();
    const { repo } = makeRepo([]);
    const rotation = new CredentialKeyRotation(repo, cryptoService);

    await expect(rotation.rotate({ batchSize: 0 })).rejects.toThrow(
      "batchSize must be a positive integer",
    );
  });

  it("validates active rows and reports corrupted active payloads", async () => {
    const cryptoService = makeCrypto();
    const { repo, update } = makeRepo([
      { id: "a", encryptedValue: "v2:AAAA", encryptionKeyVersion: 2 },
    ]);
    const rotation = new CredentialKeyRotation(repo, cryptoService);

    const summary = await rotation.rotate();

    expect(summary.skipped).toBe(0);
    expect(summary.failed).toBe(1);
    expect(update).not.toHaveBeenCalled();
  });
});

describe("rotate-credential-key CLI helpers", () => {
  it("resolves only database and credential key config without unrelated app secrets", () => {
    const resolved = resolveRotationCliConfig({
      NODE_ENV: "production",
      DATABASE_HOST: "db.internal",
      DATABASE_PORT: "5433",
      DATABASE_USER: "farm",
      DATABASE_PASSWORD: "db-password",
      DATABASE_NAME: "farm_prod",
      CREDENTIAL_ENCRYPTION_KEY: KEY_V2_HEX,
      CREDENTIAL_ENCRYPTION_KEYS: `1:${KEY_V1_HEX}`,
      CREDENTIAL_ENCRYPTION_ACTIVE_VERSION: "2",
      CREDENTIAL_LEGACY_JWT_SECRET: LEGACY_JWT_SECRET,
    });

    expect(resolved.database).toEqual({
      host: "db.internal",
      port: 5433,
      username: "farm",
      password: "db-password",
      database: "farm_prod",
    });
    expect(resolved.credentials).toEqual({
      encryptionKey: KEY_V2_HEX,
      encryptionKeys: `1:${KEY_V1_HEX}`,
      activeVersion: 2,
      legacyJwtSecret: LEGACY_JWT_SECRET,
    });
  });

  it("rejects missing credential key and missing production database password", () => {
    expect(() =>
      resolveRotationCliConfig({
        DATABASE_PASSWORD: "db-password",
      }),
    ).toThrow("active version 1");
    expect(() =>
      resolveRotationCliConfig({
        NODE_ENV: "production",
        CREDENTIAL_ENCRYPTION_KEY: KEY_V1_HEX,
      }),
    ).toThrow("DATABASE_PASSWORD is required");
  });

  it("parses dry-run and batch-size flags", () => {
    expect(parseRotationCliOptions([])).toEqual({
      dryRun: false,
      batchSize: 100,
    });
    expect(
      parseRotationCliOptions(["--dry-run", "--batch-size", "25"]),
    ).toEqual({ dryRun: true, batchSize: 25 });
    expect(parseRotationCliOptions(["--batch-size=50"])).toEqual({
      dryRun: false,
      batchSize: 50,
    });
    expect(() => parseRotationCliOptions(["--batch-size=0"])).toThrow(
      "positive integer",
    );
    expect(() => parseRotationCliOptions(["--unknown"])).toThrow(
      "Unknown argument",
    );
  });
});
