# UAT ERP-0297 BE-8-2 / WA-8-7..8-9 Stok per unit, saldo material, nilai persediaan

- Tugas: BE-8-2 Warehouse units and goods value
  (`docs/adjustment/spec/backend-adjustment.md`), WA-8-7 Stock, WA-8-8 Stock
  receive, WA-8-9 Stock issue (`docs/adjustment/spec/web-admin-adjustment.md`)
  · backlog ERP-0297 · rencana `rencana-gudang-inventaris.md` fase I8
- Penulis kode: AI (subagen) · Branch: `fix/adjustment-warehouse-inventory`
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
| 9 | ⬜ Belum diuji |
| 10 | ⬜ Belum diuji |
| 11 | ⬜ Belum diuji |

**Hasil akhir:** belum diuji.

**Cek awal:** tidak ada perubahan skema dan tidak ada migrasi baru. Rute
halaman tetap `/inventory/stock` (pindah ke `/inventory/stock/list` ikut
tugas Side Nav). Halaman detail unit (WA-5-4 / WA-8-14) belum ada, jadi klik
baris unit membuka detail model. Tabel bersama dipakai juga oleh detail
gudang di fase W5.

## Langkah

### 1. Tab halaman Stok
**Menu:** Inventaris → Stok barang
**Harus terlihat:** judul "Stok barang"; tiga tab selebar halaman dengan ikon:
**Unit produk** (kotak), **Unit komponen** (chip), **Material** (lapisan).
Tidak ada tombol "Nilai persediaan". Tombol header: Pergerakan, Sesuaikan
stok (link), **Keluarkan stok** (ikon kotak minus, perlu `stock.issue`),
**Terima stok** (ikon kotak plus, perlu `stock.receive`). Pindah tab lalu
muat ulang halaman: tab aktif tetap.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 2. Tab Unit produk (satu baris per unit)
**Menu:** tab Unit produk
**Harus terlihat:** satu baris per unit (tidak ada kolom jumlah): nomor
seri, barang (foto, nama, SKU), gudang, penyimpanan, status (default
"Siap"), tanggal pengadaan, garansi pemasok sampai, dan untuk pemegang
`product.read_cost` kolom harga pokok unit dalam Rupiah. Filter: cari
(nomor seri / nama / SKU), status, gudang, penyimpanan (setelah gudang
dipilih), kategori. Urut per nomor seri, barang, tanggal pengadaan. Klik
baris membuka detail produk.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 3. Tab Unit komponen
**Menu:** tab Unit komponen
**Harus terlihat:** sama seperti langkah 2 untuk unit komponen; filter status
juga punya "Terpasang di produk"; klik baris membuka detail komponen.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 4. Tab Material (saldo)
**Menu:** tab Material
**Harus terlihat:** hanya material (tidak ada produk/komponen): material,
gudang, penyimpanan (nama), fisik, direservasi, rusak, bisa dipakai, dan
dengan `product.read_cost` HPP rata-rata dan nilai. Cari SKU/nama material,
filter gudang, "Hanya yang ada stok". Tombol "Hitung ulang dari buku besar"
di bawah tabel (perlu `stock_adjustment.post`).

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 5. Tanpa izin harga pokok
**Menu:** login sebagai peran dengan `stock.read` tanpa `product.read_cost`
**Harus terlihat:** kolom harga pokok unit, HPP rata-rata dan nilai tidak
tampil; di respons API (`/products/units`, `/stock/balances`) nilainya `null`.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 6. Cakupan PIC gudang
**Menu:** login sebagai PIC satu gudang (bukan admin) → Stok barang
**Harus terlihat:** ketiga tab hanya berisi baris gudang yang dia pegang;
memilih gudang lain di filter memberi tabel kosong. Admin aplikasi melihat
semua gudang.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 7. Terima stok: material
**Klik:** **Terima stok** → pilih gudang, material, jumlah → **Terima**
**Harus terlihat:** dialog berjudul ikon kotak plus "Terima stok"; toast
"Stok diterima: mutasi …"; dialog tertutup; tab aktif memuat ulang dan saldo
material bertambah.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 8. Terima stok: produk/komponen hanya unit yang dikeluarkan
**Klik:** **Terima stok** → pilih gudang dan produk bernomor seri
**Harus terlihat:** tidak ada kotak teks nomor seri; daftar centang unit
berstatus dikeluarkan (issued); jumlah mengikuti unit yang dicentang dan
tidak bisa diketik. Produk tanpa unit dikeluarkan: pesan "Tidak ada unit
barang ini yang sedang dikeluarkan…". Setelah terima, unit kembali "Siap" di
gudang itu.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 9. Keluarkan stok
**Klik:** **Keluarkan stok** → pilih gudang, produk, centang unit siap →
**Keluarkan**; ulangi dengan material dan jumlah
**Harus terlihat:** hanya unit "Siap" di gudang terpilih yang bisa dicentang;
setelah posting unit hilang dari tab Unit produk (status default "Siap") dan
muncul saat filter status "Dikeluarkan"; material berkurang sesuai jumlah.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 10. Tutup dialog dengan baris belum disimpan
**Klik:** buka dialog → pilih barang → **Batal** (atau Esc)
**Harus terlihat:** konfirmasi "Buang baris ini?"; batal tetap di dialog,
konfirmasi menutup dialog. Dialog kosong tertutup tanpa konfirmasi. URL
`/inventory/stock/receive` dan `/inventory/stock/issue` tidak ada lagi, dan
menu samping tidak lagi punya "Terima Stok"/"Keluarkan Stok".

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 11. Nilai persediaan dan jumlah di gudang
**Menu:** `/inventory/stock/value` (perlu `product.read_cost`); lalu detail
gudang
**Harus terlihat:** kartu total, Unit produk, Unit komponen, Material; per
gudang total dengan rincian "x unit produk · y unit komponen · z saldo
material"; tabel hanya saldo material. Angka produk/komponen di detail
gudang menghitung unit berstatus siap saja.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

## Temuan

Belum ada (`ERP-0297-F<n>` dicatat di sini bila langkah gagal).
