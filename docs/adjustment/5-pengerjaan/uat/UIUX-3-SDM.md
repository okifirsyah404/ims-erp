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

## Temuan uji manual Dafrin: Data karyawan (06/12)

Dicek di browser oleh Dafrin; fakta kode dicocokkan di `main` (`3e43e690`).
Dikerjakan sebagai **U-14** di [rencana perbaikan UI/UX](../../4-rencana-kerja/rencana-perbaikan-uiux.md).

| No | Temuan Dafrin | Fakta di kode | Tingkat |
|---|---|---|---|
| D1 | **Peran di form karyawan harus bisa lebih dari satu (kotak centang)** | Form Karyawan baru memakai satu dropdown "Peran organisasi" (`components/hr/employee-create-dialog.tsx`, `useGrantableOrgRoles`); di form Ubah, peran hanya tampil sebagai lencana. Pola kotak centang sudah ada di `components/admin/user-roles-dialog.tsx` (Ubah peran, P7-4) | Tinggi |
| D2 | **Form Ubah karyawan: bagian Identitas terlalu banyak ruang kosong, tata letak perlu diperbarui** | `components/hr/employee-edit-form.tsx`: kartu Identitas setinggi kartu Kepegawaian tetapi isinya 5 isian (ruang kosong besar); teks bantuan panjang di Kepegawaian; tombol Simpan/Batal di kiri bawah di luar kartu; breadcrumb "… › 01a2318b-… › Edit" (UUID dan "Edit") | Sedang |
| D3 | **Tabel karyawan perlu tombol Detail** | `components/hr/employee-list.tsx`: aksi baris hanya Ubah dan Arsipkan | Sedang |
| D4 | **Data diri (Jenis kelamin, Tempat lahir, Tanggal lahir, Status pernikahan) tampil di detail tetapi tidak ada di form tambah, form ubah, maupun di halaman akun sendiri `/accounts`** | Data diri disimpan di **akun login** (`auth.users`), bukan di data karyawan (ERP-0034): kontrak HR `gender`/`maritalStatus` "kept on the login, only stored once the employee has one". Saat ini hanya diisi karyawan ketika mengklaim undangan (`components/form/claim-personal-fields.tsx`) dan ditampilkan di `components/hr/employee-account-card.tsx`. Form ubah sengaja tidak memuatnya; `/accounts` tidak punya kartu data diri | Tinggi |
| D5 | **Tombol Arsipkan: karyawan yang diarsipkan tampil di mana?** | Arsipkan = hapus lunak (`DELETE /human-resources/employees/:id`, `lib/hr-api.ts`); setelah itu karyawan hilang dari daftar dan **tidak ada tampilan arsip maupun tombol pulihkan** | Sedang |
| D6 | **Ekspor tidak berfungsi** | `GET /human-resources/employees/export` (dipanggil `ExportListButton` di `employee-list.tsx`) **dibalas galat 500** (dicoba 06/12 dengan `hr_seed`); penyebab dicari saat pengerjaan (kemungkinan terkait parameter urutan/daftar baru dari #287) | Tinggi |
| D7 | **Dialog Tambah rekening di detail karyawan terlalu kecil** | `components/hr/employee-salary-cards.tsx`: `DialogContent` lebar bawaan | Rendah |

## Temuan uji manual Dafrin: Tugas (`/hr/tasks`, 06/12)

Dikerjakan sebagai **U-15** di [rencana perbaikan UI/UX](../../4-rencana-kerja/rencana-perbaikan-uiux.md).

| No | Temuan Dafrin | Fakta di kode | Tingkat |
|---|---|---|---|
| D8 | **Halaman Tugas kosong**, perlu data contoh | Tidak ada tugas SDM di DB dev. **Sudah dibuat 06/12 lewat API** (akun `hr_seed`, permintaan resmi): 9 tugas untuk 9 karyawan kantor, terdiri dari 6 terbuka (1 lewat tenggat 3/12, 1 tenggat hari ini 6/12, 1 tanpa tenggat), 2 selesai, 1 dibatalkan. Seeder belum memuatnya | - |
| D9 | **Tambah tugas lewat dialog merepotkan saat memilih karyawan; harus halaman baru** | Form "Tugas baru" berupa dialog kecil di `routes/_authed/hr/tasks/index.tsx` (Karyawan, Tugas, Rincian, Tenggat). **Bertentangan dengan aturan spec Oki "All User Interface"** (semua tombol Tambah membuka dialog, rute `/new` dihapus di #287) dan WA-6-1 ("UI stays as it is for now") → keputusan RU-8 | Sedang |
| D10 | **Pilih karyawan (dan tugas) dengan kotak pilihan yang bisa dicari** | Karyawan dipilih dengan `EmployeeSelect` (dropdown biasa) dari 46 karyawan | Sedang |
| D11 | **Isian judul tugas dan rincian terlalu kecil** | Judul satu baris, rincian textarea ±3 baris | Rendah |
| D12 | **Tanggal tenggat** | Pemilih tanggal bawaan browser abu-abu "dd/mm/yyyy" (bukan komponen tanggal aplikasi) | Rendah |
| D13 | **Daftar tugas per karyawan: belum tahu bentuknya** | Karyawan melihat tugasnya sendiri di portal karyawan (`apps/web-employee` "Tugas saya", `GET /human-resources/me/tasks`); di web-admin detail karyawan tidak punya bagian tugas, halaman Tugas punya filter Karyawan → keputusan RU-9 | - |
| D14 | **Filter Karyawan di daftar Tugas sulit bila karyawan lebih dari 10**: harus memilih dari dropdown panjang; perlu kotak pilihan yang bisa diketik, tabel tetap dipakai | Filter memakai dropdown `EmployeeSelect` biasa (46 karyawan di DB dev); pola yang sama di filter/pilihan karyawan halaman SDM lain | Sedang |

**Keputusan Dafrin 06/12:** RU-8 dialog lebar dua kolom (bukan halaman baru); RU-9 bagian "Tugas" di detail karyawan; filter Karyawan dan semua pilihan karyawan di SDM memakai kotak pilihan yang bisa diketik.

## Temuan uji manual Dafrin: Jadwal kerja (`/hr/schedule`, 06/12)

Dikerjakan sebagai **U-16** di [rencana perbaikan UI/UX](../../4-rencana-kerja/rencana-perbaikan-uiux.md).

| No | Temuan Dafrin | Fakta di kode (`routes/_authed/hr/schedule/index.tsx`) | Tingkat |
|---|---|---|---|
| D15 | **Hapus jadwal satu per satu merepotkan; perlu pilih banyak lalu hapus sekaligus** | Hapus hanya dari dialog per sel (`removeSchedule`, konfirmasi "Hapus jadwal ini?"); tidak ada pilih banyak maupun hapus rentang. "Isi dari pola" tidak menimpa jadwal yang sudah ada, jadi salah isi harus dihapus sel demi sel | Tinggi |
| D16 | **Isi dari pola: pilihan karyawan harus kotak pilihan yang bisa diketik** | `FillDialog` memakai `EmployeeSelect` biasa (satu karyawan atau "Semua karyawan aktif") | Sedang |
| D17 | **Kolom "Nama shift" maksudnya apa?** | Isian `shiftLabel`: label bebas opsional, tampil kecil di bawah jam pada sel (contoh di DB dev: "Pagi"); tidak dipakai hitungan apa pun. Labelnya tidak menjelaskan diri dan tanpa contoh | Rendah |
| D18 | **Dialog terlalu kecil** | `CellDialog` dan `FillDialog` memakai lebar bawaan `DialogContent`; pola mingguan tujuh baris di dialog sempit | Sedang |

## Temuan uji manual Dafrin: Absensi (`/hr/attendance`, 06/12)

Dikerjakan sebagai **U-17**. Keputusan Dafrin: RU-10 (a) dan RU-11 (a) untuk Jadwal kerja diterima; **tampilan Absensi sudah cukup**, sehingga S9 (tombol simpan di bawah, pencarian, karyawan lapangan di lembar harian) tidak dikerjakan sebagai perubahan tampilan.

| No | Temuan Dafrin | Fakta di kode | Tingkat |
|---|---|---|---|
| D19 | **Filter karyawan perlu kotak pilihan yang bisa diketik** | Filter memakai dropdown biasa | Sedang |
| D20 | **Apakah SDM perlu bisa mengisi absensi (termasuk Cuti)?** | Sumber absensi sekarang: check-in/out karyawan sendiri di portal (status Hadir, sumber `self`); isian SDM di lembar harian atau impor templat (keputusan M08 07/11); hari cuti yang disetujui terisi otomatis (sumber `leave`) dan terkunci. Pilihan status manual: Hadir, Izin, Sakit, **Cuti**, Alpa, Libur. Potongan gaji (B-39) membaca absensi → usulan RU-12 | - |

## Temuan: Kunjungan lokasi (`/hr/site-visits`, 06/12)

Keputusan Dafrin: RU-12 diterima (SDM tetap bisa mengisi absensi sebagai
koreksi/cadangan; status Cuti hanya lewat menu Cuti). Dikerjakan sebagai
**U-19**; pemilih karyawan/proyek yang bisa diketik sebagai **U-18**.

**Data contoh (06/12, lewat API portal karyawan, permintaan Dafrin):** 3
check-in hari ini di PRJ-DEMO-001: Fahri (25 m), Ade (40 m), Bilal (25 m,
luar kota), semuanya terverifikasi, dengan swafoto contoh. Sebelumnya sudah
ada 11 kunjungan 25/11–3/12 dari seeder.

| No | Temuan | Fakta di kode | Tingkat |
|---|---|---|---|
| D21 | **Pemilih karyawan kebanyakan bukan kotak pilihan yang bisa diketik** (pertanyaan Dafrin) | Hanya ada satu pemilih karyawan bersama, `components/hr/employee-select.tsx` (dropdown biasa), dipakai 6 berkas; Kunjungan lokasi membuat dropdown sendiri dari `employeesQueryOptions` (maks. 100). Kotak pilihan yang bisa diketik sudah ada tetapi dibuat per fitur (pelanggan/perusahaan, akun, proyek investor, peminjam, unit, peran); **belum ada untuk karyawan** | Tinggi |
| D22 | **Filter "Semua proyek" kosong** (Dafrin: "gak ada proyeknya") | Bukan data kosong (ada 2 proyek): halaman memanggil `GET /projects` yang butuh hak `project:read`; peran SDM tidak punya, jadi **ditolak 403** dan daftarnya kosong | Tinggi |
| D23 | Halaman tampak kosong saat dibuka | Rentang bawaan **hari ini**; kunjungan kemarin dan sebelumnya baru terlihat bila rentang diubah | Sedang |
| D24 | Kolom "Jarak" berisi tiga hal sekaligus | Jarak + lencana "Dalam radius" + zona uang makan ("Luar kota") tanpa label zona | Sedang |
| D25 | Catatan check-in tidak tampil | Catatan dari karyawan (mis. "Pemasangan reader lantai 2") tidak ada di tabel | Rendah |
| D26 | Teks "Masuk 00.58 · keluar belum" | Susunan janggal; usul "Masuk 00.58 · belum keluar" | Rendah |
| D27 | Tidak ada filter status | Tidak bisa menyaring "Di luar radius" (atau "Belum ada titik lokasi" sesudah B-49) | Rendah |

## Temuan uji manual Dafrin: Cuti (`/hr/leave`, 06/12)

Keputusan Dafrin: usulan U-18 dan U-19 disetujui. Cuti dikerjakan sebagai **U-20**.

| No | Temuan / usulan | Fakta di kode (`routes/_authed/hr/leave/index.tsx`) | Asal | Tingkat |
|---|---|---|---|---|
| D28 | **Tidak ada pencarian nama karyawan** | Filter hanya status dan bulan | Dafrin | Sedang |
| D29 | **Aksi jangan titik tiga; tampilkan sebagai ikon** | Cuti "Menunggu" punya 4 aksi (Setujui, Tolak, Ubah, Batalkan); aturan All User Interface spec Oki (#287, `RowActions`) menampilkan maks. 3 ikon dan sisanya di menu ⋮ → keputusan RU-13 | Dafrin | Sedang |
| D30 | **Catat cuti: pilih karyawan diubah, jenis cuti pakai radio button, dialog dilebarkan** | Karyawan `EmployeeSelect` biasa; jenis cuti dropdown dari 5 jenis (Cuti tahunan kuota 12, Cuti khusus, Sakit, Izin, Izin tanpa gaji); `DialogContent` lebar bawaan | Dafrin | Sedang |
| D31 | Sisa kuota tampil di samping tiap jenis cuti | Sisa kuota sudah dihitung tetapi baru tampil setelah jenis dipilih | AI | Rendah |
| D32 | Jumlah hari dan peringatan langsung di dialog | Hari dihitung server (Minggu tidak dihitung); usul tampil "2 hari kerja" dan peringatan bila melebihi sisa kuota atau bertumpuk dengan cuti lain karyawan yang sama | AI | Sedang |
| D33 | Kolom "Dari" berisi rentang tanggal panjang | Usul kolom "Periode" dengan tanggal pendek ("4–5 Des 2026") | AI (S6) | Rendah |
| D34 | Batalkan cuti yang disetujui tanpa konfirmasi | Sama dengan S5/A1: konfirmasi + alasan | AI (S5) | Tinggi |
| D35 | Lampiran untuk cuti Sakit/Izin | Tidak ada isian lampiran (mis. surat dokter) → keputusan RU-14 | AI | Rendah |

**Keputusan Dafrin 06/12 untuk Cuti:** RU-13 maks. 4 ikon aksi; RU-14 surat dokter **wajib** untuk cuti Sakit (tidak ditunda), opsional untuk jenis lain.

## Pertanyaan Dafrin: Lembur (`/hr/overtime`, 06/12)

Dikerjakan sebagai **U-21**.

| No | Pertanyaan / temuan | Fakta di kode | Tingkat |
|---|---|---|---|
| D36 | **Hitungan lembur per menit atau per jam?** | Disimpan jam desimal (`hours` numeric, 0 < jam ≤ 24) per pengajuan; isian berupa angka jam → usulan RU-15 (jam mulai–selesai, durasi otomatis, pembulatan per 30 menit) | - |
| D37 | **Harga per jam (50 rb/100 rb) dinamis?** | Sudah dinamis untuk seluruh perusahaan di Pengaturan › Penggajian: saklar upah lembur (bawaan mati) + tarif tetap per jam, atau rumus PP 35/2021 bila tarif kosong. Belum ada tarif per karyawan → usulan RU-16 | - |
| D38 | Perkiraan upah tidak terlihat saat mencatat/menyetujui lembur | Upah baru terlihat di penggajian setelah "Hitung dari absensi" | Sedang |
| D39 | **Pilih karyawan perlu kotak pilihan bisa diketik** | `EmployeeSelect` biasa (U-18) | Sedang |

**Keputusan Dafrin 06/12 untuk Lembur:** RU-15 (jam mulai–selesai, durasi otomatis, pembulatan per 30 menit) dan RU-16 (tarif per karyawan opsional) diterima.

## Pengecekan: Laporan kerja (`/hr/work-reports`, 06/12)

Diminta Dafrin ("tidak user friendly sama sekali"). Dicek dengan `hr_seed` dan
`aqim_seed` (penilai). Dikerjakan sebagai **U-22**. Laporan harian wajib untuk
semua karyawan (LK-1), jadi 46 karyawan memang terdaftar.

| No | Temuan | Fakta di kode (`routes/_authed/hr/work-reports/index.tsx`) | Tingkat |
|---|---|---|---|
| D40 | **Rincian laporan terbuka di bawah tabel 46 baris**, tidak terlihat | Aksi baris memanggil `setSelected` dan merender panel `EmployeePeriod` di bawah tabel; pengguna tidak dibawa ke panel | Tinggi |
| D41 | **Ikon aksi menyesatkan** | Ikon `ExternalLink` (tautan keluar) padahal tidak membuka halaman/tab baru | Sedang |
| D42 | **Kolom "Hari tanpa laporan" berisi deretan tanggal merah** dua baris di setiap baris | Semua `missingDates` digabung jadi satu teks | Tinggi |
| D43 | Tidak ada ringkasan, pencarian, atau filter | Pengguna harus membaca 46 baris untuk tahu siapa yang kurang | Tinggi |
| D44 | **Dua pengatur periode berbeda** | Daftar memakai rentang Dari–Sampai; rincian memakai Mingguan/Bulanan + tanggal sendiri | Sedang |
| D45 | Istilah "Disusulkan" dan angka tanpa konteks | Kolom Diisi/Disusulkan hanya angka (0, 1) tanpa "dari berapa hari" | Sedang |
| D46 | Penilaian Pemilik memakai empat dropdown "1–5" | Tanpa label arti nilai (1 = kurang, 5 = sangat baik) | Sedang |
| D47 | Tombol PDF hanya teks abu-abu | Tidak tampak sebagai tombol unduh | Rendah |
| D48 | Urutan tidak membantu | Urut nama; yang paling banyak kosong tidak muncul di atas | Rendah |

**Keputusan Dafrin 06/12 untuk Laporan kerja:** RU-17 rincian di halaman sendiri `/hr/work-reports/$employeeId`.

## Uji manual Dafrin: Penggajian (`/hr/payroll`, 06/12)

Dikerjakan sebagai **U-23**.

| No | Temuan / pertanyaan | Fakta di kode | Tingkat |
|---|---|---|---|
| D49 | **Dialog Tambah baris terlalu kecil dan sempit** | `DialogContent` lebar bawaan, 12 isian satu kolom | Sedang |
| D50 | **Pilih karyawan perlu kotak pilihan bisa diketik** | `EmployeeSelect` biasa (U-18) | Sedang |
| D51 | **"Catatan (opsional)" untuk apa?** | Tercetak di slip gaji karyawan ("Catatan: …", `components/hr/payslip-document.tsx`); tidak ada petunjuk di form | Rendah |
| D52 | **"Potongan lain" contohnya apa, bagaimana bila banyak?** | Satu angka total; total potongan = potongan absensi (alpa, izin tanpa gaji, terlambat, pro-rata) + potongan lain (cek di skema). Contoh: cicilan kasbon, denda, pinjaman, ganti rugi alat/seragam. Banyak potongan harus dijumlah manual, rinciannya hanya di Catatan → RU-18 | Sedang |
| D53 | Tabel 10 kolom tanpa pengelompokan | Pendapatan dan potongan bercampur; tidak ada total bulan | Sedang |
| D54 | Langkah kerja bulan tidak terlihat | Tombol Isi dari bulan lalu, Hitung dari absensi, Setujui terpisah tanpa urutan; status hanya lencana kecil ("Kosong") | Sedang |
| D55 | Judul "Ringkasan gaji", tombol "Tambah baris", Gaji bersih "Rp 0,00" | Sama dengan S12–S13 | Rendah |

## Pertanyaan Dafrin: Rekap upah freelance (`/hr/freelance-pay`, 06/12)

Dikerjakan sebagai **U-24**. SDM hanya melihat; pembayaran oleh Keuangan.

| No | Temuan | Fakta di kode | Tingkat |
|---|---|---|---|
| D56 | **Hanya tampilan ringkas, tidak ada rincian** (Dafrin) | Satu baris per freelance (bayaran, hari check-in, hari sah, hari dibayar, upah, belum dibayar); tidak ada daftar hari, alasan hari tidak sah, maupun riwayat pembayaran → RU-19 | Sedang |
| D57 | Uang dengan sen dan kolom angka berisi teks | "Rp 250.000,00"; borongan menulis "Dibayar per pekerjaan" di kolom angka (S14) | Rendah |
| D58 | Tidak ada filter proyek/karyawan dan ringkasan periode | Hanya rentang tanggal | Rendah |
