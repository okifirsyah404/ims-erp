# UAT PH-UNDANG Pengguna / Undang

- Tugas: PH-UNDANG (peta kode: peta-kode-oki.md#ph-undang-pengguna--undang-tinggi-oa12-oa13-k12)
- Keputusan: OA12 (hanya Pemilik mengundang, hak di P7-4), OA13 (konfirmasi hapus/nonaktifkan), K12 (satu organisasi)
- Penulis kode: AI (OpenCode) · Branch: `feat/erp-0210-ph-undang` (ERP-0210) · Commit uji: commit pertama branch ini
- Lingkungan: lokal, tanpa database (worktree tanpa `.env` sungguhan; test memakai env tiruan CI)
- Tanggal uji: 2026-11-30

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ✅ Valid (browser 30/11) |
| 2 | ✅ Valid setelah F2, F6, F7 (putaran 3: undangan → Mailpit → tautan klaim → anggota `member,sales`) |
| 3 | ✅ Valid setelah F5 (browser 30/11, putaran 2) |
| 4 | ✅ Valid setelah F8 (Tempel massal putaran 2; Unggah file di browser 1/12) |
| 5 | ✅ Valid (browser 30/11, putaran 2) |
| 6 | ✅ Valid (browser 30/11, putaran 2) |
| 7 | ✅ Valid setelah F3 (browser 30/11, putaran 2) |
| 8 | ✅ Valid (unit test service) |
| 9 | ✅ Valid (`id` putaran 2, `en` putaran 3) |

**Hasil akhir (2026-12-01):** Valid semua. Unggah file diuji di browser (Playwright memilih berkas lewat input file asli); temuan F8 (pesan kesalahan baris berbahasa Inggris) diperbaiki dan diuji ulang di ERP-0234. Catatan lama di bawah dipertahankan sebagai riwayat.

**Hasil akhir lama (sebelum 1/12):** Belum Valid semua. Putaran 1 menemukan F2 (Pemilik tidak
bisa mengundang). Pemilik memutuskan 30/11 "Pemilik boleh undang"; F2–F5
diperbaiki di `fix/erp-0212-owner-invite` (ERP-0212) dan putaran 2 lulus.
Putaran 3 (Mailpit dari P7-7) menemukan F6 (undangan tetap "tertunda"
setelah diklaim) dan F7 (tanggal dibuat pengguna undangan maju 7 jam),
keduanya diperbaiki di `fix/ph-undang-claim-accepted` (ERP-0222) dan diuji
ulang. Yang masih terbuka: klik **Unggah file** di browser (langkah 4), karena
otomasi browser tidak bisa menjangkau isi dialog; logikanya sudah Valid.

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
| PH-UNDANG-F1 | 1–7, 9 | Langkah browser belum dijalankan | - (tidak ada database uji dan sesi browser) | Selesai untuk langkah 1–2 (diganti F2 untuk sisanya) | 2026-11-30, putaran browser |
| PH-UNDANG-F2 | 2–7, 9 | Pemilik (Aqim: keanggotaan `member,owner,hr`, role platform `user`) membuka `/admin/users` → dialihkan ke dasbor dengan toast "Anda tidak memiliki akses…"; `POST /admin/invitations` → 403 "Global administrator role required". Hanya akun platform `admin` yang bisa mengundang, bertentangan dengan OA12 ("mengundang lewat Pemilik") | `apps/backend/src/app/user/controllers/invitation.controller.ts:48` (`requireGlobalAdmin` sebagai policy), `apps/backend/src/authorization/require-global-admin.ts`; guard rute `/admin/*` di web-admin | Selesai: keputusan pemilik 30/11 "Pemilik boleh undang". Rute `/admin/invitations` memakai hak `invitation:create` / `invitation:cancel` (dimiliki `owner`, tidak dimiliki `hr`); bukan admin aplikasi dikunci ke organisasi terpilih (isi organisasi di body diganti, resend/batal/hapus diberi scope organisasi). Web-admin: menu Pengguna `ownerOnly`, layout `/admin` membuka `/admin/users` untuk Pemilik (Log Audit tetap admin aplikasi). Test `test/authorization/invitation-authorization.test.ts` (8) | 2026-11-30, `fix/erp-0212-owner-invite` |
| PH-UNDANG-F3 | 7 | Nonaktifkan → konfirmasi → HTTP 500; status di database sudah `deactivated` tetapi layar tetap Aktif dan sesi tidak dicabut | `apps/backend/src/app/user/adapters/better-auth-user-management.ts:77` memanggil `auth.api.revokeUserSessions` (endpoint plugin admin, butuh sesi admin di header) tanpa header | Selesai: sesi dihapus lewat `internalAdapter.deleteUserSessions` dalam konteks endpoint internal; test `test/unit/user-management-gateway.test.ts` | 2026-11-30, `fix/erp-0212-owner-invite` |
| PH-UNDANG-F4 | 4 | Tempel massal dengan baris tanpa peran dan tanpa peran bawaan: toast "1 undangan terkirim", dialog tertutup, baris yang ditolak hilang tanpa pesan | `apps/web-admin/src/components/invite/invite-dialog.tsx` `onSuccess` menghapus `report` galat baris dari parser klien bila server tidak gagal | Selesai: galat baris klien disimpan sampai batch menjawab dan digabung ke ringkasan ("1 terkirim, 1 gagal" + "Row 2: choose at least one role", dialog tetap terbuka) | 2026-11-30, `fix/erp-0212-owner-invite` |
| PH-UNDANG-F6 | 2 | Setelah klaim berhasil (akun aktif, anggota `member,sales`), undangan tetap `pending` dengan `claimed_at` kosong: masih tampil di "Undangan tertunda" dengan tombol Kirim ulang/Batal | `apps/backend/src/app/user/services/invitation.service.ts` `claim()`: pemanggilan `markStatus(invitation.id, 'accepted', …)` hilang di commit ERP-0041 (4123ff76), komentar "BEFORE accepting the invitation" tertinggal | Selesai: `markStatus` dipanggil lagi setelah keanggotaan dibuat dan sebelum sesi; gagal pasang keanggotaan tetap `pending` (bisa diulang); 2 test baru di `invitation.service.test.ts`; uji ulang: Rina `accepted`, tidak tampil di daftar tertunda, tautan yang sama → 422 | 2026-11-30, `fix/ph-undang-claim-accepted` |
| PH-UNDANG-F7 | 2 | Kolom "Dibuat" pengguna undangan 1/12 padahal dibuat 30/11 malam (`auth.users.created_at` 22:24 UTC untuk undangan 15:24 UTC) | `auth.users.created_at` bertipe `timestamp` tanpa zona waktu dengan `defaultNow()`, dan zona waktu Postgres `Asia/Jakarta` (juga di compose): jam Jakarta tersimpan lalu terbaca sebagai UTC. `user-management.repository.ts` `createPendingUser` tidak mengisi tanggal | Selesai untuk jalur undangan: `createPendingUser` mengisi `createdAt`/`updatedAt` dari aplikasi; uji ulang Rina 15:28 UTC. Kolom `defaultNow()` lain di `auth.schema.ts` (7) punya risiko sama bila diisi tanpa tanggal dari aplikasi: dicatat untuk Oki | 2026-11-30, `fix/ph-undang-claim-accepted` |
| PH-UNDANG-F8 | 4 | Unggah file dengan peran tak dikenal: "Baris 4: unknown role: bukan_peran" (bahasa Inggris di layar Indonesia); semua kesalahan baris dari file begitu | `packages/common/src/files/invite-sheet.ts` hanya memberi teks Inggris siap pakai; `invite-dialog.tsx` menampilkannya apa adanya, sedangkan Tempel massal sudah memakai kunci `invite.rowError.*` | Selesai: parser memberi `code` + `value` (pesan Inggris tetap untuk log/test); dialog menerjemahkan lewat `invite.rowError.*` (5 kunci baru, 2 dipakai ulang). Uji ulang: "Baris 4: peran "bukan_peran" tidak dikenal" | 2026-12-01, ERP-0234 |
| PH-UNDANG-F5 | 3 | Label Nama bertulisan "(Opsional)" padahal Kirim menolak nama kosong ("Nama wajib diisi") dan kontrak backend mewajibkannya | `invite-dialog.tsx` `FieldLabel htmlFor='invite-name' optional` | Selesai: tanda opsional dihapus | 2026-11-30, `fix/erp-0212-owner-invite` |

## Putaran browser 2026-11-30

- Lingkungan: lokal, `apps/backend` (port 3001) + `apps/web-admin` (port 5173) yang sudah berjalan, database `ims_erp_local` (57 migrasi, termasuk `20261130004025_erp0211_…`). Browser: pane bawaan Claude. Bahasa UI `id`.
- Akun: `hr_seed` (SDM), `aqim_seed` (Pemilik), dari seeder `organization-members.seeder.ts`.

| Langkah | Yang terlihat | Status |
|---|---|---|
| 1 | SDM: menu Administrasi → Pengguna tidak ada; membuka `/admin/users` langsung dialihkan ke `/` + toast "Anda tidak memiliki akses ke halaman tersebut."; `POST /admin/invitations` → 403. Tidak ada tombol Undang sama sekali (lebih ketat dari yang diminta) | ✅ Valid |
| 2 | Aqim: `/admin/users` dialihkan ke `/` dengan toast yang sama; `POST /admin/invitations` → 403 "Global administrator role required". Dialog Undang tidak bisa dibuka | ❌ Tidak valid → F2 |
| 3–7, 9 | Tidak bisa dijalankan dengan akun Pemilik (F2). Belum diuji dengan akun platform `admin` (kata sandinya hanya ada di `.env`, tidak dipakai oleh AI) | ⛔ Terblokir |

Catatan sampingan (di luar PH-UNDANG): pesan 403 `/admin/invitations` tetap berbahasa Inggris walau UI `id`, sedangkan `POST /organizations` sudah "Peran administrator global diperlukan".

**Catatan:** PH-UNDANG-F1 bukan bug yang ditemukan, melainkan langkah UAT yang
belum dijalankan. File ini sengaja tidak menandainya ✅ agar tidak mengklaim
verifikasi yang tidak ada. Setelah lulus, langkah 4 di [`M12-2.md`](M12-2.md)
juga bisa diuji.

## Putaran browser 2026-11-30 (2, setelah ERP-0212)

- Lingkungan sama dengan putaran 1; backend (mode `--watch`) dan web-admin (HMR) memuat kode branch `fix/erp-0212-owner-invite`.

| Langkah | Yang terlihat | Status |
|---|---|---|
| 1 | Tetap: SDM tidak punya menu Pengguna; test otomatis menolak SDM di kelima rute undangan (403) | ✅ |
| 2 | Aqim membuka Pengguna (menu Administrasi → Pengguna), tombol "Undang pengguna"; dialog tanpa isian Organisasi + catatan "Semua yang Anda undang otomatis masuk ke perusahaan ini…"; kirim `uat.budi@contoh.test`, Penjualan → toast "Undangan terkirim"; `auth.user_invitations`: `type=org`, organisasi tunggal, `org_role=member,sales`, `pending`. Daftar peran tidak menawarkan Pemilik. Klaim dari email tidak diuji | ✅ |
| 3 | Kirim kosong → "Email wajib diisi"; email saja → "Nama wajib diisi"; email + nama tanpa peran → "Pilih minimal satu peran", tidak ada request | ✅ |
| 4 | Tempel massal, placeholder `email@perusahaan.com, Budi Santoso, sales|warehouse`, teks bantuan format `email, nama, peran`. `budi3, sales` + `sari3` tanpa peran bawaan → "1 terkirim, 1 gagal", dialog tetap terbuka dengan "Row 2: choose at least one role" (setelah F4). Ulang `sari3` dengan peran bawaan Gudang → "1 undangan terkirim", `member,warehouse`, organisasi tunggal | ✅ |
| 5 | Hapus → dialog "Hapus undangan ini?" dengan email; Esc → tetap tertunda; Hapus di dialog → toast "Undangan dihapus", baris hilang | ✅ |
| 6 | Batal → dialog "Batalkan undangan ini?"; tombol Batal di dialog → tetap `pending`; "Batalkan undangan" → toast "Undangan dibatalkan", status `cancelled`, panel kosong | ✅ |
| 7 | `marketing_seed`: Nonaktifkan → dialog "Nonaktifkan pengguna ini?" dengan email; Batal → tetap Aktif; konfirmasi → toast "Pengguna dinonaktifkan", status Dinonaktifkan (setelah F3; sebelumnya 500). Akun dipulihkan lagi lewat Pulihkan | ✅ |
| 9 | Badge "tertunda" ber-tooltip "Menunggu penerima membuka tautan. Langkah berikutnya: …"; keadaan kosong "Tidak ada undangan tertunda. Pakai tombol "Undang pengguna"…"; tidak ada kunci mentah di halaman (`id`) | ✅ (`id`) |

Data uji dibersihkan: undangan `uat.*` dihapus lewat Hapus (soft delete), `uat.sari@contoh.test` tercatat `cancelled`, `marketing_seed` dipulihkan.
Catatan sampingan (di luar tugas): pesan galat baris massal ("Row 2: choose at least one role") masih berbahasa Inggris di UI `id`; kolom Kedaluwarsa menampilkan "(4h lagi)" untuk undangan yang berlaku 3 hari.

## Lanjutan 2026-11-30 (ERP-0212, tiga poin terbuka)

| Hal | Yang terlihat | Status |
|---|---|---|
| Daftar Pengguna per organisasi | Pemilik: `GET /admin/users` dipaku ke organisasi terpilih (filter `organizationId` dari query diabaikan). Filter organisasi di repository sebelumnya tidak bekerja (LEFT JOIN tidak pernah membuang baris); kini berisi anggota organisasi + pengguna tertunda yang punya undangan `pending` ke organisasi itu. Uji: 42 baris, pengguna dari undangan yang dibatalkan (`uat.sari@contoh.test`) tidak tampil, undangan tertunda baru (`uat.pending@contoh.test`) tampil | ✅ |
| Aksi akun di luar organisasi / akun admin aplikasi | Nonaktifkan/pulihkan/hapus/ubah peran oleh Pemilik: pengguna bukan anggota organisasi → 404; akun admin aplikasi (`admin@local.com`) → 403 "Hanya administrator aplikasi yang dapat mengubah akun administrator aplikasi"; baris admin aplikasi tanpa tombol aksi untuk Pemilik | ✅ |
| Teks yang belum diterjemahkan | Galat baris Tempel massal kini bahasa UI ("Baris 1: peran "boss" tidak dikenal", "Baris 2: "bukan-email" tidak berisi email yang sah", "Baris 3: pilih minimal satu peran"); penolakan guard (mis. 403 undangan untuk SDM) memakai bahasa permintaan ("Anda tidak memiliki hak untuk tindakan ini") | ✅ |

Undangan uji `uat.pending@contoh.test` dihapus lagi.


## Putaran 2026-11-30 (3, setelah P7-7: Mailpit)

- Lingkungan: lokal, backend :3001 dan web-admin :5173 (`turbo dev`), database dev, Mailpit dev (:8025). Akun Pemilik `aqim_seed`.

| Langkah | Yang terlihat | Status |
|---|---|---|
| 2 | Dialog Undang: tanpa isian Organisasi, catatan "otomatis masuk ke perusahaan ini". Undangan `uat-phundang-sari@example.test` (Penjualan) dikirim lewat endpoint dialog (`POST /admin/invitations`; isian dialog tidak terjangkau otomasi). Email "You are invited to join Entragate" masuk Mailpit; tautannya membuka "Siapkan akun Anda — Hai Sari UAT Undang". Formulir klaim dikirim lewat endpoint yang sama dengan tombol **Buat akun** (pemilih tanggal lahir tidak bisa dioperasikan otomasi) → 200, `next: /profile/complete`. Sari: Aktif, Entragate (Penjualan), keanggotaan `member,sales` di organisasi tunggal | ❌ → F6, F7 |
| 2 (ulang) | Setelah F6/F7: Rina (`uat-phundang-rina@example.test`, Gudang) undang → email → klaim → `accepted`, `claimed_at` terisi; tidak tampil di "Undangan tertunda"; Dibuat dan Bergabung 11/30; tautan yang sama dipakai lagi → 422 | ✅ |
| 4 | File CSV (`email,name,organizationSlug,role,employmentType`) dibaca dengan `parseInviteSheet` (fungsi yang dipakai dialog): baris dengan `organizationSlug` sembarang lolos, peran `bukan_peran` → "unknown role", `temporary` → "unknown employmentType" (nilai yang benar `contract`). Dua baris sah dikirim ke endpoint massal → keduanya organisasi tunggal (`member,sales`, `member,warehouse,technician`), `organizationSlug` diabaikan | ✅ logika; klik unggah di browser menunggu uji manual |
| 9 | Bahasa `en` (dipilih di halaman login): "Users", "Invite users", "Pending invitations", "Single-use links, valid for 3 days…", badge "pending", "(3d left)", "No memberships"; tidak ada kunci mentah | ✅ |

Data uji: Sari dan Rina tetap sebagai pengguna aktif uji; undangan Sari (diklaim sebelum F6) ditandai `accepted` langsung di database dev; undangan file `uat-phundang-file1/2` dan `uat-l12-budi` masih tertunda.
Catatan sampingan (di luar tugas): isi email undangan berbahasa Inggris dan menulis peran mentah "member,technician"; respons `POST /admin/invitations` memuat `tokenHash` (hash, bukan token, tetapi tidak perlu dikirim ke klien).

## Putaran 2026-12-01 (4, penutupan, ERP-0234)

- Lingkungan: lokal, `main` `5fe83841` + branch `fix/erp-0234-ph-undang-sheet-errors`, backend :3001, web-admin :5173, database dev PostGIS (:15432), Mailpit (:8025). Browser: Chromium otomatis (Playwright), UI `id`. Akun Pemilik `aqim_seed`.

| Langkah | Yang terlihat | Status |
|---|---|---|
| 4 | Pengguna → Undang pengguna → Unggah file → `ph-undang-uat-2.csv` (kolom `organizationSlug` berisi "slug-asal-apa-saja"): teks bantuan menyebut kolom dan bahwa `organizationSlug` diabaikan; "2 baris siap dikirim"; baris 4 ditolak. Kirim undangan → `POST /admin/invitations` 201; Mailpit menerima 2 email (`uat-phundang-file4`, `uat-phundang-file5`) | ✅ |
| 4 (F8) | Pesan baris 4 mula-mula "unknown role: bukan_peran" (Inggris); setelah perbaikan "Baris 4: peran "bukan_peran" tidak dikenal" | ✅ setelah F8 |

Data uji: undangan `uat-phundang-file4` (Penjualan) dan `uat-phundang-file5` (Gudang + Teknisi, kontrak) tertunda di database dev.

Catatan (di luar tugas, tidak diubah): email undangan masih berbahasa Inggris dan menulis kedaluwarsa dalam UTC, karena semua email memakai bahasa bawaan `en` (`DEFAULT_LANGUAGE`); test `packages/common` tidak ikut `bun run test` di root, sehingga test parser yang usang (`freelance` dianggap tidak dikenal sejak B-45) tidak ketahuan; test itu diperbaiki di sini.
