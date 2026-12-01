# UAT PH-PORTAL Portal karyawan: kasbon, riwayat lokasi, lupa sandi, radius

- Tugas: PH-PORTAL (peta kode: [peta-kode-oki.md#ph-portal](../peta-kode-oki.md#ph-portal-portal-karyawan-kasbon-riwayat-lokasi-lupa-sandi-radius-tinggi-ob13-og1og3-pk-1)) · backlog ERP-0235
- Keputusan: OB13, RO6, KL-10, OG1, OG2, OG3, PK-1, KL 6.3
- Penulis kode: Dafrin (dibantu AI), mengerjakan tugas Oki · Branch: `feat/erp-0235-ph-portal`
- Lingkungan: lokal (backend :3001, web-employee :5174), database dev PostGIS (:15432) setelah `drizzle:migrate` + `drizzle:seed`, Mailpit (:8025)
- Tanggal uji: 2026-12-01

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ✅ Valid |
| 2 | ✅ Valid |
| 3 | ✅ Valid |
| 4 | ✅ Valid |
| 5 | ✅ Valid (tambahan: check-out di luar radius, PK-1) |
| 6 | ✅ Valid (tambahan: tarik kasbon sendiri) |

**Hasil akhir:** Valid semua, tanpa temuan perbaikan.

**Keputusan Gate 2 (dijawab Dafrin 2026-12-01):**
1. Kasbon dari portal **langsung diajukan** ke Pemilik (dibuat dan diajukan dalam satu langkah, tanpa draf).
2. Karyawan **boleh menarik** kasbonnya sendiri selama belum disetujui; setelah itu hanya Pemilik.
3. Absen lokasi di luar radius **ditolak tanpa dicatat**; baris `out_of_range` lama tetap sebagai riwayat.

Pertanggungjawaban kasbon dengan nota di portal tetap bagian M09-19.
Dafrin menyetujui perubahan absensi lokasi (modul `project`) 2026-12-01.

Browser: Chromium otomatis (Playwright), UI `id`, zona Asia/Jakarta, lokasi
GPS diatur oleh Playwright. Akun Teknisi `fahri_seed` (bukan PIC
`PRJ-DEMO-001`, punya tugas terbuka dari seeder M09-7), Pemilik `aqim_seed`.
Lokasi proyek demo -6.175392, 106.827153; radius setelan 100 m.

## Langkah

### 1. Check-in 300 m dari lokasi ditolak (OG1)
**Akun:** Teknisi - `fahri_seed`
**Menu:** Proyek → Instalasi Demo Portal Karyawan → Kunjungan lokasi saya
**Isi dengan:** lokasi ±300 m di utara lokasi proyek; swafoto
**Klik:** Baca lokasi saya → Check-in
**Harus terlihat:** ditolak dengan jarak dan batas; tidak ada kunjungan tercatat. Petunjuk radius diambil dari setelan.
**Uji salah:** di lokasi proyek → check-in tercatat.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| 422 "Anda berada 298 m dari lokasi Instalasi Demo Portal Karyawan (batas 100 m). Check-in tidak bisa dicatat."; petunjuk "Check-in dan check-out hanya diterima dalam jarak 100 m dari lokasi." | Sama | Di lokasi: kunjungan tercatat "0 m dari lokasi · Dalam radius". Petunjuk dulu tertulis mati "Radius 100 m" |

### 2. Pekerja non-PIC melihat riwayat kunjungannya (OG2)
**Akun:** Teknisi - `fahri_seed` (bukan PIC)
**Menu:** Proyek → Instalasi Demo Portal Karyawan → Kunjungan lokasi saya
**Harus terlihat:** kunjungan Fahri sendiri tampil (dulu rute khusus PIC menolak).

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| 1 baris: "2026-12-01 · terbuka · 0 m dari lokasi · Radius 100 m · Dalam radius · Check-out"; tanpa lencana PIC | Sama | PIC tetap melihat kunjungan semua orang |

### 3. Lupa kata sandi → email → masuk dengan sandi baru (OG3)
**Akun:** Teknisi - `fahri.seed@example.com`
**Menu:** halaman Masuk portal → Lupa kata sandi Anda?
**Isi dengan:** email; lalu sandi baru di tautan email
**Klik:** Kirim → buka tautan → Simpan → Masuk
**Harus terlihat:** email reset; tautan membuka `/reset-password` portal; masuk dengan sandi baru berhasil.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Mailpit: "Reset your password"; tautan → `localhost:3001/api/auth/reset-password/…` → dialihkan ke `localhost:5174/reset-password`; setelah simpan ke `/login`; masuk dengan sandi baru berhasil | Sama | Sandi Fahri dikembalikan ke `fahri123456` lewat alur yang sama (konvensi seeder). Email masih berbahasa Inggris (lihat Catatan) |

### 4. Fahri mengajukan kasbon di portal → Aqim melihatnya di Keuangan
**Akun:** Teknisi - `fahri_seed`; Pemilik - `aqim_seed`
**Menu:** Kasbon (menu baru di bagian Proyek)
**Isi dengan:** Proyek "Proyek mana pun yang saya kerjakan", Jumlah 500000, Keperluan "UAT PH-PORTAL: bensin dan makan di lokasi"
**Klik:** Kirim ke Pemilik
**Harus terlihat:** toast "Kasbon diajukan. Pemilik diminta menyetujuinya."; baris baru "Menunggu persetujuan"; Aqim melihatnya di `GET /finance/advances`.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| "Rp 500.000,00 · 0001/ADV/DEV/XII/26 · 1 Desember 2026 · Menunggu persetujuan · Tarik"; toast tampil; Aqim: `0001/ADV/DEV/XII/26` di daftar kasbon Keuangan | Sama | Teks bantuan tiap isian dan tooltip status (RF-30, RF-32) tampil |

### 5. Check-out di luar radius ditolak (tambahan, PK-1)
**Akun:** Teknisi - `fahri_seed`
**Klik:** Check-out dari ±520 m, lalu dari lokasi
**Harus terlihat:** ditolak dengan jarak dan batas; dari lokasi berhasil.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| 422 "Anda berada 517 m dari lokasi Instalasi Demo Portal Karyawan (batas 100 m). Check-out tidak bisa dicatat."; dari lokasi tanpa galat | Sama | Dulu check-out tanpa cek radius |

### 6. Tarik kasbon sendiri (tambahan)
**Akun:** Teknisi - `fahri_seed`
**Klik:** Tarik pada kasbon langkah 4 → konfirmasi
**Harus terlihat:** status "Dibatalkan"; Aqim melihat status yang sama.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Baris menjadi "Dibatalkan" tanpa tombol Tarik; Aqim: `0001/ADV/DEV/XII/26 cancelled` | Sama | Kasbon yang sudah disetujui tidak bisa ditarik (test service); kasbon orang lain tidak ditemukan |

## Daftar perbaikan
| ID | Langkah | Temuan | Sebab (file:baris) | Status | Ditutup (tanggal, commit) |
|---|---|---|---|---|---|
| - | - | Tidak ada | - | - | - |

## Catatan

- Database dev perlu `drizzle:migrate` (kolom ERP-0230 belum ada) dan
  `drizzle:seed` (Fahri, tugas dan kasbon demo M09-7 belum ada) sebelum UAT;
  keduanya dijalankan 2026-12-01. Seeder membersihkan Redis (sesi dev keluar).
- Email reset sandi, seperti email undangan, masih berbahasa Inggris karena
  semua email memakai bahasa bawaan `en`. Perlu keputusan terpisah.
- Menu Kasbon tampil untuk semua karyawan; PK-10 membatasinya ke yang punya
  tugas proyek aktif atau kasbon terbuka. Yang tidak berhak tetap ditolak
  backend (KL-10).
- Data uji tertinggal: kunjungan lokasi Fahri 1/12 (tertutup), kasbon
  `0001/ADV/DEV/XII/26` (dibatalkan).
