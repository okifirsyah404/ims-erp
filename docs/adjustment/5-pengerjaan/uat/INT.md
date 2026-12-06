# UAT INT Integrasi: API, webhook dan MCP

- Tugas: INT (peta kode: [peta-kode-dafrin.md#int](../peta-kode-dafrin.md#int-integrasi-api-webhook-dan-mcp-pengganti-whatsapp-dan-n8n-tinggi-adr-0034)) · backlog ERP-0301
- Keputusan: ADR-0034 (Q1–Q37); Dafrin 07/12 (dikerjakan sendiri, `WEBHOOK_SECRET_KEY`, Website Catalog dihapus di tugas ini, satu PR setelah UAT)
- Spec: DB-5-1..DB-5-3, BE-5-1..BE-5-4, BE-6-1, Side Nav (Integrasi), WA-4-1..WA-4-4, WA-5-2 (Website Listing)
- Penulis kode: Dafrin (dibantu AI) · Branch: `feat/erp-0301-integrations-api-webhook-mcp`
- Lingkungan: lokal (web-admin :5173, backend :3001), database dev PostGIS (:15432)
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
**Akun:** Penjualan
**Menu:** Penjualan → Penawaran → buka SPH berstatus disetujui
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
**Akun:** kunci Bella dari langkah 4 (lewat `curl` atau klien HTTP)
**Isi dengan:** `GET /sales/invoices` dengan `Authorization: Bearer epk_…`; lalu rute yang butuh izin tulis; lalu `GET /users/me`
**Harus terlihat:** baca berhasil; tulis ditolak 403 (di luar scope); `/users/me` ditolak (hanya sesi); kolom "Terakhir dipakai" di tabel terisi.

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
**Isi dengan:** nama "Uji"; URL https penerima uji; topik `quotation.sent`, `quotation.submitted`; aktif → simpan; lalu "Kirim test"
**Harus terlihat:** secret tampil sekali; URL `http://` atau `localhost` ditolak; penerima uji menerima `webhook.test` dengan header `X-Webhook-Id`, `X-Webhook-Timestamp`, `X-Webhook-Signature` yang cocok dengan secret.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 8. Event SPH terkirim ke webhook dan kirim ulang
**Akun:** Penjualan, lalu Pemilik - `aqim_seed`
**Menu:** ajukan SPH; Integrasi → Webhooks → kartu Pengiriman
**Harus terlihat:** pengiriman `quotation.submitted` berstatus berhasil dengan kode respons; tautan agregat membuka SPH; "Kirim ulang" membuat percobaan baru; payload hanya tampil untuk Pemilik; tidak ada kata "n8n" di halaman.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 9. Sakelar email pelanggan
**Akun:** Pemilik - `aqim_seed`
**Menu:** Integrasi → Webhooks → kartu Email pelanggan
**Isi dengan:** matikan `invoice.issued`; terbitkan faktur; hidupkan lagi; terbitkan faktur lain
**Harus terlihat:** tiga sakelar (`quotation.sent`, `invoice.issued`, `receipt.recorded`), bawaan hidup, dengan petunjuk bahwa penerima webhook bisa mengirim pesan sendiri; email faktur pertama tidak dikirim, yang kedua dikirim (log mail queue).

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 10. Notifikasi staf tanpa n8n
**Akun:** Penjualan, lalu Pemilik - `aqim_seed`
**Menu:** ajukan SPH; lonceng notifikasi Pemilik
**Harus terlihat:** Pemilik (pemegang `quotation:approve`) menerima notifikasi in-app "SPH menunggu persetujuan"; lead baru memberi notifikasi ke pemilik lead.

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
**Akun:** Pemilik - `aqim_seed`, lalu klien MCP dengan kunci pribadi
**Menu:** Integrasi → MCP
**Isi dengan:** server mati → panggil `/mcp`; hidupkan server dan tool `quotation list`; klien MCP memanggil tool itu; matikan tool
**Harus terlihat:** server mati → 503; URL server dengan tombol salin dan contoh konfigurasi klien; tabel tool (nama, modul, baca/tulis, sakelar), tool tulis berlencana peringatan; klien hanya melihat tool yang hidup dan hasilnya mengikuti izin kunci.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

## Daftar perbaikan

| ID | Langkah | Temuan | Perbaikan | Status |
|---|---|---|---|---|
