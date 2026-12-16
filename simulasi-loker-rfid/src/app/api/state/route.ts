import {
  attachSessionCookie,
  ensureBrowserSession,
} from "@/lib/browser-session";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { sanitizeStateForClient } from "@/lib/locker-engine";
import { getLockerState } from "@/lib/locker-store";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsOptionsResponse();
}

export async function GET(request: Request) {
  try {
    const { sessionHash, setCookieHeader } = ensureBrowserSession(request);
    const state = await getLockerState();
    return attachSessionCookie(
      jsonWithCors(sanitizeStateForClient(state, sessionHash)),
      setCookieHeader
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat status sistem loker.";
    return jsonWithCors({ error: message }, { status: 500 });
  }
}
