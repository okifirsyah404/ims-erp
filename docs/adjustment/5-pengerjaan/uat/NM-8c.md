# UAT NM-8c Buku panduan Pengadaan & Gudang

- Tugas: NM-8c (peta kode: [peta-kode-dafrin.md#nm-8c](../peta-kode-dafrin.md#nm-8c-buku-panduan-pengadaan--gudang-langkah-12-nm-8)) · backlog ERP-0249
- Keputusan: NM-8 (panduan per peran); bentuk dari NM-8a
- Penulis: Dafrin (dibantu AI) · Branch: `feat/user-guide-pengadaan-gudang`
- Lingkungan: lokal (situs panduan :4323, web-admin :5173, backend :3001), database dev PostGIS (:15432)
- Tanggal uji: 2026-12-02 (Rabu)

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ✅ Valid |
| 2 | ✅ Valid |
| 3 | ✅ Valid |
| 4 | ✅ Valid |

**Hasil akhir:** Valid semua, tanpa temuan pada panduan. Temuan pada layar aplikasi dicatat di bagian Catatan.

**Cek awal:** hanya konten `apps/user-guide`; tanpa kode aplikasi, skema,
locale, atau seeder. Label diambil dari `packages/locales/src/id/procurement.ts`,
`inventory.ts`, `warehouse.ts`, `assets.ts`, `api.ts`, `nav.ts`; hak per peran
dari `packages/common/src/authorization/erp-permissions.ts`; aturan
persetujuan dari service backend (maker-checker, pengecualian Pemilik).
Tangkapan layar diambil dengan Playwright sebagai `aqim_seed` (Pemilik).
Data demo: PR dan retur pembelian belum ada di DB dev, jadi keduanya memakai
tangkapan formulir baru; halaman Gudang hanya untuk administrator aplikasi
atau PIC, jadi tanpa gambar.

## Langkah

### 1. Buku lengkap di menu samping
**Menu:** Pengadaan & Gudang
**Harus terlihat:** Gambaran umum (alur pembelian, siapa mengerjakan apa, aturan persetujuan) dan 9 bab: Pemasok, PR, PO, BPB, Retur pembelian, Stok, Penyesuaian stok, Gudang, Peminjaman aset.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| 10 halaman sesuai `sidebar.order` | Sama | Alur ditulis sebagai daftar bernomor (blok kode terpotong ke samping) |

### 2. Isi cocok dengan layar dan aturan
**Harus terlihat:** nama menu, isian, tombol, status, dan pesan persis seperti locale `id`; persetujuan oleh orang lain (Pemilik boleh dokumen sendiri dengan konfirmasi); hanya Pemilik membatalkan/menutup PO; BPB langsung diposting tanpa persetujuan; retur untuk penggantian, stok keluar saat dikirim; stok tidak bisa minus; penyesuaian diisi jumlah hasil hitung; peminjaman diserahkan setelah disetujui, kondisi kembali dan hilang.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Sesuai laporan label dan aturan dari kode; tabel peran dicek ke `erp-permissions.ts` | Sama | |

### 3. Gambar, tautan, dan placeholder
**Harus terlihat:** 20 gambar tampil; semua tautan antarhalaman terbuka; contoh placeholder template syarat (`{{grand_total_pct:50}}`) tampil sebagai teks.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| 20 gambar dipakai = 20 berkas; pemeriksaan tautan di `dist/` bersih; placeholder ada di HTML | Sama | |

### 4. Pencarian
**Menu:** Pencarian → "retur"
**Harus terlihat:** hasil dari buku ini.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| "6 hasil untuk retur · Retur pembelian · Membuat retur …" | Sama | |

**Cek otomatis:** `bun run build` (36 halaman, indeks Pagefind) dan
`bun run check` (0 errors, 0 warnings) di `apps/user-guide`.

## Daftar perbaikan
| ID | Langkah | Temuan | Sebab (file:baris) | Status | Ditutup (tanggal, commit) |
|---|---|---|---|---|---|
| - | - | Tidak ada pada panduan | - | - | - |

## Catatan

Temuan pada layar aplikasi, ditemukan saat menulis; tidak diubah di PR
panduan ini:

- **Peminjaman (PH-PINJAM, Dafrin) — ditutup di ERP-0250 (PH-PINJAM-F2–F5):** di daftar peminjaman, tombol
  **Pinjamkan** tampil di setiap baris "Diminta", padahal server menolaknya
  untuk selain Pemilik (halaman detail sudah benar). Formulir peminjaman
  baru masih meminta **Id pengguna** / **Id pelanggan** mentah, dan pilihan
  dokumen identitas tamu tampil sebagai kode (KTP, SIM, PASSPORT, OTHER).
  Catatan riwayat perpanjangan tertulis dalam bahasa Inggris ("New due date: …").
- **Retur pembelian:** pesan berhasil ajukan/setujui/tolak memakai teks PO
  ("Purchase order diajukan" dan seterusnya).
- **Penamaan:** menu "Pesanan Pembelian" membuka halaman "Purchase order";
  "Mutasi Barang" membuka "Pergerakan stok"; "Material" membuka "Bahan".
- Remah roti detail PO dan peminjaman menampilkan ID mentah; detail
  peminjaman juga "Assets / Borrowings" dalam bahasa Inggris.
