# UAT NM-8b Buku panduan Portal karyawan

- Tugas: NM-8b (peta kode: [peta-kode-dafrin.md#nm-8b](../peta-kode-dafrin.md#nm-8b-buku-panduan-portal-karyawan-langkah-12-nm-8)) · backlog ERP-0248
- Keputusan: NM-8 (panduan per peran); bentuk dari NM-8a
- Penulis: Dafrin (dibantu AI) · Branch: `feat/user-guide-portal-karyawan`
- Lingkungan: lokal (situs panduan :4323, portal karyawan :5174, backend :3001), database dev PostGIS (:15432)
- Tanggal uji: 2026-12-02 (Rabu)

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ✅ Valid |
| 2 | ✅ Valid |
| 3 | ✅ Valid |
| 4 | ✅ Valid |

**Hasil akhir:** Valid semua, tanpa temuan pada panduan. Empat temuan pada aplikasi portal (bukan panduan) dicatat di bagian Catatan.

**Cek awal:** hanya konten `apps/user-guide`; tanpa kode aplikasi, skema,
locale, atau seeder. Teks layar diambil dari `packages/locales/src/id/employee.ts`
dan `nav.ts`, aturan menu dari `apps/web-employee/src/components/sidebar/portal-nav.ts`.
Tangkapan layar diambil dengan Playwright memakai akun seeder: `fahri_seed`
(teknisi lapangan), `bilal_seed` (karyawan kantor), `ade_seed` (freelancer);
tombol pengembang TanStack disembunyikan.

## Langkah

### 1. Buku Portal karyawan lengkap di menu samping
**Menu:** Portal karyawan
**Harus terlihat:** Gambaran umum, lalu 9 bab berurutan: Beranda, Absensi kantor, Check-in di lokasi proyek, Laporan harian, Jadwal cuti dan lembur, Tugas dan proyek, Kasbon dan klaim perjalanan, Slip gaji dan rekap upah, Berkas tanda tangan dan profil.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| 10 halaman sesuai urutan `sidebar.order` | Sama | Kotak "Sedang disusun" sudah diganti gambaran umum |

### 2. Isi tiap bab cocok dengan layar portal
**Menu:** setiap bab
**Harus terlihat:** nama menu, isian, tombol, status, dan pesan persis seperti di portal (locale `id`); siapa yang melihat menu (karyawan, freelancer, PIC, punya tugas); aturan susulan laporan 2 hari, foto maksimal 5, radius check-in lokasi, batas biaya perjalanan, uang makan harian otomatis, hari sah upah freelancer.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Label dicek ulang ke `employee.ts` (mis. "Masih bisa disusul", "Kirim ke Pemilik", "Menu ini tidak tersedia untuk Anda", "Baca lokasi saya", "Paling banyak 5 foto…") | Sama | Contoh jam pecahan ditulis "kelipatan seperempat jam" supaya tidak bergantung pemisah desimal perangkat |

### 3. Gambar dan tautan
**Harus terlihat:** 18 tangkapan layar tampil (termasuk tampilan ponsel dengan bilah bawah); semua tautan antarhalaman terbuka.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| 18 gambar dipakai, 18 berkas di `src/assets/portal-karyawan`; pemeriksaan tautan di `dist/` tanpa tautan rusak | Sama | |

### 4. Pencarian menemukan isi buku
**Menu:** Pencarian → "kasbon"
**Harus terlihat:** hasil dari buku Portal karyawan.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| "3 hasil untuk kasbon · Kasbon dan klaim perjalanan · Kasbon …" | Sama | |

**Cek otomatis:** `bun run build` (27 halaman, indeks Pagefind) dan
`bun run check` (0 errors, 0 warnings) di `apps/user-guide`.

## Daftar perbaikan
| ID | Langkah | Temuan | Sebab (file:baris) | Status | Ditutup (tanggal, commit) |
|---|---|---|---|---|---|
| - | - | Tidak ada pada panduan | - | - | - |

## Catatan

Temuan pada aplikasi portal karyawan (layar milik Oki), ditemukan saat
menulis; tidak diubah di PR panduan ini dan dicatat untuk ditindaklanjuti:

- Isian berkas di tab **Bukti** detail proyek berlabel "Selfie" (`projects.selfie`,
  `apps/web-employee/src/routes/_authed.projects.$projectId.tsx:282`); panduan
  menjelaskan bahwa isinya berkas bukti.
- Kolom hasil radius di tabel kunjungan lokasi berjudul "Tahap"; panduan
  menyebut kolom itu apa adanya.
- Di halaman Notifikasi, lencana per baris berbunyi "Tandai semua dibaca"
  padahal hanya menandai satu notifikasi; halaman `/notifications` juga tidak
  punya tautan dari menu atau lonceng.
- Beberapa tindakan tanpa pesan berhasil (unggah bukti, simpan tugas di dialog,
  Tandai selesai, tolak tanda tangan); toast lembur memakai "Pengajuan terkirim".
- Data demo di tangkapan layar (mis. kasbon "UAT PH-PORTAL") berasal dari DB dev.
