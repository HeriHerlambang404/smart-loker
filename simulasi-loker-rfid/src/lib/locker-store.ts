import fs from "node:fs";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  addVaultItemToLocker,
  cancelCreateLockerRequest,
  checkLockerSessionAccess,
  closeLockerDoor,
  confirmCreateLocker,
  createInitialState,
  deleteLocker,
  deleteVaultItemFromLocker,
  forceUnlockLocker,
  pauseLockerAutoClose,
  processExpiredAutoCloses,
  processScan,
  retryCreateLockerScan,
  setAutoCloseSeconds,
  setTargetLocker,
  startCreateLockerRequest,
} from "./locker-engine";
import { getSupabaseAdmin, getSupabaseConfigStatus } from "./supabase-admin";
import { maskUid } from "./uid";
import {
  decryptUid,
  decryptVaultPayload,
  encryptUid,
  encryptVaultPayload,
  hashUid,
} from "./uid-crypto";
import type {
  ActivityLog,
  CardRole,
  LockerCreateRequest,
  LockerSize,
  LockerSystemState,
  LockerUnit,
  LockerVaultItem,
  OperationMode,
  RfidCard,
  ScanEventSummary,
  ScanIntent,
  ScanRequestPayload,
  ScanSource,
} from "./locker-types";

export interface ServerScanInput {
  uid?: string;
  cardId?: string;
  source: ScanSource;
  targetLockerId?: string | null;
  itemNote?: string;
}

type Subscriber = (state: LockerSystemState) => void;

interface LockerStoreSingleton {
  state: LockerSystemState;
  subscribers: Set<Subscriber>;
  timer: ReturnType<typeof setInterval> | null;
}

interface EncryptedUidFields {
  encrypted: string | null;
  hash: string | null;
  masked: string | null;
}

interface EncryptedPersistedVaultItem {
  id: string;
  kind: "TEXT" | "FILE";
  title: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  contentEncrypted: string;
  createdAt: number;
}

interface EncryptedPersistedLocker
  extends Omit<LockerUnit, "boundUid" | "assignedUid" | "vaultItems"> {
  boundUidEncrypted: string | null;
  boundUidMasked: string | null;
  assignedUidEncrypted: string | null;
  assignedUidMasked: string | null;
  vaultItemsEncrypted?: EncryptedPersistedVaultItem[];
}

interface EncryptedPersistedCard extends Omit<RfidCard, "uid"> {
  uidEncrypted: string;
  uidHash: string;
  uidMasked: string;
}

interface EncryptedPersistedCreateRequest
  extends Omit<LockerCreateRequest, "capturedUid"> {
  capturedUidEncrypted: string | null;
  capturedUidMasked: string | null;
}

interface EncryptedPersistedLog extends Omit<ActivityLog, "uid"> {
  uidEncrypted: string | null;
  uidMasked: string | null;
}

interface EncryptedPersistedStateFile {
  format: "smartlocker-encrypted-v1";
  mode: OperationMode;
  scanIntent: ScanIntent;
  targetLockerId: string | null;
  targetSessionHash?: string | null;
  autoCloseSeconds: number;
  lastCapturedEnrollUidEncrypted: string | null;
  lastCapturedEnrollUidMasked: string | null;
  lastCapturedEnrollSource: ScanSource | null;
  lastCapturedEnrollAt: number | null;
  pendingCreateLocker: EncryptedPersistedCreateRequest | null;
  lockers: EncryptedPersistedLocker[];
  cards: EncryptedPersistedCard[];
  logs: EncryptedPersistedLog[];
  lastScanEvent: ScanEventSummary | null;
  updatedAt: number;
}

const DATA_DIR = path.join(process.cwd(), ".data");
const STATE_FILE = path.join(DATA_DIR, "locker-state.json");

const globalForLocker = globalThis as typeof globalThis & {
  __smartLockerStore?: LockerStoreSingleton;
};

function protectNullableUid(uid: string | null | undefined): EncryptedUidFields {
  if (!uid || !uid.trim()) {
    return { encrypted: null, hash: null, masked: null };
  }
  return {
    encrypted: encryptUid(uid),
    hash: hashUid(uid),
    masked: maskUid(uid),
  };
}

function decryptUidSafe(
  encrypted: string | null | undefined,
  legacyPlain?: string | null
): string | null {
  if (encrypted && encrypted.startsWith("v1:")) {
    try {
      return decryptUid(encrypted);
    } catch {
      return null;
    }
  }
  if (legacyPlain && legacyPlain.trim()) {
    return legacyPlain;
  }
  return null;
}

function encryptVaultItemContent(item: LockerVaultItem): string {
  return encryptVaultPayload(
    JSON.stringify({
      textContent: item.textContent,
      contentBase64: item.contentBase64,
    })
  );
}

function decryptVaultItemContentSafe(
  cipher: string | null | undefined
): { textContent?: string; contentBase64?: string } {
  if (!cipher) return {};
  try {
    const raw = cipher.startsWith("v1:") ? decryptVaultPayload(cipher) : cipher;
    const parsed = JSON.parse(raw) as {
      textContent?: string;
      contentBase64?: string;
    };
    return parsed ?? {};
  } catch {
    return {};
  }
}

function toTimestampMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? null : parsed;
}

function toIsoOrNull(ms: number | null | undefined): string | null {
  if (ms === null || ms === undefined) return null;
  return new Date(ms).toISOString();
}

function sanitizeScanEventForPersistence(
  event: ScanEventSummary | null
): ScanEventSummary | null {
  if (!event) return null;
  return {
    ...event,
    uid: maskUid(event.uid),
  };
}

function serializeStateForDisk(
  state: LockerSystemState
): EncryptedPersistedStateFile {
  const enroll = protectNullableUid(state.lastCapturedEnrollUid);

  return {
    format: "smartlocker-encrypted-v1",
    mode: state.mode,
    scanIntent: state.scanIntent,
    targetLockerId: state.targetLockerId,
    targetSessionHash: state.targetSessionHash ?? null,
    autoCloseSeconds: state.autoCloseSeconds,
    lastCapturedEnrollUidEncrypted: enroll.encrypted,
    lastCapturedEnrollUidMasked: enroll.masked,
    lastCapturedEnrollSource: state.lastCapturedEnrollSource,
    lastCapturedEnrollAt: state.lastCapturedEnrollAt,
    pendingCreateLocker: state.pendingCreateLocker
      ? (() => {
          const cap = protectNullableUid(state.pendingCreateLocker.capturedUid);
          const { capturedUid: _omit, ...rest } = state.pendingCreateLocker;
          void _omit;
          return {
            ...rest,
            capturedUidEncrypted: cap.encrypted,
            capturedUidMasked: cap.masked,
          };
        })()
      : null,
    lockers: state.lockers.map((locker) => {
      const bound = protectNullableUid(locker.boundUid);
      const assigned = protectNullableUid(locker.assignedUid);
      const { boundUid: _b, assignedUid: _a, vaultItems, ...rest } = locker;
      void _b;
      void _a;
      return {
        ...rest,
        boundUidEncrypted: bound.encrypted,
        boundUidMasked: bound.masked,
        assignedUidEncrypted: assigned.encrypted,
        assignedUidMasked: assigned.masked,
        vaultItemsEncrypted: (vaultItems ?? []).map((item) => ({
          id: item.id,
          kind: item.kind,
          title: item.title,
          fileName: item.fileName,
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
          contentEncrypted: encryptVaultItemContent(item),
          createdAt: item.createdAt,
        })),
      };
    }),
    cards: state.cards.map((card) => {
      const { uid: _u, ...rest } = card;
      void _u;
      return {
        ...rest,
        uidEncrypted: encryptUid(card.uid),
        uidHash: hashUid(card.uid),
        uidMasked: maskUid(card.uid),
      };
    }),
    logs: state.logs.slice(0, 80).map((log) => {
      const uidData = protectNullableUid(log.uid);
      const { uid: _u, ...rest } = log;
      void _u;
      return {
        ...rest,
        uidEncrypted: uidData.encrypted,
        uidMasked: uidData.masked,
      };
    }),
    lastScanEvent: sanitizeScanEventForPersistence(state.lastScanEvent),
    updatedAt: state.updatedAt,
  };
}

function deserializeDiskFile(rawJson: string): LockerSystemState | null {
  const parsed = JSON.parse(rawJson) as
    | EncryptedPersistedStateFile
    | LockerSystemState;
  if (!parsed || !Array.isArray(parsed.lockers) || !Array.isArray(parsed.cards)) {
    return null;
  }

  if ("format" in parsed && parsed.format === "smartlocker-encrypted-v1") {
    const cards: RfidCard[] = [];
    for (const row of parsed.cards) {
      const decrypted = decryptUidSafe(row.uidEncrypted);
      if (!decrypted) continue;
      cards.push({
        id: row.id,
        uid: decrypted,
        label: row.label,
        ownerName: row.ownerName,
        role: row.role,
        cardType: row.cardType,
        assignedLockerId: row.assignedLockerId ?? null,
        createdAt: row.createdAt,
      });
    }

    const lockers: LockerUnit[] = parsed.lockers.map((row) => {
      const {
        boundUidEncrypted,
        boundUidMasked: _bm,
        assignedUidEncrypted,
        assignedUidMasked: _am,
        vaultItemsEncrypted,
        ...rest
      } = row;
      void _bm;
      void _am;
      const decryptedItems: LockerVaultItem[] = (vaultItemsEncrypted ?? []).map(
        (v) => {
          const decoded = decryptVaultItemContentSafe(v.contentEncrypted);
          return {
            id: v.id,
            kind: v.kind,
            title: v.title,
            fileName: v.fileName,
            mimeType: v.mimeType,
            sizeBytes: v.sizeBytes,
            textContent: decoded.textContent,
            contentBase64: decoded.contentBase64,
            createdAt: v.createdAt,
          };
        }
      );
      return {
        ...rest,
        isPersonalKeyLocker: Boolean(rest.isPersonalKeyLocker),
        boundUid: decryptUidSafe(boundUidEncrypted),
        assignedUid: decryptUidSafe(assignedUidEncrypted),
        vaultItems: decryptedItems,
        vaultSummary: {
          texts: decryptedItems.filter((i) => i.kind === "TEXT").length,
          files: decryptedItems.filter((i) => i.kind === "FILE").length,
        },
      };
    });

    const pendingCreateLocker: LockerCreateRequest | null =
      parsed.pendingCreateLocker
        ? (() => {
            const {
              capturedUidEncrypted,
              capturedUidMasked: _cm,
              ...rest
            } = parsed.pendingCreateLocker;
            void _cm;
            return {
              ...rest,
              capturedUid: decryptUidSafe(capturedUidEncrypted),
            };
          })()
        : null;

    const logs: ActivityLog[] = parsed.logs.map((row) => {
      const { uidEncrypted, uidMasked, ...rest } = row;
      return {
        ...rest,
        uid: decryptUidSafe(uidEncrypted) ?? uidMasked ?? null,
      };
    });

    return {
      mode: parsed.mode,
      scanIntent: parsed.scanIntent,
      targetLockerId: parsed.targetLockerId ?? null,
      targetSessionHash: parsed.targetSessionHash ?? null,
      autoCloseSeconds: parsed.autoCloseSeconds ?? 8,
      lastCapturedEnrollUid: decryptUidSafe(parsed.lastCapturedEnrollUidEncrypted),
      lastCapturedEnrollSource: parsed.lastCapturedEnrollSource ?? null,
      lastCapturedEnrollAt: parsed.lastCapturedEnrollAt ?? null,
      pendingCreateLocker,
      lockers,
      cards,
      logs,
      lastScanEvent: parsed.lastScanEvent ?? null,
      connectedClients: 0,
      storageBackend: "local_encrypted",
      encryptionActive: true,
      setupWarning: null,
      updatedAt: parsed.updatedAt ?? Date.now(),
    };
  }

  // Upgrade legacy plaintext local file into encrypted state transparently
  const legacy = parsed as LockerSystemState;
  return {
    ...legacy,
    pendingCreateLocker: legacy.pendingCreateLocker ?? null,
    connectedClients: 0,
    storageBackend: "local_encrypted",
    encryptionActive: true,
    setupWarning: null,
  };
}

function loadLocalPersistedState(): LockerSystemState {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, "utf8");
      const loaded = deserializeDiskFile(raw);
      if (loaded) {
        return loaded;
      }
    }
  } catch {
    // Ignore corrupt or unavailable local state file and fall back to defaults
  }
  return {
    ...createInitialState(),
    storageBackend: "local_encrypted",
    encryptionActive: true,
    setupWarning: null,
  };
}

function persistLocalState(state: LockerSystemState): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const encryptedPayload = serializeStateForDisk(state);
    fs.writeFileSync(
      STATE_FILE,
      JSON.stringify(encryptedPayload, null, 2),
      "utf8"
    );
  } catch {
    // Persistence is best-effort on read-only serverless filesystems
  }
}

function getSingleton(): LockerStoreSingleton {
  if (!globalForLocker.__smartLockerStore) {
    globalForLocker.__smartLockerStore = {
      state: loadLocalPersistedState(),
      subscribers: new Set<Subscriber>(),
      timer: null,
    };
  }
  return globalForLocker.__smartLockerStore;
}

function syncAutoCloseTimer(store: LockerStoreSingleton): void {
  if (getSupabaseAdmin()) {
    if (store.timer) {
      clearInterval(store.timer);
      store.timer = null;
    }
    return;
  }

  const hasPendingAutoClose = store.state.lockers.some(
    (locker) => locker.doorOpen && locker.autoCloseAt !== null
  );

  if (hasPendingAutoClose && !store.timer) {
    store.timer = setInterval(() => {
      const current = getSingleton();
      const { state: next, changed } = processExpiredAutoCloses(current.state);
      if (changed) {
        commitLocalState(next);
      } else {
        const stillPending = current.state.lockers.some(
          (l) => l.doorOpen && l.autoCloseAt !== null
        );
        if (!stillPending && current.timer) {
          clearInterval(current.timer);
          current.timer = null;
        }
      }
    }, 500);
  } else if (!hasPendingAutoClose && store.timer) {
    clearInterval(store.timer);
    store.timer = null;
  }
}

function broadcast(store: LockerStoreSingleton): void {
  const snapshot: LockerSystemState = {
    ...store.state,
    connectedClients: store.subscribers.size,
  };
  for (const listener of store.subscribers) {
    try {
      listener(snapshot);
    } catch {
      store.subscribers.delete(listener);
    }
  }
}

function commitLocalState(
  nextState: LockerSystemState,
  setupWarning: string | null = null
): LockerSystemState {
  const store = getSingleton();
  store.state = {
    ...nextState,
    connectedClients: store.subscribers.size,
    storageBackend: "local_encrypted",
    encryptionActive: true,
    setupWarning,
  };
  persistLocalState(store.state);
  syncAutoCloseTimer(store);
  broadcast(store);
  return store.state;
}

function formatSupabaseWarning(errMsg: string): string {
  const lower = errMsg.toLowerCase();
  if (
    lower.includes("does not exist") ||
    lower.includes("could not find the table") ||
    lower.includes("could not find the") ||
    lower.includes("pgrst205") ||
    lower.includes("pgrst204") ||
    lower.includes("42p01") ||
    lower.includes("42703")
  ) {
    return "Supabase terhubung, tetapi tabel/kolom belum lengkap. Jalankan SQL dari supabase/migrations/0001_smartlocker_schema.sql (atau 0002_locker_vault_items.sql) di Supabase SQL Editor.";
  }
  return `Fallback penyimpanan lokal terenkripsi aktif (${errMsg}).`;
}

interface SupabaseLoadResult {
  state: LockerSystemState;
  pulseVersion: number;
  lockerIds: string[];
  cardIds: string[];
  vaultItemIds: string[];
}

async function persistStateToSupabase(
  supabase: SupabaseClient,
  nextState: LockerSystemState,
  options?: {
    prevLockerIds?: string[];
    prevCardIds?: string[];
    prevVaultItemIds?: string[];
    prevPulseVersion?: number;
  }
): Promise<void> {
  const enroll = protectNullableUid(nextState.lastCapturedEnrollUid);

  const systemPayload = {
    id: 1,
    mode: nextState.mode,
    scan_intent: nextState.scanIntent,
    target_locker_id: nextState.targetLockerId,
    target_session_hash: nextState.targetSessionHash ?? null,
    auto_close_seconds: nextState.autoCloseSeconds,
    last_captured_enroll_uid_encrypted: enroll.encrypted,
    last_captured_enroll_uid_hash: enroll.hash,
    last_captured_enroll_uid_masked: enroll.masked,
    last_captured_enroll_source: nextState.lastCapturedEnrollSource,
    last_captured_enroll_at: toIsoOrNull(nextState.lastCapturedEnrollAt),
    last_scan_event: sanitizeScanEventForPersistence(nextState.lastScanEvent),
    updated_at: new Date(nextState.updatedAt || Date.now()).toISOString(),
  };

  const { error: sysErr } = await supabase
    .from("locker_system_state")
    .upsert(systemPayload, { onConflict: "id" });
  if (sysErr) throw new Error(sysErr.message);

  // 1. Upsert lockers first so rfid_cards foreign keys always exist
  if (nextState.lockers.length > 0) {
    const lockerRows = nextState.lockers.map((locker) => {
      const bound = protectNullableUid(locker.boundUid);
      const assigned = protectNullableUid(locker.assignedUid);
      return {
        id: locker.id,
        number: locker.number,
        size: locker.size,
        status: locker.status,
        door_open: locker.doorOpen,
        locked: locker.locked,
        is_personal_key: Boolean(locker.isPersonalKeyLocker),
        opened_by_session_hash: locker.openedBySessionHash ?? null,
        bound_uid_encrypted: bound.encrypted,
        bound_uid_hash: bound.hash,
        bound_uid_masked: bound.masked,
        bound_label: locker.boundLabel,
        occupied_at: toIsoOrNull(locker.occupiedAt),
        item_note: locker.itemNote ?? "",
        assigned_uid_encrypted: assigned.encrypted,
        assigned_uid_hash: assigned.hash,
        assigned_uid_masked: assigned.masked,
        assigned_label: locker.assignedLabel,
        auto_close_at: toIsoOrNull(locker.autoCloseAt),
        last_alert_at: toIsoOrNull(locker.lastAlertAt),
        last_event_text: locker.lastEventText,
      };
    });

    const { error: lockerErr } = await supabase
      .from("lockers")
      .upsert(lockerRows, { onConflict: "id" });
    if (lockerErr) throw new Error(lockerErr.message);
  }

  // 2. Upsert encrypted RFID cards
  if (nextState.cards.length > 0) {
    const cardRows = nextState.cards.map((card) => ({
      id: card.id,
      uid_encrypted: encryptUid(card.uid),
      uid_hash: hashUid(card.uid),
      uid_masked: maskUid(card.uid),
      label: card.label,
      owner_name: card.ownerName,
      role: card.role,
      card_type: card.cardType,
      assigned_locker_id: card.assignedLockerId,
      created_at: new Date(card.createdAt || Date.now()).toISOString(),
    }));

    const { error: cardErr } = await supabase
      .from("rfid_cards")
      .upsert(cardRows, { onConflict: "id" });
    if (cardErr) throw new Error(cardErr.message);
  }

  // 2b. Sync encrypted vault items (texts & files inside lockers)
  const allVaultRows = nextState.lockers.flatMap((locker) =>
    (locker.vaultItems ?? []).map((item) => ({
      id: item.id,
      locker_id: locker.id,
      kind: item.kind,
      title: item.title,
      file_name: item.fileName ?? null,
      mime_type: item.mimeType ?? null,
      size_bytes: item.sizeBytes ?? null,
      content_encrypted: encryptVaultItemContent(item),
      created_at: new Date(item.createdAt || Date.now()).toISOString(),
    }))
  );

  if (allVaultRows.length > 0) {
    const { error: vaultUpsertErr } = await supabase
      .from("locker_vault_items")
      .upsert(allVaultRows, { onConflict: "id" });
    if (vaultUpsertErr) throw new Error(vaultUpsertErr.message);
  }

  const nextVaultSet = new Set(allVaultRows.map((v) => v.id));
  const removedVaultIds = (options?.prevVaultItemIds ?? []).filter(
    (id) => !nextVaultSet.has(id)
  );
  if (removedVaultIds.length > 0) {
    const { error: delVaultErr } = await supabase
      .from("locker_vault_items")
      .delete()
      .in("id", removedVaultIds);
    if (delVaultErr) throw new Error(delVaultErr.message);
  }

  // 3. Delete removed cards, then removed lockers
  const nextCardSet = new Set(nextState.cards.map((c) => c.id));
  const removedCardIds = (options?.prevCardIds ?? []).filter(
    (id) => !nextCardSet.has(id)
  );
  if (removedCardIds.length > 0) {
    const { error: delCardErr } = await supabase
      .from("rfid_cards")
      .delete()
      .in("id", removedCardIds);
    if (delCardErr) throw new Error(delCardErr.message);
  }

  const nextLockerSet = new Set(nextState.lockers.map((l) => l.id));
  const removedLockerIds = (options?.prevLockerIds ?? []).filter(
    (id) => !nextLockerSet.has(id)
  );
  if (removedLockerIds.length > 0) {
    const { error: delLockerErr } = await supabase
      .from("lockers")
      .delete()
      .in("id", removedLockerIds);
    if (delLockerErr) throw new Error(delLockerErr.message);
  }

  // 4. Sync active pending_create_requests row
  if (nextState.pendingCreateLocker) {
    const req = nextState.pendingCreateLocker;
    const cap = protectNullableUid(req.capturedUid);
    const { error: pendErr } = await supabase
      .from("pending_create_requests")
      .upsert(
        {
          id: "active",
          request_id: req.requestId,
          locker_id: req.lockerId,
          size: req.size,
          owner_name: req.ownerName,
          card_label: req.cardLabel,
          card_type: req.cardType,
          require_card: req.requireCard,
          captured_uid_encrypted: cap.encrypted,
          captured_uid_hash: cap.hash,
          captured_uid_masked: cap.masked,
          captured_source: req.capturedSource,
          captured_at: toIsoOrNull(req.capturedAt),
          created_at: new Date(req.createdAt || Date.now()).toISOString(),
          creator_session_hash: req.creatorSessionHash ?? null,
        },
        { onConflict: "id" }
      );
    if (pendErr) throw new Error(pendErr.message);
  } else {
    const { error: delPendErr } = await supabase
      .from("pending_create_requests")
      .delete()
      .eq("id", "active");
    if (delPendErr) throw new Error(delPendErr.message);
  }

  // 5. Sync activity logs (strictly encrypted/masked UIDs)
  if (nextState.logs.length > 0) {
    const logRows = nextState.logs.slice(0, 60).map((log) => {
      const uidData = protectNullableUid(log.uid);
      return {
        id: log.id,
        created_at: new Date(log.timestamp || Date.now()).toISOString(),
        uid_encrypted: uidData.encrypted,
        uid_hash: uidData.hash,
        uid_masked: uidData.masked,
        locker_id: log.lockerId,
        source: log.source,
        action: log.action,
        success: log.success,
        message: log.message,
      };
    });

    const { error: logErr } = await supabase
      .from("activity_logs")
      .upsert(logRows, { onConflict: "id" });
    if (logErr) throw new Error(logErr.message);
  }

  // 6. Bump safe Realtime sync pulse
  const nextPulseVersion = Math.max(
    (options?.prevPulseVersion ?? 0) + 1,
    Date.now()
  );
  const { error: pulseErr } = await supabase
    .from("locker_sync_pulse")
    .upsert(
      {
        id: 1,
        version: nextPulseVersion,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
  if (pulseErr) throw new Error(pulseErr.message);
}

async function loadStateFromSupabase(
  supabase: SupabaseClient
): Promise<SupabaseLoadResult> {
  const [
    sysRes,
    lockersRes,
    cardsRes,
    pendingRes,
    logsRes,
    pulseRes,
    vaultRes,
  ] = await Promise.all([
    supabase.from("locker_system_state").select("*").eq("id", 1).maybeSingle(),
    supabase.from("lockers").select("*").order("number", { ascending: true }),
    supabase
      .from("rfid_cards")
      .select("*")
      .order("created_at", { ascending: true }),
    supabase
      .from("pending_create_requests")
      .select("*")
      .eq("id", "active")
      .maybeSingle(),
    supabase
      .from("activity_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(60),
    supabase.from("locker_sync_pulse").select("*").eq("id", 1).maybeSingle(),
    supabase
      .from("locker_vault_items")
      .select("*")
      .order("created_at", { ascending: false }),
  ]);

  const firstError =
    sysRes.error ??
    lockersRes.error ??
    cardsRes.error ??
    pendingRes.error ??
    logsRes.error ??
    pulseRes.error ??
    vaultRes.error;

  if (firstError) {
    throw new Error(firstError.message);
  }

  const rawLockers = lockersRes.data ?? [];
  const rawCards = cardsRes.data ?? [];
  const rawLogs = logsRes.data ?? [];
  const rawVaultItems = vaultRes.data ?? [];
  const pulseVersion = Number(pulseRes.data?.version ?? 1);

  // First-time Supabase DB seeding: encrypt starter RFID cards, sample vault note & initial log
  if (
    !sysRes.data ||
    rawLockers.length === 0 ||
    (rawCards.length === 0 && rawLogs.length === 0 && !sysRes.data.last_scan_event)
  ) {
    const initial = createInitialState();
    const seeded: LockerSystemState = {
      ...initial,
      storageBackend: "supabase_encrypted",
      encryptionActive: true,
      setupWarning: null,
    };
    await persistStateToSupabase(supabase, seeded, {
      prevPulseVersion: pulseVersion,
    });
    return {
      state: seeded,
      pulseVersion: pulseVersion + 1,
      lockerIds: seeded.lockers.map((l) => l.id),
      cardIds: seeded.cards.map((c) => c.id),
      vaultItemIds: seeded.lockers.flatMap((l) =>
        (l.vaultItems ?? []).map((v) => v.id)
      ),
    };
  }

  let setupWarning: string | null = null;

  const vaultByLocker = new Map<string, LockerVaultItem[]>();
  for (const row of rawVaultItems) {
    const decoded = decryptVaultItemContentSafe(row.content_encrypted);
    const list = vaultByLocker.get(String(row.locker_id)) ?? [];
    list.push({
      id: String(row.id),
      kind: row.kind === "FILE" ? "FILE" : "TEXT",
      title: String(row.title),
      fileName: row.file_name ?? undefined,
      mimeType: row.mime_type ?? undefined,
      sizeBytes: row.size_bytes !== null ? Number(row.size_bytes) : undefined,
      textContent: decoded.textContent,
      contentBase64: decoded.contentBase64,
      createdAt: toTimestampMs(row.created_at) ?? Date.now(),
    });
    vaultByLocker.set(String(row.locker_id), list);
  }

  const lockers: LockerUnit[] = rawLockers.map((row) => {
    const bound = decryptUidSafe(row.bound_uid_encrypted);
    if (row.bound_uid_encrypted && !bound) {
      setupWarning =
        "Sebagian UID terenkripsi gagal didekripsi. Pastikan UID_ENCRYPTION_SECRET tidak berubah.";
    }
    const assigned = decryptUidSafe(row.assigned_uid_encrypted);
    if (row.assigned_uid_encrypted && !assigned) {
      setupWarning =
        "Sebagian UID terenkripsi gagal didekripsi. Pastikan UID_ENCRYPTION_SECRET tidak berubah.";
    }
    const items = vaultByLocker.get(String(row.id)) ?? [];
    return {
      id: String(row.id),
      number: Number(row.number),
      size: row.size as LockerSize,
      status: row.status as LockerUnit["status"],
      doorOpen: Boolean(row.door_open),
      locked: Boolean(row.locked),
      isPersonalKeyLocker: Boolean(row.is_personal_key),
      openedBySessionHash: row.opened_by_session_hash ?? null,
      boundUid: bound,
      boundLabel: row.bound_label ?? null,
      occupiedAt: toTimestampMs(row.occupied_at),
      itemNote: String(row.item_note ?? ""),
      assignedUid: assigned,
      assignedLabel: row.assigned_label ?? null,
      vaultItems: items,
      vaultSummary: {
        texts: items.filter((i) => i.kind === "TEXT").length,
        files: items.filter((i) => i.kind === "FILE").length,
      },
      autoCloseAt: toTimestampMs(row.auto_close_at),
      lastAlertAt: toTimestampMs(row.last_alert_at),
      lastEventText: row.last_event_text ?? null,
    };
  });

  const cards: RfidCard[] = [];
  for (const row of rawCards) {
    const uid = decryptUidSafe(row.uid_encrypted);
    if (!uid) {
      setupWarning =
        "Sebagian kartu RFID tidak dapat didekripsi. Periksa UID_ENCRYPTION_SECRET.";
      continue;
    }
    cards.push({
      id: String(row.id),
      uid,
      label: String(row.label),
      ownerName: String(row.owner_name),
      role: (row.role as CardRole) ?? "USER",
      cardType: String(row.card_type ?? "Tag NTAG / NFC"),
      assignedLockerId: row.assigned_locker_id ?? null,
      createdAt: toTimestampMs(row.created_at) ?? Date.now(),
    });
  }

  const pendingRow = pendingRes.data;
  const pendingCreateLocker: LockerCreateRequest | null = pendingRow
    ? {
        requestId: String(pendingRow.request_id),
        lockerId: String(pendingRow.locker_id),
        size: pendingRow.size as LockerSize,
        ownerName: String(pendingRow.owner_name),
        cardLabel: String(pendingRow.card_label),
        cardType: String(pendingRow.card_type),
        requireCard: Boolean(pendingRow.require_card),
        capturedUid: decryptUidSafe(pendingRow.captured_uid_encrypted),
        capturedSource:
          (pendingRow.captured_source as ScanSource | null) ?? null,
        capturedAt: toTimestampMs(pendingRow.captured_at),
        createdAt: toTimestampMs(pendingRow.created_at) ?? Date.now(),
        creatorSessionHash: pendingRow.creator_session_hash ?? null,
      }
    : null;

  const logs: ActivityLog[] = rawLogs.map((row) => ({
    id: String(row.id),
    timestamp: toTimestampMs(row.created_at) ?? Date.now(),
    uid:
      decryptUidSafe(row.uid_encrypted) ??
      (row.uid_masked ? String(row.uid_masked) : null),
    lockerId: row.locker_id ?? null,
    source: row.source as ActivityLog["source"],
    action: row.action as ActivityLog["action"],
    success: Boolean(row.success),
    message: String(row.message),
  }));

  const state: LockerSystemState = {
    mode: (sysRes.data.mode as OperationMode) ?? "PUBLIC_DYNAMIC",
    scanIntent: (sysRes.data.scan_intent as ScanIntent) ?? "ACCESS",
    targetLockerId: sysRes.data.target_locker_id ?? null,
    targetSessionHash: sysRes.data.target_session_hash ?? null,
    autoCloseSeconds: Number(sysRes.data.auto_close_seconds ?? 8),
    lastCapturedEnrollUid: decryptUidSafe(
      sysRes.data.last_captured_enroll_uid_encrypted
    ),
    lastCapturedEnrollSource:
      (sysRes.data.last_captured_enroll_source as ScanSource | null) ?? null,
    lastCapturedEnrollAt: toTimestampMs(sysRes.data.last_captured_enroll_at),
    pendingCreateLocker,
    lockers,
    cards,
    logs,
    lastScanEvent: (sysRes.data.last_scan_event as ScanEventSummary | null) ?? null,
    connectedClients: getSingleton().subscribers.size,
    storageBackend: "supabase_encrypted",
    encryptionActive: true,
    setupWarning,
    updatedAt: toTimestampMs(sysRes.data.updated_at) ?? Date.now(),
  };

  return {
    state,
    pulseVersion,
    lockerIds: lockers.map((l) => l.id),
    cardIds: cards.map((c) => c.id),
    vaultItemIds: rawVaultItems.map((v) => String(v.id)),
  };
}

async function runMutation(
  mutator: (
    current: LockerSystemState
  ) => { state: LockerSystemState; error?: string }
): Promise<{ state: LockerSystemState; error?: string }> {
  const supabase = getSupabaseAdmin();

  if (supabase) {
    try {
      const loaded = await loadStateFromSupabase(supabase);
      const { state: checked, changed: autoClosed } = processExpiredAutoCloses(
        loaded.state
      );
      const result = mutator(checked);
      if (result.error) {
        if (autoClosed) {
          await persistStateToSupabase(supabase, checked, {
            prevLockerIds: loaded.lockerIds,
            prevCardIds: loaded.cardIds,
            prevVaultItemIds: loaded.vaultItemIds,
            prevPulseVersion: loaded.pulseVersion,
          });
          return { state: checked, error: result.error };
        }
        return result;
      }

      const finalState: LockerSystemState = {
        ...result.state,
        storageBackend: "supabase_encrypted",
        encryptionActive: true,
        setupWarning: loaded.state.setupWarning ?? null,
      };
      await persistStateToSupabase(supabase, finalState, {
        prevLockerIds: loaded.lockerIds,
        prevCardIds: loaded.cardIds,
        prevVaultItemIds: loaded.vaultItemIds,
        prevPulseVersion: loaded.pulseVersion,
      });
      return { state: finalState };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const warning = formatSupabaseWarning(message);
      const localStore = getSingleton();
      const { state: checked } = processExpiredAutoCloses(localStore.state);
      const result = mutator(checked);
      if (result.error) {
        return {
          state: {
            ...checked,
            storageBackend: "local_encrypted",
            encryptionActive: true,
            setupWarning: warning,
          },
          error: result.error,
        };
      }
      return { state: commitLocalState(result.state, warning) };
    }
  }

  const cfg = getSupabaseConfigStatus();
  const localWarning =
    cfg.hasUrl && !cfg.hasSecretKey
      ? "SUPABASE_SECRET_KEY belum diisi di .env / Environment Variables. Mode penyimpanan lokal terenkripsi aktif."
      : null;

  const store = getSingleton();
  const { state: checked, changed } = processExpiredAutoCloses(store.state);
  const current = changed ? commitLocalState(checked, localWarning) : store.state;
  const result = mutator(current);
  if (result.error) {
    return {
      state: {
        ...current,
        storageBackend: "local_encrypted",
        encryptionActive: true,
        setupWarning: localWarning,
      },
      error: result.error,
    };
  }
  return { state: commitLocalState(result.state, localWarning) };
}

export async function getLockerState(): Promise<LockerSystemState> {
  const supabase = getSupabaseAdmin();

  if (supabase) {
    try {
      const loaded = await loadStateFromSupabase(supabase);
      const { state: checked, changed } = processExpiredAutoCloses(
        loaded.state
      );
      if (changed) {
        await persistStateToSupabase(supabase, checked, {
          prevLockerIds: loaded.lockerIds,
          prevCardIds: loaded.cardIds,
          prevVaultItemIds: loaded.vaultItemIds,
          prevPulseVersion: loaded.pulseVersion,
        });
        return checked;
      }
      return loaded.state;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const warning = formatSupabaseWarning(message);
      const store = getSingleton();
      const { state: checked, changed } = processExpiredAutoCloses(store.state);
      if (changed) {
        return commitLocalState(checked, warning);
      }
      return {
        ...store.state,
        connectedClients: store.subscribers.size,
        storageBackend: "local_encrypted",
        encryptionActive: true,
        setupWarning: warning,
      };
    }
  }

  const cfg = getSupabaseConfigStatus();
  const localWarning =
    cfg.hasUrl && !cfg.hasSecretKey
      ? "SUPABASE_SECRET_KEY belum diisi di .env / Environment Variables. Mode penyimpanan lokal terenkripsi aktif."
      : null;

  const store = getSingleton();
  const { state: checked, changed } = processExpiredAutoCloses(store.state);
  if (changed) {
    return commitLocalState(checked, localWarning);
  }
  return {
    ...store.state,
    connectedClients: store.subscribers.size,
    storageBackend: "local_encrypted",
    encryptionActive: true,
    setupWarning: localWarning,
  };
}

export function subscribeLockerState(listener: Subscriber): () => void {
  const store = getSingleton();
  store.subscribers.add(listener);
  store.state = {
    ...store.state,
    connectedClients: store.subscribers.size,
  };
  syncAutoCloseTimer(store);
  broadcast(store);

  return () => {
    store.subscribers.delete(listener);
    store.state = {
      ...store.state,
      connectedClients: store.subscribers.size,
    };
    broadcast(store);
  };
}

export async function handleScan(
  payload: ServerScanInput
): Promise<{ state: LockerSystemState; error?: string }> {
  return runMutation((current) => {
    let resolvedUid = (payload.uid ?? "").trim();
    if (!resolvedUid && payload.cardId) {
      const matched = current.cards.find((card) => card.id === payload.cardId);
      if (!matched) {
        return {
          state: current,
          error: "Kartu tidak ditemukan di database server.",
        };
      }
      resolvedUid = matched.uid;
    }

    if (!resolvedUid) {
      return { state: current, error: "UID kartu wajib diisi." };
    }

    const scanPayload: ScanRequestPayload = {
      uid: resolvedUid,
      source: payload.source,
      targetLockerId: payload.targetLockerId,
      itemNote: payload.itemNote,
    };
    return { state: processScan(current, scanPayload) };
  });
}

export async function handleCloseDoor(
  lockerId: string,
  sessionHash?: string | null
): Promise<{ state: LockerSystemState; error?: string }> {
  return runMutation((current) => {
    const err = checkLockerSessionAccess(
      current,
      lockerId,
      sessionHash,
      "menutup & mengunci loker"
    );
    if (err) return { state: current, error: err };
    return { state: closeLockerDoor(current, lockerId, false) };
  });
}

export async function handleReleaseLocker(
  lockerId: string,
  sessionHash?: string | null
): Promise<{ state: LockerSystemState; error?: string }> {
  return runMutation((current) => {
    const err = checkLockerSessionAccess(
      current,
      lockerId,
      sessionHash,
      "mengosongkan loker"
    );
    if (err) return { state: current, error: err };
    return { state: forceUnlockLocker(current, lockerId, true) };
  });
}

export async function handleSelectTarget(
  lockerId: string | null,
  sessionHash?: string | null
): Promise<{ state: LockerSystemState; error?: string }> {
  return runMutation((current) => {
    if (lockerId) {
      const err = checkLockerSessionAccess(
        current,
        lockerId,
        sessionHash,
        "membuka loker"
      );
      if (err) return { state: current, error: err };
    }
    return { state: setTargetLocker(current, lockerId, Date.now(), sessionHash) };
  });
}

export async function handleSetAutoCloseSeconds(
  seconds: number
): Promise<LockerSystemState> {
  const res = await runMutation((current) => ({
    state: setAutoCloseSeconds(current, seconds),
  }));
  return res.state;
}

export async function handleStartCreateLocker(
  input: {
    lockerId: string;
    size: LockerSize;
    ownerName: string;
    cardLabel: string;
    cardType: string;
    requireCard: boolean;
  },
  sessionHash?: string | null
): Promise<{ state: LockerSystemState; error?: string }> {
  return runMutation((current) =>
    startCreateLockerRequest(current, input, Date.now(), sessionHash)
  );
}

export async function handleRetryCreateLockerScan(
  sessionHash?: string | null
): Promise<{ state: LockerSystemState; error?: string }> {
  return runMutation((current) => {
    if (
      sessionHash !== undefined &&
      current.pendingCreateLocker?.creatorSessionHash &&
      current.pendingCreateLocker.creatorSessionHash !== sessionHash
    ) {
      return {
        state: current,
        error: "Proses pembuatan loker ini dimulai dari perangkat lain.",
      };
    }
    return { state: retryCreateLockerScan(current, Date.now(), sessionHash) };
  });
}

export async function handleCancelCreateLocker(
  sessionHash?: string | null
): Promise<{ state: LockerSystemState; error?: string }> {
  return runMutation((current) => {
    if (
      sessionHash !== undefined &&
      current.pendingCreateLocker?.creatorSessionHash &&
      current.pendingCreateLocker.creatorSessionHash !== sessionHash
    ) {
      return {
        state: current,
        error: "Proses pembuatan loker ini dimulai dari perangkat lain.",
      };
    }
    return { state: cancelCreateLockerRequest(current, Date.now(), sessionHash) };
  });
}

export async function handleConfirmCreateLocker(
  overrides?: {
    ownerName?: string;
    cardLabel?: string;
    switchToFixed?: boolean;
    openNow?: boolean;
  },
  sessionHash?: string | null
): Promise<{ state: LockerSystemState; error?: string }> {
  return runMutation((current) =>
    confirmCreateLocker(current, overrides, Date.now(), sessionHash)
  );
}

export async function handlePauseAutoClose(
  lockerId: string,
  sessionHash?: string | null
): Promise<{ state: LockerSystemState; error?: string }> {
  return runMutation((current) => {
    const err = checkLockerSessionAccess(
      current,
      lockerId,
      sessionHash,
      "menahan timer auto-tutup"
    );
    if (err) return { state: current, error: err };
    return { state: pauseLockerAutoClose(current, lockerId) };
  });
}

export async function handleAddVaultText(
  input: {
    lockerId: string;
    title: string;
    textContent: string;
  },
  sessionHash?: string | null
): Promise<{ state: LockerSystemState; error?: string }> {
  return runMutation((current) =>
    addVaultItemToLocker(
      current,
      input.lockerId,
      {
        kind: "TEXT",
        title: input.title,
        textContent: input.textContent,
      },
      Date.now(),
      sessionHash
    )
  );
}

export async function handleAddVaultFile(
  input: {
    lockerId: string;
    title: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    contentBase64: string;
  },
  sessionHash?: string | null
): Promise<{ state: LockerSystemState; error?: string }> {
  return runMutation((current) =>
    addVaultItemToLocker(
      current,
      input.lockerId,
      {
        kind: "FILE",
        title: input.title,
        fileName: input.fileName,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        contentBase64: input.contentBase64,
      },
      Date.now(),
      sessionHash
    )
  );
}

export async function handleDeleteVaultItem(
  input: {
    lockerId: string;
    itemId: string;
  },
  sessionHash?: string | null
): Promise<{ state: LockerSystemState; error?: string }> {
  return runMutation((current) =>
    deleteVaultItemFromLocker(
      current,
      input.lockerId,
      input.itemId,
      Date.now(),
      sessionHash
    )
  );
}

export async function handleDeleteLocker(
  lockerId: string,
  sessionHash?: string | null
): Promise<{
  state: LockerSystemState;
  error?: string;
}> {
  return runMutation((current) =>
    deleteLocker(current, lockerId, Date.now(), sessionHash)
  );
}
