# UAT INT Integrasi: API, webhook dan MCP

- Tugas: INT (peta kode: [peta-kode-dafrin.md#int](../peta-kode-dafrin.md#int-integrasi-api-webhook-dan-mcp-pengganti-whatsapp-dan-n8n-tinggi-adr-0034)) · backlog ERP-0301
- Keputusan: ADR-0034 (Q1–Q37); Dafrin 07/12 (dikerjakan sendiri, `WEBHOOK_SECRET_KEY`, Website Catalog dihapus di tugas ini, satu PR setelah UAT)
- Spec: DB-5-1..DB-5-3, BE-5-1..BE-5-4, BE-6-1, Side Nav (Integrasi), WA-4-1..WA-4-4, WA-5-2 (Website Listing)
- Penulis kode: Dafrin (dibantu AI) · Branch: `feat/erp-0301-integrations-api-webhook-mcp`
- Lingkungan UAT (disiapkan AI 07/12, terpisah dari dev harian supaya :5173/:3001 milik Dafrin tidak diganggu):
  - web-admin **http://localhost:5174** (vite, `VITE_API_URL=http://localhost:3011`)
  - backend **http://localhost:3011** dengan database `ims_erp_int_throwaway` (skema branch ini, sudah migrate + seed), Redis terpisah :16380, `WEBHOOK_SECRET_KEY` aktif, `WEBHOOK_ALLOW_PRIVATE_TARGETS=true` supaya penerima lokal bisa dipakai
  - penerima webhook uji **http://localhost:3902** (URL untuk webhook: `http://localhost:3902/hook`; halaman memuat ulang tiap 5 detik)
  - email ke Mailpit **http://localhost:8025**
  - database dev `ims_erp_main` **tidak** dipakai untuk UAT: isinya sudah memakai migrasi kerja gudang di stash (`erp0276`, `product_models`), jadi halaman produk branch ini tidak cocok di sana
- Akun (kata sandi `<slug>123456`): Pemilik `aqim_seed` / `aqim123456`, Keuangan `bella_seed` / `bella123456`, Penjualan `sales_seed` / `sales123456`
- Login di :5174 memakai cookie `localhost` yang sama dengan :5173; setelah UAT, login ulang di :5173 bila sesi dev hilang.
- Tanggal uji: …

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ⬜ |
| 2 | ⬜ |
| 3 | ⬜ |
| 4 | ⬜ |
| 5 | ⬜ |
| 6 | ⬜ |
| 7 | ⬜ |
| 8 | ⬜ |
| 9 | ⬜ |
| 10 | ⬜ |
| 11 | ⬜ |
| 12 | ⬜ |

**Hasil akhir:** belum diuji.

## Langkah

### 1. Menu Integrasi tanpa WhatsApp AI dan Website Catalog
**Akun:** Pemilik - `aqim_seed`
**Menu:** sidebar → Integrasi
**Harus terlihat:** isi menu berurutan API Docs, MCP, Webhooks, Kunci API; tidak ada WhatsApp AI dan Website Catalog; membuka `/integrations/whatsapp-ai`, `/integrations/website-catalog` atau `/subscription/api-keys` langsung memberi halaman tidak ditemukan.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 2. Website Listing di detail produk
**Akun:** Pemilik - `aqim_seed`
**Menu:** Inventaris → Produk → buka satu produk
**Isi dengan:** bagian "Website Listing": tampilkan di website, ubah judul/ringkasan → simpan
**Harus terlihat:** bagian Website Listing paling bawah; perubahan tersimpan dan tampil lagi setelah halaman dimuat ulang.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 3. Kirim dokumen tanpa asisten WhatsApp
**Akun:** Penjualan - `sales_seed`
**Menu:** Penjualan → Penawaran → buka SPH berstatus disetujui (atau terkirim)
**Harus terlihat:** kartu kirim dokumen tanpa aksi "kirim lewat asisten WhatsApp"; unduh PDF, salin tautan, dan tautan `wa.me` dari nomor pelanggan tetap ada.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 4. Buat kunci API pribadi
**Akun:** Keuangan - Bella (`bella_seed`)
**Menu:** Integrasi → Kunci API → "Buat kunci"
**Isi dengan:** nama "Laporan Bella"; konteks Integrasi; scope: biarkan izin baca yang tercentang; masa berlaku "Pada tanggal" bulan depan
**Harus terlihat:** daftar scope hanya berisi izin Bella; setelah simpan muncul dialog kunci `epk_…` dengan tombol salin dan peringatan hanya tampil sekali; setelah ditutup, tabel menampilkan baris Pribadi milik Bella tanpa kunci lengkap; Bella tidak melihat kunci orang lain.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 5. Kunci API dipakai dan dibatasi
**Akun:** kunci Bella dari langkah 4, lewat terminal (Git Bash). Ganti `epk_…` dengan kunci yang disalin:
```bash
K=epk_…
curl -s -o /dev/null -w "faktur %{http_code}\n" -H "Authorization: Bearer $K" http://localhost:3011/sales/invoices
curl -s -o /dev/null -w "buat faktur %{http_code}\n" -H "Authorization: Bearer $K" -H "Content-Type: application/json" -X POST http://localhost:3011/sales/invoices -d "{}"
curl -s -o /dev/null -w "users/me %{http_code}\n" -H "Authorization: Bearer $K" http://localhost:3011/users/me
curl -s -o /dev/null -w "kelola kunci %{http_code}\n" -H "Authorization: Bearer $K" http://localhost:3011/integrations/api-keys
```
**Isi dengan:** jalankan keempat baris di atas
**Harus terlihat:** `faktur 200`; `buat faktur 403` (di luar cakupan); `users/me 401` dan `kelola kunci 403` (hanya untuk login); kolom "Terakhir dipakai" di tabel terisi setelah halaman dimuat ulang.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 6. Pemilik melihat dan mencabut semua kunci
**Akun:** Pemilik - `aqim_seed`
**Menu:** Integrasi → Kunci API
**Isi dengan:** filter tipe Pribadi / Website / Lisensi; cabut kunci Bella
**Harus terlihat:** satu tabel tanpa tab berisi kunci pribadi, website dan lisensi; setelah dicabut, kunci Bella ditolak 401 di langkah 5.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 7. Daftarkan webhook dan kirim test
**Akun:** Pemilik - `aqim_seed`
**Menu:** Integrasi → Webhooks → kartu Webhooks → "Tambah webhook"
**Isi dengan:** nama "Uji"; URL `http://localhost:3902/hook`; topik Penawaran diajukan, Penawaran terkirim; aktif → simpan; salin secret; lalu menu baris → "Kirim uji"
**Harus terlihat:** secret `whsec_…` tampil sekali dan tidak muncul lagi di tabel; di http://localhost:3902 muncul event `webhook.test` dengan header `X-Webhook-Id`, `X-Webhook-Timestamp`, `X-Webhook-Signature`; di kartu Pengiriman baris "Event uji" berstatus Terkirim, respons 200. (Di lingkungan UAT target lokal sengaja diizinkan; penolakan `http://` dan alamat privat di server sungguhan dicek oleh test otomatis `webhook.service.test.ts`.)

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 8. Event SPH terkirim ke webhook dan kirim ulang
**Akun:** Penjualan - `sales_seed`, lalu Pemilik - `aqim_seed`
**Menu:** buat dan ajukan SPH; Integrasi → Webhooks → kartu Pengiriman
**Harus terlihat:** pengiriman `quotation.submitted` berstatus berhasil dengan kode respons; tautan agregat membuka SPH; "Kirim ulang" membuat percobaan baru; payload hanya tampil untuk Pemilik; tidak ada kata "n8n" di halaman.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 9. Sakelar email pelanggan
**Akun:** Pemilik - `aqim_seed`
**Menu:** Integrasi → Webhooks → kartu Email pelanggan
**Isi dengan:** matikan `invoice.issued`; terbitkan faktur; hidupkan lagi; terbitkan faktur lain
**Harus terlihat:** tiga sakelar (Penawaran terkirim, Faktur terbit, Pembayaran diterima), bawaan hidup, dengan petunjuk bahwa penerima webhook bisa mengirim pesan sendiri; di Mailpit (http://localhost:8025) email faktur pertama tidak ada, yang kedua ada (alamat pelanggan pada faktur harus terisi).

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 10. Notifikasi staf tanpa n8n
**Akun:** Penjualan - `sales_seed`, lalu Pemilik - `aqim_seed`
**Menu:** ajukan SPH; lonceng notifikasi Pemilik; Mailpit
**Harus terlihat:** Pemilik (pemegang `quotation:approve`) menerima notifikasi in-app "Penawaran … menunggu persetujuan" dan email yang sama di Mailpit; lead baru memberi notifikasi ke pemilik lead.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 11. API Docs hanya endpoint yang dibuka
**Akun:** Keuangan - Bella (`bella_seed`)
**Menu:** Integrasi → API Docs
**Harus terlihat:** endpoint dikelompokkan per modul (SPH, faktur, pelanggan, produk, event) dengan metode, path, izin, deskripsi, contoh; kartu Autentikasi (Bearer kunci pribadi, tautan ke Kunci API) dan kartu Webhooks (amplop payload, cek tanda tangan, dedupe `X-Webhook-Id`); tidak ada tautan ke `/docs`.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 12. Pengaturan dan pemakaian MCP
**Akun:** Pemilik - `aqim_seed`, lalu terminal sebagai klien MCP dengan kunci pribadi Pemilik (buat di Kunci API, cakupan baca SPH)
**Menu:** Integrasi → MCP
**Isi dengan:** biarkan server mati, jalankan baris 1; hidupkan server dan tool `listQuotations`; jalankan baris 1–3; matikan tool, jalankan baris 2 lagi
```bash
K=epk_…; H=(-H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" -H "mcp-protocol-version: 2025-06-18" -H "Authorization: Bearer $K")
curl -s "${H[@]}" -X POST http://localhost:3011/mcp -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"uji","version":"1"}}}'; echo
curl -s "${H[@]}" -X POST http://localhost:3011/mcp -d '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}'; echo
curl -s "${H[@]}" -X POST http://localhost:3011/mcp -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"listQuotations","arguments":{"limit":2}}}'; echo
```
**Harus terlihat:** server mati → `"The MCP server is switched off"` (503); halaman berisi URL server dengan tombol salin dan contoh konfigurasi klien; tabel tool (nama, modul, baca/tulis, izin, sakelar), tool tulis berlencana peringatan; setelah dinyalakan, `tools/list` hanya berisi `listQuotations` dan `tools/call` mengembalikan daftar SPH; setelah tool dimatikan, `tools/list` kosong.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

## Daftar perbaikan

| ID | Langkah | Temuan | Perbaikan | Status |
|---|---|---|---|---|
| INT-F1 | 12 | Tabel tool di /integrations/mcp: kolom Modul lebih besar dari kolom lain dan berisi tag Inggris mentah (Sales, Customer, Automation); izin kosong hanya "—"; 17 baris tanpa pencarian atau filter | Nama modul diterjemahkan (Penjualan, Pelanggan, Produk, Event bisnis) dengan ukuran teks sama; izin kosong ditulis "Semua staf (hasil mengikuti akses)"; kotak cari + filter Modul, Jenis (baca/tulis), Nyala/mati; jumlah tool menyala ditampilkan; empty state bila filter tidak cocok | ✅ diperbaiki 07/12, uji ulang langkah 12 |
| INT-F2 | 7, 8, 12 | Tabel di /integrations/mcp dan /integrations/webhooks menempel ke tepi kartu (tanpa padding), tidak seperti tabel di halaman lain; di Webhooks kolom Topik menimpa badge Aktif dan kedua tabel kelebaran sampai muncul scroll horizontal | Padding kartu standar seperti `DataTableCard`; topik webhook tampil sebagai dua badge + "+N lagi" (daftar lengkap di tooltip); Percobaan dan kode respons pindah ke bawah status; kolom Topik dan Webhook boleh turun baris | ✅ diperbaiki 07/12, uji ulang langkah 7, 8, 12 |
| INT-F4 | 1 | Permintaan Dafrin 07/12: side nav Human Resource masih 10 menu datar, belum dikelompokkan seperti spec Side Nav | Karyawan dan Tugas SDM tetap menu sendiri; grup `Jadwal & Kehadiran` (jadwal, kehadiran, kunjungan lokasi, cuti, lembur, laporan kerja) dan `Penggajian & Upah` (penggajian, upah freelance); grup yang memuat halaman aktif terbuka otomatis; izin dan URL tiap menu tidak berubah | ✅ diperbaiki 07/12, uji ulang langkah 1 (buka /hr/schedule: grup Jadwal & Kehadiran terbuka) |
| INT-F3 | 12 | Keputusan Dafrin 07/12: tabel tool MCP tidak perlu pencarian atau filter (bagian dari INT-F1 dibatalkan) | Kotak cari dan filter Modul/Jenis/Nyala-mati dihapus beserta teksnya; nama modul terjemahan, teks "Semua staf", jumlah tool menyala, dan padding tetap | ✅ diperbaiki 07/12, uji ulang langkah 12 |
