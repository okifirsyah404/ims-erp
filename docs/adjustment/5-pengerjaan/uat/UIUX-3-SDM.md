# UIUX-3 Pengecekan UI/UX peran SDM

- Permintaan: Dafrin 05/12 ("check bagian UI/UX di role HR")
- Akun: `hr_seed` (hanya peran SDM; Aqim memegang Pemilik + SDM, jadi tidak
  mewakili tampilan SDM murni). 15 menu: Dasbor, 10 menu SDM, Berkas, 3 menu
  Tanda tangan.
- Kode: **`main` terbaru** (`3e43e690`, sudah memuat #287 All User Interface
  dan #288); migrasi `erp0271` dan `erp0274` diterapkan ke database dev lebih
  dulu.
- Cara: sapuan halaman + form seperti UIUX-1/UIUX-2 (permintaan yang
  mengubah data diblokir: 3 tertahan, yaitu ubah karyawan, arsipkan
  karyawan, batalkan cuti), lalu semua tangkapan layar ditinjau satu per satu.
  Gambar di `.tmp/uiux/hr/` dan `.tmp/uiux/forms-hr/` (lokal).
- Status: **menunggu penilaian Dafrin**

**Yang sudah baik setelah #287:** breadcrumb SDM sudah berbahasa Indonesia
("Beranda › Sumber Daya Manusia › Karyawan"); tombol Tambah berikon; aksi
baris berupa ikon bertooltip; pagination di Karyawan; pesan kosong berikon
dengan penjelasan (Kunjungan lokasi, Penggajian); kotak "Cara pakai" di Rekap
upah freelance jelas.

## Temuan

Kolom **Nilai** diisi Dafrin: ✅ setuju diperbaiki, ❌ bukan masalah, ✏️ catatan.

| No | Menu | Temuan | Tingkat | Masuk tugas | Nilai |
|---|---|---|---|---|---|
| S1 | Dasbor | **Kosong untuk SDM**: hanya "Tidak ada yang bisa ditampilkan untuk peran Anda". Usulan isi: hadir/belum absen hari ini, cuti dan lembur menunggu persetujuan, karyawan yang belum mengisi laporan harian, gaji bulan ini (status), upah freelance belum dibayar | Tinggi | langkah 10 (dasbor per peran) | |
| S2 | Karyawan › Karyawan baru | **Peran organisasi bawaan "Manajer Operasional"**, peran yang tidak dipegang siapa pun di tim; bila tidak diperhatikan, karyawan baru mendapat hak Manajer Operasional. Usulan: tanpa bawaan (wajib dipilih) atau bawaan peran paling sempit | Tinggi | U-7d | |
| S3 | Karyawan › Karyawan baru | Nama lengkap dan Email login tanpa `*`; tombol "Invitasi & buat" nonaktif tanpa penjelasan (kata "Invitasi" sebaiknya "Undang"); Tanggal masuk memakai pemilih tanggal bawaan browser abu-abu ("dd/mm/yyyy") | Sedang | U-7d | |
| S4 | Karyawan (daftar) | Kolom "Tingkat" selalu "Organisasi" (tidak memberi informasi); kolom "Dibuat" tidak dibutuhkan; tanggal "1/12/2026"; deskripsi memakai "company-level" dan "email invitasi" | Sedang | U-8, U-9, U-10 | |
| S5 | Cuti | **Batalkan cuti yang sudah disetujui langsung berjalan tanpa konfirmasi dan tanpa alasan** (ikon ⊘; permintaannya tertahan pengaman uji) | Tinggi | U-2 | |
| S6 | Cuti | Kolom "Dari" berisi rentang ("4 Desember 2026 – 5 Desember 2026"), sebaiknya "Periode" dengan tanggal pendek; filter bulan "mm/yyyy" bawaan browser tanpa label; aksi berbeda antarbaris (⋮ dan ⊘); tombol "Catat cuti" tanpa ikon + (tombol tambah lain berikon) | Sedang | U-8, U-10 | |
| S7 | Cuti › Catat cuti | Jenis cuti bawaan "—" padahal wajib; sisa kuota cuti karyawan tidak ditampilkan saat memilih; tanpa `*`; tombol nonaktif tanpa penjelasan | Sedang | U-7d | |
| S8 | Lembur › Catat lembur | Tanpa `*`; tombol simpan berlabel sama dengan judul ("Catat lembur") dan nonaktif tanpa penjelasan; Jam tanpa satuan/batas | Rendah | U-7d | |
| S9 | Absensi (lembar harian) | 46 baris tanpa pencarian/filter; tombol **"Simpan hari ini" hanya di bawah** setelah 46 baris; karyawan **lapangan dan freelance ikut tampil** (Ade, Fahri) padahal mereka absen lewat check-in lokasi di portal, sehingga bisa tercatat dua kali | Sedang | U-10 | |
| S10 | Jadwal kerja | 46 baris tanpa pencarian/filter; sel "Libur" biru tua penuh paling mencolok di tabel; karyawan tanpa jadwal tidak dibedakan dari yang memang tidak perlu jadwal (lapangan/freelance) | Sedang | U-10 | |
| S11 | Laporan kerja | Kolom "Hari tanpa laporan" menuliskan **semua tanggal dalam teks merah dua baris di setiap baris**, tabel jadi sangat panjang; usulan: jumlah hari (rincian di detail); istilah "Disusulkan" kurang jelas; tanpa pencarian | Sedang | U-10 | |
| S12 | Penggajian | Judul "Ringkasan gaji" ≠ menu "Penggajian"; kata "owner" di deskripsi; tombol "Tambah baris" teknis (usul "Tambah gaji karyawan") | Sedang | U-9 | |
| S13 | Penggajian › Tambah baris | Tanpa `*` (Karyawan, Pokok); tombol Simpan nonaktif tanpa penjelasan; "Potongan lain" terpisah dari kelompok "Potongan absensi"; "Gaji bersih Rp 0,00" memakai sen | Sedang | U-7d, U-8 | |
| S14 | Rekap upah freelance | Uang "Rp 250.000,00" dengan sen; kolom angka Upah/Belum dibayar berisi teks "Dibayar per pekerjaan" untuk borongan; baris borongan sesak (badge, nilai, uraian bertumpuk) | Rendah | U-8, U-10 | |
| S15 | Tugas | Judul "Tugas karyawan" ≠ menu "Tugas"; form: tombol simpan "Tugas baru" mengulang judul, isian wajib tanpa `*` | Rendah | U-7d, U-9 | |
| S16 | Berkas, Tanda tangan | Breadcrumb masih **"Documents"** (bahasa Inggris) di keempat halaman; judul "Dokumen" ≠ menu "Berkas" | Sedang | U-1, U-9 | |
| S17 | Tanda tangan saya › Unggah gambar | Tidak ada umpan balik saat tombol diklik | Rendah | U-7g | |
| S18 | Karyawan, Absensi, Jadwal, Laporan kerja | Data dev berisi banyak karyawan uji ("Ade Teknisi Lepas (M09-18)", "Demo Gaji Absensi (B-39)", "UAT File") sehingga daftar 46 orang terasa ramai; data, bukan tampilan | Rendah | U-12 (seeder) | |

**Catatan peran:** SDM bisa memilih peran organisasi saat membuat karyawan
(S2). Perlu dipastikan apakah SDM memang boleh memberi peran seperti
Keuangan atau Pemilik lewat form ini, atau hanya peran dasar; ini aturan hak
akses, dicek di backend saat U-7d.

## Ringkasan untuk SDM

- **Paling penting:** dasbor kosong (S1), peran bawaan "Manajer Operasional"
  di form karyawan (S2), batalkan cuti tanpa konfirmasi (S5).
- **Paling mengganggu sehari-hari:** halaman 46 baris tanpa pencarian dengan
  tombol simpan di bawah (Absensi, Jadwal, Laporan kerja), dan tanggal merah
  memenuhi Laporan kerja.
- Sisanya masuk pola umum UIUX-perbaikan (tanda `*`, tombol nonaktif, format
  tanggal/uang, istilah).
