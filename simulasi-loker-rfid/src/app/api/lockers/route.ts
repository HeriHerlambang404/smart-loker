import {
  attachSessionCookie,
  ensureBrowserSession,
} from "@/lib/browser-session";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { sanitizeStateForClient } from "@/lib/locker-engine";
import {
  handleCancelCreateLocker,
  handleCloseDoor,
  handleConfirmCreateLocker,
  handleDeleteLocker,
  handlePauseAutoClose,
  handleReleaseLocker,
  handleRetryCreateLockerScan,
  handleSelectTarget,
  handleSetAutoCloseSeconds,
  handleStartCreateLocker,
} from "@/lib/locker-store";
import type { LockerSize, LockerSystemState } from "@/lib/locker-types";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsOptionsResponse();
}

function respondMutationResult(
  res: { state: LockerSystemState; error?: string },
  sessionHash: string,
  setCookieHeader?: string
) {
  const sanitized = sanitizeStateForClient(res.state, sessionHash);
  if (res.error) {
    const isForbidden =
      res.error.toLowerCase().includes("perangkat lain") ||
      res.error.toLowerCase().includes("verifikasi kartu");
    return attachSessionCookie(
      jsonWithCors(
        { error: res.error, state: sanitized },
        { status: isForbidden ? 403 : 400 }
      ),
      setCookieHeader
    );
  }
  return attachSessionCookie(jsonWithCors(sanitized), setCookieHeader);
}

export async function POST(request: Request) {
  const { sessionHash, setCookieHeader } = ensureBrowserSession(request);
  const body = (await request.json().catch(() => null)) as {
    action?: string;
    lockerId?: string | null;
    seconds?: number;
    size?: LockerSize;
    ownerName?: string;
    cardLabel?: string;
    cardType?: string;
    requireCard?: boolean;
    switchToFixed?: boolean;
    openNow?: boolean;
  } | null;

  if (!body?.action) {
    return attachSessionCookie(
      jsonWithCors({ error: "Field 'action' wajib diisi." }, { status: 400 }),
      setCookieHeader
    );
  }

  switch (body.action) {
    case "close":
      if (!body.lockerId) {
        return attachSessionCookie(
          jsonWithCors({ error: "lockerId wajib diisi." }, { status: 400 }),
          setCookieHeader
        );
      }
      return respondMutationResult(
        await handleCloseDoor(body.lockerId, sessionHash),
        sessionHash,
        setCookieHeader
      );
    case "pause_autoclose":
      if (!body.lockerId) {
        return attachSessionCookie(
          jsonWithCors({ error: "lockerId wajib diisi." }, { status: 400 }),
          setCookieHeader
        );
      }
      return respondMutationResult(
        await handlePauseAutoClose(body.lockerId, sessionHash),
        sessionHash,
        setCookieHeader
      );
    case "force_release":
      if (!body.lockerId) {
        return attachSessionCookie(
          jsonWithCors({ error: "lockerId wajib diisi." }, { status: 400 }),
          setCookieHeader
        );
      }
      return respondMutationResult(
        await handleReleaseLocker(body.lockerId, sessionHash),
        sessionHash,
        setCookieHeader
      );
    case "select_target":
      return respondMutationResult(
        await handleSelectTarget(body.lockerId ?? null, sessionHash),
        sessionHash,
        setCookieHeader
      );
    case "set_autoclose":
      return attachSessionCookie(
        jsonWithCors(
          sanitizeStateForClient(
            await handleSetAutoCloseSeconds(Number(body.seconds ?? 0)),
            sessionHash
          )
        ),
        setCookieHeader
      );
    case "create_start": {
      const size: LockerSize =
        body.size === "S" || body.size === "L" ? body.size : "M";
      const res = await handleStartCreateLocker(
        {
          lockerId: body.lockerId ?? "",
          size,
          ownerName: body.ownerName ?? "",
          cardLabel: body.cardLabel ?? "",
          cardType: body.cardType ?? "Tag NTAG / NFC",
          requireCard: body.requireCard !== false,
        },
        sessionHash
      );
      return respondMutationResult(res, sessionHash, setCookieHeader);
    }
    case "create_retry_scan":
      return respondMutationResult(
        await handleRetryCreateLockerScan(sessionHash),
        sessionHash,
        setCookieHeader
      );
    case "create_cancel":
      return respondMutationResult(
        await handleCancelCreateLocker(sessionHash),
        sessionHash,
        setCookieHeader
      );
    case "create_confirm": {
      const res = await handleConfirmCreateLocker(
        {
          ownerName: body.ownerName,
          cardLabel: body.cardLabel,
          switchToFixed: body.switchToFixed,
          openNow: body.openNow,
        },
        sessionHash
      );
      return respondMutationResult(res, sessionHash, setCookieHeader);
    }
    case "delete_locker": {
      if (!body.lockerId) {
        return attachSessionCookie(
          jsonWithCors({ error: "lockerId wajib diisi." }, { status: 400 }),
          setCookieHeader
        );
      }
      const res = await handleDeleteLocker(body.lockerId, sessionHash);
      return respondMutationResult(res, sessionHash, setCookieHeader);
    }
    default:
      return attachSessionCookie(
        jsonWithCors(
          { error: `Aksi '${body.action}' tidak dikenali.` },
          { status: 400 }
        ),
        setCookieHeader
      );
  }
}
