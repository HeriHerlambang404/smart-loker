import { readBrowserSessionHash } from "@/lib/browser-session";
import { CORS_HEADERS, corsOptionsResponse } from "@/lib/cors";
import { sanitizeStateForClient } from "@/lib/locker-engine";
import { getLockerState, subscribeLockerState } from "@/lib/locker-store";
import type { LockerSystemState } from "@/lib/locker-types";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsOptionsResponse();
}

export async function GET(request: Request) {
  const viewerSessionHash = readBrowserSessionHash(request) ?? "";
  const encoder = new TextEncoder();

  let cleanup: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;

      const sendEvent = (event: string, data: unknown) => {
        if (closed) return;
        try {
          const chunk = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };

      void getLockerState()
        .then((initialState) => {
          sendEvent("state", sanitizeStateForClient(initialState, viewerSessionHash));
        })
        .catch(() => {
          // Handled by client polling / fallback
        });

      const unsubscribe = subscribeLockerState((state: LockerSystemState) => {
        sendEvent("state", sanitizeStateForClient(state, viewerSessionHash));
      });

      heartbeat = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(": keep-alive\n\n"));
        } catch {
          closed = true;
        }
      }, 15000);

      cleanup = () => {
        if (closed) return;
        closed = true;
        unsubscribe();
        if (heartbeat) {
          clearInterval(heartbeat);
          heartbeat = null;
        }
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      request.signal.addEventListener("abort", () => {
        cleanup?.();
      });
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      ...CORS_HEADERS,
    },
  });
}
