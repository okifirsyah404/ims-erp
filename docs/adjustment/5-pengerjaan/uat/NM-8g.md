# UAT NM-8g Buku Alur lengkap (sebagian) dan halaman uji coba lokal

- Tugas: NM-8g (peta kode: [peta-kode-dafrin.md#nm-8g](../peta-kode-dafrin.md#nm-8g-buku-alur-lengkap-sebagian-dan-halaman-uji-coba-lokal-langkah-12-nm-8)) · backlog ERP-0262
- Keputusan (Dafrin, 2026-12-03): (1) halaman internal "Uji coba lokal" bertanda `draft: true` (tampil saat `astro dev`, tidak ikut build rilis); (2) buku "Alur lengkap" mulai sekarang, hanya bab yang layarnya stabil (2–4); bab 1, 5, 6, 7 menyusul; (3) dikerjakan setelah PR B-48 tahap 2 (#275)
- Penulis: Dafrin (dibantu AI) · Branch: `feat/erp-0262-user-guide-alur-lengkap`
- Lingkungan: lokal (situs panduan dev :4323 lewat `turbo run dev`, build `apps/user-guide/dist`)
- Tanggal uji: 2026-12-03 (Kamis)

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ✅ Valid |
| 2 | ✅ Valid |
| 3 | ✅ Valid |
| 4 | ✅ Valid |

**Hasil akhir:** Valid semua, tanpa temuan.

**Cek awal:** hanya konten `apps/user-guide`; tanpa kode aplikasi, skema,
locale, atau seeder. Isi bab Alur lengkap dirangkai dari bab buku peran yang
sudah Valid (Penjualan, Pengadaan & Gudang, Proyek, Portal karyawan); label
dan pesan dicek ulang ke bab itu dan ke `packages/locales/src/id/api.ts`
(pesan proyek tanpa koordinat). Akun demo diambil dari
`apps/backend/database/seeders/seed/organization-members.seeder.ts`
(`PERSON_SEED_CONFIG`, `MEMBER_SEED_CONFIG`, kata sandi `<slug>123456`).
Tangkapan layar memakai yang sudah ada di buku peran (tidak ada gambar baru).

## Langkah

### 1. Halaman uji coba lokal hanya di dev
**Menu:** Mulai di sini → **Uji coba lokal (internal)**
**Harus terlihat:** di `bun run dev:guide` halaman tampil dengan lencana **Internal**, pemberitahuan draft, langkah menyalakan app, tabel alamat, akun demo per orang dan per peran, trik lokasi check-in. Di build rilis halaman tidak ada dan kata sandi demo tidak muncul.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Dev: 200, h1 "Uji coba lokal (internal)", pemberitahuan draft Starlight, menu samping "Uji coba lokal (internal) Internal" | Sama | Playwright |
| Build: tidak ada `dist/mulai/uji-coba-lokal/`; `grep -rl aqim123456 dist` → 0 file | Sama | |

### 2. Buku Alur lengkap: gambaran umum dan 3 bab
**Menu:** Alur lengkap → Gambaran umum, **Penjualan sampai sales order**, **Pembelian dan gudang**, **Proyek dan serah terima**
**Harus terlihat:** gambaran umum dengan contoh pesanan, tabel alur 7 langkah, daftar bab (1, 5, 6, 7 bertanda *menyusul* dengan alasannya), aturan bersama; tiap bab berisi peran dan menu, langkah bernomor dengan siapa mengerjakan apa, "Serah ke orang berikutnya", **Cek hasil**, dan kesalahan umum.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| 4 halaman 200, judul sesuai, urutan menu samping sesuai `sidebar.order` | Sama | |

### 3. Isi cocok dengan bab buku peran
**Harus terlihat:** nama tombol dan status sama dengan bab peran (mis. **Lead baru**, **Jadikan Pelanggan**, **Ajukan persetujuan**, **Buat sales order**, **Posting penerimaan**, **Siapkan surat jalan**, **Tutup Proyek**); tidak menyebut fitur yang belum ada di `main` (pilihan dalam/luar kota B-48 tahap 2 masih di PR #275, jadi tidak ditulis); proyek tanpa titik lokasi memakai pesan "Proyek ini belum punya koordinat lokasi" dan menyebut layarnya belum ada (B-49).

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Sesuai; langkah cetak SPH disamakan dengan bab Penawaran (**Cetak** → **Simpan sebagai PDF**) | Sama | |

### 4. Cek otomatis, gambar, dan tautan
**Harus terlihat:** `bun run check` 0 galat; `bun run build` selesai; semua tautan internal di 5 halaman terbuka; gambar konten tampil.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| `astro check` 0 errors / 0 warnings / 0 hints; build 60 halaman HTML + indeks Pagefind; 37 tautan internal semua 200; tangkapan layar bab tampil | Sama | Detektor gambar Playwright sempat menghitung 1 gambar per bab "belum dimuat" (lazy-load di luar layar); tangkapan layar halaman memperlihatkan gambar konten tampil |

## Catatan

- **Gate 1/2:** tidak menyentuh skema atau modul (konten panduan saja).
- **Bab menyusul:** 1 Data awal (menunggu templat impor), 5 Penagihan dan pembayaran, 6 Laporan, 7 Tutup bulan (menunggu buku Keuangan & Pajak dan Pemilik, modul Oki).
- **Setelah PR #275 di-merge:** tambahkan pilihan **Lokasi kerja hari ini** (dalam/luar kota) dan kartu **Uang makan harian** ke bab Proyek & Teknisi dan bab Alur lengkap 4.

## Daftar perbaikan
| ID | Langkah | Temuan | Sebab (file:baris) | Status | Ditutup (tanggal, commit) |
|---|---|---|---|---|---|
| — | — | Tidak ada | — | — | — |
