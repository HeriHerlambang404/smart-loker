"use client";

import {
  CheckCircle2,
  DoorClosed,
  FolderOpen,
  KeyRound,
  Lock,
  LockOpen,
  Package,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Wifi,
} from "lucide-react";
import type { LockerUnit, OperationMode } from "@/lib/locker-types";

interface LockerUnitCardProps {
  locker: LockerUnit;
  mode: OperationMode;
  canDelete: boolean;
  nowMs: number;
  busy: boolean;
  onRequestOpen: (lockerId: string) => void;
  onCloseDoor: (lockerId: string) => void;
  onForceRelease: (lockerId: string) => void;
  onDeleteLocker: (lockerId: string) => void;
  onOpenVault: (lockerId: string) => void;
}

export function LockerUnitCard({
  locker,
  mode,
  canDelete,
  nowMs,
  busy,
  onRequestOpen,
  onCloseDoor,
  onForceRelease,
  onDeleteLocker,
  onOpenVault,
}: LockerUnitCardProps) {
  const isRecentAlert =
    locker.lastAlertAt !== null && nowMs - locker.lastAlertAt < 2500;

  const remainingSeconds =
    locker.doorOpen && locker.autoCloseAt
      ? Math.max(0, Math.ceil((locker.autoCloseAt - nowMs) / 1000))
      : null;

  const activeOwner =
    locker.isPersonalKeyLocker || mode === "ASSIGNED_FIXED"
      ? locker.assignedLabel ?? locker.boundLabel
      : locker.boundLabel ?? locker.assignedLabel;
  const activeUid =
    locker.isPersonalKeyLocker || mode === "ASSIGNED_FIXED"
      ? locker.assignedUid ?? locker.boundUid
      : locker.boundUid ?? locker.assignedUid;

  const isOccupied =
    locker.isPersonalKeyLocker || mode === "ASSIGNED_FIXED"
      ? Boolean(locker.assignedUid) && !locker.doorOpen
      : locker.status === "OCCUPIED";

  const textCount = locker.vaultSummary?.texts ?? 0;
  const fileCount = locker.vaultSummary?.files ?? 0;
  const totalVaultItems = textCount + fileCount;
  const openedByOther = Boolean(locker.doorOpen && locker.openedByOtherBrowser);
  const needsVerify = Boolean(locker.doorOpen && locker.needsBrowserVerification);
  const canOperateOpenVault = Boolean(
    locker.doorOpen && !openedByOther && !needsVerify
  );

  const frameClass = isRecentAlert
    ? "border-2 border-[var(--bw-border-strong)] animate-alert-shake shadow-sm"
    : locker.doorOpen
      ? "border border-[var(--bw-border-strong)]"
      : "border border-[var(--bw-border)] hover:border-[var(--bw-border-strong)]";

  const statusLabel = isRecentAlert
    ? "DITOLAK"
    : locker.doorOpen
      ? locker.status === "RETRIEVING"
        ? "AMBIL"
        : "TERBUKA"
      : isOccupied
        ? "TERKUNCI"
        : "KOSONG";

  const statusBadgeClass = isRecentAlert
    ? "border-[var(--bw-border-strong)] bg-[var(--bw-ink)] text-[var(--bw-ink-inverse)]"
    : locker.doorOpen
      ? "border-dashed border-[var(--bw-border-strong)] bg-[var(--bw-surface)] text-[var(--bw-ink)]"
      : isOccupied
        ? "border-[var(--bw-border-strong)] bg-[var(--bw-ink)] text-[var(--bw-ink-inverse)]"
        : "border-[var(--bw-border)] bg-[var(--bw-subtle)] text-[var(--bw-muted)]";

  return (
    <article
      className={`flex flex-col rounded-xl bg-[var(--bw-surface)] p-3 transition-colors ${frameClass}`}
    >
      {/* Top Unit Header */}
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className={`inline-block h-2.5 w-2.5 rounded-full ${
              isRecentAlert
                ? "bg-[var(--bw-ink)] animate-ping"
                : locker.doorOpen
                  ? "border-2 border-[var(--bw-ink)] bg-transparent animate-pulse"
                  : isOccupied
                    ? "bg-[var(--bw-ink)]"
                    : "border border-[var(--bw-muted)] bg-transparent"
            }`}
          />
          <span className="font-mono text-sm font-bold tracking-tight text-[var(--bw-ink)]">
            {locker.id}
          </span>
        </div>

        <span
          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider ${statusBadgeClass}`}
        >
          {statusLabel}
        </span>
      </div>

      {/* 3D Locker Compartment & Swinging Door */}
      <div className="locker-bay-perspective relative h-36 w-full overflow-hidden rounded-lg border border-[var(--bw-border)] bg-[var(--bw-subtle)]">
        {/* Interior Bay (visible when door swings open) */}
        <div className="bw-hatch-bg absolute inset-0 flex flex-col items-center justify-center p-3 text-center">
          {locker.boundUid || locker.assignedUid ? (
            <>
              <div className="mb-1.5 flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--bw-border-strong)] bg-[var(--bw-surface)] text-[var(--bw-ink)]">
                {openedByOther ? (
                  <Lock className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Package className="h-4 w-4" aria-hidden="true" />
                )}
              </div>
              <p className="text-xs font-semibold text-[var(--bw-ink)]">
                {openedByOther
                  ? "Sedang dibuka di perangkat lain"
                  : needsVerify
                    ? "Tap kartu di perangkat ini untuk buka"
                    : locker.status === "RETRIEVING"
                      ? "Silakan ambil / kelola isi"
                      : "Pintu terbuka — siap isi file & teks"}
              </p>
              {activeOwner && (
                <p className="mt-0.5 max-w-full truncate text-[11px] text-[var(--bw-muted)]">
                  Pemilik: {activeOwner}
                </p>
              )}
              {!openedByOther && !needsVerify && totalVaultItems > 0 && (
                <p className="mt-1 rounded border border-[var(--bw-border-strong)] bg-[var(--bw-surface)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--bw-ink)]">
                  {textCount} Teks &bull; {fileCount} File
                </p>
              )}
              {!openedByOther && !needsVerify && locker.itemNote && (
                <p className="mt-1 rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--bw-ink)]">
                  {locker.itemNote}
                </p>
              )}
            </>
          ) : (
            <>
              <CheckCircle2
                className="mb-1 h-6 w-6 text-[var(--bw-ink)]"
                aria-hidden="true"
              />
              <p className="text-xs font-medium text-[var(--bw-muted)]">
                Kompartemen Kosong
              </p>
            </>
          )}
          {remainingSeconds !== null && (
            <span className="mt-2 rounded-full border border-[var(--bw-border-strong)] bg-[var(--bw-ink)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--bw-ink-inverse)]">
              Auto-tutup: {remainingSeconds}d
            </span>
          )}
        </div>

        {/* Swinging Door Panel */}
        <div
          data-open={locker.doorOpen}
          className={`locker-door-3d absolute inset-0 flex flex-col justify-between rounded-lg border p-3 ${
            isRecentAlert
              ? "border-[var(--bw-border-strong)] bg-[var(--bw-ink)] text-[var(--bw-ink-inverse)]"
              : isOccupied
                ? "border-[var(--bw-border-strong)] bg-[var(--bw-subtle)] text-[var(--bw-ink)]"
                : "border-[var(--bw-border)] bg-[var(--bw-surface)] text-[var(--bw-ink)]"
          }`}
        >
          {/* Louver vents & NFC pad */}
          <div className="flex items-start justify-between">
            <div className="space-y-1 pt-0.5" aria-hidden="true">
              <div className="h-[2px] w-7 rounded-full bg-current opacity-25" />
              <div className="h-[2px] w-7 rounded-full bg-current opacity-25" />
              <div className="h-[2px] w-7 rounded-full bg-current opacity-25" />
            </div>

            <div className="flex items-center gap-1 rounded border border-current/25 px-1.5 py-0.5 font-mono text-[10px] opacity-80">
              <Wifi className="h-3 w-3 rotate-90" aria-hidden="true" />
              <span>NFC</span>
            </div>
          </div>

          {/* Center Lock Status & Owner */}
          <div className="my-auto flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                {isRecentAlert ? (
                  <ShieldAlert
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                ) : locker.locked ? (
                  <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <LockOpen
                    className="h-4 w-4 shrink-0 opacity-70"
                    aria-hidden="true"
                  />
                )}
                <span className="truncate text-xs font-semibold">
                  {activeOwner ?? "Siap Pakai"}
                </span>
              </div>
              {!activeUid && (
                <p className="mt-1 truncate font-mono text-[11px] opacity-65">
                  Tap kartu untuk klaim
                </p>
              )}
              {(locker.isPersonalKeyLocker || totalVaultItems > 0) && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  {locker.isPersonalKeyLocker && (
                    <span className="inline-flex items-center gap-0.5 rounded border border-current/25 px-1.5 py-0.5 font-mono text-[9px] font-semibold">
                      <KeyRound className="h-2.5 w-2.5" aria-hidden="true" />
                      Key Tersimpan
                    </span>
                  )}
                  {totalVaultItems > 0 && (
                    <span className="rounded border border-current/25 px-1.5 py-0.5 font-mono text-[9px] font-semibold">
                      {textCount} Teks &bull; {fileCount} File
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Minimalist Vertical Handle */}
            <div
              aria-hidden="true"
              className="flex flex-col items-center justify-center rounded border border-current/25 px-1 py-3"
            >
              <span className="h-4 w-[3px] rounded-full bg-current opacity-65" />
            </div>
          </div>

          {/* Bottom metadata */}
          <div className="flex items-center justify-between font-mono text-[10px] opacity-60">
            <span className="truncate">{locker.lastEventText ?? "Standby"}</span>
            <span>13.56MHz</span>
          </div>
        </div>
      </div>

      {/* Non-rotating Control Footer */}
      <div className="mt-2.5 flex items-center gap-1.5">
        {openedByOther ? (
          <button
            type="button"
            disabled
            className="flex min-h-8 flex-1 cursor-not-allowed items-center justify-center gap-1.5 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-subtle)] px-2.5 py-1.5 text-xs font-semibold text-[var(--bw-muted)] opacity-80"
          >
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            Dibuka Perangkat Lain
          </button>
        ) : needsVerify ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => onRequestOpen(locker.id)}
            className="flex min-h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--bw-border-strong)] bg-[var(--bw-ink)] px-2.5 py-1.5 text-xs font-semibold text-[var(--bw-ink-inverse)] transition hover:opacity-85 disabled:opacity-40"
          >
            <LockOpen className="h-3.5 w-3.5" aria-hidden="true" />
            Buka dengan Kartu
          </button>
        ) : canOperateOpenVault ? (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => onOpenVault(locker.id)}
              className="flex min-h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--bw-border-strong)] bg-[var(--bw-ink)] px-2.5 py-1.5 text-xs font-semibold text-[var(--bw-ink-inverse)] transition hover:opacity-85 disabled:opacity-40"
            >
              <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
              File &amp; Teks ({totalVaultItems})
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onCloseDoor(locker.id)}
              aria-label={`Tutup dan kunci loker ${locker.id}`}
              className="flex min-h-8 items-center justify-center gap-1 rounded-lg border border-[var(--bw-border-strong)] bg-[var(--bw-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--bw-ink)] transition hover:bg-[var(--bw-subtle)] disabled:opacity-40"
            >
              <DoorClosed className="h-3.5 w-3.5" aria-hidden="true" />
              Kunci
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => onRequestOpen(locker.id)}
            className="flex min-h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--bw-border-strong)] bg-[var(--bw-ink)] px-2.5 py-1.5 text-xs font-semibold text-[var(--bw-ink-inverse)] transition hover:opacity-85 disabled:opacity-40"
          >
            <LockOpen className="h-3.5 w-3.5" aria-hidden="true" />
            Buka Loker
          </button>
        )}

        {(locker.boundUid || locker.doorOpen || totalVaultItems > 0) &&
          !openedByOther &&
          !needsVerify &&
          mode === "PUBLIC_DYNAMIC" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onForceRelease(locker.id)}
            aria-label={`Kosongkan isi loker ${locker.id}`}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface)] text-[var(--bw-ink)] transition hover:border-[var(--bw-border-strong)] disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}

        {canDelete && !locker.doorOpen && !locker.boundUid && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onDeleteLocker(locker.id)}
            aria-label={`Hapus unit loker ${locker.id}`}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface)] text-[var(--bw-muted)] transition hover:border-[var(--bw-border-strong)] hover:text-[var(--bw-ink)] disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </article>
  );
}
