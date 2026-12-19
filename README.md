# Billow (MVP)

Web app (PWA) keuangan pribadi yang bisa di-install di HP. Bahasa: Indonesia, 한국어, English.

- 📷 **Scan struk/tagihan**: AI membaca rincian per barang, kategori, dan mata uang.
- ✉️ **Email otomatis**: Gmail dicek tiap 1 menit. Kalau ada transaksi, langsung dicatat, lalu HP **berbunyi** lewat notifikasi push.
- 💬 **SMS otomatis**: iPhone Shortcuts atau app forwarder Android, alurnya sama.
- ✍️ **Catat manual**: ketik "gaji part-time 800rb tgl 10" atau tempel email/SMS.
- 💰 **Arus kas**: uang masuk/keluar per bulan, grafik per kategori, deteksi transaksi dobel (struk + email).
- 🏷️ **Riwayat harga** per barang dan per toko.
- 💬 **Tanya dengan bahasa biasa** tentang uangmu.
- ⚙️ **Kategori dan mata uang custom**: KRW, IDR, USD, dan lainnya. Mata uang tidak dikonversi; tiap mata uang dihitung terpisah.

## Struktur

```
supabase/migrations/001_init.sql   tabel + RLS + view harga + realtime
supabase/migrations/002_usage_limits.sql   batas pemakaian per pengguna + global (wajib dijalankan)
supabase/functions/scan-receipt    foto → draf (user cek, lalu simpan)
supabase/functions/parse-text      catatan/email/SMS tempel → draf
supabase/functions/ingest          impor OTOMATIS email/SMS (pakai token) → simpan → push notif
supabase/functions/ask             tanya jawab (total dihitung di kode)
supabase/functions/_shared/        LLM (Gemini/Anthropic), parser teks, web push
web/                               React + Vite + TS PWA (src/sw.ts = service worker untuk push)
```

## Setup (±40 menit)

1. **Supabase project** (gratis): https://supabase.com
   - Authentication → Sign In / Providers → aktifkan **Anonymous sign-ins**.
   - SQL Editor → tempel `supabase/migrations/001_init.sql` → Run.
   - Lalu tempel `supabase/migrations/002_usage_limits.sql` → Run (rate limit AI). Opsional: `npx supabase secrets set GLOBAL_DAILY_LIMIT=500` (default 1000 panggilan AI/hari untuk semua pengguna; atur di bawah kuota Gemini).
2. **API key AI**: Gemini (https://aistudio.google.com, ada free tier) atau Anthropic.
3. **Kunci push notifikasi (VAPID)**:
   ```bash
   npx web-push generate-vapid-keys
   ```
4. **Deploy functions** (dari folder root project):
   ```bash
   npx supabase login
   npx supabase link --project-ref <REF>
   npx supabase secrets set GEMINI_API_KEY=xxx \
     VAPID_PUBLIC_KEY=xxx VAPID_PRIVATE_KEY=xxx VAPID_SUBJECT=mailto:emailkamu@contoh.com
   # pakai Claude: npx supabase secrets set LLM_PROVIDER=anthropic ANTHROPIC_API_KEY=xxx
   npx supabase functions deploy scan-receipt parse-text ask
   npx supabase functions deploy ingest --no-verify-jwt
   ```
   `ingest` sengaja tanpa login JWT karena dipanggil oleh Gmail atau Shortcuts. Pengamannya adalah token rahasia per pengguna.
5. **Web app**:
   ```bash
   cd web
   cp .env.example .env    # isi URL, publishable key, VAPID PUBLIC key
   npm install
   npm run dev -- --host
   ```
6. **Online (wajib untuk push di HP)**: deploy folder `web` ke Vercel, Netlify, atau Cloudflare Pages.
   - Build: `npm run build`
   - Output: `dist`
   - Isi 3 env `VITE_*`

   Push notifikasi hanya jalan lewat **HTTPS**.
7. **Di HP**:
   - Buka URL → **Add to Home Screen** → buka dari ikon.
   - Masuk ⚙️ Atur → **Aktifkan notifikasi** → **Tes notifikasi**.
   - iPhone butuh iOS 16.4+ dan app harus dibuka dari ikon Home Screen.

## Menyambungkan Gmail (impor otomatis)

Di app, buka ⚙️ **Atur → Impor otomatis**. Kodenya sudah berisi URL dan token-mu.

1. Buka script.google.com → New project → tempel kode → Save.
2. Pilih fungsi `setup` → Run → izinkan akses Gmail.
3. Selesai. Tiap 1 menit, email yang mengandung kata seperti 결제/승인/입금/출금/주문/receipt/invoice/payment/pembayaran/transfer dikirim ke app.
   - AI menentukan apakah email itu transaksi atau bukan.
   - Kalau transaksi, langsung disimpan dan HP berbunyi: "💸 Transaksi keluar ₩23.400 · Coupang".
   - Email yang sama tidak pernah tercatat dua kali.

Skrip berjalan di akun Google-mu sendiri. Isi email tidak disimpan, hanya data transaksinya. Nomor kartu dan nomor identitas disamarkan.

## SMS

- **iPhone (Shortcuts)**:
  - Automation → Message → "Message contains" 승인/출금/입금 → Run Immediately.
  - Aksi: **Get Contents of URL**, POST JSON `{"token": "...", "source": "sms", "text": <isi pesan>}` ke URL `.../functions/v1/ingest`.
- **Android**: app penerus SMS ke webhook, dengan JSON yang sama.

## Data eksperimen (before/after)

```sql
-- waktu scan struk (foto → simpan)
select created_at, store, total, currency,
       (validation->>'duration_ms')::int / 1000.0 as seconds,
       validation->'review_reasons' as warnings
from receipts order by created_at;

-- transaksi yang tercatat otomatis dari email/SMS (tanpa input manual)
select source, count(*), sum(amount), currency from transactions
where source in ('email','sms') group by source, currency;
```

## Penjelasan AI (untuk formulir — wajib sebutkan tool AI yang dipakai)

1. **Membaca gambar dan teks**: LLM vision (mis. Gemini 2.5 Flash / Claude) mengubah struk, email, dan SMS jadi data terstruktur.
2. **Pencocokan nama barang**: nama barang lama ikut dikirim ke model, jadi "서울우)흰우유" = "서울우유 흰우유 1L".
3. **Validasi oleh kode (bukan AI)**:
   - total harus ada di teks,
   - jumlah barang harus sama dengan total,
   - harga × jumlah harus cocok,
   - tanggal harus valid,
   - jumlah uang di email/SMS harus tertulis di teks aslinya.

   Kalau ada yang gagal, transaksi ditandai "⚠ Cek lagi".
4. **Deteksi duplikat**: jumlah, mata uang, dan arah sama dengan tanggal ±1 hari ditandai "Mungkin dobel".
5. **Tanya**: total dihitung oleh kode, AI hanya menjelaskannya.

## Batasan

- Data terikat ke browser/HP (login anonim). Kalau data browser dihapus, akun hilang. Untuk demo ini cukup.
- Mata uang tidak dikonversi otomatis.
- Gmail dicek tiap 1 menit (batas Apps Script), jadi notifikasi muncul 0–1 menit setelah email masuk.
- Email Naver belum didukung (bisa auto-forward ke Gmail).
