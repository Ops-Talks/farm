/**
 * Parsing and validation helpers for credential encryption keys.
 *
 * Keys are 32-byte AES-256 keys encoded either as 64-character hex or as
 * base64 (43 characters unpadded or 44 characters with padding).
 */
export const CREDENTIAL_KEY_BYTES = 32;
export const DEFAULT_CREDENTIAL_ACTIVE_VERSION = 1;

const HEX_KEY_PATTERN = /^[0-9a-fA-F]{64}$/;
const BASE64_KEY_PATTERN = /^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=?$/;

/**
 * Decodes a single credential encryption key.
 *
 * @param raw - Hex or base64 encoded 32-byte key
 * @param label - Environment variable label used in error messages
 * @returns The decoded 32-byte key
 * @throws Error when the key is missing, malformed, or not 32 bytes
 */
export function decodeCredentialEncryptionKey(
  raw: string,
  label = "CREDENTIAL_ENCRYPTION_KEY",
): Buffer {
  const value = raw.trim();
  if (!value) {
    throw new Error(`${label} is required`);
  }

  if (HEX_KEY_PATTERN.test(value)) {
    return Buffer.from(value, "hex");
  }

  if (BASE64_KEY_PATTERN.test(value)) {
    const padded = value.endsWith("=") ? value : `${value}=`;
    const decoded = Buffer.from(padded, "base64");
    if (
      decoded.length === CREDENTIAL_KEY_BYTES &&
      decoded.toString("base64") === padded
    ) {
      return decoded;
    }
  }

  throw new Error(
    `${label} must be a 32-byte key encoded as 64-character hex or base64`,
  );
}

/**
 * Parses a comma-separated `version:key` map of credential encryption keys.
 *
 * @param raw - Raw CREDENTIAL_ENCRYPTION_KEYS value
 * @returns Map of positive key versions to decoded 32-byte keys
 * @throws Error when an entry is malformed, duplicated, or has an invalid key
 */
export function parseCredentialEncryptionKeyMap(
  raw: string | undefined,
): Map<number, Buffer> {
  const keys = new Map<number, Buffer>();
  if (!raw || !raw.trim()) {
    return keys;
  }

  for (const entry of raw.split(",")) {
    const trimmed = entry.trim();
    if (!trimmed) {
      continue;
    }

    const separator = trimmed.indexOf(":");
    if (separator <= 0) {
      throw new Error(
        "CREDENTIAL_ENCRYPTION_KEYS entries must use the format version:key",
      );
    }

    const versionPart = trimmed.slice(0, separator).trim();
    const keyPart = trimmed.slice(separator + 1).trim();

    if (!/^[1-9][0-9]*$/.test(versionPart)) {
      throw new Error(
        `CREDENTIAL_ENCRYPTION_KEYS version "${versionPart}" must be a positive integer`,
      );
    }

    const version = Number(versionPart);
    if (!Number.isSafeInteger(version)) {
      throw new Error(
        `CREDENTIAL_ENCRYPTION_KEYS version "${versionPart}" is out of range`,
      );
    }

    if (keys.has(version)) {
      throw new Error(
        `CREDENTIAL_ENCRYPTION_KEYS contains duplicate version ${version}`,
      );
    }

    keys.set(
      version,
      decodeCredentialEncryptionKey(
        keyPart,
        `CREDENTIAL_ENCRYPTION_KEYS[${version}]`,
      ),
    );
  }

  return keys;
}

export interface ResolvedCredentialEncryptionKeys {
  keys: Map<number, Buffer>;
  activeVersion: number;
}

/**
 * Resolves the full key map and active key version from config values.
 *
 * `CREDENTIAL_ENCRYPTION_KEY` supplies the active version key when the map
 * does not already contain an explicit entry for the active version. If the
 * map already defines the active version, both values must resolve to the same
 * key; conflicting active keys are rejected.
 *
 * @param input - Raw config values
 * @returns Validated key map and active version
 * @throws Error when the active version/key is missing, invalid, or conflicting
 */
export function resolveCredentialEncryptionKeys(input: {
  encryptionKey?: string;
  encryptionKeys?: string;
  activeVersion?: number;
}): ResolvedCredentialEncryptionKeys {
  const activeVersion =
    input.activeVersion ?? DEFAULT_CREDENTIAL_ACTIVE_VERSION;
  if (!Number.isInteger(activeVersion) || activeVersion < 1) {
    throw new Error(
      "CREDENTIAL_ENCRYPTION_ACTIVE_VERSION must be a positive integer",
    );
  }

  const keys = parseCredentialEncryptionKeyMap(input.encryptionKeys);
  const rawEncryptionKey = input.encryptionKey?.trim() ?? "";

  if (rawEncryptionKey) {
    const decoded = decodeCredentialEncryptionKey(rawEncryptionKey);
    const mappedActiveKey = keys.get(activeVersion);
    if (mappedActiveKey) {
      if (!mappedActiveKey.equals(decoded)) {
        throw new Error(
          `CREDENTIAL_ENCRYPTION_KEY conflicts with CREDENTIAL_ENCRYPTION_KEYS entry for active version ${activeVersion}`,
        );
      }
    } else {
      keys.set(activeVersion, decoded);
    }
  }

  if (!keys.has(activeVersion)) {
    throw new Error(
      `No credential encryption key configured for active version ${activeVersion}; set CREDENTIAL_ENCRYPTION_KEY or add "${activeVersion}:<key>" to CREDENTIAL_ENCRYPTION_KEYS`,
    );
  }

  return { keys, activeVersion };
}
