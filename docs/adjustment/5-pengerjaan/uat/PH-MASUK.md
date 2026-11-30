# UAT PH-MASUK Halaman Masuk tanpa Google, pesan nonaktif

- Tugas: PH-MASUK (peta kode: [peta-kode-oki.md#ph-masuk](../peta-kode-oki.md#ph-masuk-halaman-masuk-tanpa-google-pesan-nonaktif-tinggi-k13-oa3-oa14)) · backlog ERP-0223
- Keputusan: K13, OA3, OA14
- Penulis kode: Dafrin (dibantu AI), mengerjakan tugas Oki · Branch: `feat/erp-0223-ph-masuk`
- Lingkungan: lokal (`turbo dev` backend :3001, web-admin :5173, web-employee :5174), database dev Docker (:15432)
- Tanggal uji: 2026-12-01

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ✅ Valid |
| 2 | ✅ Valid |
| 3 | ✅ Valid |
| 4 | ✅ Valid |
| 5 | ✅ Valid |

**Hasil akhir:** Valid semua, tanpa temuan perbaikan. Catatan di bawah
bukan kegagalan langkah.

## Langkah

### 1. Halaman Masuk web-admin tanpa tombol Google
**Akun:** - (belum masuk)
**Menu:** `http://localhost:5173/login`
**Isi dengan:** -
**Klik:** -
**Harus terlihat:** isian "Email atau username", "Kata sandi", tautan "Lupa kata sandi", tombol Masuk. Tidak ada tombol "Masuk dengan Google", tidak ada garis "Atau lanjutkan dengan", tidak ada lencana "Terakhir dipakai".

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Form hanya berisi Email atau username, Kata sandi, Lupa kata sandi, Masuk; pilihan bahasa EN/ID di bawah | Sama | `en` dan `id` dicek |

### 2. Halaman Masuk portal karyawan tanpa tombol Google
**Akun:** - (belum masuk)
**Menu:** `http://localhost:5174/login`
**Isi dengan:** -
**Klik:** -
**Harus terlihat:** sama dengan langkah 1.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Sama dengan langkah 1, judul tab "Entragate Employee" | Sama | |

### 3. Akun nonaktif mendapat pesan sendiri
**Akun:** Sari (`sari_uat_undang`, dinonaktifkan Aqim lewat `POST /admin/users/:id/deactivate` untuk uji ini)
**Menu:** halaman Masuk web-admin dan portal karyawan
**Isi dengan:** email atau username Sari + kata sandi yang **benar**
**Klik:** Masuk
**Harus terlihat:** "Akun ini dinonaktifkan. Hubungi Pemilik." (`en`: "This account has been deactivated. Contact the owner.")
**Uji salah:** kata sandi salah untuk akun nonaktif tetap mendapat pesan umum (status akun tidak dibocorkan tanpa kata sandi yang benar).

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Web-admin (`id`, email): "Akun ini dinonaktifkan. Hubungi Pemilik."; portal karyawan (`id`, username): pesan yang sama | Sama | HTTP: 403 `ACCOUNT_DEACTIVATED`, `en` dan `id`. Sari diaktifkan lagi sesudah uji (`/restore`, status `active`) |
| Kata sandi salah → 401 `INVALID_EMAIL_OR_PASSWORD` | Pesan umum | Diuji juga di `pending-invitation.auth.test.ts` |

### 4. Undangan belum diklaim mendapat pesan sendiri
**Akun:** Budi L12 (`uat-l12-budi@example.test`, undangan tertunda, belum punya kata sandi)
**Menu:** halaman Masuk web-admin dan portal karyawan
**Isi dengan:** email Budi + kata sandi apa saja
**Klik:** Masuk
**Harus terlihat:** "Akun ini belum siap dipakai. Selesaikan undangan dari tautan yang dikirim ke email Anda." (`en`: "This account is not set up yet. Open the invitation link sent to your email to finish it.")

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Web-admin (`id`): pesan undangan; portal karyawan (`en`): pesan undangan bahasa Inggris | Sama | HTTP: 403 `INVITATION_PENDING` lewat `/sign-in/email` dan `/sign-in/username` (email di kolom username) |

### 5. Akun aktif tetap bisa masuk
**Akun:** Rina (`rina_uat_undang`, aktif)
**Menu:** halaman Masuk
**Isi dengan:** email Rina + kata sandi benar; lalu kata sandi salah
**Klik:** Masuk
**Harus terlihat:** kata sandi benar → masuk; kata sandi salah → pesan umum dari Better Auth ("Email atau kata sandi tidak valid"), bukan pesan undangan/nonaktif.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Kata sandi benar → 200 (sesi dibuat); kata sandi salah (`id`) → 401 "Email atau kata sandi tidak valid" | Sama | Lewat HTTP setelah batas login P7-7 (10 per 5 menit) pulih: putaran uji ini sendiri memakai jatah percobaan |

## Daftar perbaikan
| ID | Langkah | Temuan | Sebab (file:baris) | Status | Ditutup (tanggal, commit) |
|---|---|---|---|---|---|
| - | - | Tidak ada | - | - | - |

## Catatan

- **Pilihan yang diambil (OA14):** pesan undangan muncul begitu email
  undangan tertunda diketik, tanpa kata sandi (akun undangan memang belum
  punya kata sandi). Artinya siapa pun yang mengetik email itu tahu ada
  undangan tertunda. Akun nonaktif hanya mendapat pesannya setelah kata
  sandi benar.
- Kunci locale Google yang mati dihapus (`login.googleSignIn`,
  `login.orContinueWith`, `login.lastUsed`, `login.googleNotRegistered`,
  `login.googleNotLinked`, `login.googleFailed`, `login.accountNotActive`,
  `auth.accountNotActive`).
- Di luar tugas ini (tidak diubah): kartu "Akun terhubung" di Akun
  web-admin masih bisa menghubungkan Google (M12-4/PK-8); login Google portal
  pelanggan tetap (OA4, Dafrin).
- Pesan galat yang sudah tampil tidak ikut berganti bahasa saat EN/ID
  diklik (perilaku lama, bukan bagian tugas ini).
