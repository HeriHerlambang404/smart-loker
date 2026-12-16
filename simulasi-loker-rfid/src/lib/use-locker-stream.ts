"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LockerSystemState, StorageBackend } from "./locker-types";
import { getSupabaseBrowser } from "./supabase-browser";

export function useLockerStream() {
  const [state, setState] = useState<LockerSystemState | null>(null);
  const [connected, setConnected] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const lastAutoCloseTriggerRef = useRef(0);

  const storageBackend: StorageBackend | null = state?.storageBackend ?? null;
  const hasInteractiveScan = Boolean(
    state?.pendingCreateLocker || state?.scanIntent === "ENROLL"
  );

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      const data = (await res.json()) as LockerSystemState & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Gagal mengambil status loker");
      }
      setState(data);
      setError(null);
      if (data.storageBackend === "supabase_encrypted") {
        setConnected(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Koneksi terganggu");
    }
  }, []);

  // Initial fetch on mount
  useEffect(() => {
    let active = true;

    fetch("/api/state", { cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json()) as LockerSystemState & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || "Gagal mengambil status loker");
        }
        return data;
      })
      .then((data) => {
        if (!active) return;
        setState(data);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Koneksi terganggu");
      });

    return () => {
      active = false;
    };
  }, []);

  // Realtime sync: Supabase Realtime for hosted DB or local SSE for dev fallback
  useEffect(() => {
    if (!storageBackend) return;

    if (storageBackend === "supabase_encrypted") {
      const supabase = getSupabaseBrowser();
      let active = true;
      let channel: ReturnType<NonNullable<typeof supabase>["channel"]> | null =
        null;

      if (supabase) {
        channel = supabase
          .channel("smartlocker-sync-pulse")
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "locker_sync_pulse",
            },
            () => {
              if (!active) return;
              void refresh();
            }
          )
          .subscribe((status) => {
            if (!active) return;
            if (status === "SUBSCRIBED") {
              setConnected(true);
              setError(null);
            } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
              setConnected(false);
            }
          });
      }

      const pollMs = hasInteractiveScan ? 2500 : 12000;
      const pollId = setInterval(() => {
        if (!active) return;
        void refresh();
      }, pollMs);

      return () => {
        active = false;
        clearInterval(pollId);
        if (supabase && channel) {
          void supabase.removeChannel(channel);
        }
      };
    }

    // Local encrypted fallback -> Server-Sent Events (/api/events)
    let active = true;
    const source = new EventSource("/api/events");

    source.onopen = () => {
      if (!active) return;
      setConnected(true);
      setError(null);
    };

    source.addEventListener("state", (event) => {
      if (!active) return;
      try {
        const parsed = JSON.parse(
          (event as MessageEvent<string>).data
        ) as LockerSystemState;
        setState(parsed);
        setConnected(true);
        setError(null);
      } catch {
        // ignore malformed frame
      }
    });

    source.onerror = () => {
      if (!active) return;
      setConnected(false);
    };

    return () => {
      active = false;
      source.close();
    };
  }, [storageBackend, hasInteractiveScan, refresh]);

  const openAutoCloseDeadlines = (state?.lockers ?? [])
    .filter((l) => l.doorOpen && l.autoCloseAt !== null)
    .map((l) => l.autoCloseAt as number);
  const hasTimer = openAutoCloseDeadlines.length > 0;
  const earliestDeadline = hasTimer ? Math.min(...openAutoCloseDeadlines) : null;

  useEffect(() => {
    if (!hasTimer || earliestDeadline === null) return;
    const id = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (
        now >= earliestDeadline + 250 &&
        now - lastAutoCloseTriggerRef.current > 1500
      ) {
        lastAutoCloseTriggerRef.current = now;
        void refresh();
      }
    }, 500);
    return () => clearInterval(id);
  }, [hasTimer, earliestDeadline, refresh]);

  return {
    state,
    setState,
    connected,
    nowMs,
    error,
    refresh,
  };
}
