"use client";

import { useEffect, useId, useRef } from "react";
import { LockOpen, Nfc, Radio, ShieldAlert, X } from "lucide-react";
import type { LockerUnit, ScanEventSummary } from "@/lib/locker-types";

interface UnlockLockerModalProps {
  open: boolean;
  locker: LockerUnit | null;
  startedAt: number;
  lastScanEvent: ScanEventSummary | null;
  onClose: () => void;
  onEnsureTarget: (lockerId: string) => void;
}

export function UnlockLockerModal({
  open,
  locker,
  startedAt,
  lastScanEvent,
  onClose,
  onEnsureTarget,
}: UnlockLockerModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const lastDeniedIdRef = useRef<string | null>(null);

  const waitingScan = Boolean(
    open &&
      locker &&
      (!locker.doorOpen || locker.needsBrowserVerification) &&
      !locker.openedByOtherBrowser
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (waitingScan && !dialog.open) {
      dialog.showModal();
    } else if (!waitingScan && dialog.open) {
      dialog.close();
    }
  }, [waitingScan]);

  const isDenied = Boolean(
    waitingScan &&
      lastScanEvent &&
      lastScanEvent.timestamp >= startedAt &&
      (lastScanEvent.outcome === "DENIED" || lastScanEvent.outcome === "FULL")
  );

  useEffect(() => {
    if (!isDenied || !locker || !lastScanEvent) return;
    if (lastDeniedIdRef.current === lastScanEvent.id) return;
    lastDeniedIdRef.current = lastScanEvent.id;
    onEnsureTarget(locker.id);
  }, [isDenied, locker, lastScanEvent, onEnsureTarget]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
      pressedOutside = false;
    };

    dialog.addEventListener("pointerdown", onDown);
    dialog.addEventListener("pointerup", onUp);
    return () => {
      dialog.removeEventListener("pointerdown", onDown);
      dialog.removeEventListener("pointerup", onUp);
    };
  }, []);

  if (!waitingScan || !locker) {
    return (
      <dialog
        ref={dialogRef}
        closedby="any"
        aria-labelledby={titleId}
        onClose={onClose}
        className="bw-dialog rounded-2xl p-0 shadow-2xl"
      />
    );
  }

  const deniedMessage = isDenied
    ? lastScanEvent?.outcome === "FULL"
      ? lastScanEvent.message
      : "Akses kartu ditolak! Kartu tidak cocok."
    : null;

  const ownerLabel = locker.assignedLabel || locker.boundLabel;

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      onClose={onClose}
      className="bw-dialog rounded-2xl p-0 shadow-2xl"
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--bw-border)] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--bw-border-strong)] bg-[var(--bw-ink)] text-[var(--bw-ink-inverse)]">
              <LockOpen className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1
                id={titleId}
                className="text-base font-bold tracking-tight text-[var(--bw-ink)] sm:text-lg"
              >
                Buka Loker {locker.id}
              </h1>
              <p className="text-xs text-[var(--bw-muted)]">
                {ownerLabel
                  ? `Terdaftar untuk ${ownerLabel}`
                  : "Loker siap diklaim"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--bw-border)] text-[var(--bw-muted)] hover:border-[var(--bw-border-strong)] hover:text-[var(--bw-ink)]"
            aria-label="Tutup dialog buka loker"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 flex flex-col items-center rounded-2xl border-2 border-dashed border-[var(--bw-border-strong)] bg-[var(--bw-subtle)] p-6 text-center">
          <div className="relative mb-3 flex h-16 w-16 items-center justify-center">
            <span
              aria-hidden="true"
              className="absolute inset-0 animate-ping rounded-full border border-[var(--bw-ink)] opacity-40"
            />
            <div className="relative flex h-14 w-14 items-center justify-center rounded-full bg-[var(--bw-ink)] text-[var(--bw-ink-inverse)]">
              <Nfc className="h-7 w-7" aria-hidden="true" />
            </div>
          </div>

          <h2 className="text-sm font-bold text-[var(--bw-ink)]">
            Tap Kartu Kunci NFC di Aplikasi Android
          </h2>
          <p className="mt-1 max-w-sm text-xs leading-relaxed text-[var(--bw-muted)]">
            Buka aplikasi <strong className="text-[var(--bw-ink)]">SmartLocker NFC</strong> di HP Android, lalu tempelkan kartu kunci untuk membuka pintu loker{" "}
            <strong className="font-mono text-[var(--bw-ink)]">{locker.id}</strong>.
          </p>

          <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-1 font-mono text-[11px] text-[var(--bw-ink)]">
            <Radio className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
            Menunggu scan kartu kunci...
          </span>
        </div>

        {deniedMessage && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl border-2 border-[var(--bw-border-strong)] bg-[var(--bw-ink)] px-3.5 py-2.5 text-xs text-[var(--bw-ink-inverse)]"
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{deniedMessage}</span>
          </div>
        )}

        <div className="mt-5 flex items-center justify-end gap-2 border-t border-[var(--bw-border)] pt-4">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="min-h-9 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface)] px-4 py-1.5 text-xs font-semibold text-[var(--bw-ink)] hover:border-[var(--bw-border-strong)]"
          >
            Batal
          </button>
        </div>
      </div>
    </dialog>
  );
}
