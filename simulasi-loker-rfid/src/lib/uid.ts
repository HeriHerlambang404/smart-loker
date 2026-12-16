/**
 * Utilities for normalizing and comparing RFID/NFC UIDs across Web NFC,
 * USB HID keyboard-wedge readers, and manual hex/decimal input.
 */

export function normalizeUid(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  // Check if separated hex bytes like "04:a1:2b:3c" or "04-a1-2b-3c" or "04 a1 2b 3c"
  const parts = trimmed.split(/[:\-\s]+/).filter(Boolean);
  if (
    parts.length >= 2 &&
    parts.every((part) => /^[0-9a-fA-F]{2}$/.test(part))
  ) {
    return parts.map((p) => p.toUpperCase()).join(":");
  }

  // Compact hex string containing hex letters A-F with even length >= 6 (e.g. "04A12B3C")
  if (
    /^[0-9a-fA-F]+$/.test(trimmed) &&
    /[a-fA-F]/.test(trimmed) &&
    trimmed.length >= 6 &&
    trimmed.length % 2 === 0
  ) {
    const pairs: string[] = [];
    for (let i = 0; i < trimmed.length; i += 2) {
      pairs.push(trimmed.slice(i, i + 2).toUpperCase());
    }
    return pairs.join(":");
  }

  // Otherwise keep cleaned uppercase identifier (e.g. decimal USB card "0009482716" or custom tag)
  return trimmed.toUpperCase();
}

export function canonicalUidKey(uid: string): string {
  return uid.replace(/[:\-\s]/g, "").toUpperCase();
}

export function uidEquals(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  return canonicalUidKey(a) === canonicalUidKey(b);
}

export function maskUid(uid: string): string {
  const parts = uid.split(":");
  if (parts.length >= 4) {
    return `${parts[0]}:${parts[1]}:**:${parts[parts.length - 1]}`;
  }
  if (uid.length > 6) {
    return `${uid.slice(0, 3)}***${uid.slice(-3)}`;
  }
  return uid;
}
