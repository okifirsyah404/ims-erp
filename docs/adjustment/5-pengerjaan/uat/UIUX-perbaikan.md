# Daftar perbaikan dari sapuan UI/UX (UIUX-1 dan UIUX-2)

- Sumber: [UIUX-1](UIUX-1.md) (256 halaman, enam akun) dan [UIUX-2](UIUX-2.md) (105 form, empat halaman login), disapu 2026-12-05.
- **Penting:** sapuan dijalankan pada kode **sebelum** #287 (All User Interface, ERP-0267–0273) dan #288 (Prospek, ERP-0274) masuk `main`. Butir yang mungkin sudah beres ditandai **"cek ulang"**; butir yang ikut berubah karena spec Oki ditandai **"ikut spec"**. Selebihnya **"masih terbuka"** (belum dicek ulang di `main` terbaru).
- Sumber teks Inggris (keputusan Dafrin 05/12): **[kode]** teks yang tidak lewat terjemahan; **[istilah]** terjemahan `id` yang memakai kata Inggris; **[data]** isi data contoh seeder.
- Pembagian kerja belum ditentukan; kolom "Modul" menunjuk pemilik modulnya (`user-module-ownership`, peta kode).

## A. Prioritas tinggi: bisa menyebabkan salah tindak atau salah baca data

| No | Perbaikan | Halaman / form | Sumber | Status |
|---|---|---|---|---|
| A1 | **Dialog konfirmasi** (dan alasan bila mengubah status) untuk tindakan yang sekarang langsung berjalan | Nonaktifkan pelanggan; Nonaktifkan pemasok; Nonaktifkan akun buku besar; Tutup PPN masa dan ikon gembok Tutup Periode; Setujui permintaan pembelian; Ajukan dan Batalkan penyesuaian stok; Perpanjang lisensi; Batalkan cuti yang sudah disetujui; Hapus tugas proyek; Arsipkan bulan; Kirim ulang webhook; alasan pada Batalkan pembayaran beban | UIUX-2 K1–K11 | masih terbuka |
| A2 | **Nama, bukan ID**, di kolom orang dan pelanggan | Piutang (kolom Pelanggan `01a222ea-…`); Penyesuaian stok ("Diajukan oleh"); Log Audit ("Pelaku", "Sasaran") | UIUX-1 T1, T3, T4 | masih terbuka (T1, T3 dicek dari gambar) |
| A3 | **Nomor dokumen, bukan UUID**, di pilihan dan breadcrumb | Retur dari surat jalan (pilihan surat jalan); Retur dari BPB (nomor penerimaan); breadcrumb halaman detail/ubah (SPH, Pemasok, Karyawan, Penyesuaian stok) | UIUX-2 F13, F86, F7, F75, F89 | masih terbuka |
| A4 | **Kunci terjemahan dan kode internal tidak tampil** [kode] | Rekonsiliasi `finance.reconciliation.status.draft`; Log aktivasi `result.scheduled`; Nomor Kode `numbering.type.*` dan nama tabel `customer.code_numberings`; Pengaturan Dokumen `document.signature_request_expiry_days` + "(ERP-0048)"; Berkas jenis `employment_agreement`; Jurnal sumber `procurement / goods_receipt`; Mutasi rujukan `purchase_return:01a2…`; Log Audit metadata (ProductId, AcquisitionCost); judul "(M09-18)" | UIUX-1 T2, T5–T7, T9, T18, 4.3; UIUX-2 F96 | masih terbuka |
| A5 | **Utang:** tambah kolom Pemasok; periksa "Belum dibayar 0" padahal total 832.500 tanpa pembayaran | `/finance/payables` | UIUX-1 T8 | masih terbuka, cek data dulu |
| A6 | **Pesan sukses palsu:** Ubah tarif pajak menampilkan "diperbarui" walau tidak tersimpan | Pajak › Jenis & Tarif › Ubah | UIUX-2 F44 | masih terbuka, cek dulu |
| A7 | **Galat jaringan diterjemahkan:** "Failed to fetch" tampil mentah | semua form (terlihat saat server tidak terjangkau) | UIUX-2 | masih terbuka |
| A8 | **Tombol hanya untuk yang berhak:** Setujui/Tolak/Batal di daftar Peminjaman tampil untuk semua | `components/assets/borrowing-list.tsx` | UIUX-1 R1 | masih terbuka |
| A9 | **Penanda dan teks untuk yang bukan staf teknis:** peringatan berisi nama variabel server (`WAHA_*`, `N8N_WEBHOOK_URL`), pesan "The n8n webhook is not configured" | WhatsApp AI, Webhook | UIUX-1 4.4; UIUX-2 F100 | ikut spec (WA-4 Automation menghapus WhatsApp/n8n) |

## B. Pola form baku (semua form)

| No | Perbaikan | Contoh / jumlah | Sumber | Status |
|---|---|---|---|---|
| B1 | **Tombol Simpan tetap aktif**; saat ditekan tampil ringkasan "Ada n isian yang perlu diperbaiki" + pesan merah di tiap isian (pola Prospek baru, Terima Stok, Bayar upah freelance) | ±55 form menonaktifkan Simpan tanpa penjelasan | UIUX-2 F-1 | masih terbuka |
| B2 | **Tanda * pada isian wajib** + keterangan "* wajib diisi"; "(Opsional)" seragam huruf besar | hampir semua form | UIUX-1 P6; UIUX-2 F-2 | masih terbuka |
| B3 | **Ganti pesan bawaan browser** "Harap isi bidang ini." dengan pesan aplikasi | Pelanggan, Alamat, Gudang, Kategori barang, Pemasok, Batalkan faktur, BAST, Gateway | UIUX-2 F-3 | masih terbuka |
| B4 | **Label tombol:** "Simpan" untuk form biasa, kata kerja spesifik untuk aksi berisiko ("Tolak permintaan", "Tutup PO", "Batalkan faktur"); tidak mengulang judul; urutan Batal kiri, aksi kanan; setiap form punya Batal | ±30 form (Barang/Gudang terbalik; "Tugas baru", "Catatan baru", "Posting penerimaan", "Buat", "Konfirmasi") | UIUX-2 F-4 | masih terbuka |
| B5 | **Isian uang dan angka khusus** (Rp, pemisah ribuan; angka untuk jumlah) | harga barang, nilai, saldo, tarif, debit/kredit, nilai kontrak, gaji, modal investor | UIUX-2 F-5 | masih terbuka |
| B6 | **Setiap isian berlabel** (bukan hanya placeholder) dan tanpa istilah teknis | baris jurnal dan klaim beban; Set perkakas; Penghapusan aset ("Id aset", alasan "Dibusukkan"); Pemotongan pajak; "Slug URL" di urutan pertama; "Placeholder"; token `{{…}}` dan `{SEQ:5}` | UIUX-1 4.2–4.3; UIUX-2 F-6 | masih terbuka |
| B7 | **Satu kotak pilihan yang bisa diketik** untuk satu pilihan; referensi bukan teks bebas | SPH (Cari pelanggan + Pelanggan), Proyek (Cari deal + Deal), PO (Cari pemasok + Pemasok; Proyek teks + Proyek anggaran), PR (Proyek teks), Arsip/Tutup Periode (tahun/bulan diketik) | UIUX-1 P9; UIUX-2 F-7 | masih terbuka |
| B8 | **Satu komponen tanggal** (tanpa pemilih bawaan browser, tanpa tampilan abu-abu seperti nonaktif) | Faktur jatuh tempo, PR, PO, Piutang, Buat invoice | UIUX-2 F-9 | masih terbuka |
| B9 | **Form panjang dibagi bagian atau jadi halaman**; identitas di atas unggah foto | Barang/Komponen/Material, Pemasok, Bayar pemasok, Jenis pajak, Data investor, Gudang | UIUX-2 F-10 | masih terbuka |
| B10 | **Perbaikan isi form tertentu** | Tagihan pemasok tanpa isian nomor tagihan pemasok (F36); Terima barang: jumlah diterima tidak terisi sisa (F81); Tandai batal SPH: alasan langsung terisi "Harga" (F8); Bayar gaji/BPJS berlabel "Utang pajak" (F20); judul "Ubah akun" di Aturan Posting (F31); Setor pajak menampilkan masa "11" (F19); "Nomor seri" di master barang (F61–F63); Jurnal: galat "Debit harus sama dengan kredit" tampil sebelum diisi (F29); Cuti: jenis cuti bawaan "—", sisa kuota tidak tampil (F91); Saldo Awal: petunjuk isi debit atau kredit (F25); Undang pengguna: galat hanya toast (F101) | UIUX-2 4.1–4.4 | masih terbuka |

## C. Teks, istilah, dan format

| No | Perbaikan | Contoh | Sumber | Status |
|---|---|---|---|---|
| C1 | **Breadcrumb dari nama menu**, bukan dari alamat URL [kode] | 116 dari 256 halaman ("Cash bank", "Assets › Borrowings", "Admin › Users", "Documents"); grup induk hilang di Pengaturan/Integrasi | UIUX-1 P2 | masih terbuka; satu berkas `components/layout/build-crumbs.ts` (label dari `nav-config.ts`) |
| C2 | **Judul halaman = nama menu = breadcrumb** | Prospek/"Daftar lead", Faktur/"Invoice", Kuitansi/"Kwitansi", Stok/"Saldo stok", Mutasi/"Pergerakan stok", Material/"Bahan", Set Peralatan/"Set Perakas", Pesanan Pembelian/"Purchase order", Beban/"Klaim biaya", Berkas/"Dokumen", Penggajian/"Ringkasan gaji", Daftar Akun/"Bagan Akun", Tutup Periode/"Penutupan Periode", Tiket/"Tiket Servis" | UIUX-1 P3 | masih terbuka (Prospek: cek ulang setelah #288) |
| C3 | **Glosarium istilah Indonesia** lalu locale `id` disamakan [istilah] | Invoice→Faktur, Sales order→Pesanan Penjualan, Purchase order→Pesanan Pembelian, Lead→Prospek, Deal, Owner→Pemilik, settlement, payment gateway, Request, Placeholder, Template, company-level, "QUOTATION" | UIUX-1 P4 | masih terbuka; selaraskan dengan `GLOSSARY.md` (#289) |
| C4 | **Satu format tanggal di tabel** ("5 Des 2026", jam bila perlu); tanpa ISO dan timestamp mentah | Dasbor (`2026-11-28T19:11:01.231Z`), Kas & Bank, Jurnal, Saldo Awal, Rekonsiliasi, Piutang, Utang, Aset tetap, Berkas, Karyawan, Pengguna | UIUX-1 P5, T19 | masih terbuka |
| C5 | **Angka dan uang seragam**: jumlah stok tanpa desimal bila bulat ("3", bukan "3.000"); uang tanpa ",00"; koma desimal Indonesia ("0,24") | Stok, Penyesuaian stok, Upah freelance, Penggajian, Pengaturan penggajian | UIUX-1 P5, T13 | masih terbuka |
| C6 | **Teks buatan backend dalam bahasa Indonesia** [kode] | deskripsi jurnal otomatis ("Goods receipt…", "Payroll…"), rincian log aktivasi ("Renewal activated…") | UIUX-1 T9, T5 | masih terbuka |
| C7 | **Data contoh seeder dalam bahasa Indonesia** [data] | "Petty cash", "Global warehouse", kategori "Cabling and materials", kategori aset, nilai pembeda aturan posting (furniture, vehicle) | UIUX-1 4.2–4.3 | dikerjakan U-12 (06/12), belum diuji di database sementara |
| C8 | **Pesan kosong dan placeholder sesuai halaman** | Garansi memakai teks Proyek; Uang Muka memakai teks Faktur; Pembayaran Investor pesan kosong ganda | UIUX-1 T15, T16 | ikut spec untuk Garansi (dipindah ke detail proyek); Uang Muka masih terbuka |

## D. Tata letak halaman

| No | Perbaikan | Halaman | Sumber | Status |
|---|---|---|---|---|
| D1 | **Header seragam**: judul + deskripsi di atas kartu, tombol utama kanan atas, filter/pencarian di bawahnya | Peminjaman (judul di kartu), Retur Penjualan/Pembelian dan Gateway (tombol kiri), Kunci API dan Kas & Bank (tombol di kartu), Aset tetap (tombol dua kali), lebar berbeda (Anggaran proyek, Kunjungan lokasi, PPh 21) | UIUX-1 P7 | cek ulang (#287 merapikan kartu) |
| D2 | **Ikon aksi berlabel/tooltip**, posisi tetap antar baris | Daftar Akun, Utang, Jurnal, Tutup Periode, Penyesuaian stok, Cuti | UIUX-1 P8 | cek ulang (#287 memasang tooltip) |
| D3 | **Laporan Keuangan dibagi tab** per laporan | `/finance/reports` (±6.000 px) | UIUX-1 T10 | masih terbuka |
| D4 | **Catatan Servis satu tabel** dengan kolom Aset, tombol tambah, pencarian | `/assets/service-records` | UIUX-1 T14 | masih terbuka |
| D5 | **Anggaran proyek** diberi petunjuk saat kosong | `/finance/project-budgets` | UIUX-1 T11 | masih terbuka |
| D6 | **Pemotongan Pajak**: form dipindah ke dialog, isian berlabel | `/finance/tax/withholding` | UIUX-1 T12 | masih terbuka |
| D7 | **Kartu yang memotong teks** jadi tabel atau kartu lebar | Gudang, Produk, Komponen, Material, Register Aset, Berkas | UIUX-1 P10 | masih terbuka; Produk/Gudang ikut spec (WA-5, WA-7) |
| D8 | **Tabel yang melebar/kurang kolom kunci** | Mutasi Barang (melebar, tanpa Gudang), Penerimaan Barang (tanpa Gudang), Peminjaman (tanpa unit), Faktur (Termin kosong, tanpa tanggal), Karyawan (kolom "Tingkat" selalu sama), Aturan Posting (60 baris tanpa pencarian) | UIUX-1 4.2–4.4 | masih terbuka |
| D9 | **Absensi**: tombol simpan di atas, pencarian/filter; karyawan lapangan/freelance dipisah | `/hr/attendance`, `/hr/schedule` | UIUX-1 4.4 | masih terbuka |
| D10 | **Dasbor**: kartu Organisasi | `/` | UIUX-1 4.1 | ikut spec (WA-1 General menghapusnya) |

## E. Halaman login

| No | Perbaikan | Sumber | Status |
|---|---|---|---|
| E1 | **Rancang ulang login per aplikasi** supaya mudah dibedakan: nama aplikasi besar (Admin ERP, Portal Karyawan, Portal Investor, Portal Pelanggan), warna aksen dan ilustrasi berbeda, kalimat untuk siapa aplikasinya, tautan "Bukan Anda? Masuk ke portal …" | UIUX-2 bagian 1 (keputusan Dafrin 05/12) | dikerjakan U-11 (06/12, RU-5: langsung halaman), belum diuji di peramban |
| E2 | **Gambar login rusak** di web-admin dan portal karyawan | UIUX-2 bagian 1 | dikerjakan U-11 (06/12): `/hero.png` yang tidak ada diganti panel merek dengan ilustrasi SVG |
| E3 | **Contoh isian** "m@example.com atau johndoe" diganti ("nama pengguna atau email kantor") | UIUX-2 bagian 1 | dikerjakan U-11 (06/12) |
| E4 | **Portal pelanggan diterjemahkan** ("Create an account", "Sign in", …) | UIUX-2 bagian 1; temuan NM-8f | masih terbuka (bersama B-38) |

## F. Belum tercakup sapuan (dicek manual nanti)

- Tombol yang tidak bisa diklik otomatis: Prospek detail (Baru, Catat
  follow-up), Pemotongan baru, Tambah modal dan penarikan, Proyek detail
  (Tutup Proyek, Tambah tugas, Unggah, Catat Biaya), Peminjaman detail (Tambah
  unit, Ajukan peminjaman), Kirim permintaan tanda tangan.
- Form portal karyawan dan portal pelanggan.
- Peran selain Pemilik untuk form (tombol yang tampil per peran).

## G. Tidak perlu dirapikan sekarang (diubah atau dihapus oleh spec Oki)

Laporan › Arsip Bulanan, Garansi (daftar), Langganan & Lisensi (daftar
kontrak, aktivasi; aplikasi pindah ke Pengaturan), Nilai Persediaan, WhatsApp
AI, Katalog Website, Kunci API (jadi satu tabel kunci), Webhook (WA-4
Automation), form Prospek (sudah diganti #288).

## Usulan urutan

1. **A** (konfirmasi, data teknis, nama bukan ID, tombol berhak) dan **C1**
   breadcrumb: murah, dampak besar.
2. **B1–B4** satu pola form baku, diterapkan per modul; sejalan dengan aturan
   baku form langkah 10.
3. **C2–C5** setelah glosarium istilah disepakati dengan Oki dan Pemilik.
4. **D** dan sisa **B** per halaman, bersama penataan menu langkah 10.
5. **E** login: mockup → disetujui → dikodekan.
6. Sebelum mulai tiap kelompok, butir "cek ulang" dicocokkan dulu di `main`.

Rencana pengerjaan per tugas (U-1 sampai U-13, fase, berkas, pemilik): [`4-rencana-kerja/rencana-perbaikan-uiux.md`](../../4-rencana-kerja/rencana-perbaikan-uiux.md).

## H. Tambahan dari pengecekan peran SDM (UIUX-3, 05/12, di `main` sesudah #287)

Rincian: [UIUX-3-SDM.md](UIUX-3-SDM.md). Butir baru di luar daftar di atas:

| No | Perbaikan | Halaman | Status |
|---|---|---|---|
| H1 | Dasbor SDM berisi angka kerja harian (hadir/belum absen, cuti dan lembur menunggu, laporan harian belum diisi, status gaji bulan ini, upah freelance belum dibayar) | `/` peran SDM | masih terbuka (langkah 10, dasbor per peran) |
| H2 | Form Karyawan baru tanpa peran bawaan "Manajer Operasional" (wajib dipilih); pastikan peran apa yang boleh diberikan SDM | Karyawan › Karyawan baru | masih terbuka (U-7d) |
| H3 | Absensi: karyawan lapangan/freelance tidak masuk lembar harian kantor; tombol simpan dan pencarian di atas | `/hr/attendance` | masih terbuka (U-10) |
| H4 | Laporan kerja: jumlah hari tanpa laporan, bukan daftar tanggal merah | `/hr/work-reports` | masih terbuka (U-10) |

Dikonfirmasi masih ada di `main`: batalkan cuti tanpa konfirmasi (A1), breadcrumb "Documents" (C1), tanda wajib dan tombol nonaktif di form SDM (B1, B2), tanggal dan uang dengan sen (C4, C5).

### H+. Uji manual Dafrin, Data karyawan (06/12)

Tujuh temuan (peran ganda dengan kotak centang, data diri, tombol Detail,
tampilan arsip, ekspor galat 500, tata letak form Ubah, dialog Tambah
rekening): [UIUX-3 D1–D7](UIUX-3-SDM.md), dikerjakan sebagai **U-14**
([rencana](../../4-rencana-kerja/rencana-perbaikan-uiux.md)), menunggu RU-6 dan RU-7.

### H++. Uji manual Dafrin, Tugas (06/12)

Halaman Tugas: data contoh (sudah dibuat lewat API di DB dev), tambah tugas
sebagai halaman baru atau dialog lebar, karyawan dengan kotak pilihan bisa
dicari, isian judul/rincian lebih besar, pemilih tanggal aplikasi, daftar
tugas per karyawan: [UIUX-3 D8–D13](UIUX-3-SDM.md), dikerjakan sebagai
**U-15** (RU-8: dialog lebar dua kolom; RU-9: bagian Tugas di detail karyawan). Tambahan Dafrin: filter Karyawan di daftar Tugas dan semua pilihan karyawan di halaman SDM memakai kotak pilihan yang bisa diketik (tabel tetap).

### H+++. Uji manual Dafrin, Jadwal kerja (06/12)

Hapus jadwal sekaligus (pilih banyak), Isi dari pola dengan kotak pilihan
karyawan yang bisa diketik, arti "Nama shift", dialog terlalu kecil:
[UIUX-3 D15–D18](UIUX-3-SDM.md), dikerjakan sebagai **U-16**, menunggu RU-10 dan RU-11.

### H++++. Kunjungan lokasi dan pemilih karyawan (06/12)

- **U-18:** satu kotak pilihan karyawan yang bisa diketik untuk semua halaman
  (jawaban atas pertanyaan Dafrin kenapa kebanyakan pemilih karyawan bukan
  pilihan yang bisa dicari).
- **U-19:** Kunjungan lokasi: filter proyek kosong karena SDM tidak punya hak
  baca proyek (403), rentang bawaan minggu ini, kolom Uang makan dan Catatan,
  filter status. Rincian [UIUX-3 D21–D27](UIUX-3-SDM.md).

### H+5. Cuti (06/12)

Pencarian nama karyawan, aksi sebagai ikon tanpa titik tiga, Catat cuti dengan kotak pilihan karyawan, jenis cuti radio button berisi sisa kuota, dialog lebar, jumlah hari dan peringatan bentrok/kuota, kolom Periode, konfirmasi batal: [UIUX-3 D28–D35](UIUX-3-SDM.md), **U-20**, menunggu RU-13 dan RU-14.

### H+6. Lembur (06/12)

Jam mulai–selesai dengan durasi otomatis, perkiraan upah, tarif per karyawan opsional, kotak pilihan karyawan: [UIUX-3 D36–D39](UIUX-3-SDM.md), **U-21**, menunggu RU-15 dan RU-16. Cuti: RU-13 (maks. 4 ikon) dan RU-14 (surat dokter wajib untuk Sakit) diputuskan.

### H+7. Laporan kerja (06/12)

Dirancang ulang: ringkasan kelengkapan, satu pemilih periode, filter, kolom
ringkas (Diisi x dari y, Terlambat, Kosong sebagai jumlah), rincian di halaman
sendiri dengan status per hari dan penilaian berlabel:
[UIUX-3 D40–D48](UIUX-3-SDM.md), **U-22**, menunggu RU-17. Lembur: RU-15 dan
RU-16 diputuskan.

### H+8. Penggajian dan Rekap upah freelance (06/12)

- **U-23 Penggajian:** dialog lebar dua kolom (Pendapatan/Potongan, gaji bersih
  langsung), kotak pilihan karyawan, petunjuk Catatan (tercetak di slip),
  potongan dan tunjangan rinci (RU-18), urutan langkah bulan dan kartu
  ringkasan, kolom dikelompokkan.
- **U-24 Rekap upah freelance:** halaman rincian per freelance (hari, alasan
  sah/tidak, borongan, riwayat pembayaran), ringkasan dan filter (RU-19).
- Rincian [UIUX-3 D49–D58](UIUX-3-SDM.md). Laporan kerja: RU-17 diputuskan.

## U-13 Sapuan pelengkap (06/12)

Dicek dengan membaca kode (bukan peramban): form portal karyawan, form portal
pelanggan, dan tombol berisiko di web-admin yang belum memakai `useConfirm`
(di luar cakupan U-2). Hanya perbaikan kecil yang aman langsung dikerjakan.

| No | Aplikasi / berkas | Temuan | Tindakan |
|---|---|---|---|
| S13-1 | web-employee `routes/_authed.leave.tsx` | Label Jenis cuti, Alasan, Tanggal mulai/selesai tidak terhubung ke isian (tanpa `htmlFor`/`id`); pilihan jenis cuti tanpa teks pengisi; tanggal tidak wajib; tanggal selesai bisa sebelum tanggal mulai; tombol Ajukan nonaktif tanpa penjelasan | Diperbaiki: `id`/`htmlFor`, pengisi "Pilih jenis cuti", tanggal `required`, tanggal selesai `min` = tanggal mulai, teks di samping tombol ("Pilih jenis cuti dulu." / "Lampirkan surat dokter dulu.") |
| S13-2 | web-employee `routes/_authed.overtime.tsx` | Label Tanggal kerja, Jam, Alasan tidak terhubung; tanggal dan jam tidak wajib | Diperbaiki: `id`/`htmlFor`, `required`, `inputMode='decimal'` untuk jam |
| S13-3 | web-employee `routes/_authed.profile.tsx` | Label tidak terhubung; Telepon `type` teks; tanpa `autocomplete` | Diperbaiki: `id`/`htmlFor`, Telepon `type='tel'`, `autocomplete` (nickname, tel, street-address, postal-code) |
| S13-4 | web-employee `components/profile/account-security-card.tsx` | Label kata sandi lama/baru/ulangi tidak terhubung | Diperbaiki: `id`/`htmlFor` |
| S13-5 | web-employee `routes/_authed.projects.$projectId.tsx` | Isian berkas bukti berlabel "Selfie" (salah); label Jenis, Tugas, Catatan tidak terhubung; tombol Check-in nonaktif tanpa penjelasan | Diperbaiki: label "Berkas (foto atau PDF)", `id`/`htmlFor`, teks "Untuk check-in: bagikan lokasi, ambil selfie, dan pilih lokasi kerja hari ini." saat tombol belum bisa dipakai |
| S13-6 | web-employee dan web-admin `components/password-input.tsx` | Tombol tampil/sembunyikan kata sandi berlabel bahasa Inggris tetap ("Show password") | Diperbaiki: memakai `auth:login.showPassword` / `login.hidePassword` (en + id) |
| S13-7 | web-employee `routes/_authed.reports.tsx`, `account-security-card.tsx` | Tombol Simpan laporan / Ganti kata sandi nonaktif saat isian kosong (pola RU-3 meminta tombol tidak dinonaktifkan) | Dicatat, belum diperbaiki: perlu validasi per isian (pola P7-6), lebih dari perbaikan kecil; ikut U-7 untuk portal karyawan |
| S13-8 | web-customer-portal (pencarian di Pesanan, Tiket, Dokumen, Cari, Bantuan) | Kotak pencarian hanya punya teks pengisi, tanpa label untuk pembaca layar | Diperbaiki: `aria-label` sama dengan teks pengisi |
| S13-9 | web-customer-portal (semua form) | Jenis isian sudah tepat (email, tel, password, `autocomplete`, `inputmode`); seluruh teks masih bahasa Inggris | Dicatat, belum diperbaiki: penerjemahan portal pelanggan ikut B-38 (E4) |
| S13-10 | web-admin `components/account/sessions-table.tsx` | Cabut satu sesi dan "Keluarkan semua perangkat lain" langsung jalan tanpa konfirmasi | Diperbaiki: `useConfirm` (destruktif) dengan penjelasan "Perangkat tersebut harus masuk lagi." |
| S13-11 | web-admin `components/account/signature-image-card.tsx` | Hapus gambar tanda tangan tanpa konfirmasi | Diperbaiki: `useConfirm` |
| S13-12 | web-admin `components/assets/borrowing-list.tsx` | Tolak dan Batalkan permintaan peminjaman tanpa konfirmasi | Diperbaiki: `useConfirm` untuk Tolak dan Batalkan (Setujui, Serahkan, Tutup tetap langsung) |
| S13-13 | web-admin `components/finance/cash-forecast-report.tsx` | Hapus baris proyeksi kas tanpa konfirmasi | Diperbaiki: `useConfirm` |
| S13-14 | web-admin pembalikan kas/bank, batal perjanjian investor, tolak permintaan investor, batal setoran pajak, batal upah freelance | Sudah lewat dialog alasan (`ReasonDialog`) | Tidak perlu diubah |
| S13-15 | web-admin `components/finance/posting-rules-page.tsx` | Nilai pembeda aturan posting tampil sebagai kode (`vehicle`, `furniture`, `cash`) | Diperbaiki (bersama U-12): jenis aset dan metode bayar tampil dengan labelnya ("Kendaraan", "Tunai") |
| S13-16 | Tombol per peran selain Pemilik, tombol yang tidak bisa diklik otomatis (bagian F) | Butuh peramban dan akun per peran | Dicatat, belum diperbaiki: dicek saat uji manual |
