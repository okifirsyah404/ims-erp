# UAT NM-8d Buku panduan SDM

- Tugas: NM-8d (peta kode: [peta-kode-dafrin.md#nm-8d](../peta-kode-dafrin.md#nm-8d-buku-panduan-sdm-langkah-12-nm-8)) · backlog ERP-0251
- Keputusan: NM-8 (panduan per peran); bentuk dari NM-8a
- Penulis: Dafrin (dibantu AI) · Branch: `feat/user-guide-sdm`
- Lingkungan: lokal (situs panduan :4323, web-admin :5173, backend :3001), database dev PostGIS (:15432)
- Tanggal uji: 2026-12-02 (Rabu)

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ✅ Valid |
| 2 | ✅ Valid |
| 3 | ✅ Valid |
| 4 | ✅ Valid |

**Hasil akhir:** Valid semua, tanpa temuan pada panduan maupun layar.

**Cek awal:** hanya konten `apps/user-guide`; tanpa kode aplikasi, skema,
locale, atau seeder. Label diambil dari `packages/locales/src/id/hr.ts`,
`settings.ts`, `api.ts`, `nav.ts`; hak per peran dari
`packages/common/src/authorization/erp-permissions.ts`; aturan dari service
`human-resource` (cuti/lembur diputuskan orang lain, gaji disetujui Pemilik,
draf gaji otomatis, slip gaji PDF, hari sah freelance, nilai laporan oleh
Pemilik). Tangkapan layar sebagai `aqim_seed`. Halaman Penggajian difoto
dengan jam browser 28/11/2026 supaya bulan November (30 baris disetujui)
tampil; data tidak diubah.

## Langkah

### 1. Buku lengkap di menu samping
**Harus terlihat:** Gambaran umum (siapa melihat apa, aturan persetujuan, alur bulanan) dan 7 bab: Karyawan dan undangan, Jadwal dan absensi, Cuti dan lembur, Tugas dan laporan kerja, Kunjungan lokasi, Penggajian dan slip gaji, Rekap upah freelance.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| 8 halaman sesuai `sidebar.order` | Sama | |

### 2. Isi cocok dengan layar dan aturan
**Harus terlihat:** label, tombol, status, dan pesan persis locale `id`; undangan dan impor tanpa login; kuota cuti tahunan 12 hari (yang menunggu ikut dihitung); impor absensi semua-atau-tidak; tombol penggajian per hak; persetujuan gaji hanya Pemilik dan akibatnya (terkunci, jurnal, slip gaji, notifikasi); pengaturan penggajian per peran; hari sah freelance dan pembayaran oleh Keuangan.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Sesuai laporan label dan aturan dari kode; tabel menu per peran dicek ke `nav-config.ts` dan `erp-permissions.ts` | Sama | |

### 3. Gambar dan tautan
**Harus terlihat:** 14 gambar tampil; semua tautan antarhalaman terbuka.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| 14 gambar dipakai = 14 berkas; pemeriksaan tautan di `dist/` bersih | Sama | Detail laporan kerja difoto per kartu (foto halaman penuh terpotong menu samping) |

### 4. Pencarian
**Menu:** Pencarian → "slip gaji"
**Harus terlihat:** hasil dari buku ini dan buku Portal karyawan.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| "8 hasil untuk slip gaji · Slip gaji dan rekap upah …" | Sama | |

**Cek otomatis:** `bun run build` (43 halaman, indeks Pagefind) dan
`bun run check` (0 errors, 0 warnings) di `apps/user-guide`.

## Daftar perbaikan
| ID | Langkah | Temuan | Sebab (file:baris) | Status | Ditutup (tanggal, commit) |
|---|---|---|---|---|---|
| - | - | Tidak ada | - | - | - |

## Catatan

- Data demo di tangkapan layar berasal dari DB dev (nama karyawan contoh,
  gaji November 2026).
