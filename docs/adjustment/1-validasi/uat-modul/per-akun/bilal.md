# Skenario uji manual: akun Bilal (Penjualan + Gudang + Layanan Pelanggan + Pemasaran + Pembelian)

- Disusun 11/12/2026 dari kode branch `fix/erp-0331-stock-units-and-quantities`
  (menu dari `nav-config.ts` + `filter-nav.ts`, hak dari `erpRoleGrants`, rute dari `role-permission.md`)
- Tujuan: menguji semua pekerjaan Bilal dari awal sampai akhir, termasuk dasbor dan batas aksesnya
- Lingkungan: web-admin **http://localhost:5173**, portal karyawan **http://localhost:5174**, backend **http://localhost:3001**, database dev
- Akun: `bilal_seed` / `bilal123456`. Serah terima: `aqim_seed` / `aqim123456` (Pemilik), `jamil_seed` / `jamil123456` (Manajer Proyek + Operasional)
- Penguji: - · Tanggal uji: -

**Aturan isian:** semua data baru diberi awalan **UJI-BILAL** supaya mudah dicari dan dibedakan.

**Bagian inventori (G, H, I) sudah dirinci lengkap dengan isian form di [`bilal-inventori.md`](bilal-inventori.md); kerjakan itu lebih dulu.**

**Aturan yang sedang diuji:**
- Bilal **tidak bisa menyetujui SPH dan retur buatannya sendiri** (aturan pembuat-pemeriksa). Yang boleh menyetujui hanya orang lain, atau Pemilik.
- Bilal **tidak punya hak Keuangan** (faktur, pembayaran, kas), **SDM**, atau **Pengaturan**.
- Sejak 11/12/2026 Bilal juga memegang **Pembelian** (K2c direvisi): ia bisa menambah/mengubah barang, pemasok, permintaan pembelian, PO, dan retur pembelian, tetapi tidak menyetujui PO/retur dan tidak mengarsipkan atau mengimpor barang.
- Penyesuaian stok: Bilal hanya bisa membuat dan mengajukan; yang menyetujui Aqim.
- Peminjaman aset: Bilal bisa membuat, menyerahkan, dan menerima kembali; yang menyetujui Jamil atau Aqim.

## Ringkasan

| Bagian | Isi | Status |
|---|---|---|
| A | Login, menu, dasbor | ⬜ |
| B | Prospek dan pelanggan | ⬜ |
| C | SPH sampai disetujui dan dikirim | ⬜ |
| D | Sales order dan proyek otomatis | ⬜ |
| E | Surat jalan dan stok keluar | ⬜ |
| F | Retur penjualan | ⬜ |
| G | Stok dan penyesuaian | ⬜ |
| H | Pengadaan (penerimaan, retur pembelian) | ⬜ |
| I | Peminjaman aset | ⬜ |
| J | Tiket layanan | ⬜ |
| K | Dokumen, katalog, kunci API | ⬜ |
| L | Batas akses | ⬜ |
| M | Portal karyawan | ⬜ |

**Hasil akhir:** belum diuji.

Temuan dicatat sebagai `BILAL-F<n>` di tabel paling bawah.

---

## A. Login, menu, dasbor

### A1. Login
**Menu:** http://localhost:5173 → Masuk
**Isian:** `bilal_seed` / `bilal123456`
**Harus terlihat:** masuk ke web-admin (bukan dialihkan ke portal karyawan, karena Bilal punya peran selain Teknisi/Pekerja Lepas); nama "Bilal (uji)" di pojok menu pengguna.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### A2. Isi menu samping
**Harus terlihat:** 29 menu berikut, tidak lebih (sejak Bilal memegang Pembelian, 11/12/2026):
- Dasbor
- CRM: Prospek, Pelanggan · Penjualan: Penawaran (SPH), Sales order, Surat Jalan, Retur Penjualan
- Proyek, Tiket
- Nilai Persediaan, Produk · Barang: Komponen, Material, Stok, Penyesuaian Stok, Kategori Barang, Mutasi Barang · Aset & Peralatan: Peminjaman · Pengadaan: Pemasok, Permintaan Pembelian, Pesanan Pembelian, Templat Syarat, Penerimaan Barang, Retur Pembelian
- Berkas, Tanda tangan
- Dokumentasi API, Kunci API
- Aplikasi (lisensi)

**Tidak boleh terlihat:** Keuangan (faktur, pembayaran, kas), Pajak, SDM, Laporan, Pengaturan organisasi, Admin.
Menu **Gudang** hanya muncul kalau Bilal ditunjuk sebagai PIC gudang. Di database dev sekarang PIC-nya masih akun lama `warehouse.seed`, jadi menu Gudang **belum** tampil; itu benar.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### A3. Dasbor
**Menu:** Dasbor
**Harus terlihat:** kartu **Stok**, **Proyek**, **Langganan**, **SPH kedaluwarsa**.
**Tidak boleh terlihat:** Kas, arus kas, Laba, Investor, grafik dan kartu Penjualan (kartu itu butuh hak baca faktur), kartu Organisasi.
Setiap tautan di kartu membuka halaman tanpa pesan "tidak berhak".

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

> Catatan untuk rancangan dasbor (PH-DASBOR): apakah Bilal sebagai Penjualan **perlu** melihat angka penjualan? Tulis pendapat di kolom catatan.

---

## B. Prospek dan pelanggan

### B1. Buat prospek
**Menu:** CRM → Prospek → **Tambah**
**Isian:** nama `UJI-BILAL PT Sinar Gerbang`, kontak `Rudi`, telepon `081234567001`, email `rudi@example.com`, kebutuhan "Mesin absensi 1 unit + pemasangan"
**Klik:** Simpan
**Harus terlihat:** prospek baru berstatus **Baru**, Bilal sebagai pemiliknya.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### B2. Catat aktivitas dan ubah status
**Klik:** buka prospek → tambah aktivitas "Telepon, minta penawaran" → ubah status ke **Dihubungi**
**Harus terlihat:** aktivitas tampil di riwayat dengan tanggal hari ini; status berubah.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### B3. Konversi jadi pelanggan
**Klik:** **Konversi** pada prospek
**Harus terlihat:** pelanggan `UJI-BILAL PT Sinar Gerbang` muncul di CRM → Pelanggan; prospek tertanda sudah dikonversi.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### B4. Lengkapi pelanggan
**Menu:** CRM → Pelanggan → `UJI-BILAL PT Sinar Gerbang`
**Isian:** alamat kantor (pilih provinsi/kota/kecamatan/kelurahan), NPWP fiktif `01.234.567.8-901.000`
**Harus terlihat:** alamat dan NPWP tersimpan; tombol **Hapus/Arsipkan** ada.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

---

## C. SPH sampai disetujui dan dikirim

### C1. Buat SPH
**Menu:** Penjualan → Penawaran (SPH) → **Buat**
**Isian:** pelanggan `UJI-BILAL PT Sinar Gerbang`, jenis proyek **dengan pemasangan**; bagian "Perangkat": `Mesin Absensi Fingerprint UJI` 1 unit; bagian "Bahan": `Kabel UTP Cat6 UJI` 10 meter; bagian "Jasa": pemasangan 1 paket; diskon kecil di satu baris
**Klik:** Simpan
**Harus terlihat:** SPH **Draf** dengan nomor otomatis; total, diskon, dan PPN dihitung; jumlah kabel tampil "10", bukan "10.000".

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### C2. Ajukan, lalu coba setujui sendiri
**Klik:** **Ajukan**, lalu **Setujui**
**Harus terlihat:** status **Diajukan**; saat Bilal mencoba menyetujui, muncul pesan bahwa SPH tidak bisa disetujui oleh pembuatnya. Status tetap Diajukan.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### C3. Aqim menyetujui
**Klik:** keluar → masuk `aqim_seed` → SPH tadi → **Setujui** → keluar → masuk lagi `bilal_seed`
**Harus terlihat:** status **Disetujui**; riwayat mencatat Aqim yang menyetujui.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### C4. Cetak dan kirim
**Klik:** **Cetak/PDF**, lalu **Kirim** (tautan berbagi)
**Harus terlihat:** PDF berkop dengan bagian-bagian SPH; status **Terkirim**; tautan berbagi bisa disalin dan dibuka di jendela penyamaran.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

---

## D. Sales order dan proyek otomatis

### D1. Buat SO dari SPH
**Klik:** pada SPH tadi → **Buat sales order**
**Harus terlihat:** SO baru dengan baris yang sama dengan SPH; SPH berubah jadi **Menang**.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### D2. Proyek ikut terbentuk
**Menu:** Proyek
**Harus terlihat:** satu proyek baru untuk SO itu; di detail proyek bagian Penjualan menampilkan SPH dan SO tersebut. Bilal hanya bisa **melihat** (tidak ada tombol ubah proyek, karena Bilal tidak memegang Manajer Proyek).

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

---

## E. Surat jalan dan stok keluar

### E1. Buat surat jalan
**Menu:** Penjualan → Surat Jalan → **Buat** (atau dari detail SO)
**Isian:** SO tadi, gudang **Gudang kantor**, pilih satu nomor seri `Mesin Absensi Fingerprint UJI`, kabel 10 meter
**Klik:** Simpan → **Kirim** → **Terkirim**
**Harus terlihat:** status berpindah Draf → Dikirim → Diterima; nomor seri yang dipilih tercatat di surat jalan.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### E2. Stok berkurang
**Menu:** Barang → Stok
**Harus terlihat:** tab Material: `Kabel UTP Cat6 UJI` berkurang 10 dari angka sebelumnya. Tab Unit produk dengan status **Dikeluarkan/Terjual**: unit tadi muncul walau filter gudang terisi, dan filter gudang menjadi abu-abu (perbaikan ERP-0331). Barang → Mutasi Barang mencatat keluarnya.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

---

## F. Retur penjualan

### F1. Buat dan ajukan retur
**Menu:** Penjualan → Retur Penjualan → **Buat**
**Isian:** dari surat jalan tadi, kabel 2 meter, kondisi **rusak**, alasan "Kabel tertekuk saat kirim"
**Klik:** Simpan → **Ajukan** → coba **Setujui**
**Harus terlihat:** retur **Diajukan**; Bilal tidak bisa menyetujui retur buatannya sendiri.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### F2. Disetujui lalu diterima gudang
**Klik:** masuk `aqim_seed` → **Setujui** → masuk lagi `bilal_seed` → **Terima barang**
**Harus terlihat:** status **Diterima**; stok kabel rusak bertambah 2 (kolom rusak), bukan stok siap pakai.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

---

## G. Stok dan penyesuaian

### G1. Lihat stok dan mutasi
**Menu:** Barang → Stok, Komponen, Material, Kategori Barang, Mutasi Barang; Produk
**Harus terlihat:** semua bisa dibuka; Bilal punya tombol tambah/ubah komponen, material, kategori, dan produk (peran Pembelian), tetapi tidak Arsipkan/Impor (Pemilik). Isian form lengkap: [bilal-inventori.md](bilal-inventori.md) bagian A.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### G2. Buat dan ajukan penyesuaian
**Menu:** Barang → Penyesuaian Stok → **Buat**
**Isian:** Gudang kantor, `Kabel UTP Cat6 UJI` selisih **-1**, alasan "UJI-BILAL hitung ulang"
**Klik:** Simpan → **Ajukan**
**Harus terlihat:** status **Diajukan**; tidak ada tombol Setujui untuk Bilal.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### G3. Aqim menyetujui
**Klik:** masuk `aqim_seed` → setujui penyesuaian → masuk lagi `bilal_seed`
**Harus terlihat:** status **Diposting**; stok kabel turun 1; mutasi tercatat.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

---

## H. Pengadaan

### H1. Pesanan pembelian dibuat dan diajukan
**Menu:** Pengadaan → Pesanan Pembelian → **Buat**
**Isian:** pemasok yang ada, satu baris barang `UJI-BILAL` jumlah 2, lalu **Ajukan**
**Harus terlihat:** PO tersimpan dan berstatus menunggu persetujuan; Bilal **tidak** punya tombol Setujui atau Batalkan (Setujui: Aqim / Jamil, Batalkan: Aqim).

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### H2. Penerimaan barang
**Menu:** Pengadaan → Penerimaan Barang → **Buat** (dari PO yang sudah disetujui; kalau tidak ada, Bilal membuat dan mengajukan satu PO kecil `UJI-BILAL`, lalu Aqim atau Jamil menyetujui)
**Isian:** terima sebagian barang ke Gudang kantor
**Harus terlihat:** penerimaan tersimpan; stok barang itu bertambah; PO berstatus diterima sebagian.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### H3. Retur pembelian
**Menu:** Pengadaan → Retur Pembelian
**Harus terlihat:** Bilal bisa membuat, mengajukan, dan **mengirim** retur pembelian (Pembelian + Gudang), tetapi **tidak** bisa menyetujuinya (Aqim / Jamil).

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

---

## I. Peminjaman aset

### I1. Ajukan peminjaman
**Menu:** Aset & Peralatan → Peminjaman → **Buat**
**Isian:** satu alat (mis. tang crimping), peminjam Bilal, keperluan "UJI-BILAL survei lokasi", kembali besok
**Klik:** Simpan → **Ajukan**
**Harus terlihat:** status **Diajukan**; tidak ada tombol Setujui untuk Bilal.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### I2. Jamil menyetujui, Bilal menyerahkan dan menerima kembali
**Klik:** masuk `jamil_seed` → setujui → masuk lagi `bilal_seed` → **Serahkan** → **Kembalikan** (kondisi baik)
**Harus terlihat:** status Disetujui → Dipinjam → Kembali; alat tersedia lagi.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

---

## J. Tiket layanan

### J1. Buat tiket
**Menu:** Tiket → **Buat**
**Isian:** pelanggan `UJI-BILAL PT Sinar Gerbang`, proyek dari D2, judul "UJI-BILAL mesin absensi tidak membaca jari"
**Harus terlihat:** tiket **Baru** dengan nomor otomatis; status garansi proyek tampil.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### J2. Tugaskan, kerjakan, selesaikan, tutup
**Klik:** **Tugaskan** ke Fahri → **Mulai** → tambah komentar → **Selesaikan** → **Tutup**
**Harus terlihat:** setiap perubahan status tercatat di riwayat; komentar tampil.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

---

## K. Dokumen, katalog, kunci API

### K1. Berkas dan tanda tangan
**Menu:** Berkas; Tanda tangan
**Harus terlihat:** PDF SPH dari C4 ada di Berkas dan bisa diunduh; halaman Tanda tangan terbuka.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### K2. Kunci API dan Dokumentasi API
**Menu:** Kunci API; Dokumentasi API
**Harus terlihat:** kedua halaman terbuka; Bilal bisa membuat kunci API (hak dari peran Pemasaran untuk situs web).

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

> Pertanyaan: apakah Bilal **memang perlu** membuat kunci API? Kalau tidak, catat sebagai temuan untuk rancangan menu.

### K3. Aplikasi (lisensi)
**Menu:** Aplikasi
**Harus terlihat:** daftar aplikasi berlisensi terbuka; Bilal bisa membuat dan memperpanjang lisensi.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

---

## L. Batas akses

Ketik alamat langsung di bilah alamat browser.

### L1. Keuangan, SDM, pengaturan
**Isian:** buka `/sales/invoices`, `/finance/cash-bank`, `/hr/employees`, `/settings/organizations`, `/admin/users`
**Harus terlihat:** setiap halaman menolak dengan pesan "tidak berhak" atau dialihkan; tidak ada data yang tampil.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### L2. Tidak bisa membuat faktur
**Klik:** di detail SO dari D1, cari tombol **Buat faktur**
**Harus terlihat:** tombol tidak ada (faktur dibuat Bella/Keuangan).

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

---

## M. Portal karyawan

### M1. Login portal
**Menu:** http://localhost:5174
**Isian:** `bilal_seed` / `bilal123456`
**Harus terlihat:** masuk; kartu **Hari ini** berisi tugas lapangan demo "serah terima dokumen ke pelanggan"; menu Kasbon tampil.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### M2. Absensi dan profil
**Klik:** buka profil, slip gaji, cuti
**Harus terlihat:** halaman terbuka tanpa galat; pengajuan cuti bisa dibuat (lalu batalkan).

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

---

## Temuan

| Kode | Langkah | Yang terlihat | Seharusnya | Status |
|---|---|---|---|---|
| BILAL-F1 | | | | |
