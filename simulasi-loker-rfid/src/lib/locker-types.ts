export type OperationMode = "PUBLIC_DYNAMIC" | "ASSIGNED_FIXED";

export type ScanIntent = "ACCESS" | "ENROLL" | "CREATE_LOCKER";

export type ScanSource =
  | "PHONE_NFC"
  | "PHONE_VIRTUAL"
  | "DESKTOP_VIRTUAL"
  | "MANUAL_USB";

export type CardRole = "USER" | "ADMIN";

export type LockerSize = "S" | "M" | "L";

export type LockerStatus =
  | "AVAILABLE"
  | "DEPOSITING"
  | "OCCUPIED"
  | "RETRIEVING";

export type ScanOutcome =
  | "GRANTED_OPEN"
  | "GRANTED_RETURN"
  | "DENIED"
  | "ENROLLED_CAPTURE"
  | "FULL"
  | "INFO";

export type StorageBackend = "supabase_encrypted" | "local_encrypted";

export type VaultItemKind = "TEXT" | "FILE";

export const DIRECT_PHONE_SESSION = "__DIRECT_PHONE_SCAN__";

export interface LockerVaultItem {
  id: string;
  kind: VaultItemKind;
  title: string;
  textContent?: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  contentBase64?: string;
  createdAt: number;
}

export interface LockerVaultSummary {
  texts: number;
  files: number;
}

export interface LockerUnit {
  id: string; // e.g. "L-01"
  number: number;
  size: LockerSize;
  status: LockerStatus;
  doorOpen: boolean;
  locked: boolean;
  // Personal locker created with a saved NFC key (survives lock/unlock & preserves vault contents)
  isPersonalKeyLocker?: boolean;
  // Active dynamic session owner (PUBLIC_DYNAMIC)
  boundUid: string | null;
  boundLabel: string | null;
  occupiedAt: number | null;
  itemNote: string;
  // Registered card binding (ASSIGNED_FIXED & personal keyed lockers)
  assignedUid: string | null;
  assignedLabel: string | null;
  // Encrypted files & texts stored inside the locker (redacted when locked)
  vaultItems?: LockerVaultItem[];
  vaultSummary?: LockerVaultSummary;
  // Server-only session hash that owns the currently open door (stripped before client response)
  openedBySessionHash?: string | null;
  // Client-facing flags computed per viewer session in sanitizeStateForClient
  openedByCurrentBrowser?: boolean;
  openedByOtherBrowser?: boolean;
  needsBrowserVerification?: boolean;
  // Visual/timer metadata
  autoCloseAt: number | null;
  lastAlertAt: number | null;
  lastEventText: string | null;
}

export interface RfidCard {
  id: string;
  uid: string;
  label: string;
  ownerName: string;
  role: CardRole;
  cardType: string;
  assignedLockerId: string | null;
  createdAt: number;
}

export interface LockerCreateRequest {
  requestId: string;
  lockerId: string;
  size: LockerSize;
  ownerName: string;
  cardLabel: string;
  cardType: string;
  requireCard: boolean;
  capturedUid: string | null;
  capturedSource: ScanSource | null;
  capturedAt: number | null;
  createdAt: number;
  // Server-only creator browser session hash (stripped before client response)
  creatorSessionHash?: string | null;
}

export interface ScanEventSummary {
  id: string;
  timestamp: number;
  uid: string;
  source: ScanSource;
  outcome: ScanOutcome;
  lockerId: string | null;
  cardLabel: string | null;
  message: string;
}

export type LogAction =
  | "SCAN_UNLOCK"
  | "SCAN_CLAIM"
  | "SCAN_RETURN_OPEN"
  | "DOOR_CLOSE_LOCK"
  | "DOOR_CLOSE_RELEASE"
  | "AUTO_LOCK"
  | "SCAN_DENIED"
  | "ADMIN_OVERRIDE"
  | "ENROLL_CAPTURE"
  | "LOCKER_CREATED"
  | "LOCKER_DELETED"
  | "CARD_REGISTERED"
  | "VAULT_UPDATED"
  | "SYSTEM";

export interface ActivityLog {
  id: string;
  timestamp: number;
  uid: string | null;
  lockerId: string | null;
  source: ScanSource | "SYSTEM";
  action: LogAction;
  success: boolean;
  message: string;
}

export interface LockerSystemState {
  mode: OperationMode;
  scanIntent: ScanIntent;
  targetLockerId: string | null;
  // Server-only browser session hash that initiated targetLockerId (stripped before client response)
  targetSessionHash?: string | null;
  autoCloseSeconds: number;
  lastCapturedEnrollUid: string | null;
  lastCapturedEnrollSource: ScanSource | null;
  lastCapturedEnrollAt: number | null;
  pendingCreateLocker: LockerCreateRequest | null;
  lockers: LockerUnit[];
  cards: RfidCard[];
  logs: ActivityLog[];
  lastScanEvent: ScanEventSummary | null;
  connectedClients: number;
  storageBackend?: StorageBackend;
  encryptionActive?: boolean;
  setupWarning?: string | null;
  updatedAt: number;
}

export interface ScanRequestPayload {
  uid: string;
  source: ScanSource;
  targetLockerId?: string | null;
  itemNote?: string;
}
