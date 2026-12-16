"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Nfc, Plus, Radio, Timer } from "lucide-react";
import type { LockerSize, LockerSystemState } from "@/lib/locker-types";
import { playSoundCue } from "@/lib/sound";
import { useLockerStream } from "@/lib/use-locker-stream";
import { CreateLockerModal } from "./CreateLockerModal";
import { LockerUnitCard } from "./LockerUnitCard";
import { LockerVaultModal } from "./LockerVaultModal";
import { ThemeToggle } from "./ThemeToggle";
import { UnlockLockerModal } from "./UnlockLockerModal";

export function LockerDashboard() {
  const { state, setState, nowMs, error } = useLockerStream();
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createModalKey, setCreateModalKey] = useState(0);
  const [unlockState, setUnlockState] = useState<{
    lockerId: string;
    startedAt: number;
  } | null>(null);
  const [openVaultLockerId, setOpenVaultLockerId] = useState<string | null>(
    null
  );
  const [lastAutoOpenedScanId, setLastAutoOpenedScanId] = useState<
    string | null
  >(null);
  const [busy, setBusy] = useState(false);

  const autoCloseSelectId = useId();
  const lastPlayedScanIdRef = useRef<string | null>(null);

  useEffect(() => {
    const ev = state?.lastScanEvent;
    if (!ev) return;
    if (lastPlayedScanIdRef.current === null) {
      lastPlayedScanIdRef.current = ev.id;
      return;
    }
    if (ev.id !== lastPlayedScanIdRef.current) {
      lastPlayedScanIdRef.current = ev.id;
      if (ev.outcome === "DENIED" || ev.outcome === "FULL") {
        playSoundCue("denied");
      } else if (ev.outcome === "ENROLLED_CAPTURE") {
        playSoundCue("enroll");
      } else {
        playSoundCue("success");
      }
    }
  }, [state?.lastScanEvent]);

  if (state && lastAutoOpenedScanId === null) {
    setLastAutoOpenedScanId(state.lastScanEvent?.id ?? "__ready__");
  } else if (
    state?.lastScanEvent &&
    lastAutoOpenedScanId !== null &&
    state.lastScanEvent.id !== lastAutoOpenedScanId
  ) {
    setLastAutoOpenedScanId(state.lastScanEvent.id);
    if (
      (state.lastScanEvent.outcome === "GRANTED_OPEN" ||
        state.lastScanEvent.outcome === "GRANTED_RETURN") &&
      state.lastScanEvent.lockerId
    ) {
      const unlockedLocker = state.lockers.find(
        (l) => l.id === state.lastScanEvent?.lockerId
      );
      if (unlockedLocker?.openedByCurrentBrowser) {
        setUnlockState(null);
        setOpenVaultLockerId(state.lastScanEvent.lockerId);
      }
    }
  }

  async function postVaultAction(
    payload: Record<string, unknown>
  ): Promise<string | null> {
    setBusy(true);
    try {
      const res = await fetch("/api/vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setState(data as LockerSystemState);
        return null;
      }
      if ((data as { state?: LockerSystemState }).state) {
        setState((data as { state: LockerSystemState }).state);
      }
      return (data as { error?: string }).error ?? "Gagal menyimpan isi loker.";
    } finally {
      setBusy(false);
    }
  }

  async function postLockerAction(
    payload: Record<string, unknown>
  ): Promise<{ ok: boolean; error?: string }> {
    setBusy(true);
    try {
      const res = await fetch("/api/lockers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setState(data as LockerSystemState);
        return { ok: true };
      }
      if ((data as { state?: LockerSystemState }).state) {
        setState((data as { state: LockerSystemState }).state);
      }
      return {
        ok: false,
        error: (data as { error?: string }).error ?? "Permintaan gagal.",
      };
    } finally {
      setBusy(false);
    }
  }

  if (!state) {
    return (
      <main className="locker-grid-bg flex min-h-dvh items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-[var(--bw-border-strong)] bg-[var(--bw-surface)] px-8 py-7 text-center shadow-lg">
          <Radio
            className="h-7 w-7 animate-spin text-[var(--bw-ink)]"
            aria-hidden="true"
          />
          <p className="text-sm font-medium text-[var(--bw-ink)]">
            Memuat loker penyimpanan mahasiswa...
          </p>
          {error && <p className="text-xs text-[var(--bw-muted)]">{error}</p>}
        </div>
      </main>
    );
  }

  const availableCount = state.lockers.filter(
    (l) => l.status === "AVAILABLE" && !l.doorOpen
  ).length;
  const openCount = state.lockers.filter((l) => l.doorOpen).length;
  const lockedCount = state.lockers.filter(
    (l) => l.locked && !l.doorOpen
  ).length;

  return (
    <div className="locker-grid-bg min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-[var(--bw-border)] bg-[var(--bw-surface)]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--bw-border-strong)] bg-[var(--bw-ink)] text-[var(--bw-ink-inverse)]">
              <Nfc className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-[var(--bw-ink)] sm:text-lg">
                SmartLocker Mahasiswa
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ThemeToggle />

            <button
              type="button"
              onClick={() => {
                setCreateModalKey((k) => k + 1);
                setCreateModalOpen(true);
              }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--bw-border-strong)] bg-[var(--bw-ink)] px-3.5 py-1.5 text-xs font-semibold text-[var(--bw-ink-inverse)] transition hover:opacity-85"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Buat Loker Baru
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6">
        <section
          aria-label="Ringkasan status loker"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-3.5"
        >
          <div className="flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-subtle)] px-2.5 py-1">
            <Timer
              className="h-3.5 w-3.5 text-[var(--bw-muted)]"
              aria-hidden="true"
            />
            <label
              htmlFor={autoCloseSelectId}
              className="text-xs text-[var(--bw-muted)]"
            >
              Auto-Tutup:
            </label>
            <select
              id={autoCloseSelectId}
              value={state.autoCloseSeconds}
              onChange={(e) =>
                void postLockerAction({
                  action: "set_autoclose",
                  seconds: Number(e.target.value),
                })
              }
              className="bg-transparent font-mono text-xs font-semibold text-[var(--bw-ink)] focus:outline-none"
            >
              <option value={0}>Manual</option>
              <option value={5}>5 detik</option>
              <option value={8}>8 detik</option>
              <option value={15}>15 detik</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
            <span className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-subtle)] px-2.5 py-1 text-[var(--bw-ink)]">
              Kosong: <strong>{availableCount}</strong>
            </span>
            <span className="rounded-lg border border-[var(--bw-border-strong)] bg-[var(--bw-ink)] px-2.5 py-1 text-[var(--bw-ink-inverse)]">
              Terkunci: <strong>{lockedCount}</strong>
            </span>
            <span className="rounded-lg border border-dashed border-[var(--bw-border-strong)] bg-[var(--bw-surface)] px-2.5 py-1 text-[var(--bw-ink)]">
              Terbuka: <strong>{openCount}</strong>
            </span>
          </div>
        </section>

        <main className="rounded-2xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--bw-border)] pb-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--bw-ink)]">
              Rak Loker Penyimpanan Mahasiswa ({state.lockers.length} Unit)
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {state.lockers.map((locker) => (
              <LockerUnitCard
                key={locker.id}
                locker={locker}
                mode={state.mode}
                canDelete={state.lockers.length > 1}
                nowMs={nowMs}
                busy={busy}
                onRequestOpen={(id) => {
                  setUnlockState({ lockerId: id, startedAt: Date.now() });
                  void postLockerAction({
                    action: "select_target",
                    lockerId: id,
                  }).then((res) => {
                    if (!res.ok) {
                      setUnlockState(null);
                    }
                  });
                }}
                onCloseDoor={(id) =>
                  void postLockerAction({ action: "close", lockerId: id })
                }
                onForceRelease={(id) =>
                  void postLockerAction({
                    action: "force_release",
                    lockerId: id,
                  })
                }
                onDeleteLocker={(id) =>
                  void postLockerAction({
                    action: "delete_locker",
                    lockerId: id,
                  })
                }
                onOpenVault={(id) => setOpenVaultLockerId(id)}
              />
            ))}

            {/* Add New Locker Dashed Slot Card */}
            <button
              type="button"
              onClick={() => {
                setCreateModalKey((k) => k + 1);
                setCreateModalOpen(true);
              }}
              className="flex min-h-[228px] flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[var(--bw-border)] bg-[var(--bw-subtle)]/60 p-4 text-center transition hover:border-[var(--bw-border-strong)] hover:bg-[var(--bw-subtle)]"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--bw-border-strong)] bg-[var(--bw-surface)] text-[var(--bw-ink)]">
                <Plus className="h-5 w-5" aria-hidden="true" />
              </div>
              <span className="text-xs font-bold text-[var(--bw-ink)]">
                + Buat Loker Baru
              </span>
              <span className="max-w-[190px] text-[11px] text-[var(--bw-muted)]">
                Tambah loker mahasiswa &amp; scan kartu kunci di aplikasi Android
              </span>
            </button>
          </div>
        </main>
      </div>

      <CreateLockerModal
        key={createModalKey}
        open={createModalOpen}
        lockers={state.lockers}
        pending={state.pendingCreateLocker}
        busy={busy}
        onClose={() => setCreateModalOpen(false)}
        onStartCreate={async (input: {
          lockerId: string;
          size: LockerSize;
          ownerName: string;
          cardLabel: string;
          cardType: string;
          requireCard: boolean;
        }) => {
          const res = await postLockerAction({
            action: "create_start",
            ...input,
          });
          return res.ok ? null : (res.error ?? "Gagal memulai scan.");
        }}
        onRetryScan={async () => {
          await postLockerAction({ action: "create_retry_scan" });
        }}
        onCancelCreate={async () => {
          await postLockerAction({ action: "create_cancel" });
        }}
        onConfirmCreate={async (opts) => {
          const targetNewId = state.pendingCreateLocker?.lockerId ?? null;
          const res = await postLockerAction({
            action: "create_confirm",
            switchToFixed: false,
            openNow: opts.openNow,
          });
          if (res.ok && opts.openNow && targetNewId) {
            setOpenVaultLockerId(targetNewId);
          }
          return res.ok ? null : (res.error ?? "Gagal membuat loker.");
        }}
      />

      <UnlockLockerModal
        open={Boolean(
          unlockState &&
            state.lockers.some(
              (l) =>
                l.id === unlockState.lockerId &&
                (!l.doorOpen || l.needsBrowserVerification) &&
                !l.openedByOtherBrowser
            )
        )}
        locker={
          unlockState
            ? state.lockers.find((l) => l.id === unlockState.lockerId) ?? null
            : null
        }
        startedAt={unlockState?.startedAt ?? 0}
        lastScanEvent={state.lastScanEvent}
        onClose={() => {
          setUnlockState(null);
          if (state.targetLockerId) {
            void postLockerAction({
              action: "select_target",
              lockerId: null,
            });
          }
        }}
        onEnsureTarget={(id) => {
          void postLockerAction({
            action: "select_target",
            lockerId: id,
          });
        }}
      />

      <LockerVaultModal
        open={Boolean(
          openVaultLockerId &&
            state.lockers.some(
              (l) =>
                l.id === openVaultLockerId &&
                l.doorOpen &&
                !l.openedByOtherBrowser &&
                !l.needsBrowserVerification
            )
        )}
        locker={
          openVaultLockerId
            ? state.lockers.find((l) => l.id === openVaultLockerId) ?? null
            : null
        }
        busy={busy}
        onClose={() => setOpenVaultLockerId(null)}
        onCloseAndLock={async (lockerId) => {
          await postLockerAction({ action: "close", lockerId });
          setOpenVaultLockerId(null);
        }}
        onAddText={async (input) =>
          postVaultAction({ action: "add_text", ...input })
        }
        onAddFile={async (input) =>
          postVaultAction({ action: "add_file", ...input })
        }
        onDeleteItem={async (lockerId, itemId) =>
          postVaultAction({ action: "delete_item", lockerId, itemId })
        }
        onPauseAutoClose={async (lockerId) => {
          await postLockerAction({ action: "pause_autoclose", lockerId });
        }}
      />
    </div>
  );
}
