# UAT PH-SPH Halaman Penawaran (SPH)

- Tugas: PH-SPH (peta kode: [peta-kode-dafrin.md#ph-sph](../peta-kode-dafrin.md#ph-sph-halaman-penawaran-sph-tinggi-fu3-oc4-k1)) · backlog ERP-0204
- Keputusan: FU3, OC4, K1 (P7-3), TF-1
- Penulis kode: Dafrin (dibantu AI) · Branch: `feat/ph-sph-halaman-penawaran` (dari `main` `d3cd6c7c`) · Commit uji: belum di-commit
- Lingkungan: lokal (`turbo dev` backend :3001 + web-admin :5173), database dev Docker (:15432), migrasi `20261129151806_erp0204_quotation_vat_rate_reason` diterapkan
- Tanggal uji: 2026-11-29

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ✅ Valid |
| 2 | ✅ Valid |
| 3 | ✅ Valid |
| 4 | ✅ Valid |
| 5 | ✅ Valid |
| 6 | ✅ Valid |

**Hasil akhir:** Semua langkah Valid. Satu temuan kecil (pesan urutan tanggal generik) diperbaiki saat uji.

## Langkah

### 1. SPH baru: Berlaku sampai terisi Tanggal SPH + 14 hari dan wajib
**Akun:** Pemilik - `aqim_seed`
**Menu:** Penjualan → SPH → **Penawaran baru**
**Harus terlihat:**
- Tanggal penawaran 29 Nov 2026; **Berlaku sampai 13 Des 2026** terisi otomatis, bertanda wajib (*).
- Keterangan "Wajib. Terisi Tanggal SPH + 14 hari; berlaku sampai akhir hari itu (WIB). Lewat tanggal itu penawaran tampil Kedaluwarsa."
- Tanggal SPH diganti → Berlaku sampai ikut bergeser selama belum dipilih sendiri.
**Uji salah:**
- Simpan tanpa Berlaku sampai → "Berlaku sampai wajib diisi." (dicek lewat kode; otomasi browser tidak bisa mengosongkan pemilih tanggal); lewat API → 400 `validUntil: required` ("Wajib diisi.").
- Berlaku sampai sebelum Tanggal SPH → 400 `dateOrder` "Tidak boleh sebelum 2026-11-29.".

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Berlaku sampai sebelum Tanggal SPH: "Isian tidak valid." | Pesan yang menyebut Tanggal SPH | PH-SPH-F1, ditutup (kunci `dateOrder`) |

### 2. Diskon 10% pada baris Rp 1.000.000 → kolom Rp terisi 100.000
**Menu:** form Penawaran baru → **Tambah baris bebas**
**Isi dengan:** Barang "Jasa instalasi access door", Harga satuan Rp 1.000.000, Diskon dalam **%**, 10
**Harus terlihat:**
- "Dihitung dari persen: Rp 100.000"; Jumlah harga Rp 900.000; ringkasan Diskon − Rp 100.000.
- Setelah disimpan, detail menampilkan Diskon (Rp) Rp 100.000 (disimpan sebagai jumlah rupiah).
- Ganti dari % ke Rp tetap memakai diskon yang sama.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Sesuai | Sama | Pembulatan persen diuji di `quotation-helpers.test.ts` |

### 3. PPN dari master pajak; mengubah tarif membuka isian Alasan wajib
**Harus terlihat:**
- Tarif PPN 11 dengan keterangan "Tarif dari master pajak pada Tanggal SPH: 11%." (master `PPN` bertanggal).
- Tarif diubah ke 10 → muncul **Alasan tarif PPN berbeda** (wajib) dengan keterangan "Wajib bila tarif berbeda dari master pajak. Disimpan di penawaran."
- Diisi alasan → disimpan `0004/QT/DEV/XI/26`; detail menampilkan "PPN 10%" dan "Alasan tarif PPN berbeda: Fasilitas PPN proyek pemerintah (UAT PH-SPH)"; total Rp 990.000.
**Uji salah:** lewat API tarif 12% tanpa alasan → 422 "Tarif PPN di master pajak 11%. Isi alasan bila memakai tarif lain."; `GET /sales/quotations/vat-rate?date=2026-11-29` → `{ rateBps: 1100, fromMaster: true }`.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Sesuai | Sama | |

### 4. Konfirmasi Ajukan/Setujui/Tolak; Revisi
**Harus terlihat:**
- **Ajukan persetujuan** → dialog "Ajukan penawaran 0004/QT/DEV/XI/26 untuk disetujui?" ("Setelah diajukan, penawaran tidak bisa diubah kecuali ditolak atau direvisi.") → Menunggu persetujuan.
- **Setujui** oleh orang lain → dialog "Setujui penawaran …?"; oleh pembuatnya sendiri (Pemilik) → dialog K1 dari P7-3.
- **Tolak** → dialog alasan wajib (sudah ada); **Buat revisi** tersedia setelah diajukan, versi lama menjadi "Diganti revisi" (sudah ada).

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Sesuai | Sama | Setujui oleh orang lain dibuktikan lewat kode; uji browser memakai pembuat = Pemilik |

### 5. SPH lewat Berlaku sampai → Kedaluwarsa di daftar dan di dasbor
**Menu:** Penjualan → SPH; Dasbor
**Harus terlihat:**
- `DEMO/QT/PHSPH/0001` (seeder; Terkirim, Berlaku sampai 23 Nov 2026) berlabel **Kedaluwarsa** di daftar.
- Dasbor bagian Operasional: kartu **Penawaran kedaluwarsa** "Penawaran terbuka yang lewat Berlaku sampai: 1" dengan tautan `DEMO/QT/PHSPH/0001 · Budi Santoso`.
- `GET /sales/quotations?expired=true` → hanya SPH terbuka yang lewat tanggal (Deal, Batal, dan Diganti revisi tidak ikut).

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Sesuai | Sama | Kedaluwarsa tetap turunan tanggal, bukan status |

### 6. Test otomatis, skema, seeder
**Harus terlihat:** `quotation.service.test.ts` 24 lulus (baru: Berlaku sampai wajib, PPN dari master, tarif lain perlu alasan, tanpa master tarif standar); `quotation-helpers.test.ts` lulus (diskon %); test otorisasi lulus; root test 8/8; lint 0 error; tsc backend dan web-admin bersih; `validate-dbml` OK; seeder `quotation-validity-demo.seeder.ts` dua kali → 0 baris kedua kali.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Hijau | Hijau | |

## Catatan

- **Gate 1 / Gate 2:**
  - Dibaca: `docs.dbml` (`sale.quotations`, `tax.taxes`), `module-ownership.md` (sale, tax), `integrity-and-consistency.md` (status).
  - Kolom baru `sale.quotations.vat_rate_reason varchar(500)` (OC4 "pengecualian per dokumen dengan alasan").
  - `valid_until` tetap nullable di DB untuk baris lama; wajib di API.
  - Diskon % dihitung di layar dan disimpan sebagai `discount_amount`.
  - Kedaluwarsa tetap turunan (`expired` dari tanggal), bukan status.
  - Tarif PPN dari `ExportedTaxService.taxInForce(org, 'PPN', tanggal SPH)`. Metode ini sudah ada sejak B-33, jadi PH-SPH tidak perlu menunggu tugas Oki; layar master pajak tetap wilayah Oki (OC4).
  - Tanpa master untuk tanggal itu, tarif standar 11% dipakai.
- **Data seeder (A-10):** `quotation-validity-demo.seeder.ts` (baru): SPH Terkirim bertanggal 20 hari lalu, Berlaku sampai 6 hari lalu (`DEMO/QT/PHSPH/0001`). Master PPN sudah di-seed oleh `tax.seeder.ts`.
- **Tambahan di luar daftar file:**
  - backend: `docs.dbml` + `drizzle/schemas/sale.schema.ts` + migrasi ERP-0204, `sale/errors/quotation.errors.ts` (`QuotationVatReasonRequiredError`), `sale/repositories/quotation.repository.ts` (filter `expired`), `sale/controllers/quotation.controller.ts` (`GET /sales/quotations/vat-rate`), seeder index; test `test/authorization/test-app.ts` (fake facade pajak);
  - web-admin: `lib/quotation-api.ts`, `components/dashboard/dashboard-page.tsx` (kartu Penawaran kedaluwarsa);
  - locale: `dashboard.ts`, `api.ts`.
- **Data uji di DB dev:** `0004/QT/DEV/XI/26` (Menunggu persetujuan, PPN 10% dengan alasan).

## Daftar perbaikan
| ID | Langkah | Temuan | Sebab (file:baris) | Status | Ditutup (tanggal, commit) |
|---|---|---|---|---|---|
| PH-SPH-F1 | 1 | Berlaku sampai sebelum Tanggal SPH menampilkan "Isian tidak valid." | `apps/backend/src/app/sale/contracts/quotation.contract.ts` `.refine` tanpa kunci galat | Ditutup | 2026-11-29, belum di-commit (`superRefine` dengan `dateOrder` + tanggal SPH) |
