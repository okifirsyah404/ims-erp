# UAT PH-PINJAM Halaman Peminjaman Aset

- Tugas: PH-PINJAM (peta kode: [peta-kode-oki.md#ph-pinjam](../peta-kode-oki.md#ph-pinjam-halaman-peminjaman-aset-tinggi-od4-c13-od7-fu13)) · backlog ERP-0242
- Keputusan: OD4 (nama, bukan ID), C13 (serah setelah disetujui), OD7 (kondisi kembali, hilang menutup, konfirmasi), FU13 (Terlambat)
- Penulis kode: Dafrin (dibantu AI), mengerjakan tugas Oki · Branch: `feat/erp-0242-ph-pinjam`
- Lingkungan: lokal (backend :3001, web-admin :5173), database dev PostGIS (:15432)
- Tanggal uji: 2026-12-01 (Selasa)

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ✅ Valid (setelah perbaikan PH-PINJAM-F1) |
| 2 | ✅ Valid |
| 3 | ✅ Valid |

**Hasil akhir:** Valid semua; F1 ditutup di branch ini; F2–F5 (ditemukan saat menulis panduan NM-8c) ditutup di ERP-0250.

**Cek awal:** Gate 1/2: tanpa skema (kolom kondisi dan catatan pengembalian
sudah ada), tanpa rute baru. Nama diambil lewat kontrak yang sudah diekspor
(`user` summaries, `customer` getActiveCustomer, `warehouse` getNameMap).
Seeder tidak berubah: demo `PJM-SEED-001..003` (Diminta/Disetujui) dan unit
`AST-SEED-*` sudah cukup untuk alur ini.

Browser: Chromium otomatis (Playwright), UI `id`. Akun Bilal (`bilal_seed`,
peran gudang + penjualan) dan Aqim (`aqim_seed`, Pemilik).

## Langkah

### 1. Pengajuan Diajukan → tombol Pinjamkan tidak ada / ditolak sampai disetujui
**Akun:** Gudang - `bilal_seed`; Pemilik - `aqim_seed`
**Menu:** Aset & Peralatan → Peminjaman → BRW-202612-0001 (dibuat Bilal, 2 unit)
**Klik:** buka detail sebagai Bilal; coba `POST …/borrowing-requests/:id/issue`; Aqim menyetujui; Bilal klik Pinjamkan
**Harus terlihat:** sebelum disetujui tidak ada tombol Pinjamkan dan server menolak; sesudah disetujui tombol ada dan unit keluar. Pemilik boleh langsung meminjamkan pengajuan Diajukan.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Sebelum disetujui: 0 tombol Pinjamkan; API 409 "Pengajuan harus disetujui dulu sebelum unit diserahkan. Hanya Pemilik yang bisa menyerahkan tanpa persetujuan." | Sama | Teks bantuan di kartu persetujuan menjelaskan aturan ini |
| Uji pertama: jatuh tempo pengajuan sudah lewat → serah gagal 500 | Ditolak dengan pesan jelas | **PH-PINJAM-F1**, ditutup |
| Setelah F1: API 409 "Jatuh tempo sudah lewat. Perpanjang jatuh tempo dulu …"; Perpanjang → Pinjamkan berhasil | Sama | |
| Aqim (Pemilik) membuat BRW-202612-0003 dan menekan Pinjamkan saat masih Diajukan → Dipinjamkan | Sama | Persetujuan tersirat tercatat (K1) |

### 2. Kembalikan dengan kondisi Rusak + catatan → tampil di riwayat
**Akun:** Gudang - `bilal_seed`
**Menu:** detail BRW-202612-0001 → tabel Unit → Kembalikan (AST-SEED-004 · Crimping tool)
**Isi dengan:** Kondisi Rusak, Catatan "Lensa retak (UAT)"
**Klik:** Kembalikan
**Harus terlihat:** tombol simpan mati selama catatan kosong untuk kondisi Rusak; setelah disimpan, kondisi dan catatan tampil di riwayat; nama orang, unit, gudang, bukan ID.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Dialog "Kembalikan unit": Kondisi + bantuan, Catatan wajib; tombol mati tanpa catatan | Sama | |
| Detail: "Rusak", "Lensa retak (UAT)", "Bilal (uji)", "Aqim (uji)", "AST-SEED-004 · Crimping tool · SN-SEED-004", "Main warehouse"; tidak ada UUID di isi halaman | Sama | Status jadi Kembali sebagian |

### 3. Daftar menampilkan nama peminjam dan lencana Terlambat
**Akun:** Pemilik - `aqim_seed`
**Menu:** Aset & Peralatan → Peminjaman → tab Permintaan, lalu tab Sudah dikeluarkan
**Harus terlihat:** kolom Peminjam berisi nama; peminjaman yang lewat jatuh tempo berlencana Terlambat.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Permintaan: "Aqim (uji)", "Bilal (uji)", "Agus (uji)", "Fahri (uji)" | Sama | |
| Sudah dikeluarkan: BRW-202612-0004 "Dipinjamkan" + "Terlambat" (jatuh tempo 29/11/2026); BRW-202612-0002 "Kembali sebagian" tanpa lencana | Sama | Tanggal pinjam/jatuh tempo BRW-202612-0004 (dari pengajuan BRW-202612-0003) dimundurkan lewat SQL di DB dev agar lewat tempo |

**Tambahan (OD7, test unit):** semua unit hilang → peminjaman Ditutup; sebagian
kembali + sisanya hilang → Dikembalikan lalu bisa Ditutup; Tandai hilang
meminta konfirmasi.

## Daftar perbaikan
| ID | Langkah | Temuan | Sebab (file:baris) | Status | Ditutup (tanggal, commit) |
|---|---|---|---|---|---|
| PH-PINJAM-F1 | 1 | Serah pengajuan yang jatuh temponya sudah lewat gagal 500 (cek `borrowing_items_due_after_issue_check`); Perpanjang pengajuan tidak memindahkan jatuh tempo unitnya, jadi tetap gagal | `borrowing.service.ts:195` (belum ada cek), `borrowing-request.service.ts:479` (extend hanya header) | ✅ Ditutup | 2026-12-01, commit PR ini: 409 `assets.borrowingDuePassed`; extend pengajuan ikut memindahkan unit; test unit baru |
| PH-PINJAM-F2 | 1 | Di daftar peminjaman, **Pinjamkan** tampil di setiap baris "Diminta" untuk semua orang, padahal server menolak selain Pemilik (ditemukan 2026-12-02 saat menulis panduan NM-8c) | `components/assets/borrowing-list.tsx` (aksi `issue` hanya disembunyikan per status) | ✅ Ditutup | 2026-12-02, ERP-0250: aksi Pinjamkan di baris "Diminta" hanya untuk Pemilik; uji browser Bilal (gudang) melihat Setujui, Tolak, Batalkan; Aqim melihat Pinjamkan |
| PH-PINJAM-F3 | — | Formulir peminjaman baru meminta **Id pengguna** / **Id pelanggan** mentah (OD4) | `components/assets/borrowing-form.tsx` (isian teks) | ✅ Ditutup | 2026-12-02, ERP-0250: pemilih nama dari `GET /inventory/borrowing-requests/borrower-options` (`asset_borrowing:create`; karyawan aktif ber-akun lewat kontrak HR `activeWorkers`, pelanggan aktif lewat `activeCustomerOptions`) |
| PH-PINJAM-F4 | — | Jenis dokumen identitas tamu tampil sebagai kode (KTP, SIM, PASSPORT, OTHER) | `borrowing-form.tsx` (`type.toUpperCase()`) | ✅ Ditutup | 2026-12-02, ERP-0250: label `assets:guestIdType.*` (KTP, SIM, Paspor, Lainnya) |
| PH-PINJAM-F5 | 2 | Catatan perpanjangan di riwayat berbahasa Inggris ("New due date: …") | `borrowing-request.service.ts`, `borrowing.service.ts` (catatan berisi teks Inggris) | ✅ Ditutup | 2026-12-02, ERP-0250: catatan menyimpan tanggal saja; layar menampilkan "Jatuh tempo baru: …" (catatan lama ikut terbaca) |

## Catatan

- Remah roti (breadcrumb) detail menampilkan ID pengajuan dan "Borrowings"
  dalam bahasa Inggris: sudah ada sebelum tugas ini, di luar entri; dicatat
  untuk ditindaklanjuti.
- Data uji tertinggal di DB dev: BRW-202612-0001..0004 (catatan "UAT PH-PINJAM").
