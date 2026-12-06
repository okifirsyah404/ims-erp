# UAT UI/UX sisa (U-2 … U-25, satu cabang)

- Cabang: `feat/erp-0281-uiux-sisa` (commit lokal, belum di-push)
- Lingkungan: web-admin http://localhost:5173, portal karyawan http://localhost:5174, backend :3001, DB dev (:15432; migrasi U-21 dan U-23 sudah diterapkan)
- Akun: `hr_seed` (`hr123456`), `owner_seed` (`owner123456`), `finance_seed` (`finance123456`), `fahri_seed` / `bella_seed` (`<slug>123456`)
- Belum termasuk: U-1 (menunggu stash gudang), U-6 (Oki). U-7f dan U-10 ditambahkan sebagai D2 dan D3 (06/12).
- Tanggal uji: 2026-12-06, uji manual Dafrin; kelompok A–C Sesuai (06/12)

Isi kolom "Sesuai" per langkah; tulis temuan di tabel kecil di bawahnya (dicatat sebagai `UIUX-sisa-F<n>`).

## Kelompok A: SDM

### A1. U-17 Absensi (ERP-0281)
**Akun:** `hr_seed` · **Menu:** SDM → Absensi
**Klik:** tab Harian → buka pilihan status satu karyawan; tab Rekap bulanan → filter Karyawan, ketik "bel"
**Harus terlihat:** pilihan status tanpa "Cuti"; karyawan lapangan/freelance berlencana "Check-in lokasi"; rekap tersaring ke Bella. Impor berisi status "cuti" ditolak dengan pesan "cuti dicatat lewat menu Cuti".
- [x] Sesuai

### A2. U-19 Kunjungan lokasi (ERP-0282)
**Menu:** SDM → Kunjungan lokasi
**Harus terlihat:** rentang awal Senin s.d. hari ini; filter Proyek berisi PRJ-DEMO-001 dan bisa diketik; filter "Semua status radius / Dalam radius / Di luar radius"; kolom Uang makan dan Catatan terpisah; teks "Masuk 08.05 · belum keluar".
- [x] Sesuai

### A3. U-20 Cuti (ERP-0283)
**Menu:** SDM → Cuti → Catat cuti
**Isi:** ketik "bel" → Bella; pilih jenis cuti (radio); tanggal 3 hari kerja; pilih Sakit tanpa lampiran → Simpan
**Harus terlihat:** dialog lebar; tiap jenis menampilkan "sisa x dari y hari"; "3 hari kerja"; peringatan bila melebihi kuota/bertumpuk; Sakit tanpa berkas → "Cuti sakit wajib melampirkan surat dokter"; dengan PDF tersimpan dan tautan lampiran (ikon klip) muncul di baris. Aksi baris berupa ikon (maks. 4). Batalkan cuti yang sudah disetujui → dialog wajib alasan. Filter Karyawan di atas tabel.
**Portal karyawan** (`fahri_seed`, :5174) → Cuti → pilih Sakit: isian surat dokter wajib, terkirim bersama berkas.
- [x] Sesuai

### A4. U-21 Lembur (ERP-0284)
**Menu:** SDM → Lembur → Catat lembur
**Isi:** Bella, jam mulai 17:00, selesai 19:30
**Harus terlihat:** "Durasi: 2 jam 30 menit"; "Perkiraan upah ± Rp… untuk 2,5 jam (aturan …)" atau "Upah lembur tidak dihitung" bila saklar mati; daftar menampilkan "2 j 30 m" + 17:00–19:30. Detail karyawan → kartu Gaji → periode: isian "Tarif lembur per jam (opsional)"; bila diisi, perkiraan memakai "tarif karyawan". Pembulatan: 1 jam 20 menit dibayar 1 jam.
- [x] Sesuai

### A5. U-22 Laporan kerja (ERP-0285)
**Menu:** SDM → Laporan kerja
**Harus terlihat:** tiga kartu (lengkap / ada yang kosong / belum sama sekali) yang bisa diklik sebagai filter; pemilih periode Minggu ini/Minggu lalu/Bulan ini/Rentang sendiri; kolom "Diisi x dari y hari" dengan bilah, Terlambat, Kosong (lencana jumlah), Nilai terakhir; urutan paling banyak kosong di atas. Ikon mata → halaman rincian karyawan: status per hari, nilai 1–5 berlabel (Pemilik), tombol PDF; Kembali → filter tetap.
- [x] Sesuai

### A6. U-23 Penggajian (ERP-0286)
**Menu:** SDM → Penggajian (judul "Penggajian")
**Isi:** Tambah gaji karyawan → ketik "bel" → isi pokok, tambah tunjangan Transport, potongan Kasbon dan Denda → Simpan
**Harus terlihat:** urutan langkah 1–5 dengan status bulan; kartu ringkasan (jumlah, total bersih, total potongan, karyawan aktif belum punya gaji); dialog dua kolom (Pendapatan | Potongan) dengan gaji bersih langsung terhitung; karyawan yang sudah punya baris tidak ditawarkan lagi. Setelah disetujui Pemilik, slip gaji memuat baris Transport, Kasbon, Denda dan catatan.
- [x] Sesuai

### A7. U-24 Rekap upah freelance (ERP-0287)
**Menu:** SDM → Upah freelance
**Harus terlihat:** kartu ringkasan (freelance, total, sudah dibayar, belum dibayar); filter Proyek dan Karyawan; baris ringkas (borongan berlencana); ikon "Lihat rincian" → halaman per freelance: hari check-in, laporan ada/kosong, "Tidak sah: laporan harian kosong", pekerjaan borongan, riwayat pembayaran (batalkan pembayaran oleh Keuangan ada di sini).
- [x] Sesuai

## Kelompok B: lintas modul

### B1. U-2 Konfirmasi (ERP-0288)
Coba satu per satu: Nonaktifkan pelanggan, Nonaktifkan pemasok, Setujui permintaan pembelian, Ajukan/Batalkan penyesuaian stok, Perpanjang lisensi, Hapus tugas proyek, Tutup PPN / Tutup / Kunci periode, Nonaktifkan akun buku besar, Arsipkan bulan, Kirim ulang webhook.
**Harus terlihat:** dialog dengan akibatnya; Batal tidak mengubah apa pun.
- [x] Sesuai

### B2. U-3 Nama, bukan ID (ERP-0289)
**Menu:** Keuangan → Piutang (aging); Gudang → Penyesuaian stok; Administrasi → Log Audit
**Harus terlihat:** nama pelanggan, nama pengaju, nama pelaku (bukan UUID).
- [x] Sesuai

### B3. U-4 Label, bukan kode (ERP-0290)
**Harus terlihat:** status rekonsiliasi berlabel; jenis dokumen di Berkas berlabel (mis. "Perjanjian Kerja"); kolom sumber jurnal berlabel; metadata Log Audit terformat (Ya/Tidak, uang); pilihan surat jalan/BPB di form retur menampilkan nomor dokumen.
- [x] Sesuai

### B4. U-5 Tombol sesuai hak (ERP-0291)
**Akun:** tanpa hak setujui peminjaman → Aset → Peminjaman: tombol Setujui/Tolak tidak muncul. Matikan backend → aksi apa pun → pesan "Tidak bisa terhubung ke server…".
- [x] Sesuai

### B5. U-8 Format (ERP-0292)
**Harus terlihat:** tanggal "5 Des 2026", tanggal + jam "5 Des 2026 14.30" di tabel; uang tanpa ",00" bila bulat.
- [x] Sesuai

### B6. U-9 Istilah dan judul (ERP-0293)
**Harus terlihat:** judul halaman sama dengan nama menu (mis. Faktur, Kuitansi, Penyesuaian Stok); "Kuitansi" (bukan Kwitansi), "undangan" (bukan invitasi). Menu yang ikut berubah, mohon dinilai: "SPH" → "Penawaran (SPH)", "Templat Syarat", "Kategori Barang". Draf daftar istilah: `docs/adjustment/3-rancangan/daftar-istilah.md` (menunggu persetujuan Oki/Pemilik).
- [x] Sesuai

## Kelompok C

### C1. U-25 Berkas dan Tanda tangan (ERP-0294)
**Menu:** Dokumen → Berkas
**Harus terlihat:** tabel (Nomor, Judul, Jenis, Tanggal, Status, Tanda tangan), tab Semua/Penjualan/Pembelian/SDM/Proyek, filter jenis/status/tanggal, cari langsung; klik baris → panel pratinjau PDF + riwayat tanda tangan; ikon Minta tanda tangan → halaman Tanda tangan dengan dokumen terpilih.
**Menu:** Dokumen → Tanda tangan: satu menu bertab (Menunggu saya dengan jumlah, Saya minta, Semua tanda tangan); Tanda tangani → pratinjau di kiri, metode di kanan; Minta tanda tangan → tenggat bawaan +3 hari kerja. Akun saya → kartu gambar tanda tangan.
**Belum ada:** kolom "Pihak terkait".
- [x] Sesuai

### C2. U-11 Login (ERP-0295)
Keluar → halaman login web-admin, portal karyawan (:5174), portal investor
**Harus terlihat:** panel merek berwarna (biru/hijau/ungu), nama aplikasi besar, untuk siapa, gambar sederhana, contoh isian, tampil/sembunyikan sandi, tautan ke aplikasi lain (bila URL diatur).
- [x] Sesuai

### C3. U-12 Seeder Indonesia (ERP-0296)
Nama baru (Kas kecil, Gudang utama, kategori, perkakas) hanya muncul di database baru; DB dev yang sudah ada tetap memakai nama lama. Seeder belum diuji dua kali di database sementara.
- [x] Dicatat

### C4. U-13 Sapuan pelengkap (ERP-0297)
Portal karyawan: form Cuti, Lembur, Profil berlabel dan bertipe benar; web-admin: konfirmasi cabut sesi, hapus gambar tanda tangan, tolak/batal peminjaman, hapus baris proyeksi kas. Daftar temuan: `UIUX-perbaikan.md` bagian U-13.
- [x] Sesuai

## Kelompok D

### D1. U-7a/b/c/e/g Form baku (ERP-0298)
Buka beberapa form (Pelanggan, SPH, Surat jalan, Pemasok, PO, Terima barang, Barang, Kontrak lisensi, Proyek, Tiket, Peminjaman, Undang pengguna, Nomor kode) → klik Simpan saat kosong.
**Harus terlihat:** tombol tidak abu-abu; ringkasan galat di atas + pesan di bawah isian; tanda `*`; Batal kiri, aksi kanan; pemilih tanggal aplikasi; pelanggan/pemasok bisa diketik. Perubahan perilaku: baris penyesuaian stok berisi barang tanpa jumlah sekarang ditolak (sebelumnya dibuang diam-diam).
- [x] Sesuai

### D2. U-7f Form baku Keuangan, Pajak, Investor (ERP-0299)
**Akun:** `finance_seed` · buka lalu klik Simpan saat kosong: Kas & Bank (rekening baru, mutasi, transfer), Saldo awal (baris), Akun, Jurnal manual, Pusat biaya, Aset tetap, Periode (buat/buka lagi), Rekonsiliasi, Tagihan (baru dan dari PO), Bayar pemasok, Beban, Uang muka, Pembayaran karyawan/freelance, Penyelesaian gateway, Bayar pajak, Jenis pajak, Catatan pajak (buat/ubah), Koreksi pajak, Investor.
**Harus terlihat:** tombol tidak abu-abu; ringkasan galat + pesan per isian; tanda `*`; Batal kiri; rekening kas/bank dan bulan berupa pilihan yang bisa diketik; Bayar pemasok terbagi bagian "Pembayaran" dan "Potongan pajak (PPh)"; batalkan uang muka dan batalkan pembayaran memakai dialog konfirmasi/alasan; anggaran proyek: baris tanpa akun disebut saat Simpan.
- [x] Sesuai

### D3. U-10 Tata letak halaman (ERP-0300)
**Harus terlihat:**
- Keuangan → Laporan: tab per laporan dalam tiga kelompok (Keuangan / Buku besar / Manajemen), bukan satu halaman panjang (D3).
- Aset → Catatan servis: satu tabel dengan kolom Aset, tombol tambah, pencarian (D4).
- Keuangan → Anggaran proyek: petunjuk saat kosong (D5).
- Pajak → Pemotongan: tombol "Tambah" membuka dialog, isian berlabel, periode berupa pilihan (D6).
- Register aset, jenis barang: tidak ada teks terpotong (D7).
- Mutasi barang: kolom Gudang, catatan tidak melebarkan tabel; Penerimaan barang: kolom Gudang; Peminjaman: unit; Faktur: Termin terisi + tanggal terbit; Aturan posting: pencarian (D8).
- SDM → Absensi dan Jadwal: tombol simpan di atas, pencarian/filter (D9).
- Header seragam (judul kiri, tombol utama kanan atas) di Kas & Bank, Gateway, Aset tetap (D1).
- [x] Sesuai

## Catatan saat uji

- 07/12 (Dafrin): sidebar Keuangan 62 menu (25 hanya baca) terasa terlalu panjang. Diputuskan tidak diubah di cabang ini; dirapikan di langkah 10 (rancangan 2.2a) bersama spec Side Nav Oki, setelah PR UI/UX ini.
