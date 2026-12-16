import crypto from "node:crypto";
import { canonicalUidKey, maskUid, normalizeUid } from "./uid.ts";

const DEV_FALLBACK_SECRET =
  "dev-local-only-smartlocker-uid-secret-key-change-in-prod";

function resolveMasterSecret(secretOverride?: string): string {
  const raw = (secretOverride ?? process.env.UID_ENCRYPTION_SECRET ?? "").trim();
  if (raw.length >= 16) {
    return raw;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "UID_ENCRYPTION_SECRET wajib dikonfigurasi (minimal 16 karakter) pada environment production."
    );
  }
  return DEV_FALLBACK_SECRET;
}

export function deriveDomainKey(
  purpose: string,
  secretOverride?: string
): Buffer {
  const master = resolveMasterSecret(secretOverride);
  return Buffer.from(
    crypto.hkdfSync(
      "sha256",
      Buffer.from(master, "utf8"),
      Buffer.from("smartlocker-uid-salt-v1", "utf8"),
      Buffer.from(purpose, "utf8"),
      32
    )
  );
}

function deriveKeys(secretOverride?: string): {
  encKey: Buffer;
  hmacKey: Buffer;
} {
  return {
    encKey: deriveDomainKey("aes-256-gcm-enc", secretOverride),
    hmacKey: deriveDomainKey("hmac-sha256-blind-index", secretOverride),
  };
}

function encryptUtf8WithKey(plaintext: string, key: Buffer): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${ciphertext.toString("base64")}`;
}

function decryptUtf8WithKey(payload: string, key: Buffer): string {
  const parts = payload.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Format ciphertext terenkripsi tidak valid.");
  }
  const [, ivB64, tagB64, ctB64] = parts;
  const iv = Buffer.from(ivB64, "base64");
  const tag = Buffer.from(tagB64, "base64");
  const ciphertext = Buffer.from(ctB64, "base64");

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return plain.toString("utf8");
}

export interface ProtectedUid {
  normalized: string;
  encrypted: string;
  hash: string;
  masked: string;
}

/**
 * Computes deterministic keyed HMAC-SHA256 blind index for fast database lookup
 * without storing plaintext UIDs or vulnerable unkeyed hashes.
 */
export function hashUid(rawUid: string, secretOverride?: string): string {
  const normalized = normalizeUid(rawUid);
  if (!normalized) return "";
  const canonical = canonicalUidKey(normalized);
  const { hmacKey } = deriveKeys(secretOverride);
  return crypto
    .createHmac("sha256", hmacKey)
    .update(canonical, "utf8")
    .digest("hex");
}

/**
 * Encrypts a card UID with AES-256-GCM using a fresh 96-bit random IV.
 * Output format: v1:<iv_b64>:<auth_tag_b64>:<ciphertext_b64>
 */
export function encryptUid(rawUid: string, secretOverride?: string): string {
  const normalized = normalizeUid(rawUid);
  if (!normalized) {
    throw new Error("Tidak dapat mengenkripsi UID kosong.");
  }
  const { encKey } = deriveKeys(secretOverride);
  return encryptUtf8WithKey(normalized, encKey);
}

/**
 * Decrypts a v1 AES-256-GCM UID ciphertext on the server.
 */
export function decryptUid(
  payload: string,
  secretOverride?: string
): string {
  const { encKey } = deriveKeys(secretOverride);
  return decryptUtf8WithKey(payload, encKey);
}

/**
 * Encrypts locker vault contents (texts and base64 file payloads) using a dedicated HKDF key.
 */
export function encryptVaultPayload(
  plaintextUtf8: string,
  secretOverride?: string
): string {
  const vaultKey = deriveDomainKey("aes-256-gcm-vault-v1", secretOverride);
  return encryptUtf8WithKey(plaintextUtf8, vaultKey);
}

/**
 * Decrypts locker vault contents on the server when the locker is unlocked.
 */
export function decryptVaultPayload(
  cipherPayload: string,
  secretOverride?: string
): string {
  const vaultKey = deriveDomainKey("aes-256-gcm-vault-v1", secretOverride);
  return decryptUtf8WithKey(cipherPayload, vaultKey);
}

/**
 * Convenience helper producing encrypted ciphertext, keyed HMAC blind index,
 * and safe non-reversible mask in one pass.
 */
export function protectUid(
  rawUid: string,
  secretOverride?: string
): ProtectedUid {
  const normalized = normalizeUid(rawUid);
  if (!normalized) {
    throw new Error("UID kartu wajib diisi.");
  }
  return {
    normalized,
    encrypted: encryptUid(normalized, secretOverride),
    hash: hashUid(normalized, secretOverride),
    masked: maskUid(normalized),
  };
}
