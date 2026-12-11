# Skenario uji: inventori dengan akun Bilal

Kembali ke [UAT modul](../README.md). Bagian penjualan (prospek, SPH, SO, surat jalan,\
retur, tiket) ada di [bilal.md](bilal.md) dan dirinci setelah bagian ini selesai.

* Disusun 11/12/2026 dari kode branch `fix/erp-0331-stock-units-and-quantities`: nama field dari teks Indonesia di aplikasi (`packages/locales/src/id`), field wajib dari komponen form, hak dari `docs/architecture/role-permission.md`, data awal dari database dev

* Aplikasi: web-admin **<http://localhost:5173>** (backend <http://localhost:3001>)

* Penguji: - · Tanggal uji: -

## Akun

| Akun         | Kata sandi    | Dipakai untuk                                                                                                                                  |
| ------------ | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `bilal_seed` | `bilal123456` | **Bagian A dan B**: menambah barang (hak peran Pembelian, K2c diubah 11/12/2026) lalu memakainya di stok                                       |
| `jamil_seed` | `jamil123456` | Menyetujui penyesuaian stok dan peminjaman Bilal                                                                                               |

Peran Bilal: Penjualan + Gudang + Layanan Pelanggan + Pemasaran + **Pembelian**. Yang membuat Bilal bisa
menambah barang adalah peran **Pembelian**, bukan Gudang (Gudang hanya melihat barang dan menggerakkan stok).
Bila Bilal masih login dari sebelum 11/12/2026, keluar lalu masuk lagi supaya hak barunya terbaca.

Tanda `*` = field wajib (di layar ditandai bintang).

## Data uji

Semua data baru memakai akhiran **UJI-BILAL** atau kode **UJI-B-** supaya mudah dicari.

| Data             | Isi utama                                                                                                                                                                                                                               | Dibuat di |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| Kategori produk  | **Paket Akses Pintu UJI**                                                                                                                                                                                                               | A1        |
| Material         | **Kabel Power NYAF 1.5mm UJI-BILAL**, SKU `UJI-B-MTR-01`, satuan m                                                                                                                                                                      | A2        |
| Komponen         | **Modul Relay 12V UJI-BILAL**, SKU `UJI-B-CMP-01`, satuan pcs                                                                                                                                                                           | A3        |
| Produk           | **Paket Akses Pintu RFID UJI-BILAL**, SKU `UJI-B-PRD-01`, satuan set, tersusun dari 1 relay + 5 m kabel                                                                                                                                 | A4        |
| Unit komponen    | `UJI-B-C-001` s.d. `UJI-B-C-005` di Gudang kantor                                                                                                                                                                                       | A5        |
| Unit produk      | `UJI-B-P-001` s.d. `UJI-B-P-003` di Gudang kantor                                                                                                                                                                                       | A5        |
| Sudah ada di dev | Gudang kantor (rak `B1 — Rak B1`), Gudang utama (rak `A1`, `A2`); PO disetujui **DEMO/PO/PHPO/0001** (10 Modul catu daya 12V, belum diterima); proyek **PRJ-DEMO-001**; aset Tang crimping, Kotak perkakas lapangan, Proyektor lapangan | -         |

## Ringkasan

| No  | Langkah                                             | Akun          | Status |
| --- | --------------------------------------------------- | ------------- | ------ |
| A1  | Tambah kategori produk                              | Bilal         | ⬜      |
| A2  | Tambah material                                     | Bilal         | ⬜      |
| A3  | Tambah komponen                                     | Bilal         | ⬜      |
| A4  | Tambah produk dengan susunan komponen dan material  | Bilal         | ⬜      |
| A5  | Daftarkan unit (nomor seri)                         | Bilal         | ⬜      |
| A6  | Isian salah di form barang                          | Bilal         | ⬜      |
| B1  | Barang baru tampil di daftar dan stok              | Bilal         | ⬜      |
| B2  | Terima stok material (di luar PO)                   | Bilal         | ⬜      |
| B3  | Terima barang dari PO                               | Bilal         | ⬜      |
| B4  | Keluarkan material ke proyek                        | Bilal         | ⬜      |
| B5  | Keluarkan unit produk ke proyek                     | Bilal         | ⬜      |
| B6  | Terima kembali dari proyek                          | Bilal         | ⬜      |
| B7  | Isian salah saat keluar/terima stok                 | Bilal         | ⬜      |
| B8  | Mutasi barang                                       | Bilal         | ⬜      |
| B9  | Penyesuaian stok: buat dan ajukan                   | Bilal         | ⬜      |
| B10 | Penyesuaian: disetujui dan dicatat                  | Jamil         | ⬜      |
| B11 | Peminjaman: ajukan, disetujui, dipinjamkan, kembali | Bilal + Jamil | ⬜      |
| B12 | Batas akses inventori Bilal                         | Bilal         | ⬜      |

**Hasil akhir:** belum diuji. Temuan dicatat sebagai `BILAL-INV-F<n>` di tabel paling bawah.

***

## Bagian A — Menambah data barang (akun Bilal, peran Pembelian)

### A1. Tambah kategori produk

**Menu:** masuk `bilal_seed` → Barang → **Kategori Barang** → **Kategori baru**

| Field         | Isi                                                            |
| ------------- | -------------------------------------------------------------- |
| Nama *        | `Paket Akses Pintu UJI`                                        |
| Urutan        | `90`                                                           |
| Kode tautan * | terisi otomatis dari nama → ubah jadi `paket-akses-pintu-uji`  |
| Nama pendek   | `Akses Pintu UJI`                                              |
| Deskripsi     | `Kategori uji skenario Bilal, paket kontrol akses satu pintu.` |
| Aktif         | ✔                                                              |

**Klik:** **Simpan**

**Harus terlihat:** pesan "Kategori disimpan"; kategori muncul di daftar dengan urutan 90. Buka **Ubah**: Kode tautan tidak bisa diubah lagi.

* [ ] ✅ Valid - [ ] ❌ Tidak valid

| Tidak sesuai | Catatan |
| ------------ | ------- |
|              |         |

> Kategori di halaman ini hanya untuk **produk**. Kategori komponen dan material dipilih dari yang sudah ada (Cabling, Power modules, …); halaman untuk menambahnya belum ada di web-admin.

### A2. Tambah material

**Menu:** Barang → **Material** → tombol tambah

**Identitas**

| Field      | Isi                                                  |
| ---------- | ---------------------------------------------------- |
| Jenis *    | `Bahan` (sudah terpilih)                             |
| Nama *     | `Kabel Power NYAF 1.5mm UJI-BILAL`                   |
| Kode SKU * | `UJI-B-MTR-01`                                       |
| Kategori   | `Cabling`                                            |
| Merek      | `Supreme`                                            |
| Deskripsi  | `Kabel daya serabut untuk catu daya kontroler pintu` |

**Harga**

| Field      | Isi     |
| ---------- | ------- |
| Harga jual | `6.500` |
| Harga beli | `4.000` |

**Stok & pelacakan**

| Field           | Isi             |
| --------------- | --------------- |
| Satuan *        | `m`             |
| Stok minimum    | `100`           |
| Garansi (bulan) | kosong          |
| Kode batang     | `8990000000011` |
| Aktif           | ✔               |

**Spesifikasi**

| Field       | Isi                                                                    |
| ----------- | ---------------------------------------------------------------------- |
| Spesifikasi | `Penampang 1,5 mm²` (Enter) `Tegangan 450/750 V` (Enter) `Warna merah` |

**Klik:** **Simpan**

**Harus terlihat:**

* Material baru di daftar; bagian Gambar **tidak ada** di form material

* Detail: kode otomatis, SKU `UJI-B-MTR-01`, satuan m, stok minimum "100" (bukan "100.000"), harga Rp 6.500 / Rp 4.000

* Barang → Stok, tab Material: kabel ini belum punya stok (0 atau tidak muncul)

* [ ] ✅ Valid - [ ] ❌ Tidak valid

| Tidak sesuai | Catatan |
| ------------ | ------- |
|              |         |

### A3. Tambah komponen

**Menu:** Barang → **Komponen** → tombol tambah

**Identitas**

| Field      | Isi                                          |
| ---------- | -------------------------------------------- |
| Jenis *    | `Komponen`                                   |
| Nama *     | `Modul Relay 12V UJI-BILAL`                  |
| Kode SKU * | `UJI-B-CMP-01`                               |
| Kategori   | `Power modules`                              |
| Merek      | `Songle`                                     |
| Deskripsi  | `Relay pengunci pintu untuk kontroler akses` |

**Gambar**

| Field           | Isi                                         |
| --------------- | ------------------------------------------- |
| Foto di dokumen | unggah satu gambar JPG/PNG kecil (opsional) |

**Harga**

| Field      | Isi      |
| ---------- | -------- |
| Harga jual | `35.000` |
| Harga beli | `20.000` |

**Stok & pelacakan**

| Field           | Isi             |
| --------------- | --------------- |
| Satuan *        | `pcs`           |
| Garansi (bulan) | `6`             |
| Kode batang     | `8990000000028` |
| Aktif           | ✔               |

**Spesifikasi:** `Tegangan kumparan 12 VDC` (Enter) `Kontak 10 A 250 VAC`

**Klik:** **Simpan**

**Harus terlihat:** komponen baru di daftar dengan gambar sampul (bila diunggah); field **Stok minimum tidak ada** (hanya material yang punya); detail menampilkan garansi 6 bulan.

* [ ] ✅ Valid - [ ] ❌ Tidak valid

| Tidak sesuai | Catatan |
| ------------ | ------- |
|              |         |

### A4. Tambah produk dengan susunan komponen dan material

**Menu:** **Produk** → tombol tambah

**Identitas**

| Field      | Isi                                                       |
| ---------- | --------------------------------------------------------- |
| Jenis *    | `Produk`                                                  |
| Nama *     | `Paket Akses Pintu RFID UJI-BILAL`                        |
| Kode SKU * | `UJI-B-PRD-01`                                            |
| Kategori   | `Paket Akses Pintu UJI` (dari A1)                         |
| Merek      | `Entragate`                                               |
| Deskripsi  | `Paket satu pintu: kontroler, pembaca RFID, relay, kabel` |

**Gambar:** satu foto produk (opsional)

**Harga**

| Field      | Isi         |
| ---------- | ----------- |
| Harga jual | `4.500.000` |
| Harga beli | `2.750.000` |

**Stok & pelacakan**

| Field           | Isi             |
| --------------- | --------------- |
| Satuan *        | `set`           |
| Garansi (bulan) | `12`            |
| Kode batang     | `8990000000035` |
| Aktif           | ✔               |

**Spesifikasi:** `Pembaca RFID 125 kHz` (Enter) `Kapasitas 1.000 kartu` (Enter) `Catu daya 12 VDC`

**Komponen & material** → **Tambah komponen atau material**

| Komponen / material                | Jumlah per unit |
| ---------------------------------- | --------------- |
| `Modul Relay 12V UJI-BILAL`        | `1`             |
| `Kabel Power NYAF 1.5mm UJI-BILAL` | `5`             |

**Klik:** **Simpan**

**Harus terlihat:** produk baru dengan kategori Paket Akses Pintu UJI; detail menampilkan susunan 1 relay + 5 m kabel, garansi 12 bulan, harga Rp 4.500.000. Stok tidak berubah (susunan hanya informasi).

* [ ] ✅ Valid - [ ] ❌ Tidak valid

| Tidak sesuai | Catatan |
| ------------ | ------- |
|              |         |

### A5. Daftarkan unit (nomor seri)

**Menu:** detail **Modul Relay 12V UJI-BILAL** → bagian Unit → **Daftarkan unit** (lima kali)

| Field                | Isi                                               |
| -------------------- | ------------------------------------------------- |
| Nomor seri *         | `UJI-B-C-001`, lalu `UJI-B-C-002` … `UJI-B-C-005` |
| Gudang penyimpanan * | `Gudang kantor`                                   |

Lalu detail **Paket Akses Pintu RFID UJI-BILAL** → **Daftarkan unit** (tiga kali)

| Field                | Isi                                         |
| -------------------- | ------------------------------------------- |
| Nomor seri *         | `UJI-B-P-001`, `UJI-B-P-002`, `UJI-B-P-003` |
| Gudang penyimpanan * | `Gudang kantor`                             |

**Klik:** **Daftarkan unit** setiap kali, lalu coba daftarkan `UJI-B-P-001` sekali lagi

**Harus terlihat:** pesan "Unit terdaftar"; tabel Unit berisi nomor-nomor itu dengan keadaan **Siap**; nomor ganda `UJI-B-P-001` ditolak (harus unik).

* [ ] ✅ Valid - [ ] ❌ Tidak valid

| Tidak sesuai | Catatan |
| ------------ | ------- |
|              |         |

### A6. Isian salah di form barang

**Menu:** Produk → tombol tambah

| Percobaan | Isian                                                                       | Harus terlihat                                                                 |
| --------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| 1         | Nama dan Kode SKU kosong → Simpan                                           | Pesan wajib di Nama dan Kode SKU                                               |
| 2         | Nama `Uji SKU ganda`, SKU `UJI-B-PRD-01` (sudah dipakai A4) → Simpan        | Ditolak, SKU sudah ada                                                         |
| 3         | SKU `UJI-B-PRD-99`, susunan `Modul Relay 12V UJI-BILAL` jumlah `0` → Simpan | "Setiap jumlah harus lebih dari 0, dengan maksimal 3 desimal."                 |
| 4         | Ganti Jenis ke `Bahan` setelah memilih kategori produk                      | Kategori kembali kosong; bagian Gambar dan susunan hilang; Stok minimum muncul |

Tutup dengan **Batal**; tidak ada barang baru yang tersimpan.

* [ ] ✅ Valid - [ ] ❌ Tidak valid

| Tidak sesuai | Catatan |
| ------------ | ------- |
|              |         |

***

## Bagian B — Bilal memakai barang di stok

Tetap masuk sebagai `bilal_seed`.

### B1. Barang baru tampil di daftar dan stok

**Menu:** Produk; Barang → Komponen, Material, Kategori Barang

**Klik:** buka detail ketiga barang dari A2–A4

**Harus terlihat:**

* Ketiga barang dan kategori A1 tampil

* Tombol tambah, Ubah, dan Daftarkan unit **ada** (hak Pembelian); tombol **Arsipkan** dan **Impor tidak ada** (hanya Pemilik)

* Menu **Gudang** tidak ada (Bilal belum PIC gudang di database dev)

* [ ] ✅ Valid - [ ] ❌ Tidak valid

| Tidak sesuai | Catatan |
| ------------ | ------- |
|              |         |

### B2. Terima stok material (di luar PO)

**Menu:** Barang → **Stok** → **Terima Stok**

| Field              | Isi                                                                        |
| ------------------ | -------------------------------------------------------------------------- |
| Gudang *           | `Gudang kantor`                                                            |
| Lokasi penyimpanan | `B1 — Rak B1`                                                              |
| Barang *           | ketik `UJI-B-MTR`, pilih `UJI-B-MTR-01 — Kabel Power NYAF 1.5mm UJI-BILAL` |
| Jumlah (m) *       | `150`                                                                      |
| Proyek             | kosong (stok sendiri)                                                      |
| Catatan            | `UJI-BILAL stok awal kabel power`                                          |

**Klik:** **Terima**

**Harus terlihat:** "Stok diterima: mutasi "; tab Material: kabel ini **150** di Gudang kantor, Rak B1.

* [ ] ✅ Valid - [ ] ❌ Tidak valid

| Tidak sesuai | Catatan |
| ------------ | ------- |
|              |         |

### B3. Terima barang dari PO

**Menu:** Pengadaan → **Penerimaan Barang** → **Terima barang**

| Field                                 | Isi                                                          |
| ------------------------------------- | ------------------------------------------------------------ |
| Nomor PO *                            | `DEMO/PO/PHPO/0001`                                          |
| Gudang *                              | `Gudang utama`                                               |
| Lokasi penyimpanan                    | `A1 — Rak A1`                                                |
| Tanggal terima *                      | hari ini                                                     |
| Surat jalan pemasok                   | `SJ-SUP-UJI-BILAL-01`                                        |
| Modul catu daya 12V → Jumlah diterima | `4`                                                          |
| Nomor seri *                          | `PSU12-UJI-B01, PSU12-UJI-B02, PSU12-UJI-B03, PSU12-UJI-B04` |
| Garansi supplier sampai               | `11/12/2027`                                                 |
| Catatan                               | `UJI-BILAL terima sebagian, sisa 6 menyusul`                 |

**Klik:** **Simpan penerimaan**. Ulangi sekali dengan Jumlah `2` dan Nomor seri hanya `PSU12-UJI-B05` → harus ditolak → **Batal**.

**Harus terlihat:**

* "Penerimaan barang disimpan"; detail berisi 4 nomor seri di Gudang utama Rak A1

* PO yang sama masih bisa dipilih dengan sisa **6**

* Percobaan kedua ditolak: nomor seri harus satu per unit

* [ ] ✅ Valid - [ ] ❌ Tidak valid

| Tidak sesuai | Catatan |
| ------------ | ------- |
|              |         |

### B4. Keluarkan material ke proyek

**Menu:** Barang → Stok → **Keluarkan Stok**

| Field              | Isi                                               |
| ------------------ | ------------------------------------------------- |
| Gudang *           | `Gudang kantor`                                   |
| Lokasi penyimpanan | `B1 — Rak B1`                                     |
| Barang *           | `UJI-B-MTR-01 — Kabel Power NYAF 1.5mm UJI-BILAL` |
| Jumlah (m) *       | `25`                                              |
| Proyek             | ketik `PRJ-DEMO`, pilih `PRJ-DEMO-001`            |
| Catatan            | `UJI-BILAL kabel untuk 5 pintu`                   |

**Klik:** **Keluarkan**

**Harus terlihat:** "Stok dikeluarkan: mutasi "; kabel tinggal **125**.

* [ ] ✅ Valid - [ ] ❌ Tidak valid

| Tidak sesuai | Catatan |
| ------------ | ------- |
|              |         |

### B5. Keluarkan unit produk ke proyek

**Menu:** Barang → Stok → **Keluarkan Stok**

| Field    | Isi                                               |
| -------- | ------------------------------------------------- |
| Gudang * | `Gudang kantor`                                   |
| Barang * | `UJI-B-PRD-01 — Paket Akses Pintu RFID UJI-BILAL` |
| Unit *   | centang `UJI-B-P-002`                             |
| Jumlah   | terisi otomatis **1** (tidak bisa diketik)        |
| Proyek   | `PRJ-DEMO-001`                                    |
| Catatan  | `UJI-BILAL dipasang di pintu lobi`                |

**Klik:** **Keluarkan**

**Harus terlihat:** tab Unit produk status **Siap**: tinggal UJI-B-P-001 dan UJI-B-P-003; status **Dikeluarkan**: UJI-B-P-002 muncul walau filter gudang terisi (filter gudang jadi abu-abu), kolom gudang "—".

* [ ] ✅ Valid - [ ] ❌ Tidak valid

| Tidak sesuai | Catatan |
| ------------ | ------- |
|              |         |

### B6. Terima kembali dari proyek

**Menu:** Barang → Stok → **Terima Stok** (dua kali)

| Field              | Isian pertama                      | Isian kedua                                                       |
| ------------------ | ---------------------------------- | ----------------------------------------------------------------- |
| Gudang *           | `Gudang kantor`                    | `Gudang kantor`                                                   |
| Lokasi penyimpanan | `B1 — Rak B1`                      | kosong                                                            |
| Barang *           | `Kabel Power NYAF 1.5mm UJI-BILAL` | `Paket Akses Pintu RFID UJI-BILAL`                                |
| Jumlah / Unit *    | `5`                                | centang `UJI-B-P-002` (daftar hanya unit yang sedang dikeluarkan) |
| Proyek             | `PRJ-DEMO-001`                     | `PRJ-DEMO-001`                                                    |
| Catatan            | `UJI-BILAL sisa kabel`             | `UJI-BILAL unit batal dipasang`                                   |

**Klik:** **Terima** pada masing-masing

**Harus terlihat:** kabel **130**; UJI-B-P-002 kembali **Siap** di Gudang kantor.

* [ ] ✅ Valid - [ ] ❌ Tidak valid

| Tidak sesuai | Catatan |
| ------------ | ------- |
|              |         |

### B7. Isian salah saat keluar/terima stok

**Menu:** Barang → Stok → **Keluarkan Stok**

| Percobaan | Isian                                                          | Harus terlihat                            |
| --------- | -------------------------------------------------------------- | ----------------------------------------- |
| 1         | Semua kosong → Keluarkan                                       | Pesan wajib di Gudang dan Barang          |
| 2         | Gudang kantor, kabel UJI-B-MTR-01, Jumlah `0`                  | Jumlah harus lebih dari 0                 |
| 3         | Jumlah `9999`                                                  | Ditolak, stok tidak cukup; stok tetap 130 |
| 4         | Barang `Paket Akses Pintu RFID UJI-BILAL` tanpa memilih gudang | "Pilih gudang dulu." di daftar unit       |
| 5         | Isi barang lalu tutup dialog                                   | Konfirmasi "Buang baris ini?"             |

* [ ] ✅ Valid - [ ] ❌ Tidak valid

| Tidak sesuai | Catatan |
| ------------ | ------- |
|              |         |

### B8. Mutasi barang

**Menu:** Barang → **Mutasi Barang**, cari `UJI-B`

**Harus terlihat:** mutasi B2 (+150), B4 (−25), B5 (−1 unit), B6 (+5, +1 unit) dengan kode, tanggal hari ini, gudang, dan proyek PRJ-DEMO-001 pada B4–B6; angka tanpa ",000".

* [ ] ✅ Valid - [ ] ❌ Tidak valid

| Tidak sesuai | Catatan |
| ------------ | ------- |
|              |         |

### B9. Penyesuaian stok: buat dan ajukan

**Menu:** Barang → **Penyesuaian Stok** → **Penyesuaian baru**

**Detail penyesuaian**

| Field       | Isi                             |
| ----------- | ------------------------------- |
| Gudang *    | `Gudang kantor`                 |
| Alasan *    | `Hitung ulang fisik`            |
| Kode alasan | kosong                          |
| Catatan     | `UJI-BILAL stock opname Rak B1` |

**Baris 1** (kabel)

| Field          | Isi                                |
| -------------- | ---------------------------------- |
| Barang *       | `Kabel Power NYAF 1.5mm UJI-BILAL` |
| Penyimpanan    | `B1 — Rak B1`                      |
| Sistem         | otomatis **130**                   |
| Hasil hitung * | `128`                              |
| Selisih        | otomatis **−2**                    |
| Catatan        | `potongan sisa tidak terpakai`     |

**Baris 2** (klik **Tambah baris**, unit)

| Field               | Isi                                      |
| ------------------- | ---------------------------------------- |
| Barang *            | `Paket Akses Pintu RFID UJI-BILAL`       |
| Sistem              | otomatis **3**                           |
| Hasil hitung *      | `2`                                      |
| Unit yang dikurangi | centang `UJI-B-P-003`, keadaan **Rusak** |
| Catatan             | `casing pecah saat dipindah`             |

**Klik:** **Simpan** → di detail **Ajukan persetujuan** → konfirmasi

**Harus terlihat:**

* "Penyesuaian disimpan sebagai draf", status **Draf**, lalu **Diajukan** (diajukan oleh Bilal)

* Bilal **tidak** bisa Setujui / Catat ke stok (atau tampil "Anda yang mengajukan penyesuaian ini, jadi harus disetujui rekan atau Pemilik.")

* Stok belum berubah

* [ ] ✅ Valid - [ ] ❌ Tidak valid

| Tidak sesuai | Catatan |
| ------------ | ------- |
|              |         |

### B10. Penyesuaian: disetujui dan dicatat (Jamil)

**Klik:** keluar → masuk `jamil_seed` → Barang → Penyesuaian Stok → penyesuaian B9 → **Setujui** (harga biarkan terisi) → **Catat ke stok** → konfirmasi → keluar → masuk lagi `bilal_seed`

**Harus terlihat:** status Disetujui (oleh Jamil) lalu **Tercatat**; kabel **128**; UJI-B-P-003 berkeadaan **Rusak**, unit siap tinggal UJI-B-P-001 dan UJI-B-P-002.

* [ ] ✅ Valid - [ ] ❌ Tidak valid

| Tidak sesuai | Catatan |
| ------------ | ------- |
|              |         |

### B11. Peminjaman: ajukan, disetujui, dipinjamkan, kembali

**Menu (Bilal):** Aset & Peralatan → **Peminjaman** → **Peminjaman baru**

**Peminjam**

| Field           | Isi                  |
| --------------- | -------------------- |
| Tipe peminjam * | `Pengguna terdaftar` |
| Pengguna *      | `Bilal (uji)`        |

**Rincian**

| Field         | Isi                                  |
| ------------- | ------------------------------------ |
| Tujuan *      | `UJI-BILAL survei lokasi pemasangan` |
| Jatuh tempo * | besok                                |
| Catatan       | `dibawa dengan mobil kantor`         |

**Unit:** **Tambah unit** → `Tang crimping`; **Tambah unit** → `Kotak perkakas lapangan`

**Klik:**

1. **Ajukan peminjaman** → status **Diajukan**; Bilal tidak punya tombol Setujui

2. Masuk `jamil_seed` → **Setujui**

3. Masuk `bilal_seed` → **Pinjamkan**

4. **Kembalikan semua**: keadaan `Baik`, catatan `UJI-BILAL kembali lengkap`

**Coba juga peminjam tamu:** Peminjaman baru → Tipe `Tamu`, Nama tamu `Pak Rudi UJI-BILAL`, Telepon dan Nomor identitas **kosong**, Tujuan `pinjam proyektor`, Jatuh tempo besok, Unit `Proyektor lapangan` → **Ajukan peminjaman** (harus ditolak) → isi Telepon `081234567001`, Dokumen identitas `KTP`, Nomor identitas `3578010101900001`, Alamat `Jl. Contoh No. 1, Surabaya` → **Ajukan peminjaman** → **Batalkan**

**Harus terlihat:** status Diajukan → Disetujui (Jamil) → Dipinjam → Kembali; aset siap lagi. Peminjaman tamu: pesan wajib di Telepon dan Nomor identitas, lalu tersimpan, lalu **Dibatalkan**.

* [ ] ✅ Valid - [ ] ❌ Tidak valid

| Tidak sesuai | Catatan |
| ------------ | ------- |
|              |         |

### B12. Batas akses inventori Bilal

**Isian:** buka Barang → **Nilai Persediaan**; ketik di bilah alamat `/warehouses`; buka Pengadaan → Pesanan Pembelian dan Retur Pembelian

**Harus terlihat:**

* Nilai Persediaan **terbuka** (peran Pembelian boleh melihat harga pokok); `/warehouses` menolak atau dialihkan (Bilal belum PIC gudang)

* Pesanan Pembelian: DEMO/PO/PHPO/0001 terlihat diterima 4 dari 10; tombol **Buat** ada (Pembelian), tetapi **Setujui** dan **Batalkan** tidak ada (Pemilik / Manajer Operasional)

* Retur Pembelian: tombol **Buat** dan **Ajukan** ada; **Setujui** tidak ada; pada retur yang disetujui ada **Kirim**

* [ ] ✅ Valid - [ ] ❌ Tidak valid

| Tidak sesuai | Catatan |
| ------------ | ------- |
|              |         |

***

## Rekap angka akhir

| Data                                                 | Alur                | Seharusnya           | Terlihat |
| ---------------------------------------------------- | ------------------- | -------------------- | -------- |
| Kabel Power NYAF UJI-BILAL, Gudang kantor            | +150 −25 +5 −2      | **128 m**            |          |
| Paket Akses Pintu RFID UJI-BILAL siap, Gudang kantor | 3 unit, P-003 rusak | **2** (P-001, P-002) |          |
| Modul Relay 12V UJI-BILAL siap, Gudang kantor        | 5 unit              | **5**                |          |
| PO DEMO/PO/PHPO/0001                                 | diterima sebagian   | **4 dari 10**        |          |

## Temuan

| Kode         | Langkah | Yang terlihat | Seharusnya | Status |
| ------------ | ------- | ------------- | ---------- | ------ |
| BILAL-INV-F1 |         |               |            |        |
