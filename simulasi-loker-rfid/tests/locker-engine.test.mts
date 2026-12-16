import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addVaultItemToLocker,
  checkLockerSessionAccess,
  closeLockerDoor,
  confirmCreateLocker,
  createInitialState,
  deleteLocker,
  deleteVaultItemFromLocker,
  processExpiredAutoCloses,
  processScan,
  registerOrUpdateCard,
  retryCreateLockerScan,
  sanitizeStateForClient,
  setOperationMode,
  setScanIntent,
  setTargetLocker,
  startCreateLockerRequest,
} from "../src/lib/locker-engine.ts";
import { canonicalUidKey, normalizeUid, uidEquals } from "../src/lib/uid.ts";

describe("UID normalization", () => {
  it("normalizes colon, dash, and compact hex UIDs identically", () => {
    assert.equal(normalizeUid("04:a1:2b:3c"), "04:A1:2B:3C");
    assert.equal(normalizeUid("04-a1-2b-3c"), "04:A1:2B:3C");
    assert.equal(normalizeUid("04a12b3c"), "04:A1:2B:3C");
    assert.equal(normalizeUid("0009482716"), "0009482716");
    assert.equal(canonicalUidKey("04:a1:2b:3c"), "04A12B3C");
    assert.equal(uidEquals("04:a1:2b:3c", "04A12B3C"), true);
  });
});

describe("PUBLIC_DYNAMIC locker lifecycle", () => {
  it("claims first available locker, locks on close, denies wrong card, and releases on return", () => {
    let state = createInitialState(1000);

    // 1. Unknown/guest NFC card taps from phone PWA
    state = processScan(
      state,
      { uid: "04:11:22:33", source: "PHONE_NFC", itemNote: "Helm" },
      2000
    );
    assert.equal(state.lastScanEvent?.outcome, "GRANTED_OPEN");
    assert.equal(state.lastScanEvent?.lockerId, "L-01");
    assert.equal(state.lockers[0].status, "DEPOSITING");
    assert.equal(state.lockers[0].doorOpen, true);
    assert.equal(state.lockers[0].locked, false);
    assert.equal(state.lockers[0].itemNote, "Helm");

    // 2. Door closes -> locks securely
    state = closeLockerDoor(state, "L-01", false, 3000);
    assert.equal(state.lockers[0].status, "OCCUPIED");
    assert.equal(state.lockers[0].doorOpen, false);
    assert.equal(state.lockers[0].locked, true);

    // 3. Different card targets L-01 -> access denied
    state = processScan(
      state,
      {
        uid: "04:99:88:77",
        source: "PHONE_VIRTUAL",
        targetLockerId: "L-01",
      },
      4000
    );
    assert.equal(state.lastScanEvent?.outcome, "DENIED");
    assert.equal(state.lockers[0].locked, true);

    // 4. Same card (even without colons) taps -> opens for retrieval
    state = processScan(
      state,
      { uid: "04112233", source: "PHONE_NFC" },
      5000
    );
    assert.equal(state.lastScanEvent?.outcome, "GRANTED_RETURN");
    assert.equal(state.lastScanEvent?.lockerId, "L-01");
    assert.equal(state.lockers[0].status, "RETRIEVING");
    assert.equal(state.lockers[0].doorOpen, true);

    // 5. Door closes -> locker returns to AVAILABLE
    state = closeLockerDoor(state, "L-01", false, 6000);
    assert.equal(state.lockers[0].status, "AVAILABLE");
    assert.equal(state.lockers[0].boundUid, null);
    assert.equal(state.lockers[0].locked, false);
  });

  it("auto-closes door after timeout expires", () => {
    let state = createInitialState(1000);
    state = processScan(
      state,
      { uid: "04:55:66:77", source: "PHONE_NFC" },
      1000
    );
    assert.equal(state.lockers[0].doorOpen, true);
    assert.equal(state.lockers[0].autoCloseAt, 1000 + 8000);

    const early = processExpiredAutoCloses(state, 5000);
    assert.equal(early.changed, false);

    const expired = processExpiredAutoCloses(state, 9500);
    assert.equal(expired.changed, true);
    assert.equal(expired.state.lockers[0].doorOpen, false);
    assert.equal(expired.state.lockers[0].locked, true);
    assert.equal(expired.state.lockers[0].status, "OCCUPIED");
  });
});

describe("Create Locker Wizard with Phone PWA Scan", () => {
  it("captures NFC scan from phone PWA, creates locker bound to card, and prioritizes opening it", () => {
    let state = createInitialState(1000);
    const startRes = startCreateLockerRequest(
      state,
      {
        lockerId: "L-07",
        size: "L",
        ownerName: "Heri",
        cardLabel: "Tag NTAG Heri",
        cardType: "Tag NTAG / NFC",
        requireCard: true,
      },
      1100
    );
    assert.equal(startRes.error, undefined);
    state = startRes.state;
    assert.equal(state.scanIntent, "CREATE_LOCKER");
    assert.equal(state.pendingCreateLocker?.lockerId, "L-07");

    // Cannot confirm before scanning
    const premature = confirmCreateLocker(state, undefined, 1150);
    assert.ok(premature.error);

    // Phone PWA scans NFC card
    state = processScan(
      state,
      { uid: "04:aa:11:22", source: "PHONE_NFC" },
      1200
    );
    assert.equal(state.pendingCreateLocker?.capturedUid, "04:AA:11:22");
    assert.equal(state.scanIntent, "ACCESS");

    // Retry scan resets capturedUid & re-arms CREATE_LOCKER intent
    state = retryCreateLockerScan(state, 1250);
    assert.equal(state.pendingCreateLocker?.capturedUid, null);
    assert.equal(state.scanIntent, "CREATE_LOCKER");

    // Re-scan new card
    state = processScan(
      state,
      { uid: "04:bb:33:44", source: "PHONE_NFC" },
      1300
    );
    assert.equal(state.pendingCreateLocker?.capturedUid, "04:BB:33:44");

    // Confirm locker creation
    const confirmRes = confirmCreateLocker(state, { switchToFixed: false }, 1400);
    assert.equal(confirmRes.error, undefined);
    state = confirmRes.state;

    const newLocker = state.lockers.find((l) => l.id === "L-07");
    assert.ok(newLocker);
    assert.equal(newLocker.assignedUid, "04:BB:33:44");

    // Tapping that card in PUBLIC_DYNAMIC prioritizes L-07 instead of L-01!
    state = processScan(
      state,
      { uid: "04:bb:33:44", source: "PHONE_NFC" },
      1500
    );
    assert.equal(state.lastScanEvent?.lockerId, "L-07");

    // Can delete an unused locker
    const delRes = deleteLocker(state, "L-06", 1600);
    assert.equal(delRes.error, undefined);
    assert.equal(
      delRes.state.lockers.some((l) => l.id === "L-06"),
      false
    );
  });
});

describe("ASSIGNED_FIXED mode & enrollment capture", () => {
  it("captures UID during ENROLL intent without opening any locker", () => {
    let state = createInitialState(1000);
    state = setScanIntent(state, "ENROLL", 1500);
    state = processScan(
      state,
      { uid: "04:de:ad:be", source: "PHONE_NFC" },
      2000
    );

    assert.equal(state.scanIntent, "ACCESS");
    assert.equal(state.lastCapturedEnrollUid, "04:DE:AD:BE");
    assert.equal(state.lastScanEvent?.outcome, "ENROLLED_CAPTURE");
    assert.equal(state.lockers[0].doorOpen, false);
  });

  it("enforces registered card ownership in ASSIGNED_FIXED mode and supports Admin override", () => {
    let state = createInitialState(1000);
    state = setOperationMode(state, "ASSIGNED_FIXED", 1100);

    const reg = registerOrUpdateCard(
      state,
      {
        uid: "04:77:88:99",
        label: "Tag Rina",
        ownerName: "Rina",
        role: "USER",
        cardType: "Tag NTAG215",
        assignedLockerId: "L-04",
      },
      1200
    );
    assert.equal(reg.error, undefined);
    state = reg.state;

    state = processScan(
      state,
      { uid: "04:00:00:01", source: "PHONE_NFC" },
      1300
    );
    assert.equal(state.lastScanEvent?.outcome, "DENIED");

    state = processScan(
      state,
      { uid: "04:77:88:99", source: "PHONE_NFC" },
      1400
    );
    assert.equal(state.lastScanEvent?.outcome, "GRANTED_OPEN");
    assert.equal(state.lastScanEvent?.lockerId, "L-04");
    assert.equal(state.lockers[3].doorOpen, true);

    state = closeLockerDoor(state, "L-04", false, 1500);
    assert.equal(state.lockers[3].doorOpen, false);
    assert.equal(state.lockers[3].locked, true);
    assert.equal(state.lockers[3].assignedUid, "04:77:88:99");

    state = processScan(
      state,
      {
        uid: "04:AA:FF:01",
        source: "DESKTOP_VIRTUAL",
        targetLockerId: "L-04",
      },
      1600
    );
    assert.equal(state.lastScanEvent?.outcome, "GRANTED_OPEN");
    assert.equal(state.lockers[3].doorOpen, true);
  });

  it("sanitizes raw UIDs before sending state to browser clients", () => {
    let state = createInitialState(1000);
    state = processScan(
      state,
      { uid: "04:12:34:56:78:9A", source: "PHONE_NFC" },
      1200
    );
    const sanitized = sanitizeStateForClient(state);

    assert.equal(sanitized.cards[0].uid.includes("**"), true);
    assert.equal(sanitized.cards[0].uid, "04:AA:**:01");
    assert.equal(sanitized.lockers[0].boundUid, "04:12:**:9A");
    assert.equal(sanitized.lastScanEvent?.uid, "04:12:**:9A");
    assert.equal(JSON.stringify(sanitized).includes("04:12:34:56:78:9A"), false);
  });

  it("locks newly created keyed lockers, allows storing texts/files only when unlocked, and preserves contents across lock/unlock cycles", () => {
    let state = createInitialState(1000);

    // Demo vault L-06 starts locked with a saved key and sample text redacted from client
    const demoLockerLocked = sanitizeStateForClient(state).lockers.find(
      (l) => l.id === "L-06"
    );
    assert.equal(demoLockerLocked?.locked, true);
    assert.equal(demoLockerLocked?.vaultSummary?.texts, 1);
    assert.equal(demoLockerLocked?.vaultItems?.length, 0);

    // Create personal locker L-07 with NFC card key
    const startRes = startCreateLockerRequest(
      state,
      {
        lockerId: "L-07",
        size: "L",
        ownerName: "Heri",
        cardLabel: "Key Utama Heri",
        cardType: "Tag NTAG / NFC",
        requireCard: true,
      },
      1100
    );
    state = processScan(
      startRes.state,
      { uid: "04:CC:55:99", source: "PHONE_NFC" },
      1200
    );
    const created = confirmCreateLocker(state, { openNow: false }, 1300);
    assert.equal(created.error, undefined);
    state = created.state;

    const locker7 = state.lockers.find((l) => l.id === "L-07");
    assert.equal(locker7?.isPersonalKeyLocker, true);
    assert.equal(locker7?.locked, true);
    assert.equal(locker7?.doorOpen, false);

    // Cannot store text while L-07 is locked
    const deniedWrite = addVaultItemToLocker(
      state,
      "L-07",
      { kind: "TEXT", title: "Rahasia", textContent: "123456" },
      1350
    );
    assert.ok(deniedWrite.error);

    // Wrong card cannot open L-07 and denied message never exposes UID
    state = processScan(
      state,
      { uid: "04:FF:00:11", source: "PHONE_NFC", targetLockerId: "L-07" },
      1400
    );
    assert.equal(state.lastScanEvent?.outcome, "DENIED");
    assert.equal(
      state.lastScanEvent?.message,
      "Akses kartu ditolak! Kartu tidak cocok."
    );
    assert.equal(state.lastScanEvent?.message.includes("04:"), false);

    // Matching saved key card unlocks L-07
    state = processScan(
      state,
      { uid: "04:cc:55:99", source: "PHONE_NFC" },
      1500
    );
    assert.equal(state.lastScanEvent?.outcome, "GRANTED_OPEN");
    assert.equal(state.lastScanEvent?.lockerId, "L-07");
    assert.equal(
      state.lockers.find((l) => l.id === "L-07")?.doorOpen,
      true
    );

    // Store text and file while open
    const addedText = addVaultItemToLocker(
      state,
      "L-07",
      { kind: "TEXT", title: "PIN", textContent: "Kode Brankas: 8899" },
      1600
    );
    assert.equal(addedText.error, undefined);
    state = addedText.state;

    const addedFile = addVaultItemToLocker(
      state,
      "L-07",
      {
        kind: "FILE",
        title: "Catatan TXT",
        fileName: "catatan.txt",
        mimeType: "text/plain",
        sizeBytes: 12,
        contentBase64: Buffer.from("hello locker").toString("base64"),
      },
      1650
    );
    assert.equal(addedFile.error, undefined);
    state = addedFile.state;

    // Client sees both vault items while doorOpen === true
    const clientOpen = sanitizeStateForClient(state).lockers.find(
      (l) => l.id === "L-07"
    );
    assert.equal(clientOpen?.vaultItems?.length, 2);

    // Close & lock -> keeps key & vault items but redacts them from client state
    state = closeLockerDoor(state, "L-07", false, 1700);
    const lockedAfterClose = state.lockers.find((l) => l.id === "L-07");
    assert.equal(lockedAfterClose?.locked, true);
    assert.equal(lockedAfterClose?.doorOpen, false);
    assert.equal(lockedAfterClose?.vaultItems?.length, 2);

    const clientLocked = sanitizeStateForClient(state).lockers.find(
      (l) => l.id === "L-07"
    );
    assert.equal(clientLocked?.vaultItems?.length, 0);
    assert.equal(clientLocked?.vaultSummary?.texts, 1);
    assert.equal(clientLocked?.vaultSummary?.files, 1);

    // Unlock again -> items still there, and delete item works while open
    state = processScan(
      state,
      { uid: "04:cc:55:99", source: "PHONE_NFC" },
      1800
    );
    const itemToDelete = state.lockers
      .find((l) => l.id === "L-07")
      ?.vaultItems?.[0]?.id;
    assert.ok(itemToDelete);
    const afterDelete = deleteVaultItemFromLocker(
      state,
      "L-07",
      itemToDelete,
      1900
    );
    assert.equal(afterDelete.error, undefined);
    assert.equal(
      afterDelete.state.lockers.find((l) => l.id === "L-07")?.vaultItems?.length,
      1
    );
  });
});

describe("Per-browser unlock session isolation (Si A vs Si B)", () => {
  it("isolates open locker vault & create flow to the browser session that opened it", () => {
    const SESSION_A = "session-hash-laptop-a";
    const SESSION_B = "session-hash-laptop-b";

    let state = createInitialState(1000);

    // 1. Si A starts creating L-07; Si B cannot see pending wizard or hijack it
    const startA = startCreateLockerRequest(
      state,
      {
        lockerId: "L-07",
        size: "M",
        ownerName: "Si A",
        cardLabel: "Kunci Terenkripsi",
        cardType: "Tag NTAG / NFC",
        requireCard: true,
      },
      1100,
      SESSION_A
    );
    assert.equal(startA.error, undefined);
    state = startA.state;

    const viewBWhileCreating = sanitizeStateForClient(state, SESSION_B);
    assert.equal(viewBWhileCreating.pendingCreateLocker, null);

    const hijackCreateB = startCreateLockerRequest(
      state,
      {
        lockerId: "L-08",
        size: "M",
        ownerName: "Si B",
        cardLabel: "Kunci Terenkripsi",
        cardType: "Tag NTAG / NFC",
        requireCard: true,
      },
      1150,
      SESSION_B
    );
    assert.ok(hijackCreateB.error);

    // Android scans card for L-07, then Si A confirms with openNow: true
    state = processScan(
      state,
      { uid: "04:AA:BB:CC", source: "PHONE_NFC" },
      1200
    );
    const hijackConfirmB = confirmCreateLocker(
      state,
      { openNow: true },
      1250,
      SESSION_B
    );
    assert.ok(hijackConfirmB.error);

    const confirmA = confirmCreateLocker(
      state,
      { openNow: true },
      1300,
      SESSION_A
    );
    assert.equal(confirmA.error, undefined);
    state = confirmA.state;

    // 2. Si A adds a secret note while L-07 is open in Session A
    const addA = addVaultItemToLocker(
      state,
      "L-07",
      { kind: "TEXT", title: "Rahasia Si A", textContent: "PIN 9988" },
      1350,
      SESSION_A
    );
    assert.equal(addA.error, undefined);
    state = addA.state;

    // 3. Si A sees open locker & vault items; Si B sees it locked to another device with vault redacted
    const viewA = sanitizeStateForClient(state, SESSION_A).lockers.find(
      (l) => l.id === "L-07"
    );
    const viewB = sanitizeStateForClient(state, SESSION_B).lockers.find(
      (l) => l.id === "L-07"
    );
    assert.equal(viewA?.openedByCurrentBrowser, true);
    assert.equal(viewA?.openedByOtherBrowser, false);
    assert.equal(viewA?.vaultItems?.length, 1);

    assert.equal(viewB?.doorOpen, true);
    assert.equal(viewB?.openedByCurrentBrowser, false);
    assert.equal(viewB?.openedByOtherBrowser, true);
    assert.equal(viewB?.vaultItems?.length, 0);

    // 4. Si B is blocked from writing, deleting, or closing L-07 while Si A holds it open
    const writeB = addVaultItemToLocker(
      state,
      "L-07",
      { kind: "TEXT", title: "Inject", textContent: "bad" },
      1400,
      SESSION_B
    );
    assert.ok(writeB.error);
    assert.ok(checkLockerSessionAccess(state, "L-07", SESSION_B, "menutup loker"));
    assert.equal(checkLockerSessionAccess(state, "L-07", SESSION_A, "menutup loker"), null);

    // 5. Si A closes L-07 -> clears session lock cleanly
    state = closeLockerDoor(state, "L-07", false, 1500);
    assert.equal(state.lockers.find((l) => l.id === "L-07")?.doorOpen, false);
    assert.equal(
      state.lockers.find((l) => l.id === "L-07")?.openedBySessionHash,
      null
    );

    // 6. Later, unlocking via setTargetLocker binds the new opening browser session
    state = setTargetLocker(state, "L-07", 1600, SESSION_B);
    state = processScan(
      state,
      { uid: "04:AA:BB:CC", source: "PHONE_NFC" },
      1700
    );
    assert.equal(
      sanitizeStateForClient(state, SESSION_B).lockers.find((l) => l.id === "L-07")
        ?.openedByCurrentBrowser,
      true
    );
    assert.equal(
      sanitizeStateForClient(state, SESSION_A).lockers.find((l) => l.id === "L-07")
        ?.openedByOtherBrowser,
      true
    );
    assert.equal(
      sanitizeStateForClient(state, SESSION_A).lockers.find((l) => l.id === "L-07")
        ?.vaultItems?.length,
      0
    );
  });

  it("requires browser verification when a locker is opened directly from phone scan without a browser dialog", () => {
    const SESSION_A = "session-hash-laptop-a";
    const SESSION_B = "session-hash-laptop-b";

    let state = createInitialState(1000);
    state = processScan(
      state,
      { uid: "04:C8:21:7F", source: "PHONE_NFC" },
      1100
    );

    const viewA = sanitizeStateForClient(state, SESSION_A).lockers.find(
      (l) => l.id === "L-06"
    );
    const viewB = sanitizeStateForClient(state, SESSION_B).lockers.find(
      (l) => l.id === "L-06"
    );
    assert.equal(viewA?.doorOpen, true);
    assert.equal(viewA?.needsBrowserVerification, true);
    assert.equal(viewA?.openedByCurrentBrowser, false);
    assert.equal(viewA?.vaultItems?.length, 0);
    assert.equal(viewB?.needsBrowserVerification, true);
    assert.equal(viewB?.vaultItems?.length, 0);

    // Laptop A clicks "Buka dengan Kartu" (setTargetLocker) + taps card -> binds Session A and locks out Session B
    state = setTargetLocker(state, "L-06", 1200, SESSION_A);
    state = processScan(
      state,
      { uid: "04:C8:21:7F", source: "PHONE_NFC" },
      1300
    );
    const claimedA = sanitizeStateForClient(state, SESSION_A).lockers.find(
      (l) => l.id === "L-06"
    );
    const blockedB = sanitizeStateForClient(state, SESSION_B).lockers.find(
      (l) => l.id === "L-06"
    );
    assert.equal(claimedA?.openedByCurrentBrowser, true);
    assert.equal(claimedA?.needsBrowserVerification, false);
    assert.equal(claimedA?.vaultItems?.length, 1);

    assert.equal(blockedB?.openedByCurrentBrowser, false);
    assert.equal(blockedB?.openedByOtherBrowser, true);
    assert.equal(blockedB?.vaultItems?.length, 0);
  });
});
