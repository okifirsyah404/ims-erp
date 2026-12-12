# Lembar keputusan rapat

> **Digantikan 2026-12-07 oleh [ADR-0034](../../../docs/architecture/decisions/ADR-0034-open-api-mcp-and-webhooks.md) (tugas INT, ERP-0301):** integrasi WhatsApp (WAHA, asisten AI, FAQ) dan penerima n8n sudah dihapus dari kode; penggantinya kunci API pribadi, webhook umum, notifikasi ERP, dan MCP. Keputusan M04/N8 di lembar ini adalah riwayat.

Kembali ke [catatan penyesuaian](../README.md). Satu lembar untuk rapat dengan\
\
Pemilik dan Oki. Isinya gabungan semua keputusan dari\
\
`bahan-keputusan.md`,\
\
`validasi-konsep-saat-ini.md`, dan\
\
`rencana-perubahan.md` bagian 1. Disusun\
\
2026-11-26.

**Cara mengisi:**

* Tulis pilihan yang diambil di kolom **Keputusan**, misalnya `(b)`, atau tulis jawaban sendiri.

* Tulis siapa yang memutuskan di kolom **Oleh** (Pemilik / Oki / bersama).

* Butir yang sudah dijawab programmer B ditandai *jawaban sementara*. Pemilik cukup mengonfirmasi atau mengganti.

* Setelah rapat, hasilnya disalin ke tiga file sumber di atas dan ke `catatan-progres.md`, supaya semua catatan sama.

## 0. Keputusan programmer B lewat tanya-jawab (2026-11-27)

Jawaban programmer B di chat. **Dikonfirmasi Pemilik (Aqim) pada rapat 2026-11-27: semua butir disetujui sesuai usulan** (dilaporkan programmer B). Oki tinggal meninjau lewat PR #171.\
 File keputusan, rencana, validasi,\
dan diagram sudah disesuaikan dengan daftar ini.

| No          | Keputusan                                                                                                                                                                                                       | Catatan                                                                                    |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| K1          | (b) Pemilik boleh menyetujui dokumennya sendiri, tercatat di audit                                                                                                                                              | Isian sebelumnya                                                                           |
| K1a / X1    | Kasbon dan pertanggungjawaban **ikut K1**; jurnal manual **tetap** butuh orang kedua (Bella ↔ Aqim)                                                                                                             | Aqim (Pemilik) **tidak mengajukan kasbon**                                                 |
| RO5 / X2    | Pertanggungjawaban kasbon teknisi **cukup satu langkah oleh Aqim** (aturan verifikator ≠ penyetuju dihapus)                                                                                                     | Perlu ubah `employee-advance.service.ts` (wilayah Oki)                                     |
| K2          | (a) Susunan role per orang disetujui                                                                                                                                                                            | Ya disetujui                                                                               |
| K2a         | SDM hanya Aqim                                                                                                                                                                                                  | Aqim tidak cuti lewat aplikasi (A3a)                                                       |
| K2b         | **Manajer Penjualan + Penjualan digabung** menjadi satu role "Penjualan"                                                                                                                                        | Agus MD dan Bilal saling menyetujui SPH                                                    |
| K2d / X3    | **Akuntan dan Keuangan digabung** menjadi satu role (dipegang Bella)                                                                                                                                            | Ubah `erp-permissions.ts` (wilayah Oki). Bella akan melihat gaji dan rekening karyawan     |
| X4          | **Role Anggota dihapus**; Dafrin dan Oki hanya Pekerja Lepas, tanpa absensi/slip gaji di aplikasi                                                                                                               | Ya benar                                                                                   |
| Admin       | Role organisasi Admin dihapus; tanda admin aplikasi di akun Aqim tetap                                                                                                                                          | Setuju                                                                                     |
| K6          | (a) Kode pemasok otomatis dipersingkat                                                                                                                                                                          | Lewat Administrasi → Nomor Kode + perbaikan pratinjau                                      |
| K7 / K7a    | (a) Bilal boleh mengirim SO-nya sendiri; gaji, pembayaran, klaim garansi tanpa pemeriksa kedua diterima                                                                                                         | Setuju                                                                                     |
| B1          | **Langkah "Tandai terkirim" dihapus**; PO yang disetujui langsung bisa diterima gudang                                                                                                                          | Setuju                                                                                     |
| B2, B3, B4  | (b)                                                                                                                                                                                                             | B2 berlaku bila nanti ada staf pembelian                                                   |
| C1, C2      | (a) SO otomatis Terkirim/Selesai; menu Uang Muka dibuka                                                                                                                                                         | Setuju                                                                                     |
| D2, D4, D5  | (a) beberapa role per orang; (b) tugas hanya milik sendiri; (b) halaman konten website ditunda                                                                                                                  | (a) setuju; (b) Ya setuju juga dan konten website ditunda dulu                             |
| RO1         | Periode akuntansi dibuat oleh **Pemilik dan Keuangan**                                                                                                                                                          | Tambah hak `accounting_period:create`                                                      |
| RO4         | Membuka kembali periode **hanya Pemilik**                                                                                                                                                                       | Route pembuka periode harus memeriksa hak `reopen`                                         |
| OA5–OA7     | **Audit wajib ikut transaksi**, dan perubahan role, hapus anggota, serta persetujuan sendiri wajib tercatat. **Dikerjakan sebelum K1**                                                                          | Setuju                                                                                     |
| K12         | ~~Organisasi dihapus bertahap (1: sembunyikan pemilih organisasi; 2: role ke tingkat pengguna; 3: hapus `organization_id`)~~ → **diubah 28/11 (programmer B): organisasi **tidak dihapus**; tetap **satu organisasi**, tambah organisasi dimatikan, pemilih organisasi disembunyikan (M12-2); perlu diberitahukan ke Pemilik**                                                                          | Ya Setuju                                                                                  |
| K13         | Web-admin **dan portal karyawan**: username/email + kata sandi, tanpa Google. Karyawan **diundang**, lalu mengganti kata sandi dan login. Portal pelanggan: login Google                                        | Setuju                                                                                     |
| OA4         | **Pelanggan satu jenis akun** (tanpa tipe perorangan/perusahaan saat login); data perusahaan diisi belakangan di profil                                                                                         | Benar, nanti kalau didashboard biar ada filter pelanggan biasa dan pelanggan dengan bisnis |
| OB7 / OB8   | Pembayaran dan klaim biaya tanpa pemeriksa kedua **diterima**, diawasi lewat laporan dan audit                                                                                                                  | Setuju                                                                                     |
| OD1 / X7    | Peminjaman aset memakai **daftar unit khusus** untuk diajukan teknisi                                                                                                                                           | OD2 (persetujuan sendiri selalu lolos) diperbaiki                                          |
| K10 / OE1   | M11 **ditunda**; halaman investor ditutup (hanya Pemilik)                                                                                                                                                       | Ya Tunda dulu **[Diubah 28/11, IV-1: M11 dibangun lengkap sekarang, `rancangan-investor-m11.md`]** |
| OG1         | Absen lokasi di luar radius **ditolak**                                                                                                                                                                         | Berbeda dari rekomendasi (simpan dan tandai)                                               |
| K8, K9, K11 | **K8:** kontrak disesuaikan dengan pembagian modul; pertukaran task dicatat resmi. **K9:** semua fitur di luar kontrak diterima sebagai tambahan. **K11:** bagian bersama dipegang bersama, setiap perubahan wajib diberitahukan lewat PR (rapat 27/11) | Kontrak A/B, fitur di luar kontrak, pemilik bagian bersama                                 |
| OB13 / RO6  | Kasbon teknisi **dicairkan Aqim**; teknisi **mengajukan dan melihat kasbonnya dari portal karyawan**                                                                                                            | Portal karyawan belum punya halaman kasbon (wilayah Oki)                                   |
| C13         | Unit pinjaman **wajib disetujui dulu** sebelum diserahkan Gudang                                                                                                                                                | Sekarang Gudang bisa menyerahkan tanpa persetujuan                                         |
| PK-1        | Check-out lokasi proyek **juga dicek radius** (di luar radius ditolak)                                                                                                                                          | Konsisten dengan OG1                                                                       |
| Lembar 6    | Matriks PO dan Surat Jalan **disetujui**: PO dibuat, disetujui, dan dibatalkan Aqim; Gudang menerima dan boleh melihat PO. Surat jalan disiapkan, dikirim, dan ditandai diterima oleh Gudang; Penjualan melihat | Setuju                                                                                     |
| OA2         | `organization_id`~~ langsung dihapus di tahap pertama~~ → **diganti 27/11: kolom tetap diisi perusahaan tunggal dan baru dihapus di tahap 3** (selaras dengan K12 bertahap) → **28/11: kolom tetap selamanya, diisi organisasi tunggal (K12 diubah)**                                     | Ya setuju harus selaras                                                                    |
| RO16        | **Tidak perlu** Manajer Operasional kedua; persetujuan operasional oleh Aqim (dengan K1 dan audit)                                                                                                              | Benar                                                                                      |
| OE3         | `apps/web-investor` **dibiarkan**, ditandai "belum dimulai"                                                                                                                                                     | Ikut K10 **[Diubah 28/11, IV-1: M11 dibangun lengkap sekarang, `rancangan-investor-m11.md`]** |
| OA8         | Log Audit **hanya dibaca Pemilik**                                                                                                                                                                              |                                                                                            |
| OA12        | Hak mengundang **dihapus dari role SDM** (mengundang lewat Pemilik)                                                                                                                                             |                                                                                            |
| OA13        | Hapus undangan dan nonaktifkan pengguna **pakai dialog konfirmasi**                                                                                                                                             |                                                                                            |
| OA14        | Pesan login akun nonaktif dan akun yang belum klaim undangan **dibedakan**                                                                                                                                      |                                                                                            |
| OB2         | Pilihan akun **dengan pencarian** ke server                                                                                                                                                                     |                                                                                            |
| OB3         | **Layar pembayaran pemasok dibuat** (termasuk potongan PPh)                                                                                                                                                     |                                                                                            |
| OB5         | Keuangan (Bella) **bisa membuka Aset tetap dan Anggaran proyek**                                                                                                                                                |                                                                                            |
| OB10        | Penghapusan piutang **langsung jadi beban** (tanpa cadangan)                                                                                                                                                    |                                                                                            |
| OB11        | Arus kas tidak langsung: **(a) jurnal yang tidak menyentuh kas diabaikan**, sehingga kapitalisasi nonkas tidak muncul di Investasi/Pendanaan (rapat 27/11) |                                                                                            |
| OB12        | Ekspor CSV laporan **diperbaiki**                                                                                                                                                                               |                                                                                            |
| OB14        | Tagihan pemasok manual **bisa memilih akun beban**                                                                                                                                                              |                                                                                            |
| OB15        | Teks Inggris di Keuangan: **nanti**                                                                                                                                                                             | Prioritas rendah                                                                           |
| OC1         | Bug jenis pajak `vat` **diperbaiki**                                                                                                                                                                            |                                                                                            |
| OC2         | Pajak draf **dihitung ulang otomatis** (DPP × tarif)                                                                                                                                                            |                                                                                            |
| OC3         | Masa Bupot **diisi otomatis** dari tanggal transaksi                                                                                                                                                            |                                                                                            |
| OC4         | Tarif PPN dari **master pajak bertanggal berlaku**; dokumen menyimpan salinan tarif; pengecualian per dokumen dengan alasan                                                                                     |                                                                                            |
| OC5         | Tombol **Batalkan + alasan** untuk pemotongan yang sudah terbayar                                                                                                                                               |                                                                                            |
| OC6         | Kode pemotongan ganda **diberi pesan jelas**                                                                                                                                                                    |                                                                                            |
| OC7         | Masa pajak yang sudah ditutup **dikunci (read-only)**                                                                                                                                                           |                                                                                            |
| OC8         | **PPh 21 otomatis belum dipakai**; dihitung di luar aplikasi                                                                                                                                                    | Tabel TER resmi belum perlu                                                                |
| OD3         | Nilai uang aset **disamakan** (sen di penyimpanan, rupiah di layar)                                                                                                                                             |                                                                                            |
| OD4         | Layar aset **menampilkan nama dan memakai pilihan**, bukan ID                                                                                                                                                   |                                                                                            |
| OD5         | **Catatan servis/kondisi dilengkapi; Set Peralatan disembunyikan**                                                                                                                                              |                                                                                            |
| OD6         | Penghapusan aset **ditolak bila sedang dipinjam**                                                                                                                                                               |                                                                                            |
| OD7         | Pengembalian pinjaman **punya pilihan kondisi** (Baik/Rusak/Tidak lengkap); unit hilang bisa menutup peminjaman                                                                                                 |                                                                                            |
| OD8         | Data aset **tetap** di `inventory` (fisik) + `finance` (nilai); dipecah hanya bila muncul tanda (aset banyak/rumit, saling ganggu antar-programmer, aplikasi terpisah). Rencana M06 dibetulkan                  |                                                                                            |
| OD9         | PIC dan kondisi aset tetap: **belum perlu**                                                                                                                                                                     |                                                                                            |
| OD10        | Buku aset tetap yang sudah dilepas **tampil sebagai riwayat** (lencana Dilepas); laporan fiskal sampai tahun pelepasan (ERP-0241)                                                                               |                                                                                            |
| OE3 / OE4   | Portal investor dan hak investor: **ikut K10, ditunda**                                                                                                                                                         | **[Diubah 28/11, IV-1: M11 dibangun lengkap sekarang, `rancangan-investor-m11.md`]** |
| OF1         | Kartu/tautan dasbor **disembunyikan** bila role tidak berhak                                                                                                                                                    |                                                                                            |
| OF2         | Lencana "Sementara" **dihapus**, karena pembukuan tidak ditutup rutin                                                                                                                                           |                                                                                            |
| OF3         | Hak `dashboard:read` **diperiksa**                                                                                                                                                                              |                                                                                            |
| OG2         | Pekerja proyek **melihat riwayat absen lokasinya sendiri**                                                                                                                                                      |                                                                                            |
| OG3         | Halaman **lupa kata sandi** portal karyawan dibuat                                                                                                                                                              |                                                                                            |
| OG4         | **Semua karyawan wajib punya data karyawan** (kecuali pekerja lepas)                                                                                                                                            |                                                                                            |
| OG5         | Aqim **tidak perlu** portal karyawan                                                                                                                                                                            |                                                                                            |
| OG6         | Tanda tangan di portal karyawan **pakai pratinjau dan konfirmasi**; pesan diterjemahkan                                                                                                                         |                                                                                            |

**Rapat**

| Tanggal | Tempat | Hadir                       | Notulis |
| ------- | ------ | --------------------------- | ------- |
| 2026-11-27 | Kantor | Pemilik (Aqim), Oki, Dafrin | Dafrin |

***

## 1. Paling mendesak (memblokir alur)

| No      | Pertanyaan                                                                                                                                                                                                                                                                                                                                                                  | Pilihan                                                                                                                                                                                 | Rekomendasi                                                                                                                                                                                                                                                                                                                 | Keputusan                                                                                                                                                   | Oleh |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| **K1**  | Bolehkah Pemilik (Aqim) menyetujui dokumennya sendiri? Sekarang PO, PR, dan retur pembelian buatan Aqim tidak bisa disetujui siapa pun, karena Aqim satu-satunya Manajer Operasional                                                                                                                                                                                        | (a) Tidak boleh, sesuai ADR-0006. (b) **Pemilik saja** boleh, tercatat di audit, untuk semua dokumen. (c) Ada Manajer Operasional kedua. (d) PO dibuat orang lain, Aqim yang menyetujui | **(b)**; *jawaban sementara programmer B: (b)*. Butuh perubahan ADR-0006 oleh Oki. Sumber: A1, R2, 3.8, pertanyaan 1.3 no. 1 dan 10                                                                                                                                                                                         | B                                                                                                                                                           |      |
| K1a     | Bila K1 = (b), apakah juga berlaku untuk jurnal manual, kasbon, dan pertanggungjawaban di keuangan (sekarang dilarang menyetujui sendiri)?                                                                                                                                                                                                                                  | (a) Ya. (b) Tidak, tetap butuh orang kedua                                                                                                                                              | (b) untuk jurnal (Bella dan Aqim saling memeriksa); (a) untuk kasbon dan pertanggungjawaban                                                                                                                                                                                                                                 | B → diganti: (b) untuk jurnal; (a) untuk kasbon dan pertanggungjawaban, Aqim tidak mengajukan kasbon (X1, jawaban programmer B 27/11)                       |      |
| **K2**  | Susunan role per orang (tabel di bawah). Role yang dipakai turun dari 16 menjadi 11 (dengan K2b)                                                                                                                                                                                                                                                                            | (a) Setuju. (b) Setuju dengan perubahan. (c) Tetap seperti sekarang                                                                                                                     | **(a)**; *jawaban sementara programmer B: (a)*. Sumber: 3.8, D1, R7                                                                                                                                                                                                                                                         | A                                                                                                                                                           |      |
| K2a     | Role SDM hanya untuk Aqim; yang lain cukup layanan mandiri (absen, cuti, slip gaji sendiri)?                                                                                                                                                                                                                                                                                | (a) Ya. (b) Tambah satu orang SDM                                                                                                                                                       | **(a)**; *jawaban sementara programmer B: ya, cukup Aqim*. Sumber: R1                                                                                                                                                                                                                                                       | A                                                                                                                                                           |      |
| **K2b** | Gabungkan role **Manajer Penjualan** dan **Penjualan** menjadi satu role **Penjualan**, dengan hak Manajer Penjualan sekarang (termasuk menyetujui SPH dan retur penjualan orang lain, membatalkan SO, mengarsipkan pelanggan, akun portal, lisensi penuh, katalog). Aturan "tidak boleh menyetujui dokumen sendiri" tetap, jadi SPH Bilal disetujui Agus MD dan sebaliknya | (a) Gabung. (b) Tetap dua role                                                                                                                                                          | **(a)**; *permintaan programmer B 2026-11-26*. Di kode: **diubah 28/11 (programmer B):** role `sales_manager` **dihapus**; satu-satunya role penjualan adalah `sales` ("Penjualan") yang memegang semua hak `sales_manager` sekarang; data anggota `sales_manager` dipindah ke `sales` (wilayah Oki, `erp-permissions.ts`, P7-4)                                                                                                                                                    | (a) gabung; Agus MD dan Bilal saling menyetujui SPH (jawaban programmer B 27/11)                                                                            |      |
| K2c     | Role **Pembelian** dipakai sekarang? Bila dipakai, PO dibuat orang itu dan Aqim yang menyetujui, jadi persetujuan PO tidak bergantung pada K1                                                                                                                                                                                                                               | (a) Tidak dipakai; Aqim membeli sendiri sebagai Pemilik. (b) Diberikan ke satu orang (misal Agus atau Bilal)                                                                            | **(a)** selama pembelian dikerjakan Aqim; pilih (b) bila ingin pemisahan tugas atau K1 ditolak                                                                                                                                                                                                                              | (a) tidak dipakai (jawaban programmer B 27/11). **Diubah 11/12/2026 (Dafrin) → (b): Pembelian diberikan ke Bilal**, supaya data barang, pemasok, PR, dan PO tetap bisa dikerjakan saat Aqim tidak memegang operasional; persetujuan PO tetap Aqim atau Manajer Operasional (Jamil)                                                                                                              |      |
| **K6**  | Format nomor PO. Sekarang PO ke pemasok berkode otomatis (misal `DEV-ENTRAGATE-SUP-00001`) tidak bisa disetujui karena nomornya lebih dari 32 karakter                                                                                                                                                                                                                      | (a) Kode pemasok otomatis dipersingkat (misal `SUP-00001`). (b) Kolom nomor diperlebar. (c) Kode pemasok singkat wajib diisi manual                                                     | **(a)**, bisa lewat Administrasi → Nomor Kode tanpa ubah kode; ditambah perbaikan pratinjau                                                                                                                                                                                                                                 | A                                                                                                                                                           |      |
| **K12** | **Lapisan organisasi dihapus** (arah baru programmer B 2026-11-26): ERP hanya untuk satu perusahaan, tanpa pilihan organisasi. Role tidak lagi disimpan per organisasi                                                                                                                                                                                                      | (a) Hapus sekarang. (b) Hapus bertahap. (c) Biarkan, sembunyikan dari tampilan                                                                                                          | ~~**(b)**~~ → **diubah 28/11 oleh programmer B: tetap satu organisasi, tambah organisasi dimatikan, pemilih disembunyikan (M12-2), karena menghapus organisasi berdampak ke role, undangan, dan sesi Better Auth**. Catatan lama (b): perubahannya besar (role di `auth.members`, kolom `organization_id` di 18 file skema, header `x-organization-id`, ganti organisasi di sidebar, ADR-0006 dan ERP-0031 (tautan gudang–organisasi)). Butuh ADR baru, `docs.dbml`, dan migrasi; wilayah Oki (M12). Rincian `lintas-modul/autentikasi-dan-hak-akses.md` | (b) bertahap: 1 sembunyikan pemilih organisasi, 2 role ke tingkat pengguna, 3 hapus `organization_id` dengan ADR baru (jawaban programmer B 27/11)          |      |
| **K13** | **Login** (arah baru programmer B 2026-11-26): web-admin hanya email/username + kata sandi (**tombol Google dihapus**); portal pelanggan memakai **Google**                                                                                                                                                                                                                 | (a) Setuju. (b) Ubah                                                                                                                                                                    | **(a)**. Perlu diputuskan juga: akun Google pelanggan dicocokkan ke kontak lewat email; pelanggan perusahaan tetap diundang dulu; perlu `GOOGLE_*` di server (sekarang belum diisi, dan tombol Google di portal masih "segera hadir")                                                                                       | (a) + portal karyawan tanpa Google, karyawan diundang lalu mengganti kata sandi; pelanggan satu jenis akun dengan Google (OA4) (jawaban programmer B 27/11) |      |

**Usulan role per orang (untuk K2):**

| Orang       | Role yang diusulkan                                                               | Dihapus (sudah tercakup)                        | Setuju? |
| ----------- | --------------------------------------------------------------------------------- | ----------------------------------------------- | ------- |
| Aqim        | Pemilik, SDM                                                                      | Admin, Manajer Operasional, Pembelian, Keuangan | Ya      |
| Agus MD     | Penjualan (gabungan, K2b)                                                         | —                                               | Ya      |
| Bilal       | Penjualan (gabungan, K2b), Gudang, Layanan Pelanggan, Pemasaran, Pembelian (K2c, 11/12) | Anggota                                         | Ya      |
| Agus        | Manajer Proyek, Teknisi, Gudang                                                   | Anggota                                         | Ya      |
| Jamil       | Manajer Proyek, Teknisi                                                           | Anggota                                         | Ya      |
| Hatta       | Manajer Proyek                                                                    | Pekerja Lepas                                   | Ya      |
| Fahri       | Teknisi                                                                           | Anggota                                         | Ya      |
| Alex, Ade   | Teknisi                                                                           | Pekerja Lepas                                   | Ya      |
| Bella       | Akuntan → diganti: Keuangan (gabungan Akuntan + Keuangan, K2d, 27/11)             | —                                               | Ya      |
| Dafrin, Oki | Pekerja Lepas, Anggota → diganti: Pekerja Lepas saja, Anggota dihapus (X4, 27/11) | —                                               | Ya      |

## 2. Persetujuan lainnya

| No  | Pertanyaan                                                                                                                           | Pilihan                                                             | Rekomendasi                                                 | Keputusan                                                                       | Oleh |
| --- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------- | ---- |
| A2  | SPH dan PO tetap wajib disetujui?                                                                                                    | (a) Tetap wajib. (b) Tidak wajib                                    | (a), bila K1 = (b)                                          | Ya                                                                              |      |
| A3  | Cuti yang dicatat SDM disetujui orang lain?                                                                                          | (a) Tetap. (b) SDM boleh menyetujui sendiri                         | (a)                                                         | (B): SDM hanya Aqim (juga Pemilik), jadi persetujuan cuti oleh SDM mengikuti K1 |      |
| A3a | Cuti Aqim sendiri: siapa yang menyetujui?                                                                                            | (a) Aqim sendiri, tercatat di audit (ikut K1). (b) Orang lain       | (a)                                                         | Tidak ada cuti untuk Aqim (SDM dan Pemilik), jadi tidak perlu penyetuju         |      |
| K7  | Bilal boleh membuat SO lalu mengirim barangnya sendiri? (Bilal memegang Penjualan dan Gudang)                                        | (a) Boleh. (b) SO Bilal dikirim Agus                                | (a) untuk tim kecil, diawasi lewat laporan                  | A                                                                               |      |
| K7a | Persetujuan yang **tanpa pemeriksa kedua**: gaji, pembayaran, klaim garansi (Bilal sendiri), peminjaman aset (PM menyetujui sendiri) | (a) Diterima, diawasi lewat laporan dan audit. (b) Tambah pemeriksa | (a) gaji/pembayaran/garansi; perbaiki peminjaman aset (bug) | A                                                                               |      |

## 3. Pembelian dan gudang (M05)

| No | Pertanyaan                                                       | Pilihan                                                                  | Rekomendasi                                                | Keputusan | Oleh |
| -- | ---------------------------------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------- | --------- | ---- |
| B1 | Perlu langkah "Tandai terkirim" pada PO sebelum gudang menerima? | (a) Tetap. (b) PO disetujui langsung bisa diterima                       | (b), karena Aqim yang membuat, mengirim, dan menyetujui PO | B         |      |
| B2 | Siapa boleh membatalkan PO?                                      | (a) Hanya Pemilik. (b) Pembelian (draf miliknya) dan Manajer Operasional | (b)                                                        | B         |      |
| B3 | Siapa mengelola data barang dan gudang?                          | (a) Admin aplikasi saja. (b) Ikut hak role (Pembelian, Gudang)           | (b)                                                        | B         |      |
| B4 | Gudang boleh melihat PO dan SO?                                  | (a) Tidak. (b) Beri hak baca                                             | (b)                                                        | B         |      |

## 4. Penjualan (M02)

| No | Pertanyaan                                  | Pilihan                                                 | Rekomendasi                                           | Keputusan                             | Oleh |
| -- | ------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------- | ---- |
| C1 | SO berubah status menjadi Terkirim/Selesai? | (a) Otomatis. (b) Tombol manual                         | (a)                                                   | A                                     |      |
| C2 | Menu Uang Muka                              | (a) Dibuka untuk pemegang hak baca invoice. (b) Dihapus | (a)                                                   | A                                     |      |
| C3 | Admin boleh menambah pelanggan?             | (a) Tidak. (b) Ya                                       | Tidak relevan bila K2 disetujui (Admin tidak dipakai) | B → tidak berlaku: role Admin dihapus |      |

## 5. Role dan menu

| No | Pertanyaan                                                            | Pilihan                                        | Rekomendasi                     | Keputusan           | Oleh |
| -- | --------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------- | ------------------- | ---- |
| D2 | Satu orang boleh memegang beberapa role? (sudah didukung aplikasi)    | (a) Ya. (b) Satu role saja                     | (a)                             | A                   |      |
| D3 | Admin perlu akses Proyek?                                             | (a) Tidak. (b) Hak baca                        | Tidak relevan bila K2 disetujui | Admin sudah dihapus |      |
| D4 | Menu Tugas: teknisi dan pekerja lepas hanya melihat tugasnya sendiri? | (a) Tetap semua tugas. (b) Hanya tugas sendiri | (b)                             | B                   |      |
| D5 | Halaman konten website untuk Pemasaran                                | (a) Dibuat. (b) Ditunda                        | (b)                             | B                   |      |

**Daftar role (validasi 1.1):** isi tetap / tidak dipakai / hapus. Dengan K2b, Manajer Penjualan dan Penjualan menjadi satu baris.

| Role                                                    | Dipakai (usulan K2)    | Keputusan                                                                                               |
| ------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------- |
| Pemilik                                                 | ya                     | Tetap                                                                                                   |
| Admin                                                   | tidak dipakai sekarang | tidak dipakai → diganti: role organisasi Admin dihapus; tanda admin aplikasi di akun Aqim tetap (27/11) |
| Anggota                                                 | ya (Dafrin, Oki)       | Hapus                                                                                                   |
| Manajer Operasional                                     | tidak dipakai sekarang | Tetap                                                                                                   |
| Penjualan (gabungan Manajer Penjualan + Penjualan, K2b) | ya (Agus MD, Bilal)    | Merging dengan penjualan; Tetap (satu role "Penjualan")                                                 |
| Manajer Proyek                                          | ya                     | Tetap                                                                                                   |
| Teknisi                                                 | ya                     | Tetap                                                                                                   |
| Pekerja Lepas                                           | ya (Dafrin, Oki)       | Tetap                                                                                                   |
| Pembelian                                               | dipakai (Bilal)        | Dipegang Bilal sejak 11/12/2026 (K2c diubah ke (b)); sebelumnya tidak dipakai (K2c (a), 27/11)                              |
| Gudang                                                  | ya                     | Tetap                                                                                                   |
| Keuangan                                                | tidak dipakai sekarang | Tetap                                                                                                   |
| Akuntan                                                 | ya                     | Merging ke keuangan (K2d (a) gabung di kode, jawaban programmer B 27/11)                                |
| SDM                                                     | ya (Aqim)              | Tetap                                                                                                   |
| Layanan Pelanggan                                       | ya                     | Tetap                                                                                                   |
| Pemasaran                                               | ya                     | Tetap                                                                                                   |
| Auditor                                                 | tidak dipakai          | Hapus                                                                                                   |

"Tidak dipakai sekarang" artinya role tetap ada di aplikasi dan bisa\
\
diberikan lagi bila ada orang baru.

**Dampak isian di tabel ini** (dicatat 2026-11-26, perlu dikonfirmasi saat rapat):

* **Anggota: Hapus.** Anggota memberi absen, cuti, dan slip gaji milik sendiri. Semua role lain sudah punya hak itu, **kecuali Pekerja Lepas**. Bila Anggota dihapus, Dafrin dan Oki (hanya Pekerja Lepas) tidak punya absensi dan slip gaji. Itu wajar bila mereka memang tidak absen dan tidak digaji lewat aplikasi.

* **Akuntan: Merging ke Keuangan.** Ini usulan baru (K2d di bawah). Bella akan memegang hak Keuangan **dan** Akuntansi: invoice, kuitansi, pembayaran, kas/bank, gaji, sekaligus jurnal dan laporan. Pemeriksa jurnalnya tinggal Aqim.

* **Auditor: Hapus**, **Admin: tidak dipakai**: tidak ada pemegangnya, jadi tidak berdampak.

| No  | Pertanyaan                                                          | Pilihan                                                     | Rekomendasi                                                                                                                                                              | Keputusan                                                                                                 | Oleh |
| --- | ------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | ---- |
| K2d | Gabungkan role **Akuntan** ke **Keuangan** (satu role untuk Bella)? | (a) Gabung. (b) Tetap terpisah; Bella cukup diberi dua role | **(b)**: satu orang memang boleh memegang dua role, jadi tidak perlu mengubah kode. Hasilnya sama, dan bila nanti ada staf keuangan terpisah, rolenya masih bisa dipisah | (a) gabung di kode, dipegang Bella; Bella melihat gaji dan rekening karyawan (jawaban programmer B 27/11) |      |

**Tugas role Pemasaran** (dari hak di kode, dicek 2026-11-26):

|                                  | Rincian                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Bisa dikerjakan sekarang**     | **Katalog Website** (Integrasi → Katalog Website): memilih barang yang tampil di website, cara harga ditampilkan, keterangan harga, label stok habis, kegunaan, slug, lalu terbitkan atau arsipkan. **WhatsApp AI → Basis Pengetahuan FAQ**: menambah, mengubah, dan menghapus jawaban asisten AI. **WhatsApp AI → Percakapan**: melihat chat (tanpa membalas). **Webhook (n8n)**: melihat log event. Melihat data barang dan pelanggan, dasbor, dokumen |
| **Haknya ada, halamannya belum** | Konten website (testimoni, gambar), promo, pesanan online (T21). Lihat D5                                                                                                                                                                                                                                                                                                                                                                                |
| **Tidak bisa**                   | Membuat pelanggan, lead, atau SPH; membalas WhatsApp; mengubah harga atau data barang                                                                                                                                                                                                                                                                                                                                                                    |
| **Siapa**                        | Bilal, yang juga memegang Penjualan dan Layanan Pelanggan, jadi tetap bisa membalas WhatsApp dan mengelola pelanggan lewat role itu                                                                                                                                                                                                                                                                                                                      |

## 6. Hak per dokumen (validasi 1.2)

Matriks lengkapnya ada di `validasi-konsep-saat-ini.md` bagian 1.2. Cukup\
\
nyatakan setuju atau tidak per matriks.

| Matriks                  | Ringkasan sekarang                                                                                                                             | Keputusan (setuju / ubah: …)                                                                                                                                                                                                                                                                                                                       |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pelanggan dan pemasok    | Penjualan dan Manajer Penjualan mengelola pelanggan; Pembelian mengelola pemasok; akun portal oleh Admin, Manajer Penjualan, Layanan Pelanggan | Ubah sesuai rekomendasi kamu gimana? → **Rekomendasi (dengan K2b):** Penjualan (Agus MD, Bilal) melihat, menambah, mengubah, dan mengarsipkan pelanggan. Layanan Pelanggan, Pemasaran, dan Manajer Proyek hanya melihat. Akun portal diundang/dicabut oleh Penjualan dan Layanan Pelanggan. Pemasok dikelola Aqim (Pemilik)                        |
| SPH dan Sales Order      | Penjualan membuat dan mengajukan; Manajer Penjualan menyetujui dan membatalkan SO                                                              | Ubah rekomendasinya gimana? → **Rekomendasi (dengan K2b):** Penjualan membuat, mengajukan, dan mengirim SPH, membuat dan membatalkan SO, serta **menyetujui SPH rekan** (bukan miliknya sendiri). Pemilik juga boleh menyetujui, termasuk SPH buatannya sendiri (K1). Pemilik melihat semua; Akuntan hanya melihat invoice dan kuitansi turunannya |
| PO dan Penerimaan Barang | Pembelian membuat, Manajer Operasional menyetujui, Gudang menerima, batal hanya Pemilik                                                        | Setuju (jawaban programmer B 27/11): Aqim membuat, menyetujui, membatalkan PO; Gudang menerima dan melihat PO                                                                                                                                                                                                                                      |
| Surat Jalan              | Gudang menyiapkan, mengirim, dan menandai diterima                                                                                             | Setuju (jawaban programmer B 27/11): Gudang menyiapkan, mengirim, menandai diterima; Penjualan melihat                                                                                                                                                                                                                                             |

## 7. Kontrak dan lingkup

| No  | Pertanyaan                                                                                                                                | Pilihan                                                                                   | Rekomendasi                                             | Keputusan                                                                         | Oleh |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------- | ---- |
| K8  | Kolom A/B kontrak tidak sama dengan pembagian modul (T19/T20/T23/T24/T27/T28 dikerjakan programmer B; T02/T12/T13/T29/T30 dikerjakan Oki) | (a) Kontrak disesuaikan dengan pembagian modul. (b) Pekerjaan dikembalikan sesuai kontrak | Dibicarakan; rincian di `lintas-modul/di-luar-scope.md` | (a) kontrak disesuaikan dengan pembagian modul; pertukaran task A/B dicatat resmi beserta dampak pembayarannya (rapat 27/11)                                                          |      |
| K9  | Fitur di kode yang di luar kontrak (portal karyawan, absen GPS, dua gateway pembayaran, PPh 21/Coretax, keuangan lanjutan)                | (a) Diterima sebagai tambahan. (b) Dibekukan                                              | Dibicarakan per fitur                                   | (a) semua fitur yang sudah ada diterima sebagai tambahan, ikut UAT dan serah terima (rapat 27/11)                                                          |      |
| K10 | M11 Bonus & Investor belum dibangun (schema `investor` sudah dihapus)                                                                     | (a) Dibangun dengan ADR baru. (b) Ditunda                                                 | Diputuskan Pemilik dan Oki                              | (b) ditunda; halaman investor ditutup, hanya Pemilik (jawaban programmer B 27/11) | **[Diubah 28/11, IV-1: M11 dibangun lengkap sekarang, `rancangan-investor-m11.md`]** |
| K11 | Pemilik bagian yang belum jelas: modul dokumen, notifikasi, webhook, profil perusahaan, lokasi, penomoran/audit bersama, deploy/CI        | Dibagi ke Dafrin / Oki / bersama                                                          | Dibagi per bagian                                       | Semua bagian bersama dipegang bersama; setiap perubahan wajib diberitahukan ke programmer lain lewat PR (rapat 27/11)                                                          |      |

## 8. Untuk Oki

| No       | Hal                                                                                                                    | Keputusan Oki                                   |
| -------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| E1–E5    | Dokumen arsitektur yang tidak cocok dengan kode (ADR-0024 status, jumlah schema/role, batas nominal, ADR-0006 ikut K1) | boleh diperbaiki Dafrin / Oki sendiri / biarkan |
| O-1..O-9 | Temuan UAT modul Oki (M06, M09, M10, M11, M12, M01, portal karyawan), lihat `rencana-perubahan.md` bagian 3            | diterima untuk diperiksa / ditolak              |

### 8a. Keputusan modul Oki (paling penting)

Daftar lengkap ada di `bahan-keputusan-modul-oki.md`\
(OA1–OH6); validasinya di\
`validasi-konsep-modul-oki.md` (RO1–RO20).\
Di sini hanya yang memblokir alur atau perlu diputuskan bersama.

| No             | Pertanyaan                                                                                                                          | Kondisi sekarang                                                                                                                                                                      | Pilihan                                                                                                                      | Rekomendasi                                 | Keputusan                                                                                                                                                  | Oleh |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| **RO1 / OB4**  | Siapa boleh **membuat periode akuntansi**?                                                                                          | Tidak ada role yang bisa, termasuk Pemilik: hak `accounting_period:create` diminta route tetapi tidak ada di daftar hak (dicek 2026-11-27). Tanpa periode, posting jurnal gagal       | (a) Tambah hak `create` untuk Pemilik dan Akuntan. (b) Periode dibuat otomatis                                               | (a)                                         | (a) Pemilik dan Keuangan (gabungan Akuntan), tambah hak `accounting_period:create` (jawaban programmer B 27/11)                                            |      |
| **RO5**        | **Pertanggungjawaban kasbon** wajib diverifikasi dan disetujui dua orang berbeda, padahal keduanya hanya Aqim                       | Macet (`employee-advance.service.ts:217`, `:235`, dicek)                                                                                                                              | (a) Bella (Akuntan/Keuangan) diberi hak verifikasi. (b) Pemilik boleh dua-duanya (ikut K1a). (c) Manajer Operasional kedua   | (a)                                         | (b) cukup satu langkah oleh Aqim; aturan verifikator ≠ penyetuju dihapus (X2, jawaban programmer B 27/11)                                                  |      |
| **OA1 / OA2**  | **K12** hapus organisasi: caranya                                                                                                   | Role per organisasi; `organization_id` di 18 file skema                                                                                                                               | (a) Sekaligus. (b) Bertahap: sembunyikan pemilih organisasi dulu, lalu pindahkan role ke pengguna dan hapus kolom (ADR baru) | (b)                                         | (b) bertahap (jawaban programmer B 27/11)                                                                                                                  |      |
| **OA3 / OA4**  | **K13** login: web-admin tanpa Google; portal pelanggan dengan Google. Portal **karyawan** juga punya tombol Google: ikut dihapus?  | Google aktif bila kunci diisi                                                                                                                                                         | (a) Web-admin dan portal karyawan tanpa Google; portal pelanggan dengan Google (akun dicocokkan lewat email). (b) Ubah       | (a)                                         | (a); karyawan diundang, lalu mengganti kata sandi dan login; pelanggan satu jenis akun, data perusahaan diisi di profil (OA4) (jawaban programmer B 27/11) |      |
| **OA5–OA7**    | **Audit log** ditulis dalam transaksi yang sama; perubahan role, hapus anggota, dan persetujuan sendiri wajib tercatat              | Audit "fire-and-forget" (bisa hilang); perubahan role tidak diaudit                                                                                                                   | (a) Wajib, sebelum K1 dikerjakan. (b) Cukup seperti sekarang                                                                 | (a): syarat K1                              | (a) wajib, dikerjakan sebelum K1 (jawaban programmer B 27/11)                                                                                              |      |
| **OA10 / K2d** | Akuntan digabung ke Keuangan, atau Bella diberi dua role? Bila Bella memegang Keuangan, ia melihat gaji dan rekening semua karyawan | Isian lembar: "merging ke Keuangan"                                                                                                                                                   | (a) Gabung di kode. (b) Bella dua role                                                                                       | (b)                                         | (a) gabung di kode (X3, jawaban programmer B 27/11)                                                                                                        |      |
| **OB7 / OB8**  | Pembayaran dan klaim biaya tanpa pemeriksa kedua                                                                                    | Tidak ada cek pembuat ≠ penyetuju                                                                                                                                                     | (a) Tambah maker-checker. (b) Diterima, diawasi lewat laporan                                                                | (b) untuk tim kecil                         | (b) diterima, diawasi lewat laporan dan audit (jawaban programmer B 27/11)                                                                                 |      |
| **OD1 / OD2**  | Peminjaman aset: teknisi belum bisa mengajukan; persetujuan sendiri selalu lolos                                                    | Bug di hak dan pengecekan                                                                                                                                                             | (a) Perbaiki keduanya                                                                                                        | (a)                                         | (a) perbaiki keduanya; teknisi mengajukan dari daftar unit pinjam khusus (X7, jawaban programmer B 27/11)                                                  |      |
| **OE1 / K10**  | M11 Bonus & Investor                                                                                                                | Belum dibangun; `/finance/investors` terbuka untuk semua pengguna internal                                                                                                            | (a) Bangun dengan ADR baru. (b) Tunda, tutup halamannya                                                                      | (b) sampai Pemilik memberi skema bagi hasil | (b) ditunda; `/finance/investors` hanya Pemilik (jawaban programmer B 27/11)                                                                               | **[Diubah 28/11, IV-1: M11 dibangun lengkap sekarang, `rancangan-investor-m11.md`]** |
| **OG1**        | Absen lokasi di luar radius                                                                                                         | Tetap tersimpan, hanya ditandai                                                                                                                                                       | (a) Tolak. (b) Simpan dan tandai, SDM memeriksa                                                                              | (b)                                         | (a) tolak, berbeda dari rekomendasi (jawaban programmer B 27/11)                                                                                           |      |
| RO4            | Siapa boleh **membuka kembali periode** yang sudah ditutup/dikunci?                                                                 | Route pembuka periode hanya meminta hak `close`, jadi siapa pun yang boleh menutup juga bisa membuka kembali, termasuk periode terkunci (ditemukan saat menyusun diagram, 2026-11-27) | (a) Hanya Pemilik. (b) Pemilik dan Akuntan                                                                                   | (a), sesuai rencana M09                     | (a) hanya Pemilik; route pembuka periode memeriksa hak `reopen` (jawaban programmer B 27/11)                                                               |      |

### 8b. Isian yang saling bertentangan (perlu satu jawaban)

Ditemukan saat menyusun diagram sekarang vs sesudah (2026-11-27). Diagram\
"Sesudah" memakai rekomendasi sampai butir ini dijawab.

| No | Bertentangan                                                                                                                                                          | Pilihan                                                                                                      | Rekomendasi                                                       | Jawaban                                                                                                                              |
| -- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| X1 | **K1a = (b)** (Pemilik tidak boleh menyetujui sendiri jurnal, kasbon, pertanggungjawaban), padahal kasbon Aqim sendiri lalu butuh penyetuju lain yang belum punya hak | (a) Kasbon/pertanggungjawaban ikut K1 (Pemilik boleh). (b) Tetap (b), dan Bella diberi hak menyetujui kasbon | (a) untuk kasbon; jurnal tetap butuh orang kedua (Bella ↔ Aqim)   | (a) kasbon dan pertanggungjawaban ikut K1; jurnal tetap butuh orang kedua; Aqim tidak mengajukan kasbon (jawaban programmer B 27/11) |
| X2 | **RO5**: verifikator pertanggungjawaban. Lembar 8a merekomendasikan Bella; dokumen validasi modul Oki juga menawarkan "satu langkah oleh Aqim"                        | (a) Bella memverifikasi, Aqim menyetujui. (b) Aqim cukup satu langkah                                        | (a)                                                               | (b) Aqim cukup satu langkah (jawaban programmer B 27/11)                                                                             |
| X3 | **K2d**: tabel role berisi "Akuntan: merging ke Keuangan", kolom keputusan K2d masih kosong                                                                           | (a) Gabung di kode. (b) Bella dua role                                                                       | (b)                                                               | (a) gabung di kode (jawaban programmer B 27/11)                                                                                      |
| X4 | **Anggota**: ditandai "Hapus", tetapi tabel usulan K2 masih memberi Dafrin dan Oki role Anggota                                                                       | (a) Hapus; Dafrin dan Oki hanya Pekerja Lepas, tanpa absensi. (b) Tetap untuk Dafrin dan Oki                 | Ikuti apakah Dafrin dan Oki perlu absen dan slip gaji di aplikasi | (a) hapus; Dafrin dan Oki hanya Pekerja Lepas, tanpa absensi dan slip gaji (jawaban programmer B 27/11)                              |
| X5 | **K2b** (gabung Penjualan) dan **B1** (hapus "Tandai terkirim"): sudah dipakai di dokumen lain, tetapi kolom keputusannya belum diisi                                 | Konfirmasi                                                                                                   | (a) untuk K2b, (b) untuk B1                                       | Dikonfirmasi: K2b (a), B1 (b) (jawaban programmer B 27/11)                                                                           |
| X6 | **B2** (Pembelian dan Manajer Operasional boleh membatalkan PO): kedua role itu tidak dipakai, jadi pembatal tetap Aqim                                               | (a) Biarkan, berlaku bila nanti ada staf pembelian. (b) Hapus butir ini                                      | (a)                                                               | (a) biarkan, berlaku bila nanti ada staf pembelian (jawaban programmer B 27/11)                                                      |
| X7 | **OD1**: cara agar teknisi bisa mengajukan peminjaman. Lembar: "perbaiki"; bahan modul Oki: daftar unit pinjam khusus                                                 | (a) Daftar unit khusus untuk peminjaman. (b) Beri teknisi hak lihat aset                                     | (a): teknisi tidak perlu melihat seluruh register aset            | (a) daftar unit khusus (jawaban programmer B 27/11)                                                                                  |

### 8c. Keputusan teknis tambahan (tanya-jawab programmer B, 27/11)

Hal teknis yang tidak masuk ringkasan Pemilik, diputuskan setelah rapat.

| No | Hal | Keputusan |
|---|---|---|
| T-1 | Celah nomor dokumen (`lintas-modul/penomoran-dokumen.md` temuan 6) | **Tanpa celah**: nomor diambil di dalam transaksi penyimpanan dokumen |
| T-2 | Perpanjangan lisensi (M03 temuan 1–2) | Masa dihitung tahun/bulan kalender; kunci tetap di kontrak lama sampai periode baru mulai |
| T-3 | Kode/sumber aplikasi lisensi (M03 temuan 13) | Dikunci setelah aplikasi punya kontrak atau kunci API |
| T-4 | Tabel tanpa alur (S6): diskon, kontrak, target; tahap, milestone, laporan harian, KPI, rencana kerja; templat dan sub-tiket | **Dibangun alurnya**, setelah perbaikan prioritas tinggi; dirancang dulu per kelompok |
| T-5 | Tarif dan pembulatan pajak final (ERP-0016) | Bella mengisi tarif di master pajak saat UAT; ~~pembulatan rupiah penuh per dokumen~~ → **diubah 01/12 (programmer B, T-8): pajak dihitung sampai sen**; Aqim mengonfirmasi |
| T-8 | Uang di seluruh aplikasi (grill M06-3, programmer B 01/12; ADR-0032) | Penyimpanan tetap integer sen (`bigint`), hanya IDR (tanpa multi-currency). Semua konversi, format, dan hitungan lewat satu modul `@ims-erp/common/money` berbasis dinero.js. Layar admin `Rp 2.500.000,00`; situs publik dan portal pelanggan `Rp 38.500.000`. Pembulatan **half-even** sampai sen, kecuali PPh 21/BPJS/PKP dibulatkan ke bawah (aturan pajak), tagihan gateway ke atas (tidak kurang bayar), penyusutan dan pendapatan ditangguhkan dibagi rata dengan sisa ke bulan terakhir. Pajak sampai sen; ekspor Coretax dibulatkan saat ekspor bila DJP mewajibkan rupiah penuh. Tahap 1 = M06-3 (format/isian/seeder), tahap 2 = M06-15 (semua hitungan). Hasil hitungan bisa bergeser ±1 sen; jurnal lama tidak dihitung ulang. **Perlu diberitahukan ke Pemilik dan Aqim** |
| T-6 | Dokumen arsitektur usang (E1–E5, ADR-0020, ADR-0012 ganda) | Diperbaiki programmer B lewat PR, Oki meninjau; ADR-0020 accepted; `security-and-access.md` ditunda |
| T-7 | Aplikasi pilot lisensi (T24) | **Ditunda** |

### 8d. Portal pelanggan dan pesanan online (B-38, tanya-jawab programmer B 28/11)

Rincian di `3-rancangan/rancangan-portal-pesanan.md`. **Disetujui Pemilik 28/11 (dilaporkan programmer B).**

| No | Keputusan |
|---|---|
| PP-1 | Pesanan portal/website → draf SPH → disetujui (K1, K2b) dan dikirim → pelanggan menerima/minta revisi di portal → SO → faktur → bayar gateway |
| PP-2 | Barang berharga + "harga menyusul" jadi satu draf SPH; "minta penawaran" tetap form RFQ |
| PP-3 | Satu jenis akun, login Google; anggota dan peran dalam portal dihapus |
| PP-4 | Pemegang SPH pesanan online: Bilal (petugas bawaan) |
| PP-5 | Faktur termin tampil di portal dengan tombol Bayar; kuitansi otomatis dan bisa diunduh |
| PP-6 | Keranjang menampilkan ketersediaan stok, tanpa memesan stok |
| PP-7 | Ubah data perusahaan dari portal = permintaan yang diperiksa Penjualan |
| PP-8 | Semua prioritas Tinggi, urutan: P2 + P7 → P3 → P5 → P4 |

### 8e. Tambahan programmer B: laporan kerja dan potongan gaji (28/11)

Rincian di `3-rancangan/rancangan-laporan-kerja-dan-potongan-gaji.md`. Keduanya prioritas Tinggi. **Disetujui Pemilik 28/11 (dilaporkan programmer B).**

| No | Keputusan |
|---|---|
| PG-1–PG-5 | Pengaturan potongan di Pengaturan → Gaji: per hari = gaji pokok ÷ hari kerja; alpa, izin tanpa gaji, terlambat (toleransi + nominal per kejadian), pro-rata |
| LK-1–LK-3 | Laporan harian wajib semua karyawan di portal karyawan; pengingat; hari tanpa laporan tercatat; menyusul maks. 2 hari |
| LK-4–LK-6 | Laporan mingguan/bulanan otomatis dari harian + ringkasan karyawan; dinilai Aqim, skor 1–5 per aspek + komentar |
| LK-7 | Unduhan PDF per karyawan; rekap per tim disiapkan untuk nanti |

### 8f. Karyawan kantor, lapangan, dan teknisi freelance (tanya-jawab programmer B 28/11)

Rincian di `3-rancangan/rancangan-karyawan-kantor-lapangan-freelance.md`. **Disetujui Pemilik 28/11 (dilaporkan programmer B).**

| No | Keputusan |
|---|---|
| KL-1, KL-2 | Isian Penempatan Kantor/Lapangan; kantor absen cap waktu, lapangan absen dengan check-in lokasi proyek |
| KL-3 | Teknisi freelance = data karyawan jenis Freelance, bisa masuk portal karyawan, tanpa kuota cuti dan gaji bulanan (memperjelas OG4) |
| KL-4 | Bayaran freelance harian atau borongan per orang, dibayar Keuangan, masuk biaya proyek |
| KL-5, KL-6 | Freelance: tugas proyek yang ditugaskan, check-in, bukti, laporan harian, pinjam alat, kasbon, dinilai; tanpa tiket; role Pekerja Lepas diperluas. Dafrin dan Oki tetap tanpa data karyawan (X4) |
| KL-7 | Karyawan kantor yang punya tugas proyek bekerja dengan cara lapangan hari itu, penempatan tidak diubah (contoh Bilal) |
| KL-8 | Check-in pertama di kantor **atau** di lokasi dihitung hadir |
| KL-9 | Hari tugas lapangan tidak dihitung terlambat, kecuali PM mengisi jam mulai lapangan |
| KL-10 | Kasbon untuk siapa pun yang punya tugas proyek aktif (mengubah cakupan OB13/RO6) |
| KL-11, KL-12 | Penempatan tetap dua pilihan; bayaran tetap gaji bulanan + lembur |
| Tampilan | Kartu "Hari ini" di portal mengikuti keadaan hari (absen kantor / tugas lapangan / cuti), menu portal per jenis karyawan, kolom Sumber di absensi SDM, jam mulai lapangan di tugas proyek, kartu "Di lapangan hari ini" untuk Aqim (rincian bagian 6 dokumen) |

### 8g. Pekerjaan non-modul: impor, server, backup, UAT resmi, pelatihan (tanya-jawab programmer B 28/11)

Rincian di `3-rancangan/rancangan-serah-terima.md`.

| No | Keputusan |
|---|---|
| NM-1, NM-2 | Impor templat Excel semua-atau-tidak: pelanggan + pemasok, barang + stok awal, akun + saldo awal + piutang/utang awal, aset + karyawan |
| NM-3, NM-4 | Backup harian database + berkas, disalin ke luar server, 30 hari, uji restore bulanan; dipasang di server perusahaan |
| NM-5, NM-6 | Tinggi: server siap pakai (Chromium, S3, SMTP, scheduler) dan batas percobaan login |
| NM-7, NM-8 | Pelatihan tatap muka; panduan lengkap per modul + panduan penggunaan dari awal sampai akhir |
| NM-9 | U01–U32 disalin ke repo dan dipetakan; hasil di Excel UjiTerima (menunggu file Excel) |
| NM-10 | Panduan deploy/rollback/backup ditulis Oki, ditinjau Dafrin |
| NM-11 | Templat dokumen daftar tunggu; halaman cetak mengikuti contoh surat perusahaan |

### 8h. n8n, WhatsApp, dan asisten AI (tanya-jawab programmer B 28/11)

Rincian di `3-rancangan/rancangan-n8n-whatsapp.md`.

| No | Keputusan |
|---|---|
| N8-1 | n8n self-host di server perusahaan |
| N8-2 | WAHA dulu dengan nomor khusus perusahaan; pindah ke Meta Cloud API resmi nanti (langkah pendaftaran di rancangan bagian 5) |
| N8-3, N8-4 | Staf diberi tahu lewat WA (n8n) + Perlu Tindakan; penerima mengikuti role baru |
| N8-5 | Semua jenis pesan pelanggan, masing-masing dengan sakelar on/off di Pengaturan, bawaan mati sampai Aqim menyetujui teks |
| N8-6 | Event baru: menunggu persetujuan, pesanan online, SO terkirim/selesai, pengingat laporan harian |
| N8-7 | Asisten AI aktif saat go-live, penyedia dipilih Aqim |
| N8-8 | Prioritas Tinggi sebelum rilis |
| N8-10 | Nama perusahaan di pesan WA: CV Inti Multi Solusi |
| N8-9 | Teks pesan dikelola dan disetujui langsung di n8n saat uji (teks awal di `teks-pesan-wa-pelanggan.md`); sakelar on/off tetap di ERP |

### 8i. Biaya perjalanan teknisi dan investor (tanya-jawab programmer B 28/11)

Rincian di `3-rancangan/rancangan-biaya-perjalanan.md` dan `3-rancangan/rancangan-investor-m11.md`.

| No | Keputusan |
|---|---|
| BP-1 | Kasbon + pertanggungjawaban dengan foto nota, dan klaim penggantian di portal; masuk biaya proyek |
| BP-2, BP-3 | Uang makan harian tetap (dalam/luar kota) dari check-in sah; hotel, transport, tiket, bensin, tol, parkir pakai nota |
| BP-4, BP-5 | Batas di pengaturan + peringatan + alasan; kategori hotel, makan, transport (bensin/tol/parkir), tiket perjalanan |
| BP (konfirmasi) | Dikonfirmasi programmer B 28/11 ("baiklah") |
| **IV-1** | **M11 dibangun lengkap sekarang (mengubah K10, OE1–OE4)**, prioritas Tinggi |
| IV-2–IV-4 | Dana investor: modal, pinjaman (angsuran + imbal tetap), dana per proyek; dicatat Aqim sendiri |
| IV-5 | ~~Bagi hasil tahunan, porsi persen per investor~~ **Diubah 2/12 (M11-4):** frekuensi global (bulan/kuartal/6 bulan/tahun), satu persen global dibagi menurut rata-rata modal harian, dasar laba bersih (rugi dibawa), cadangan % + batas saldo kas minimum (sisa tertunda), dana per proyek dari % margin proyek |
| IV-7–IV-10 | Banyak investor (contoh "Bapak Budi Santoso", samaran); ~~dana dicatat Aqim saja~~ **IV-8 diubah 2/12:** investor me-request tambah modal dan penarikan dari portal, Aqim setuju/tolak; login undangan email + kata sandi + kode verifikasi email; dasbor satu halaman analitik, ekspor Excel/PDF |
| IV-11–IV-18 | **2/12 (M11-4, ADR-0033):** Aqim menambah investor + modal awal lalu mengundang; setuju request = uang diterima + jurnal; penarikan dibayar Bella; schema `investor` tanpa `organization_id`; akun usulan 2-2200, 2-2300, 5-1600, 8-4000 (dicek Bella). Rincian: [`rancangan-investor-m11.md`](../3-rancangan/rancangan-investor-m11.md) |
| IV-6 | Portal investor: setoran/saldo, angsuran, bagi hasil, laporan ringkas, hasil proyek yang didanai |

### 8j. Produk website dinamis (keputusan Dafrin 12/12, ERP-0333)

Rincian di `3-rancangan/rancangan-produk-website.md`.

| No | Keputusan |
|---|---|
| WP-1 | Isi detail website (ringkasan, fitur, tabel spesifikasi, datasheet) diisi di kartu Website Listing; galeri = foto produk yang sudah ada |
| WP-2 | Rating disembunyikan sampai ada fitur ulasan |
| WP-3 | Tanda Unggulan menentukan produk beranda; ikon dan gambar kategori di master kategori; jumlah produk dihitung otomatis |
| WP-4 | Bandingkan produk dan harga bertingkat: "Segera hadir" dulu, pembaruan lanjutan |
| WP-5 | Produk terkait otomatis dari kategori yang sama |
| WP-6 | Semua data produk di landing dibaca dari ERP; data statis hanya mode demo |
| WP-7 | Produk saja; komponen/material tidak tampil di website (tugas lanjutan bersama Oki) |
| WP-8 | Form produk web-admin menandai isian yang tampil di website/portal ("Tampil di website" + tempat tampilnya) |

## 9. Kesimpulan

| Bagian                                     | Kesimpulan                         |
| ------------------------------------------ | ---------------------------------- |
| Konsep saat ini (17 role, alur di kode)    | **dipakai, dengan perubahan** sesuai keputusan di lembar ini (rapat 27/11) |
| Matriks role dan hak per dokumen           | **setuju** sesuai rekomendasi bagian 6 (rapat 27/11) |
| Urutan pengerjaan (`rencana-perubahan.md`) | **setuju**: audit dalam transaksi, lalu K1, lalu perbaikan prioritas tinggi (rapat 27/11) |

**Tindak lanjut**

| No | Tindakan                                                                                       | Penanggung jawab | Tenggat |
| -- | ---------------------------------------------------------------------------------------------- | ---------------- | ------- |
| 1  | Salin keputusan ke semua catatan `docs/adjustment/` | Dafrin | **Selesai 2026-11-27** |
| 2  | Ubah ADR-0006 butir 6 sesuai K1 = (b) | Oki | Sebelum K1 dikodekan (setelah audit dalam transaksi, OA5–OA7) |
| 3  | Atur ulang role anggota sesuai K2 (bagian 1, tabel role per orang) | Aqim | Setelah rilis perubahan hak role (M12-5: K2b, K2d, Anggota, Admin) |
| 4  | Atur format kode pemasok sesuai K6 (Administrasi → Nomor Kode) | Aqim | Setelah perbaikan pratinjau nomor (X-3); sebelum PO pertama berikutnya |
| 5  | Beri tahu Pemilik dan Aqim tentang T-8 (pajak sampai sen, pembulatan half-even, selisih ±1 sen; jurnal lama tetap) | Oki | Sebelum M06-15 di-merge |
|    |                                                                                                |                  |         |

**Tanda tangan**

| Pemilik | Oki | Dafrin |
| ------- | --- | ------ |
| Disetujui 2026-11-27 (rapat, dilaporkan Dafrin) | Hadir 2026-11-27; tinjauan dokumen di PR #171 | 2026-11-27 |
