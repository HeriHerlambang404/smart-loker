# SmartLocker NFC — Aplikasi Android Scanner Kartu RFID/NFC

Aplikasi Android native (**Kotlin + Jetpack Compose**) pendamping website SmartLocker untuk memindai kartu NFC/RFID **13.56 MHz** menggunakan **`NfcAdapter.enableReaderMode`** secara langsung tanpa dialihkan ke aplikasi pembayaran/bank (e-Money/Flazz/BRIZZI/e-KTP/NTAG/Mifare).

## Fitur Utama

- **Hardware NFC ReaderMode Anti-Redirect**: Membaca `tag.id` (UID) secara langsung saat aplikasi terbuka.
- **Sinkronisasi Otomatis dengan Website**:
  - Ketika user menekan **Buat Loker Baru** di website, Android otomatis menampilkan mode **Ikat Kartu Loker** dan mengirim UID hasil scan ke website (`/api/scan` -> dienkripsi AES-256-GCM -> disimpan ke Supabase).
  - Ketika website dalam mode **Daftarkan Kartu**, hasil scan langsung mengisi form pendaftaran kartu di website.
  - Pada mode normal, tap kartu langsung membuka/mengunci loker.
- **QR / Deep-Link Pairing**: Mendukung tautan `smartlocker://pair?server=https://...` serta pengaturan URL Vercel / IP LAN / USB ADB (`127.0.0.1:3000`).

## Build & Install ke HP Android

Pastikan Android SDK dan JDK 17 tersedia (`local.properties` -> `sdk.dir`), lalu jalankan:

```bash
gradle assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Jika menguji ke server lokal Next.js lewat kabel USB (`http://127.0.0.1:3000`):

```bash
adb reverse tcp:3000 tcp:3000
```
