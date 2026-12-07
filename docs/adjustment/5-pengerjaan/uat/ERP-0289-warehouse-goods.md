# UAT ERP-0289 WA-7-2 Detail gudang (barang, nilai barang, tab unit)

- Tugas: WA-7-2 Warehouse detail, bagian 1 dan 3,
  `docs/adjustment/spec/web-admin-adjustment.md` · backlog ERP-0289 ·
  rencana `rencana-gudang-inventaris.md` fase W5 (bagian 2 dan 4 di W4,
  ERP-0288)
- Penulis kode: AI · Branch: `fix/adjustment-warehouse-inventory`
- Lingkungan: lokal (web-admin :5173, backend :3001)
- Penguji: -
- Tanggal uji: -

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ⬜ Belum diuji |
| 2 | ⬜ Belum diuji |
| 3 | ⬜ Belum diuji |
| 4 | ⬜ Belum diuji |
| 5 | ⬜ Belum diuji |
| 6 | ⬜ Belum diuji |
| 7 | ⬜ Belum diuji |
| 8 | ⬜ Belum diuji |

**Hasil akhir:** belum diuji. UAT browser menunggu login admin.

**Cek awal:** backend: `GET /products` dan `GET /inventory/components` tidak
lagi menerima `warehouseId` dan tidak lagi mengirim `quantityOnHand`
(katalog tidak punya gudang; unit gudang dibaca dari `GET /products/units`
dan `GET /inventory/component-units`). `GET /inventory/materials?warehouseId=`
tetap ada. Web-admin: halaman detail gudang; `warehouse-item-table.tsx`
dihapus.

## Langkah

### 1. Kartu statistik
**Menu:** Inventaris → Gudang → buka satu gudang (admin aplikasi)
**Harus terlihat:** tanpa judul seksi, kartu: Unit produk, Unit komponen,
Bahan, Peralatan, Penyimpanan (angka sama dengan kolom di daftar gudang),
lalu kartu **Nilai barang**: total Rupiah dan tiga baris (Unit produk, Unit
komponen, Bahan) dalam format `Rp`.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 2. Nilai barang tanpa izin biaya
**Menu:** login sebagai pengguna dengan `stock:read` tetapi tanpa
`product:read_cost` → detail gudang
**Harus terlihat:** kartu Nilai barang **tidak** tampil (bukan kartu kosong
atau nol); kartu lainnya tetap.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 3. Judul seksi dan tab
**Menu:** detail gudang, gulir ke bawah kartu alamat
**Harus terlihat:** judul "Barang dan penyimpanan gudang" dengan deskripsi;
tab selebar halaman dengan ikon: Unit produk (kotak), Unit komponen (chip),
Bahan (lapisan), Penyimpanan (arsip). Tidak ada tab Nilai atau Organisasi.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 4. Tab Unit produk
**Klik:** tab **Unit produk**
**Harus terlihat:** satu baris per unit yang disimpan di gudang ini: nomor
seri, barang (sampul, nama, SKU), rak, status, tanggal pengadaan, akhir
garansi pemasok, biaya unit (dengan izin biaya). Tidak ada kolom/filter
gudang. Status default "Di stok"; filter kategori dan rak, pencarian,
urutan dan paginasi bekerja. Gudang tanpa unit: kotak kosong.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 5. Tab Unit komponen
**Klik:** tab **Unit komponen**
**Harus terlihat:** sama seperti langkah 4 untuk unit komponen gudang ini.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 6. Tab Bahan
**Klik:** tab **Bahan**
**Harus terlihat:** saldo bahan gudang ini: bahan (nama, SKU), rak, di
tangan, dipesan, rusak, tersedia, satuan; biaya rata-rata dan nilai total
dengan izin biaya. Tidak ada kolom/filter gudang.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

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

Belum ada (`ERP-0289-F<n>` dicatat di sini bila langkah gagal).
