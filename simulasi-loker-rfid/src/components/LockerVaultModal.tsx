"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  FileText,
  FolderOpen,
  KeyRound,
  Lock,
  Paperclip,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { LockerUnit, LockerVaultItem } from "@/lib/locker-types";

interface LockerVaultModalProps {
  open: boolean;
  locker: LockerUnit | null;
  busy: boolean;
  onClose: () => void;
  onCloseAndLock: (lockerId: string) => Promise<void>;
  onAddText: (input: {
    lockerId: string;
    title: string;
    textContent: string;
  }) => Promise<string | null>;
  onAddFile: (input: {
    lockerId: string;
    title: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    contentBase64: string;
  }) => Promise<string | null>;
  onDeleteItem: (lockerId: string, itemId: string) => Promise<string | null>;
  onPauseAutoClose: (lockerId: string) => Promise<void>;
}

const MAX_FILE_BYTES = 2 * 1024 * 1024;

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Gagal membaca file dari perangkat."));
    reader.readAsDataURL(file);
  });
}

function downloadVaultFile(item: LockerVaultItem) {
  if (!item.contentBase64) return;
  const binary = atob(item.contentBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], {
    type: item.mimeType || "application/octet-stream",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = item.fileName || `${item.title || "file"}.bin`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function LockerVaultModal({
  open,
  locker,
  busy,
  onClose,
  onCloseAndLock,
  onAddText,
  onAddFile,
  onDeleteItem,
  onPauseAutoClose,
}: LockerVaultModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const textTitleId = useId();
  const textBodyId = useId();
  const fileTitleId = useId();
  const fileInputId = useId();
  const filePickerRef = useRef<HTMLInputElement | null>(null);
  const pausedLockerRef = useRef<string | null>(null);

  const [composeTab, setComposeTab] = useState<"text" | "file">("text");
  const [textTitle, setTextTitle] = useState("");
  const [textBody, setTextBody] = useState("");
  const [fileTitle, setFileTitle] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [statusMsg, setStatusMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && locker && !dialog.open) {
      dialog.showModal();
    } else if ((!open || !locker) && dialog.open) {
      dialog.close();
    }
  }, [open, locker]);

  useEffect(() => {
    if (!open || !locker?.doorOpen) {
      pausedLockerRef.current = null;
      return;
    }
    if (locker.autoCloseAt !== null && pausedLockerRef.current !== locker.id) {
      pausedLockerRef.current = locker.id;
      void onPauseAutoClose(locker.id);
    }
  }, [open, locker?.id, locker?.doorOpen, locker?.autoCloseAt, onPauseAutoClose]);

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

  if (!locker) {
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

  const items = locker.vaultItems ?? [];
  const keyMask = locker.assignedUid ?? locker.boundUid;

  async function handleSaveText(e: React.FormEvent) {
    e.preventDefault();
    if (!locker) return;
    setStatusMsg(null);
    if (!textBody.trim()) {
      setStatusMsg({ type: "err", text: "Isi catatan teks wajib diisi." });
      return;
    }

    const err = await onAddText({
      lockerId: locker.id,
      title: textTitle,
      textContent: textBody,
    });
    if (err) {
      setStatusMsg({ type: "err", text: err });
      return;
    }
    setTextTitle("");
    setTextBody("");
    setStatusMsg({
      type: "ok",
      text: "Catatan teks tersimpan terenkripsi di loker.",
    });
  }

  async function handleSaveFile(e: React.FormEvent) {
    e.preventDefault();
    if (!locker) return;
    setStatusMsg(null);
    if (!selectedFile) {
      setStatusMsg({ type: "err", text: "Pilih file terlebih dahulu." });
      return;
    }
    if (selectedFile.size > MAX_FILE_BYTES) {
      setStatusMsg({
        type: "err",
        text: "Ukuran file melebihi batas 2 MB per file.",
      });
      return;
    }

    try {
      const contentBase64 = await readFileAsBase64(selectedFile);
      const err = await onAddFile({
        lockerId: locker.id,
        title: fileTitle || selectedFile.name,
        fileName: selectedFile.name,
        mimeType: selectedFile.type || "application/octet-stream",
        sizeBytes: selectedFile.size,
        contentBase64,
      });
      if (err) {
        setStatusMsg({ type: "err", text: err });
        return;
      }
      setFileTitle("");
      setSelectedFile(null);
      if (filePickerRef.current) {
        filePickerRef.current.value = "";
      }
      setStatusMsg({
        type: "ok",
        text: `File "${selectedFile.name}" berhasil disimpan terenkripsi.`,
      });
    } catch (err) {
      setStatusMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal mengunggah file.",
      });
    }
  }

  function handleCopyText(item: LockerVaultItem) {
    if (!item.textContent) return;
    void navigator.clipboard?.writeText(item.textContent);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 1600);
  }

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      onClose={onClose}
      className="bw-dialog rounded-2xl p-0 shadow-2xl"
    >
      <div className="bw-scroller max-h-[90dvh] p-5 sm:p-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[var(--bw-border)] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--bw-border-strong)] bg-[var(--bw-ink)] text-[var(--bw-ink-inverse)]">
              <FolderOpen className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1
                  id={titleId}
                  className="text-base font-bold tracking-tight text-[var(--bw-ink)] sm:text-lg"
                >
                  Isi Loker {locker.id}
                </h1>
                <span className="rounded-full border border-dashed border-[var(--bw-border-strong)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--bw-ink)]">
                  {locker.doorOpen ? "TERBUKA" : "TERKUNCI"}
                </span>
              </div>
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--bw-muted)]">
                <span>
                  Pemilik:{" "}
                  <strong className="text-[var(--bw-ink)]">
                    {locker.assignedLabel || locker.boundLabel || "Tamu"}
                  </strong>
                </span>
                {keyMask && (
                  <span className="inline-flex items-center gap-1 rounded border border-[var(--bw-border)] bg-[var(--bw-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--bw-ink)]">
                    <KeyRound className="h-3 w-3" aria-hidden="true" />
                    Kunci Terenkripsi
                  </span>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--bw-border)] text-[var(--bw-muted)] hover:border-[var(--bw-border-strong)] hover:text-[var(--bw-ink)]"
            aria-label="Tutup jendela isi loker"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {!locker.doorOpen ? (
          <div className="mt-5 rounded-xl border-2 border-[var(--bw-border-strong)] bg-[var(--bw-subtle)] p-6 text-center">
            <Lock className="mx-auto mb-2 h-8 w-8 text-[var(--bw-ink)]" aria-hidden="true" />
            <h2 className="text-sm font-bold text-[var(--bw-ink)]">
              Loker Masih Terkunci
            </h2>
            <p className="mt-1 text-xs text-[var(--bw-muted)]">
              Tap kartu NFC kunci di aplikasi Android untuk membuka loker{" "}
              <strong className="font-mono text-[var(--bw-ink)]">{locker.id}</strong>{" "}
              dan melihat file/teks di dalamnya.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid gap-5 lg:grid-cols-[310px_1fr]">
            {/* Left column: Add Text or Upload File */}
            <div className="space-y-3 rounded-xl border border-[var(--bw-border)] bg-[var(--bw-subtle)] p-4">
              <div className="flex rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface)] p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setComposeTab("text")}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 transition ${
                    composeTab === "text"
                      ? "bg-[var(--bw-ink)] text-[var(--bw-ink-inverse)]"
                      : "text-[var(--bw-muted)] hover:text-[var(--bw-ink)]"
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  Simpan Teks
                </button>
                <button
                  type="button"
                  onClick={() => setComposeTab("file")}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 transition ${
                    composeTab === "file"
                      ? "bg-[var(--bw-ink)] text-[var(--bw-ink-inverse)]"
                      : "text-[var(--bw-muted)] hover:text-[var(--bw-ink)]"
                  }`}
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Taruh File
                </button>
              </div>

              {composeTab === "text" ? (
                <form onSubmit={handleSaveText} className="space-y-3">
                  <div>
                    <label
                      htmlFor={textTitleId}
                      className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--bw-muted)]"
                    >
                      Judul Catatan (Opsional)
                    </label>
                    <input
                      id={textTitleId}
                      type="text"
                      value={textTitle}
                      onChange={(e) => setTextTitle(e.target.value)}
                      placeholder="Misal: Password WiFi / Catatan Penting"
                      className="w-full rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-2 text-xs text-[var(--bw-ink)] focus:border-[var(--bw-border-strong)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={textBodyId}
                      className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--bw-muted)]"
                    >
                      Isi Teks <span aria-hidden="true">*</span>
                    </label>
                    <textarea
                      id={textBodyId}
                      rows={5}
                      required
                      value={textBody}
                      onChange={(e) => setTextBody(e.target.value)}
                      placeholder="Tulis teks, kode, atau link untuk disimpan aman di dalam loker ini..."
                      className="w-full rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-2 text-xs text-[var(--bw-ink)] focus:border-[var(--bw-border-strong)] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--bw-border-strong)] bg-[var(--bw-ink)] px-3 py-2 text-xs font-semibold text-[var(--bw-ink-inverse)] transition hover:opacity-85 disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Simpan Teks ke Loker
                  </button>
                </form>
              ) : (
                <form onSubmit={handleSaveFile} className="space-y-3">
                  <div>
                    <label
                      htmlFor={fileTitleId}
                      className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--bw-muted)]"
                    >
                      Label File (Opsional)
                    </label>
                    <input
                      id={fileTitleId}
                      type="text"
                      value={fileTitle}
                      onChange={(e) => setFileTitle(e.target.value)}
                      placeholder="Misal: Scan KTP / Tugas / Dokumen"
                      className="w-full rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-2 text-xs text-[var(--bw-ink)] focus:border-[var(--bw-border-strong)] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={fileInputId}
                      className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--bw-muted)]"
                    >
                      Pilih File (Maks. 2 MB)
                    </label>
                    <input
                      ref={filePickerRef}
                      id={fileInputId}
                      type="file"
                      onChange={(e) =>
                        setSelectedFile(e.target.files?.[0] ?? null)
                      }
                      className="w-full rounded-lg border border-dashed border-[var(--bw-border-strong)] bg-[var(--bw-surface)] p-2.5 text-xs text-[var(--bw-ink)] file:mr-2.5 file:rounded-md file:border file:border-[var(--bw-border-strong)] file:bg-[var(--bw-ink)] file:px-2.5 file:py-1 file:text-[11px] file:font-semibold file:text-[var(--bw-ink-inverse)]"
                    />
                    {selectedFile && (
                      <p className="mt-1.5 font-mono text-[11px] text-[var(--bw-ink)]">
                        {selectedFile.name} ({formatBytes(selectedFile.size)})
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={busy || !selectedFile}
                    className="flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--bw-border-strong)] bg-[var(--bw-ink)] px-3 py-2 text-xs font-semibold text-[var(--bw-ink-inverse)] transition hover:opacity-85 disabled:opacity-40"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Simpan File ke Loker
                  </button>
                </form>
              )}

              {statusMsg && (
                <p
                  role={statusMsg.type === "err" ? "alert" : "status"}
                  className="rounded-lg border border-[var(--bw-border-strong)] bg-[var(--bw-surface)] px-3 py-2 text-[11px] font-medium text-[var(--bw-ink)]"
                >
                  {statusMsg.text}
                </p>
              )}
            </div>

            {/* Right column: Stored Encrypted Texts & Files */}
            <div className="flex flex-col">
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--bw-ink)]">
                  Isi Tersimpan Terenkripsi ({items.length})
                </h2>
                <span className="font-mono text-[10px] text-[var(--bw-muted)]">
                  AES-256-GCM Vault
                </span>
              </div>

              {items.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--bw-border)] bg-[var(--bw-surface)] p-6 text-center">
                  <Paperclip
                    className="mb-2 h-6 w-6 text-[var(--bw-muted)]"
                    aria-hidden="true"
                  />
                  <p className="text-xs font-semibold text-[var(--bw-ink)]">
                    Loker masih kosong
                  </p>
                  <p className="mt-1 max-w-xs text-[11px] text-[var(--bw-muted)]">
                    Tambahkan catatan teks atau upload file di panel kiri. Isi
                    hanya bisa dilihat saat loker dibuka dengan kartu NFC kunci.
                  </p>
                </div>
              ) : (
                <ul className="bw-scroller max-h-[340px] space-y-2.5 pr-1">
                  {items.map((item) => (
                    <li
                      key={item.id}
                      className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="rounded bg-[var(--bw-ink)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--bw-ink-inverse)]">
                              {item.kind}
                            </span>
                            <span className="truncate text-xs font-bold text-[var(--bw-ink)]">
                              {item.title}
                            </span>
                          </div>
                          {item.kind === "FILE" && (
                            <p className="mt-1 truncate font-mono text-[11px] text-[var(--bw-muted)]">
                              {item.fileName} &bull; {formatBytes(item.sizeBytes)}
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {item.kind === "TEXT" ? (
                            <button
                              type="button"
                              onClick={() => handleCopyText(item)}
                              className="inline-flex min-h-7 items-center gap-1 rounded-md border border-[var(--bw-border)] bg-[var(--bw-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--bw-ink)] hover:border-[var(--bw-border-strong)]"
                            >
                              {copiedId === item.id ? (
                                <>
                                  <Check className="h-3 w-3" aria-hidden="true" />
                                  Disalin
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" aria-hidden="true" />
                                  Salin
                                </>
                              )}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => downloadVaultFile(item)}
                              className="inline-flex min-h-7 items-center gap-1 rounded-md border border-[var(--bw-border-strong)] bg-[var(--bw-ink)] px-2.5 py-1 text-[11px] font-semibold text-[var(--bw-ink-inverse)] hover:opacity-85"
                            >
                              <Download className="h-3 w-3" aria-hidden="true" />
                              Unduh
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void onDeleteItem(locker.id, item.id)
                            }
                            aria-label={`Hapus ${item.title}`}
                            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--bw-border)] text-[var(--bw-muted)] hover:border-[var(--bw-border-strong)] hover:text-[var(--bw-ink)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      {item.kind === "TEXT" && item.textContent && (
                        <pre className="mt-2 whitespace-pre-wrap break-words rounded-lg border border-[var(--bw-border)] bg-[var(--bw-subtle)] p-2.5 font-sans text-xs leading-relaxed text-[var(--bw-ink)]">
                          {item.textContent}
                        </pre>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--bw-border)] pt-4">
          <p className="text-[11px] text-[var(--bw-muted)]">
            Saat ditutup, pintu terkunci kembali dan file/teks tersembunyi aman.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="min-h-9 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--bw-ink)] hover:border-[var(--bw-border-strong)]"
            >
              Biarkan Terbuka
            </button>
            {locker.doorOpen && (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  await onCloseAndLock(locker.id);
                  dialogRef.current?.close();
                }}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--bw-border-strong)] bg-[var(--bw-ink)] px-4 py-1.5 text-xs font-semibold text-[var(--bw-ink-inverse)] hover:opacity-85 disabled:opacity-40"
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Tutup &amp; Kunci Loker
              </button>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
