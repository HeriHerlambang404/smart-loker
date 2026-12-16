# SmartLocker Mahasiswa — Aplikasi Web (Next.js + Vercel + Supabase)

Website utama berbasis **Next.js 16 (App Router)** dengan desain **Black & White monokrom** untuk membuat loker, memverifikasi kunci kartu NFC lewat aplikasi Android, menyimpan teks & file terenkripsi, dan menyinkronkan status loker lintas perangkat secara real-time dengan **isolasi sesi per browser**.

## Arsitektur Keamanan & Enkripsi

Seluruh **UID kartu fisik dan isi brankas tidak pernah disimpan dalam bentuk plaintext** di database Supabase maupun fallback lokal `.data/locker-state.json`:
- **`HKDF-SHA256`:** Menurunkan kunci 32-byte terpisah per domain (`aes-256-gcm-enc`, `hmac-sha256-blind-index`, `aes-256-gcm-vault-v1`, `browser-session-cookie-v1`, `browser-session-hash-v1`) dari `UID_ENCRYPTION_SECRET`.
- **`uid_encrypted` & `content_encrypted`** (`AES-256-GCM`, IV acak 12-byte + GCM Auth Tag, format `v1:<iv>:<tag>:<ciphertext>`).
- **`uid_hash`** (`HMAC-SHA256` 64-hex) sebagai blind index pencocokan kartu.
- **`uid_masked`** (contoh `04:AA:**:01`) untuk penyaringan respons API via `sanitizeStateForClient`.
- **Row-Level Security (RLS)** aktif pada semua tabel sensitif; hanya `locker_sync_pulse` (berisi integer versi) yang dapat di-subscribe oleh **Supabase Realtime**.
- **Isolasi Sesi Browser (`smartlocker_session`)**: Cookie `HttpOnly` bertanda tangan HMAC-SHA256 memastikan loker yang sedang dibuka di satu perangkat tidak dapat dibuka isinya atau ditutup paksa oleh perangkat lain (`HTTP 403`).

## Setup Supabase

1. Jalankan skema SQL di **Supabase SQL Editor** secara berurutan:
   - [`supabase/migrations/0001_smartlocker_schema.sql`](supabase/migrations/0001_smartlocker_schema.sql)
   - [`supabase/migrations/0002_locker_vault_items.sql`](supabase/migrations/0002_locker_vault_items.sql)
   - [`supabase/migrations/0003_locker_session_lock.sql`](supabase/migrations/0003_locker_session_lock.sql)
2. Salin **Secret Key** dari *Supabase Dashboard -> Project Settings -> API Keys*.
3. Lengkapi `.env.local` (untuk lokal) dan **Environment Variables di Vercel**:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY`
   - `UID_ENCRYPTION_SECRET` (minimal 32 karakter acak)
   - `SCANNER_API_KEY` (opsional)

## Menjalankan & Menguji Secara Lokal

```bash
npm install
npm test
npm run dev
```

Buka `http://localhost:3000`. Jika `SUPABASE_SECRET_KEY` belum diisi di mode dev lokal, sistem otomatis berjalan pada fallback lokal terenkripsi (`.data/locker-state.json`).

## Deploy ke Vercel

1. Pastikan folder `simulasi-loker-rfid` diset sebagai **Root Directory** pada project Vercel (`vercel.json` sudah tersedia).
2. Tambahkan Environment Variables di Vercel sesuai `.env.example`.
3. Deploy via Vercel CLI (`npx vercel deploy --prod --yes`) atau hubungkan ke repository GitHub.
