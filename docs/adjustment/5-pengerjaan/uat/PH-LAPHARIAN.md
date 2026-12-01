# UAT PH-LAPHARIAN Portal: laporan harian

- Tugas: PH-LAPHARIAN (peta kode: [peta-kode-oki.md#ph-lapharian](../peta-kode-oki.md#ph-lapharian-portal-laporan-harian-tinggi-b-44-dafrin--oki)) · backlog ERP-0238 · bagian Dafrin: B-44 (ERP-0201, #199)
- Keputusan: B-44 (LK-1 s.d. LK-7), KL 6.1
- Penulis kode: Dafrin (dibantu AI), mengerjakan tugas Oki · Branch: `feat/erp-0238-ph-lapharian`
- Lingkungan: lokal (backend :3001, web-employee :5174), database dev PostGIS (:15432)
- Tanggal uji: 2026-12-01 (Selasa)

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ✅ Valid |
| 2 | ✅ Valid |
| 3 | ✅ Valid (tambahan: hari susulan bertanda kuning) |

**Hasil akhir:** Valid semua, tanpa temuan perbaikan.

**Cek awal:** layar laporan harian portal (`/reports`: isi, tanda belum
diisi, susulan maks. 2 hari, ringkasan mingguan/bulanan) sudah dibangun di
B-44 (#199). Yang tersisa dari entri ini: kartu di Beranda (KL 6.1). Gate
1/2: tanpa skema, tanpa rute baru. Seeder tidak berubah (demo laporan kerja
B-44 dan karyawan PK-10).

Browser: Chromium otomatis (Playwright), UI `id`. Akun Bilal (`bilal_seed`,
karyawan kantor dari seeder PK-10).

## Langkah

### 1. Isi laporan hari ini → kartu Beranda "Sudah diisi pukul …"
**Akun:** Karyawan - `bilal_seed`
**Menu:** Beranda → kartu Laporan harian → Isi laporan
**Isi dengan:** Jam kerja 7, "UAT PH-LAPHARIAN: serah terima dokumen ke pelanggan PRJ-DEMO-001"
**Klik:** Kirim laporan, lalu kembali ke Beranda
**Harus terlihat:** sebelum: "Laporan hari ini belum diisi." + tombol Isi laporan; sesudah: "Laporan hari ini sudah diisi pukul …".

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Sebelum: "Laporan hari ini belum diisi. · Isi laporan"; sesudah: "Laporan hari ini sudah diisi pukul 19:34." | Sama | Tombol Isi laporan membuka `/reports` |

### 2. Laporan 3 hari lalu tidak bisa disusul
**Akun:** Karyawan - `bilal_seed`
**Menu:** Laporan kerja → isian Tanggal; lalu `PUT /human-resources/me/work-reports` tanggal 2026-11-28
**Harus terlihat:** isian tanggal paling awal 2 hari lalu; server menolak 3 hari lalu.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Isian tanggal `min=2026-11-29`, `max=2026-12-01`; PUT 2026-11-28 → 422 "Laporan harian hanya bisa disusul paling lambat 2 hari" | Sama | Aturan dari backend B-44 |

### 3. Hari yang masih bisa disusul bertanda kuning (tambahan, KL 6.1)
**Akun:** Karyawan - `bilal_seed`
**Menu:** Beranda
**Harus terlihat:** hari kerja terlewat dalam 2 hari terakhir tampil di kartu dengan tanda kuning.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| "Masih bisa disusul: 30 November 2026" (lencana kuning, menautkan ke Laporan kerja; tooltip menjelaskan batas 2 hari) | Sama | 29 November hari Minggu, bukan hari kerja |

## Daftar perbaikan
| ID | Langkah | Temuan | Sebab (file:baris) | Status | Ditutup (tanggal, commit) |
|---|---|---|---|---|---|
| - | - | Tidak ada | - | - | - |

## Catatan

- Data uji tertinggal: laporan harian Bilal 2026-12-01.
