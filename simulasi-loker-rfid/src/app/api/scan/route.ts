import { readBrowserSessionHash } from "@/lib/browser-session";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { sanitizeStateForClient } from "@/lib/locker-engine";
import { handleScan } from "@/lib/locker-store";
import type { ScanSource } from "@/lib/locker-types";

export const dynamic = "force-dynamic";

const VALID_SOURCES: ScanSource[] = [
  "PHONE_NFC",
  "PHONE_VIRTUAL",
  "DESKTOP_VIRTUAL",
  "MANUAL_USB",
];

export function OPTIONS() {
  return corsOptionsResponse();
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    uid?: unknown;
    cardId?: unknown;
    source?: unknown;
    targetLockerId?: unknown;
    itemNote?: unknown;
  } | null;

  const hasUid = typeof body?.uid === "string" && body.uid.trim().length > 0;
  const hasCardId =
    typeof body?.cardId === "string" && body.cardId.trim().length > 0;

  if (!body || (!hasUid && !hasCardId)) {
    return jsonWithCors(
      {
        error:
          "Payload wajib menyertakan field 'uid' atau 'cardId' berupa string.",
      },
      { status: 400 }
    );
  }

  const source: ScanSource =
    typeof body.source === "string" &&
    VALID_SOURCES.includes(body.source as ScanSource)
      ? (body.source as ScanSource)
      : "MANUAL_USB";

  const expectedScannerKey = process.env.SCANNER_API_KEY?.trim() ?? "";
  if (
    expectedScannerKey &&
    (source === "PHONE_NFC" || source === "PHONE_VIRTUAL")
  ) {
    const providedKey = request.headers.get("x-scanner-key")?.trim() ?? "";
    if (providedKey !== expectedScannerKey) {
      return jsonWithCors(
        { error: "Scanner API Key (x-scanner-key) tidak valid atau kosong." },
        { status: 401 }
      );
    }
  }

  const targetLockerId =
    typeof body.targetLockerId === "string" ? body.targetLockerId : null;
  const itemNote = typeof body.itemNote === "string" ? body.itemNote : undefined;

  const result = await handleScan({
    uid: hasUid ? (body.uid as string) : undefined,
    cardId: hasCardId ? (body.cardId as string) : undefined,
    source,
    targetLockerId,
    itemNote,
  });

  const viewerSessionHash = readBrowserSessionHash(request) ?? "";

  if (result.error) {
    return jsonWithCors(
      {
        error: result.error,
        state: sanitizeStateForClient(result.state, viewerSessionHash),
      },
      { status: 400 }
    );
  }

  const sanitized = sanitizeStateForClient(result.state, viewerSessionHash);
  return jsonWithCors({
    state: sanitized,
    event: sanitized.lastScanEvent,
  });
}
