# UIUX-2 Sapuan form web-admin dan halaman login

- Lanjutan: [UIUX-1](UIUX-1.md) bagian 6 (keputusan Dafrin 05/12)
- Cakupan yang diminta: (1) semua form termasuk form ubah dan dialog dari halaman detail; (2) simpan form kosong untuk melihat pesan galat; (3) per form: isian, wajib/tidak, jenis isian, urutan, pesan galat. Ditambah halaman login keempat aplikasi.
- Lingkungan: lokal (web-admin :5173, portal karyawan :5174, portal investor :5175, portal pelanggan :4322, backend :3001), database dev PostGIS (:15432)
- Akun: `aqim_seed` (Pemilik, melihat semua form); tanggal sapuan 2026-12-05
- Status: **menunggu penilaian Dafrin** (kolom "Nilai" kosong)

## Cara sapuan dan pengaman data

1. Setiap halaman menu dibuka; semua tombol tindakan di halaman daftar
   (Tambah, Ubah, Catat, Setujui, Tolak, Batalkan, Nonaktifkan, …) diklik satu
   per satu. Rekaman pertama di daftar dibuka halaman detailnya, lalu tombol
   tindakan di sana diklik juga.
2. Form yang terbuka dicatat isiannya dan difoto, lalu tombol simpannya
   ditekan **dalam keadaan seperti saat dibuka** (umumnya kosong) dan pesan
   yang muncul difoto.
3. **Pengaman:** semua permintaan ke server yang mengubah data (simpan,
   hapus, setujui, dll.) **diblokir di browser**. 55 permintaan tertahan.
   Dicek sesudahnya: tidak ada pengguna terhapus, tidak ada perubahan data,
   log audit dua jam terakhir kosong. Karena diblokir, setiap layar yang
   menampilkan "Failed to fetch" adalah efek uji; yang dicatat hanya bahwa
   galat jaringan tampil mentah berbahasa Inggris.
4. Tangkapan layar di `.tmp/uiux/forms/` (lokal, tidak di-commit).

**Cakupan:** 167 tindakan dicoba, **105 form** tercatat (dari daftar dan dari
19 halaman detail), 9 tindakan berjalan tanpa membuka form. **Belum
tercakup** (tombol tidak bisa diklik otomatis, perlu dicek manual): Prospek
detail (Baru, Catat follow-up), Pemotongan Pajak (Pemotongan baru), Request
Investor (Tambah modal dan penarikan), Proyek detail (Tutup Proyek, Tambah
tugas, Unggah, Catat Biaya), Peminjaman detail (Tambah unit, Ajukan
peminjaman), Minta tanda tangan (Kirim permintaan). Form portal karyawan dan
portal pelanggan belum disapu.

## 1. Halaman login (bahan rancangan ulang)

| Aplikasi | Keadaan sekarang |
|---|---|
| Web-admin (:5173) | Kartu dua kolom: kiri "Selamat datang kembali / Masuk ke akun Entragate Anda", form email/username + kata sandi; **kanan gambar rusak** (hanya teks "Entragate") |
| Portal karyawan (:5174) | **Persis sama dengan web-admin**, gambar rusak juga; tidak ada penanda bahwa ini portal karyawan |
| Portal investor (:5175) | Form sama; hanya tambahan tulisan kecil "PORTAL INVESTOR" dan ilustrasi ungu |
| Portal pelanggan (:4322) | Gaya lain sama sekali (gelap, tampilan HP), **bahasa Inggris** ("Create an account", "Sign in", "Track an order without signing in") |
| Ketiga login pertama | Contoh isian masih bawaan templat: "m@example.com atau johndoe" |

**Usulan untuk dirancang (belum diputuskan):** tiap aplikasi punya identitas
yang langsung terlihat: nama aplikasi besar ("Admin ERP", "Portal Karyawan",
"Portal Investor", "Portal Pelanggan"), warna aksen dan ilustrasi berbeda,
kalimat siapa yang memakainya ("Untuk teknisi dan karyawan lapangan …"), dan
tautan "Bukan Anda? Masuk ke portal …" ke aplikasi lain. Contoh isian
disesuaikan ("nama pengguna atau email kantor"). Portal pelanggan diterjemahkan.

## 2. Tindakan tanpa konfirmasi (prioritas tinggi)

Tombol ini langsung mengirim perintah ke server tanpa dialog "yakin?" atau
tanpa meminta alasan (permintaannya tertahan oleh pengaman uji):

| No | Menu | Tombol | Akibat bila tidak sengaja diklik |
|---|---|---|---|
| K1 | CRM › Pelanggan (detail) | Nonaktifkan | Pelanggan nonaktif |
| K2 | Pengadaan › Pemasok (daftar dan detail) | Nonaktifkan (ikon) | Pemasok nonaktif |
| K3 | Keuangan › Daftar Akun | Nonaktifkan (ikon) | Akun buku besar nonaktif |
| K4 | Keuangan › Tutup Periode | Tutup PPN masa; ikon gembok | Masa PPN / periode tertutup |
| K5 | Pengadaan › Permintaan Pembelian (detail) | Setujui | PR disetujui |
| K6 | Barang › Penyesuaian Stok (daftar dan detail) | Ajukan persetujuan, Batalkan (ikon) | Dokumen berpindah status |
| K7 | Langganan › Kontrak lisensi (detail) | Perpanjang | Lisensi diperpanjang |
| K8 | SDM › Cuti | Batalkan (ikon, cuti yang sudah disetujui) | Cuti dibatalkan tanpa alasan |
| K9 | Proyek (detail) | Hapus tugas | Tugas terhapus |
| K10 | Laporan › Arsip Bulanan | Arsipkan bulan | Arsip tidak bisa dibatalkan |
| K11 | Integrasi › Webhook | Kirim sekarang | Event terkirim ulang |

Selain itu, **Batalkan pembayaran beban** (Beban › Batalkan tereksekusi)
punya dialog tetapi tidak meminta alasan.

## 3. Pola form (urut dampak)

| No | Pola | Jumlah kira-kira | Contoh yang sudah baik | Usulan |
|---|---|---|---|---|
| F-1 | **Tombol Simpan nonaktif tanpa penjelasan** – pengguna tidak tahu isian mana yang kurang | ±55 form | Prospek baru (F1), Faktur baru (F15), Terima Stok (F64), Data Investor (F46), Bayar upah freelance (F96): tombol aktif, ringkasan "Ada 2 isian…" + pesan per isian | Tombol tetap aktif; saat ditekan tampil ringkasan dan pesan merah di isian yang kurang |
| F-2 | **Tanda wajib (*) hampir tidak ada**; yang ada hanya "(Opsional)" (kadang "(opsional)", kadang "Wajib." di teks bantuan) | Hampir semua | Terima Stok, Bayar pemasok, Jenis & Tarif Pajak | Semua isian wajib diberi *, keterangan "* wajib diisi" di atas form |
| F-3 | **Validasi tooltip bawaan browser** "Harap isi bidang ini." (satu isian per kali, gaya browser) | ±12 form (Pelanggan, Alamat, Gudang, Kategori, Pemasok, Faktur batal, BAST, Gateway) | – | Pakai pesan aplikasi yang sama dengan F-1 |
| F-4 | **Label tombol simpan tidak tepat** – mengulang judul ("Tugas baru", "Set perkakas baru", "Catatan baru"), terlalu umum untuk aksi berisiko ("Simpan" di Tolak/Tutup PO/Batalkan faktur, "Buat", "Konfirmasi"), atau teknis ("Posting penerimaan"); urutan "Buat … / Batal" terbalik di form Barang/Gudang; beberapa form tanpa tombol Batal | ±30 form | "Batalkan mutasi" (F24) | "Simpan" untuk form biasa; kata kerja spesifik untuk aksi berisiko ("Tolak permintaan", "Tutup PO"); urutan Batal kiri, aksi kanan |
| F-5 | **Uang dan angka diisi sebagai teks** (harga, nilai, saldo, tarif, debit/kredit, nilai kontrak, gaji) | ±15 form | – | Isian uang khusus (Rp, pemisah ribuan) dan angka untuk jumlah |
| F-6 | **Isian tanpa label** (hanya placeholder) atau label teknis: baris jurnal dan klaim, Set perkakas, Penghapusan aset ("Id aset", alasan "Dibusukkan"), Pemotongan pajak, "Slug URL" di urutan pertama, "Placeholder", token `{{…}}` dan `{SEQ:5}` | ±12 form | – | Setiap isian berlabel; istilah teknis diganti atau disembunyikan |
| F-7 | **Satu pilihan dua kontrol** (Cari pelanggan + Pelanggan di SPH, Cari deal + Deal di Proyek, Cari pemasok + Pemasok di PO) dan **referensi berupa teks bebas** (Proyek di PR/PO, Tahun/Bulan) | 6 form | Pilih pelanggan di Faktur | Satu kotak pilihan yang bisa diketik |
| F-8 | **Data teknis di form**: UUID pada pilihan surat jalan dan nomor penerimaan, UUID di breadcrumb halaman detail/ubah, nama variabel server, kode tugas "(M09-18)" di judul | ±8 form | – | Tampilkan nomor dokumen dan nama |
| F-9 | **Pemilih tanggal dua gaya** (komponen aplikasi "5 Des 2026" vs bawaan browser "04/01/2027", "dd/mm/tttt"); isian tanggal abu-abu tampak nonaktif | ±6 form | – | Satu komponen tanggal |
| F-10 | **Dialog terlalu panjang** (Barang, Pemasok, Bayar pemasok, Jenis pajak, Investor) dan isian identitas di bawah unggah foto | ±6 form | – | Form panjang jadi halaman, atau dibagi bagian; identitas di atas |

Temuan tunggal yang perlu dicek: **Ubah tarif pajak** menampilkan toast sukses
"Baris tarif pajak diperbarui" walau permintaannya diblokir (kemungkinan
pesan sukses muncul sebelum server menjawab).

## 4. Rincian per form

Kolom **Nilai** diisi Dafrin: ✅ setuju diperbaiki, ❌ bukan masalah, ✏️ catatan.

### 4.1 CRM, Penjualan, Kas & Bank, Saldo Awal (F1–F25)

| Form | Menu / tombol | Temuan | Tingkat | Nilai |
|---|---|---|---|---|
| F1 | Prospek / Lead baru | Isian telepon/WA sangat sempit; judul "Lead baru" ≠ menu "Prospek"; validasi sudah baik | Sedang | |
| F2 | Prospek detail / Ubah | Telepon sempit; judul "Ubah lead" | Rendah | |
| F3 | Pelanggan / Orang baru | Nama dan Email tanpa *; validasi tooltip browser | Sedang | |
| F4 | Pelanggan detail / Ubah | Wajib tanpa *; simpan tanpa perubahan tanpa umpan balik; "Owner perusahaan" | Sedang | |
| F5 | Pelanggan detail / Tambah alamat | Alamat tanpa *; tooltip browser; alamat jalan sebelum wilayah | Sedang | |
| F6 | SPH / Penawaran baru | Dua kontrol pelanggan; Simpan nonaktif tanpa penjelasan; Perihal/Tanggal tanpa * | Tinggi | |
| F7 | SPH detail / Ubah | Dua kontrol pelanggan; tanpa pesan per isian; UUID di breadcrumb | Sedang | |
| F8 | SPH detail / Tandai batal | Alasan langsung terisi "Harga" | Sedang | |
| F9 | Sales order detail / Buat invoice | "dihitung oleh server"; tanggal tampak nonaktif; invoice/faktur campur | Rendah | |
| F10 | Sales order detail / Buat surat jalan | Tombol nonaktif tanpa penjelasan; tanpa *; "Telp / email" satu teks bebas | Tinggi | |
| F11 | Surat Jalan / Buat surat jalan | Tombol nonaktif; bagian barang muncul setelah SO dipilih tanpa petunjuk | Sedang | |
| F12 | Surat Jalan detail / Tandai diterima | Tanpa *; tanpa tanggal/jam terima | Rendah | |
| F13 | Surat Jalan detail / Retur barang | Pilihan surat jalan berisi UUID; tombol nonaktif | Tinggi | |
| F14 | Retur Penjualan / Retur barang | Tombol nonaktif; tanpa *; daftar barang muncul setelah SJ dipilih | Sedang | |
| F15 | Faktur / Faktur baru | Jatuh tempo pemilih bawaan browser; tanpa tombol Batal; validasi baik | Sedang | |
| F16 | Faktur detail / Batalkan | Tombol "Simpan" untuk pembatalan; tooltip browser | Sedang | |
| F17 | Kas & Bank / Akun baru | Tombol nonaktif; tanpa *; "Akun GL", "(informasional)" | Sedang | |
| F18 | Kas & Bank / Ubah akun | Tanpa umpan balik bila tanpa perubahan | Rendah | |
| F19 | Kas & Bank / Setor pajak | Teks bantuan merah sebelum diisi; masa pajak "11" bukan nama bulan | Sedang | |
| F20 | Kas & Bank / Bayar gaji/BPJS | Label "Utang pajak" padahal isinya utang gaji/BPJS | Sedang | |
| F21 | Kas & Bank / Catat settlement payment gateway | Tanpa penanda wajib; istilah Inggris | Sedang | |
| F22 | Kas & Bank / Pindah dana | "Wajib." di teks bantuan; perlu digulir | Sedang | |
| F23 | Kas & Bank / Transaksi baru | Tanpa penanda; teks bantuan teknis | Sedang | |
| F24 | Kas & Bank / Batalkan mutasi | Sesuai (contoh baik) | Rendah | |
| F25 | Saldo Awal / Tambah baris | Tidak ada petunjuk isi debit ATAU kredit; tanpa penanda | Sedang | |

### 4.2 Akuntansi, Pajak, Investor, Proyek, Tiket, Lisensi (F26–F54)

| Form | Menu / tombol | Temuan | Tingkat | Nilai |
|---|---|---|---|---|
| F26 | Daftar Akun / Akun baru | Tanpa *; tombol nonaktif | Sedang | |
| F27 | Daftar Akun / Ubah akun | Simpan mengirim walau tanpa perubahan | Rendah | |
| F28 | Daftar Akun / Nonaktifkan | Tanpa konfirmasi (K3) | Tinggi | |
| F29 | Jurnal / Entri manual | Kolom baris tanpa label; debit/kredit teks; galat seimbang tampil sebelum diisi | Sedang | |
| F30 | Aturan Posting / baru | Tanpa *; "Nilai pembeda" nonaktif tanpa penjelasan | Sedang | |
| F31 | Aturan Posting / Ubah | Judul salah "Ubah akun" | Sedang | |
| F32 | Pusat Biaya / baru | Tanpa *; tombol nonaktif | Sedang | |
| F33 | Pusat Biaya / Ubah | Sesuai | - | |
| F34 | Aset tetap / Kapitalisasi barang | Label tombol mengulang judul; "Dr/Cr, GR/IR" | Sedang | |
| F35 | Rekonsiliasi / baru | Placeholder seperti nilai terpilih; saldo teks | Rendah | |
| F36 | Utang / Tagihan baru | Tidak ada isian nomor tagihan pemasok; deskripsi salah konteks; tombol "Buat" | Tinggi | |
| F37 | Utang / Bayar pemasok | Dialog panjang; tombol nonaktif (penanda * sudah baik) | Rendah | |
| F38 | Beban / Klaim baru | Karyawan dan Proyek tanpa label | Sedang | |
| F39 | Beban / Ajukan uang muka | Nilai tanpa label; tanpa * | Rendah | |
| F40 | Beban / Batalkan tereksekusi | Teks teknis; tanpa alasan; tombol "Konfirmasi" | Sedang | |
| F41 | Tutup Periode / Tutup PPN masa | Tanpa konfirmasi (K4); tahun/bulan teks | Tinggi | |
| F42 | Tutup Periode / ikon gembok | Tanpa label dan konfirmasi (K4) | Tinggi | |
| F43 | Jenis & Tarif / Tambah | Tarif teks; teks bantuan panjang (penanda baik) | Rendah | |
| F44 | Jenis & Tarif / Ubah | Toast sukses walau tidak tersimpan (perlu dicek) | Sedang | |
| F45 | Catatan Pajak / baru | Tombol "Catatan baru"; "Pratinjau" tidak jelas | Sedang | |
| F46 | Data Investor / Tambah | Contoh baik; jumlah modal teks; dialog panjang | Rendah | |
| F47 | Laporan Investor / baru | Sesuai | - | |
| F48 | Proyek / Buat Proyek | Dua kontrol deal; tanpa *; tombol nonaktif | Sedang | |
| F49 | Proyek detail / Ubah | Judul "Ubah"; PIC kosong menonaktifkan Simpan tanpa tanda | Sedang | |
| F50 | Proyek detail / Batalkan | Alasan tanpa * | Rendah | |
| F51 | Proyek detail / Hapus tugas | Tanpa konfirmasi (K9); form biaya tanpa * | Tinggi | |
| F52 | Proyek detail / Buat BAST | Tanpa *; tooltip browser | Sedang | |
| F53 | Tiket / Buat Tiket | Pelapor dan Keluhan tanpa *; Proyek nonaktif tanpa penjelasan | Sedang | |
| F54 | Kontrak lisensi / baru | Tanpa *; nilai kontrak teks; tombol nonaktif | Sedang | |

### 4.3 Lisensi, Gudang, Barang, Aset, Pemasok (F55–F77)

| Form | Menu / tombol | Temuan | Tingkat | Nilai |
|---|---|---|---|---|
| F55 | Kontrak lisensi detail / Buat SPH | Penanda wajib sebagian; dua kontrol pelanggan; tombol nonaktif; keluar dari konteks kontrak | Tinggi | |
| F56 | Kontrak lisensi / Tambah kunci | Tanpa *; tombol mengulang judul | Sedang | |
| F57 | Aplikasi / baru | Tanpa *; Kode sebelum Nama | Sedang | |
| F58 | Aplikasi / Ubah | Sesuai (Nama tanpa *) | Rendah | |
| F59 | Kunci API / baru | Tombol nonaktif; Nama tanpa * | Rendah | |
| F60 | Gudang / baru | Tooltip browser; tombol "Buat gudang \| Batal" terbalik; foto di atas Kode/Nama | Sedang | |
| F61 | Produk / Barang baru | "Nomor seri" di master barang; harga teks; isian tanpa label; dialog sangat panjang; tombol terbalik | Tinggi | |
| F62 | Komponen / Barang baru | Sama dengan F61 | Tinggi | |
| F63 | Material / Barang baru | Sama dengan F61 | Tinggi | |
| F64 | Terima Stok | Sesuai (contoh baik); tombol sekunder bukan Batal | Rendah | |
| F65 | Penyesuaian Stok / baru | Tanpa *; "minimal satu baris" jauh dari tabel; tanpa Batal | Sedang | |
| F66 | Kategori barang / baru | "Slug URL" pertama; tooltip browser | Sedang | |
| F67 | Kategori barang / Ubah | Sesuai | Rendah | |
| F68 | Peminjaman / baru | Breadcrumb "Assets › Borrowings › New"; tanpa *; tanpa Batal | Tinggi | |
| F69 | Kategori Aset / baru | Tanpa *; tombol nonaktif | Sedang | |
| F70 | Kategori Aset / Ubah | Sesuai (breadcrumb Inggris) | Rendah | |
| F71 | Set Peralatan / baru | Tanpa label; tombol mengulang judul | Sedang | |
| F72 | Penghapusan Aset | Isian tanpa label; "Id aset"; alasan "Dibusukkan" | Tinggi | |
| F73 | Pemasok / baru | Tooltip browser; dialog sangat panjang (tipe email/tel/url sudah benar) | Sedang | |
| F74 | Pemasok / Nonaktifkan | Tanpa konfirmasi (K2) | Tinggi | |
| F75 | Pemasok detail / Ubah | Tooltip browser; UUID di breadcrumb | Sedang | |
| F76 | Pemasok detail / Tambah alamat | Tanpa *; tooltip browser | Sedang | |
| F77 | Pemasok detail / Tambah kontak | Tanpa *; isian telepon sempit | Rendah | |

### 4.4 Pembelian, SDM, Dokumen, Integrasi, Pengaturan (F78–F105)

| Form | Menu / tombol | Temuan | Tingkat | Nilai |
|---|---|---|---|---|
| F78 | Permintaan Pembelian / baru | Tombol nonaktif; tanpa *; Proyek teks bebas | Sedang | |
| F79 | PR detail / Tolak | Alasan tanpa *; tombol "Simpan" | Sedang | |
| F80 | Pesanan Pembelian / baru | Judul Inggris; dua kontrol pemasok; Proyek teks + Proyek (anggaran); tanpa *; tombol nonaktif di halaman panjang | Tinggi | |
| F81 | PO detail / Terima barang | Jumlah diterima kosong (tidak terisi sisa); tanpa * | Sedang | |
| F82 | PO detail / Tutup PO | Alasan tanpa *; tombol "Simpan" | Sedang | |
| F83 | Template Syarat / baru | Tanpa *; "Placeholder" | Rendah | |
| F84 | Template Syarat / Ubah | Token `{{grand_total_pct:50}}` mentah | Rendah | |
| F85 | Penerimaan Barang / Terima barang | Tanpa *; "Posting penerimaan" | Sedang | |
| F86 | Penerimaan detail / Retur barang | Nomor penerimaan UUID; pesan "tidak ada BPB" padahal terpilih | Tinggi | |
| F87 | Retur Pembelian / Retur barang | Tanpa *; tombol nonaktif | Sedang | |
| F88 | Karyawan / baru | Nama dan Email tanpa *; telepon tanpa label; tombol "Invitasi & buat" | Sedang | |
| F89 | Karyawan / Ubah | UUID dan "Edit" di breadcrumb; tombol di kiri bawah | Sedang | |
| F90 | Tugas / baru | Tombol "Tugas baru"; tanpa * | Sedang | |
| F91 | Cuti / Catat cuti | Jenis cuti bawaan "—"; tanpa * | Sedang | |
| F92 | Cuti / Batalkan | Tanpa konfirmasi dan alasan (K8) | Tinggi | |
| F93 | Lembur / Catat | Jam tanpa satuan/batas | Rendah | |
| F94 | Penggajian / Tambah baris | Uang teks; periode tidak jelas | Sedang | |
| F95 | Upah freelance / Batalkan | Pesan wajib muncul sebelum mengetik; "Batalkan" di sebelah "Batal" | Sedang | |
| F96 | Upah freelance / Bayar | Sesuai (contoh baik); kode "(M09-18)" di judul | Rendah | |
| F97 | Tanda tangan saya / Unggah | Tidak ada umpan balik saat diklik | Sedang | |
| F98 | Arsip Bulanan / Arsipkan | Tahun/bulan teks; tanpa konfirmasi (K10) | Sedang | |
| F99 | FAQ / Tambah | Tanpa *; tombol nonaktif | Rendah | |
| F100 | Webhook / Kirim sekarang | Tanpa konfirmasi (K11); pesan Inggris; UUID dan nama variabel | Sedang | |
| F101 | Pengguna / Undang | Tanpa *; galat hanya toast | Sedang | |
| F102 | Pengguna / Ubah peran | Label terpotong; "minimal satu peran" tidak dijelaskan | Rendah | |
| F103 | Nomor Kode / Ubah | Pola berupa token teknis tanpa pembantu | Sedang | |
| F104 | Gateway pembayaran / Tambah | Tooltip browser; "xendit" huruf kecil | Sedang | |
| F105 | Dokumen / Unggah kop surat | Input file bawaan browser; "(opsional)" huruf kecil | Rendah | |

## 5. Usulan langkah berikutnya (belum diputuskan)

1. **Tindakan tanpa konfirmasi (K1–K11)** diperbaiki lebih dulu: dialog
   konfirmasi (dan alasan bila mengubah status dokumen).
2. **Satu pola form baku** (F-1 sampai F-4) disepakati, mengambil contoh
   yang sudah baik (Prospek baru, Terima Stok, Bayar upah freelance), lalu
   diterapkan ke semua form. Ini sejalan dengan aturan baku form langkah 10.
3. Isian uang/angka (F-5), label (F-6), isian ganda (F-7), dan data teknis
   (F-8) dikerjakan bersama perbaikan UIUX-1 P1.
4. **Login:** rancangan per aplikasi dibuat dulu (gambar/mockup) untuk
   disetujui, baru dikodekan.
5. Form yang belum tercakup (daftar di atas) dan form portal karyawan/pelanggan
   dicek manual atau di sapuan berikutnya.
