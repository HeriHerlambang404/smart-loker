import crypto from "node:crypto";
import { DIRECT_PHONE_SESSION } from "./locker-types.ts";
import { deriveDomainKey } from "./uid-crypto.ts";

export { DIRECT_PHONE_SESSION };
export const SESSION_COOKIE_NAME = "smartlocker_session";

function signSessionId(sessionId: string, secretOverride?: string): string {
  const key = deriveDomainKey("browser-session-cookie-v1", secretOverride);
  return crypto.createHmac("sha256", key).update(sessionId, "utf8").digest("hex");
}

export function hashSessionId(
  sessionId: string,
  secretOverride?: string
): string {
  const key = deriveDomainKey("browser-session-hash-v1", secretOverride);
  return crypto.createHmac("sha256", key).update(sessionId, "utf8").digest("hex");
}

function verifySignedToken(
  token: string,
  secretOverride?: string
): string | null {
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;
  const sessionId = token.slice(0, dotIdx);
  const sigHex = token.slice(dotIdx + 1);
  if (!sessionId || !/^[0-9a-f]{64}$/i.test(sigHex)) return null;

  const expectedHex = signSessionId(sessionId, secretOverride);
  const actualBuf = Buffer.from(sigHex, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(actualBuf, expectedBuf)) return null;

  return hashSessionId(sessionId, secretOverride);
}

function parseCookieHeader(
  cookieHeader: string | null,
  name: string
): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key !== name) continue;
    const rawVal = part.slice(eqIdx + 1).trim();
    try {
      return decodeURIComponent(rawVal);
    } catch {
      return rawVal;
    }
  }
  return null;
}

/**
 * Reads and verifies the caller's HttpOnly browser session cookie, returning
 * its non-reversible server hash or null if missing/invalid.
 */
export function readBrowserSessionHash(request: Request): string | null {
  const rawToken = parseCookieHeader(
    request.headers.get("cookie"),
    SESSION_COOKIE_NAME
  );
  if (!rawToken) return null;
  return verifySignedToken(rawToken);
}

/**
 * Ensures the caller has a signed HttpOnly browser session cookie.
 * Returns both the server session hash and an optional Set-Cookie header.
 */
export function ensureBrowserSession(request: Request): {
  sessionHash: string;
  setCookieHeader?: string;
} {
  const existing = readBrowserSessionHash(request);
  if (existing) {
    return { sessionHash: existing };
  }

  const sessionId = crypto.randomUUID();
  const signedToken = `${sessionId}.${signSessionId(sessionId)}`;
  const sessionHash = hashSessionId(sessionId);
  const secureAttr = process.env.NODE_ENV === "production" ? "; Secure" : "";
  const setCookieHeader = `${SESSION_COOKIE_NAME}=${encodeURIComponent(signedToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${secureAttr}`;

  return { sessionHash, setCookieHeader };
}

export function attachSessionCookie<T extends Response>(
  response: T,
  setCookieHeader?: string
): T {
  if (setCookieHeader) {
    response.headers.append("Set-Cookie", setCookieHeader);
  }
  return response;
}
