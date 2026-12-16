package id.smartlocker.nfc

import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.media.ToneGenerator
import android.net.Uri
import android.nfc.NfcAdapter
import android.nfc.Tag
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class MainActivity : ComponentActivity(), NfcAdapter.ReaderCallback {

    private var nfcAdapter: NfcAdapter? = null
    private val prefs by lazy {
        getSharedPreferences("smartlocker_prefs", Context.MODE_PRIVATE)
    }

    private var serverUrl by mutableStateOf("http://127.0.0.1:3000")
    private var scannerKey by mutableStateOf("")
    private var nfcHardwareState by mutableStateOf(NfcHardwareState.UNAVAILABLE)
    private var snapshot by mutableStateOf<ServerSnapshot?>(null)
    private var connected by mutableStateOf(false)
    private var isSending by mutableStateOf(false)
    private var lastLocalError by mutableStateOf<String?>(null)
    private var scanNotification by mutableStateOf<ScanNotification?>(null)
    private var selectedTargetLockerId by mutableStateOf<String?>(null)

    private var lastScannedUidKey: String = ""
    private var lastScannedAtMs: Long = 0L

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        serverUrl = prefs.getString("server_url", "http://127.0.0.1:3000")
            ?: "http://127.0.0.1:3000"
        scannerKey = prefs.getString("scanner_key", "") ?: ""

        handleDeepLink(intent)
        nfcAdapter = NfcAdapter.getDefaultAdapter(this)
        updateNfcHardwareState()

        setContent {
            val scope = rememberCoroutineScope()

            // Continuous sync loop while app is active
            LaunchedEffect(serverUrl) {
                while (true) {
                    val result = withContext(Dispatchers.IO) {
                        LockerApiClient.fetchState(serverUrl)
                    }
                    when (result) {
                        is ApiOutcome.Success -> {
                            snapshot = result.data
                            connected = true
                            lastLocalError = null
                        }
                        is ApiOutcome.Failure -> {
                            connected = false
                            if (snapshot == null) {
                                lastLocalError = result.message
                            }
                        }
                    }
                    val pollDelayMs = if (snapshot?.pendingCreateLocker != null) {
                        2000L
                    } else {
                        5000L
                    }
                    delay(pollDelayMs)
                }
            }

            SmartLockerScannerScreen(
                serverUrl = serverUrl,
                scannerKey = scannerKey,
                nfcHardware = nfcHardwareState,
                snapshot = snapshot,
                connected = connected,
                isSending = isSending,
                lastLocalError = lastLocalError,
                scanNotification = scanNotification,
                selectedTargetLockerId = selectedTargetLockerId,
                onSelectTargetLocker = { lockerId ->
                    selectedTargetLockerId = lockerId
                },
                onDismissNotification = {
                    scanNotification = null
                },
                onOpenNfcSettings = {
                    startActivity(Intent(Settings.ACTION_NFC_SETTINGS))
                },
                onSaveServerConfig = { newUrl, newKey ->
                    val cleaned = LockerApiClient.normalizeServerUrl(newUrl)
                    if (cleaned.isNotEmpty()) {
                        serverUrl = cleaned
                        scannerKey = newKey.trim()
                        prefs.edit()
                            .putString("server_url", serverUrl)
                            .putString("scanner_key", scannerKey)
                            .apply()
                        lastLocalError = null
                        scope.launch { refreshOnce() }
                    }
                },
                onRefreshNow = {
                    scope.launch { refreshOnce() }
                },
                onCloseDoor = { lockerId ->
                    scope.launch {
                        isSending = true
                        val res = withContext(Dispatchers.IO) {
                            LockerApiClient.closeLockerDoor(serverUrl, lockerId)
                        }
                        isSending = false
                        when (res) {
                            is ApiOutcome.Success -> {
                                snapshot = res.data
                                connected = true
                                lastLocalError = null
                            }
                            is ApiOutcome.Failure -> {
                                lastLocalError = res.message
                            }
                        }
                    }
                }
            )
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleDeepLink(intent)
    }

    override fun onResume() {
        super.onResume()
        updateNfcHardwareState()
        enableForegroundNfcReader()
    }

    override fun onPause() {
        super.onPause()
        disableForegroundNfcReader()
    }

    override fun onTagDiscovered(tag: Tag?) {
        val rawId = tag?.id ?: return
        val uidHex = UidUtils.bytesToColonHex(rawId)
        if (uidHex.isBlank()) return

        val now = System.currentTimeMillis()
        if (uidHex == lastScannedUidKey && now - lastScannedAtMs < 1600L) {
            return
        }
        lastScannedUidKey = uidHex
        lastScannedAtMs = now

        runOnUiThread {
            vibratePulse(65L)
            isSending = true
            lastLocalError = null
            Thread {
                val res = LockerApiClient.sendScan(
                    serverUrl = serverUrl,
                    scannerKey = scannerKey,
                    uid = uidHex,
                    source = "PHONE_NFC",
                    targetLockerId = selectedTargetLockerId
                )
                runOnUiThread {
                    applyScanOutcome(res)
                }
            }.start()
        }
    }

    private suspend fun refreshOnce() {
        val res = withContext(Dispatchers.IO) {
            LockerApiClient.fetchState(serverUrl)
        }
        when (res) {
            is ApiOutcome.Success -> {
                snapshot = res.data
                connected = true
                lastLocalError = null
            }
            is ApiOutcome.Failure -> {
                connected = false
                lastLocalError = res.message
            }
        }
    }

    private fun applyScanOutcome(res: ApiOutcome<ServerSnapshot>) {
        isSending = false
        when (res) {
            is ApiOutcome.Success -> {
                snapshot = res.data
                connected = true
                lastLocalError = null
                val ev = res.data.lastScanEvent
                val now = System.currentTimeMillis()
                when (ev?.outcome) {
                    "DENIED", "FULL" -> {
                        playTone(ToneGenerator.TONE_SUP_ERROR, 260)
                        vibratePulse(140L)
                        scanNotification = ScanNotification(
                            id = now,
                            success = false,
                            title = "Akses Kartu Ditolak!",
                            message = if (ev.outcome == "FULL") ev.message else "Kartu tidak cocok."
                        )
                        Toast.makeText(
                            this,
                            "Akses kartu ditolak! Kartu tidak cocok.",
                            Toast.LENGTH_SHORT
                        ).show()
                    }
                    "ENROLLED_CAPTURE" -> {
                        playTone(ToneGenerator.TONE_PROP_ACK, 150)
                        vibratePulse(50L)
                        scanNotification = ScanNotification(
                            id = now,
                            success = true,
                            title = "Scan Berhasil!",
                            message = "Kartu kunci berhasil terbaca. Lanjutkan konfirmasi di website."
                        )
                        Toast.makeText(this, "Scan berhasil!", Toast.LENGTH_SHORT).show()
                    }
                    else -> {
                        playTone(ToneGenerator.TONE_PROP_ACK, 150)
                        vibratePulse(50L)
                        val lockerText = ev?.lockerId?.let { "Loker $it berhasil dibuka." }
                            ?: "Kartu berhasil dipindai."
                        scanNotification = ScanNotification(
                            id = now,
                            success = true,
                            title = "Scan Berhasil!",
                            message = lockerText
                        )
                        Toast.makeText(this, "Scan berhasil!", Toast.LENGTH_SHORT).show()
                    }
                }
            }
            is ApiOutcome.Failure -> {
                connected = false
                lastLocalError = res.message
                playTone(ToneGenerator.TONE_SUP_ERROR, 240)
            }
        }
    }

    private fun handleDeepLink(intent: Intent?) {
        val data: Uri = intent?.data ?: return
        if (data.scheme != "smartlocker") return

        val pairedServer = data.getQueryParameter("server")?.let {
            LockerApiClient.normalizeServerUrl(it)
        }
        val pairedKey = data.getQueryParameter("key")?.trim()

        if (!pairedServer.isNullOrBlank()) {
            serverUrl = pairedServer
            prefs.edit().putString("server_url", serverUrl).apply()
        }
        if (!pairedKey.isNullOrBlank()) {
            scannerKey = pairedKey
            prefs.edit().putString("scanner_key", scannerKey).apply()
        }
    }

    private fun updateNfcHardwareState() {
        val adapter = nfcAdapter
        nfcHardwareState = when {
            adapter == null -> NfcHardwareState.UNAVAILABLE
            !adapter.isEnabled -> NfcHardwareState.DISABLED
            else -> NfcHardwareState.READY
        }
    }

    private fun enableForegroundNfcReader() {
        val adapter = nfcAdapter ?: return
        if (!adapter.isEnabled) return
        val flags = NfcAdapter.FLAG_READER_NFC_A or
            NfcAdapter.FLAG_READER_NFC_B or
            NfcAdapter.FLAG_READER_NFC_F or
            NfcAdapter.FLAG_READER_NFC_V or
            NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK
        adapter.enableReaderMode(this, this, flags, null)
    }

    private fun disableForegroundNfcReader() {
        try {
            nfcAdapter?.disableReaderMode(this)
        } catch (_: Exception) {
            // Ignore when adapter unavailable
        }
    }

    private fun vibratePulse(durationMs: Long) {
        try {
            val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val mgr = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
                mgr.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
            }
            vibrator.vibrate(
                VibrationEffect.createOneShot(durationMs, VibrationEffect.DEFAULT_AMPLITUDE)
            )
        } catch (_: Exception) {
            // Best-effort haptic
        }
    }

    private fun playTone(tone: Int, durationMs: Int) {
        try {
            val tg = ToneGenerator(AudioManager.STREAM_NOTIFICATION, 75)
            tg.startTone(tone, durationMs)
            Thread {
                Thread.sleep((durationMs + 80).toLong())
                tg.release()
            }.start()
        } catch (_: Exception) {
            // Best-effort tone
        }
    }
}
