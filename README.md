# SmartLocker Mahasiswa (`smart-loker`)

Sistem simulasi **loker penyimpanan mahasiswa berbasis RFID/NFC** yang menggabungkan **dashboard web Next.js (Vercel + Supabase)** dengan **aplikasi Android NFC scanner (Kotlin + Jetpack Compose)**, dilengkapi **enkripsi AES-256-GCM**, **blind index HMAC-SHA256**, dan **isolasi sesi multi-pengguna**.

> Live Demo Web: **https://simulasi-loker-rfid.vercel.app**

---

## Arsitektur Sistem

```text
+-------------------------------+        HTTPS (/api/scan)        +----------------------------------+
|     SmartLocker NFC App       | ------------------------------> |   SmartLocker Mahasiswa Web App    |
|  Android Kotlin / Compose     |   UID 13.56 MHz via ReaderMode  |   Next.js 16 (App Router)        |
|  (smartlocker-nfc-android)    | <------------------------------ |   Hosted on Vercel (sin1)        |
+-------------------------------+        GET /api/state           +----------------------------------+
                                                                                  |
                                                           SUPABASE_SECRET_KEY    |  Realtime Pulse
                                                           (Server-only + RLS)    v
                                                                  +----------------------------------+
                                                                  |      Supabase PostgreSQL         |
                                                                  |  UID & Vault Terenkripsi (v1:)   |
                                                                  +----------------------------------+
```

### Struktur Repository
- [`simulasi-loker-rfid/`](simulasi-loker-rfid) — Website manajemen & brankas loker berbasis **Next.js 16, React 19, TypeScript, Tailwind CSS**, terhubung ke **Supabase PostgreSQL** & **Vercel**.
- [`smartlocker-nfc-android/`](smartlocker-nfc-android) — Aplikasi Android native (**Kotlin + Jetpack Compose**) berbasis **`NfcAdapter.enableReaderMode`** untuk memindai kartu NFC/RFID **13.56 MHz** tanpa dialihkan ke aplikasi pembayaran/bank.

---

## Fitur Utama

1. **Pendaftaran Loker & Pengikatan Kartu NFC:**
   - Buat unit loker baru di website (`+ Buat Loker Baru`), lalu tempelkan kartu NFC fisik di aplikasi **SmartLocker NFC** Android untuk mengikat kunci loker.
2. **Buka Loker & Brankas Terenkripsi (File & Teks):**
   - Tekan **Buka Loker** di website lalu tap kartu NFC di Android.
   - Setelah kunci cocok, pengguna dapat menyimpan catatan teks maupun upload file (maks. 2 MB per file) yang dienkripsi di server sebelum disimpan ke database.
3. **Privasi UID & Penolakan Kartu:**
   - Kartu yang salah ditolak dengan pesan aman **`Akses kartu ditolak! Kartu tidak cocok.`** tanpa mengekspos UID ke layar.
   - Kartu loker hanya menampilkan label **`Kunci Terenkripsi`**.
4. **Sinkronisasi Real-Time & Isolasi Sesi Multi-Laptop:**
   - Status seluruh unit loker tersinkron otomatis ke semua laptop via **Supabase Realtime (`locker_sync_pulse`)** (atau SSE `/api/events` saat berjalan lokal).
   - Ketika **Perangkat A** membuka sebuah loker, isi brankas dan tombol kontrol hanya aktif di **Perangkat A**; **Perangkat B** melihat status **`TERBUKA` / `Dibuka Perangkat Lain`**, `vaultItems` dikosongkan dari payload `/api/state`, dan permintaan mutasi dari browser lain ditolak server (`HTTP 403`) hingga loker dikunci kembali.

---

## Arsitektur Kriptografi & Keamanan

Implementasi kriptografi berada di [`simulasi-loker-rfid/src/lib/uid-crypto.ts`](simulasi-loker-rfid/src/lib/uid-crypto.ts), [`simulasi-loker-rfid/src/lib/uid.ts`](simulasi-loker-rfid/src/lib/uid.ts), dan [`simulasi-loker-rfid/src/lib/browser-session.ts`](simulasi-loker-rfid/src/lib/browser-session.ts):

- **Key Derivation (`HKDF-SHA256`):**
  Menurunkan kunci 32-byte (256-bit) terpisah dari satu master secret server (`UID_ENCRYPTION_SECRET`) dengan salt `"smartlocker-uid-salt-v1"` per fungsi (*domain separation*):
  - `"aes-256-gcm-enc"` — enkripsi UID kartu
  - `"hmac-sha256-blind-index"` — blind index UID
  - `"aes-256-gcm-vault-v1"` — enkripsi isi teks & file brankas
  - `"browser-session-cookie-v1"` & `"browser-session-hash-v1"` — tanda tangan cookie & hash kepemilikan sesi
- **Authenticated Encryption (`AES-256-GCM`):**
  Mengenkripsi UID kartu (`uid_encrypted`, `bound_uid_encrypted`, `assigned_uid_encrypted`) serta konten brankas (`content_encrypted`) memakai **IV acak 12 byte (96-bit)** dan **Auth Tag** dalam format `v1:<iv_b64>:<auth_tag_b64>:<ciphertext_b64>`.
- **Keyed Blind Index (`HMAC-SHA256`) & Masking:**
  `uid_hash` (64 karakter hex) mencegah brute-force / rainbow table pada UID pendek, sementara `uid_masked` (contoh `04:AA:**:01`) memastikan UID asli tidak pernah dikirim ke browser.
- **Row-Level Security (RLS) & Cookie Sesi `HttpOnly`:**
  Seluruh tabel sensitif memblokir akses langsung dari browser (`anon`/`authenticated` `using (false)`), dan cookie `smartlocker_session` (`HttpOnly`, `SameSite=Lax`, `Secure` di production) diverifikasi menggunakan `crypto.timingSafeEqual`.

---

## Menjalankan Website Secara Lokal (`simulasi-loker-rfid`)

### 1. Setup Supabase
1. Buat project Supabase lalu jalankan migrasi SQL secara berurutan di **SQL Editor**:
   - [`simulasi-loker-rfid/supabase/migrations/0001_smartlocker_schema.sql`](simulasi-loker-rfid/supabase/migrations/0001_smartlocker_schema.sql)
   - [`simulasi-loker-rfid/supabase/migrations/0002_locker_vault_items.sql`](simulasi-loker-rfid/supabase/migrations/0002_locker_vault_items.sql)
   - [`simulasi-loker-rfid/supabase/migrations/0003_locker_session_lock.sql`](simulasi-loker-rfid/supabase/migrations/0003_locker_session_lock.sql)
2. Salin `.env.example` menjadi `.env.local` lalu isi environment variables:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY` *(dari Supabase Dashboard -> Settings -> API Keys)*
   - `UID_ENCRYPTION_SECRET` *(minimal 32 karakter acak; generate: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)`
   - `SCANNER_API_KEY` *(opsional)*

### 2. Install, Test & Jalankan
```bash
cd simulasi-loker-rfid
npm install
npm test
npm run dev
```

Buka `http://localhost:3000`. Jika `SUPABASE_SECRET_KEY` kosong di mode dev lokal, backend otomatis memakai fallback penyimpanan lokal terenkripsi (`.data/locker-state.json`).

---

## Build & Setup Aplikasi Android (`smartlocker-nfc-android`)

Pastikan **JDK 17** dan **Android SDK** sudah terpasang (`smartlocker-nfc-android/local.properties` -> `sdk.dir=...`).

```bash
cd smartlocker-nfc-android
gradle assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

### Koneksi ke Server Website
- **Mode Online (Vercel):** Di aplikasi **SmartLocker NFC**, ketuk kartu **`WEBSITE LOKER`** di bagian atas layar scanner lalu masukkan URL Vercel (misal `https://simulasi-loker-rfid.vercel.app`) -> tekan **Sync**.
- **Mode Lokal via USB Debugging:** Jalankan port forwarding sebelum scan ke `http://127.0.0.1:3000`:
  ```bash
  adb reverse tcp:3000 tcp:3000
  ```

---

## Lisensi & Catatan Keamanan

- Jangan pernah menyimpan atau meng-commit `.env.local`, `.vercel/`, `.data/`, `local.properties`, atau file keystore Android ke repository.
- Selalu gunakan `UID_ENCRYPTION_SECRET` yang kuat dan konsisten di environment server agar ciphertext di Supabase tetap dapat didekripsi.
