# UAT M12-SISA Undangan, pesan masuk dan Log Audit (M12-10, M12-11, M12-12)

- Tugas: M12-SISA (peta kode: [peta-kode-oki.md#m12-sisa](../peta-kode-oki.md#m12-sisa-undangan-pesan-masuk-dan-log-audit-sedang-m12-10-m12-11-m12-12)) · backlog ERP-0232
- Keputusan: UAT M12 (M12-10, M12-11, M12-12); AGENTS.md i18n
- Penulis kode: Dafrin (dibantu AI), mengerjakan tugas Oki · Branch: `feat/erp-0232-m12-sisa`
- Lingkungan: lokal (`turbo dev` backend :3001, web-admin :5173), database dev Docker (:15432)
- Tanggal uji: 2026-12-01

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ✅ Valid |
| 2 | ✅ Valid |
| 3 | ✅ Valid |
| 4 | ✅ Valid |
| 5 | ✅ Valid |
| 6 | ✅ Valid (tambahan: hak akses) |

**Hasil akhir:** Valid semua, tanpa temuan perbaikan.

**Cek awal M12-6..M12-13 (2026-12-01):** M12-6, M12-7, M12-13 gugur
(kartu anggota, halaman Ubah anggota dan detail organisasi dihapus di
M12-2/M12-14); M12-8 sudah (undangan beberapa role, P7-4); M12-9 sudah
(OA13 di PH-UNDANG, OA14 di PH-MASUK). Label Nama di dialog undangan sudah
tanpa "opsional" (bagian M12-10, tidak diubah).

**Keputusan Gate 2 (bawaan, tanpa skema):** pilihan Tindakan berupa
combobox yang bisa dicari; daftarnya dari kunci locale `audit.actions.*`,
dijaga test backend agar sama persis dengan `AUDIT_ACTIONS` (115); jenis
sasaran memakai label bila ada, kode bila tidak; kontrak `GET /admin/audit`
tidak berubah.

Browser: Chromium otomatis (Playwright, login `aqim_seed` lewat form Masuk,
bahasa Indonesia, zona waktu Asia/Jakarta). Tangkapan layar di
`apps/web-admin/.tmp/uat-m12-sisa-*.png` (tidak di-commit).

## Langkah

### 1. Pesan nama pengguna di halaman klaim undangan (M12-10)
**Akun:** penerima undangan (tanpa sesi)
**Menu:** tautan undangan `/invite/<token>`
**Isi dengan:** nama pengguna `budi-santoso`
**Klik:** Simpan
**Harus terlihat:** "Gunakan 3-30 huruf, angka, atau garis bawah (tanpa spasi atau tanda hubung)."
**Uji salah:** pesan lama menyebut "tanda hubung" sebagai boleh, padahal Better Auth menolaknya.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Pesan persis seperti di atas | Sama | Diuji lewat test komponen `test/claim-username-message.test.tsx` (form klaim asli, bahasa Indonesia), bukan undangan sungguhan: membuat undangan di dev mengirim email lewat SMTP. Pesan Inggris ikut diselaraskan |

### 2. Nama pengguna salah saat masuk, bahasa Indonesia (M12-11)
**Akun:** tidak ada (`tidak_ada_pengguna`)
**Menu:** halaman Masuk, bahasa Indonesia
**Isi dengan:** nama pengguna `tidak_ada_pengguna`, kata sandi sembarang
**Klik:** Masuk
**Harus terlihat:** pesan galat Bahasa Indonesia.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| "Nama pengguna atau kata sandi salah" | Sama | Dulu "Invalid username or password" (bundel `id` Better Auth tidak memuat galat plugin username). Ketujuh galat plugin username ditambah `UNEXPECTED_ERROR` kini dari bundel `api` en/id |

### 3. Log Audit: cari tindakan "aset" (M12-12)
**Akun:** Pemilik - `aqim_seed`
**Menu:** Administrasi → Log Audit
**Isi dengan:** ketik `aset` di Tindakan
**Klik:** Aset dibuat
**Harus terlihat:** tindakan aset muncul berlabel Indonesia; tabel tersaring.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| 23 pilihan: "Aset diaktifkan kembali", "Aset diarsipkan", "Aset dibuat", … ; URL `?action=asset.created`; "0 entri" | Sama | Dulu filter hanya 41 tindakan (tanpa aset, stok, gudang, jurnal). Data dev belum punya baris `asset.created`, jadi tabel kosong dengan keadaan kosong yang benar |

### 4. Log Audit: filter hari ini memakai hari Jakarta (M12-12)
**Akun:** Pemilik - `aqim_seed`
**Menu:** Log Audit
**Isi dengan:** Dari = Sampai = 1 Des 2026 (kalender)
**Klik:** Terapkan
**Harus terlihat:** baris pukul 00.00–07.00 WIB hari ini ikut tampil; kolom Waktu WIB.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Permintaan `from=2026-11-30T17:00:00.000Z&to=2026-12-01T16:59:59.999Z`; 14 baris, terlama "1 Des 2026, 06.06" | Sama | 06.06 WIB = 23.06 UTC tanggal 30 Nov: dengan filter lama (`2026-12-01T00:00:00Z`) baris itu hilang. Waktu tampil WIB, tidak lagi mengikuti zona browser |

### 5. Log Audit: jenis sasaran dan rincian terbaca (M12-12)
**Akun:** Pemilik - `aqim_seed`
**Menu:** Log Audit
**Klik:** Jenis sasaran
**Harus terlihat:** pilihan dan kolom Sasaran berlabel Indonesia; Rincian berupa "Label: nilai".

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| 41 pilihan ("Semua sasaran", "Akun", "Anggota", "Aset", "Aturan posting", "Barang", …); kolom Sasaran "Ekspor receivables"; Rincian "Daftar: receivables · Baris: 2 · Saringan: asOfDate: 2026-12-01" | Sama | Id panjang dipendekkan (`organizationId: 5oN2pUOL…`); JSON lengkap tetap di tooltip baris. Panel cara pakai dan keterangan halaman diperbarui (cari tindakan, waktu WIB, semua modul) |

### 6. Hak akses (tambahan)
**Akun:** Keuangan - `bella_seed`; tanpa sesi
**Menu:** HTTP langsung
**Klik:** `GET /admin/audit`
**Harus terlihat:** Keuangan ditolak, tanpa sesi ditolak (tidak berubah).

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| 403 / 401 | Sama | Kontrak dan izin `audit_log:read` tidak berubah |

## Daftar perbaikan
| ID | Langkah | Temuan | Sebab (file:baris) | Status | Ditutup (tanggal, commit) |
|---|---|---|---|---|---|
| - | - | Tidak ada | - | - | - |

## Catatan

- Di luar tugas ini (tidak diubah): setelah banyak muat ulang halaman
  berturut-turut, cek izin `organization/has-permission` kena batas 429
  (P7-7), lalu halaman Log Audit menampilkan "Anda tidak memiliki izin"
  walau akunnya Pemilik. Terjadi saat UAT otomatis; perlu dicek apakah batas
  itu seharusnya berlaku untuk cek izin.
- M12-17 (daftar tunggu KF bagian kedua) tidak termasuk: butuh keputusan per
  butir.
