# UAT WA-2 CRM Leads

- Tugas: WA-2 (vertical ERP-0274: DB-1/DB-4 + BE-5 + WA-2)
- Keputusan: WA-2, BE-5, DB-4; session 2026-12-05
- Penulis kode: AI (OpenAgentic) · Branch: `fix/adjust-crm-leads-web-admin` · Commit uji: —
- Lingkungan: lokal, database dev (migrasi `20261205024409_erp0274_customer_first_leads` sudah diterapkan)
- Tanggal uji: —

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ⏳ belum diuji |
| 2 | ⏳ belum diuji |
| 3 | ⏳ belum diuji |
| 4 | ⏳ belum diuji |
| 5 | ⏳ belum diuji |
| 6 | ⏳ belum diuji |
| 7 | ⏳ belum diuji |
| 8 | ⏳ belum diuji |

**Hasil akhir:** Belum diuji di browser (implemented, belum verified).

## Langkah

### 1. Dialog lead 2 kolom dengan combobox pelanggan
**Akun:** Penjualan
**Menu:** CRM & Sales → Leads → New lead
**Isi dengan:** cari pelanggan yang ada, pilih
**Klik:** Simpan
**Harus terlihat:** form dua kolom (customer, needs, items), pelanggan terpilih, lead tersimpan tanpa field telepon/WhatsApp
**Uji salah:** simpan tanpa pelanggan → pesan "Pilih pelanggan sebelum menyimpan lead."

- [ ] ✅ Valid  - [ ] ❌ Tidak valid → perbaikan: WA-2-F<n>

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 2. Pelanggan baru dari dialog lead
**Akun:** Penjualan
**Menu:** CRM & Sales → Leads → New lead → New customer
**Isi dengan:** nama, email, telepon, perusahaan opsional, alamat orang/perusahaan
**Klik:** Simpan
**Harus terlihat:** pelanggan dibuat (akun dorman/undangan), kembali ke dialog lead dengan pelanggan terpilih
**Uji salah:** email kosong → tombol simpan nonaktif / pesan validasi

- [ ] ✅ Valid  - [ ] ❌ Tidak valid → perbaikan: WA-2-F<n>

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 3. Baris item produk/komponen/material
**Akun:** Penjualan
**Menu:** Leads → New lead → Items
**Isi dengan:** cari produk, jumlah, harga opsional; tambah/hapus baris
**Klik:** Simpan
**Harus terlihat:** item tersimpan dan tampil di detail lead; jenis mengikuti produk
**Uji salah:** jumlah 0 → ditolak

- [ ] ✅ Valid  - [ ] ❌ Tidak valid → perbaikan: WA-2-F<n>

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 4. Daftar dan detail menampilkan pelanggan + item
**Akun:** Penjualan / Manajer
**Menu:** CRM & Sales → Leads
**Isi dengan:** cari nama/email pelanggan
**Klik:** buka lead
**Harus terlihat:** kolom pelanggan + ringkasan item; detail menampilkan kontak dari pelanggan dan daftar item
**Uji salah:** cari email yang tidak ada → empty state "tidak ada hasil"

- [ ] ✅ Valid  - [ ] ❌ Tidak valid → perbaikan: WA-2-F<n>

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 5. Tabel, filter, dan pagination mengikuti All User Interface
**Akun:** Penjualan
**Menu:** CRM & Sales → Leads
**Isi dengan:** buka Filter → pilih status + sumber + jatuh tempo, Terapkan; ganti halaman; klik kolom untuk sort; buka detail lalu Back
**Klik:** Filter / Terapkan / nomor halaman / header kolom
**Harus terlihat:** satu tombol Filter dengan jumlah filter aktif, hasil menyempit; pagination dari meta server; sort reset ke halaman 1; kembali dari detail mempertahankan halaman, filter, dan pencarian; kolom Actions berisi tombol ikon bertooltip
**Uji salah:** buka file baru/refresh → state list tetap; tab baru → kembali default

- [ ] ✅ Valid  - [ ] ❌ Tidak valid → perbaikan: WA-2-F<n>

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 6. Impor `.xlsx`/`.csv`
**Akun:** Penjualan
**Menu:** Leads → Import
**Isi dengan:** unduh templat, isi 2 baris leadRef sama (2 item) + 1 lead lain, unggah
**Klik:** Import
**Harus terlihat:** jumlah lead diimpor; lead + item muncul
**Uji salah:** email kosong / produk tidak dikenal → file ditolak, daftar galat per baris

- [ ] ✅ Valid  - [ ] ❌ Tidak valid → perbaikan: WA-2-F<n>

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 7. Konversi tanpa membuat pelanggan
**Akun:** Penjualan
**Menu:** detail lead → Tandai menang
**Klik:** konfirmasi
**Harus terlihat:** status `won`, pelanggan yang sama tetap ada, tidak ada pelanggan baru
**Uji salah:** konversi dua kali → 409/ pesan sudah dikonversi

- [ ] ✅ Valid  - [ ] ❌ Tidak valid → perbaikan: WA-2-F<n>

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

### 8. Hak akses
**Akun:** Gudang (tanpa `lead:read`) dan Penjualan
**Menu:** `/crm/leads`
**Klik:** buka daftar / buat
**Harus terlihat:** Gudang ditolak; Penjualan hanya melihat lead miliknya, Manajer semua
**Uji salah:** panggil API langsung tanpa izin → 403

- [ ] ✅ Valid  - [ ] ❌ Tidak valid → perbaikan: WA-2-F<n>

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| | | |

## Daftar perbaikan
| ID | Langkah | Temuan | Sebab (file:baris) | Status | Ditutup (tanggal, commit) |
|---|---|---|---|---|---|
| | | | | | |

## Catatan
- Skema lama (lead dengan identitas inline) diarsipkan oleh migrasi; skrip
  backfill email pelanggan legacy belum ditulis (BE-5 sisa).
- Kolom alamat pada templat impor belum diaktifkan; alamat pelanggan dibuat
  lewat dialog pelanggan.
