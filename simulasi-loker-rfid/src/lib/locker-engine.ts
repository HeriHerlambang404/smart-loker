import {
  DIRECT_PHONE_SESSION,
  type ActivityLog,
  type CardRole,
  type LockerCreateRequest,
  type LockerSize,
  type LockerStatus,
  type LockerSystemState,
  type LockerUnit,
  type LockerVaultItem,
  type OperationMode,
  type RfidCard,
  type ScanEventSummary,
  type ScanIntent,
  type ScanOutcome,
  type ScanRequestPayload,
  type ScanSource,
} from "./locker-types.ts";
import { maskUid, normalizeUid, uidEquals } from "./uid.ts";

const MAX_LOGS = 80;

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function appendLog(
  logs: ActivityLog[],
  entry: Omit<ActivityLog, "id" | "timestamp">,
  now: number
): ActivityLog[] {
  const next: ActivityLog = {
    id: makeId("log"),
    timestamp: now,
    ...entry,
  };
  return [next, ...logs].slice(0, MAX_LOGS);
}

function makeDefaultLockers(now = Date.now()): LockerUnit[] {
  return Array.from({ length: 6 }, (_, idx) => {
    const number = idx + 1;
    const id = `L-${String(number).padStart(2, "0")}`;
    const size: LockerSize = number <= 2 ? "S" : number <= 4 ? "M" : "L";

    if (id === "L-06") {
      return {
        id,
        number,
        size,
        status: "OCCUPIED",
        doorOpen: false,
        locked: true,
        isPersonalKeyLocker: true,
        boundUid: null,
        boundLabel: null,
        occupiedAt: null,
        itemNote: "",
        assignedUid: "04:C8:21:7F",
        assignedLabel: "Contoh Vault",
        vaultItems: [
          {
            id: "vault-demo-note-1",
            kind: "TEXT",
            title: "Contoh Catatan Rahasia L-06",
            textContent:
              "Kunci NFC untuk loker ini tersimpan terenkripsi (AES-256-GCM). Kamu bisa membuka loker ini memakai Kartu 'Contoh Vault', lalu menambahkan teks atau upload file!",
            createdAt: now,
          },
        ],
        vaultSummary: { texts: 1, files: 0 },
        autoCloseAt: null,
        lastAlertAt: null,
        lastEventText: "Contoh Terkunci (Key Tersimpan)",
      };
    }

    return {
      id,
      number,
      size,
      status: "AVAILABLE",
      doorOpen: false,
      locked: false,
      isPersonalKeyLocker: false,
      boundUid: null,
      boundLabel: null,
      occupiedAt: null,
      itemNote: "",
      assignedUid: null,
      assignedLabel: null,
      vaultItems: [],
      vaultSummary: { texts: 0, files: 0 },
      autoCloseAt: null,
      lastAlertAt: null,
      lastEventText: null,
    };
  });
}

function makeDefaultCards(now: number): RfidCard[] {
  return [
    {
      id: "card-admin-1",
      uid: "04:AA:FF:01",
      label: "Master Key #1",
      ownerName: "Admin Loker",
      role: "ADMIN",
      cardType: "Master NFC Card",
      assignedLockerId: null,
      createdAt: now,
    },
    {
      id: "card-vault-demo",
      uid: "04:C8:21:7F",
      label: "Kunci L-06 (Contoh)",
      ownerName: "Contoh Vault",
      role: "USER",
      cardType: "Tag NTAG215",
      assignedLockerId: "L-06",
      createdAt: now,
    },
    {
      id: "card-user-1",
      uid: "04:B2:18:C4",
      label: "Kartu Budi",
      ownerName: "Budi Santoso",
      role: "USER",
      cardType: "Tag NTAG215",
      assignedLockerId: "L-01",
      createdAt: now,
    },
    {
      id: "card-user-2",
      uid: "04:E7:49:9A",
      label: "Kartu Siti",
      ownerName: "Siti Rahma",
      role: "USER",
      cardType: "Tag NTAG215",
      assignedLockerId: "L-02",
      createdAt: now,
    },
  ];
}

function syncFixedAssignments(
  lockers: LockerUnit[],
  cards: RfidCard[],
  mode: OperationMode
): LockerUnit[] {
  return lockers.map((locker) => {
    const ownerCard = cards.find(
      (c) => c.assignedLockerId === locker.id && c.role !== "ADMIN"
    );
    const assignedUid = ownerCard ? ownerCard.uid : locker.assignedUid ?? null;
    const assignedLabel = ownerCard
      ? ownerCard.ownerName
      : locker.assignedLabel ?? null;

    if (mode === "ASSIGNED_FIXED" || locker.isPersonalKeyLocker) {
      const nextStatus: LockerStatus = locker.doorOpen
        ? "DEPOSITING"
        : assignedUid
          ? "OCCUPIED"
          : "AVAILABLE";
      return {
        ...locker,
        assignedUid,
        assignedLabel,
        status: nextStatus,
        locked: locker.doorOpen ? false : Boolean(assignedUid),
      };
    }

    return {
      ...locker,
      assignedUid,
      assignedLabel,
    };
  });
}

export function suggestNextLockerId(lockers: LockerUnit[]): string {
  const used = new Set(lockers.map((l) => l.id.toUpperCase()));
  for (let i = 1; i <= 99; i++) {
    const candidate = `L-${String(i).padStart(2, "0")}`;
    if (!used.has(candidate)) return candidate;
  }
  return `L-${lockers.length + 1}`;
}

export function createInitialState(now = Date.now()): LockerSystemState {
  const cards = makeDefaultCards(now);
  const lockers = syncFixedAssignments(
    makeDefaultLockers(now),
    cards,
    "PUBLIC_DYNAMIC"
  );

  return {
    mode: "PUBLIC_DYNAMIC",
    scanIntent: "ACCESS",
    targetLockerId: null,
    targetSessionHash: null,
    autoCloseSeconds: 8,
    lastCapturedEnrollUid: null,
    lastCapturedEnrollSource: null,
    lastCapturedEnrollAt: null,
    pendingCreateLocker: null,
    lockers,
    cards,
    logs: [
      {
        id: makeId("log"),
        timestamp: now,
        uid: null,
        lockerId: null,
        source: "SYSTEM",
        action: "SYSTEM",
        success: true,
        message:
          "Simulasi loker RFID/NFC siap. Hubungkan aplikasi NFC Receiver PWA di HP untuk scan kartu.",
      },
    ],
    lastScanEvent: null,
    connectedClients: 0,
    updatedAt: now,
  };
}

function buildScanSummary(
  params: Omit<ScanEventSummary, "id" | "timestamp">,
  now: number
): ScanEventSummary {
  return {
    id: makeId("scan"),
    timestamp: now,
    ...params,
  };
}

function resolveScanSessionOwner(
  state: LockerSystemState,
  lockerId: string
): string {
  if (state.targetLockerId === lockerId && state.targetSessionHash) {
    return state.targetSessionHash;
  }
  return DIRECT_PHONE_SESSION;
}

function handleAlreadyOpenDoorScan(
  state: LockerSystemState,
  locker: LockerUnit,
  opts: {
    uid: string;
    source: ScanSource;
    cardLabel: string;
    infoMessage: string;
    grantOutcome?: ScanOutcome;
    clearTarget?: boolean;
  },
  now: number
): LockerSystemState {
  if (
    locker.openedBySessionHash === DIRECT_PHONE_SESSION &&
    state.targetLockerId === locker.id &&
    state.targetSessionHash
  ) {
    const claimedMessage = `${locker.id} terhubung ke perangkat ini. Silakan kelola isi loker.`;
    const nextLockers = state.lockers.map((l) =>
      l.id === locker.id
        ? { ...l, openedBySessionHash: state.targetSessionHash ?? null }
        : l
    );
    return {
      ...state,
      targetLockerId: null,
      targetSessionHash: null,
      lockers: nextLockers,
      lastScanEvent: buildScanSummary(
        {
          uid: opts.uid,
          source: opts.source,
          outcome: opts.grantOutcome ?? "GRANTED_OPEN",
          lockerId: locker.id,
          cardLabel: opts.cardLabel,
          message: claimedMessage,
        },
        now
      ),
      updatedAt: now,
    };
  }

  if (
    locker.openedBySessionHash &&
    locker.openedBySessionHash !== DIRECT_PHONE_SESSION &&
    state.targetSessionHash &&
    locker.openedBySessionHash !== state.targetSessionHash
  ) {
    const deniedMessage = `Loker ${locker.id} sedang dibuka di perangkat lain.`;
    return {
      ...state,
      targetLockerId: opts.clearTarget ? null : state.targetLockerId,
      targetSessionHash: opts.clearTarget ? null : state.targetSessionHash,
      lastScanEvent: buildScanSummary(
        {
          uid: opts.uid,
          source: opts.source,
          outcome: "DENIED",
          lockerId: locker.id,
          cardLabel: opts.cardLabel,
          message: deniedMessage,
        },
        now
      ),
      updatedAt: now,
    };
  }

  return {
    ...state,
    ...(opts.clearTarget
      ? { targetLockerId: null, targetSessionHash: null }
      : {}),
    lastScanEvent: buildScanSummary(
      {
        uid: opts.uid,
        source: opts.source,
        outcome: "INFO",
        lockerId: locker.id,
        cardLabel: opts.cardLabel,
        message: opts.infoMessage,
      },
      now
    ),
    updatedAt: now,
  };
}

export function checkLockerSessionAccess(
  state: LockerSystemState,
  lockerId: string,
  sessionHash?: string | null,
  actionLabel = "mengakses loker"
): string | null {
  if (sessionHash === undefined) return null;
  const locker = state.lockers.find((l) => l.id === lockerId);
  if (!locker || !locker.doorOpen || !locker.openedBySessionHash) return null;
  if (!sessionHash || locker.openedBySessionHash !== sessionHash) {
    return locker.openedBySessionHash === DIRECT_PHONE_SESSION
      ? `Loker ${locker.id} perlu verifikasi kartu di perangkat ini dulu untuk ${actionLabel}.`
      : `Loker ${locker.id} sedang dibuka di perangkat lain — ${actionLabel} ditolak.`;
  }
  return null;
}

export function processScan(
  state: LockerSystemState,
  payload: ScanRequestPayload,
  now = Date.now()
): LockerSystemState {
  const uid = normalizeUid(payload.uid);
  const source: ScanSource = payload.source;

  if (!uid) {
    const message = "UID kartu kosong atau gagal dibaca.";
    return {
      ...state,
      lastScanEvent: buildScanSummary(
        {
          uid: "-",
          source,
          outcome: "DENIED",
          lockerId: null,
          cardLabel: null,
          message,
        },
        now
      ),
      logs: appendLog(
        state.logs,
        {
          uid: null,
          lockerId: null,
          source,
          action: "SCAN_DENIED",
          success: false,
          message,
        },
        now
      ),
      updatedAt: now,
    };
  }

  const masked = maskUid(uid);
  const matchedCard = state.cards.find((c) => uidEquals(c.uid, uid)) ?? null;
  const cardLabel = matchedCard
    ? `${matchedCard.ownerName} (${matchedCard.label})`
    : `Kartu Tamu (${masked})`;

  // 1a) Create Locker Wizard scan capture
  if (state.scanIntent === "CREATE_LOCKER" && state.pendingCreateLocker) {
    const targetId = state.pendingCreateLocker.lockerId;
    const message = `Kartu ${masked} tertangkap untuk loker baru ${targetId}. Konfirmasi di website loker.`;
    return {
      ...state,
      scanIntent: "ACCESS",
      pendingCreateLocker: {
        ...state.pendingCreateLocker,
        capturedUid: uid,
        capturedSource: source,
        capturedAt: now,
      },
      lastScanEvent: buildScanSummary(
        {
          uid,
          source,
          outcome: "ENROLLED_CAPTURE",
          lockerId: targetId,
          cardLabel: matchedCard ? cardLabel : null,
          message,
        },
        now
      ),
      logs: appendLog(
        state.logs,
        {
          uid,
          lockerId: targetId,
          source,
          action: "ENROLL_CAPTURE",
          success: true,
          message,
        },
        now
      ),
      updatedAt: now,
    };
  }

  // 1b) Enrollment capture mode: grab UID for card registry form
  if (state.scanIntent === "ENROLL") {
    const message = `UID ${masked} tertangkap untuk pendaftaran kartu baru.`;
    return {
      ...state,
      scanIntent: "ACCESS",
      lastCapturedEnrollUid: uid,
      lastCapturedEnrollSource: source,
      lastCapturedEnrollAt: now,
      lastScanEvent: buildScanSummary(
        {
          uid,
          source,
          outcome: "ENROLLED_CAPTURE",
          lockerId: null,
          cardLabel: matchedCard ? cardLabel : null,
          message,
        },
        now
      ),
      logs: appendLog(
        state.logs,
        {
          uid,
          lockerId: null,
          source,
          action: "ENROLL_CAPTURE",
          success: true,
          message,
        },
        now
      ),
      updatedAt: now,
    };
  }

  const autoCloseAt =
    state.autoCloseSeconds > 0 ? now + state.autoCloseSeconds * 1000 : null;
  const requestedTargetId = payload.targetLockerId ?? state.targetLockerId;
  const isAdmin = matchedCard?.role === "ADMIN";

  // 2) PUBLIC_DYNAMIC mode
  if (state.mode === "PUBLIC_DYNAMIC") {
    const existingLocker =
      state.lockers.find((l) => uidEquals(l.boundUid, uid)) ?? null;

    if (requestedTargetId) {
      const targetLocker = state.lockers.find(
        (l) => l.id === requestedTargetId
      );
      if (!targetLocker) {
        return state;
      }

      if (targetLocker.isPersonalKeyLocker && targetLocker.assignedUid) {
        if (uidEquals(targetLocker.assignedUid, uid) || isAdmin) {
          if (targetLocker.doorOpen) {
            return handleAlreadyOpenDoorScan(
              state,
              targetLocker,
              {
                uid,
                source,
                cardLabel,
                infoMessage: `Pintu ${targetLocker.id} sudah terbuka. Buka panel Isi Loker untuk menaruh file & teks.`,
                clearTarget: true,
              },
              now
            );
          }

          const isMasterOverride =
            isAdmin && !uidEquals(targetLocker.assignedUid, uid);
          const ownerLabel =
            targetLocker.assignedLabel ?? matchedCard?.ownerName ?? masked;
          const message = isMasterOverride
            ? `Master Override: ${targetLocker.id} dibuka oleh ${matchedCard.ownerName}.`
            : `${targetLocker.id} terbuka untuk ${ownerLabel}. Silakan akses atau tambah file & teks.`;
          const openedSession = resolveScanSessionOwner(state, targetLocker.id);
          const nextLockers = state.lockers.map((l) =>
            l.id === targetLocker.id
              ? {
                  ...l,
                  status: "DEPOSITING" as LockerStatus,
                  doorOpen: true,
                  locked: false,
                  openedBySessionHash: openedSession,
                  autoCloseAt: null,
                  lastEventText: isMasterOverride
                    ? "Dibuka Master Key"
                    : "Terbuka (Key Cocok)",
                }
              : l
          );
          return {
            ...state,
            targetLockerId: null,
            targetSessionHash: null,
            lockers: nextLockers,
            lastScanEvent: buildScanSummary(
              {
                uid,
                source,
                outcome: "GRANTED_OPEN",
                lockerId: targetLocker.id,
                cardLabel,
                message,
              },
              now
            ),
            logs: appendLog(
              state.logs,
              {
                uid,
                lockerId: targetLocker.id,
                source,
                action: isMasterOverride ? "ADMIN_OVERRIDE" : "SCAN_UNLOCK",
                success: true,
                message,
              },
              now
            ),
            updatedAt: now,
          };
        }

        const message = "Akses kartu ditolak! Kartu tidak cocok.";
        const nextLockers = state.lockers.map((l) =>
          l.id === targetLocker.id
            ? {
                ...l,
                lastAlertAt: now,
                lastEventText: "Kartu tidak cocok!",
              }
            : l
        );
        return {
          ...state,
          targetLockerId: null,
          lockers: nextLockers,
          lastScanEvent: buildScanSummary(
            {
              uid,
              source,
              outcome: "DENIED",
              lockerId: targetLocker.id,
              cardLabel,
              message,
            },
            now
          ),
          logs: appendLog(
            state.logs,
            {
              uid,
              lockerId: targetLocker.id,
              source,
              action: "SCAN_DENIED",
              success: false,
              message,
            },
            now
          ),
          updatedAt: now,
        };
      }

      if (
        isAdmin &&
        targetLocker.status === "OCCUPIED" &&
        !uidEquals(targetLocker.boundUid, uid)
      ) {
        const message = `Master Override: ${targetLocker.id} dibuka oleh ${matchedCard.ownerName}.`;
        const openedSession = resolveScanSessionOwner(state, targetLocker.id);
        const nextLockers = state.lockers.map((l) =>
          l.id === targetLocker.id
            ? {
                ...l,
                status: "RETRIEVING" as LockerStatus,
                doorOpen: true,
                locked: false,
                openedBySessionHash: openedSession,
                autoCloseAt,
                lastEventText: "Dibuka Master Key",
              }
            : l
        );
        return {
          ...state,
          targetLockerId: null,
          targetSessionHash: null,
          lockers: nextLockers,
          lastScanEvent: buildScanSummary(
            {
              uid,
              source,
              outcome: "GRANTED_RETURN",
              lockerId: targetLocker.id,
              cardLabel,
              message,
            },
            now
          ),
          logs: appendLog(
            state.logs,
            {
              uid,
              lockerId: targetLocker.id,
              source,
              action: "ADMIN_OVERRIDE",
              success: true,
              message,
            },
            now
          ),
          updatedAt: now,
        };
      }

      if (targetLocker.status === "AVAILABLE") {
        const personalLocker = state.lockers.find(
      (l) => l.isPersonalKeyLocker && uidEquals(l.assignedUid, uid)
    );

    if (personalLocker) {
      if (personalLocker.doorOpen) {
        return handleAlreadyOpenDoorScan(
          state,
          personalLocker,
          {
            uid,
            source,
            cardLabel,
            infoMessage: `Pintu ${personalLocker.id} sudah terbuka. Kelola file & teks di website lalu tutup & kunci setelah selesai.`,
            clearTarget: true,
          },
          now
        );
      }

      const ownerDisplay =
        personalLocker.assignedLabel ?? matchedCard?.ownerName ?? masked;
      const message = `${personalLocker.id} terbuka! Kunci NFC terverifikasi — silakan akses atau taruh file & teks.`;
      const openedSession = resolveScanSessionOwner(state, personalLocker.id);
      const nextLockers = state.lockers.map((l) =>
        l.id === personalLocker.id
          ? {
              ...l,
              status: "DEPOSITING" as LockerStatus,
              doorOpen: true,
              locked: false,
              openedBySessionHash: openedSession,
              autoCloseAt: null,
              lastEventText: `Terbuka (${ownerDisplay})`,
            }
          : l
      );

      return {
        ...state,
        targetLockerId: null,
        targetSessionHash: null,
        lockers: nextLockers,
        lastScanEvent: buildScanSummary(
          {
            uid,
            source,
            outcome: "GRANTED_OPEN",
            lockerId: personalLocker.id,
            cardLabel,
            message,
          },
          now
        ),
        logs: appendLog(
          state.logs,
          {
            uid,
            lockerId: personalLocker.id,
            source,
            action: "SCAN_UNLOCK",
            success: true,
            message,
          },
          now
        ),
        updatedAt: now,
      };
    }

    if (existingLocker) {
          const message = `Kartu ini masih mengunci ${existingLocker.id}. Buka ${existingLocker.id} dulu sebelum memakai loker baru.`;
          return {
            ...state,
            targetLockerId: null,
            lastScanEvent: buildScanSummary(
              {
                uid,
                source,
                outcome: "DENIED",
                lockerId: existingLocker.id,
                cardLabel,
                message,
              },
              now
            ),
            logs: appendLog(
              state.logs,
              {
                uid,
                lockerId: targetLocker.id,
                source,
                action: "SCAN_DENIED",
                success: false,
                message,
              },
              now
            ),
            updatedAt: now,
          };
        }

        const ownerDisplay = matchedCard
          ? matchedCard.ownerName
          : `Tamu ${uid.slice(-5)}`;
        const message = `${targetLocker.id} terbuka untuk ${ownerDisplay}. Masukkan barang lalu tutup pintu.`;
        const openedSession = resolveScanSessionOwner(state, targetLocker.id);
        const nextLockers = state.lockers.map((l) =>
          l.id === targetLocker.id
            ? {
                ...l,
                status: "DEPOSITING" as LockerStatus,
                doorOpen: true,
                locked: false,
                openedBySessionHash: openedSession,
                boundUid: uid,
                boundLabel: ownerDisplay,
                occupiedAt: now,
                itemNote: payload.itemNote?.trim() ?? "",
                autoCloseAt,
                lastEventText: `Diklaim (${ownerDisplay})`,
              }
            : l
        );

        return {
          ...state,
          targetLockerId: null,
          targetSessionHash: null,
          lockers: nextLockers,
          lastScanEvent: buildScanSummary(
            {
              uid,
              source,
              outcome: "GRANTED_OPEN",
              lockerId: targetLocker.id,
              cardLabel,
              message,
            },
            now
          ),
          logs: appendLog(
            state.logs,
            {
              uid,
              lockerId: targetLocker.id,
              source,
              action: "SCAN_CLAIM",
              success: true,
              message,
            },
            now
          ),
          updatedAt: now,
        };
      }

      if (targetLocker.status === "OCCUPIED") {
        if (uidEquals(targetLocker.boundUid, uid)) {
          const message = `${targetLocker.id} terbuka! Silakan ambil barang dan tutup pintu untuk mengosongkan.`;
          const openedSession = resolveScanSessionOwner(state, targetLocker.id);
          const nextLockers = state.lockers.map((l) =>
            l.id === targetLocker.id
              ? {
                  ...l,
                  status: "RETRIEVING" as LockerStatus,
                  doorOpen: true,
                  locked: false,
                  openedBySessionHash: openedSession,
                  autoCloseAt,
                  lastEventText: "Pengambilan barang",
                }
              : l
          );
          return {
            ...state,
            targetLockerId: null,
            targetSessionHash: null,
            lockers: nextLockers,
            lastScanEvent: buildScanSummary(
              {
                uid,
                source,
                outcome: "GRANTED_RETURN",
                lockerId: targetLocker.id,
                cardLabel,
                message,
              },
              now
            ),
            logs: appendLog(
              state.logs,
              {
                uid,
                lockerId: targetLocker.id,
                source,
                action: "SCAN_RETURN_OPEN",
                success: true,
                message,
              },
              now
            ),
            updatedAt: now,
          };
        }

        const message = "Akses kartu ditolak! Kartu tidak cocok.";
        const nextLockers = state.lockers.map((l) =>
          l.id === targetLocker.id
            ? {
                ...l,
                lastAlertAt: now,
                lastEventText: "Kartu tidak cocok!",
              }
            : l
        );
        return {
          ...state,
          targetLockerId: null,
          lockers: nextLockers,
          lastScanEvent: buildScanSummary(
            {
              uid,
              source,
              outcome: "DENIED",
              lockerId: targetLocker.id,
              cardLabel,
              message,
            },
            now
          ),
          logs: appendLog(
            state.logs,
            {
              uid,
              lockerId: targetLocker.id,
              source,
              action: "SCAN_DENIED",
              success: false,
              message,
            },
            now
          ),
          updatedAt: now,
        };
      }

      if (uidEquals(targetLocker.boundUid, uid) || isAdmin) {
        return handleAlreadyOpenDoorScan(
          state,
          targetLocker,
          {
            uid,
            source,
            cardLabel,
            infoMessage: `Pintu ${targetLocker.id} sudah terbuka. Tutup pintu setelah selesai.`,
            clearTarget: true,
          },
          now
        );
      }

      const message = `${targetLocker.id} sedang dipakai oleh pengguna lain.`;
      return {
        ...state,
        targetLockerId: null,
        lastScanEvent: buildScanSummary(
          {
            uid,
            source,
            outcome: "DENIED",
            lockerId: targetLocker.id,
            cardLabel,
            message,
          },
          now
        ),
        logs: appendLog(
          state.logs,
          {
            uid,
            lockerId: targetLocker.id,
            source,
            action: "SCAN_DENIED",
            success: false,
            message,
          },
          now
        ),
        updatedAt: now,
      };
    }

    const personalLocker = state.lockers.find(
      (l) => l.isPersonalKeyLocker && uidEquals(l.assignedUid, uid)
    );

    if (personalLocker) {
      if (personalLocker.doorOpen) {
        return handleAlreadyOpenDoorScan(
          state,
          personalLocker,
          {
            uid,
            source,
            cardLabel,
            infoMessage: `Pintu ${personalLocker.id} sudah terbuka. Kelola file & teks di website lalu tutup & kunci setelah selesai.`,
            clearTarget: true,
          },
          now
        );
      }

      const ownerDisplay =
        personalLocker.assignedLabel ?? matchedCard?.ownerName ?? masked;
      const message = `${personalLocker.id} terbuka! Kunci NFC terverifikasi — silakan akses atau taruh file & teks.`;
      const openedSession = resolveScanSessionOwner(state, personalLocker.id);
      const nextLockers = state.lockers.map((l) =>
        l.id === personalLocker.id
          ? {
              ...l,
              status: "DEPOSITING" as LockerStatus,
              doorOpen: true,
              locked: false,
              openedBySessionHash: openedSession,
              autoCloseAt: null,
              lastEventText: `Terbuka (${ownerDisplay})`,
            }
          : l
      );

      return {
        ...state,
        targetLockerId: null,
        targetSessionHash: null,
        lockers: nextLockers,
        lastScanEvent: buildScanSummary(
          {
            uid,
            source,
            outcome: "GRANTED_OPEN",
            lockerId: personalLocker.id,
            cardLabel,
            message,
          },
          now
        ),
        logs: appendLog(
          state.logs,
          {
            uid,
            lockerId: personalLocker.id,
            source,
            action: "SCAN_UNLOCK",
            success: true,
            message,
          },
          now
        ),
        updatedAt: now,
      };
    }

    if (existingLocker) {
      if (existingLocker.status === "OCCUPIED") {
        const message = `${existingLocker.id} terbuka! Ambil barang lalu tutup pintu untuk menyelesaikan sesi.`;
        const openedSession = resolveScanSessionOwner(state, existingLocker.id);
        const nextLockers = state.lockers.map((l) =>
          l.id === existingLocker.id
            ? {
                ...l,
                status: "RETRIEVING" as LockerStatus,
                doorOpen: true,
                locked: false,
                openedBySessionHash: openedSession,
                autoCloseAt,
                lastEventText: "Pengambilan barang",
              }
            : l
        );
        return {
          ...state,
          targetLockerId: null,
          targetSessionHash: null,
          lockers: nextLockers,
          lastScanEvent: buildScanSummary(
            {
              uid,
              source,
              outcome: "GRANTED_RETURN",
              lockerId: existingLocker.id,
              cardLabel,
              message,
            },
            now
          ),
          logs: appendLog(
            state.logs,
            {
              uid,
              lockerId: existingLocker.id,
              source,
              action: "SCAN_RETURN_OPEN",
              success: true,
              message,
            },
            now
          ),
          updatedAt: now,
        };
      }

      return handleAlreadyOpenDoorScan(
        state,
        existingLocker,
        {
          uid,
          source,
          cardLabel,
          infoMessage: `Pintu ${existingLocker.id} masih terbuka. Tutup pintu setelah selesai.`,
          grantOutcome: "GRANTED_RETURN",
        },
        now
      );
    }

    // Prefer the card's dedicated registered locker if it is currently AVAILABLE
    const preferredAvailable = matchedCard?.assignedLockerId
      ? state.lockers.find(
          (l) =>
            l.id === matchedCard.assignedLockerId &&
            l.status === "AVAILABLE" &&
            !l.isPersonalKeyLocker
        )
      : undefined;

    const firstAvailable =
      preferredAvailable ??
      state.lockers.find(
        (l) => l.status === "AVAILABLE" && !l.isPersonalKeyLocker
      );

    if (!firstAvailable) {
      const message = "Semua loker sedang terisi! Tidak ada loker kosong.";
      return {
        ...state,
        lastScanEvent: buildScanSummary(
          {
            uid,
            source,
            outcome: "FULL",
            lockerId: null,
            cardLabel,
            message,
          },
          now
        ),
        logs: appendLog(
          state.logs,
          {
            uid,
            lockerId: null,
            source,
            action: "SCAN_DENIED",
            success: false,
            message,
          },
          now
        ),
        updatedAt: now,
      };
    }

    const ownerDisplay = matchedCard
      ? matchedCard.ownerName
      : `Tamu ${uid.slice(-5)}`;
    const message = `${firstAvailable.id} terbuka untuk ${ownerDisplay}. Masukkan barang lalu tutup pintu.`;
    const openedSession = resolveScanSessionOwner(state, firstAvailable.id);
    const nextLockers = state.lockers.map((l) =>
      l.id === firstAvailable.id
        ? {
            ...l,
            status: "DEPOSITING" as LockerStatus,
            doorOpen: true,
            locked: false,
            openedBySessionHash: openedSession,
            boundUid: uid,
            boundLabel: ownerDisplay,
            occupiedAt: now,
            itemNote: payload.itemNote?.trim() ?? "",
            autoCloseAt,
            lastEventText: `Diklaim (${ownerDisplay})`,
          }
        : l
    );

    return {
      ...state,
      targetLockerId: null,
      targetSessionHash: null,
      lockers: nextLockers,
      lastScanEvent: buildScanSummary(
        {
          uid,
          source,
          outcome: "GRANTED_OPEN",
          lockerId: firstAvailable.id,
          cardLabel,
          message,
        },
        now
      ),
      logs: appendLog(
        state.logs,
        {
          uid,
          lockerId: firstAvailable.id,
          source,
          action: "SCAN_CLAIM",
          success: true,
          message,
        },
        now
      ),
      updatedAt: now,
    };
  }

  // 3) ASSIGNED_FIXED mode
  if (isAdmin) {
    if (requestedTargetId) {
      const targetLocker = state.lockers.find(
        (l) => l.id === requestedTargetId
      );
      if (!targetLocker) return state;

      if (targetLocker.doorOpen) {
        return handleAlreadyOpenDoorScan(
          state,
          targetLocker,
          {
            uid,
            source,
            cardLabel,
            infoMessage: `Pintu ${targetLocker.id} sudah terbuka.`,
            clearTarget: true,
          },
          now
        );
      }

      const message = `Master Override: ${targetLocker.id} dibuka oleh ${matchedCard.ownerName}.`;
      const openedSession = resolveScanSessionOwner(state, targetLocker.id);
      const nextLockers = state.lockers.map((l) =>
        l.id === targetLocker.id
          ? {
              ...l,
              status: "DEPOSITING" as LockerStatus,
              doorOpen: true,
              locked: false,
              openedBySessionHash: openedSession,
              autoCloseAt,
              lastEventText: "Dibuka Master Key",
            }
          : l
      );

      return {
        ...state,
        targetLockerId: null,
        targetSessionHash: null,
        lockers: nextLockers,
        lastScanEvent: buildScanSummary(
          {
            uid,
            source,
            outcome: "GRANTED_OPEN",
            lockerId: targetLocker.id,
            cardLabel,
            message,
          },
          now
        ),
        logs: appendLog(
          state.logs,
          {
            uid,
            lockerId: targetLocker.id,
            source,
            action: "ADMIN_OVERRIDE",
            success: true,
            message,
          },
          now
        ),
        updatedAt: now,
      };
    }

    const message = `Kartu Master (${matchedCard.ownerName}) terbaca. Pilih loker di layar untuk membuka paksa.`;
    return {
      ...state,
      lastScanEvent: buildScanSummary(
        {
          uid,
          source,
          outcome: "INFO",
          lockerId: null,
          cardLabel,
          message,
        },
        now
      ),
      updatedAt: now,
    };
  }

  const fixedTarget = requestedTargetId
    ? state.lockers.find((l) => l.id === requestedTargetId)
    : state.lockers.find((l) => uidEquals(l.assignedUid, uid));

  if (!fixedTarget) {
    const message = "Akses kartu ditolak! Kartu tidak cocok.";
    return {
      ...state,
      targetLockerId: null,
      lastScanEvent: buildScanSummary(
        {
          uid,
          source,
          outcome: "DENIED",
          lockerId: null,
          cardLabel,
          message,
        },
        now
      ),
      logs: appendLog(
        state.logs,
        {
          uid,
          lockerId: null,
          source,
          action: "SCAN_DENIED",
          success: false,
          message,
        },
        now
      ),
      updatedAt: now,
    };
  }

  if (!uidEquals(fixedTarget.assignedUid, uid)) {
    const message = "Akses kartu ditolak! Kartu tidak cocok.";
    const nextLockers = state.lockers.map((l) =>
      l.id === fixedTarget.id
        ? {
            ...l,
            lastAlertAt: now,
            lastEventText: "Kartu tidak cocok!",
          }
        : l
    );
    return {
      ...state,
      targetLockerId: null,
      lockers: nextLockers,
      lastScanEvent: buildScanSummary(
        {
          uid,
          source,
          outcome: "DENIED",
          lockerId: fixedTarget.id,
          cardLabel,
          message,
        },
        now
      ),
      logs: appendLog(
        state.logs,
        {
          uid,
          lockerId: fixedTarget.id,
          source,
          action: "SCAN_DENIED",
          success: false,
          message,
        },
        now
      ),
      updatedAt: now,
    };
  }

  if (fixedTarget.doorOpen) {
    return handleAlreadyOpenDoorScan(
      state,
      fixedTarget,
      {
        uid,
        source,
        cardLabel,
        infoMessage: `Pintu ${fixedTarget.id} sudah terbuka.`,
        clearTarget: true,
      },
      now
    );
  }

  const ownerDisplay =
    fixedTarget.assignedLabel ?? matchedCard?.ownerName ?? uid;
  const message = `${fixedTarget.id} terbuka untuk ${ownerDisplay}.`;
  const openedSession = resolveScanSessionOwner(state, fixedTarget.id);
  const nextLockers = state.lockers.map((l) =>
    l.id === fixedTarget.id
      ? {
          ...l,
          status: "DEPOSITING" as LockerStatus,
          doorOpen: true,
          locked: false,
          openedBySessionHash: openedSession,
          autoCloseAt,
          lastEventText: `Terbuka (${ownerDisplay})`,
        }
      : l
  );

  return {
    ...state,
    targetLockerId: null,
    targetSessionHash: null,
    lockers: nextLockers,
    lastScanEvent: buildScanSummary(
      {
        uid,
        source,
        outcome: "GRANTED_OPEN",
        lockerId: fixedTarget.id,
        cardLabel,
        message,
      },
      now
    ),
    logs: appendLog(
      state.logs,
      {
        uid,
        lockerId: fixedTarget.id,
        source,
        action: "SCAN_UNLOCK",
        success: true,
        message,
      },
      now
    ),
    updatedAt: now,
  };
}

export function startCreateLockerRequest(
  state: LockerSystemState,
  input: {
    lockerId: string;
    size: LockerSize;
    ownerName: string;
    cardLabel: string;
    cardType: string;
    requireCard: boolean;
  },
  now = Date.now(),
  sessionHash?: string | null
): { state: LockerSystemState; error?: string } {
  if (
    sessionHash !== undefined &&
    state.pendingCreateLocker?.creatorSessionHash &&
    state.pendingCreateLocker.creatorSessionHash !== sessionHash &&
    now - state.pendingCreateLocker.createdAt < 120_000
  ) {
    return {
      state,
      error:
        "Perangkat lain sedang memproses pembuatan loker baru. Tunggu selesai atau coba sebentar lagi.",
    };
  }

  const cleanId = input.lockerId.trim().toUpperCase();
  if (!cleanId) {
    return { state, error: "Kode/Nama loker wajib diisi." };
  }
  if (state.lockers.some((l) => l.id.toUpperCase() === cleanId)) {
    return { state, error: `Loker dengan kode ${cleanId} sudah ada.` };
  }

  const request: LockerCreateRequest = {
    requestId: makeId("req"),
    lockerId: cleanId,
    size: input.size,
    ownerName: input.ownerName.trim() || `Pemilik ${cleanId}`,
    cardLabel: input.cardLabel.trim() || `Kunci ${cleanId}`,
    cardType: input.cardType.trim() || "Tag NTAG / NFC",
    requireCard: input.requireCard,
    capturedUid: null,
    capturedSource: null,
    capturedAt: null,
    createdAt: now,
    creatorSessionHash: sessionHash ?? null,
  };

  return {
    state: {
      ...state,
      scanIntent: input.requireCard ? "CREATE_LOCKER" : "ACCESS",
      pendingCreateLocker: request,
      updatedAt: now,
    },
  };
}

export function retryCreateLockerScan(
  state: LockerSystemState,
  now = Date.now(),
  sessionHash?: string | null
): LockerSystemState {
  if (!state.pendingCreateLocker) return state;
  if (
    sessionHash !== undefined &&
    state.pendingCreateLocker.creatorSessionHash &&
    state.pendingCreateLocker.creatorSessionHash !== sessionHash
  ) {
    return state;
  }
  return {
    ...state,
    scanIntent: "CREATE_LOCKER",
    pendingCreateLocker: {
      ...state.pendingCreateLocker,
      capturedUid: null,
      capturedSource: null,
      capturedAt: null,
    },
    updatedAt: now,
  };
}

export function cancelCreateLockerRequest(
  state: LockerSystemState,
  now = Date.now(),
  sessionHash?: string | null
): LockerSystemState {
  if (
    sessionHash !== undefined &&
    state.pendingCreateLocker?.creatorSessionHash &&
    state.pendingCreateLocker.creatorSessionHash !== sessionHash
  ) {
    return state;
  }
  return {
    ...state,
    scanIntent: state.scanIntent === "CREATE_LOCKER" ? "ACCESS" : state.scanIntent,
    pendingCreateLocker: null,
    updatedAt: now,
  };
}

export function confirmCreateLocker(
  state: LockerSystemState,
  overrides?: {
    ownerName?: string;
    cardLabel?: string;
    switchToFixed?: boolean;
    openNow?: boolean;
  },
  now = Date.now(),
  sessionHash?: string | null
): { state: LockerSystemState; error?: string } {
  const req = state.pendingCreateLocker;
  if (!req) {
    return { state, error: "Tidak ada permintaan pembuatan loker aktif." };
  }

  if (
    sessionHash !== undefined &&
    req.creatorSessionHash &&
    req.creatorSessionHash !== sessionHash
  ) {
    return {
      state,
      error: "Permintaan pembuatan loker ini dimulai dari perangkat lain.",
    };
  }

  if (req.requireCard && !req.capturedUid) {
    return {
      state,
      error: "Scan kartu NFC dari aplikasi Android terlebih dahulu.",
    };
  }

  if (state.lockers.some((l) => l.id.toUpperCase() === req.lockerId)) {
    return { state, error: `Loker ${req.lockerId} sudah terdaftar.` };
  }

  const nextNumber =
    state.lockers.reduce((max, l) => Math.max(max, l.number), 0) + 1;
  const ownerName = (overrides?.ownerName ?? req.ownerName).trim() || `Pemilik ${req.lockerId}`;
  const cardLabel = (overrides?.cardLabel ?? req.cardLabel).trim() || `Kunci ${req.lockerId}`;
  const hasSavedKey = Boolean(req.capturedUid);
  const startOpen = Boolean(overrides?.openNow);

  const newLocker: LockerUnit = {
    id: req.lockerId,
    number: nextNumber,
    size: req.size,
    status: hasSavedKey ? (startOpen ? "DEPOSITING" : "OCCUPIED") : "AVAILABLE",
    doorOpen: startOpen,
    locked: hasSavedKey && !startOpen,
    isPersonalKeyLocker: hasSavedKey,
    openedBySessionHash: startOpen
      ? (sessionHash ?? req.creatorSessionHash ?? null)
      : null,
    boundUid: null,
    boundLabel: null,
    occupiedAt: null,
    itemNote: "",
    assignedUid: req.capturedUid,
    assignedLabel: req.capturedUid ? ownerName : null,
    vaultItems: [],
    vaultSummary: { texts: 0, files: 0 },
    autoCloseAt: null,
    lastAlertAt: null,
    lastEventText: req.capturedUid
      ? startOpen
        ? "Dibuat & Terbuka"
        : "Kunci Tersimpan (Terkunci)"
      : "Baru dibuat",
  };

  let nextCards = state.cards;
  if (req.capturedUid) {
    const uid = req.capturedUid;
    nextCards = nextCards.map((c) =>
      c.assignedLockerId === req.lockerId && !uidEquals(c.uid, uid)
        ? { ...c, assignedLockerId: null }
        : c
    );
    const existingIndex = nextCards.findIndex((c) => uidEquals(c.uid, uid));
    const cardRecord: RfidCard = {
      id: existingIndex >= 0 ? nextCards[existingIndex].id : makeId("card"),
      uid,
      label: cardLabel,
      ownerName,
      role:
        existingIndex >= 0 ? nextCards[existingIndex].role : "USER",
      cardType: req.cardType,
      assignedLockerId: req.lockerId,
      createdAt: existingIndex >= 0 ? nextCards[existingIndex].createdAt : now,
    };

    if (existingIndex >= 0) {
      nextCards = nextCards.map((c, idx) =>
        idx === existingIndex ? cardRecord : c
      );
    } else {
      nextCards = [cardRecord, ...nextCards];
    }
  }

  const nextMode = overrides?.switchToFixed ? "ASSIGNED_FIXED" : state.mode;
  const nextLockers = syncFixedAssignments(
    [...state.lockers, newLocker],
    nextCards,
    nextMode
  );

  const message = req.capturedUid
    ? `Loker baru ${req.lockerId} dibuat dan diikat ke kartu ${maskUid(req.capturedUid)} (${ownerName}).`
    : `Loker baru ${req.lockerId} berhasil dibuat.`;

  return {
    state: {
      ...state,
      mode: nextMode,
      scanIntent: "ACCESS",
      pendingCreateLocker: null,
      lockers: nextLockers,
      cards: nextCards,
      logs: appendLog(
        state.logs,
        {
          uid: req.capturedUid,
          lockerId: req.lockerId,
          source: req.capturedSource ?? "SYSTEM",
          action: "LOCKER_CREATED",
          success: true,
          message,
        },
        now
      ),
      updatedAt: now,
    },
  };
}

export function deleteLocker(
  state: LockerSystemState,
  lockerId: string,
  now = Date.now(),
  sessionHash?: string | null
): { state: LockerSystemState; error?: string } {
  const accessErr = checkLockerSessionAccess(
    state,
    lockerId,
    sessionHash,
    "menghapus loker"
  );
  if (accessErr) {
    return { state, error: accessErr };
  }
  if (state.lockers.length <= 1) {
    return { state, error: "Minimal harus menyisakan 1 unit loker." };
  }
  const target = state.lockers.find((l) => l.id === lockerId);
  if (!target) return { state };

  const nextLockers = state.lockers.filter((l) => l.id !== lockerId);
  const nextCards = state.cards.map((c) =>
    c.assignedLockerId === lockerId ? { ...c, assignedLockerId: null } : c
  );

  return {
    state: {
      ...state,
      targetLockerId:
        state.targetLockerId === lockerId ? null : state.targetLockerId,
      targetSessionHash:
        state.targetLockerId === lockerId ? null : state.targetSessionHash,
      lockers: nextLockers,
      cards: nextCards,
      logs: appendLog(
        state.logs,
        {
          uid: null,
          lockerId,
          source: "SYSTEM",
          action: "LOCKER_DELETED",
          success: true,
          message: `Loker ${lockerId} dihapus dari rak.`,
        },
        now
      ),
      updatedAt: now,
    },
  };
}

export function closeLockerDoor(
  state: LockerSystemState,
  lockerId: string,
  isAuto = false,
  now = Date.now()
): LockerSystemState {
  const locker = state.lockers.find((l) => l.id === lockerId);
  if (!locker || !locker.doorOpen) return state;

  let nextLocker: LockerUnit;
  let action: ActivityLog["action"];
  let message: string;

  if (locker.isPersonalKeyLocker || state.mode === "ASSIGNED_FIXED") {
    const hasAssigned = Boolean(locker.assignedUid);
    nextLocker = {
      ...locker,
      status: hasAssigned ? "OCCUPIED" : "AVAILABLE",
      doorOpen: false,
      locked: hasAssigned,
      openedBySessionHash: null,
      autoCloseAt: null,
      lastEventText: hasAssigned
        ? "Terkunci Aman (Key Tersimpan)"
        : "Belum terdaftar",
    };
    action = isAuto ? "AUTO_LOCK" : "DOOR_CLOSE_LOCK";
    message = `${locker.id} ditutup${isAuto ? " otomatis" : ""}${hasAssigned ? " dan dikunci dengan kunci tersimpan." : "."}`;
  } else {
    if (locker.status === "RETRIEVING") {
      nextLocker = {
        ...locker,
        status: "AVAILABLE",
        doorOpen: false,
        locked: false,
        openedBySessionHash: null,
        boundUid: null,
        boundLabel: null,
        occupiedAt: null,
        itemNote: "",
        vaultItems: [],
        vaultSummary: { texts: 0, files: 0 },
        autoCloseAt: null,
        lastEventText: "Sesi selesai (Kosong)",
      };
      action = "DOOR_CLOSE_RELEASE";
      message = `${locker.id} ditutup${isAuto ? " otomatis" : ""} — loker kembali kosong.`;
    } else {
      const hasOwner = Boolean(locker.boundUid);
      nextLocker = {
        ...locker,
        status: hasOwner ? "OCCUPIED" : "AVAILABLE",
        doorOpen: false,
        locked: hasOwner,
        openedBySessionHash: null,
        autoCloseAt: null,
        lastEventText: hasOwner ? "Terkunci aman" : "Kosong",
      };
      action = isAuto ? "AUTO_LOCK" : "DOOR_CLOSE_LOCK";
      message = hasOwner
        ? `${locker.id} ditutup${isAuto ? " otomatis" : ""} dan solenoid terkunci.`
        : `${locker.id} ditutup.`;
    }
  }

  return {
    ...state,
    lockers: state.lockers.map((l) => (l.id === lockerId ? nextLocker : l)),
    logs: appendLog(
      state.logs,
      {
        uid: locker.boundUid ?? locker.assignedUid,
        lockerId,
        source: "SYSTEM",
        action,
        success: true,
        message,
      },
      now
    ),
    updatedAt: now,
  };
}

export function forceUnlockLocker(
  state: LockerSystemState,
  lockerId: string,
  releaseSession = false,
  now = Date.now()
): LockerSystemState {
  const locker = state.lockers.find((l) => l.id === lockerId);
  if (!locker) return state;

  const autoCloseAt =
    state.autoCloseSeconds > 0 ? now + state.autoCloseSeconds * 1000 : null;

  const keepKeyLocked = Boolean(
    (state.mode === "ASSIGNED_FIXED" || locker.isPersonalKeyLocker) &&
      locker.assignedUid
  );

  const nextLocker: LockerUnit = releaseSession
    ? {
        ...locker,
        status: keepKeyLocked ? "OCCUPIED" : "AVAILABLE",
        doorOpen: false,
        locked: keepKeyLocked,
        openedBySessionHash: null,
        boundUid: null,
        boundLabel: null,
        occupiedAt: null,
        itemNote: "",
        vaultItems: [],
        vaultSummary: { texts: 0, files: 0 },
        autoCloseAt: null,
        lastEventText: "Direset Admin",
      }
    : {
        ...locker,
        status:
          state.mode === "PUBLIC_DYNAMIC" && locker.boundUid
            ? "RETRIEVING"
            : "DEPOSITING",
        doorOpen: true,
        locked: false,
        autoCloseAt: locker.isPersonalKeyLocker ? null : autoCloseAt,
        lastEventText: "Dibuka paksa Admin",
      };

  const message = releaseSession
    ? `${locker.id} dikosongkan dan direset oleh Admin.`
    : `${locker.id} dibuka paksa oleh Admin.`;

  return {
    ...state,
    lockers: state.lockers.map((l) => (l.id === lockerId ? nextLocker : l)),
    logs: appendLog(
      state.logs,
      {
        uid: null,
        lockerId,
        source: "SYSTEM",
        action: "ADMIN_OVERRIDE",
        success: true,
        message,
      },
      now
    ),
    updatedAt: now,
  };
}

export function setOperationMode(
  state: LockerSystemState,
  mode: OperationMode,
  now = Date.now()
): LockerSystemState {
  if (state.mode === mode) return state;

  const syncedLockers = syncFixedAssignments(
    state.lockers,
    state.cards,
    mode
  ).map((locker) => {
    if (mode === "PUBLIC_DYNAMIC" && !locker.isPersonalKeyLocker) {
      const hasSession = Boolean(locker.boundUid);
      return {
        ...locker,
        status: locker.doorOpen
          ? locker.status === "RETRIEVING"
            ? ("RETRIEVING" as LockerStatus)
            : ("DEPOSITING" as LockerStatus)
          : hasSession
            ? ("OCCUPIED" as LockerStatus)
            : ("AVAILABLE" as LockerStatus),
        locked: locker.doorOpen ? false : hasSession,
      };
    }
    return locker;
  });

  const label =
    mode === "PUBLIC_DYNAMIC"
      ? "Penitipan Umum (Dinamis)"
      : "Loker Tetap (Terdaftar)";

  return {
    ...state,
    mode,
    targetLockerId: null,
    lockers: syncedLockers,
    logs: appendLog(
      state.logs,
      {
        uid: null,
        lockerId: null,
        source: "SYSTEM",
        action: "SYSTEM",
        success: true,
        message: `Mode operasi diubah ke ${label}.`,
      },
      now
    ),
    updatedAt: now,
  };
}

export function registerOrUpdateCard(
  state: LockerSystemState,
  input: {
    uid: string;
    label: string;
    ownerName: string;
    role: CardRole;
    cardType: string;
    assignedLockerId: string | null;
  },
  now = Date.now()
): { state: LockerSystemState; error?: string } {
  const uid = normalizeUid(input.uid);
  if (!uid) {
    return { state, error: "UID kartu wajib diisi." };
  }

  const assignedLockerId =
    input.role === "ADMIN" ? null : input.assignedLockerId || null;

  let nextCards = state.cards.map((card) =>
    assignedLockerId &&
    card.assignedLockerId === assignedLockerId &&
    !uidEquals(card.uid, uid)
      ? { ...card, assignedLockerId: null }
      : card
  );

  const existingIndex = nextCards.findIndex((c) => uidEquals(c.uid, uid));
  const cleanCard: RfidCard = {
    id: existingIndex >= 0 ? nextCards[existingIndex].id : makeId("card"),
    uid,
    label: input.label.trim() || `Kartu ${uid.slice(-5)}`,
    ownerName: input.ownerName.trim() || "Pengguna",
    role: input.role,
    cardType: input.cardType.trim() || "NFC / RFID",
    assignedLockerId,
    createdAt: existingIndex >= 0 ? nextCards[existingIndex].createdAt : now,
  };

  if (existingIndex >= 0) {
    nextCards = nextCards.map((c, idx) =>
      idx === existingIndex ? cleanCard : c
    );
  } else {
    nextCards = [cleanCard, ...nextCards];
  }

  const nextLockers = syncFixedAssignments(
    state.lockers,
    nextCards,
    state.mode
  );

  const message = `Kartu ${cleanCard.ownerName} (${maskUid(uid)})${
    assignedLockerId ? ` didaftarkan ke ${assignedLockerId}` : " disimpan"
  }.`;

  return {
    state: {
      ...state,
      cards: nextCards,
      lockers: nextLockers,
      lastCapturedEnrollUid: null,
      logs: appendLog(
        state.logs,
        {
          uid,
          lockerId: assignedLockerId,
          source: "SYSTEM",
          action: "CARD_REGISTERED",
          success: true,
          message,
        },
        now
      ),
      updatedAt: now,
    },
  };
}

export function deleteCard(
  state: LockerSystemState,
  cardId: string,
  now = Date.now()
): LockerSystemState {
  const target = state.cards.find((c) => c.id === cardId);
  if (!target) return state;

  const nextCards = state.cards.filter((c) => c.id !== cardId);
  const nextLockers = syncFixedAssignments(
    state.lockers,
    nextCards,
    state.mode
  );

  return {
    ...state,
    cards: nextCards,
    lockers: nextLockers,
    logs: appendLog(
      state.logs,
      {
        uid: target.uid,
        lockerId: target.assignedLockerId,
        source: "SYSTEM",
        action: "SYSTEM",
        success: true,
        message: `Kartu ${target.ownerName} (${maskUid(target.uid)}) dihapus dari daftar.`,
      },
      now
    ),
    updatedAt: now,
  };
}

export function setTargetLocker(
  state: LockerSystemState,
  lockerId: string | null,
  now = Date.now(),
  sessionHash?: string | null
): LockerSystemState {
  if (lockerId === null) {
    if (
      sessionHash !== undefined &&
      state.targetSessionHash &&
      state.targetSessionHash !== sessionHash
    ) {
      return state;
    }
    return {
      ...state,
      targetLockerId: null,
      targetSessionHash: null,
      updatedAt: now,
    };
  }

  const target = state.lockers.find((l) => l.id === lockerId);
  if (!target) return state;
  if (
    target.doorOpen &&
    target.openedBySessionHash &&
    target.openedBySessionHash !== DIRECT_PHONE_SESSION &&
    sessionHash !== undefined &&
    target.openedBySessionHash !== sessionHash
  ) {
    return state;
  }

  return {
    ...state,
    targetLockerId: lockerId,
    targetSessionHash: sessionHash ?? null,
    updatedAt: now,
  };
}

export function setScanIntent(
  state: LockerSystemState,
  intent: ScanIntent,
  now = Date.now()
): LockerSystemState {
  return {
    ...state,
    scanIntent: intent,
    updatedAt: now,
  };
}

export function setAutoCloseSeconds(
  state: LockerSystemState,
  seconds: number,
  now = Date.now()
): LockerSystemState {
  const clamped = Math.max(0, Math.min(60, Math.round(seconds)));
  return {
    ...state,
    autoCloseSeconds: clamped,
    updatedAt: now,
  };
}

export function processExpiredAutoCloses(
  state: LockerSystemState,
  now = Date.now()
): { state: LockerSystemState; changed: boolean } {
  let nextState = state;
  let changed = false;

  for (const locker of state.lockers) {
    if (locker.doorOpen && locker.autoCloseAt && now >= locker.autoCloseAt) {
      nextState = closeLockerDoor(nextState, locker.id, true, now);
      changed = true;
    }
  }

  return { state: nextState, changed };
}

export function pauseLockerAutoClose(
  state: LockerSystemState,
  lockerId: string,
  now = Date.now()
): LockerSystemState {
  const locker = state.lockers.find((l) => l.id === lockerId);
  if (!locker || !locker.doorOpen || locker.autoCloseAt === null) {
    return state;
  }
  return {
    ...state,
    lockers: state.lockers.map((l) =>
      l.id === lockerId ? { ...l, autoCloseAt: null } : l
    ),
    updatedAt: now,
  };
}

export function addVaultItemToLocker(
  state: LockerSystemState,
  lockerId: string,
  input:
    | {
        kind: "TEXT";
        title: string;
        textContent: string;
      }
    | {
        kind: "FILE";
        title: string;
        fileName: string;
        mimeType: string;
        sizeBytes: number;
        contentBase64: string;
      },
  now = Date.now(),
  sessionHash?: string | null
): { state: LockerSystemState; error?: string } {
  const locker = state.lockers.find((l) => l.id === lockerId);
  if (!locker) {
    return { state, error: `Loker ${lockerId} tidak ditemukan.` };
  }
  if (!locker.doorOpen) {
    return {
      state,
      error: `Loker ${lockerId} masih terkunci! Tap kartu NFC kunci di Android terlebih dahulu untuk membuka pintu.`,
    };
  }
  const sessionErr = checkLockerSessionAccess(
    state,
    lockerId,
    sessionHash,
    "mengisi atau melihat isi loker"
  );
  if (sessionErr) {
    return { state, error: sessionErr };
  }

  const currentItems = locker.vaultItems ?? [];
  if (currentItems.length >= 20) {
    return {
      state,
      error: "Maksimal 20 item per loker. Hapus item lama jika ingin menambah lagi.",
    };
  }

  if (input.kind === "TEXT") {
    const cleanText = input.textContent.trim();
    if (!cleanText) {
      return { state, error: "Isi teks tidak boleh kosong." };
    }
    const item: LockerVaultItem = {
      id: makeId("vault"),
      kind: "TEXT",
      title: input.title.trim() || "Catatan Loker",
      textContent: cleanText,
      createdAt: now,
    };
    const nextItems = [item, ...currentItems];
    const message = `Catatan teks '${item.title}' disimpan terenkripsi ke loker ${lockerId}.`;
    return {
      state: {
        ...state,
        lockers: state.lockers.map((l) =>
          l.id === lockerId
            ? {
                ...l,
                autoCloseAt: null,
                vaultItems: nextItems,
                vaultSummary: {
                  texts: nextItems.filter((x) => x.kind === "TEXT").length,
                  files: nextItems.filter((x) => x.kind === "FILE").length,
                },
                lastEventText: `Teks disimpan (${nextItems.length} item)`,
              }
            : l
        ),
        logs: appendLog(
          state.logs,
          {
            uid: null,
            lockerId,
            source: "SYSTEM",
            action: "VAULT_UPDATED",
            success: true,
            message,
          },
          now
        ),
        updatedAt: now,
      },
    };
  }

  if (!input.contentBase64 || !input.fileName.trim()) {
    return { state, error: "File tidak valid." };
  }
  if ((input.sizeBytes ?? 0) > 2 * 1024 * 1024) {
    return {
      state,
      error: "Ukuran file maksimal 2 MB per file agar aman disimpan terenkripsi.",
    };
  }

  const item: LockerVaultItem = {
    id: makeId("vault"),
    kind: "FILE",
    title: input.title.trim() || input.fileName.trim(),
    fileName: input.fileName.trim(),
    mimeType: input.mimeType || "application/octet-stream",
    sizeBytes: input.sizeBytes,
    contentBase64: input.contentBase64,
    createdAt: now,
  };
  const nextItems = [item, ...currentItems];
  const message = `File '${item.fileName}' disimpan terenkripsi ke loker ${lockerId}.`;

  return {
    state: {
      ...state,
      lockers: state.lockers.map((l) =>
        l.id === lockerId
          ? {
              ...l,
              autoCloseAt: null,
              vaultItems: nextItems,
              vaultSummary: {
                texts: nextItems.filter((x) => x.kind === "TEXT").length,
                files: nextItems.filter((x) => x.kind === "FILE").length,
              },
              lastEventText: `File disimpan (${nextItems.length} item)`,
            }
          : l
      ),
      logs: appendLog(
        state.logs,
        {
          uid: null,
          lockerId,
          source: "SYSTEM",
          action: "VAULT_UPDATED",
          success: true,
          message,
        },
        now
      ),
      updatedAt: now,
    },
  };
}

export function deleteVaultItemFromLocker(
  state: LockerSystemState,
  lockerId: string,
  itemId: string,
  now = Date.now(),
  sessionHash?: string | null
): { state: LockerSystemState; error?: string } {
  const locker = state.lockers.find((l) => l.id === lockerId);
  if (!locker) {
    return { state, error: `Loker ${lockerId} tidak ditemukan.` };
  }
  if (!locker.doorOpen) {
    return {
      state,
      error: `Loker ${lockerId} masih terkunci! Buka pintu dengan NFC dulu sebelum menghapus isi.`,
    };
  }
  const sessionErr = checkLockerSessionAccess(
    state,
    lockerId,
    sessionHash,
    "menghapus isi loker"
  );
  if (sessionErr) {
    return { state, error: sessionErr };
  }

  const currentItems = locker.vaultItems ?? [];
  const target = currentItems.find((i) => i.id === itemId);
  if (!target) {
    return { state };
  }

  const nextItems = currentItems.filter((i) => i.id !== itemId);
  const message = `Item '${target.title}' dihapus dari loker ${lockerId}.`;

  return {
    state: {
      ...state,
      lockers: state.lockers.map((l) =>
        l.id === lockerId
          ? {
              ...l,
              vaultItems: nextItems,
              vaultSummary: {
                texts: nextItems.filter((x) => x.kind === "TEXT").length,
                files: nextItems.filter((x) => x.kind === "FILE").length,
              },
              lastEventText: `Isi diperbarui (${nextItems.length} item)`,
            }
          : l
      ),
      logs: appendLog(
        state.logs,
        {
          uid: null,
          lockerId,
          source: "SYSTEM",
          action: "VAULT_UPDATED",
          success: true,
          message,
        },
        now
      ),
      updatedAt: now,
    },
  };
}

/**
 * Strips raw plaintext UIDs, strips server-only session hashes, and hides
 * locked or other-browser locker vault payloads before serializing state to clients.
 */
export function sanitizeStateForClient(
  state: LockerSystemState,
  viewerSessionHash?: string | null
): LockerSystemState {
  const enforceSessionFilter = viewerSessionHash !== undefined;
  const normalizedViewer = viewerSessionHash ?? "";

  const visiblePending =
    state.pendingCreateLocker &&
    (!enforceSessionFilter ||
      !state.pendingCreateLocker.creatorSessionHash ||
      state.pendingCreateLocker.creatorSessionHash === normalizedViewer)
      ? (() => {
          const { creatorSessionHash: _cs, ...rest } = state.pendingCreateLocker;
          void _cs;
          return {
            ...rest,
            capturedUid: rest.capturedUid ? maskUid(rest.capturedUid) : null,
          };
        })()
      : null;

  const visibleTargetId =
    !enforceSessionFilter ||
    !state.targetSessionHash ||
    state.targetSessionHash === normalizedViewer
      ? state.targetLockerId
      : null;

  return {
    ...state,
    targetLockerId: visibleTargetId,
    targetSessionHash: undefined,
    lastCapturedEnrollUid: state.lastCapturedEnrollUid
      ? maskUid(state.lastCapturedEnrollUid)
      : null,
    pendingCreateLocker: visiblePending,
    lockers: state.lockers.map((l) => {
      const items = l.vaultItems ?? [];
      const texts = items.filter((i) => i.kind === "TEXT").length;
      const files = items.filter((i) => i.kind === "FILE").length;
      const { openedBySessionHash, ...restLocker } = l;

      let openedByCurrentBrowser = false;
      let openedByOtherBrowser = false;
      let needsBrowserVerification = false;

      if (l.doorOpen) {
        if (!enforceSessionFilter) {
          openedByCurrentBrowser = true;
        } else if (openedBySessionHash === DIRECT_PHONE_SESSION) {
          needsBrowserVerification = true;
        } else if (openedBySessionHash) {
          openedByCurrentBrowser =
            Boolean(normalizedViewer) &&
            openedBySessionHash === normalizedViewer;
          openedByOtherBrowser = !openedByCurrentBrowser;
        } else {
          openedByCurrentBrowser = true;
        }
      }

      return {
        ...restLocker,
        boundUid: l.boundUid ? maskUid(l.boundUid) : null,
        assignedUid: l.assignedUid ? maskUid(l.assignedUid) : null,
        openedByCurrentBrowser,
        openedByOtherBrowser,
        needsBrowserVerification,
        vaultSummary: l.vaultSummary ?? { texts, files },
        // Redact stored files & texts whenever locked or opened on another device!
        vaultItems: l.doorOpen && openedByCurrentBrowser ? items : [],
      };
    }),
    cards: state.cards.map((c) => ({
      ...c,
      uid: maskUid(c.uid),
    })),
    logs: state.logs.map((entry) => ({
      ...entry,
      uid: entry.uid ? maskUid(entry.uid) : null,
    })),
    lastScanEvent: state.lastScanEvent
      ? {
          ...state.lastScanEvent,
          uid:
            state.lastScanEvent.uid === "-"
              ? "-"
              : maskUid(state.lastScanEvent.uid),
        }
      : null,
  };
}
