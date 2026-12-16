package id.smartlocker.nfc

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

private val InkBlack = Color(0xFF0A0A0A)
private val BgCanvas = Color(0xFFFAFAFA)
private val SurfaceWhite = Color(0xFFFFFFFF)
private val SubtleGray = Color(0xFFF2F2F2)
private val MutedText = Color(0xFF666666)
private val BorderLight = Color(0xFFDCDCDC)
private val BorderStrong = Color(0xFF1A1A1A)

enum class NfcHardwareState {
    READY,
    DISABLED,
    UNAVAILABLE
}

@Composable
fun SmartLockerScannerScreen(
    serverUrl: String,
    scannerKey: String,
    nfcHardware: NfcHardwareState,
    snapshot: ServerSnapshot?,
    connected: Boolean,
    isSending: Boolean,
    lastLocalError: String?,
    scanNotification: ScanNotification?,
    selectedTargetLockerId: String?,
    onSelectTargetLocker: (String?) -> Unit,
    onDismissNotification: () -> Unit,
    onOpenNfcSettings: () -> Unit,
    onSaveServerConfig: (newUrl: String, newKey: String) -> Unit,
    onRefreshNow: () -> Unit,
    onCloseDoor: (String) -> Unit
) {
    var showServerDialog by remember { mutableStateOf(false) }

    val pending = snapshot?.pendingCreateLocker
    val isWaitingCreateScan = pending != null && pending.requireCard && pending.capturedUid == null
    val isEnrollMode = snapshot?.scanIntent == "ENROLL"

    LaunchedEffect(scanNotification?.id) {
        if (scanNotification != null) {
            delay(5000L)
            onDismissNotification()
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(BgCanvas)
            .statusBarsPadding()
            .navigationBarsPadding()
    ) {
        // Minimal Header Bar (without mute, server button, or sync/AES subtitle)
        Surface(
            color = SurfaceWhite,
            shadowElevation = 0.dp,
            border = BorderStroke(1.dp, BorderLight),
            modifier = Modifier.fillMaxWidth()
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 12.dp)
            ) {
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .size(38.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(InkBlack)
                ) {
                    Text(
                        text = "SL",
                        color = SurfaceWhite,
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Bold,
                        fontSize = 13.sp
                    )
                }
                Spacer(modifier = Modifier.width(10.dp))
                Text(
                    text = "SmartLocker NFC",
                    color = InkBlack,
                    fontWeight = FontWeight.Bold,
                    fontSize = 16.sp
                )
            }
        }

        LazyColumn(
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.fillMaxSize()
        ) {
            // Current Website URL Strip (tap row to edit URL if moving to Vercel later)
            item {
                Surface(
                    color = SurfaceWhite,
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, BorderLight),
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { showServerDialog = true }
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "WEBSITE LOKER",
                                fontFamily = FontFamily.Monospace,
                                fontSize = 10.sp,
                                color = MutedText,
                                fontWeight = FontWeight.SemiBold
                            )
                            Text(
                                text = serverUrl.ifBlank { "Ketuk untuk mengatur URL website" },
                                fontFamily = FontFamily.Monospace,
                                fontSize = 12.sp,
                                color = InkBlack,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                        Spacer(modifier = Modifier.width(8.dp))
                        TextButton(onClick = onRefreshNow) {
                            Text("Sync", color = InkBlack, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }

            // Scan Success / Access Denied Notification Banner
            item {
                AnimatedVisibility(visible = scanNotification != null || lastLocalError != null) {
                    val isError = lastLocalError != null || scanNotification?.success == false
                    val notifTitle = when {
                        lastLocalError != null -> "GAGAL TERHUBUNG"
                        scanNotification != null -> scanNotification.title
                        else -> ""
                    }
                    val notifMessage = when {
                        lastLocalError != null -> lastLocalError
                        scanNotification != null -> scanNotification.message
                        else -> ""
                    }

                    Surface(
                        color = InkBlack,
                        shape = RoundedCornerShape(14.dp),
                        border = BorderStroke(1.5.dp, BorderStrong),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp)
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = notifTitle.uppercase(),
                                    fontFamily = FontFamily.Monospace,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 11.sp,
                                    color = SurfaceWhite
                                )
                                Spacer(modifier = Modifier.height(2.dp))
                                Text(
                                    text = notifMessage,
                                    fontSize = 12.sp,
                                    color = if (isError) Color(0xFFDCDCDC) else SurfaceWhite
                                )
                            }
                            if (scanNotification != null) {
                                TextButton(onClick = onDismissNotification) {
                                    Text("Tutup", color = SurfaceWhite, fontSize = 11.sp)
                                }
                            }
                        }
                    }
                }
            }

            // Hardware NFC Status Banner
            if (nfcHardware != NfcHardwareState.READY) {
                item {
                    Surface(
                        color = SubtleGray,
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(1.dp, BorderStrong),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.padding(14.dp)
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = if (nfcHardware == NfcHardwareState.DISABLED) {
                                        "NFC HP SEDANG NONAKTIF"
                                    } else {
                                        "CHIP NFC TIDAK TERDETEKSI"
                                    },
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 12.sp,
                                    color = InkBlack
                                )
                                Text(
                                    text = if (nfcHardware == NfcHardwareState.DISABLED) {
                                        "Aktifkan NFC agar bisa menempelkan kartu langsung ke belakang HP."
                                    } else {
                                        "Perangkat ini tidak memiliki sensor NFC hardware."
                                    },
                                    fontSize = 11.sp,
                                    color = MutedText
                                )
                            }
                            if (nfcHardware == NfcHardwareState.DISABLED) {
                                Spacer(modifier = Modifier.width(8.dp))
                                Button(
                                    onClick = onOpenNfcSettings,
                                    colors = ButtonDefaults.buttonColors(containerColor = InkBlack)
                                ) {
                                    Text("Buka NFC", color = SurfaceWhite, fontSize = 11.sp)
                                }
                            }
                        }
                    }
                }
            }

            // Primary NFC Scan Radar Hero Card
            item {
                val heroBg = if (isWaitingCreateScan || isEnrollMode) InkBlack else SurfaceWhite
                val heroFg = if (isWaitingCreateScan || isEnrollMode) SurfaceWhite else InkBlack
                val heroSub = if (isWaitingCreateScan || isEnrollMode) Color(0xFFD0D0D0) else MutedText

                Surface(
                    color = heroBg,
                    shape = RoundedCornerShape(18.dp),
                    border = BorderStroke(2.dp, BorderStrong),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        modifier = Modifier.padding(horizontal = 20.dp, vertical = 22.dp)
                    ) {
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier.size(92.dp)
                        ) {
                            if (isSending) {
                                CircularProgressIndicator(
                                    color = heroFg,
                                    strokeWidth = 3.dp,
                                    modifier = Modifier.size(56.dp)
                                )
                            } else {
                                NfcPulseGlyph(
                                    tint = heroFg,
                                    active = nfcHardware == NfcHardwareState.READY && connected
                                )
                            }
                        }

                        Spacer(modifier = Modifier.height(10.dp))

                        val waitingPending = if (isWaitingCreateScan) pending else null
                        val capturedPending = if (pending != null && pending.capturedUid != null) pending else null

                        Text(
                            text = when {
                                waitingPending != null ->
                                    "IKAT KARTU LOKER ${waitingPending.lockerId}"
                                capturedPending != null ->
                                    "SCAN KARTU BERHASIL"
                                isEnrollMode ->
                                    "MODE DAFTAR KARTU AKTIF"
                                else ->
                                    "TEMPELKAN KARTU RFID / NFC"
                            },
                            color = heroFg,
                            fontWeight = FontWeight.Bold,
                            fontSize = 16.sp
                        )

                        Spacer(modifier = Modifier.height(6.dp))

                        Text(
                            text = when {
                                waitingPending != null ->
                                    "Website sedang menunggu tap kartu untuk loker ${waitingPending.lockerId} (${waitingPending.ownerName}). Tempelkan kartu ke belakang HP sekarang."
                                capturedPending != null ->
                                    "Kartu berhasil ditangkap untuk ${capturedPending.lockerId}. Kembali ke website lalu klik \"Buat & Aktifkan Loker\"."
                                isEnrollMode ->
                                    "Tempelkan kartu NFC ke belakang HP sekarang."
                                else ->
                                    "ReaderMode aktif — anti-redirect aplikasi bank/e-money. Tap kartu untuk membuka loker mahasiswa."
                            },
                            color = heroSub,
                            fontSize = 12.sp,
                            lineHeight = 17.sp
                        )
                    }
                }
            }

            // Target Locker Selector (optional override while scanning)
            if (snapshot != null && snapshot.lockers.isNotEmpty() && !isWaitingCreateScan && !isEnrollMode) {
                item {
                    Surface(
                        color = SurfaceWhite,
                        shape = RoundedCornerShape(14.dp),
                        border = BorderStroke(1.dp, BorderLight),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(14.dp)) {
                            Text(
                                text = "PILIH LOKER",
                                fontFamily = FontFamily.Monospace,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                color = InkBlack
                            )

                            Spacer(modifier = Modifier.height(8.dp))

                            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                item {
                                    FilterChip(
                                        selected = selectedTargetLockerId == null,
                                        onClick = { onSelectTargetLocker(null) },
                                        label = { Text("Auto", fontSize = 11.sp) },
                                        colors = FilterChipDefaults.filterChipColors(
                                            selectedContainerColor = InkBlack,
                                            selectedLabelColor = SurfaceWhite
                                        )
                                    )
                                }
                                items(snapshot.lockers, key = { it.id }) { locker ->
                                    FilterChip(
                                        selected = selectedTargetLockerId == locker.id,
                                        onClick = { onSelectTargetLocker(locker.id) },
                                        label = {
                                            Text(
                                                text = locker.id,
                                                fontFamily = FontFamily.Monospace,
                                                fontSize = 11.sp
                                            )
                                        },
                                        colors = FilterChipDefaults.filterChipColors(
                                            selectedContainerColor = InkBlack,
                                            selectedLabelColor = SurfaceWhite
                                        )
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // Live Locker Rack Monitor from Website
            if (snapshot != null && snapshot.lockers.isNotEmpty()) {
                item {
                    Surface(
                        color = SurfaceWhite,
                        shape = RoundedCornerShape(14.dp),
                        border = BorderStroke(1.dp, BorderLight),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(14.dp)) {
                            Text(
                                text = "STATUS RAK LOKER (${snapshot.lockers.size} UNIT)",
                                fontFamily = FontFamily.Monospace,
                                fontWeight = FontWeight.Bold,
                                fontSize = 11.sp,
                                color = InkBlack
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                snapshot.lockers.forEach { locker ->
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(SubtleGray)
                                            .border(
                                                width = 1.dp,
                                                color = if (locker.doorOpen) InkBlack else BorderLight,
                                                shape = RoundedCornerShape(10.dp)
                                            )
                                            .padding(horizontal = 12.dp, vertical = 9.dp)
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = "${locker.id} • ${lockerStatusLabel(locker)}",
                                                fontFamily = FontFamily.Monospace,
                                                fontWeight = FontWeight.Bold,
                                                fontSize = 12.sp,
                                                color = InkBlack
                                            )
                                            val holder = locker.boundLabel ?: locker.assignedLabel
                                            val metaParts = buildList {
                                                if (!holder.isNullOrBlank()) {
                                                    add(holder)
                                                }
                                                val totalItems = locker.textsCount + locker.filesCount
                                                if (totalItems > 0) {
                                                    add("${locker.textsCount} Teks • ${locker.filesCount} File")
                                                }
                                            }
                                            if (metaParts.isNotEmpty()) {
                                                Text(
                                                    text = metaParts.joinToString(" | "),
                                                    fontSize = 11.sp,
                                                    color = MutedText
                                                )
                                            }
                                        }
                                        if (locker.doorOpen) {
                                            Button(
                                                onClick = { onCloseDoor(locker.id) },
                                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                                colors = ButtonDefaults.buttonColors(containerColor = InkBlack)
                                            ) {
                                                Text("Kunci Loker", color = SurfaceWhite, fontSize = 11.sp)
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showServerDialog) {
        ServerConfigDialog(
            initialUrl = serverUrl,
            initialKey = scannerKey,
            onDismiss = { showServerDialog = false },
            onSave = { newUrl, newKey ->
                onSaveServerConfig(newUrl, newKey)
                showServerDialog = false
            }
        )
    }
}

private fun lockerStatusLabel(locker: LockerItem): String {
    return when {
        locker.doorOpen -> "PINTU TERBUKA"
        locker.locked -> "TERKUNCI"
        locker.status == "AVAILABLE" -> "KOSONG"
        else -> locker.status
    }
}

@Composable
private fun NfcPulseGlyph(tint: Color, active: Boolean) {
    val transition = rememberInfiniteTransition(label = "nfcPulse")
    val pulse by transition.animateFloat(
        initialValue = 0.25f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1500),
            repeatMode = RepeatMode.Restart
        ),
        label = "pulseAlpha"
    )

    Canvas(modifier = Modifier.size(84.dp)) {
        val center = Offset(size.width / 2f, size.height / 2f)
        val radii = listOf(18f, 32f, 46f, 60f)
        radii.forEachIndexed { idx, r ->
            val alpha = if (active) {
                ((1.2f - pulse + idx * 0.15f) % 1f).coerceIn(0.15f, 0.9f)
            } else {
                0.28f
            }
            drawCircle(
                color = tint.copy(alpha = alpha),
                radius = r * (size.minDimension / 130f),
                center = center,
                style = Stroke(width = 3.5f, cap = StrokeCap.Round)
            )
        }
        drawCircle(
            color = tint,
            radius = 9f * (size.minDimension / 130f),
            center = center
        )
    }
}

@Composable
private fun ServerConfigDialog(
    initialUrl: String,
    initialKey: String,
    onDismiss: () -> Unit,
    onSave: (url: String, key: String) -> Unit
) {
    var urlInput by remember(initialUrl) { mutableStateOf(initialUrl) }
    var keyInput by remember(initialKey) { mutableStateOf(initialKey) }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = SurfaceWhite,
        title = {
            Text(
                text = "Pengaturan URL Website",
                color = InkBlack,
                fontWeight = FontWeight.Bold,
                fontSize = 16.sp
            )
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "Masukkan URL website SmartLocker (Vercel HTTPS atau ADB lokal).",
                    color = MutedText,
                    fontSize = 12.sp
                )
                OutlinedTextField(
                    value = urlInput,
                    onValueChange = { urlInput = it },
                    singleLine = true,
                    label = { Text("URL Website Loker", fontSize = 12.sp) },
                    placeholder = { Text("https://smartlocker-anda.vercel.app", fontSize = 12.sp) },
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = InkBlack,
                        unfocusedBorderColor = BorderLight
                    ),
                    modifier = Modifier.fillMaxWidth()
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    OutlinedButton(
                        onClick = { urlInput = "http://127.0.0.1:3000" },
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                        border = BorderStroke(1.dp, BorderLight)
                    ) {
                        Text("USB ADB :3000", color = InkBlack, fontSize = 10.sp)
                    }
                }
                OutlinedTextField(
                    value = keyInput,
                    onValueChange = { keyInput = it },
                    singleLine = true,
                    label = { Text("Scanner API Key (opsional)", fontSize = 12.sp) },
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = InkBlack,
                        unfocusedBorderColor = BorderLight
                    ),
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            Button(
                onClick = { onSave(urlInput, keyInput) },
                colors = ButtonDefaults.buttonColors(containerColor = InkBlack)
            ) {
                Text("Simpan", color = SurfaceWhite)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Batal", color = MutedText)
            }
        }
    )
}
