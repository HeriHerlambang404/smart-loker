import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  decryptUid,
  decryptVaultPayload,
  encryptUid,
  encryptVaultPayload,
  hashUid,
  protectUid,
} from "../src/lib/uid-crypto.ts";

const TEST_SECRET = "test-secret-smartlocker-key-1234567890abcdef";
const OTHER_SECRET = "other-secret-smartlocker-key-fedcba0987654321";

describe("UID AES-256-GCM encryption & HMAC blind index", () => {
  it("encrypts and decrypts UIDs losslessly while producing fresh random IVs", () => {
    const c1 = encryptUid("04:a1:2b:3c", TEST_SECRET);
    const c2 = encryptUid("04a12b3c", TEST_SECRET);

    assert.equal(c1.startsWith("v1:"), true);
    assert.equal(c2.startsWith("v1:"), true);
    assert.notEqual(c1, c2);
    assert.equal(c1.includes("A1"), false);

    assert.equal(decryptUid(c1, TEST_SECRET), "04:A1:2B:3C");
    assert.equal(decryptUid(c2, TEST_SECRET), "04:A1:2B:3C");
  });

  it("rejects tampered ciphertexts or wrong decryption secret", () => {
    const c1 = encryptUid("04:B2:18:C4", TEST_SECRET);
    const parts = c1.split(":");
    parts[3] = "AAAA" + parts[3].slice(4);
    const tampered = parts.join(":");

    assert.throws(() => decryptUid(tampered, TEST_SECRET));
    assert.throws(() => decryptUid(c1, OTHER_SECRET));
  });

  it("produces deterministic keyed HMAC-SHA256 blind indexes across UID formats", () => {
    const h1 = hashUid("04:a1:2b:3c", TEST_SECRET);
    const h2 = hashUid("04-A1-2B-3C", TEST_SECRET);
    const h3 = hashUid("04a12b3c", TEST_SECRET);
    const hOther = hashUid("04:a1:2b:3c", OTHER_SECRET);

    assert.equal(h1.length, 64);
    assert.equal(h1, h2);
    assert.equal(h2, h3);
    assert.notEqual(h1, hOther);
  });

  it("bundles encrypted, hashed, and masked representations via protectUid", () => {
    const res = protectUid("04:de:ad:be:ef:01", TEST_SECRET);
    assert.equal(res.normalized, "04:DE:AD:BE:EF:01");
    assert.equal(res.masked, "04:DE:**:01");
    assert.equal(res.hash, hashUid("04:DE:AD:BE:EF:01", TEST_SECRET));
    assert.equal(decryptUid(res.encrypted, TEST_SECRET), res.normalized);
  });

  it("encrypts and decrypts locker vault text and file payloads with domain-separated HKDF keys", () => {
    const sample = JSON.stringify({
      textContent: "Rahasia Loker L-07",
      contentBase64: "aGVsbG8=",
    });
    const enc = encryptVaultPayload(sample, TEST_SECRET);
    assert.equal(enc.startsWith("v1:"), true);
    assert.equal(enc.includes("Rahasia"), false);
    assert.equal(decryptVaultPayload(enc, TEST_SECRET), sample);
    // UID key cannot decrypt vault payload due to HKDF purpose separation
    assert.throws(() => decryptUid(enc, TEST_SECRET));
  });
});
