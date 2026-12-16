package id.smartlocker.nfc

import java.util.Locale

data class LockerItem(
    val id: String,
    val number: Int,
    val size: String,
    val status: String,
    val doorOpen: Boolean,
    val locked: Boolean,
    val isPersonalKeyLocker: Boolean,
    val textsCount: Int,
    val filesCount: Int,
    val boundLabel: String?,
    val assignedLabel: String?,
    val lastEventText: String?
)

data class PendingCreateInfo(
    val requestId: String,
    val lockerId: String,
    val size: String,
    val ownerName: String,
    val cardLabel: String,
    val requireCard: Boolean,
    val capturedUid: String?
)

data class LastScanSummary(
    val id: String,
    val timestamp: Long,
    val uid: String,
    val source: String,
    val outcome: String,
    val lockerId: String?,
    val cardLabel: String?,
    val message: String
)

data class ServerSnapshot(
    val mode: String,
    val scanIntent: String,
    val targetLockerId: String?,
    val autoCloseSeconds: Int,
    val storageBackend: String?,
    val encryptionActive: Boolean,
    val setupWarning: String?,
    val pendingCreateLocker: PendingCreateInfo?,
    val lockers: List<LockerItem>,
    val lastScanEvent: LastScanSummary?,
    val updatedAt: Long
)

data class ScanNotification(
    val id: Long,
    val success: Boolean,
    val title: String,
    val message: String
)

object UidUtils {
    fun bytesToColonHex(bytes: ByteArray): String {
        if (bytes.isEmpty()) return ""
        return bytes.joinToString(":") { b ->
            String.format(Locale.US, "%02X", b.toInt() and 0xFF)
        }
    }
}
