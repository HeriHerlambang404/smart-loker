"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Nfc,
  Plus,
  Radio,
  RotateCcw,
  Smartphone,
  X,
} from "lucide-react";
import type {
  LockerCreateRequest,
  LockerSize,
  LockerUnit,
} from "@/lib/locker-types";
import { suggestNextLockerId } from "@/lib/locker-engine";

interface CreateLockerModalProps {
  open: boolean;
  lockers: LockerUnit[];
  pending: LockerCreateRequest | null;
  busy: boolean;
  onClose: () => void;
  onStartCreate: (input: {
    lockerId: string;
    size: LockerSize;
    ownerName: string;
    cardLabel: string;
    cardType: string;
    requireCard: boolean;
  }) => Promise<string | null>;
  onRetryScan: () => Promise<void>;
  onCancelCreate: () => Promise<void>;
  onConfirmCreate: (opts: { openNow: boolean }) => Promise<string | null>;
}

export function CreateLockerModal({
  open,
  lockers,
  pending,
  busy,
  onClose,
  onStartCreate,
  onRetryScan,
  onCancelCreate,
  onConfirmCreate,
}: CreateLockerModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const idInputId = useId();
  const ownerInputId = useId();
  const requireCardId = useId();
  const openNowId = useId();
  const step2HeadingRef = useRef<HTMLHeadingElement | null>(null);

  const suggestedId = suggestNextLockerId(lockers);
  const [lockerId, setLockerId] = useState(suggestedId);
  const [ownerName, setOwnerName] = useState("");
  const [requireCard, setRequireCard] = useState(true);
  const [openNow, setOpenNow] = useState(false);
  const [errText, setErrText] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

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

  // Move focus to step 2 heading when transitioning from step 1 -> step 2
  useEffect(() => {
    if (pending && open) {
      step2HeadingRef.current?.focus();
    }
  }, [pending, open]);

  const currentStep = !pending
    ? 1
    : pending.capturedUid || !pending.requireCard
      ? 3
      : 2;

  async function handleStep1Submit(e: React.FormEvent) {
    e.preventDefault();
    setErrText(null);
    const err = await onStartCreate({
      lockerId,
      size: "M",
      ownerName,
      cardLabel: "Kunci Terenkripsi",
      cardType: "Tag NTAG / NFC",
      requireCard,
    });
    if (err) {
      setErrText(err);
    }
  }

  async function handleConfirm() {
    setErrText(null);
    const err = await onConfirmCreate({ openNow });
    if (err) {
      setErrText(err);
    } else {
      onClose();
    }
  }

  async function handleCloseModal() {
    if (pending) {
      await onCancelCreate();
    }
    onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      onClose={() => {
        void handleCloseModal();
      }}
      className="bw-dialog rounded-2xl p-0 shadow-2xl"
    >
      <div className="bw-scroller max-h-[88dvh] p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--bw-border)] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--bw-border-strong)] bg-[var(--bw-ink)] text-[var(--bw-ink-inverse)]">
              <Plus className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1
                id={titleId}
                className="text-base font-bold tracking-tight text-[var(--bw-ink)] sm:text-lg"
              >
                Buat Loker Baru
              </h1>
              <p className="text-xs text-[var(--bw-muted)]">
                Buat unit loker mahasiswa dan ikat kartu kunci NFC-nya lewat
                aplikasi Android.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--bw-border)] text-[var(--bw-muted)] hover:border-[var(--bw-border-strong)] hover:text-[var(--bw-ink)]"
            aria-label="Tutup dialog buat loker"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Multi-step progress indicator */}
        <nav aria-label="Tahapan pembuatan loker" className="mt-4">
          <ol className="grid grid-cols-3 gap-2 font-mono text-[11px]">
            {[
              { step: 1, label: "1. Detail Loker" },
              { step: 2, label: "2. Scan Android" },
              { step: 3, label: "3. Konfirmasi" },
            ].map((item) => {
              const isCurrent = currentStep === item.step;
              const isDone = currentStep > item.step;
              return (
                <li
                  key={item.step}
                  aria-current={isCurrent ? "step" : undefined}
                  className={`rounded-lg border px-2.5 py-1.5 text-center font-semibold ${
                    isCurrent
                      ? "border-[var(--bw-border-strong)] bg-[var(--bw-ink)] text-[var(--bw-ink-inverse)]"
                      : isDone
                        ? "border-[var(--bw-border-strong)] bg-[var(--bw-subtle)] text-[var(--bw-ink)]"
                        : "border-[var(--bw-border)] bg-[var(--bw-surface)] text-[var(--bw-muted)]"
                  }`}
                >
                  {item.label}
                </li>
              );
            })}
          </ol>
        </nav>

        {/* STEP 1: Locker Details Form */}
        {!pending && (
          <form onSubmit={handleStep1Submit} className="mt-5 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor={idInputId}
                  className="mb-1 block text-xs font-semibold text-[var(--bw-ink)]"
                >
                  Kode / Nomor Loker <span aria-hidden="true">*</span>
                </label>
                <input
                  id={idInputId}
                  name="lockerId"
                  type="text"
                  required
                  autoFocus
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  enterKeyHint="next"
                  value={lockerId}
                  onChange={(e) => setLockerId(e.target.value)}
                  placeholder="Contoh: L-07"
                  className="min-h-11 w-full rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-2 font-mono text-sm text-[var(--bw-ink)] focus:border-[var(--bw-border-strong)] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor={ownerInputId}
                  className="mb-1 block text-xs font-semibold text-[var(--bw-ink)]"
                >
                  Nama Pemilik / Keterangan
                </label>
                <input
                  id={ownerInputId}
                  name="ownerName"
                  type="text"
                  enterKeyHint="done"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Misal: Loker Mahasiswa / NIM"
                  className="min-h-11 w-full rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-2 text-sm text-[var(--bw-ink)] focus:border-[var(--bw-border-strong)] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl border border-[var(--bw-border)] bg-[var(--bw-subtle)] p-3">
              <input
                id={requireCardId}
                type="checkbox"
                checked={requireCard}
                onChange={(e) => setRequireCard(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0"
              />
              <label htmlFor={requireCardId} className="text-xs leading-snug">
                <strong className="block text-[var(--bw-ink)]">
                  Wajib scan kartu NFC menggunakan Aplikasi Android HP
                </strong>
                <span className="text-[var(--bw-muted)]">
                  Loker akan menunggu tap kartu fisik dari aplikasi{" "}
                  <strong>SmartLocker NFC (Android)</strong> sebelum diaktifkan.
                </span>
              </label>
            </div>

            {errText && (
              <p
                role="alert"
                className="rounded-lg border border-[var(--bw-border-strong)] bg-[var(--bw-ink)] px-3 py-2 text-xs text-[var(--bw-ink-inverse)]"
              >
                {errText}
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--bw-border)] pt-4">
              <button
                type="button"
                onClick={() => void handleCloseModal()}
                className="min-h-10 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface)] px-4 py-2 text-xs font-semibold text-[var(--bw-ink)]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--bw-border-strong)] bg-[var(--bw-ink)] px-4 py-2 text-xs font-semibold text-[var(--bw-ink-inverse)] disabled:opacity-40"
              >
                <Smartphone className="h-4 w-4" aria-hidden="true" />
                {requireCard
                  ? "Lanjut: Scan Kartu di Android"
                  : "Lanjut ke Konfirmasi"}
              </button>
            </div>
          </form>
        )}

        {/* STEP 2 & 3: Waiting for Android NFC Scan / Confirmation */}
        {pending && (
          <div className="mt-5 space-y-4">
            {pending.requireCard && !pending.capturedUid ? (
              <div className="flex flex-col items-center rounded-2xl border-2 border-dashed border-[var(--bw-border-strong)] bg-[var(--bw-subtle)] p-6 text-center">
                <div className="relative mb-3 flex h-16 w-16 items-center justify-center">
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 animate-ping rounded-full border border-[var(--bw-ink)] opacity-40"
                  />
                  <div className="relative flex h-14 w-14 items-center justify-center rounded-full bg-[var(--bw-ink)] text-[var(--bw-ink-inverse)]">
                    <Nfc className="h-7 w-7" aria-hidden="true" />
                  </div>
                </div>

                <h2
                  ref={step2HeadingRef}
                  tabIndex={-1}
                  className="text-base font-bold text-[var(--bw-ink)] focus:outline-none"
                >
                  Menunggu Scan Kartu dari Android NFC...
                </h2>
                <p className="mt-1 max-w-md text-xs text-[var(--bw-muted)]">
                  Buka aplikasi{" "}
                  <strong className="text-[var(--bw-ink)]">
                    SmartLocker NFC
                  </strong>{" "}
                  di HP Android kamu, lalu tempelkan kartu NFC ke belakang HP
                  untuk mengikat kunci ke loker{" "}
                  <strong className="font-mono text-[var(--bw-ink)]">
                    {pending.lockerId}
                  </strong>{" "}
                  ({pending.ownerName}).
                </p>

                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-1 font-mono text-[11px] text-[var(--bw-ink)]">
                    <Radio
                      className="h-3.5 w-3.5 animate-pulse"
                      aria-hidden="true"
                    />
                    Siap menerima tap NFC dari aplikasi Android...
                  </span>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border-2 border-[var(--bw-border-strong)] bg-[var(--bw-subtle)] p-5">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bw-ink)] text-[var(--bw-ink-inverse)]">
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2
                      ref={step2HeadingRef}
                      tabIndex={-1}
                      className="text-sm font-bold text-[var(--bw-ink)] focus:outline-none"
                    >
                      {pending.capturedUid
                        ? "Kartu NFC Berhasil Ditangkap dari HP!"
                        : "Loker Siap Dibuat (Tanpa Kartu Tetap)"}
                    </h2>
                    <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2">
                        <dt className="text-[10px] uppercase text-[var(--bw-muted)]">
                          Kode Loker
                        </dt>
                        <dd className="font-mono font-bold text-[var(--bw-ink)]">
                          {pending.lockerId}
                        </dd>
                      </div>
                      <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2">
                        <dt className="text-[10px] uppercase text-[var(--bw-muted)]">
                          Pemilik
                        </dt>
                        <dd className="truncate font-semibold text-[var(--bw-ink)]">
                          {pending.ownerName}
                        </dd>
                      </div>
                      {pending.capturedUid && (
                        <div className="col-span-2 rounded-lg border border-[var(--bw-border-strong)] bg-[var(--bw-surface)] p-2">
                          <dt className="text-[10px] uppercase text-[var(--bw-muted)]">
                            UID Kartu Tertangkap
                          </dt>
                          <dd className="font-mono text-sm font-bold text-[var(--bw-ink)]">
                            {pending.capturedUid}
                          </dd>
                        </div>
                      )}
                    </dl>

                    {pending.capturedUid && (
                      <div className="mt-3 flex items-center gap-2">
                        <input
                          id={openNowId}
                          type="checkbox"
                          checked={openNow}
                          onChange={(e) => setOpenNow(e.target.checked)}
                          className="h-4 w-4"
                        />
                        <label
                          htmlFor={openNowId}
                          className="text-xs text-[var(--bw-ink)]"
                        >
                          Langsung buka pintu loker sekarang (untuk langsung
                          menaruh <strong>file &amp; teks</strong>)
                        </label>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {errText && (
              <p
                role="alert"
                className="rounded-lg border border-[var(--bw-border-strong)] bg-[var(--bw-ink)] px-3 py-2 text-xs text-[var(--bw-ink-inverse)]"
              >
                {errText}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--bw-border)] pt-4">
              <button
                type="button"
                disabled={busy}
                onClick={() => void onCancelCreate()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--bw-ink)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Ubah Detail
              </button>

              <div className="flex items-center gap-2">
                {pending.capturedUid && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onRetryScan()}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--bw-ink)]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Scan Ulang
                  </button>
                )}

                <button
                  type="button"
                  disabled={
                    busy || (pending.requireCard && !pending.capturedUid)
                  }
                  onClick={() => void handleConfirm()}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--bw-border-strong)] bg-[var(--bw-ink)] px-4 py-2 text-xs font-semibold text-[var(--bw-ink-inverse)] disabled:opacity-40"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Buat &amp; Aktifkan Loker
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
