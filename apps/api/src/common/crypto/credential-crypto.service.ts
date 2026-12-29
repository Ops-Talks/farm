import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as crypto from "crypto";
import { resolveCredentialEncryptionKeys } from "./credential-key-utils.ts";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const ENCODING = "base64";
const PREFIX_PATTERN = /^v([0-9]+):(.*)$/;
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

export interface EncryptedCredentialValue {
  encryptedValue: string;
  keyVersion: number;
}

/**
 * Sole AES-256-GCM implementation for integration credential encryption.
 *
 * Payload layout (before base64 encoding): iv(12) || tag(16) || ciphertext.
 * New payloads are prefixed with `v<version>:` so each row can be decrypted
 * with the key version that produced it. Unprefixed legacy payloads are only
 * supported when `CREDENTIAL_LEGACY_JWT_SECRET` is explicitly configured.
 */
@Injectable()
export class CredentialCryptoService {
  private readonly keys: Map<number, Buffer>;
  private readonly legacyKey: Buffer | null;
  readonly activeKeyVersion: number;

  constructor(configService: ConfigService) {
    const rawActiveVersion =
      configService.get<number | string>("credentials.activeVersion") ?? 1;
    const activeVersion =
      typeof rawActiveVersion === "string"
        ? Number(rawActiveVersion)
        : rawActiveVersion;

    const resolved = resolveCredentialEncryptionKeys({
      encryptionKey:
        configService.get<string>("credentials.encryptionKey") ?? "",
      encryptionKeys:
        configService.get<string>("credentials.encryptionKeys") ?? "",
      activeVersion,
    });

    this.keys = resolved.keys;
    this.activeKeyVersion = resolved.activeVersion;

    const legacyJwtSecret =
      configService.get<string>("credentials.legacyJwtSecret") ?? "";
    this.legacyKey = legacyJwtSecret
      ? crypto.createHash("sha256").update(legacyJwtSecret).digest()
      : null;
  }

  /**
   * Encrypts a plain-text credential value with AES-256-GCM.
   *
   * @param plain - Plain-text credential value
   * @param version - Key version to encrypt with (defaults to active version)
   * @returns Prefixed encrypted payload and the key version used
   */
  encrypt(plain: string, version?: number): EncryptedCredentialValue {
    const keyVersion = version ?? this.activeKeyVersion;
    const key = this.keys.get(keyVersion);
    if (!key) {
      throw new Error(
        `No credential encryption key configured for version ${keyVersion}`,
      );
    }

    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
    const ciphertext = Buffer.concat([
      cipher.update(plain, "utf8"),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    const payload = Buffer.concat([iv, tag, ciphertext]).toString(ENCODING);

    return {
      encryptedValue: `v${keyVersion}:${payload}`,
      keyVersion,
    };
  }

  /**
   * Decrypts a stored credential value.
   *
   * Prefixed payloads use the version embedded in the payload. Unprefixed
   * payloads are legacy values encrypted with SHA-256(CREDENTIAL_LEGACY_JWT_SECRET)
   * and are rejected unless that secret is configured.
   *
   * @param encryptedValue - Stored encrypted payload
   * @param keyVersion - Optional expected key version from the entity column
   * @returns The original plain-text value
   */
  decrypt(encryptedValue: string, keyVersion?: number | null): string {
    if (typeof encryptedValue !== "string" || !encryptedValue.trim()) {
      throw new Error("Encrypted credential payload is empty");
    }

    const trimmed = encryptedValue.trim();
    const prefixed = PREFIX_PATTERN.exec(trimmed);
    let key: Buffer | undefined;
    let payload: string;
    let isLegacy = false;

    if (prefixed) {
      const versionPart = prefixed[1];
      const version = Number(versionPart);
      if (!Number.isSafeInteger(version) || version < 1) {
        throw new Error(
          `Malformed credential payload version: "${versionPart}"`,
        );
      }

      if (
        keyVersion !== undefined &&
        keyVersion !== null &&
        keyVersion !== 0 &&
        keyVersion !== version
      ) {
        throw new Error(
          `Credential key version mismatch: column=${keyVersion} payload=${version}`,
        );
      }

      key = this.keys.get(version);
      if (!key) {
        throw new Error(
          `No credential encryption key configured for version ${version}`,
        );
      }
      payload = prefixed[2];
    } else {
      if (keyVersion !== undefined && keyVersion !== null && keyVersion !== 0) {
        throw new Error(
          `Credential key version mismatch: column=${keyVersion} payload=legacy`,
        );
      }
      isLegacy = true;
      payload = trimmed;
    }

    const buffer = this.decodePayload(payload);

    if (isLegacy) {
      if (!this.legacyKey) {
        throw new Error(
          "Cannot decrypt legacy credential payload: CREDENTIAL_LEGACY_JWT_SECRET is not configured",
        );
      }
      key = this.legacyKey;
    }

    if (!key) {
      throw new Error("No credential encryption key available");
    }
    const iv = buffer.subarray(0, IV_LENGTH);
    const tag = buffer.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
    const ciphertext = buffer.subarray(IV_LENGTH + TAG_LENGTH);

    try {
      const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([
        decipher.update(ciphertext),
        decipher.final(),
      ]);
      return decrypted.toString("utf8");
    } catch {
      throw new Error(
        "Failed to decrypt credential payload: authentication failed or payload is malformed",
      );
    }
  }

  /**
   * Decrypts a stored value and re-encrypts it with the active key version.
   *
   * @param encryptedValue - Stored encrypted payload
   * @param keyVersion - Optional expected key version from the entity column
   * @returns New prefixed payload and active key version
   */
  reencrypt(
    encryptedValue: string,
    keyVersion?: number | null,
  ): EncryptedCredentialValue {
    const plain = this.decrypt(encryptedValue, keyVersion);
    return this.encrypt(plain);
  }

  /**
   * Returns the key version embedded in a prefixed payload, or null for
   * unprefixed legacy payloads or malformed values.
   */
  getPayloadVersion(encryptedValue: string): number | null {
    if (typeof encryptedValue !== "string") {
      return null;
    }
    const match = /^v([0-9]+):/.exec(encryptedValue.trim());
    if (!match) {
      return null;
    }
    const version = Number(match[1]);
    return Number.isSafeInteger(version) && version >= 1 ? version : null;
  }

  /**
   * Returns true when the provided key version is the active version.
   */
  isActiveVersion(keyVersion: number | null | undefined): boolean {
    return keyVersion === this.activeKeyVersion;
  }

  /**
   * Returns true when a stored row is not encrypted with the active key
   * version (or its entity column does not record the active version).
   */
  needsRotation(encryptedValue: string, keyVersion?: number | null): boolean {
    return (
      !this.isActiveVersion(keyVersion ?? 0) ||
      this.getPayloadVersion(encryptedValue) !== this.activeKeyVersion
    );
  }

  private decodePayload(payload: string): Buffer {
    const trimmed = payload.trim();
    if (!trimmed || !BASE64_PATTERN.test(trimmed)) {
      throw new Error(
        "Malformed encrypted credential payload: expected base64 data",
      );
    }

    const buffer = Buffer.from(trimmed, ENCODING);
    const canonical = buffer.toString(ENCODING);
    if (
      canonical !== trimmed &&
      canonical.replace(/=+$/, "") !== trimmed.replace(/=+$/, "")
    ) {
      throw new Error(
        "Malformed encrypted credential payload: invalid base64 encoding",
      );
    }

    if (buffer.length < IV_LENGTH + TAG_LENGTH) {
      throw new Error("Malformed encrypted credential payload: too short");
    }

    return buffer;
  }
}
