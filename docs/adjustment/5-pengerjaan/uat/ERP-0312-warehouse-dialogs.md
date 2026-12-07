# UAT ERP-0312 WA-7-1 Gudang (dialog buat 2 langkah + dialog ubah)

- Tugas: WA-7-1 Warehouses, `docs/adjustment/spec/web-admin-adjustment.md` ·
  backlog ERP-0312 · rencana `rencana-gudang-inventaris.md` fase W3
- Penulis kode: AI (Subagent W) · Branch: `fix/adjustment-warehouse-inventory`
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

**Hasil akhir:** belum diuji. UAT browser belum dijalankan: browser bawaan
terbuka di `/login`, dan akun admin seed tidak dapat dibaca oleh agen
(izin membaca `apps/backend/.env` ditolak). Penguji login sebagai admin
aplikasi lalu menjalankan langkah di bawah.

**Cek awal:** hanya web-admin dan locale; backend tidak berubah
(`POST /warehouses` dan `PUT /warehouses/:id` dari ERP-0310). Rute
`/warehouses/$warehouseId/edit` sudah tidak ada.

## Langkah

### 1. Dialog buat, langkah 1
**Menu:** Inventaris → Gudang → **Gudang baru** (ikon `+`)
**Harus terlihat:** dialog dengan pelacak langkah "Data gudang" / "Alamat
gudang" (langkah 1 aktif); foto, kode, nama, "Gudang utama"; **tidak ada**
switch "Aktif". Klik **Berikutnya** dengan kode/nama kosong: tetap di langkah 1
dan muncul pesan wajib di kode dan nama.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 2. Dialog buat, langkah 2
**Klik:** isi kode dan nama → **Berikutnya**
**Harus terlihat:** langkah 2 aktif (langkah 1 tampil selesai), fokus pada
judul langkah; label, RT, RW, kode pos, lalu alamat jalan, kombo wilayah
(provinsi → desa), lintang/bujur dan peta OSM dengan atribusi "©
OpenStreetMap contributors". Peta dimuat lazy (skeleton sebentar).

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 3. Kembali tidak menghapus isian
**Klik:** **Kembali**, lalu indikator langkah 1 di pelacak, lalu
**Berikutnya**
**Harus terlihat:** kode, nama, foto antrean dan isian alamat tetap ada.
Langkah 2 tidak bisa diklik dari pelacak sebelum **Berikutnya**.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 4. Titik peta
**Klik:** klik peta, geser pin, ketik lintang/bujur
**Harus terlihat:** pin pindah ke titik klik; lintang/bujur ikut; mengetik
koordinat memindah pin. Kombo wilayah dan teks alamat **tidak** terisi
otomatis (tanpa reverse/geocode, keputusan Q10).

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 5. Simpan sekali
**Klik:** **Buat gudang**
**Harus terlihat:** satu `POST /warehouses` (Network) berisi data + `address`
(`villageId`, `latitude`, `longitude`), tanpa `isActive`; toast "Gudang
dibuat"; pindah ke detail gudang; gudang aktif. Tanpa alamat jalan: tidak
ada `address` di payload dan gudang tetap terbuat.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 6. Ubah dari kartu daftar
**Menu:** Gudang → kartu → menu `⋯` → **Ubah**
**Harus terlihat:** dialog "Ubah gudang" (tanpa pelacak langkah) di halaman
daftar, tidak pindah halaman; kode read-only; switch "Aktif" ada; alamat,
wilayah (terisi dari desa tersimpan) dan pin terisi.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 7. Simpan ubahan
**Klik:** ubah nama dan pindah pin → **Simpan**; ulangi dengan alamat jalan
dikosongkan
**Harus terlihat:** satu `PUT /warehouses/:id` dengan data + alamat; toast
"Gudang diperbarui"; dialog tertutup, kartu ter-refresh. Alamat jalan
kosong mengirim `address: null`. Gagal simpan (mis. nama kosong) membiarkan
dialog terbuka dengan pesan.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 8. Detail gudang dan rute lama
**Menu:** detail gudang → tombol **Ubah** (ikon pensil); lalu buka URL
`/warehouses/<id>/edit`
**Harus terlihat:** tombol membuka dialog ubah yang sama di halaman detail;
URL lama tidak menampilkan halaman ubah (tidak ada rute); breadcrumb detail
tetap "Gudang".

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

## Temuan

Belum ada (`ERP-0312-F<n>` dicatat di sini bila langkah gagal).
