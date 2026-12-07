# UAT ERP-0314 WA-7-2 Detail gudang (barang, nilai barang, tab unit)

- Tugas: WA-7-2 Warehouse detail, bagian 1 dan 3,
  `docs/adjustment/spec/web-admin-adjustment.md` · backlog ERP-0314 ·
  rencana `rencana-gudang-inventaris.md` fase W5 (bagian 2 dan 4 di W4,
  ERP-0313)
- Penulis kode: AI · Branch: `fix/adjustment-warehouse-inventory`
- Lingkungan: lokal, kode worktree branch ini (web-admin :5175, backend
  :3021) pada DB sekali pakai `ims_erp_w5_uat` (migrate + seed dari branch
  ini; DB dev `ims_erp_main` belum punya migrasi ERP-0315+)
- Penguji: AI (browser OpenCode), login admin aplikasi oleh owner
- Tanggal uji: 2026-12-07

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ✅ Valid (setelah ERP-0314-F2, F4) |
| 2 | ⬜ Belum diuji (butuh akun tanpa `product:read_cost`) |
| 3 | ✅ Valid |
| 4 | ✅ Valid (data dan kolom; interaksi filter/urut/paginasi tidak dicoba) |
| 5 | ✅ Valid (data dan kolom; interaksi tidak dicoba) |
| 6 | ✅ Valid |
| 7 | ⬜ Sebagian: tabel rak dan tombol `+` terlihat; dialog tidak dibuka |
| 8 | ⬜ Belum diuji |

**Hasil akhir:** sebagian. Langkah 1, 3–6 Valid; 7 sebagian; 2 dan 8 belum
diuji. Temuan F1–F4 sudah diperbaiki dan diuji ulang di browser.

**Cek awal:** backend: `GET /products` dan `GET /inventory/components` tidak
lagi menerima `warehouseId` dan tidak lagi mengirim `quantityOnHand`
(katalog tidak punya gudang; unit gudang dibaca dari `GET /products/units`
dan `GET /inventory/component-units`). `GET /inventory/materials?warehouseId=`
tetap ada. Web-admin: halaman detail gudang; `warehouse-item-table.tsx`
dihapus.

## Langkah

### 1. Kartu statistik
**Menu:** Inventaris → Gudang → buka satu gudang (admin aplikasi)
**Harus terlihat:** tanpa judul seksi, baris pertama kartu jumlah: Unit
produk, Unit komponen, Bahan, Peralatan, Penyimpanan (angka sama dengan
kartu di daftar gudang). Baris kedua kartu nilai (ERP-0314-F4): **Nilai
total**, Nilai produk, Nilai komponen, Nilai bahan, Nilai aset & peralatan,
format `Rp` tanpa ",00" untuk rupiah bulat, tidak terpotong. Nilai total =
produk + komponen + bahan + aset & peralatan (nilai buku).

- [x] ✅ Valid  - [ ] ❌ Tidak valid

Bukti: GLOBAL-MAIN total Rp 7.650.000 = 3.600.000 + 300.000 + 3.750.000 + 0;
WH-MAIN total Rp 17.150.000 = aset & peralatan Rp 17.150.000.

### 2. Nilai barang tanpa izin biaya
**Menu:** login sebagai pengguna dengan `stock:read` tetapi tanpa
`product:read_cost` → detail gudang
**Harus terlihat:** baris kartu nilai **tidak** tampil (bukan kartu kosong
atau nol); kartu jumlah tetap.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 3. Judul seksi dan tab
**Menu:** detail gudang, gulir ke bawah kartu alamat
**Harus terlihat:** judul "Barang dan penyimpanan gudang" dengan deskripsi;
tab selebar halaman dengan ikon: Unit produk (kotak), Unit komponen (chip),
Bahan (lapisan), Penyimpanan (arsip). Tidak ada tab Nilai atau Organisasi.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

### 4. Tab Unit produk
**Klik:** tab **Unit produk**
**Harus terlihat:** satu baris per unit yang disimpan di gudang ini: nomor
seri, barang (sampul, nama, SKU), rak, status, tanggal pengadaan, akhir
garansi pemasok, biaya unit (dengan izin biaya). Tidak ada kolom/filter
gudang. Status default "Di stok"; filter kategori dan rak, pencarian,
urutan dan paginasi bekerja. Gudang tanpa unit: kotak kosong.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

### 5. Tab Unit komponen
**Klik:** tab **Unit komponen**
**Harus terlihat:** sama seperti langkah 4 untuk unit komponen gudang ini.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

### 6. Tab Bahan
**Klik:** tab **Bahan**
**Harus terlihat:** saldo bahan gudang ini: bahan (nama, SKU), rak, di
tangan, dipesan, rusak, tersedia, satuan; biaya rata-rata dan nilai total
dengan izin biaya. Tidak ada kolom/filter gudang.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

### 7. Tab Penyimpanan
**Klik:** tab **Penyimpanan** → **Tambah penyimpanan**
**Harus terlihat:** tombol berikon `+`; dialog, ubah dan arsip rak bekerja
seperti sebelumnya; tombol nonaktif bila gudang tidak aktif.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 8. Status daftar tersimpan
**Klik:** di tab Unit produk ubah filter status dan halaman → buka halaman
lain → kembali ke detail gudang
**Harus terlihat:** filter dan halaman tab itu tetap; daftar unit di halaman
Stok tidak ikut berubah (kunci daftar `warehouse.productUnits` terpisah
dari `stock.productUnits`).

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

## Temuan

- **ERP-0314-F1** (daftar gudang, di luar langkah): label jumlah di kartu
  daftar gudang saling tumpang-tindih (5 kolom dalam kartu sempit; makin parah
  dengan label "Product units"). Perbaikan: satu baris label–angka per jumlah
  (`warehouse-list.tsx`), skeleton menyesuaikan. Diuji ulang: rapi.
- **ERP-0314-F2** (langkah 1): total nilai barang terpotong ("Rp 7.650.00(")
  di kartu selebar satu kolom. Perbaikan: kartu nilai sendiri per jenis, rupiah
  bulat tanpa ",00", angka boleh turun baris. Diuji ulang: utuh.
- **ERP-0314-F3** (di luar langkah): breadcrumb detail gudang
  "Warehouses › Warehouses". Perbaikan: `breadcrumb.warehouseDetail`
  ("Detail"/"Rincian"). Diuji ulang: "Home › Warehouses › Detail".
- **ERP-0314-F4** (permintaan owner saat uji, 2026-12-07): nilai barang
  dipecah menjadi kartu Nilai total, Nilai produk, Nilai komponen, Nilai bahan
  dan Nilai aset & peralatan. Backend: `GET /stock/valuation` per gudang
  menambah `assets` dan `assetsValue` (nilai buku `inventory.items` semua
  jenis di gudang itu; tidak masuk `totalValue`/`grandTotal` karena aset
  tetap bukan persediaan). Diuji ulang: kartu tampil, WH-MAIN Rp 17.150.000.
- **ERP-0314-F5** (permintaan owner, 2026-12-07): peta harus selebar penuh,
  di kartu alamat detail gudang dan di dalam dialog. Perbaikan: pemilih
  alamat `@ims-erp/map` menumpuk field lalu peta selebar wadah; kartu alamat
  menampilkan baris alamat lalu peta selebar kartu (tinggi 22rem). Diuji ulang:
  peta dialog 734px dari konten 736px; peta kartu 759px dalam kartu 793px.
- **ERP-0314-F6** (ditemukan saat uji F5): latitude/longitude tidak bisa
  diketik; mengisi latitude saat longitude kosong mengosongkan keduanya, jadi
  titik hanya bisa dipasang lewat klik peta. Perbaikan: teks input disimpan
  sendiri, titik ditetapkan saat kedua angka valid, klik/geser peta menulis
  ulang teksnya. Diuji ulang: ketik 3.0712 / 97.4471 → pin muncul, simpan,
  peta read-only tampil dengan pin.
- **ERP-0314-F7** (keputusan owner, 2026-12-07): kartu jumlah "Peralatan" kini
  "Aset & peralatan" dan menghitung semua jenis item hidup di gudang itu,
  sama dengan cakupan nilai aset & peralatan.
