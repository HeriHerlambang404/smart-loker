import {
  attachSessionCookie,
  ensureBrowserSession,
} from "@/lib/browser-session";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { sanitizeStateForClient } from "@/lib/locker-engine";
import {
  handleAddVaultFile,
  handleAddVaultText,
  handleDeleteVaultItem,
} from "@/lib/locker-store";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsOptionsResponse();
}

export async function POST(request: Request) {
  const { sessionHash, setCookieHeader } = ensureBrowserSession(request);
  const body = (await request.json().catch(() => null)) as {
    action?: "add_text" | "add_file" | "delete_item";
    lockerId?: string;
    title?: string;
    textContent?: string;
    fileName?: string;
    mimeType?: string;
    sizeBytes?: number;
    contentBase64?: string;
    itemId?: string;
  } | null;

  if (!body?.action || !body?.lockerId) {
    return attachSessionCookie(
      jsonWithCors(
        { error: "Parameter 'action' dan 'lockerId' wajib diisi." },
        { status: 400 }
      ),
      setCookieHeader
    );
  }

  let res: Awaited<ReturnType<typeof handleAddVaultText>>;

  switch (body.action) {
    case "add_text":
      res = await handleAddVaultText(
        {
          lockerId: body.lockerId,
          title: body.title ?? "",
          textContent: body.textContent ?? "",
        },
        sessionHash
      );
      break;
    case "add_file":
      res = await handleAddVaultFile(
        {
          lockerId: body.lockerId,
          title: body.title ?? "",
          fileName: body.fileName ?? "",
          mimeType: body.mimeType ?? "application/octet-stream",
          sizeBytes: Number(body.sizeBytes ?? 0),
          contentBase64: body.contentBase64 ?? "",
        },
        sessionHash
      );
      break;
    case "delete_item":
      if (!body.itemId) {
        return attachSessionCookie(
          jsonWithCors({ error: "itemId wajib diisi." }, { status: 400 }),
          setCookieHeader
        );
      }
      res = await handleDeleteVaultItem(
        {
          lockerId: body.lockerId,
          itemId: body.itemId,
        },
        sessionHash
      );
      break;
    default:
      return attachSessionCookie(
        jsonWithCors({ error: "Aksi vault tidak dikenali." }, { status: 400 }),
        setCookieHeader
      );
  }

  const sanitized = sanitizeStateForClient(res.state, sessionHash);
  if (res.error) {
    const lowerErr = res.error.toLowerCase();
    const isForbidden =
      lowerErr.includes("terkunci") ||
      lowerErr.includes("perangkat lain") ||
      lowerErr.includes("verifikasi kartu");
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
