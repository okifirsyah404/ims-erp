# UAT PH-IMPOR Impor data awal, modul Oki

- Tugas: PH-IMPOR (peta kode: [peta-kode-oki.md#ph-impor](../peta-kode-oki.md#ph-impor-impor-data-awal-modul-oki-tinggi-l-12-nm-1-nm-2)) · bagian Dafrin: L-12-D (ERP-0216, #219)
- Keputusan: L-12, NM-1, NM-2
- Penulis kode: Dafrin (dibantu AI), mengerjakan tugas Oki
- Dipecah 2 PR (keputusan Dafrin 2026-12-01): **PR 1 Keuangan** (ERP-0239, branch `feat/erp-0239-ph-impor-finance`): daftar akun, saldo awal per akun, piutang/utang awal ke Excel; **PR 2 Aset** (menyusul).
- Lingkungan: lokal (backend :3001, web-admin :5173), database dev PostGIS (:15432)
- Tanggal uji: 2026-12-01

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ✅ Valid (PR 1) |
| 2 | ✅ Valid (PR 1) |
| 3 | ✅ Valid (PR 1, tambahan: saldo awal) |
| 4 | ✅ Valid (PR 1, tambahan: templat piutang/utang awal Excel) |
| 5 | ⏳ PR 2 (impor aset) |

**Hasil akhir:** PR 1 Valid semua, tanpa temuan perbaikan. Langkah aset
menyusul di PR 2.

**Keputusan Gate 2 (dijawab Dafrin 2026-12-01):**
1. Dipecah 2 PR (Keuangan, lalu aset).
2. Impor daftar akun: kode yang **sudah ada ditolak** sebagai kesalahan baris
   (semua-atau-tidak), jadi akun inti yang dipakai aturan posting tidak
   tertimpa.
3. Impor saldo awal: **mengganti baris draf** yang belum diposting; ditolak
   bila batch saldo awal sudah diposting (sama dengan impor piutang/utang).
4. Impor aset: kapitalisasi lewat **run penyusutan bulanan** (M06-14), tanpa
   jurnal saat impor.

Browser: Chromium otomatis (Playwright, file `.xlsx` diisi lewat input file
asli), UI `id`. Akun Pemilik `aqim_seed`.

## Langkah

### 1. Unggah templat akun dengan satu baris salah → tidak ada yang masuk
**Akun:** Pemilik - `aqim_seed`
**Menu:** Keuangan → Daftar akun → Impor
**Isi dengan:** 3 baris: 6-9900 (induk), 6-9901 (anak 6-9900), 1-1100 (sudah ada)
**Klik:** Impor
**Harus terlihat:** "Tidak ada yang diimpor"; kesalahan menyebut barisnya; tidak ada akun tersimpan.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| "Tidak ada yang diimpor. Perbaiki baris berikut lalu coba lagi: Baris 4: kode ini sudah dipakai (1-1100)"; pencarian "UAT Impor" → 0 akun | Sama | Tombol Impor tampil di samping Tambah akun bagi pemegang `chart_of_account.create` |

### 2. Perbaiki → semua masuk
**Isi dengan:** 6-9900 (induk, tidak dapat diposting), 6-9901 dan 6-9902 (anak)
**Harus terlihat:** dialog tertutup, ketiga akun tersimpan dengan induk dan tingkatnya.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| 6-9900 tingkat 1, 6-9901 dan 6-9902 tingkat 2 (induk dari baris di atasnya); saldo normal debit (beban) | Sama | Log Audit: `chart_of_account.created` per akun, `source: import` |

### 3. Impor saldo awal per akun (tambahan)
**Menu:** Keuangan → Saldo awal → tanggal + Impor
**Isi dengan:** salah dulu (1-1100 akun induk; nominal "abc"), lalu benar: 1-1110 Kas Kecil debit 25.000.000, 3-1000 Modal Disetor kredit 25.000.000
**Harus terlihat:** salah → ditolak per baris; benar → dua baris draf menggantikan draf lama.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Salah: "Baris 2: akun ini tidak bisa diberi saldo (akun induk atau nonaktif) (1-1100) · Baris 3: nominal tidak valid (abc / )"; benar: draf 2026-12-01 debit Rp 25.000.000 (Kas awal UAT) dan kredit Rp 25.000.000 (Modal UAT) | Sama | Posting batch tetap lewat tombol halaman (cek seimbang) |

### 4. Templat piutang/utang awal berformat Excel (tambahan)
**Menu:** Keuangan → Saldo awal → kartu Piutang/Utang → Template
**Harus terlihat:** unduhan `.xlsx`; impor menerima `.xlsx` dan `.csv`.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| `GET …/subledger/template?ledger=ar` → 200 `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`; tombol "Impor Excel/CSV" | Sama | Aturan baris piutang/utang tidak berubah (test ERP-0142 tetap lulus) |

### 5. Impor aset (PR 2)
⏳ Menyusul.

## Daftar perbaikan
| ID | Langkah | Temuan | Sebab (file:baris) | Status | Ditutup (tanggal, commit) |
|---|---|---|---|---|---|
| - | - | Tidak ada | - | - | - |

## Catatan

- Indeks unik `opening_balances_account_date_uq` (akun, tanggal) ikut
  menghitung baris yang sudah dihapus lunak. Impor memakai upsert pada kunci
  itu sehingga tidak bentrok. Jalur manual "hapus baris lalu tambah akun
  yang sama pada tanggal yang sama" masih bisa bentrok (temuan lama, di luar
  tugas ini).
- Data uji tertinggal di database dev: akun 6-9900, 6-9901, 6-9902; draf saldo
  awal 2026-12-01 (Kas Kecil dan Modal Disetor).
