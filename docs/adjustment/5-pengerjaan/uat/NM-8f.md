# UAT NM-8f Buku panduan Proyek & Teknisi

- Tugas: NM-8f (peta kode: [peta-kode-dafrin.md#nm-8f](../peta-kode-dafrin.md#nm-8f-buku-panduan-proyek--teknisi-langkah-12-nm-8)) · backlog ERP-0253
- Keputusan: NM-8 (panduan per peran); bentuk dari NM-8a; buku Portal pelanggan ditunda (Dafrin, 2026-12-02)
- Penulis: Dafrin (dibantu AI) · Branch: `feat/user-guide-proyek`
- Lingkungan: lokal (situs panduan :4323, web-admin :5173, portal pelanggan :4322, backend :3001), database dev PostGIS (:15432)
- Tanggal uji: 2026-12-02 (Rabu)

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ✅ Valid |
| 2 | ✅ Valid |
| 3 | ✅ Valid |
| 4 | ✅ Valid |

**Hasil akhir:** Valid semua, tanpa temuan pada panduan. Temuan pada aplikasi dicatat di bagian Catatan.

**Cek awal:** hanya konten `apps/user-guide`; tanpa kode aplikasi, skema,
locale, atau seeder. Label diambil dari `packages/locales/src/id/projects.ts`,
`notifications.ts`, `api.ts`, `nav.ts`; hak per peran dari
`erp-permissions.ts`; aturan dari service `project` (keterlibatan, tugas,
bukti, biaya, BAST, garansi, check-in lokasi). Tangkapan layar sebagai
`aqim_seed`. Detail proyek sempat galat server karena DB dev belum
menerapkan migrasi M09-19 (`project.costs.source_type`); `bun run
drizzle:migrate` dijalankan ke DB dev lalu difoto ulang.

## Langkah

### 1. Buku lengkap di menu samping
**Harus terlihat:** Gambaran umum (alur, siapa melihat apa) dan 6 bab: Membuat proyek, Tahapan dan tugas, Bukti pekerjaan dan menutup proyek, Biaya proyek, BAST dan surat garansi, Check-in teknisi di lokasi.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| 7 halaman sesuai `sidebar.order` | Sama | |

### 2. Isi cocok dengan layar dan aturan
**Harus terlihat:** label persis locale `id` (tahapan "Uji fungsi", "Training", "Serah terima (BAST)"); proyek dari deal dengan checklist bawaan; teknisi hanya melihat proyek tempat ia punya tugas; tiga bukti syarat tutup; biaya otomatis (material, upah freelance, perjalanan) dan manual, anggaran; BAST tanpa persetujuan dan dibatalkan bukan dihapus; satu surat garansi per proyek.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Sesuai laporan label dan aturan dari kode | Sama | Keterbatasan koordinat dan tenggat ditulis apa adanya di panduan |

### 3. Gambar dan tautan
**Harus terlihat:** 8 gambar tampil; semua tautan antarhalaman terbuka.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| 8 gambar dipakai = 8 berkas; pemeriksaan tautan di `dist/` bersih | Sama | Kartu di halaman proyek difoto per kartu (`data-slot="card"`) |

### 4. Pencarian
**Menu:** Pencarian → "BAST"
**Harus terlihat:** hasil dari buku ini.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| "7 hasil untuk BAST · BAST dan surat garansi …" | Sama | |

**Cek otomatis:** `bun run build` (57 halaman, indeks Pagefind) dan
`bun run check` (0 errors, 0 warnings) di `apps/user-guide`.

## Daftar perbaikan
| ID | Langkah | Temuan | Sebab (file:baris) | Status | Ditutup (tanggal, commit) |
|---|---|---|---|---|---|
| - | - | Tidak ada pada panduan | - | - | - |

## Catatan

Temuan pada aplikasi, tidak diubah di PR panduan ini:

- **Koordinat lokasi proyek dan radius check-in tidak bisa diatur dari layar
  mana pun.** Koordinat ada di `project.addresses` (hanya diisi seeder) dan
  radius di `project.settings` (`attendance.site_radius_meters`, bawaan 100 m).
  Proyek baru akan menolak check-in teknisi ("Proyek ini belum punya koordinat
  lokasi"). Perlu tugas tersendiri sebelum dipakai sungguhan.
- **Tugas proyek tidak punya isian tenggat** di web-admin (dikirim
  `dueDate: null`), sehingga pengingat "Tenggat besok" (B-35) praktis tidak
  terkirim untuk tugas dari layar.
- Daftar **Garansi** yang kosong menampilkan "Proyek ini belum punya surat
  garansi." (teks halaman detail dipakai di halaman daftar).
- **Portal pelanggan (buku ditunda):** seluruh tampilan berbahasa Inggris
  (ditulis langsung di kode; pilihan bahasa hanya mengubah pesan dari ERP);
  menu Orders, Quotations, Payments, Documents, Notifications masih "Coming
  soon" (B-38); di DB dev `PORTAL_URL` backend belum diisi sehingga reset kata
  sandi pelanggan ditolak 503 (diuji dengan variabel proses sementara);
  kata sandi portal minimal 12 karakter, dan halaman atur kata sandi
  kehilangan token setelah isian ditolak ("This reset link is missing or
  invalid").
- Data uji: kata sandi portal pelanggan contoh Budi Santoso
  (`uat-b30-budi@example.test`) di DB dev diganti lewat alur lupa kata sandi.
