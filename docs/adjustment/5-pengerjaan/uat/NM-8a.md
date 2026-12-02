# UAT NM-8a Panduan pengguna: kerangka situs dan Buku 0

- Tugas: NM-8a (peta kode: [peta-kode-dafrin.md#nm-8a](../peta-kode-dafrin.md#nm-8a-panduan-pengguna-kerangka-situs-dan-buku-0-mulai-di-sini-langkah-12-nm-8)) · backlog ERP-0247
- Keputusan: NM-8 (panduan per modul dan dari awal sampai akhir); alat Starlight dan tanpa ekspor PDF (keputusan Dafrin 2026-12-02)
- Penulis kode: Dafrin (dibantu AI) · Branch: `feat/user-guide-starlight`
- Lingkungan: lokal (situs panduan :4323 dari `bun run build` + `preview`; web-admin :5173 dan portal karyawan :5174 untuk tangkapan layar), database dev PostGIS (:15432)
- Tanggal uji: 2026-12-02 (Rabu)

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ✅ Valid |
| 2 | ✅ Valid |
| 3 | ✅ Valid |
| 4 | ✅ Valid |

**Hasil akhir:** Valid semua; dua temuan saat uji (teks pencarian berbahasa Inggris, format menu samping) diperbaiki sebelum push, lihat Daftar perbaikan.

**Cek awal:** tanpa skema, tanpa backend, tanpa locale aplikasi. Situs
terpisah `apps/user-guide` (Astro 7 + `@astrojs/starlight` 0.43.2), dijalankan
dengan Bun. Seeder tidak berubah: tangkapan layar memakai akun uji seeder
(`bilal_seed`, `fahri_seed`).

## Langkah

### 1. Situs panduan terbuka dengan tampilan Bahasa Indonesia
**Menu:** http://localhost:4323/
**Harus terlihat:** judul "Panduan Entragate ERP", kartu 10 buku per peran, kotak "Pencarian", "Di halaman ini", menu samping per buku.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Kartu 10 buku; teks tampilan "Pencarian", "Di halaman ini", "Ringkasan", tema "Otomatis" | Sama | Teks bawaan Starlight bahasa `id` |

### 2. Buku 0 "Mulai di sini" lengkap dengan langkah dan gambar
**Menu:** Mulai di sini → Masuk dan keluar, Tampilan utama, Akun bahasa dan tema, Notifikasi, Portal karyawan sekilas, Peran dan hak akses, Istilah
**Harus terlihat:** 7 halaman berurutan; langkah bernomor; kotak peringatan pesan galat; tangkapan layar asli aplikasi (halaman masuk, dasbor, menu pengguna, lonceng, Akun, beranda portal karyawan).

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| 7 halaman, urutan sesuai `sidebar.order`; teks layar sama dengan locale `id` aplikasi (mis. "Email atau username", "Terlalu banyak percobaan masuk…", "Ubah kata sandi", "Tandai semua dibaca") | Sama | Aturan persetujuan sendiri ditulis per dokumen, karena pembayaran boleh disetujui pembuatnya (OB7) |

### 3. Pencarian berbahasa Indonesia
**Menu:** Pencarian → ketik "kata sandi"
**Harus terlihat:** hasil dari halaman Buku 0 dengan teks Indonesia.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| "Hapus · 2 hasil untuk kata sandi · Akun, bahasa, dan tema · Masuk dan keluar" | Sama | Setelah perbaikan NM-8a-F1 |

### 4. Buku lain tampil sebagai rencana bab
**Menu:** Pemilik, Penjualan & Admin kantor, …, Alur lengkap → Daftar isi
**Harus terlihat:** kotak "Sedang disusun" dan daftar rencana bab.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| 9 halaman Daftar isi dengan rencana bab | Sama | Buku Keuangan menyebut panduan 27/11 yang akan dipindahkan |

**Cek otomatis:** `bun run build` (18 halaman, indeks Pagefind) dan
`bun run check` (`astro check`: 0 errors, 0 warnings, 0 hints) di
`apps/user-guide`.

## Daftar perbaikan
| ID | Langkah | Temuan | Sebab (file:baris) | Status | Ditutup (tanggal, commit) |
|---|---|---|---|---|---|
| NM-8a-F1 | 3 | Teks pencarian berbahasa Inggris ("Clear", "2 results for …") | Terjemahan Indonesia bawaan Starlight tidak punya kunci `pagefind.*` | ✅ Ditutup | 2026-12-02, commit PR ini: `src/content/i18n/id.json` + koleksi `i18n` |
| NM-8a-F2 | 1 | Build gagal: "autogenerate object with a label" | Format menu otomatis berubah sejak Starlight v0.39 | ✅ Ditutup | 2026-12-02, commit PR ini: grup `{ label, items: [{ autogenerate }] }` di `astro.config.mjs` |

## Catatan

- Halaman masuk web-admin di DB dev menampilkan bingkai gambar kosong di
  kanan (`/hero.png` tidak ada di `apps/web-admin/public`, gambar sambutan
  belum diunggah). Di tangkapan layar panduan bingkai itu disembunyikan. Di
  luar tugas ini; dicatat untuk ditindaklanjuti.
- Tangkapan layar selain halaman masuk masih memuat tombol "TanStack Router"
  (hanya ada di mode pengembangan); diambil ulang saat buku lain ditulis.
- Isi halaman Peran dan Istilah adalah ringkasan; sebaiknya dibaca Pemilik.
