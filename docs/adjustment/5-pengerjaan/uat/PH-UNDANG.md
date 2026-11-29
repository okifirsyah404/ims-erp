# UAT PH-UNDANG Pengguna / Undang

- Tugas: PH-UNDANG (peta kode: peta-kode-oki.md#ph-undang-pengguna--undang-tinggi-oa12-oa13-k12)
- Keputusan: OA12 (hanya Pemilik mengundang, hak di P7-4), OA13 (konfirmasi hapus/nonaktifkan), K12 (satu organisasi)
- Penulis kode: AI (OpenCode) · Branch: `feat/erp-0210-ph-undang` (ERP-0210) · Commit uji: commit pertama branch ini
- Lingkungan: lokal, tanpa database (worktree tanpa `.env` sungguhan; test memakai env tiruan CI)
- Tanggal uji: 2026-11-30

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ⏳ Belum diuji (browser) |
| 2 | ⏳ Belum diuji (browser); sisi backend ✅ unit test |
| 3 | ⏳ Belum diuji (browser) |
| 4 | ⏳ Belum diuji (browser) |
| 5 | ⏳ Belum diuji (browser) |
| 6 | ⏳ Belum diuji (browser) |
| 7 | ⏳ Belum diuji (browser) |
| 8 | ✅ Valid (unit test service) |
| 9 | ⏳ Belum diuji (browser) |

**Hasil akhir:** Belum bisa dinyatakan valid semua. Bukti otomatis hijau
(backend 1770 test, web-admin 241 test, locale 110 test, typecheck backend dan
web-admin, lint 0 error), tetapi langkah browser belum dijalankan (tidak ada
database uji dan sesi browser pada sesi ini). Push belum boleh (U-7).

## Langkah

### 1. SDM tidak melihat tombol Undang
**Akun:** Sumber Daya Manusia - akun uji SDM
**Menu:** Administrasi → Pengguna (`/admin/users`)
**Isi dengan:** -
**Klik:** buka halaman
**Harus terlihat:** tidak ada tombol "Undang pengguna"; panel Undangan tertunda tanpa aksi Kirim ulang/Batalkan/Hapus.
**Uji salah:** `POST /admin/invitations` dengan sesi SDM → 403 (`requireGlobalAdmin`).

- [ ] ✅ Valid  - [ ] ❌ Tidak valid → perbaikan: PH-UNDANG-F1

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | Pemeriksaan kode: tombol dijaga `member.create`; role `hr` hanya punya `member: ['read']` dan tanpa `invitation` (`packages/common/src/authorization/erp-permissions.ts`, sejak P7-4). Belum dilihat di browser. |

### 2. Aqim mengundang tanpa memilih organisasi
**Akun:** Pemilik - Aqim
**Menu:** Administrasi → Pengguna → Undang pengguna → tab Tunggal
**Isi dengan:** email baru, nama, peran Penjualan
**Klik:** Kirim undangan; lalu klaim undangan dari email
**Harus terlihat:** dialog **tanpa** isian Organisasi, ada catatan "Semua yang Anda undang otomatis masuk ke perusahaan ini…"; undangan muncul di Undangan tertunda; setelah klaim, pengguna menjadi anggota organisasi tunggal dengan peran Anggota + Penjualan.
**Uji salah:** -

- [ ] ✅ Valid  - [ ] ❌ Tidak valid → perbaikan: PH-UNDANG-F1

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Service menyimpan `type: 'org'`, `organizationId` = organisasi tunggal, `orgRole: 'member,sales'` | Sama | Bukti backend: `test/unit/invitation.service.test.ts` blok "single organization (K12, PH-UNDANG)". Dialog belum dilihat di browser. |

### 3. Peran wajib di tab Tunggal
**Akun:** Pemilik - Aqim
**Menu:** Pengguna → Undang pengguna → Tunggal
**Isi dengan:** email + nama, tanpa peran
**Klik:** Kirim undangan
**Harus terlihat:** pesan "Pilih minimal satu peran"; tidak ada undangan terkirim.
**Uji salah:** email kosong → "Email wajib diisi"; nama kosong → "Nama wajib diisi".

- [ ] ✅ Valid  - [ ] ❌ Tidak valid → perbaikan: PH-UNDANG-F1

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 4. Tab Massal dan Unggah file tanpa kode organisasi
**Akun:** Pemilik - Aqim
**Menu:** Pengguna → Undang pengguna → Tempel massal, lalu Unggah file
**Isi dengan:** `budi@contoh.test, Budi, sales` dan `sari@contoh.test, Sari` (peran bawaan Gudang); file `.csv` dengan kolom `organizationSlug` berisi teks apa pun
**Klik:** Kirim undangan
**Harus terlihat:** placeholder dan teks bantuan memakai format `email, nama, peran`; kedua baris terkirim ke organisasi tunggal; kolom `organizationSlug` di file diabaikan.
**Uji salah:** baris tanpa peran dan tanpa peran bawaan → "Row n: choose at least one role"; peran tak dikenal → baris itu gagal.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid → perbaikan: PH-UNDANG-F1

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | Templat unduhan masih memuat kolom `organizationSlug` (dicatat sebagai tugas baru di peta kode, bukan bagian PH-UNDANG). |

### 5. Hapus undangan meminta konfirmasi
**Akun:** Pemilik - Aqim
**Menu:** Pengguna → Undangan tertunda → menu baris → Hapus
**Isi dengan:** undangan dari langkah 2/4
**Klik:** Hapus, lalu Batal; ulangi lalu Hapus di dialog
**Harus terlihat:** dialog "Hapus undangan ini?" dengan email undangan; Batal tidak mengubah apa pun; Hapus → toast "Undangan dihapus", baris hilang.
**Uji salah:** menutup dialog (Esc) = tidak terhapus.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid → perbaikan: PH-UNDANG-F1

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 6. Batalkan undangan meminta konfirmasi
**Akun:** Pemilik - Aqim
**Menu:** Pengguna → Undangan tertunda → menu baris → Batal
**Isi dengan:** satu undangan tertunda
**Klik:** Batal, lalu "Batalkan undangan" di dialog
**Harus terlihat:** dialog "Batalkan undangan ini?"; setelah konfirmasi toast "Undangan dibatalkan", baris hilang dari daftar tertunda.
**Uji salah:** tombol Batal di dialog = undangan tetap tertunda.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid → perbaikan: PH-UNDANG-F1

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 7. Nonaktifkan pengguna meminta konfirmasi
**Akun:** Pemilik - Aqim
**Menu:** Pengguna → tabel Akun → menu baris pengguna aktif → Nonaktifkan
**Isi dengan:** satu pengguna aktif (bukan Aqim)
**Klik:** Nonaktifkan, lalu Batal; ulangi lalu Nonaktifkan di dialog
**Harus terlihat:** dialog "Nonaktifkan pengguna ini?" dengan email; Batal tidak mengubah status; konfirmasi → toast "Pengguna dinonaktifkan", status Nonaktif.
**Uji salah:** Esc = status tetap Aktif.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid → perbaikan: PH-UNDANG-F1

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 8. Backend menolak bila tidak tepat satu organisasi
**Akun:** - (unit test)
**Menu:** `InvitationService.invite` tanpa `organizationId`
**Isi dengan:** port `resolveSoleOrganizationId()` mengembalikan `null` (0 atau lebih dari 1 organisasi hidup)
**Klik:** -
**Harus terlihat:** `InvalidInvitationError`; tidak ada pengguna tertunda atau undangan yang dibuat.
**Uji salah:** undangan dengan `organizationId` eksplisit tidak memanggil port.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Ditolak sebelum tulis; `createPendingUser` dan `create` tidak dipanggil | Sama | `bun test test/unit/invitation.service.test.ts` → 18 pass. |

### 9. Teks bantuan (RF-28–RF-34)
**Akun:** Pemilik - Aqim
**Menu:** Pengguna (dialog Undang dan panel Undangan tertunda), bahasa `id` dan `en`
**Isi dengan:** -
**Klik:** arahkan kursor ke badge status undangan; kosongkan daftar undangan
**Harus terlihat:** catatan organisasi otomatis di dialog; teks bantuan Unggah file menyebut kolom yang dipakai; tooltip badge "tertunda"/"kedaluwarsa" dengan langkah berikutnya; keadaan kosong berisi penjelasan dan arah ke tombol Undang.
**Uji salah:** tidak ada teks yang tampil sebagai kunci mentah (`invitations.…`).

- [ ] ✅ Valid  - [ ] ❌ Tidak valid → perbaikan: PH-UNDANG-F1

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | Locale parity dan dead-keys hijau (110 test). |

## Daftar perbaikan
| ID | Langkah | Temuan | Sebab (file:baris) | Status | Ditutup (tanggal, commit) |
|---|---|---|---|---|---|
| PH-UNDANG-F1 | 1–7, 9 | Langkah browser belum dijalankan | - (tidak ada database uji dan sesi browser) | Terbuka | - |

**Catatan:** PH-UNDANG-F1 bukan bug yang ditemukan, melainkan langkah UAT yang
belum dijalankan. File ini sengaja tidak menandainya ✅ agar tidak mengklaim
verifikasi yang tidak ada. Setelah lulus, langkah 4 di [`M12-2.md`](M12-2.md)
juga bisa diuji.
