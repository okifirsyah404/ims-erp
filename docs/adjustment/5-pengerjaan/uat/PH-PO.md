# UAT PH-PO Halaman Pesanan Pembelian: harga beli terakhir dan konfirmasi

- Tugas: PH-PO (peta kode: [peta-kode-dafrin.md#ph-po](../peta-kode-dafrin.md#ph-po-halaman-pesanan-pembelian-harga-beli-terakhir-dan-konfirmasi-tinggi-fu6-k6)) · backlog ERP-0205
- Keputusan: FU6, K6, RF-23, RF-24, K1 (P7-3)
- Penulis kode: Dafrin (dibantu AI) · Branch: `feat/ph-po-harga-beli-terakhir` (dari `main` `d3cd6c7c`) · Commit uji: belum di-commit
- Lingkungan: lokal (`turbo dev` backend :3001 + web-admin :5173), database dev Docker (:15432)
- Tanggal uji: 2026-11-29

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ✅ Valid |
| 2 | ✅ Valid |
| 3 | ✅ Valid |
| 4 | ✅ Valid |

**Hasil akhir:** Semua langkah Valid, tanpa temuan perbaikan.

## Langkah

### 1. PO baru, pilih barang yang pernah dibeli → harga terisi harga PO terakhir
**Akun:** Pemilik - `aqim_seed`
**Menu:** Pengadaan → Pesanan Pembelian → **Purchase order baru** → Tambah barang dari inventaris "power"
**Harus terlihat:**
- Pilihan barang menampilkan harga beli master `12V power supply module` Rp 1.500.
- Setelah dipilih, **Harga satuan Rp 100.000** (harga PO terakhir) dengan keterangan "Harga beli terakhir Rp 100.000 (PO/DEV-HIT/HW/1126/006, 29 November 2026)."
- Barang yang belum pernah dibeli tetap memakai harga beli master, tanpa keterangan.
**Uji salah:**
- `GET /procurement/purchase-orders/last-prices` sebagai Penjualan (tanpa `purchase_order:create`) → 403.
- `productIds` bukan id → 400.
- PO draf dan PO batal tidak dihitung (unit test).

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Sesuai | Sama | API: catu daya → PO/DEV-HIT/HW/1126/006 Rp 100.000; kabel CAT6 (belum pernah dibeli) tidak ada |

### 2. Ubah harga 30% lebih tinggi → peringatan kuning menyebut harga terakhir
**Isi dengan:** Harga satuan Rp 130.000
**Harus terlihat:** kotak kuning "Berbeda lebih dari 20% dari harga beli terakhir Rp 100.000 (PO/DEV-HIT/HW/1126/006, 29 November 2026). Periksa penawaran pemasok."; harga tetap boleh disimpan.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Sesuai | Sama | |

### 3. Setujui dan Ajukan → dialog konfirmasi
**Menu:** PO berstatus Menunggu persetujuan (dibuat `purchasing_seed`) → **Setujui**
**Harus terlihat:**
- Dialog "Setujui PO?" dengan teks "Setelah disetujui, PO tidak bisa diubah dan langsung muncul di Penerimaan Barang."; Batal menutup tanpa perubahan.
- PO buatan sendiri tetap memakai dialog K1 dari P7-3.
- **Ajukan untuk disetujui** pada draf → dialog "Ajukan PO untuk disetujui?" ("Setelah diajukan, PO tidak bisa diubah kecuali ditolak."); dicek lewat kode, pola yang sama dengan Setujui.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Sesuai | Sama | Dialog dibatalkan agar PO uji lama tidak berubah |

### 4. Batalkan wajib alasan dan ditolak bila sudah ada penerimaan; pesan nomor (K6); test
**Harus terlihat:**
- **Batalkan order** membuka dialog alasan wajib; PO yang sudah punya penerimaan ditolak (sudah ada sebelum tugas ini).
- Pesan nomor terlalu panjang sudah dari P7-5 (K6).
- `procurement.service.test.ts` 16 lulus (3 baru: harga terakhir dari PO terbaru yang disetujui ke atas, tanpa riwayat → kosong, daftar id di query); root test 8/8; lint 0 error; tsc backend dan web-admin bersih; `validate-dbml` OK (tanpa perubahan skema); seeder `purchase-order-demo.seeder.ts` dua kali → 0 baris kedua kali.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Sesuai | Sama | |

## Catatan

- **Gate 1 / Gate 2:**
  - Tanpa perubahan skema. `docs/database/` ditinjau (`procurement.purchase_orders`, `purchase_order_items`) dan tidak berubah.
  - "Harga beli terakhir" = harga satuan baris pada PO terbaru (menurut tanggal order) yang sudah disetujui atau lebih jauh (dikirim, diterima sebagian/penuh, ditutup); draf, diajukan, dan batal tidak dihitung.
  - Hak akses cukup `purchase_order:create`: pembuat PO sudah melihat harga beli di setiap PO, jadi `product:read_cost` tidak ditambahkan (diputuskan saat desain sesuai catatan peta).
- **Data seeder (A-10):** `purchase-order-demo.seeder.ts` (baru): PO disetujui `DEMO/PO/PHPO/0001` (pemasok HIT, `CMP-PSU-12V` 10 × Rp 2.000, 10 hari lalu), supaya DB baru punya harga beli terakhir. Di DB dev ada PO yang lebih baru (Rp 100.000), sehingga itulah yang dipakai.
- **Tambahan di luar daftar file:**
  - backend: `contracts/procurement.repository.interface.ts` (`lastUnitPrices`, `TLastPurchasePrice`), `contracts/purchase-order.contract.ts` (`lastPurchasePricesQuerySchema`), seeder index;
  - `role-permission.md` dibuat ulang (824 rute).

## Daftar perbaikan
| ID | Langkah | Temuan | Sebab (file:baris) | Status | Ditutup (tanggal, commit) |
|---|---|---|---|---|---|
| — | — | Tidak ada | — | — | — |
