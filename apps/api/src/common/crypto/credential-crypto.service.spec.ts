import { vi } from "vitest";
import { ConfigService } from "@nestjs/config";
import * as crypto from "crypto";
import { CredentialCryptoService } from "./credential-crypto.service.ts";
import {
  decodeCredentialEncryptionKey,
  parseCredentialEncryptionKeyMap,
  resolveCredentialEncryptionKeys,
} from "./credential-key-utils.ts";

const KEY_V1_HEX = "11".repeat(32);
const KEY_V2_HEX = "22".repeat(32);
const KEY_V1_BASE64 = Buffer.from(KEY_V1_HEX, "hex").toString("base64");
const KEY_V2_BASE64 = Buffer.from(KEY_V2_HEX, "hex").toString("base64");
const LEGACY_JWT_SECRET = "legacy-jwt-secret-that-was-used-before";

function makeService(values: Record<string, unknown>): CredentialCryptoService {
  const config = {
    get: vi.fn((key: string) => values[key]),
  };
  return new CredentialCryptoService(config as unknown as ConfigService);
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

describe("CredentialCryptoService", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("key parsing and validation", () => {
    it("accepts 64-character hex keys", () => {
      expect(decodeCredentialEncryptionKey(KEY_V1_HEX)).toEqual(
        Buffer.from(KEY_V1_HEX, "hex"),
      );
    });

    it("accepts padded and unpadded base64 keys", () => {
      expect(decodeCredentialEncryptionKey(KEY_V1_BASE64)).toHaveLength(32);
      expect(
        decodeCredentialEncryptionKey(KEY_V1_BASE64.replace(/=$/, "")),
      ).toHaveLength(32);
    });

    it("rejects short, malformed, and non-32-byte keys", () => {
      expect(() => decodeCredentialEncryptionKey("")).toThrow("required");
      expect(() => decodeCredentialEncryptionKey("abcd")).toThrow(
        "32-byte key",
      );
      expect(() => decodeCredentialEncryptionKey("g".repeat(64))).toThrow(
        "32-byte key",
      );
      expect(() =>
        decodeCredentialEncryptionKey(Buffer.alloc(16).toString("base64")),
      ).toThrow("32-byte key");
      expect(() =>
        decodeCredentialEncryptionKey(`${KEY_V1_BASE64.slice(0, -1)}A`),
      ).toThrow("32-byte key");
      expect(() =>
        decodeCredentialEncryptionKey(`${"A".repeat(42)}B=`),
      ).toThrow("32-byte key");
    });

    it("parses comma-separated version:key maps", () => {
      const map = parseCredentialEncryptionKeyMap(
        ` 1:${KEY_V1_HEX}, 2:${KEY_V2_BASE64} `,
      );
      expect(map.get(1)).toEqual(Buffer.from(KEY_V1_HEX, "hex"));
      expect(map.get(2)).toEqual(Buffer.from(KEY_V2_HEX, "hex"));
    });

    it("rejects malformed, duplicate, and invalid-version map entries", () => {
      expect(() => parseCredentialEncryptionKeyMap("not-a-map")).toThrow(
        "version:key",
      );
      expect(() => parseCredentialEncryptionKeyMap(`0:${KEY_V1_HEX}`)).toThrow(
        "positive integer",
      );
      expect(() => parseCredentialEncryptionKeyMap(`x:${KEY_V1_HEX}`)).toThrow(
        "positive integer",
      );
      expect(() =>
        parseCredentialEncryptionKeyMap(`1:${KEY_V1_HEX},1:${KEY_V2_HEX}`),
      ).toThrow("duplicate version");
      expect(() => parseCredentialEncryptionKeyMap("1:short")).toThrow(
        "32-byte key",
      );
      expect(parseCredentialEncryptionKeyMap(` , 1:${KEY_V1_HEX}, `).size).toBe(
        1,
      );
      expect(() =>
        parseCredentialEncryptionKeyMap(`999999999999999999999:${KEY_V1_HEX}`),
      ).toThrow("out of range");
      expect(parseCredentialEncryptionKeyMap("   ").size).toBe(0);
    });

    it("resolves active key from CREDENTIAL_ENCRYPTION_KEY or map", () => {
      const fromSingle = resolveCredentialEncryptionKeys({
        encryptionKey: KEY_V1_HEX,
      });
      expect(fromSingle.activeVersion).toBe(1);
      expect(fromSingle.keys.get(1)).toEqual(Buffer.from(KEY_V1_HEX, "hex"));

      const fromMap = resolveCredentialEncryptionKeys({
        encryptionKeys: `1:${KEY_V1_HEX},2:${KEY_V2_HEX}`,
        activeVersion: 2,
      });
      expect(fromMap.activeVersion).toBe(2);
      expect(fromMap.keys.get(1)).toEqual(Buffer.from(KEY_V1_HEX, "hex"));
      expect(fromMap.keys.get(2)).toEqual(Buffer.from(KEY_V2_HEX, "hex"));
    });

    it("throws when active version has no key or version is invalid", () => {
      expect(() =>
        resolveCredentialEncryptionKeys({ activeVersion: 2 }),
      ).toThrow("active version 2");
      expect(() =>
        resolveCredentialEncryptionKeys({
          encryptionKey: KEY_V1_HEX,
          activeVersion: 0,
        }),
      ).toThrow("positive integer");
      expect(() =>
        resolveCredentialEncryptionKeys({
          encryptionKey: KEY_V1_HEX,
          encryptionKeys: `1:${KEY_V1_HEX},2:${KEY_V2_HEX}`,
          activeVersion: 2,
        }),
      ).toThrow("conflicts");
    });

    it("fails closed in constructor when configured key is invalid", () => {
      expect(() =>
        makeService({ "credentials.encryptionKey": "too-short" }),
      ).toThrow("32-byte key");
      expect(() => makeService({})).toThrow("active version 1");
    });
  });

  describe("encrypt / decrypt", () => {
    it("round-trips a value with the active version prefix", () => {
      const service = makeService({
        "credentials.encryptionKey": KEY_V1_HEX,
      });

      const encrypted = service.encrypt("secret-value");
      expect(encrypted.keyVersion).toBe(1);
      expect(encrypted.encryptedValue).toMatch(/^v1:[A-Za-z0-9+/=]+$/);
      expect(service.decrypt(encrypted.encryptedValue)).toBe("secret-value");
      expect(service.decrypt(encrypted.encryptedValue, 1)).toBe("secret-value");
    });

    it("uses a random IV per encryption", () => {
      const service = makeService({
        "credentials.encryptionKey": KEY_V1_HEX,
      });

      const first = service.encrypt("same-secret");
      const second = service.encrypt("same-secret");
      expect(first.encryptedValue).not.toBe(second.encryptedValue);
    });

    it("supports encrypting with an explicit previous key version", () => {
      const service = makeService({
        "credentials.encryptionKey": KEY_V2_HEX,
        "credentials.encryptionKeys": `1:${KEY_V1_HEX}`,
        "credentials.activeVersion": 2,
      });

      const previous = service.encrypt("old-row", 1);
      expect(previous.keyVersion).toBe(1);
      expect(previous.encryptedValue.startsWith("v1:")).toBe(true);
      expect(service.decrypt(previous.encryptedValue)).toBe("old-row");

      const active = service.encrypt("new-row");
      expect(active.keyVersion).toBe(2);
      expect(active.encryptedValue.startsWith("v2:")).toBe(true);
      expect(service.decrypt(active.encryptedValue)).toBe("new-row");
    });

    it("uses activeVersion from config when CREDENTIAL_ENCRYPTION_KEY supplies it", () => {
      const service = makeService({
        "credentials.encryptionKey": KEY_V2_BASE64,
        "credentials.activeVersion": 2,
      });
      expect(service.activeKeyVersion).toBe(2);
      const encrypted = service.encrypt("value");
      expect(encrypted.encryptedValue.startsWith("v2:")).toBe(true);
      expect(service.decrypt(encrypted.encryptedValue, 2)).toBe("value");
    });

    it("rejects unknown versions and version column mismatches", () => {
      const service = makeService({
        "credentials.encryptionKey": KEY_V2_HEX,
        "credentials.encryptionKeys": `1:${KEY_V1_HEX}`,
        "credentials.activeVersion": 2,
      });
      const encrypted = service.encrypt("value");

      expect(() => service.encrypt("value", 9)).toThrow(
        "No credential encryption key configured for version 9",
      );
      expect(() => service.decrypt("v9:AAAA")).toThrow(
        "No credential encryption key configured for version 9",
      );
      expect(() => service.decrypt(encrypted.encryptedValue, 1)).toThrow(
        "version mismatch",
      );
      expect(() => service.decrypt("v0:AAAA")).toThrow("Malformed");
      expect(service.getPayloadVersion("v0:AAAA")).toBeNull();
    });

    it("handles non-string payloads and string active version config", () => {
      const service = makeService({
        "credentials.encryptionKey": KEY_V2_HEX,
        "credentials.activeVersion": "2",
      });
      expect(service.activeKeyVersion).toBe(2);
      expect(service.getPayloadVersion(123 as unknown as string)).toBeNull();
      expect(service.isActiveVersion(undefined)).toBe(false);
      expect(() => service.decrypt(123 as unknown as string)).toThrow("empty");
    });

    it("rejects tampered, malformed, and too-short payloads", () => {
      const service = makeService({
        "credentials.encryptionKey": KEY_V1_HEX,
      });
      const encrypted = service.encrypt("sensitive");
      const payload = encrypted.encryptedValue.slice(3);
      const buffer = Buffer.from(payload, "base64");
      buffer[buffer.length - 1] ^= 0xff;
      const tampered = `v1:${buffer.toString("base64")}`;

      expect(() => service.decrypt(tampered)).toThrow("Failed to decrypt");
      expect(() => service.decrypt("")).toThrow("empty");
      expect(() => service.decrypt("not base64!!")).toThrow("Malformed");
      expect(() => service.decrypt("v1:not base64!!")).toThrow("Malformed");
      expect(() =>
        service.decrypt(`v1:${Buffer.alloc(4).toString("base64")}`),
      ).toThrow("too short");
      expect(() => service.decrypt("vabc:AAAA")).toThrow("Malformed");
      expect(() => service.decrypt(`v1:${"A".repeat(38)}B=`)).toThrow(
        "Malformed",
      );
    });

    it("does not derive decryption keys from JWT_SECRET changes", () => {
      const first = makeService({
        "credentials.encryptionKey": KEY_V1_HEX,
        "auth.jwtSecret": "first-jwt-secret-at-least-32-characters-long",
      });
      const encrypted = first.encrypt("stable-secret");

      const second = makeService({
        "credentials.encryptionKey": KEY_V1_HEX,
        "auth.jwtSecret": "rotated-jwt-secret-at-least-32-characters-long",
      });
      expect(second.decrypt(encrypted.encryptedValue)).toBe("stable-secret");
    });
  });

  describe("legacy payloads", () => {
    it("decrypts unprefixed payloads only when legacy secret is configured", () => {
      const legacy = buildLegacyPayload("legacy-secret", LEGACY_JWT_SECRET);
      const service = makeService({
        "credentials.encryptionKey": KEY_V1_HEX,
        "credentials.legacyJwtSecret": LEGACY_JWT_SECRET,
      });

      expect(service.decrypt(legacy)).toBe("legacy-secret");
      expect(service.decrypt(legacy, 0)).toBe("legacy-secret");
      expect(service.getPayloadVersion(legacy)).toBeNull();
    });

    it("throws a clear error for unprefixed payloads without legacy secret", () => {
      const legacy = buildLegacyPayload("legacy-secret", LEGACY_JWT_SECRET);
      const service = makeService({
        "credentials.encryptionKey": KEY_V1_HEX,
      });

      expect(() => service.decrypt(legacy)).toThrow(
        "CREDENTIAL_LEGACY_JWT_SECRET is not configured",
      );
    });

    it("rejects legacy payloads with wrong legacy secret or column mismatch", () => {
      const legacy = buildLegacyPayload("legacy-secret", LEGACY_JWT_SECRET);
      const service = makeService({
        "credentials.encryptionKey": KEY_V1_HEX,
        "credentials.legacyJwtSecret": "different-legacy-jwt-secret-value",
      });

      expect(() => service.decrypt(legacy)).toThrow("Failed to decrypt");

      const matching = makeService({
        "credentials.encryptionKey": KEY_V1_HEX,
        "credentials.legacyJwtSecret": LEGACY_JWT_SECRET,
      });
      expect(() => matching.decrypt(legacy, 1)).toThrow("version mismatch");
    });
  });

  describe("rotation helpers", () => {
    it("reencrypts old payloads with the active key and version", () => {
      const service = makeService({
        "credentials.encryptionKey": KEY_V2_HEX,
        "credentials.encryptionKeys": `1:${KEY_V1_HEX}`,
        "credentials.activeVersion": 2,
      });
      const old = service.encrypt("rotate-me", 1);

      const rotated = service.reencrypt(old.encryptedValue, 1);
      expect(rotated.keyVersion).toBe(2);
      expect(rotated.encryptedValue.startsWith("v2:")).toBe(true);
      expect(service.decrypt(rotated.encryptedValue, 2)).toBe("rotate-me");
    });

    it("reports payload versions and rotation need", () => {
      const service = makeService({
        "credentials.encryptionKey": KEY_V2_HEX,
        "credentials.encryptionKeys": `1:${KEY_V1_HEX}`,
        "credentials.activeVersion": 2,
      });
      const old = service.encrypt("old", 1);
      const active = service.encrypt("active");

      expect(service.getPayloadVersion(old.encryptedValue)).toBe(1);
      expect(service.getPayloadVersion(active.encryptedValue)).toBe(2);
      expect(service.getPayloadVersion("legacy")).toBeNull();
      expect(service.isActiveVersion(2)).toBe(true);
      expect(service.isActiveVersion(1)).toBe(false);
      expect(service.needsRotation(old.encryptedValue, 1)).toBe(true);
      expect(service.needsRotation(active.encryptedValue, 2)).toBe(false);
      expect(service.needsRotation(active.encryptedValue, 1)).toBe(true);
      expect(service.needsRotation(active.encryptedValue, undefined)).toBe(
        true,
      );
      expect(service.needsRotation("legacy", 0)).toBe(true);
    });
  });
});
