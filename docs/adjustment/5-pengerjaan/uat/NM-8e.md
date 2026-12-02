# UAT NM-8e Buku panduan Penjualan & Admin kantor

- Tugas: NM-8e (peta kode: [peta-kode-dafrin.md#nm-8e](../peta-kode-dafrin.md#nm-8e-buku-panduan-penjualan--admin-kantor-langkah-12-nm-8)) · backlog ERP-0252
- Keputusan: NM-8 (panduan per peran); bentuk dari NM-8a
- Penulis: Dafrin (dibantu AI) · Branch: `feat/user-guide-penjualan`
- Lingkungan: lokal (situs panduan :4323, web-admin :5173, backend :3001), database dev PostGIS (:15432)
- Tanggal uji: 2026-12-02 (Rabu)

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ✅ Valid |
| 2 | ✅ Valid |
| 3 | ✅ Valid |
| 4 | ✅ Valid |

**Hasil akhir:** Valid semua, tanpa temuan pada panduan. Temuan kecil di layar dicatat di bagian Catatan.

**Cek awal:** hanya konten `apps/user-guide`; tanpa kode aplikasi, skema,
locale, atau seeder. Label diambil dari `packages/locales/src/id/crm.ts`,
`sales.ts`, `finance.ts`, `projects.ts`, `api.ts`, `nav.ts`; hak per peran
dari `erp-permissions.ts` dan `nav-config.ts`; aturan dari service `sale`,
`customer`, `project` (prospek), dan `ticket`. Tangkapan layar sebagai
`aqim_seed`. Dialog **Catat pembayaran** hanya dibuka lalu ditutup (tidak ada
data yang disimpan).

Koreksi atas rencana awal (dicek di kode): tidak ada alur persetujuan diskon
(izin `sales_discount` belum dipakai); sales order tidak perlu persetujuan
(langsung Aktif); proyek dibuat dari modul Proyek, bukan dari halaman SO;
faktur, uang muka, dan kuitansi hanya untuk Keuangan dan Pemilik.

## Langkah

### 1. Buku lengkap di menu samping
**Harus terlihat:** Gambaran umum (alur, siapa melihat apa, aturan persetujuan) dan 8 bab: Prospek, Pelanggan, Penawaran (SPH), Sales order, Surat jalan, Faktur dan pembayaran, Retur penjualan, Tiket servis.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| 9 halaman sesuai `sidebar.order` | Sama | |

### 2. Isi cocok dengan layar dan aturan
**Harus terlihat:** label, tombol, status, dan pesan persis locale `id`; SPH disetujui rekan atau Pemilik (bukan pembuat), Tandai terkirim menyiapkan PDF dan tautan, pengingat tindak lanjut, revisi `-R1`; SO langsung Aktif, pembatalan ditolak bila sudah ada faktur/surat jalan/proyek; surat jalan Disiapkan → Dikirim (stok keluar) → Diterima; faktur Draf → Terbit, pembayaran dengan potongan PPh 23 tidak melebihi sisa, kuitansi dibatalkan bukan dihapus; retur untuk penggantian; tiket dengan cek garansi dan penagihan servis berbayar.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Sesuai laporan label dan aturan dari kode | Sama | |

### 3. Gambar dan tautan
**Harus terlihat:** 19 gambar tampil; semua tautan antarhalaman terbuka.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| 19 gambar dipakai = 19 berkas; pemeriksaan tautan di `dist/` bersih | Sama | Detail pelanggan difoto ulang dengan Id pelanggan (Id perusahaan memberi "Pelanggan tidak ditemukan") |

### 4. Pencarian
**Menu:** Pencarian → "PPh 23"
**Harus terlihat:** hasil dari bab Faktur dan pembayaran.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| "3 hasil untuk PPh 23 · Faktur dan pembayaran · Mencatat pembayaran …" | Sama | |

**Cek otomatis:** `bun run build` (51 halaman, indeks Pagefind) dan
`bun run check` (0 errors, 0 warnings) di `apps/user-guide`.

## Daftar perbaikan
| ID | Langkah | Temuan | Sebab (file:baris) | Status | Ditutup (tanggal, commit) |
|---|---|---|---|---|---|
| - | - | Tidak ada pada panduan | - | - | - |

## Catatan

Temuan kecil di layar, tidak diubah di PR panduan ini:

- Riwayat status sales order menampilkan catatan berbahasa Inggris
  ("delivery note … shipped").
- Penamaan: menu "Faktur" membuka halaman "Invoice"; menu "Kuitansi" membuka
  "Kwitansi".
- Remah roti detail SO menampilkan ID mentah.
- Izin `sales_discount` (request/approve) ada di daftar hak tetapi belum
  dipakai layar mana pun.
