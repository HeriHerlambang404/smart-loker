package id.smartlocker.nfc

import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

sealed class ApiOutcome<out T> {
    data class Success<T>(val data: T) : ApiOutcome<T>()
    data class Failure(val message: String, val httpCode: Int? = null) : ApiOutcome<Nothing>()
}

object LockerApiClient {
    private const val CONNECT_TIMEOUT_MS = 8000
    private const val READ_TIMEOUT_MS = 10000

    fun normalizeServerUrl(rawUrl: String): String {
        return rawUrl.trim().trimEnd('/')
    }

    fun fetchState(serverUrl: String): ApiOutcome<ServerSnapshot> {
        val base = normalizeServerUrl(serverUrl)
        if (!base.startsWith("http://") && !base.startsWith("https://")) {
            return ApiOutcome.Failure("URL server wajib diawali https:// atau http://")
        }

        return requestJson(
            urlString = "$base/api/state",
            method = "GET",
            bodyJson = null,
            scannerKey = null
        ).let { result ->
            when (result) {
                is ApiOutcome.Failure -> result
                is ApiOutcome.Success -> {
                    val obj = result.data
                    ApiOutcome.Success(parseSnapshot(obj))
                }
            }
        }
    }

    fun sendScan(
        serverUrl: String,
        scannerKey: String?,
        uid: String,
        source: String = "PHONE_NFC",
        targetLockerId: String? = null,
        itemNote: String? = null
    ): ApiOutcome<ServerSnapshot> {
        val base = normalizeServerUrl(serverUrl)
        if (!base.startsWith("http://") && !base.startsWith("https://")) {
            return ApiOutcome.Failure("URL server belum valid.")
        }

        val payload = JSONObject().apply {
            put("uid", uid)
            put("source", source)
            if (!targetLockerId.isNullOrBlank()) {
                put("targetLockerId", targetLockerId)
            }
            if (!itemNote.isNullOrBlank()) {
                put("itemNote", itemNote.trim())
            }
        }

        return requestJson(
            urlString = "$base/api/scan",
            method = "POST",
            bodyJson = payload.toString(),
            scannerKey = scannerKey?.trim()?.takeIf { it.isNotEmpty() }
        ).let { result ->
            when (result) {
                is ApiOutcome.Failure -> result
                is ApiOutcome.Success -> {
                    val stateObj = result.data.optJSONObject("state") ?: result.data
                    ApiOutcome.Success(parseSnapshot(stateObj))
                }
            }
        }
    }

    fun closeLockerDoor(
        serverUrl: String,
        lockerId: String
    ): ApiOutcome<ServerSnapshot> {
        val base = normalizeServerUrl(serverUrl)
        val payload = JSONObject().apply {
            put("action", "close")
            put("lockerId", lockerId)
        }
        return requestJson(
            urlString = "$base/api/lockers",
            method = "POST",
            bodyJson = payload.toString(),
            scannerKey = null
        ).let { result ->
            when (result) {
                is ApiOutcome.Failure -> result
                is ApiOutcome.Success -> ApiOutcome.Success(parseSnapshot(result.data))
            }
        }
    }

    private fun requestJson(
        urlString: String,
        method: String,
        bodyJson: String?,
        scannerKey: String?
    ): ApiOutcome<JSONObject> {
        var conn: HttpURLConnection? = null
        return try {
            val url = URL(urlString)
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = method
                connectTimeout = CONNECT_TIMEOUT_MS
                readTimeout = READ_TIMEOUT_MS
                setRequestProperty("Accept", "application/json")
                setRequestProperty("Cache-Control", "no-store")
                if (!scannerKey.isNullOrEmpty()) {
                    setRequestProperty("X-Scanner-Key", scannerKey)
                }
                if (bodyJson != null) {
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json; charset=utf-8")
                    OutputStreamWriter(outputStream, Charsets.UTF_8).use { writer ->
                        writer.write(bodyJson)
                        writer.flush()
                    }
                }
            }

            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val raw = if (stream != null) {
                BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { reader ->
                    reader.readText()
                }
            } else {
                ""
            }

            val json = if (raw.isNotBlank()) JSONObject(raw) else JSONObject()
            if (code !in 200..299) {
                val errMsg = json.optString("error").ifBlank { "HTTP Error $code" }
                ApiOutcome.Failure(errMsg, code)
            } else {
                ApiOutcome.Success(json)
            }
        } catch (e: Exception) {
            val msg = e.localizedMessage?.takeIf { it.isNotBlank() }
                ?: "Gagal menghubungi server loker."
            ApiOutcome.Failure(msg)
        } finally {
            conn?.disconnect()
        }
    }

    private fun parseSnapshot(obj: JSONObject): ServerSnapshot {
        val lockersJson = obj.optJSONArray("lockers") ?: JSONArray()
        val lockers = buildList {
            for (i in 0 until lockersJson.length()) {
                val item = lockersJson.optJSONObject(i) ?: continue
                val vaultObj = item.optJSONObject("vaultSummary")
                add(
                    LockerItem(
                        id = item.optString("id"),
                        number = item.optInt("number"),
                        size = item.optString("size", "M"),
                        status = item.optString("status", "AVAILABLE"),
                        doorOpen = item.optBoolean("doorOpen", false),
                        locked = item.optBoolean("locked", false),
                        isPersonalKeyLocker = item.optBoolean("isPersonalKeyLocker", false),
                        textsCount = vaultObj?.optInt("texts", 0) ?: 0,
                        filesCount = vaultObj?.optInt("files", 0) ?: 0,
                        boundLabel = item.optString("boundLabel").takeIf { it.isNotEmpty() && it != "null" },
                        assignedLabel = item.optString("assignedLabel").takeIf { it.isNotEmpty() && it != "null" },
                        lastEventText = item.optString("lastEventText").takeIf { it.isNotEmpty() && it != "null" }
                    )
                )
            }
        }

        val pendingObj = obj.optJSONObject("pendingCreateLocker")
        val pendingCreate = if (pendingObj != null) {
            PendingCreateInfo(
                requestId = pendingObj.optString("requestId"),
                lockerId = pendingObj.optString("lockerId"),
                size = pendingObj.optString("size", "M"),
                ownerName = pendingObj.optString("ownerName", "Pengguna"),
                cardLabel = pendingObj.optString("cardLabel"),
                requireCard = pendingObj.optBoolean("requireCard", true),
                capturedUid = pendingObj.optString("capturedUid").takeIf { it.isNotEmpty() && it != "null" }
            )
        } else {
            null
        }

        val scanObj = obj.optJSONObject("lastScanEvent")
        val lastScan = if (scanObj != null) {
            LastScanSummary(
                id = scanObj.optString("id"),
                timestamp = scanObj.optLong("timestamp", 0L),
                uid = scanObj.optString("uid"),
                source = scanObj.optString("source"),
                outcome = scanObj.optString("outcome"),
                lockerId = scanObj.optString("lockerId").takeIf { it.isNotEmpty() && it != "null" },
                cardLabel = scanObj.optString("cardLabel").takeIf { it.isNotEmpty() && it != "null" },
                message = scanObj.optString("message")
            )
        } else {
            null
        }

        return ServerSnapshot(
            mode = obj.optString("mode", "PUBLIC_DYNAMIC"),
            scanIntent = obj.optString("scanIntent", "ACCESS"),
            targetLockerId = obj.optString("targetLockerId").takeIf { it.isNotEmpty() && it != "null" },
            autoCloseSeconds = obj.optInt("autoCloseSeconds", 8),
            storageBackend = obj.optString("storageBackend").takeIf { it.isNotEmpty() && it != "null" },
            encryptionActive = obj.optBoolean("encryptionActive", false),
            setupWarning = obj.optString("setupWarning").takeIf { it.isNotEmpty() && it != "null" },
            pendingCreateLocker = pendingCreate,
            lockers = lockers,
            lastScanEvent = lastScan,
            updatedAt = obj.optLong("updatedAt", System.currentTimeMillis())
        )
    }
}
