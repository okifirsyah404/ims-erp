# Peta kode tugas Oki

Disusun 2026-11-28. Kembali ke [aturan pengerjaan](README.md) ·
[catatan penyesuaian](../README.md).

**Kegunaan.** Satu entri per tugas Oki: perilaku yang dituju
(**Seharusnya**, dengan nomor keputusan), keadaan kode sekarang
(**Sekarang**, dengan bukti `path:baris`), file yang disentuh, skema,
test, UAT, dan ketergantungan. Bukti baris dicek ke kode pada 2026-11-28
(branch `docs/adjustment-langkah-7`, sama dengan `main` sesudah PR #171).
Nomor baris bisa bergeser; cari nama fungsinya bila tidak cocok.

**Cara pakai.**
1. Cari ID tugas di indeks di bawah (`P7-*`, `M12-*`, `M09-*`, `M10-*`,
   `M06-*`, `M11-*`, `PK-*`, `X-*`, atau `PH-*` untuk baris peta halaman
   yang belum punya nomor sendiri).
2. Buka **hanya** file di tabel "File yang diubah" entri itu. Path bertanda
   **(baru)** belum ada; namanya usulan sesuai konvensi modul.
3. Bila menyentuh skema: Gate 1 (`docs/database/`, `docs.dbml` dulu) dan
   Gate 2 (grill) sesuai `AGENTS.md`, lalu `gen-logical-references.ts` dan
   `validate-dbml.ts`.
4. Tulis UAT di `uat/` memakai butir **UAT** entri sebagai titik awal
   ([`uat-pengerjaan.md`](uat-pengerjaan.md)).
5. Yang ditandai "dicek saat desain" belum dipastikan di kode; jangan
   dianggap sudah ada.

**Singkatan sumber.** OA–OG: [`bahan-keputusan-modul-oki.md`](../2-keputusan/bahan-keputusan-modul-oki.md);
K*, RO*, X*, KL-*: [`lembar-keputusan-rapat.md`](../2-keputusan/lembar-keputusan-rapat.md);
IV: [`rancangan-investor-m11.md`](../3-rancangan/rancangan-investor-m11.md);
BP: [`rancangan-biaya-perjalanan.md`](../3-rancangan/rancangan-biaya-perjalanan.md);
KL: [`rancangan-karyawan-kantor-lapangan-freelance.md`](../3-rancangan/rancangan-karyawan-kantor-lapangan-freelance.md);
NM: [`rancangan-serah-terima.md`](../3-rancangan/rancangan-serah-terima.md);
N8: [`rancangan-n8n-whatsapp.md`](../3-rancangan/rancangan-n8n-whatsapp.md);
KF: [`kekurangan-fitur.md`](../3-rancangan/kekurangan-fitur.md);
RD/RM/PM: [`rancangan-menu-dasbor-dan-form.md`](../3-rancangan/rancangan-menu-dasbor-dan-form.md).
Path backend relatif ke `apps/backend/`, web-admin ke `apps/web-admin/src/`,
portal karyawan ke `apps/web-employee/src/`, kecuali ditulis lengkap.

---

## Indeks

**Cara memakai:** kerjakan dari **nomor terkecil** yang semua isi kolom
"Mulai setelah" sudah masuk `main`. Kalau masih menunggu orang lain, lompat
ke nomor berikutnya yang sudah bisa, lalu kembali. Jangan membuka tugas di
luar daftar ini. Urutan disusun 2026-11-28 dari baris "Bergantung pada"
setiap entri: tugas yang ditunggu banyak tugas lain ada di atas. Tugas
yang menunggu Dafrin, Aqim, atau Bella ditulis dengan nama orangnya.

**Kolom Progres** (diperbarui di PR yang menutup tugas, lihat
[README §1 langkah 10](README.md#langkah-rinci)): ⬜ Belum · 🔄 Dikerjakan
(tulis nama branch) · 🧪 UAT terbuka (sudah di `main`, tetapi `uat/<ID>.md`
belum Valid semua) · ✅ Selesai (sudah di `main` dan UAT Valid semua) ·
❌ Dibatalkan (tidak dikerjakan; alasan di entrinya).
Rincian per tugas ada di blok **Progres** setiap entri. Status awal diisi
2026-11-29 dari riwayat merge dan file `uat/`.

**Ringkasan 2026-12-03 (UAT browser M10-11, akhir sesi):** ✅ 37 dari 48 · 🧪 0 · 🔄 3 · ⬜ 7 · ❌ 1. No. 30 ✅: rekap terutang/dibayar/sisa, setor sebagian lalu lunas (pemotongan Dibayar), batalkan setoran dengan alasan, teks bantuan id/en, migrasi + seed dua kali di database dev lokal Valid; tanpa temuan. Tersisa 🔄: M10-9 (uji impor Coretax dan kolom D12, Bella), M11-4 (tinjauan ADR-0033), M11-6 (layar potongan kas minimum dan penyelesaian dana proyek).

**Ringkasan 2026-12-03 (UAT browser M09-17 + M10-13):** ✅ 36 dari 48 · 🧪 0 · 🔄 4 · ⬜ 7 · ❌ 1. No. 29 ✅: kwitansi dengan potongan PPh 23 melunasi faktur dan mencatat bupot pelanggan, saringan "Dipotong pelanggan", teks bantuan id/en, migrasi + seed dua kali di database dev lokal Valid; tanpa temuan. Tersisa 🔄: M10-11, M10-9 (gerbang Bella), M11-4, M11-6.

**Ringkasan 2026-12-03 (UAT browser M10-9):** no. 44 tetap 🔄: langkah 3 (Bayar pemasok dua tagihan → dua Bupot, DPP tanpa PPN, NPWP), 4 (dokumen referensi manual), 7 (teks bantuan id/en) dan 8 (migrasi + seed dua kali di database dev lokal) Valid; M10-9-F3 (kolom Pihak menampilkan `supplier`) dan M10-9-F4 (tanggal referensi tidak bisa dikosongkan) diperbaiki. Tersisa langkah 1 dan 6 menunggu Bella. Hitungan tidak berubah.

**Ringkasan 2026-12-03 (M10-11 dikerjakan):** no. 30 ⬜ → 🔄 (`feat/erp-0259-m10-11-tax-paid-balance`, ERP-0259, bertumpuk di atas #268 yang sudah berisi #270, disinkronkan dengan `main` #269): rekap pajak menampilkan terutang / dibayar / sisa per masa, setor pajak di Keuangan dipilih per masa dan catatan pajak (tabel baru `tax.tax_payments`), lunas → pemotongan kita masa itu Dibayar, Batalkan setoran membalik mutasi kas. Migrasi di-generate tanpa database; tanpa UAT browser (atas arahan). Hitungan lain tidak dihitung ulang di ringkasan ini.

**Ringkasan 2026-12-03 (akhir sesi UAT browser):** ✅ 35 dari 48 · 🧪 0 · 🔄 2 · ⬜ 10 · ❌ 1. M09-3, M09-4, M09-8 dipindah ke ✅ (UAT Valid semua sejak 30/11 dan sudah di `main` lewat #214, #215, #216; tidak diuji ulang). Tersisa 🔄: M11-4 (langkah 1 tinjauan ADR-0033 oleh Dafrin/Oki; O2 halaman Aturan Posting kini dilihat di browser) dan M11-6 (layar potongan kas minimum dan penyelesaian dana proyek, butir O4).

**Ringkasan 2026-12-03 (UAT browser M11-6, M11-7):** ✅ 32 dari 48 · 🧪 0 · 🔄 5 · ⬜ 10 · ❌ 1. M11-7 ✅: dasbor investor, rincian bagi hasil, Excel dan PDF berkop, batas data antar-investor dilihat di browser. M11-6 tetap 🔄: hitung, rincian, setujui (jurnal), publikasikan dan bayar satu baris Valid di browser, M11-6-F3 diperbaiki; layar potongan kas minimum dan penyelesaian dana proyek belum bisa dilihat dengan data dev (butir O4).

**Ringkasan 2026-12-03 (UAT browser M11-5):** ✅ 31 dari 48 · 🧪 0 · 🔄 6 · ⬜ 10 · ❌ 1. M11-5 ✅: tambah investor dengan modal awal, pinjaman dengan pratinjau 12 angsuran, setujui/tolak request, Bella membayar angsuran dengan jurnal, dan hak akses Keuangan/SDM dilihat di browser; M11-5-F4 (tautan request di kartu dasbor Keuangan) diperbaiki.

**Ringkasan 2026-12-03 (UAT browser M09-19):** ✅ 30 dari 48 · 🧪 0 · 🔄 7 · ⬜ 10 · ❌ 1. M09-19 ✅: Pengaturan → Perjalanan (simpan, hak akses), klaim perjalanan Fahri dari portal dengan nota dan alasan melebihi batas, persetujuan Aqim dengan peringatan, dan biaya proyek per orang dilihat di browser.

**Ringkasan 2026-12-03 (UAT browser M10-3):** ✅ 29 dari 48 · 🧪 0 · 🔄 8 · ⬜ 10 · ❌ 1. M10-3 ✅: masa Bupot mengikuti tanggal transaksi, koreksi masa manual tidak tertimpa, ubah tanggal menurunkan masa ulang, XML bukti potong per masa, teks bantuan id/en dilihat di browser.

**Ringkasan 2026-12-03 (UAT browser M10-2):** ✅ 28 dari 48 · 🧪 0 · 🔄 9 · ⬜ 10 · ❌ 1. M10-2 ✅: dialog Ubah catatan pajak menghitung pajak dari DPP (12.000.000 → 1.320.000), Simpan, dan teks bantuan id/en dilihat di browser.

**Ringkasan 2026-12-03 (UAT browser M09-2):** ✅ 27 dari 48 · 🧪 0 · 🔄 10 · ⬜ 10 · ❌ 1. M09-2 ✅: akun ke-150 (`6-9060`) disimpan di Anggaran Proyek, pemilih akun di Bagan Akun, Aturan Posting, Buku Besar, Saldo Awal, Klaim baru dan Kas & Bank dilihat di browser; M09-2-F5 (baris klaim/pertanggungjawaban hanya menampilkan kode) diperbaiki. Hitungan ulang dari Indeks: dua baris ganda lama No 34/35 (⬜) dihapus, jadi totalnya 48 tugas, bukan 50.

**Ringkasan 2026-12-03 (M09-17 + M10-13 dikerjakan):** no. 29 ⬜ → 🔄 (`feat/erp-0258-m09-17-pph23-kredit-pajak`, ERP-0258, bertumpuk di atas #268): bupot PPh 23 yang dipotong pelanggan di kwitansi tercatat di `tax` sebagai kredit pajak (`direction = withheld_from_us`), saringan arah + kolom pelanggan di Pemotongan, tidak ikut Coretax dan tidak pernah terbayar. Migrasi di-generate tanpa database; tanpa UAT browser (atas arahan). Hitungan lain tidak dihitung ulang di ringkasan ini.

**Ringkasan 2026-12-02 (M10-9 dikerjakan):** M10-9 ⬜ → 🔄 (`feat/erp-0257-m10-9-coretax-bupot`, ERP-0257): XML Bupot mengikuti templat BPPU DJP, satu Bupot per tagihan dengan DPP tanpa PPN dan NPWP pemasok, dokumen referensi (3 kolom baru), nominal XML rupiah bulat (D14). Uji impor Coretax dan kolom D12 menunggu Bella; migrasi/seed menunggu database lokal; tanpa UAT browser (atas arahan). Hitungan lain tidak dihitung ulang di ringkasan ini.

**Ringkasan 2026-12-02 (PH-PINJAM):** ✅ 26 dari 50 · 🧪 1 · 🔄 6 · ⬜ 16 · ❌ 1. PH-PINJAM selesai (ERP-0242: serah setelah disetujui, nama bukan ID, kondisi kembali, Terlambat). Tersisa yang tertahan: PH-WA (X-14), PH-DASBOR (kartu modul langkah 9).

**Ringkasan 2026-12-02 (M09-19 dikerjakan):** ✅ 25 dari 50 · 🧪 1 · 🔄 6 · ⬜ 17 · ❌ 1. M09-19 di `feat/erp-0246-m09-19-biaya-perjalanan` (ERP-0246): Pengaturan → Perjalanan (uang makan dalam/luar kota, batas per kategori), pertanggungjawaban kasbon dan klaim perjalanan dari portal dengan foto nota per baris, peringatan melebihi batas + alasan, biaya proyek per orang saat disetujui; UAT lewat service nyata + database sekali pakai, layar belum diuji di browser (atas arahan), jadi setelah merge menjadi 🧪.

**Ringkasan 2026-12-01 (M10-3 dikerjakan):** ✅ 25 dari 50 · 🧪 1 · 🔄 5 · ⬜ 18 · ❌ 1. M10-3 di `feat/erp-0244-masa-bupot-otomatis` (ERP-0244): masa Bupot dari tanggal transaksi, koreksi manual; disinkronkan dengan `main` setelah M10-2 (#253); UAT browser belum dijalankan, jadi setelah merge menjadi 🧪.

**Ringkasan 2026-12-01 (M10-2):** ✅ 25 dari 50 · 🧪 1 · 🔄 4 · ⬜ 19 · ❌ 1. M10-2 (ERP-0245; ERP-0242–0244 sudah dipakai PH-PINJAM, B-35, M10-3) kode, test, seeder dan dokumen selesai: DPP draf diubah → pajak dihitung ulang DPP × tarif tanggal 1 masa di service, `taxAmount` kiriman diabaikan (juga saat buat catatan), dialog menampilkan pajak hasil hitung; UAT Valid lewat test + database sekali pakai, langkah 2 dan 6 (tampilan dialog, teks bantuan) menunggu browser (tidak dijalankan atas permintaan).

**Ringkasan 2026-12-02 (M11-4):** M11-4 ⬜ → 🔄 (`feat/erp-0248-m11-4-investor-schema`, ERP-0248): ADR-0033, schema `investor` 10 tabel, seeder Budi + Sari dengan jurnal; alur Pemilik 2/12 mengubah IV-5 (frekuensi global) dan IV-8 (request dari portal), entri M11-5..M11-7 disesuaikan. UAT langkah 2–8 Valid (database sekali pakai + test), langkah 1 (tinjauan ADR) di PR; tanpa UAT browser (tugas skema). Hitungan lain tidak dihitung ulang di ringkasan ini.

**Ringkasan 2026-12-01 (UAT browser 10 tugas digabung dengan PH-IMPOR selesai):** ✅ 25 dari 50 · 🧪 1 · 🔄 3 · ⬜ 20 · ❌ 1. Hitungan ulang setelah sinkron #249 dengan `main` (PH-IMPOR #247/#248).

**Ringkasan 2026-12-01 (UAT browser 10 tugas, setelah sinkron dengan `main` sampai PH-IMPOR PR 1):** ✅ 24 dari 50 · 🧪 1 · 🔄 4 · ⬜ 20 · ❌ 1. Sepuluh tugas yang menunggu UAT browser kini ✅ (M09-15, M09-16, M10-1, M06-3, M06-14, M06-6, M06-1, M06-2, M09-7, M09-18); ringkasan per tugas di bawah dihitung sebelum sinkron (dari 47).

**Ringkasan 2026-12-01 (UAT browser M09-18):** ✅ 16 dari 47 · 🧪 3 · 🔄 3 · ⬜ 24 · ❌ 1. M09-18 ✅: bayar upah harian Ade dan borongan, biaya proyek kategori upah, batalkan upah dengan alasan, teks bantuan dilihat di browser; portal Rekap upah Ade tetap bukti DB + test (Ade tanpa login). Berikutnya: tugas lintas modul `Accept-Language` di klien web-admin lain, daftar Aset tetap gagal setelah aset berbuku dihapus (sejak ERP-0145), rute reversal pembayaran karyawan.

**Ringkasan 2026-12-01 (UAT browser M09-7):** ✅ 15 dari 47 · 🧪 3 · 🔄 4 · ⬜ 24 · ❌ 1. M09-7 ✅: kasbon disetujui, dicairkan, dipertanggungjawabkan dan disetujui sekali dengan jurnal, persetujuan sendiri Pemilik, tolak tanpa tugas aktif dan FU12 dilihat di browser; M09-7-F1 (kartu kasbon hilang dari halaman Beban sejak 28/11) diperbaiki.

**Ringkasan 2026-12-01 (UAT browser M06-2):** ✅ 14 dari 47 · 🧪 3 · 🔄 5 · ⬜ 24 · ❌ 1. M06-2 ✅: PM ditolak menyetujui/menyerahkan pengajuannya sendiri, Pemilik menyetujui sendiri dengan lencana audit, persetujuan orang lain dan serah langsung diaudit, pembatalan oleh Pemilik, teks bantuan id/en dilihat di browser.

**Ringkasan 2026-12-01 (UAT browser M06-1):** ✅ 13 dari 47 · 🧪 3 · 🔄 6 · ⬜ 24 · ❌ 1. M06-1 ✅: daftar unit siap pinjam tanpa nilai aset untuk Teknisi dan Gudang, pencarian, serah sendiri ditolak, teks bantuan id/en dilihat di browser; M06-1-F1 (pesan peminjaman dalam bahasa Inggris) diperbaiki.

**Ringkasan 2026-12-01 (UAT browser M06-6):** ✅ 12 dari 47 · 🧪 3 · 🔄 7 · ⬜ 24 · ❌ 1. M06-6 ✅: aset dipinjam ditolak saat Arsipkan dan Ajukan penghapusan, Setujui/Eksekusi membatalkan penghapusan otomatis dengan audit, dilihat di browser; M06-6-F1 (pesan aset dalam bahasa Inggris) diperbaiki.

**Ringkasan 2026-12-01 (UAT browser M06-14):** ✅ 11 dari 47 · 🧪 3 · 🔄 8 · ⬜ 24 · ❌ 1. M06-14 ✅: tanpa menu/halaman/POST penyusutan manual, run November 5 disusutkan + 4 dikapitalisasi otomatis dalam jurnal seimbang, tabel "Tidak disusutkan", teks bantuan dilihat di browser.

**Ringkasan 2026-12-01 (UAT browser M06-3):** ✅ 10 dari 47 · 🧪 3 · 🔄 9 · ⬜ 24 · ❌ 1. M06-3 ✅: aset Rp 2.500.000 tersimpan 250.000.000 sen dan tampil Rp 2.500.000,00, jurnal penghapusan Rp 500.000, format uang lintas modul dan teks bantuan id/en dilihat di browser.

**Ringkasan 2026-12-01 (UAT browser M10-1):** ✅ 9 dari 47 · 🧪 3 · 🔄 10 · ⬜ 24 · ❌ 1. M10-1 ✅: tambah/ubah tarif, kunci tarif berlaku dan dirujuk, hapus ditolak bila dirujuk, hak akses, teks bantuan id/en dilihat di browser; M10-1-F1 (galat pajak dalam bahasa Inggris) diperbaiki.

**Ringkasan 2026-12-01 (UAT browser M09-16):** ✅ 8 dari 47 · 🧪 3 · 🔄 11 · ⬜ 24 · ❌ 1. M09-16 ✅: batal mutasi manual dan pindah dana sepasang, penolakan (dua kali, dokumen lain, rekonsiliasi, layar Jurnal, saldo), hak akses, dan rute baru dilihat di browser; M09-16-F1 (kolom Kode) diperbaiki.

**Ringkasan 2026-12-01 (UAT browser M09-15):** ✅ 7 dari 47 · 🧪 3 · 🔄 12 · ⬜ 24 · ❌ 1. M09-15 ✅: pindah dana CASH → BCA, keterangan bawaan, kolom Akun, lencana, penolakan saldo dan hak akses dilihat di browser.

**Ringkasan 2026-12-01 (PH-IMPOR selesai):** ✅ 15 dari 50 · 🧪 1 · 🔄 13 · ⬜ 20 · ❌ 1. PH-IMPOR selesai (PR 2 impor register aset). Tugas M12/PH/PK yang bisa dikerjakan sudah habis; tersisa yang tertahan: PH-PINJAM (M06-1/M06-2 draf), PH-WA (X-14), PH-DASBOR (kartu modul langkah 9).

**Ringkasan 2026-12-01 (PH-IMPOR PR 1, setelah sinkron dengan PH-LAPHARIAN):** ✅ 14 dari 50 · 🧪 1 · 🔄 14 · ⬜ 20 · ❌ 1. PH-IMPOR PR 1 Keuangan (impor daftar akun dan saldo awal, templat piutang/utang awal Excel); PR 2 impor aset berikutnya.

**Ringkasan 2026-12-01 (PH-LAPHARIAN):** ✅ 14 dari 48 · 🧪 1 · 🔄 13 · ⬜ 19 · ❌ 1. PH-LAPHARIAN selesai (layar dari B-44; ditambah kartu Beranda "Laporan harian"). Berikutnya PH-IMPOR.

**Ringkasan 2026-12-01 (PK-10):** ✅ 13 dari 48 · 🧪 1 · 🔄 13 · ⬜ 20 · ❌ 1. PK-10 selesai (menu portal per freelance/tugas proyek/kasbon terbuka, halaman tersembunyi ditolak, kartu "Hari ini" mengikuti cuti, tugas lapangan, atau absen kantor). Berikutnya PH-LAPHARIAN, lalu PH-IMPOR.

**Ringkasan 2026-12-01 (PK-9):** ✅ 12 dari 48 · 🧪 1 · 🔄 13 · ⬜ 21 · ❌ 1. PK-9 selesai (SDM → Kunjungan lokasi untuk Pemilik dan SDM: hari ini, saring rentang/proyek/karyawan, swafoto, jarak, tautan Google Maps; peta Leaflet tertanam dicatat sebagai pengembangan berikutnya). Berikutnya PK-10, lalu PH-LAPHARIAN, PH-IMPOR.

**Ringkasan 2026-12-01 (PH-PORTAL, setelah sinkron dengan PH-UNDANG):** ✅ 11 dari 48 · 🧪 1 · 🔄 13 · ⬜ 22 · ❌ 1. PH-PORTAL selesai (kasbon di portal, riwayat kunjungan sendiri, lupa sandi, absen di luar radius ditolak saat check-in dan check-out). Berikutnya PK-9, lalu PK-10, PH-LAPHARIAN, PH-IMPOR.

**Ringkasan 2026-12-01 (PH-UNDANG ditutup):** ✅ 10 dari 48 · 🧪 1 · 🔄 13 · ⬜ 23 · ❌ 1. PH-UNDANG Valid semua: Unggah file diuji di browser, F8 (pesan kesalahan baris berbahasa Inggris) ditutup di ERP-0234. Berikutnya PH-PORTAL dan PK-9 (disetujui Dafrin 1/12), lalu PK-10, PH-LAPHARIAN, PH-IMPOR.

**Ringkasan 2026-12-01 (M12-14 ditutup):** ✅ 9 dari 48 · 🧪 2 · 🔄 13 · ⬜ 23 · ❌ 1. M12-14 UAT Valid semua (langkah 9 gugur, keputusan Dafrin; logo dan 409 pemilik terakhir diuji); temuan F13 (cek izin 429 karena batas P7-7) dan F14 (label peran di Log Audit) ditutup di ERP-0233. M12 kini sepenuhnya bagian Dafrin; sisa M12: M12-17.

**Ringkasan 2026-12-01 (M12-SISA):** ✅ 8 dari 48 · 🧪 3 · 🔄 13 · ⬜ 23 · ❌ 1. M12-6..M12-13 dicek di kode: M12-6, M12-7, M12-13 gugur; M12-8, M12-9 sudah; M12-10..M12-12 selesai sebagai M12-SISA (pesan nama pengguna klaim, galat masuk Bahasa Indonesia, Log Audit: hari Jakarta, semua 115 tindakan bisa dicari, jenis sasaran dan rincian terbaca). Sisa M12: M12-14 (keputusan Oki langkah 9), M12-17 (daftar tunggu).

**Ringkasan 2026-12-01 (M12-16, setelah sinkron dengan M06/M09 di `main`):** ✅ 7 dari 47 · 🧪 3 · 🔄 13 · ⬜ 23 · ❌ 1. M12-16 selesai (alamat CSV laporan diperbaiki; ekspor Log Audit dan piutang `.xlsx`; PDF laba rugi/neraca/arus kas berkop; setiap unduhan diaudit). M12 prioritas Tinggi tinggal M12-14 (keputusan Oki langkah 9).

**Ringkasan 2026-12-01 (M09-18, setelah sinkron dengan M09-15/M09-16 di `main`):** ✅ 6 dari 47 · 🧪 3 · 🔄 13 · ⬜ 24 · ❌ 1. M09-18 (ERP-0231; ERP-0229/0230 dipakai M09-15/M09-16) kode, test, migrasi, seeder dan dokumen selesai: Bella membayar upah freelance dari rekap B-45 dalam satu klik (tabel HR `freelance_wages`/`freelance_wage_days`, jurnal akrual 5-1500/2-1610, biaya proyek kategori `labor`, pembayaran `freelance_wage` dieksekusi), Batalkan membalik semuanya, portal "Rekap upah"; UAT Valid lewat test + database sekali pakai, browser tidak dijalankan atas permintaan.
**Ringkasan 2026-12-01 (M09-16):** ✅ 6 dari 47 · 🧪 3 · 🔄 12 · ⬜ 25 · ❌ 1. M09-16 (ERP-0230; ERP-0229 dipakai M09-15) kode, test, seeder dan dokumen selesai, sudah disinkronkan dengan M09-15 di `main`: mutasi kas/bank manual dibatalkan dengan alasan (Dibatalkan, jurnal pembalik, saldo kembali, audit); pindah dana dibatalkan sebagai satu pasangan (Q19); mutasi dokumen lain diarahkan ke sumbernya; hak baru `cash_bank:reverse`; semua rute kas/bank pindah ke `/finance/cash-banks/*`; belum UAT browser (atas arahan Oki).

**Ringkasan 2026-12-01 (M09-15):** ✅ 6 dari 47 · 🧪 3 · 🔄 11 · ⬜ 26 · ❌ 1. M09-15 (ERP-0229) kode, test, seeder dan dokumen selesai: Pindah dana antar akun kas/bank (satu jurnal, dua mutasi berpasangan `source_type 'cash_transfer'` + `source_id`, tanpa migrasi), kolom Akun dan lencana Pindah dana di tabel mutasi; UAT Valid lewat test + DB, browser tidak dijalankan atas permintaan.

**Ringkasan 2026-12-01 (M06-14):** ✅ 6 dari 47 · 🧪 3 · 🔄 10 · ⬜ 27 · ❌ 1. M06-14 (ERP-0228) kode, test, seeder dan dokumen selesai: satu jalur penyusutan (POST manual, halaman dan menu Aset → Penyusutan dihapus; run bulanan mencakup semua aset register, mengkapitalisasi yang belum punya buku, mengadopsi entri tanpa jurnal, dan menyebut aset yang dilewati); belum UAT browser (atas permintaan).

**Ringkasan 2026-12-01 (M06-6, setelah sinkron dengan M06-3):** ✅ 6 dari 47 · 🧪 3 · 🔄 9 · ⬜ 28 · ❌ 1. M06-6 (ERP-0227; ERP-0225 sudah dipakai M06-3, ERP-0226 dipesan M06-15) kode, test dan dokumen selesai (aset dipinjam ditolak saat Nonaktifkan dan Ajukan penghapusan; Setujui/Eksekusi membatalkan penghapusan otomatis); UAT Valid lewat test, browser tidak dijalankan atas permintaan.

**Ringkasan 2026-12-01 (M06-3):** ✅ 6 dari 47 · 🧪 3 · 🔄 8 · ⬜ 29 · ❌ 1. M06-3 dikerjakan dan diperluas ke seluruh aplikasi (T-8, ADR-0032): modul uang `@ims-erp/common/money` (dinero.js), semua tampilan/isian uang web lewat modul itu, seeder aset/produk/PO demo dalam sen; belum UAT browser. Tugas baru M06-15 (No 20a): semua hitungan uang lewat dinero, half-even.

**Ringkasan 2026-12-01 (PH-MASUK):** ✅ 6 dari 46 · 🧪 3 · 🔄 7 · ⬜ 29 · ❌ 1. PH-MASUK selesai (tanpa Google di web-admin dan portal karyawan; pesan akun nonaktif dan undangan belum diklaim dibedakan).

**Ringkasan 2026-12-01 (UAT browser M12-2, M12-14):** ✅ 5 dari 46 · 🧪 3 · 🔄 7 · ⬜ 30 · ❌ 1. M12-2 ✅ (portal karyawan + klaim undangan Valid); M12-14 langkah 6 Valid, tinggal langkah 9 (keputusan Oki), unggah logo dan 409; PH-UNDANG tinggal klik Unggah file (manual).

**Ringkasan 2026-11-30 (P7-7):** ✅ 4 dari 46 · 🧪 4 · 🔄 7 · ⬜ 30 · ❌ 1. P7-7 bagian dev selesai (Chromium di image, compose dev RustFS + Mailpit, `MAIL_SMTP_*`, scheduler, batas login).

**Ringkasan 2026-11-30 (PH-UNDANG putaran 3):** ✅ 3 dari 46 · 🧪 4 · 🔄 7 · ⬜ 31 · ❌ 1. PH-UNDANG: klaim dari email dan `en` Valid, F6–F7 diperbaiki (ERP-0222); tinggal klik Unggah file.

**Ringkasan 2026-11-30 (setelah merge M09-7 dengan main):** ✅ 3 dari 46 · 🧪 4 · 🔄 7 · ⬜ 31 · ❌ 1. P7-2 sudah ✅ di `main` (#223); baris M09-7 di bawah ditulis sebelum itu.

**Ringkasan 2026-11-30 (M09-7):** ✅ 2 dari 46 · 🧪 5 (P7-2, M12-14, M12-2, PH-UNDANG, M09-2) · 🔄 7 (M09-3 #214, M09-4 #215 dan M09-8 #216 sudah di `main`, UAT Valid semua; M06-1 #222 `feat/erp-0217-borrowable-units`, kode dan test selesai, **belum UAT browser**; M06-2 #224 `feat/erp-0218-borrowing-self-approval`, kode dan test selesai, **belum UAT browser**; M10-1 #225 (draf) `feat/erp-0219-tax-type-vocabulary`, kode dan test selesai, **belum UAT browser**; M09-7 `feat/erp-0220-m09-7-advance-one-step`, kode, test dan seeder selesai, UAT Valid lewat test + DB, browser tidak dijalankan atas permintaan Oki) · ⬜ 31 · ❌ 1 (M12-15). Berikutnya: UAT browser M06-1, M06-2, M10-1 dan M09-7; ubah M09-3, M09-4, M09-8 ke ✅; tutup langkah UAT yang tersisa; lalu No 4 P7-7 atau No 17 M10-2 (setelah M10-1 masuk `main`).

**Ringkasan 2026-11-30 (P7-2 UAT):** ✅ 3 dari 46 · 🧪 4 · 🔄 6 · ⬜ 32 · ❌ 1. P7-2 langkah 1 dibenarkan Dafrin (P7-2 ✅).

**Ringkasan 2026-11-30 (M10-1):** ✅ 2 dari 46 · 🧪 5 (P7-2, M12-14, M12-2, PH-UNDANG, M09-2) · 🔄 6 (M09-3 #214, M09-4 #215 dan M09-8 #216 sudah di `main`, UAT Valid semua; M06-1 #222 `feat/erp-0217-borrowable-units`, kode dan test selesai, **belum UAT browser**; M06-2 #224 `feat/erp-0218-borrowing-self-approval`, kode dan test selesai, **belum UAT browser**; M10-1 #225 (draf) `feat/erp-0219-tax-type-vocabulary`, kode dan test selesai, **belum UAT browser**) · ⬜ 32 · ❌ 1 (M12-15). Berikutnya: UAT browser M06-1, M06-2 dan M10-1; ubah M09-3, M09-4, M09-8 ke ✅; tutup langkah UAT yang tersisa; lalu No 4 P7-7 atau No 17 M10-2 (setelah M10-1 masuk `main`).

| No | Tugas | Judul | Prioritas | Mulai setelah | Progres |
|---|---|---|---|---|---|
| 1 | [P7-1](#p7-1-audit-di-dalam-transaksi-tinggi-oa5oa7-l-1) | Audit di dalam transaksi | Tinggi | — (mulai sekarang) | ✅ #192 · [UAT](uat/P7-1.md) |
| 2 | [P7-2](#p7-2-ubah-adr-0006-tinggi-k1-k1a-e5) | Ubah ADR-0006 | Tinggi | P7-1 | ✅ #196 · [UAT](uat/P7-2.md) |
| 3 | [P7-4](#p7-4-hak-role-baru-tinggi-k2-k2b-k2d-ro1-ro4-oa8-oa12-kl-6-kl-10-b4) | Hak role baru | Tinggi | — | ✅ #185 · [UAT](uat/P7-4.md) |
| 4 | [P7-7](#p7-7-server-siap-pakai-dan-batas-login-tinggi-nm-5-nm-6-l-10-l-11) | Server siap pakai + batas login | Tinggi | — (bagian dev); Aqim: server dan SMTP untuk produksi | ✅ PR (ERP-0221) · [UAT](uat/P7-7.md) |
| 5 | [M12-14](#m12-14-ubah-role-dari-halaman-pengguna--bug-form-karyawan-tinggi-kf-r1-kf-r2) | Ubah role dari halaman Pengguna + bug form karyawan | Tinggi | P7-1, P7-4 | ✅ #178, #198, #240 (ERP-0233) · [UAT](uat/M12-14.md) |
| 6 | [M12-2](#m12-2-k12-satu-organisasi-tambah-organisasi-dimatikan-tinggi-oa1-oa2) | K12: satu organisasi, tambah organisasi dimatikan | Tinggi | P7-4 | ✅ #178 · [UAT](uat/M12-2.md) |
| 7 | [PH-UNDANG](#ph-undang-pengguna--undang-tinggi-oa12-oa13-k12) | Pengguna / Undang | Tinggi | M12-2, P7-4 | ✅ #210, #213, #227 (ERP-0212, ERP-0222), #242 (ERP-0234) · [UAT](uat/PH-UNDANG.md) |
| 8 | [M12-15](#m12-15-atur-ulang-kata-sandi-oleh-admin-tinggi-kf-r3) | ~~Atur ulang kata sandi oleh admin~~ **Dibatalkan 29/11 (Oki)** | — | — (tidak dikerjakan) | ❌ Dibatalkan |
| 9 | [PH-MASUK](#ph-masuk-halaman-masuk-tanpa-google-pesan-nonaktif-tinggi-k13-oa3-oa14) | Masuk tanpa Google, pesan nonaktif | Tinggi | — | ✅ #231 (ERP-0223) · [UAT](uat/PH-MASUK.md) |
| 10 | [M09-2](#m09-2-pemilih-akun-berpencarian-tinggi-ob2) | Pemilih akun berpencarian | Tinggi | P7-4 | ✅ #212 (ERP-0211); F5 `docs/uat-browser-oki-2026-12-03-b` · [UAT](uat/M09-2.md) |
| 11 | [M09-15](#m09-15-pindah-dana-antar-kasbank-tinggi-kf-k1) | Pindah dana antar kas/bank | Tinggi | M09-2 | ✅ #236 (ERP-0229) · [UAT](uat/M09-15.md) |
| 12 | [M09-3](#m09-3-layar-pembayaran-pemasok-tinggi-ob3) | Layar pembayaran pemasok (baru) | Tinggi | M09-2, P7-1 | ✅ #214 (ERP-0213) · [UAT](uat/M09-3.md) |
| 13 | [M09-4](#m09-4-siapkan-dan-buka-kembali-periode-tinggi-ob4-ob6-ro1-ro4) | Siapkan dan buka kembali periode | Tinggi | P7-1, P7-4 | ✅ #215 (ERP-0214) · [UAT](uat/M09-4.md) |
| 14 | [M09-16](#m09-16-batalkan-transaksi-kasbank-tinggi-kf-k2) | Batalkan transaksi kas/bank | Tinggi | P7-1 | ✅ #237 (ERP-0230); F1 `docs/uat-browser-oki-2026-12-01` · [UAT](uat/M09-16.md) |
| 15 | [M09-8](#m09-8-write-off-langsung-ke-beban-tinggi-ob10) | Write-off langsung ke beban | Tinggi | — | ✅ #216 (ERP-0215) · [UAT](uat/M09-8.md) |
| 16 | [M10-1](#m10-1-jenis-pajak-memakai-kosakata-server-tinggi-oc1) | Jenis pajak kosakata server | Tinggi | — | ✅ #225 (ERP-0219); F1 `docs/uat-browser-oki-2026-12-01` · [UAT](uat/M10-1.md) |
| 17 | [M10-2](#m10-2-hitung-ulang-catatan-pajak-draf-tinggi-oc2) | Hitung ulang catatan pajak draf | Tinggi | M10-1 | ✅ #253 (ERP-0245) · [UAT](uat/M10-2.md) |
| 18 | [M10-3](#m10-3-masa-bupot-otomatis-tinggi-oc3) | Masa Bupot otomatis | Tinggi | — | ✅ #254 (ERP-0244) · [UAT](uat/M10-3.md) |
| 19 | [M06-3](#m06-3-sen-di-penyimpanan-rupiah-di-layar-tinggi-od3) | Sen di penyimpanan, rupiah di layar (diperluas ke seluruh aplikasi, T-8) | Tinggi | — | ✅ #234 (ERP-0225) · [UAT](uat/M06-3.md) |
| 20 | [M06-14](#m06-14-satu-jalur-penyusutan-tinggi-kf-a1) | Satu jalur penyusutan | Tinggi | M06-3 | ✅ #235 (ERP-0228) · [UAT](uat/M06-14.md) |
| 20a | [M06-15](#m06-15-semua-hitungan-uang-lewat-dinero-tinggi-t-8-adr-0032) | Semua hitungan uang lewat dinero (half-even) | Tinggi | M06-3; Dafrin meninjau (sale, procurement) | ⬜ |
| 21 | [M06-6](#m06-6-tolak-hapusnonaktif-aset-yang-dipinjam-tinggi-od6) | Tolak hapus/nonaktif aset dipinjam | Tinggi | — | ✅ #233 (ERP-0227); F1 `docs/uat-browser-oki-2026-12-01` · [UAT](uat/M06-6.md) |
| 22 | [M06-1](#m06-1-daftar-unit-yang-bisa-dipinjam-tinggi-od1) | Daftar unit yang bisa dipinjam | Tinggi | P7-4 | ✅ #222 (ERP-0217); F1 `docs/uat-browser-oki-2026-12-01` · [UAT](uat/M06-1.md) |
| 23 | [M09-7](#m09-7-kasbon-dan-pertanggungjawaban-satu-langkah-tinggi-ob9-ob13-ro5-ro6-kl-10) | Kasbon + pertanggungjawaban satu langkah | Tinggi | P7-1, P7-2, P7-4; Dafrin: P7-3 | ✅ #226 (ERP-0220); F1 `docs/uat-browser-oki-2026-12-01` · [UAT](uat/M09-7.md) |
| 24 | [M06-2](#m06-2-persetujuan-sendiri-peminjaman-ikut-k1-tinggi-od2) | Persetujuan sendiri peminjaman ikut K1 | Tinggi | P7-1, P7-2; Dafrin: P7-3 | ✅ #224 (ERP-0218) · [UAT](uat/M06-2.md) |
| 25 | [PH-PINJAM](#ph-pinjam-halaman-peminjaman-aset-tinggi-od4-c13-od7-fu13) | Halaman Peminjaman Aset | Tinggi | M06-1, M06-2 | ✅ PR (ERP-0242) · [UAT](uat/PH-PINJAM.md) |
| 26 | [PH-PORTAL](#ph-portal-portal-karyawan-kasbon-riwayat-lokasi-lupa-sandi-radius-tinggi-ob13-og1og3-pk-1) | Portal: kasbon, riwayat lokasi, lupa sandi, radius | Tinggi | P7-7, M09-7; persetujuan Dafrin (absensi lokasi) | ✅ #243 (ERP-0235) · [UAT](uat/PH-PORTAL.md) |
| 27 | [PK-9](#pk-9-layar-admin-kunjungan-lokasi-tinggi-kf-e1) | Layar admin kunjungan lokasi | Tinggi | persetujuan Dafrin (modul `project`) | ✅ #244 (ERP-0236) · [UAT](uat/PK-9.md) |
| 28 | [M12-16](#m12-16-ekspor-daftar-utama--pdf-laporan-berkop-tinggi-kf-r5-kf-r6) | Ekspor daftar utama + PDF laporan berkop | Tinggi | P7-1, P7-7; endpoint ekspor Dafrin | ✅ #232 (ERP-0224) · [UAT](uat/M12-16.md) |
| 29 | [M09-17 + M10-13](#m09-17--m10-13-pph-23-dipotong-pelanggan-tinggi-kf-k3-kf-t3) | PPh 23 dipotong pelanggan | Tinggi | dikerjakan bersama Dafrin B-33 | ✅ #270 (ERP-0258, lewat #268) · [UAT](uat/M09-17.md) |
| 30 | [M10-11](#m10-11-terutang--dibayar--sisa-per-masa-tinggi-kf-t1) | Terutang / dibayar / sisa per masa | Tinggi | M09-17, M10-3 | ✅ #271 (ERP-0259, lewat #268) · [UAT](uat/M10-11.md) |
| 31 | [M09-18](#m09-18-pembayaran-upah-freelance-tinggi-kl-4) | Pembayaran upah freelance | Tinggi | M09-3; Dafrin: B-45 | ✅ #238 (ERP-0231) · [UAT](uat/M09-18.md) |
| 32 | [PK-10](#pk-10-menu-portal-per-penempatan-dan-freelance-tinggi-kl-2-kl-5-kl-10) | Menu portal per penempatan/freelance | Tinggi | P7-4, M09-18; Dafrin: B-45 | ✅ #245 (ERP-0237) · [UAT](uat/PK-10.md) |
| 33 | [M09-19](#m09-19-biaya-perjalanan-kasbon-nota-klaim-batas-tinggi-bp-1bp-6) | Biaya perjalanan | Tinggi | M09-7, PH-PORTAL; dikerjakan bersama Dafrin B-48 | ✅ #255 (ERP-0246) · [UAT](uat/M09-19.md) |
| 35 | [PH-IMPOR](#ph-impor-impor-data-awal-modul-oki-tinggi-l-12-nm-1-nm-2) | Impor data awal (bagian Oki) | Tinggi | Dafrin: P7-6, P7-3 | ✅ #247 (ERP-0239), #248 (ERP-0240) · [UAT](uat/PH-IMPOR.md) |
| 34 | [PH-LAPHARIAN](#ph-lapharian-portal-laporan-harian-tinggi-b-44-dafrin--oki) | Portal: laporan harian (layar) | Tinggi | Dafrin: B-44 | ✅ #246 (ERP-0238) · [UAT](uat/PH-LAPHARIAN.md) |
| 36 | [M11-4](#m11-4-adr-dan-schema-investor-tinggi-iv-1) | ADR + schema investor | Tinggi | — (alur Pemilik 2/12; aturan margin dana proyek rinci pindah ke M11-6) | 🔄 `feat/erp-0248-m11-4-investor-schema` (ERP-0248) · [UAT](uat/M11-4.md) |
| 37 | [M11-5](#m11-5-daftar-investor-dan-dana-tinggi-iv-2iv-4-iv-7-iv-8) | Daftar investor, dana, request dan penarikan | Tinggi | M11-4, P7-1 | ✅ #265, #267 (ERP-0254, ERP-0256); F4 `docs/uat-browser-oki-2026-12-03-b` · [UAT](uat/M11-5.md) |
| 38 | [M11-6](#m11-6-bagi-hasil-tahunan-tinggi-iv-5) | Bagi hasil per periode (frekuensi global) | Tinggi | M11-5; Aqim: margin dana proyek (IV-16); Dafrin: kontrak margin proyek | 🔄 #265 (ERP-0254, aturan margin sementara); F3 `docs/uat-browser-oki-2026-12-03-b` · [UAT](uat/M11-6.md) layar langkah 2, 4 belum |
| 39 | [M11-7](#m11-7-portal-investor-tinggi-iv-6-iv-9-iv-10) | Portal investor | Tinggi | M11-5, M11-6, P7-7 | ✅ #265, #267 (ERP-0254, ERP-0256) · [UAT](uat/M11-7.md) |
| 40 | [X-13](#x-13-backup-harian-dan-panduan-deploy-tinggi-nm-3-nm-10-l-13) | Backup harian + panduan deploy | Tinggi | P7-7; Aqim: akses server, lokasi backup | ⬜ |
| 41 | [X-7](#x-7-deploy-s3-smtp-scheduler-web-investor-backup-tinggi-untuk-produksi) | Deploy S3/SMTP/scheduler/backup | Tinggi produksi | P7-7, X-13 | ⬜ |
| 42 | [X-14](#x-14-n8n-dan-waha-self-host-tinggi-n8-1-n8-2) | n8n + WAHA self-host | Tinggi | P7-7, X-13; Dafrin: B-46 | ⬜ |
| 43 | [PH-WA](#ph-wa-profil-pengguna-nomor-wa-staf-tinggi-b-46) | Profil pengguna: nomor WA staf | Tinggi | X-14; Dafrin: B-46 | ⬜ |
| 44 | [M10-9](#m10-9-gerbang-sebelum-lapor-tinggi-sebelum-lapor-oc8) | Gerbang sebelum lapor | Tinggi sebelum lapor | M09-3, M10-3; Bella: keputusan (sebelum lapor pajak) | 🔄 #268 (ERP-0257); F3, F4 `docs/uat-browser-oki-2026-12-03-c` · [UAT](uat/M10-9.md) browser + seed Valid; impor Coretax dan D12 menunggu Bella |
| 45 | [M10-12](#m10-12-pengaturan-rezim-pajak-sedang-tinggi-bila-umkm-kf-t2) | Pengaturan rezim pajak | Sedang (Tinggi bila UMKM) | Bella: rezim pajak | ⬜ |
| 46 | [PH-DASBOR](#ph-dasbor-dasbor-sedang-rd1rd3-of1of3) | Dasbor (M01-1..M01-4) | Sedang | P7-4; kartu modul Dafrin (langkah 9) | ⬜ |
| 47 | [M12-SISA](#m12-sisa-undangan-pesan-masuk-dan-log-audit-sedang-m12-10-m12-11-m12-12) | Undangan, pesan masuk, Log Audit (M12-10..M12-12) | Sedang | M12-2, M12-14, PH-MASUK | ✅ #239 (ERP-0232) · [UAT](uat/M12-SISA.md) |

**Tanpa nomor sendiri** (dikerjakan di tugas lain; entrinya tetap ada di bawah sebagai rincian): M12-1 = P7-1, M12-5 = P7-4, M09-1 = P7-4, X-1 = M12-2 + P7-4 (satu organisasi), X-2 = P7-3 (Dafrin), X-3 = P7-5 (Dafrin), X-4 = P7-1, X-5 = P7-7.


---

## Langkah 7

### P7-1 Audit di dalam transaksi (Tinggi, OA5–OA7, L-1)

- **Seharusnya:**
  - Peristiwa wajib ditulis **di transaksi yang sama** dengan perubahan
    bisnisnya; gagal tulis audit = transaksi batal (OA5 b).
  - Peristiwa wajib minimal: perubahan role anggota, hapus anggota,
    aktif/nonaktif akun, ekspor (siapa/apa/kapan, tanpa isi), dan
    **persetujuan oleh pembuat sendiri** dengan `meta.self_approved = true`
    (OA6, OA7 bentuk a).
  - Disediakan penulis audit untuk modul `sale`, `procurement`,
    `human_resource`, `payment` (dipakai Dafrin di P7-3).
  - Peristiwa tidak wajib boleh tetap fire-and-forget.
  - **Revisi 2026-11-29 (grill P7-1, OA5/OA6 di `bahan-keputusan-modul-oki.md`):**
    perubahan role, hapus anggota, dan aktif/nonaktif akun tetap
    **fire-and-forget** (ditulis lewat Better Auth, bukan transaksi Drizzle);
    `recordInTx` disediakan untuk persetujuan sendiri (P7-3) dan ekspor
    (M12-16). Role dari halaman Pengguna tercatat dua baris (`meta.source`).
    UAT 3 dibuktikan lewat unit test `recordInTx`.
- **Sekarang:**
  - `AuditService.record` menelan galat (`src/app/audit/services/audit.service.ts:31-40`);
    `AuditWriter.record` "never throws" (`src/shared/audit/audit.writer.ts:20-45`);
    `AuditRepository.insert` tidak menerima `tx` (`src/app/audit/repositories/audit.repository.ts:37`).
  - Aksi `member.roleChanged` dan `member.removed` sudah ada di kosakata
    (`drizzle/schemas/audit.schema.ts:30-50`) tetapi tidak pernah ditulis;
    `updateMemberRole`/`removeMember` tanpa audit (`src/app/organization/services/organization.service.ts:553, 589`).
    Unit transaksi tersedia di `src/providers/database/transaction-runner.ts:16-24`.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/app/audit/contracts/audit.repository.interface.ts` | `insert(entry, tx?)`; target type baru bila perlu (`payment`, `quotation`, `purchase_order`, … dicek saat desain) |
| backend | `src/app/audit/repositories/audit.repository.ts` | Pakai `tx ?? this.database` |
| backend | `src/app/audit/services/audit.service.ts` | Tambah `recordInTx(entry, tx)` yang **melempar** galat; `record` tetap untuk yang tidak wajib |
| backend | `src/shared/audit/audit.writer.ts` | `recordInTx(input, tx)`; helper `selfApproved` untuk `meta` |
| backend | `drizzle/schemas/audit.schema.ts` | Tambah aksi (mis. `*.self_approved` tidak perlu bila OA7 a; `export.performed`, `quotation.approved`, `purchase_order.approved`, … dicek saat desain). Kolom `action` bertipe `text` tanpa CHECK, jadi tanpa migrasi |
| backend | `src/app/organization/services/organization.service.ts` | Tulis `member.roleChanged`, `member.removed`. Role berubah lewat gateway Better Auth (bukan Drizzle tx): urutan "audit dalam tx + panggil gateway" dicek saat desain |
| backend | `src/app/user/services/user-admin.service.ts` | Nonaktif/aktif/hapus (`:94-160`) memakai jalur wajib |
| backend | `src/app/{sale,procurement,human-resource,payment}/container.ts` | Daftarkan instance `AuditWriter` per modul (pola `FINANCE_AUDIT_WRITER_TOKEN` di `src/app/finance/constants/di.ts`) |
| backend | `src/app/{sale,procurement,human-resource,payment}/constants/di.ts` | Token `*_AUDIT_WRITER_TOKEN` |
| test | `test/unit/audit-writer.test.ts` **(baru)** | `recordInTx` melempar; transaksi gagal tidak menyisakan baris |
| test | `test/helpers/audit-writer-double.ts` | Tambah `recordInTx` pada double |
| test | `test/unit/user-admin.service.test.ts`, `test/unit/organization-member-roles.test.ts` (dikoreksi 29/11: `multi-organization.test.ts` tidak ada) | Audit role berubah/anggota dihapus |
| docs | `docs/database/docs.dbml` (`audit.audit_logs`), catatan audit di `docs/database/docs.dbml` | Catatan "wajib dalam transaksi"; kosakata aksi |
| backend | `src/app/audit/contracts/audit.contract.ts` **(ditambah 29/11)** | Saringan `targetType` mengenal sasaran baru |
| backend | `src/app/organization/controllers/organization.controller.ts` **(ditambah 29/11)** | Meneruskan pelaku audit (sesi) ke ubah role dan hapus anggota |
| backend | `src/app/user/contracts/organization-member-role.port.ts`, `src/app/organization/adapters/organization-member-role.ts` **(ditambah 29/11)** | Port membawa pelaku dan mengembalikan `previousRole` (role lama dibaca pemilik `auth.members`, bukan modul user) |
| backend | `database/seeders/seed/audit-demo.seeder.ts` **(baru)**, `database/seeders/index.ts` | Data uji Log Audit (A-10) |
| frontend | `apps/web-admin/src/routes/_authed/admin/audit/index.tsx`, `packages/locales/src/{en,id}/admin.ts` **(ditambah 29/11)** | Nama tindakan terbaca, role lama → baru, panel cara pakai, bantuan kolom (A-11) |

- **Skema/migrasi:** tidak (kolom `action` text bebas, indeks sudah ada di `audit_logs`). Bila desain menambah indeks untuk `meta->>'self_approved'`: `docs.dbml` dulu, migrasi baru.
- **Test:** di atas; `bun run test` di backend.
- **UAT:**
  1. Ubah role anggota → Log Audit menampilkan baris "role diubah" dengan role lama dan baru.
  2. Hapus anggota → baris "anggota dikeluarkan".
  3. Paksa audit gagal (test) → perubahan bisnis ikut batal.
- **Bergantung pada:** — . Dibutuhkan oleh P7-2, P7-3 (Dafrin), M06-2, M12-16.

**Progres:** ✅ Selesai: PR #192 (ERP-0194), UAT [`uat/P7-1.md`](uat/P7-1.md) Valid semua.

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/P7-1.md`](uat/P7-1.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #192

**Prompt AI (salin):**

```text
Kerjakan P7-1 Audit di dalam transaksi.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian P7-1 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: src/app/audit/contracts/audit.repository.interface.ts, src/app/audit/repositories/audit.repository.ts, src/app/audit/services/audit.service.ts, src/shared/audit/audit.writer.ts, drizzle/schemas/audit.schema.ts, src/app/organization/services/organization.service.ts, src/app/user/services/user-admin.service.ts, src/app/{sale,procurement,human-resource,payment}/container.ts, src/app/{sale,procurement,human-resource,payment}/constants/di.ts, docs/database/docs.dbml, audit.audit_logs, docs/architecture/modules/.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/unit/audit-writer.test.ts, test/helpers/audit-writer-double.ts, test/unit/user-admin.service.test.ts, test/unit/multi-organization.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri P7-1 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/P7-1.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### P7-2 Ubah ADR-0006 (Tinggi, K1, K1a, E5)

- **Seharusnya:**
  - Butir 6 ADR-0006: pembuat ≠ penyetuju, **kecuali Pemilik** yang boleh
    menyetujui dokumennya sendiri, wajib tercatat di audit (`meta.self_approved`) (K1).
  - Kasbon dan pertanggungjawaban ikut K1; **jurnal manual tetap orang kedua** (K1a, diganti 27/11).
  - Pembayaran, gaji, klaim biaya tanpa pemeriksa kedua diterima, diawasi lewat audit (K7a, OB7, OB8).
- **Sekarang:** ADR-0006 butir 6 menyatakan pemisahan tugas di service tanpa pengecualian Pemilik (`docs/architecture/decisions/ADR-0006-two-layer-authorization.md:45-50`); `security-and-access.md` masih 19 role dan `approval_rule` (OH3).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| docs | `docs/architecture/decisions/ADR-0006-two-layer-authorization.md` | Butir 6 diubah + bagian "Revisi 2026-11" |
| docs | `docs/architecture/security-and-access.md` | **Tidak diubah** (ditahan atas arahan programmer B, T-6); jangan dibuka |
| docs | `docs/plan/progress.md`, `docs/plan/backlog.md` | Entri ERP baru |

- **Skema/migrasi:** tidak.
- **Test:** tidak ada (dokumen).
- **UAT:** Dafrin membaca butir 6 dan bisa menurunkan aturan P7-3 tanpa bertanya.
- **Bergantung pada:** P7-1. Dibutuhkan oleh P7-3 (Dafrin), M06-2, M09-7.

**Progres:** ✅ Selesai: PR #196 di `main`; [`uat/P7-2.md`](uat/P7-2.md) langkah 1 dibenarkan Dafrin 30/11 (aturan butir 6 sama dengan P7-3 #197).

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah" (tugas dokumen: ADR-0006 diubah, tanpa kode)
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34 (tidak berlaku: tugas dokumen)
- [x] Seeder diperbarui dan dijalankan dua kali (A-10) (tidak berlaku: tugas dokumen)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema) (tidak berlaku: tugas dokumen)
- [x] UAT [`uat/P7-2.md`](uat/P7-2.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #196

**Prompt AI (salin):**

```text
Kerjakan P7-2 Ubah ADR-0006.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian P7-2 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: docs/architecture/decisions/ADR-0006-two-layer-authorization.md, docs/plan/progress.md, docs/plan/backlog.md. Jangan membuka atau mengubah security-and-access.md (ditahan, T-6).
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: tambahkan/jalankan test yang disebut di bagian Test entri ini.
Selesai bila semua butir UAT di entri P7-2 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/P7-2.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### P7-4 Hak role baru (Tinggi, K2, K2b, K2d, RO1, RO4, OA8, OA12, KL-6, KL-10, B4)

- **Seharusnya:**
  - Role `sales_manager` **dihapus** dari `erpRoleNames`, `erpRoleLabels`, dan `erpRoleGrants`; satu-satunya role penjualan adalah `sales` ("Penjualan") yang mendapat **semua** hak `sales_manager` sekarang (setujui SPH/retur rekan, batal SO, arsip pelanggan, akun portal, lisensi penuh, `apiKey`, katalog, WhatsApp). Aturan "tidak menyetujui dokumen sendiri" tetap (K2b, diubah 28/11).
  - Data anggota lama dipindah: `sales_manager` di `auth.members.role` diganti `sales` (nilai gabungan seperti `"sales_manager, sales, warehouse"` menjadi `"sales, warehouse"`, tanpa duplikat), lewat migrasi data append-only, karena `organizationRoleSchema` (zod enum) menolak role yang sudah dihapus.
  - `admin` (role organisasi), `member`, `auditor` **tidak ditawarkan** di form (OA9); tanda admin aplikasi Aqim tetap.
  - **Diputuskan saat pengerjaan (grill 28/11, Oki):** `admin`, `accountant`, `auditor` **dihapus dari enum** (bukan sekadar tidak ditawarkan), tanpa pemetaan ke role lain; `member` tetap di enum sebagai **role dasar** yang selalu ditambahkan backend di setiap penulisan role (ubah/tambah anggota, undangan dibuat dan diklaim, buat organisasi, form karyawan), haknya hanya `ac:read`, tidak ditawarkan, dan diterima diam-diam bila dikirim. Form undang memakai **combobox banyak role** (chips). `invitation:create`/`cancel` dicabut dari `hr` dan dari `admin` yang dihapus; `reopen` berlaku untuk setiap transisi ke `open`.
  - `finance` mendapat semua hak `accountant` (`chart_of_account`, `journal`, `accounting_period`, `asset:read`, `project:read`, `investor_report`, …); `accountant` tidak ditawarkan (K2d, OB1, OB5).
  - `accounting_period:create` untuk Pemilik + Keuangan (RO1); `reopen` **hanya Pemilik** (RO4).
  - `audit_log:read` hanya Pemilik (OA8); `invitation:create` dicabut dari `hr` (OA12).
  - `freelancer` diperluas: proyek yang ditugaskan, `asset_borrowing:read,create`, `advance:read,create` (KL-6); kasbon untuk siapa pun dengan tugas proyek aktif (KL-10, cek di service, bukan hak); Gudang baca PO/SO (B4).
- **Sekarang:**
  - 17 role di `packages/common/src/authorization/erp-permissions.ts:257-275`; label `sales_manager` = "Manajer Penjualan" (`:292`); `assignableOrganizationRoles` menawarkan semua role (`:404-420`).
  - `finance` tanpa `chart_of_account`/`journal`/`accounting_period`/`advance` (`:746-784`); `accountant` punya `reopen` (`:792`); `hr` punya `invitation` (`:835`); `admin` dan `auditor` punya `audit_log:read` (`:564`, `:878`); `freelancer` hanya tugas/laporan/settlement/dokumen (`:694-700`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend (common) | `packages/common/src/authorization/erp-permissions.ts` | Hapus `sales_manager`, hak-haknya pindah ke `sales`; grant baru, label, daftar role yang ditawarkan (konstanta baru mis. `offeredOrganizationRoles`, dipakai `assignableOrganizationRoles`) |
| backend | `database/migrations/<baru>_erp<nnnn>_sales_role/` (`bunx --bun drizzle-kit generate --custom`) | Migrasi data `auth.members.role`: `sales_manager` → `sales`, buang duplikat; diuji di database lokal |
| backend | `src/app/project/services/lead.service.ts:166`, `src/app/project/services/project.service.ts:241`, `src/app/organization/repositories/organization.repository.ts:283` | Cek tidak ada logika yang membaca nama `sales_manager` |
| backend | `src/app/finance/controllers/ledger.controller.ts:205-218` | Transisi periode `locked → open` memeriksa `accounting_period:reopen` (bukan `close` + ownership) |
| backend | `src/authorization/role-assignment.ts` | Tolak role yang tidak ditawarkan saat ubah/undang |
| backend | `database/seeders/seed/organization-roles.seeder.ts`, `organization-members.seeder.ts` | Role per orang (Bella `finance`, Dafrin/Oki `freelancer`) |
| web-admin | `lib/use-caller-org-roles.ts`, `components/invite/invite-dialog.tsx` | Hanya role yang ditawarkan |
| locale | `packages/locales/src/{en,id}/admin.ts` (dicek saat desain: kunci label role) | Label baru |
| test | `packages/common/test/grantable-roles.test.ts`, `packages/common/test/invite-sheet.test.ts` | Role yang ditawarkan |
| test | `apps/backend/test/authorization/permission-matrix.test.ts`, `test/unit/role-assignment.test.ts` | Matriks hak baru, reopen hanya owner, `sales` menyetujui SPH |
| test | `apps/backend/test/unit/lead.service.test.ts`, `test/unit/license-api.service.test.ts`, `test/authorization/inventory-authorization.test.ts` | Ganti `sales_manager` dengan `sales` |
| docs | `docs/architecture/role-permission.md` (jalankan `bun docs/architecture/gen-role-permission.ts`) | Regenerasi; `security-and-access.md` **diubah atas keputusan Oki 28/11** (hanya daftar role dan matriks) |
| tambahan (dicatat saat pengerjaan) | `organization.service.ts`, `invitation.service.ts`, `organization-ac.ts`, `web-admin/src/lib/erp-ac.ts`, `web-employee/src/lib/erp-ac.ts`, `invite-sheet.ts`, `admin-api.ts`, `components/invite/role-combobox.tsx` (baru), `organization.seeder.ts`, `org-dashboard-data.ts`, skrip smoke dan e2e yang memakai akun seed lama | Role dasar `member` di setiap penulisan; peta hak tanpa role yang dihapus; combobox banyak role |
| test tambahan | `test/unit/organization-member-roles.test.ts`, `test/authorization/period-reopen-authorization.test.ts`, `test/unit/invitation.service.test.ts`, `tax-authorization.test.ts`, `login-gate.test.ts`, `web-admin/test/unit/{invite-parse,internal-role}.test.ts` | Role dasar, reopen hanya Pemilik, Keuangan memegang hak pajak |

- **Skema/migrasi:** skema tidak berubah; **migrasi data** `20261128170839_erp0187_sales_role` di `auth.members.role`, `auth.user_invitations.org_role`, `auth.invitations.role`: `sales_manager` → `sales`, `admin`/`accountant`/`auditor` dibuang, `member` ditaruh paling depan, tanpa duplikat (mis. `"sales_manager, sales, warehouse"` → `"member,sales,warehouse"`, `"auditor"` → `"member"`). Role lain per orang diatur ulang oleh Aqim setelah rilis; seeder ikut (akun `admin_seed`, `member_seed`, `sales_manager_seed`, `accountant_seed`, `auditor_seed` hilang; akun per orang Aqim, Bella, Agus MD, Bilal, Agus, Dafrin, Oki ditambahkan).
- **Test:** di atas.
- **UAT:**
  1. Form undang/ubah anggota hanya menawarkan Pemilik…Pekerja Lepas yang dipakai; tidak ada Admin, Anggota, Auditor, Akuntan, Manajer Penjualan. Hanya ada satu pilihan "Penjualan" (`sales`).
  2. Sesudah migrasi data, Agus MD dan Bilal memegang `sales` (bukan `sales_manager`); Bilal menyetujui SPH Agus MD dan sebaliknya; SPH sendiri tidak bisa disetujui.
  3. Login Bella (Keuangan) → buka Bagan akun, Jurnal, Tutup periode "Siapkan periode", Aset tetap, Anggaran proyek tanpa 403.
  4. Bella tidak melihat tombol "Buka kembali"; Aqim melihatnya.
  5. Login SDM: tidak ada tombol Undang; Log Audit hanya terbuka untuk Pemilik.
- **Bergantung pada:** — . Dibutuhkan oleh M09-1, M09-4, M09-7, M12-14, PK-10.

**Progres:** ✅ Selesai: PR #185 (ERP-0187), UAT [`uat/P7-4.md`](uat/P7-4.md) Valid semua.

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/P7-4.md`](uat/P7-4.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #185

**Prompt AI (salin):**

```text
Kerjakan P7-4 Hak role baru.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian P7-4 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: packages/common/src/authorization/erp-permissions.ts, src/app/finance/controllers/ledger.controller.ts:205-218, src/authorization/role-assignment.ts, database/seeders/seed/organization-roles.seeder.ts, organization-members.seeder.ts, database/migrations/ (migrasi data baru sales_manager → sales), src/app/project/services/lead.service.ts, src/app/project/services/project.service.ts, lib/use-caller-org-roles.ts, components/invite/invite-dialog.tsx, packages/locales/src/{en,id}/admin.ts, docs/architecture/role-permission.md, docs/architecture/security-and-access.md.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: packages/common/test/grantable-roles.test.ts, packages/common/test/invite-sheet.test.ts, apps/backend/test/authorization/permission-matrix.test.ts, test/unit/role-assignment.test.ts, test/unit/lead.service.test.ts, test/unit/license-api.service.test.ts, test/authorization/inventory-authorization.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri P7-4 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/P7-4.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### P7-7 Server siap pakai dan batas login (Tinggi, NM-5, NM-6, L-10, L-11)

> **Dokumen yang ikut diperbarui (A-14):** `docs/architecture/runbook.md` (env `MAIL_SMTP_*`, compose dengan S3/Mailpit/Chromium, `SCHEDULER_ENABLED`, batas login, backup).

- **Seharusnya:**
  - Lingkungan uji punya Chromium (PDF SPH/slip), S3 (RustFS), SMTP dengan nama env `MAIL_SMTP_*`, `SCHEDULER_ENABLED=true` (NM-5, L-3–L-6, X-5).
  - Compose dev lengkap (RustFS + Mailpit).
  - Batas percobaan login Better Auth aktif (NM-6, L-11); disimpan di Redis (secondary storage).
  - Backup harian disiapkan (uji restore di langkah 9, lihat X-13).
- **Sekarang:**
  - Compose mengirim `SMTP_HOST/USER/PASSWORD` (`docker-compose.yml:120-122`) padahal config membaca `MAIL_SMTP_*` (`apps/backend/config/loaders/config.loader.ts:214-223`); tidak ada layanan S3/Mailpit di compose (`docker-compose.yml:12-207`).
  - Image runtime `alpine:3.24` tanpa Chromium (`apps/backend/Dockerfile:52-61`) padahal PDF butuh `PDF_CHROMIUM_PATH` (`config.loader.ts:261-265`, `src/providers/pdf/pdf-renderer.ts:36`); tidak ada `rateLimit` di `src/providers/better-auth/auth.options.ts:160-170` (bawaan Better Auth).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| deploy | `apps/backend/Dockerfile` | `apk add chromium` (+ font) di runtime; `PDF_CHROMIUM_PATH=/usr/bin/chromium-browser` |
| deploy | `docker-compose.yml` | Ganti `SMTP_*` → `MAIL_SMTP_*`; tambah `PDF_CHROMIUM_PATH`, `PDF_RENDER_BASE_URL`, `SCHEDULER_ENABLED`, `S3_ENDPOINT`, `S3_USE_PATH_STYLE` |
| deploy | `docker-compose.local.yml` | Layanan `rustfs` dan `mailpit` untuk dev |
| deploy | `.github/workflows/main-deploy-backend.yml` | Nama secret `MAIL_SMTP_*` (nama saja, jangan cetak nilai) |
| backend | `src/providers/better-auth/auth.options.ts` | `rateLimit: { enabled: true, storage: 'secondary-storage', customRules: { '/sign-in/*': … } }` (nilai dicek saat desain) |
| backend | `apps/backend/.env.example` | Variabel baru |
| test | `test/unit/login-rate-limit.auth.test.ts` **(baru)** | Opsi `rateLimit` terpasang untuk jalur sign-in |
| docs | `docs/architecture/runbook.md` | Perintah verifikasi PDF/S3/SMTP/scheduler, nama env |

- **Skema/migrasi:** tidak.
- **Test:** di atas + build image lokal.
- **UAT:**
  1. Di lingkungan uji: PDF SPH terunduh; unggah foto produk tersimpan di S3.
  2. Email undangan masuk (Mailpit di dev, SMTP di uji).
  3. Pengingat terjadwal (mis. jatuh tempo tagihan) muncul tanpa dipicu manual.
  4. Login salah beberapa kali → pesan "terlalu banyak percobaan", berhasil lagi setelah jeda.
- **Bergantung pada:** akses server dan akun SMTP dari Aqim (produksi). Terkait X-5, X-7, X-13.

**Progres:** ✅ Bagian dev selesai (ERP-0221, branch `feat/p7-7-server-siap-pakai`, dikerjakan Dafrin untuk Oki); [`uat/P7-7.md`](uat/P7-7.md) Valid semua, P7-7-F1 (job id notifikasi berisi `:`) diperbaiki. Produksi (server, akun SMTP, backup harian) menunggu Aqim (NM-5, X-13).

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder: tidak perlu (tidak ada data baru)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/P7-7.md`](uat/P7-7.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main` (catatan lama "#212" salah: #212 adalah M09-2)

---

**Prompt AI (salin):**

```text
Kerjakan P7-7 Server siap pakai dan batas login.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian P7-7 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: apps/backend/Dockerfile, docker-compose.yml, docker-compose.local.yml, .github/workflows/main-deploy-backend.yml, src/providers/better-auth/auth.options.ts, apps/backend/.env.example, docs/architecture/runbook.md.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/unit/login-rate-limit.auth.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri P7-7 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/P7-7.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

## M12 Laporan & Hak Akses

### M12-1 Audit peristiwa wajib (Tinggi)

Sama dengan [P7-1](#p7-1-audit-di-dalam-transaksi-tinggi-oa5oa7-l-1). Bagian ekspor (OA6) diselesaikan di M12-16.

**Progres:** ikut [P7-1](#p7-1-audit-di-dalam-transaksi-tinggi-oa5oa7-l-1) (✅ #192); bagian ekspor (OA6) ikut M12-16 (⬜).

**Prompt AI (salin):** tugas ini penunjuk; pakai prompt di entri yang dirujuk.

### M12-2 K12: satu organisasi, tambah organisasi dimatikan (Tinggi, OA1, OA2)

> **Diubah 2026-11-28 (programmer B):** organisasi **tidak dihapus**.
> Menghapusnya berdampak ke role, undangan, dan sesi yang dikelola plugin
> organisasi Better Auth, dan merombaknya makan waktu lama. ERP tetap
> memakai **satu organisasi** (perusahaan). M12-3 (role ke tingkat pengguna)
> gugur.
>
> **Dokumen yang ikut diperbarui (A-14):** ADR singkat "satu organisasi"
> (mengubah ADR-0001, ADR-0007, dan ADR-0012 multi-organisasi; nomor dipesan
> saat PR); `docs/architecture/role-permission.md` (generator) bila rute
> atau hak berubah.

- **Seharusnya:**
  - Server **menolak membuat organisasi kedua**: bila sudah ada satu
    organisasi, `POST /organizations` dan jalur plugin Better Auth
    mengembalikan galat dengan kunci terjemahan ("Aplikasi hanya memakai
    satu perusahaan"). Pembuatan organisasi pertama (instalasi baru, seed)
    tetap bisa.
  - Tombol **Tambah organisasi** dan dialognya hilang dari halaman Organisasi
    dan pemilih organisasi.
  - **Pemilih organisasi disembunyikan** di web-admin dan portal karyawan;
    sesi otomatis ke organisasi tunggal.
  - Halaman **Organisasi tetap ada** untuk Pemilik: ubah profil, anggota,
    dan role.
  - Isian organisasi di form Undang disembunyikan; undangan otomatis ke
    organisasi tunggal (PH-UNDANG).
  - **Tidak berubah:** database, undangan (`auth.user_invitations`), role di
    `auth.members.role`, header `x-organization-id`, dan kolom
    `organization_id` (tetap diisi organisasi tunggal, OA2).
- **Sekarang:**
  - Semua pengguna dengan tanda admin aplikasi boleh membuat organisasi
    (`apps/backend/src/providers/better-auth/plugins/organization.auth.ts:28`,
    `allowUserToCreateOrganization`); rute buat organisasi di
    `src/app/organization/controllers/organization-bootstrap.controller.ts:46`
    (`POST /organizations`, memanggil `organizationService.createOrganization`).
  - Tombol Tambah: `apps/web-admin/src/routes/_authed/organizations/index.tsx:247`
    dan `components/sidebar/organization-switcher.tsx:264`
    (`CreateOrganizationDialog`).
  - Pemilih organisasi: `components/sidebar/main-sidebar.tsx:61`; web-employee
    `src/lib/use-active-organization.ts`,
    `src/components/organization/organization-context-sync.tsx`.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/providers/better-auth/plugins/organization.auth.ts` | `allowUserToCreateOrganization` menolak bila sudah ada organisasi |
| backend | `src/app/organization/services/organization.service.ts` (`createOrganization`), `src/app/organization/errors/` | Cek "sudah ada organisasi" → galat domain baru dengan kunci terjemahan |
| backend | `src/providers/better-auth/options/session.auth.ts`, `ac/auth-hooks.ts` | Sesi baru selalu `activeOrganizationId` = organisasi tunggal |
| web-admin | `routes/_authed/organizations/index.tsx`, `components/sidebar/organization-switcher.tsx`, `components/organization/create-organization-dialog.tsx` | Tombol dan dialog Tambah organisasi dihapus |
| web-admin | `components/sidebar/main-sidebar.tsx` | Pemilih organisasi tidak dirender |
| web-employee | `src/lib/use-active-organization.ts`, `src/components/organization/` | Pemilih disembunyikan; organisasi tunggal otomatis |
| locale | `packages/locales/src/{en,id}/api.ts`, `admin.ts` / `nav.ts` | Pesan galat baru; kunci tombol Tambah yang mati dihapus (dead-key test) |
| test | `apps/backend/test/unit/organization*.test.ts`, test sidebar web-admin | Organisasi kedua ditolak; organisasi pertama bisa; pemilih tidak muncul |
| docs | `docs/architecture/decisions/ADR-00xx-single-organization.md` **(baru)** | ADR singkat satu organisasi |

- **Skema/migrasi:** tidak.
- **Test:** di atas; `bun run test` untuk locale parity.
- **UAT:**
  1. Login Aqim → halaman Organisasi tampil tanpa tombol Tambah organisasi;
     profil, anggota, dan role tetap bisa diubah.
  2. Sidebar web-admin dan portal karyawan tidak menampilkan pemilih
     organisasi; data tampil seperti biasa.
  3. Panggil `POST /organizations` saat sudah ada organisasi → ditolak
     dengan pesan Indonesia.
  4. Undang pengguna tanpa isian organisasi → pengguna klaim dan masuk ke
     organisasi tunggal dengan role yang dipilih.
- **Bergantung pada:** P7-4.

> **Catatan pengerjaan 2026-11-28 (AI, atas keputusan pemilik di sesi ini):**
> pembuatan organisasi ditutup **total**, bukan hanya organisasi kedua.
> `OrganizationService.createOrganization` selalu melempar
> `OrganizationAlreadyExistsError` (409, `organization.singleOrganization`) dan
> gerbang plugin `allowUserToCreateOrganization` mengembalikan `false`;
> organisasi pertama hanya datang dari seeder (panggilan sistem Better Auth
> dengan `userId` eksplisit). Ini menyimpang dari "Seharusnya" di atas yang
> masih mengizinkan pembuatan pertama lewat HTTP. Konsekuensinya: test
> "organisasi pertama bisa" diganti `test/unit/organization-single.test.ts`
> ("selalu ditolak, gateway tidak dipanggil"), dan blok test pembuatan di
> `organization-create-nested.test.ts`, `notification.producers.test.ts`, serta
> `multi-organization.test.ts` dipangkas/dihapus. Tombol Tambah dihapus dari
> halaman Organisasi dan sidebar (bukan hanya disembunyikan). ADR: ADR-0031.

**Progres:** ✅ Selesai: PR #178 (ERP-0179) di `main`; [`uat/M12-2.md`](uat/M12-2.md) Valid semua (portal karyawan dan klaim undangan diuji 2026-12-01).

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10) (tidak ada seeder baru di PR)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/M12-2.md`](uat/M12-2.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #178

**Prompt AI (salin):**

```text
Kerjakan M12-2 K12: satu organisasi, tambah organisasi dimatikan.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M12-2 (Seharusnya, File yang diubah, Test, UAT). Organisasi TIDAK dihapus; database, undangan, role, dan organization_id tidak diubah.
Buka hanya file ini: apps/backend/src/providers/better-auth/plugins/organization.auth.ts, src/app/organization/services/organization.service.ts, src/app/organization/errors/, src/app/organization/controllers/organization-bootstrap.controller.ts, src/providers/better-auth/options/session.auth.ts, src/providers/better-auth/ac/auth-hooks.ts, apps/web-admin/src/routes/_authed/organizations/index.tsx, components/sidebar/organization-switcher.tsx, components/sidebar/main-sidebar.tsx, components/organization/create-organization-dialog.tsx, apps/web-employee/src/lib/use-active-organization.ts, apps/web-employee/src/components/organization/, packages/locales/src/{en,id}/api.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Tambahkan teks bantuan bila menyentuh halaman (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/organization*.test.ts (jalankan hanya ini saat iterasi), lalu bun run test.
Selesai bila semua butir UAT di entri M12-2 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M12-2.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M12-5 `erp-permissions.ts` (Tinggi)

Sama dengan [P7-4](#p7-4-hak-role-baru-tinggi-k2-k2b-k2d-ro1-ro4-oa8-oa12-kl-6-kl-10-b4).

**Progres:** ikut [P7-4](#p7-4-hak-role-baru-tinggi-k2-k2b-k2d-ro1-ro4-oa8-oa12-kl-6-kl-10-b4) (✅ #185).

**Prompt AI (salin):** tugas ini penunjuk; pakai prompt di entri yang dirujuk.

### M12-14 Ubah role dari halaman Pengguna + bug form karyawan (Tinggi, KF-R1, KF-R2)

- **Seharusnya:**
  - Di `/admin/users`, aksi "Ubah role" membuka dialog **beberapa role** (centang), hanya role yang ditawarkan (P7-4) (KF-R1).
  - Form ubah karyawan (M08) **tidak lagi menimpa** role tambahan: pilihan banyak atau role dikelola hanya di halaman Pengguna (KF-R2; dikerjakan bersama Dafrin).
  - Setiap perubahan role diaudit (P7-1).
- **Sekarang:** aksi baris hanya Nonaktifkan/Pulihkan/Hapus (`routes/_authed/admin/users/index.tsx:565-590`); role hanya bisa diubah lewat `PATCH /organizations/:organizationId/members/:memberId` (`src/app/organization/controllers/organization.controller.ts:317-318`); form karyawan memakai satu dropdown yang mengganti seluruh daftar (`components/hr/employee-edit-form.tsx:94-110`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/app/user/controllers/user-admin.controller.ts` | `PATCH /admin/users/:userId/roles` **atau** pakai rute member yang ada (dicek saat desain; tetap `member:update`) |
| backend | `src/app/user/services/user-admin.service.ts` atau `src/app/organization/services/organization.service.ts:553` | Ganti set role + audit dalam tx |
| backend | `src/app/user/contracts/admin.contract.ts` | Skema zod `roles: string[]` min 1 |
| web-admin | `routes/_authed/admin/users/index.tsx` | Aksi "Ubah role" + dialog |
| web-admin | `components/admin/user-roles-dialog.tsx` **(baru)** | Centang role; tanpa konfirmasi kedua (dialog itu sendiri tindakan eksplisit, keputusan 29/11) |
| web-admin | `components/hr/employee-edit-form.tsx` | Pertahankan role tersembunyi/tambahan saat simpan (bersama Dafrin): role hanya-baca + dialog `UserRolesDialog` |
| web-admin | `lib/admin-api.ts` | Fungsi `updateUserRoles` |
| web-admin | `lib/organization-api.ts` | `listMembers` menerima `userId`; `organizationMemberByUserQueryOptions` (KF-R2) |
| backend | `src/app/organization/contracts/organization.contract.ts`, `organization.repository.interface.ts`, `repositories/organization.repository.ts`, `controllers/organization.controller.ts` | Filter opsional `?userId=` di `GET /organizations/:id/members` (KF-R2; rute dan guard `member:read` tetap) |
| locale | `packages/locales/src/{en,id}/admin.ts`, `hr.ts` | Teks dialog |
| test | `test/unit/user-admin.service.test.ts`, `test/unit/role-assignment.test.ts`, `test/unit/organization-member-roles.test.ts` | Ganti role, tolak role tak ditawarkan, audit; filter `userId`, role di atas tingkat HR tetap |
| docs | `docs/architecture/role-permission.md` (generator) | Rute baru |

- **Skema/migrasi:** tidak.
- **Test:** di atas.
- **UAT:**
  1. Aqim membuka Pengguna → Ubah role Bilal → centang Penjualan + Gudang → simpan → kolom role menampilkan keduanya (setelah F5 tetap).
  2. Ubah data karyawan Bilal (jabatan) → role tambahan tidak hilang.
  3. Log Audit mencatat perubahan role.
- **Bergantung pada:** P7-1, P7-4. (Halaman Organisasi tetap ada; K12 diubah 28/11.)

> **Catatan pengerjaan 2026-11-28 (AI, atas permintaan pemilik):** langkah
> KF-R1 dan perpindahan halaman organisasi dikerjakan **sekaligus**:
> - `PATCH /admin/users/:userId/roles` (body `{ organizationId, roles }`,
>   `member:update`) ditambahkan; menulis lewat port
>   `IOrganizationMemberRolePort` (kontrak `user`, adapter `organization`),
>   sehingga tangga role + penjaga pemilik terakhir tetap di
>   `OrganizationService.updateMemberRolesByUser`. Audit `member.roleChanged`.
> - Halaman `/organizations*` **dihapus total** (daftar, detail, edit profil,
>   edit role anggota) beserta komponen `org-dashboard`,
>   `organization-member-card`, `org-image-card`, dan dialog tambah.
> - Profil organisasi pindah ke `/settings/organizations` (nav flag `ownerOnly`
>   = owner atau app admin; backend tetap `organization:update`).
> - Kartu identitas organisasi (nama, kode, deskripsi, dibuat) ditambahkan ke
>   dashboard; angka proyek/penjualan/stok/laba-rugi/kas tetap di widget yang
>   sudah ada (data nyata), tidak diduplikasi.
> - KF-R2 (form karyawan M08 tidak menimpa role tambahan) **belum** dikerjakan:
>   file `components/hr/employee-edit-form.tsx` di luar lingkup permintaan ini
>   dan menyentuh modul Dafrin. Dicatat sebagai sisa tugas.
> - UAT: `docs/adjustment/5-pengerjaan/uat/M12-14.md`.

> **Catatan pengerjaan 2026-11-29 (AI, KF-R2, branch
> `fix/erp-0180-employee-form-roles`, ERP-0180):**
> - Form ubah karyawan tidak lagi punya dropdown satu role dan tombol
>   "Simpan peran". Role tampil sebagai label hanya-baca; tombol "Ubah peran"
>   (hanya `member.update`) membuka `UserRolesDialog` yang sama dengan halaman
>   Pengguna. Dialog mulai dari daftar lengkap, jadi role tambahan dan role di
>   atas tingkat pemanggil ikut terkirim dan tetap ada. Simpan tetap lewat
>   `PATCH /organizations/:id/members/:memberId` (audit satu baris, sumber
>   `organization`). Tombol Simpan karyawan tidak menyentuh role.
> - Member dicari lewat `GET /organizations/:id/members?userId=` (filter baru,
>   rute dan guard tetap), menggantikan halaman pertama 100 member.
> - Tinjauan KF-R1: backend sesuai; `organizations[0]` di
>   `users/index.tsx` dibiarkan (satu organisasi); tanpa konfirmasi kedua.
> - Seeder tidak berubah (Bilal sudah 4 role + baris karyawan).
> - UAT langkah 7–11 ditambahkan.

**Progres:** ✅ Selesai: PR #178 (KF-R1) dan #198 (KF-R2), ERP-0180, di `main`; penutupan UAT ERP-0233 (branch `fix/erp-0233-m12-14-uat-close`): [`uat/M12-14.md`](uat/M12-14.md) Valid semua. Langkah 9 gugur (keputusan Dafrin 1/12: M12 kini sepenuhnya bagian Dafrin; `hr` tidak punya `member.update` sejak P7-4). Unggah logo dan 409 pemilik terakhir diuji 1/12. Ditemukan dan ditutup: F13 (cek izin kena batas 429 P7-7, `has-permission` tidak lagi dibatasi) dan F14 (peran di Log Audit tampil sebagai label).

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10) (tidak ada seeder baru di PR)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/M12-14.md`](uat/M12-14.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #178, #198

**Prompt AI (salin):**

```text
Kerjakan M12-14 Ubah role dari halaman Pengguna + bug form karyawan.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M12-14 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: src/app/user/controllers/user-admin.controller.ts, src/app/user/services/user-admin.service.ts, src/app/organization/services/organization.service.ts:553, src/app/user/contracts/admin.contract.ts, routes/_authed/admin/users/index.tsx, components/admin/user-roles-dialog.tsx, components/hr/employee-edit-form.tsx, lib/admin-api.ts, packages/locales/src/{en,id}/admin.ts, hr.ts, docs/architecture/role-permission.md.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/unit/user-admin.service.test.ts, test/unit/role-assignment.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M12-14 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M12-14.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M12-15 Atur ulang kata sandi oleh admin (Tinggi, KF-R3)

> **Status: Dibatalkan 29/11 (Oki). Jangan dikerjakan.**
> - **Alasan:** tidak ada pengguna, termasuk Pemilik dan admin aplikasi, yang
>   boleh mereset kata sandi atau memberi kata sandi sementara untuk akun
>   pengguna lain.
> - **Pengganti:** pengguna memulihkan akunnya sendiri lewat **lupa kata
>   sandi**, yang sudah ada di web-admin: `/forgot-password` mengirim tautan
>   email (Better Auth `sendResetPassword`), lalu `/reset-password` dipakai
>   untuk mengganti kata sandi.
> - **Keterbatasan yang diterima:** pemulihan bergantung pada email yang
>   terkirim, jadi butuh SMTP produksi (P7-7, Aqim). Selama SMTP belum jalan,
>   pengguna yang lupa kata sandi belum bisa masuk.
> - Rencana lama (kata sandi sementara lewat `setUserPassword`, cabut sesi,
>   aksi audit `user.passwordReset`) tidak dibangun. Tidak ada perubahan
>   kode, skema, seeder, atau locale, dan tidak ada berkas UAT.

- **Seharusnya:** tidak berlaku (dibatalkan).
- **File yang diubah:** tidak berlaku.
- **Skema/migrasi:** tidak.
- **Test:** tidak berlaku.
- **UAT:** tidak berlaku (tidak ada `uat/M12-15.md`).
- **Prompt AI:** dihapus supaya tugas ini tidak dijalankan lagi.

**Progres:** ❌ Dibatalkan 29/11 (Oki), tidak dikerjakan.

### M12-16 Ekspor daftar utama + PDF laporan berkop (Tinggi, KF-R5, KF-R6)

- **Seharusnya:**
  - Ekspor CSV/XLSX untuk daftar utama yang punya izin `export` tanpa endpoint: pelanggan, faktur, piutang, karyawan, log audit; **endpoint per modul dikerjakan pemilik modulnya** (Oki: piutang, log audit; Dafrin: pelanggan, faktur, karyawan).
  - Setiap ekspor diaudit (siapa, apa, kapan, saringan; tanpa isi file) (OA6).
  - PDF laporan keuangan (laba rugi, neraca, arus kas) berkop perusahaan (KF-R6).
  - Perbaiki alamat CSV laporan keuangan (OB12, sekalian).
- **Sekarang:** CSV laporan ada di `/finance/reports/*.csv` (`src/app/finance/controllers/finance-operations.controller.ts:421-460`) tetapi web memanggil `/reports/*.csv` tanpa `/finance` (`components/finance/reports-page.tsx:100-119`); Log Audit hanya `GET` baca (`src/app/audit/controllers/audit.controller.ts:35-39`); ±20 izin `export` tanpa endpoint (`packages/common/src/authorization/erp-permissions.ts:32-111`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/app/audit/controllers/audit.controller.ts`, `src/app/audit/services/audit-query.service.ts` | `GET /admin/audit/export.csv` (`audit_log:export`) |
| backend | `src/app/finance/controllers/receivables.controller.ts` | `GET …/receivables/export.csv` (dicek saat desain: alamat daftar piutang) |
| backend | `src/app/finance/controllers/finance-operations.controller.ts` | `…/reports/*.pdf` memakai renderer PDF + kop `company` |
| backend | `src/providers/pdf/pdf-renderer.ts` | Dipakai ulang (tanpa perubahan bila cukup) |
| backend | `src/shared/export/` **(baru, bagian bersama K11)** | Pembantu CSV/XLSX + audit ekspor; dipakai semua modul |
| web-admin | `components/finance/reports-page.tsx` | Alamat `/finance/reports/*.csv`, tombol PDF, galat tampil |
| web-admin | `routes/_authed/admin/audit/index.tsx`, `components/finance/receivables-page.tsx` | Tombol Ekspor |
| web-admin | `lib/download.ts` | Dipakai ulang |
| locale | `packages/locales/src/{en,id}/finance.ts`, `admin.ts` | Label tombol |
| test | `test/finance/reports-reconciliation.test.ts`, `test/unit/report-csv.test.ts`, test audit ekspor **(baru)** | Isi CSV, audit ekspor, hak `export` |
| docs | `docs/architecture/role-permission.md` (generator) | Rute baru |

- **Skema/migrasi:** tidak.
- **Test:** di atas.
- **UAT:**
  1. Laporan keuangan → Unduh CSV laba rugi → berkas terunduh (tidak galat).
  2. Unduh PDF neraca → ada kop perusahaan dan tanggal cetak.
  3. Log Audit → Ekspor CSV → lalu Log Audit memuat baris "ekspor log audit".
- **Bergantung pada:** P7-1, P7-7 (Chromium untuk PDF); endpoint ekspor modul Dafrin (koordinasi).

**Progres:** ✅ Kode selesai (ERP-0224, branch `feat/erp-0224-m12-16-exports`, dikerjakan Dafrin untuk Oki); [`uat/M12-16.md`](uat/M12-16.md) Valid semua, tanpa temuan.

Hasil Gate 2 (dijawab Dafrin 2026-12-01): ekspor baru berformat `.xlsx` lewat pembantu bersama M12-16-D (bukan CSV); ekspor piutang satu baris per faktur terbuka; PDF lewat Chromium server. Rute akhir: `GET /admin/audit/export` (`audit_log:export`), `GET /finance/ar/aging/export` (`payment:export`), `GET /finance/reports/{profit-and-loss,balance-sheet,cash-flow}.pdf` (`financial_report:export`), data cetak publik `GET /finance/public/v1/render/reports/:kind` (token render). File tambahan di luar daftar: `finance/services/receivable-export.service.ts`, `finance/services/financial-report-export.service.ts`, `finance/controllers/financial-report-render.controller.ts`, `finance/utils/aging.ts`, `audit/utils/audit-export-columns.ts`, web `components/finance/financial-report-document.tsx`, `routes/print/financial-reports.$kind.tsx`, `components/export-list-button.tsx` (dipakai ulang).

- [x] Gate 1/2: skema tidak berubah (`docs/database/` dibaca, tidak diubah); grill 3 pertanyaan dijawab Dafrin (lihat di atas)
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder: tidak perlu (memakai jurnal, faktur dan log audit dev yang ada)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/M12-16.md`](uat/M12-16.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

---

**Prompt AI (salin):**

```text
Kerjakan M12-16 Ekspor daftar utama + PDF laporan berkop.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M12-16 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: src/app/audit/controllers/audit.controller.ts, src/app/audit/services/audit-query.service.ts, src/app/finance/controllers/receivables.controller.ts, src/app/finance/controllers/finance-operations.controller.ts, src/providers/pdf/pdf-renderer.ts, src/shared/export/, components/finance/reports-page.tsx, routes/_authed/admin/audit/index.tsx, components/finance/receivables-page.tsx, lib/download.ts, packages/locales/src/{en,id}/finance.ts, admin.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/finance/reports-reconciliation.test.ts, test/unit/report-csv.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M12-16 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M12-16.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M12-SISA Undangan, pesan masuk dan Log Audit (Sedang, M12-10, M12-11, M12-12)

Cek kode 2026-12-01 atas M12-6..M12-13 (bukan Tinggi, belum dirinci): M12-6, M12-7 dan M12-13 **gugur** (kartu anggota, halaman Ubah anggota dan detail organisasi dengan jumlah proyek dihapus di M12-2/M12-14, `eace6228`); M12-8 **sudah** (undangan beberapa role, P7-4); M12-9 **sudah** (dialog konfirmasi OA13 di PH-UNDANG, pesan OA14 di PH-MASUK). Sisanya digabung di entri ini. M12-17 (daftar tunggu KF bagian kedua) tidak termasuk: butuh keputusan per butir.

- **Seharusnya:**
  - **M12-10:** pesan nama pengguna di halaman klaim undangan sama dengan aturannya (huruf, angka, garis bawah; tanpa tanda hubung, karena plugin username Better Auth menolaknya). Label Nama di dialog undangan sudah tidak bertanda opsional (dicek, tidak diubah).
  - **M12-11:** galat plugin username Better Auth (`INVALID_USERNAME_OR_PASSWORD`, `USERNAME_IS_ALREADY_TAKEN`, `USERNAME_TOO_SHORT`, `USERNAME_TOO_LONG`, `INVALID_USERNAME`, `USERNAME_IS_IMMUTABLE`, `INVALID_DISPLAY_USERNAME`) tampil dalam Bahasa Indonesia (bundel `id` bawaan `@better-auth/i18n` tidak memuatnya); teksnya di bundel `api` en/id. Bundel `id/claim.ts` diberi tipe `Record<keyof typeof en, string>`.
  - **M12-12 Log Audit:** filter tanggal memakai hari Asia/Jakarta (diubah ke UTC sebelum dikirim, kontrak API tetap); kolom Waktu Asia/Jakarta; pilihan Tindakan mencakup **semua** `AUDIT_ACTIONS` (115, kini 42 berlabel) dan bisa dicari; Jenis sasaran diterjemahkan (pilihan dan kolom); Rincian tampil sebagai pasangan "Label: nilai" (kunci umum diterjemahkan, sisanya dirapikan), JSON mentah tetap di tooltip.
- **Sekarang:** `id/claim.ts:15` menyebut "tanda hubung" padahal `invitation.contract.ts:103` dan Better Auth menolaknya; `i18n.auth.ts` hanya memakai `locales.id` bawaan; `admin/audit/index.tsx:183-184` mengirim `T00:00:00Z`, `:198` `toLocaleString()`, `:45-99` 41 label tindakan, `:101-126` dan `:399-403` jenis sasaran mentah, `:244` JSON mentah.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/providers/better-auth/plugins/i18n.auth.ts` | Terjemahan galat username dari bundel `api` en/id |
| web-admin | `routes/_authed/admin/audit/index.tsx` | Filter tanggal Jakarta, waktu Jakarta, combobox Tindakan dari semua label, jenis sasaran diterjemahkan, rincian terbaca |
| web-admin | `lib/audit-labels.ts` **(baru)** | Daftar tindakan/jenis sasaran dari kunci locale, hari Jakarta → UTC, rincian terbaca (fungsi murni) |
| locale | `packages/locales/src/{en,id}/admin.ts` | `audit.actions.*` (73 baru), `audit.targetType.*`, `audit.metaKey.*` |
| locale | `packages/locales/src/{en,id}/api.ts` | `auth.username.*` |
| locale | `packages/locales/src/id/claim.ts` | Pesan nama pengguna; tipe `Record<keyof typeof en, string>` |
| test | `test/unit/audit-action-labels.test.ts` **(baru, backend)** | Setiap `AUDIT_ACTIONS` punya label en/id, tidak ada label yatim |
| test | `apps/web-admin/test/audit-labels.test.ts`, `apps/web-admin/test/claim-username-message.test.tsx` **(baru)** | Hari Jakarta → UTC, rincian terbaca; pesan nama pengguna klaim |
| test | `test/unit/i18n-auth.test.ts` **(baru)** | Galat username dalam `id` |

- **Skema/migrasi:** tidak.
- **Test:** di atas.
- **UAT:**
  1. Halaman klaim undangan: ketik nama pengguna `budi-santoso` → pesan menyebut huruf, angka, garis bawah (tanpa tanda hubung).
  2. Masuk dengan nama pengguna yang salah (bahasa Indonesia) → pesan galat Bahasa Indonesia.
  3. Log Audit → Tindakan: cari "aset" → tindakan aset muncul dengan label; pilih → tabel tersaring.
  4. Log Audit → filter Dari = Sampai = hari ini → baris pukul 00.00–07.00 WIB hari ini ikut tampil; kolom Waktu WIB.
  5. Log Audit → Jenis sasaran dan kolom Sasaran berlabel Indonesia; Rincian terbaca ("Alasan: …", "Kode: …").
- **Bergantung pada:** M12-2, M12-14, PH-MASUK, PH-UNDANG (sudah di `main`).

**Progres:** ✅ Kode selesai (ERP-0232, branch `feat/erp-0232-m12-sisa`, dikerjakan Dafrin untuk Oki); [`uat/M12-SISA.md`](uat/M12-SISA.md) Valid semua, tanpa temuan.

Keputusan Gate 2 (bawaan, tanpa skema; dicatat 2026-12-01): pilihan Tindakan berupa combobox yang bisa dicari (115 pilihan terlalu panjang untuk select); daftar tindakan web diambil dari kunci locale `audit.actions.*`, dijaga test backend terhadap `AUDIT_ACTIONS`; jenis sasaran tidak punya kosakata di backend, jadi kolom memakai label bila ada dan kode bila tidak; kontrak `GET /admin/audit` tidak berubah.

- [x] Gate 1/2: skema tidak berubah (`docs/database/` tidak disentuh); keputusan bawaan di atas
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder: tidak perlu (log audit dev yang ada)
- [x] Cek otomatis hijau (typecheck, lint, test)
- [x] UAT [`uat/M12-SISA.md`](uat/M12-SISA.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

---

**Prompt AI (salin):**

```text
Kerjakan M12-SISA Undangan, pesan masuk dan Log Audit (M12-10, M12-11, M12-12).
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M12-SISA (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: src/providers/better-auth/plugins/i18n.auth.ts, routes/_authed/admin/audit/index.tsx, lib/audit-labels.ts, packages/locales/src/{en,id}/admin.ts, packages/locales/src/{en,id}/api.ts, packages/locales/src/{en,id}/claim.ts, drizzle/schemas/audit.schema.ts (baca AUDIT_ACTIONS saja).
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/unit/audit-action-labels.test.ts, test/unit/i18n-auth.test.ts, apps/web-admin/test/audit-labels.test.ts, apps/web-admin/test/claim-username-message.test.tsx (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M12-SISA terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M12-SISA.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

## M09 Keuangan

### M09-1 Keuangan membaca bagan akun (Tinggi, OB1)

Tercakup [P7-4](#p7-4-hak-role-baru-tinggi-k2-k2b-k2d-ro1-ro4-oa8-oa12-kl-6-kl-10-b4) (K2d). UAT tambahan: Bella membuka form Kas/Bank dan pilihan akun lawan terisi.

**Progres:** ikut [P7-4](#p7-4-hak-role-baru-tinggi-k2-k2b-k2d-ro1-ro4-oa8-oa12-kl-6-kl-10-b4) (✅ #185).

- [ ] UAT tambahan: Bella membuka form Kas/Bank dan pilihan akun lawan terisi

**Prompt AI (salin):** tugas ini penunjuk; pakai prompt di entri yang dirujuk.

### M09-2 Pemilih akun berpencarian (Tinggi, OB2)

- **Seharusnya:**
  - Semua isian akun di form Keuangan memakai **pemilih dengan pencarian ke server** (kode/nama), tanpa daftar 200/300 sekaligus (OB2).
  - Saringan jenis akun (mis. `expense`) dan `isPostable` tetap bisa dipakai.
- **Sekarang:** server membatasi `limit` 100 dan sudah menerima `search` (`src/app/finance/contracts/ledger.contract.ts:50, 53`), tetapi layar meminta 200/300 sehingga ditolak: `components/finance/reconciliation-page.tsx:85`, `fixed-assets-page.tsx:180`, `advances-panel.tsx:341` (200), `project-budgets-page.tsx:41` (300).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| web-admin | `components/finance/account-combobox.tsx` **(baru)** | Combobox berpencarian (pola `components/crm/company-combobox.tsx`, `packages/ui/src/components/combobox.tsx`), memanggil `accountsQueryOptions` (`lib/finance-api.ts:123`) dengan `search`, `limit ≤ 100` |
| web-admin | `components/finance/reconciliation-page.tsx`, `fixed-assets-page.tsx`, `advances-panel.tsx`, `project-budgets-page.tsx`, `cash-bank-form-dialog.tsx`, `bills-table.tsx` | Ganti `<Select>` akun dengan combobox |
| locale | `packages/locales/src/{en,id}/finance.ts` | "Cari akun…", "Tidak ada akun" |
| test | test komponen web-admin **(baru, dicek saat desain lokasi `*.test.tsx`)** | Pencarian memanggil `search` |

**Tambahan hasil grill 2026-11-30 (ERP-0211, disetujui pemilik):** `bills-table.tsx`
ternyata tidak punya pemilih akun; pemilik memutuskan menambah isian **akun
beban** di tagihan pemasok dan mengganti **semua** pemilih bagan akun di
Keuangan. File yang ikut diubah:

| Lapisan | Path | Perubahan |
|---|---|---|
| web-admin | `components/finance/account-picker.ts` **(baru)** | Saringan bersama, format label, `accountSearchParams`, `useAccountLabels` (label lewat filter `ids`) |
| web-admin | `account-form-dialog.tsx`, `journal-entry-dialog.tsx`, `expense-form-dialog.tsx`, `posting-rules-page.tsx`, `ledger-reports.tsx`, `opening-balance-row-dialog.tsx`, `opening-balance-page.tsx`, `cash-bank-movement-dialog.tsx`, `cash-bank-page.tsx` | Pemilih akun lain → combobox; tabel memakai `useAccountLabels` |
| web-admin | `bill-form-dialog.tsx`, `bill-from-order-form.tsx`, `bills-table.tsx`, `lib/finance-api.ts` | Isian dan kolom "Akun beban"; `ids` dan `expenseAccountId` di klien API |
| backend | `src/app/finance/contracts/ledger.contract.ts`, `chart-of-account.repository.interface.ts`, `repositories/chart-of-account.repository.ts` | Filter `ids` (≤100 uuid) di `GET /finance/ledger/accounts` |
| backend | `contracts/payment.contract.ts`, `supplier-bill.repository.interface.ts`, `repositories/supplier-bill.repository.ts`, `services/supplier-bill.service.ts`, `services/posting.service.ts`, `errors/ledger.errors.ts` | `expenseAccountId` divalidasi (aktif, postable, jenis beban) dan mengalahkan aturan posting saat dicatat |
| skema | `docs/database/docs.dbml`, `drizzle/schemas/finance.schema.ts`, migrasi `20261130004025_erp0211_supplier_bill_expense_account` | `finance.supplier_bills.expense_account_id` uuid NULL, FK ke `finance.chart_of_accounts` |
| seeder | `database/seeders/seed/chart-of-accounts-demo.seeder.ts` **(baru)**, `database/seeders/index.ts` | 80 akun beban rinci `6-9001`..`6-9080` + tagihan demo berakun beban (dev saja) |
| locale | `packages/locales/src/{en,id}/api.ts` | `accounting.billExpenseAccountInvalid` |
| test | `apps/web-admin/test/account-combobox.test.tsx` **(baru, happy-dom)**, `test/bills-table.test.tsx`, `apps/backend/test/finance/supplier-bill-expense-account.test.ts` **(baru)**, `test/finance/posting.service.test.ts` | Pencarian, akun ke-150, label, akun beban tagihan |

- **Skema/migrasi:** ya (tambahan grill): satu kolom nullable + index + FK satu skema.
- **Test:** di atas.
- **UAT:**
  1. Rekonsiliasi, Aset tetap, Kasbon, Anggaran proyek terbuka tanpa galat validasi.
  2. Ketik "kas" di pilihan akun → muncul akun kas yang cocok.
  3. Akun ke-150 (di luar 100 pertama) bisa ditemukan lewat pencarian.
- **Bergantung pada:** P7-4 (hak bagan akun untuk Keuangan).

**Progres:** ✅ Selesai · PR #212 (ERP-0211) di `main`; [`uat/M09-2.md`](uat/M09-2.md) Valid semua (langkah 3–5 di browser 2026-12-03); M09-2-F5 (baris klaim/pertanggungjawaban berlabel `kode — nama`) diperbaiki di `docs/uat-browser-oki-2026-12-03-b`

- [x] Gate 1/2 dijalankan: `docs.dbml` (modul Finance) dibaca; grill 4 ronde 2026-11-30 (jawaban di `progress.md` dan deskripsi PR)
- [x] Kode + test sesuai "File yang diubah" (termasuk tambahan grill)
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34 (teks aturan di bawah setiap pemilih, tooltip kolom "Akun beban")
- [x] Seeder diperbarui dan dijalankan dua kali (A-10) — 30/11 di database sekali pakai: seed kedua 0 baris
- [x] Cek otomatis hijau (typecheck, lint 0 error, test 8/8 workspace; `validate-dbml` OK; `drizzle-kit check` OK)
- [x] UAT [`uat/M09-2.md`](uat/M09-2.md) Valid semua, perbaikan tertutup (30/11 langkah 1, 2, 6–8; 3/12 langkah 3–5 di browser, M09-2-F5 ditutup)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #212

**Prompt AI (salin):**

```text
Kerjakan M09-2 Pemilih akun berpencarian.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M09-2 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: components/finance/account-combobox.tsx, components/finance/reconciliation-page.tsx, fixed-assets-page.tsx, advances-panel.tsx, project-budgets-page.tsx, cash-bank-form-dialog.tsx, bills-table.tsx, packages/locales/src/{en,id}/finance.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: *.test.tsx (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M09-2 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M09-2.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M09-3 Layar pembayaran pemasok (Tinggi, OB3)

- **Seharusnya:**
  - Dari halaman Utang, Bella membuat **pembayaran pemasok**: pilih pemasok, tagihan yang dibayar (alokasi), akun kas/bank, potongan PPh (ERP-0140) (OB3).
  - Status pembayaran draf → kirim → setujui → jalankan sesuai backend; tanpa pemeriksa kedua (OB7), diaudit.
  - Tagihan lunas/sebagian terlihat di Utang.
- **Sekarang:** `createPayment` hanya dipakai `components/finance/employee-payment-dialog.tsx:54`; backend sudah menerima `allocations` dan `withholding` (`src/app/payment/contracts/payment.contract.ts:37-40`) dan rute `/payments`, `/payments/:id/allocations|submit|approve|execute` (`src/app/payment/controllers/payment-ledger.controller.ts:42-126`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| web-admin | `components/finance/supplier-payment-dialog.tsx` **(baru)** | Form pemasok, tagihan terbuka, jumlah per tagihan, PPh dipotong, kas/bank |
| web-admin | `components/finance/payables-page.tsx`, `components/finance/payments-table.tsx` | Tombol "Bayar pemasok", daftar pembayaran pemasok |
| web-admin | `lib/finance-api.ts` (`createPayment`, `setPaymentAllocations` `:780-790`) | Tipe input pemasok + withholding |
| backend | `src/app/payment/services/payment.service.ts` | Audit pembayaran (P7-1); validasi alokasi sudah ada (dicek saat desain) |
| locale | `packages/locales/src/{en,id}/finance.ts` | Teks layar |
| test | `test/finance/ap-flows.test.ts` | Bayar dengan PPh dipotong → utang lunas, utang PPh 23 bertambah |

- **Skema/migrasi:** tidak.
- **Test:** di atas.
- **UAT:**
  1. Utang → Bayar pemasok → pilih dua tagihan, isi PPh 23 → simpan → setujui → jalankan.
  2. Tagihan berstatus lunas; aging utang berkurang.
  3. Jurnal: Utang usaha (D), Kas/Bank (K), Utang PPh 23 (K).
- **Bergantung pada:** M09-2 (pemilih akun), P7-1 (audit). Terkait M10-9.

**Tambahan hasil grill 2026-11-30 (ERP-0213, disetujui pemilik):** audit
semua transisi butuh empat aksi baru (kolom `action` bertipe `text`, tanpa
migrasi); seeder menambah dua tagihan draf. File yang ikut diubah:

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `drizzle/schemas/audit.schema.ts` | `payment.created`, `payment.submitted`, `payment.executed`, `payment.voided` di `AUDIT_ACTIONS` |
| skema (dokumen) | `docs/database/docs.dbml` | Catatan kolom `audit.audit_logs.action` menyebut empat aksi baru (tanpa DDL) |
| web-admin | `routes/_authed/admin/audit/index.tsx` | Label empat aksi di Log Audit |
| locale | `packages/locales/src/{en,id}/admin.ts` | `audit.actions.payment.{created,submitted,executed,voided}` |
| web-admin | `lib/supplier-api.ts`, `lib/tax-api.ts` | Hanya dibaca (daftar pemasok, jenis pajak PPh) |
| web-admin | `components/finance/aging-table.tsx` | M09-3-F2: prop `renderParty`; Utang menampilkan `kode — nama` pemasok, bukan uuid |
| seeder | `database/seeders/seed/chart-of-accounts-demo.seeder.ts` | Tagihan draf `DEMO/BILL/M093/0001` dan `/0002` pemasok HIT |

**Progres:** ✅ Selesai · PR #214 (ERP-0213) di `main` (`d6db7e43`); [`uat/M09-3.md`](uat/M09-3.md) Valid semua sejak 30/11 (UAT browser)

- [x] Gate 1/2 dijalankan: `docs.dbml` (audit, payment, finance) dibaca; grill 3 ronde 2026-11-30 (jawaban di `progress.md` dan `uat/M09-3.md`)
- [x] Kode + test sesuai "File yang diubah" (termasuk tambahan grill)
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34 (keterangan tabel, tooltip kolom dan tombol, teks aturan setiap isian, keadaan kosong)
- [x] Seeder diperbarui dan dijalankan dua kali (A-10) — 30/11 di database sekali pakai: seed kedua 0 baris
- [x] Cek otomatis hijau (typecheck, lint 0 error, test 8/8 workspace; `validate-dbml` OK)
- [x] UAT [`uat/M09-3.md`](uat/M09-3.md) Valid semua, perbaikan tertutup (M09-3-F1)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #214

**Prompt AI (salin):**

```text
Kerjakan M09-3 Layar pembayaran pemasok.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M09-3 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: components/finance/supplier-payment-dialog.tsx, components/finance/payables-page.tsx, components/finance/payments-table.tsx, lib/finance-api.ts, src/app/payment/services/payment.service.ts, packages/locales/src/{en,id}/finance.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/finance/ap-flows.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M09-3 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M09-3.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M09-4 Siapkan dan buka kembali periode (Tinggi, OB4, OB6, RO1, RO4)

- **Seharusnya:**
  - "Siapkan periode" untuk Pemilik dan Keuangan (`accounting_period:create`) (RO1).
  - "Buka kembali" (`locked → open`) hanya Pemilik, rute memeriksa `reopen` (RO4).
- **Sekarang:** aksi `create` sudah ada di kosakata dan rute (`packages/common/src/authorization/erp-permissions.ts:120`; `src/app/finance/controllers/ledger.controller.ts:191`), layar sudah memeriksa (`components/finance/closing-page.tsx:49-52`), tetapi `finance` tidak punya hak itu; transisi memeriksa `accounting_period:close` + `ownership: { reopen: 'owner' }` (`ledger.controller.ts:210-213`), sementara `accountant` memegang `reopen` (`erp-permissions.ts:792`).
- **File yang diubah:** hak di P7-4; tambahan:

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/app/finance/controllers/ledger.controller.ts:205-218` | Pisahkan pemeriksaan `reopen` untuk target `open` |
| backend | `src/app/finance/services/period.service.ts:108` (`transition`) | Audit buka kembali dalam tx |
| test | `test/finance/month-end-close.test.ts`, `test/authorization/permission-matrix.test.ts` | Keuangan bisa siapkan; hanya Pemilik buka kembali |

- **Skema/migrasi:** tidak.
- **Test:** di atas.
- **UAT:**
  1. Bella → Tutup periode → Siapkan periode Desember → berhasil.
  2. Bella tidak melihat "Buka kembali" pada periode terkunci; Aqim bisa, dan Log Audit mencatat.
- **Bergantung pada:** P7-4, P7-1.

**Tambahan hasil grill 2026-11-30 (ERP-0214, disetujui Oki):** hak `finance`
`accounting_period:create`, policy `reopen` di rute transisi dan penyembunyian
tombol sudah masuk lewat P7-4, jadi controller tidak diubah. Buka kembali
wajib beralasan (5–500 karakter) dan ditulis bersama auditnya dalam satu
transaksi. File yang ikut diubah:

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/app/finance/errors/ledger.errors.ts` | `PeriodReopenReasonRequiredError` (422 `accounting.periodReopenReasonRequired`) |
| test | `test/finance/gl-foundation.test.ts` | Konstruktor `PeriodService` mendapat `database` di depan |
| web-admin | `components/finance/period-reopen-dialog.tsx` **(baru)**, `closing-page.tsx`, `period-dialog.tsx` | Dialog alasan; legenda status, tooltip badge, keadaan kosong; teks bantuan Siapkan periode; M09-4-F2: label daftar periksa diterjemahkan lewat `key` item (`finance:closing.item.*`) |
| web-admin | `routes/_authed/admin.tsx`, `components/sidebar/nav-config.ts`, `routes/_authed/admin/audit/index.tsx`, `test/unit/route-guard.test.ts` | M09-4-F1: Pemilik membuka Log Audit (OA8); label aksi periode |
| locale | `packages/locales/src/{en,id}/{finance,api,admin}.ts` | Teks bantuan, dialog, galat, label audit |
| seeder | `database/seeders/seed/accounting-period-demo.seeder.ts` **(baru)**, `database/seeders/index.ts` | Okt 2026 terkunci + Nov 2026 terbuka (dev) |
| skema (dokumen) | `docs/database/docs.dbml` | Catatan kolom `audit.audit_logs.action` (tanpa DDL) |

**Progres:** ✅ Selesai · PR #215 (ERP-0214) di `main` (`a4312694`); [`uat/M09-4.md`](uat/M09-4.md) Valid semua sejak 30/11 (UAT browser)

- [x] Gate 1/2 dijalankan: tidak menyentuh skema (hanya catatan `docs.dbml`); grill 3 ronde 2026-11-30 (jawaban di `progress.md` dan `uat/M09-4.md`)
- [x] Kode + test sesuai "File yang diubah" (termasuk tambahan grill)
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34 (kalimat halaman, legenda status, tooltip badge dengan langkah berikutnya, keadaan kosong dengan tombol, teks aturan Tahun/Bulan/Alasan)
- [x] Seeder diperbarui dan dijalankan dua kali (A-10) — 30/11 di database dev: seed pertama 2 baris, kedua 0
- [x] Cek otomatis hijau (typecheck, lint 0 error, test backend/web-admin/locales; `validate-dbml` OK)
- [x] UAT [`uat/M09-4.md`](uat/M09-4.md) Valid semua, perbaikan tertutup (M09-4-F1, M09-4-F2)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #215

**Prompt AI (salin):**

```text
Kerjakan M09-4 Siapkan dan buka kembali periode.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M09-4 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: src/app/finance/controllers/ledger.controller.ts:205-218, src/app/finance/services/period.service.ts:108.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/finance/month-end-close.test.ts, test/authorization/permission-matrix.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M09-4 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M09-4.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M09-7 Kasbon dan pertanggungjawaban satu langkah (Tinggi, OB9, OB13, RO5, RO6, KL-10)

- **Seharusnya:**
  - Pertanggungjawaban cukup **satu langkah oleh Aqim**; aturan verifikator ≠ penyetuju dihapus (RO5).
  - Kasbon ikut K1 (Pemilik boleh menyetujui sendiri, diaudit) (OB9); Aqim mencairkan (RO6).
  - Siapa pun yang punya **tugas proyek aktif** boleh mengajukan kasbon (KL-10), dari portal karyawan (layar di PH-PORTAL).
- **Sekarang:** `employee-advance.service.ts` menolak pelaku yang sama di tiga tempat (`src/app/finance/services/employee-advance.service.ts:126, 217, 235`, termasuk `verifiedBy === actor` saat setuju); controller hanya `guards: 'erp'` di `/finance` (`src/app/finance/controllers/employee-advance.controller.ts:23`); `settlements/:id/verify` masih langkah tersendiri (`:67`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/app/finance/services/employee-advance.service.ts` | Hapus cek verifikator; setuju langsung dari `submitted`; aturan K1 (pakai helper P7-3) + audit |
| backend | `src/app/finance/controllers/employee-advance.controller.ts` | `verify` dihapus/digabung; rute portal dipisah (lihat PH-PORTAL) |
| backend | `src/app/finance/contracts/employee-advance.contract.ts` | Status settlement tanpa `verified` (dicek saat desain) |
| backend | `src/app/finance/errors/advance.errors.ts` | `AdvanceSameActorError` disesuaikan K1 |
| web-admin | `components/finance/advances-panel.tsx` | Satu tombol Setujui |
| locale | `packages/locales/src/{en,id}/finance.ts` | Teks |
| test | `test/finance/employee-advances.test.ts` | Satu langkah, K1 Pemilik, pengaju tanpa tugas proyek ditolak |

- **Skema/migrasi:** mungkin (CHECK status `expense_settlements` bila `verified` dibuang): `docs.dbml` dulu.
- **Test:** di atas.
- **UAT:**
  1. Fahri mengajukan pertanggungjawaban → Aqim sekali Setujui → status disetujui, selisih terhitung.
  2. Kasbon yang dibuat Aqim bisa ia setujui sendiri dan tercatat "disetujui oleh pembuat".
  3. Karyawan tanpa tugas proyek aktif ditolak dengan pesan KL (portal).
- **Bergantung pada:** P7-1, P7-2, P7-3 (helper K1), P7-4 (hak `advance` untuk freelancer).

**Progres:** ✅ Selesai · PR #226 (ERP-0220) di `main`; [`uat/M09-7.md`](uat/M09-7.md) Valid semua (test + DB, lalu UAT browser 2026-12-01); M09-7-F1 (kartu kasbon dipasang kembali di halaman Beban) diperbaiki di `docs/uat-browser-oki-2026-12-01`

- [x] Gate 1/2 dijalankan (grill 30/11 Q1–Q18 lewat opencode question; Gate 1: `docs.dbml` finance + audit dibaca; tanpa DDL, hanya Note)
- [x] Kode + test sesuai "File yang diubah" (ditambah kontrak lintas modul: `ProjectLookupService.hasActiveTask`, `findEmployeeById` + `userId`, aksi audit `expense_settlement.approved`, hak `settlement:verify` dihapus)
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34 (`finance`, `api`, `common`, `admin`)
- [x] Seeder diperbarui dan dijalankan dua kali (A-10): `employee-advance-demo.seeder.ts`, run 2 = 0 baris
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` OK; `role-permission.md` diregenerasi)
- [x] UAT [`uat/M09-7.md`](uat/M09-7.md) Valid semua, perbaikan tertutup (test + DB, browser 2026-12-01; M09-7-F1 ditutup)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #226

**Prompt AI (salin):**

```text
Kerjakan M09-7 Kasbon dan pertanggungjawaban satu langkah.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M09-7 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: src/app/finance/services/employee-advance.service.ts, src/app/finance/controllers/employee-advance.controller.ts, src/app/finance/contracts/employee-advance.contract.ts, src/app/finance/errors/advance.errors.ts, components/finance/advances-panel.tsx, packages/locales/src/{en,id}/finance.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/finance/employee-advances.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M09-7 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M09-7.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M09-8 Write-off langsung ke beban (Tinggi, OB10)

- **Seharusnya:** write-off piutang mendebit **Beban Kerugian Piutang (6-2600)**, bukan cadangan 1-1390 (OB10); laba rugi memuat kerugian.
- **Sekarang:** baris jurnal `bad_debt_allowance` (`src/app/finance/services/receivable-adjustment.service.ts:220`); peran itu dipetakan ke 1-1390 (`src/app/finance/constants/posting-roles.ts:143`); akun 6-2600 sudah ada di seeder (`database/seeders/seed/chart-of-accounts.seeder.ts:168`) tanpa peran posting.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/app/finance/constants/posting-roles.ts` | Peran baru `bad_debt_expense` → `6-2600` |
| backend | `src/app/finance/services/receivable-adjustment.service.ts:220` | Pakai `bad_debt_expense` |
| backend | `database/seeders/seed/chart-of-accounts.seeder.ts` | Aturan posting `'*'` untuk peran baru |
| web-admin | `components/finance/posting-rules-page.tsx`, `lib/finance-api.ts` (daftar peran) | Peran baru tampil |
| locale | `packages/locales/src/{en,id}/finance.ts` | Label peran + teks bantuan peran |
| test | `test/finance/ar-postings.test.ts` | Write-off → 6-2600 debit |

- **Skema/migrasi:** tidak (peran posting = data; cek CHECK di `finance.posting_rules` saat desain).
- **Test:** di atas; seed dua kali.
- **UAT:**
  1. Ajukan dan setujui write-off faktur Rp 1.000.000 → jurnal Beban Kerugian Piutang (D) / Piutang (K).
  2. Laba rugi periode itu memuat beban Rp 1.000.000.
- **Bergantung pada:** — .

**Progres:** ✅ Selesai · PR #216 (ERP-0215) di `main` (`09765317`); [`uat/M09-8.md`](uat/M09-8.md) Valid semua sejak 30/11 (UAT browser)

- [x] Gate 1/2 dijalankan: `docs.dbml` `finance.posting_rules.role` = `text` tanpa CHECK, skema tidak berubah; grill 30/11 (peran lama tetap, seeder saja, hint per peran)
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34 (hint isian Peran + hint per peran di form Aturan Posting)
- [x] Seeder diperbarui dan dijalankan dua kali (A-10): aturan `'*'` `bad_debt_expense → 6-2600` lewat `DEFAULT_POSTING_RULE_CODES`; seed 2 = 0 baris
- [x] Cek otomatis hijau (typecheck, lint, test; skema tidak berubah)
- [x] UAT [`uat/M09-8.md`](uat/M09-8.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #216

**Prompt AI (salin):**

```text
Kerjakan M09-8 Write-off langsung ke beban.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M09-8 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: src/app/finance/constants/posting-roles.ts, src/app/finance/services/receivable-adjustment.service.ts:220, database/seeders/seed/chart-of-accounts.seeder.ts, components/finance/posting-rules-page.tsx, lib/finance-api.ts, packages/locales/src/{en,id}/finance.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/finance/ar-postings.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M09-8 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M09-8.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M09-15 Pindah dana antar kas/bank (Tinggi, KF-K1)

- **Seharusnya:** satu aksi "Pindah dana" (setor tunai, tarik tunai, isi kas kecil) membuat **dua** mutasi (keluar di akun asal, masuk di akun tujuan) dan satu jurnal, dalam satu transaksi; tampil di rekonsiliasi kedua akun.
- **Sekarang:** `postMovement` hanya satu sisi ke akun buku besar (`src/app/finance/services/cash-bank.service.ts:223-310`); `finance.cash_bank_transactions` tanpa kolom pasangan (`drizzle/schemas/finance.schema.ts:746-792`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| skema | `docs/database/docs.dbml` (`drizzle/schemas/finance.schema.ts` tidak berubah) | Dicek saat desain (grill 01/12): `source_type = 'cash_transfer'` + `source_id` (id transfer) bersama di kedua mutasi; hanya catatan kolom/tabel, tanpa migrasi |
| backend | `src/app/finance/contracts/cash-bank.repository.interface.ts`, `src/app/finance/repositories/cash-bank.repository.ts` | Simpan pasangan dalam tx (`sourceType`/`sourceId` di `insertCashBankTransaction`), `lockCashBankAccounts` (`FOR UPDATE`, urut id) |
| backend | `src/app/finance/services/cash-bank.service.ts` | `transfer(input)` |
| backend | `src/app/finance/controllers/ledger.controller.ts` (controller kas/bank yang sebenarnya; bukan `finance-operations.controller.ts`), `src/app/finance/contracts/ledger.contract.ts`, `src/app/finance/errors/ledger.errors.ts` | `POST /finance/cash-banks/transfers` (`cash_bank:create`), `cashBankTransferSchema`, `CashBankTransferSameAccountError`, `CashBankTransferSameLedgerError` |
| web-admin | `components/finance/cash-transfer-dialog.tsx` **(baru)**, `components/finance/cash-bank-page.tsx`, `lib/finance-api.ts` | Tombol + form; kolom Akun + lencana Pindah dana; `postCashBankTransfer` |
| locale | `packages/locales/src/{en,id}/finance.ts`, `packages/locales/src/{en,id}/api.ts` | Teks + teks bantuan; pesan galat |
| seeder | `database/seeders/seed/cash-transfer-demo.seeder.ts` **(baru)**, `database/seeders/index.ts` | Setoran modal ke CASH lalu pindah dana Rp 5.000.000 CASH → BANK-BCA (A-10) |
| dokumen | `docs/architecture/role-permission.md` (generator) | Rute baru |
| test | `test/finance/finance-flows.test.ts` | Saldo kedua akun, satu jurnal |

- **Skema/migrasi:** tidak ada migrasi; `docs.dbml` hanya catatan (grill 01/12).
- **Test:** di atas.
- **UAT:**
  1. Kas & Bank → Pindah dana Rp 5.000.000 dari Kas ke BCA → saldo Kas turun, BCA naik.
  2. Mutasi tampil di kedua akun dengan keterangan yang sama.
- **Bergantung pada:** M09-2.

**Progres:** ✅ Selesai · PR #236 (ERP-0229) di `main`; [`uat/M09-15.md`](uat/M09-15.md) Valid semua (UAT browser 2026-12-01)

- [x] Gate 1/2 dijalankan (grill 01/12, jawaban di [`uat/M09-15.md`](uat/M09-15.md))
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/M09-15.md`](uat/M09-15.md) Valid semua, perbaikan tertutup (test + DB, lalu browser 2026-12-01)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #236

**Prompt AI (salin):**

```text
Kerjakan M09-15 Pindah dana antar kas/bank.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M09-15 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: docs/database/docs.dbml, drizzle/schemas/finance.schema.ts, src/app/finance/contracts/cash-bank.repository.interface.ts, src/app/finance/repositories/cash-bank.repository.ts, src/app/finance/services/cash-bank.service.ts, src/app/finance/controllers/ledger.controller.ts, src/app/finance/contracts/ledger.contract.ts, src/app/finance/errors/ledger.errors.ts, database/seeders/seed/cash-transfer-demo.seeder.ts, components/finance/cash-transfer-dialog.tsx, components/finance/cash-bank-page.tsx, lib/finance-api.ts, packages/locales/src/{en,id}/{finance,api}.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/finance/finance-flows.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M09-15 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M09-15.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M09-16 Batalkan transaksi kas/bank (Tinggi, KF-K2)

- **Seharusnya:** transaksi kas/bank yang salah bisa **dibatalkan dengan alasan**; status `reversed`, jurnal pembalik otomatis, saldo kembali; diaudit.
- **Sekarang:** status `reversed` ada di CHECK (`drizzle/schemas/finance.schema.ts:787-788`) tetapi tidak ada service maupun layar (`cash-bank.service.ts` hanya `postMovement`, `:223`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| skema | `docs.dbml` + `finance.schema.ts` | Kolom `reversal_reason`, `reversed_by`, `reversed_at` bila belum ada (dicek; kolom tidak terlihat di `:746-792`) |
| backend | `src/app/finance/services/cash-bank.service.ts`, `src/app/finance/repositories/cash-bank.repository.ts` | `reverse(id, reason)` + jurnal pembalik lewat `posting.service.ts` |
| backend | controller kas/bank | ~~`POST /finance/cash-bank/transactions/:id/reverse` (`cash_bank:update` atau aksi baru)~~ → `POST /finance/cash-banks/transactions/:id/reverse` dengan aksi baru `cash_bank:reverse` (grill 01/12) |
| web-admin | `components/finance/cash-bank-page.tsx`, `components/finance/reason-dialog.tsx` | Tombol Batalkan + alasan |
| test | `test/finance/finance-flows.test.ts` | Pembalik, saldo, tolak dua kali |

**File tambahan (grill 01/12, README langkah 2):**

| Lapisan | Path | Perubahan |
|---|---|---|
| skema | `database/migrations/20261201034210_erp0230_cash_bank_reversal/` | 3 kolom + CHECK alasan wajib bila `reversed` |
| backend | `contracts/cash-bank.repository.interface.ts`, `contracts/ledger.contract.ts`, `errors/ledger.errors.ts` | Metode repository baru, `cashBankReversalSchema`, 6 galat |
| backend | `controllers/ledger.controller.ts`, `controllers/finance-operations.controller.ts` | Semua rute kas/bank pindah ke `/finance/cash-banks/{accounts,transactions}` tanpa alias (Q14/Q17) + rute pembatalan |
| backend | `services/manual-journal.service.ts` | Layar Jurnal menolak membalik jurnal `cb:` dan `cbt:` (Q15, Q19) |
| backend | `services/cash-bank.service.ts`, `repositories/cash-bank.repository.ts` | Pindah dana (M09-15) dibatalkan sebagai satu pasangan (Q19, setelah sinkron dengan `main`) |
| bersama (K11) | `packages/common/src/authorization/erp-permissions.ts`; `drizzle/schemas/audit.schema.ts`, `app/audit/contracts/audit.repository.interface.ts` | Aksi `cash_bank:reverse` (Pemilik, Keuangan); aksi audit `cash_bank_transaction.reversed` |
| web-admin | `lib/finance-api.ts`, `lib/dashboard-api.ts`, `components/sidebar/nav-config.ts`, `routes/_authed/admin/audit/index.tsx` | Rute baru, `reverseCashBankTransaction`, keterangan menu, aksi audit |
| locale | `packages/locales` `finance`, `nav`, `admin`, `api` (en/id), `locale-parity.test.ts` | Teks layar dan bantuan RF-28–RF-34 |
| seeder | `database/seeders/seed/cash-bank-reversal-demo.seeder.ts`, `database/seeders/index.ts` | `SEED-M0916-01` Diposting, `SEED-M0916-02` Dibatalkan |
| test | `test/authorization/dashboard-aggregates.test.ts` | Rute ringkasan kas baru |
| docs | `docs/architecture/role-permission.md` | Dibuat ulang (853 rute setelah sinkron) |

- **Skema/migrasi:** ya bila kolom alasan ditambah; `docs.dbml` dulu.
- **Test:** di atas.
- **UAT:**
  1. Batalkan mutasi salah → wajib isi alasan → status Dibatalkan, saldo kembali.
  2. Transaksi dari pembayaran/kuitansi tidak bisa dibatalkan di sini (diarahkan ke sumbernya; dicek saat desain).
- **Bergantung pada:** P7-1.

**Progres:** ✅ Selesai · PR #237 (ERP-0230) di `main`; [`uat/M09-16.md`](uat/M09-16.md) Valid semua (UAT browser 2026-12-01); M09-16-F1 (kolom Kode tabel Mutasi) diperbaiki di `docs/uat-browser-oki-2026-12-01`

- [x] Gate 1/2 dijalankan (grill 01/12, 18 pertanyaan; jawaban di `catatan-progres.md` dan `uat/M09-16.md`)
- [x] Kode + test sesuai "File yang diubah" (+ file tambahan di atas)
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34 (RF-33 tidak disentuh)
- [x] Seeder diperbarui dan dijalankan dua kali (A-10): 2/1 lalu 0/0 di database buangan
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` OK)
- [x] UAT [`uat/M09-16.md`](uat/M09-16.md) Valid semua, perbaikan tertutup (browser 2026-12-01; M09-16-F1 ditutup)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #237

**Prompt AI (salin):**

```text
Kerjakan M09-16 Batalkan transaksi kas/bank.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M09-16 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: docs.dbml, finance.schema.ts, src/app/finance/services/cash-bank.service.ts, src/app/finance/repositories/cash-bank.repository.ts, components/finance/cash-bank-page.tsx, components/finance/reason-dialog.tsx.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/finance/finance-flows.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M09-16 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M09-16.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M09-17 + M10-13 PPh 23 dipotong pelanggan (Tinggi, KF-K3, KF-T3)

- **Seharusnya:**
  - Kuitansi faktur menerima **potongan PPh 23** oleh pelanggan; faktur tertutup penuh (B-33, Dafrin, di `sale`).
  - Posting: Kas (D) + **PPh 23 Dibayar Dimuka 1-1820** (D) / Piutang (K).
  - Bupot dari pelanggan tercatat di `tax` sebagai **kredit pajak** (M10-13).
- **Sekarang:** `sale.receipts` tanpa kolom potongan (`drizzle/schemas/sale.schema.ts:820-874`); akun 1-1820 ada (`chart-of-accounts.seeder.ts:99`) tanpa peran posting (`posting-roles.ts:105-147`); `tax.withholding_tax_records` tanpa arah (dipotong oleh kita vs dari kita) (`drizzle/schemas/tax.schema.ts:207-254`).
- **File yang diubah (bagian Oki):**

| Lapisan | Path | Perubahan |
|---|---|---|
| skema | `docs.dbml` + `drizzle/schemas/tax.schema.ts` | Kolom arah (mis. `direction`: `withheld_by_us`/`withheld_from_us`) + CHECK (dicek saat desain) |
| backend | `src/app/finance/constants/posting-roles.ts` | Peran `wht_prepaid` → `1-1820` |
| backend | `src/app/sale/services/receipt-ledger.service.ts` (posting kuitansi, milik Dafrin; Oki meninjau) + `src/app/finance/services/posting.service.ts` | Baris PPh 23 dibayar dimuka |
| backend | `src/app/tax/services/exported-tax.service.ts`, `src/app/tax/services/tax.service.ts` | Kontrak `recordCustomerWithholding` dipanggil `sale` |
| web-admin | `components/tax/withholding-list.tsx` | Saringan arah, kolom pelanggan |
| locale | `packages/locales/src/{en,id}/tax.ts`, `finance.ts` | Teks |
| test | `test/finance/ar-postings.test.ts`, `test/tax/tax.service.test.ts` | Jurnal + bupot tercatat |
| docs | `docs/database/logical-references.md` (generator) | Bila ada referensi baru |

**File tambahan (grill 03/12, jawaban di `uat/M09-17.md`):**

| Lapisan | Path | Perubahan |
|---|---|---|
| skema | migrasi `20261202174150_erp0258_withholding_direction` | `direction` + index arah + unique parsial satu bupot pelanggan per kwitansi + CHECK arah dan CHECK baris pelanggan (tidak `paid`, `not_exported`) |
| backend | `src/app/tax/contracts/tax.contract.ts`, `tax.repository.interface.ts`, `repositories/tax.repository.ts`, `errors/tax.errors.ts`, `utils/tax-math.ts` (`baseFromTaxMinor`), `services/coretax-export.service.ts` | Saringan arah, no. bukti potong di patch, ekspor hanya `withheld_by_us`, galat jumlah terkunci / tidak diekspor |
| web-admin | `components/tax/withholding-edit-dialog.tsx`, `lib/tax-api.ts` | Dialog Ubah baris pelanggan (DPP, no. bukti potong; jumlah terkunci) |
| locale | `packages/locales/src/{en,id}/api.ts`, `locale-dead-keys.test.ts` | Pesan galat, prefiks dinamis |
| seeder | `database/seeders/seed/tax.seeder.ts`, `database/seeders/index.ts` | `seedCustomerWithholdingCredits`: demo `SEED-WHT-CRED-001` + backfill |
| docs | `docs/database/module-ownership.md`, `3-rancangan/skema-database/tax.md` | Kontrak `recordCustomerWithholding`, arah |

`finance/constants/posting-roles.ts` dan `finance/services/posting.service.ts` ditinjau tanpa perubahan (peran `wht_prepaid` → 1-1820 dan baris jurnal sudah dari B-33). `finance.ts` (locale) tidak perlu diubah. `logical-references.md`: generator dijalankan, tanpa referensi baru.

- **Skema/migrasi:** ya (`tax`, dan `sale` oleh Dafrin); `docs.dbml` dulu.
- **Test:** di atas.
- **UAT:**
  1. Faktur Rp 10.000.000 jasa → kuitansi Rp 9.800.000 + PPh 23 Rp 200.000 → faktur lunas.
  2. Jurnal memuat PPh 23 Dibayar Dimuka Rp 200.000.
  3. Pemotongan PPh → saringan "dari pelanggan" menampilkan bupotnya.
- **Bergantung pada:** B-33 (Dafrin, kuitansi). Terkait M10-11.

**Progres:** ✅ Selesai · #270 (ERP-0258) masuk ke `main` lewat #268; [`uat/M09-17.md`](uat/M09-17.md) Valid semua 3/12 (UAT browser + seed di database dev lokal)

- [x] Gate 1/2 dijalankan (grill 03/12; jawaban di `uat/M09-17.md`)
- [x] Kode + test sesuai "File yang diubah" (dan file tambahan)
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10): database dev lokal 3/12 (demo 1, lalu 0)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` OK)
- [x] UAT [`uat/M09-17.md`](uat/M09-17.md) Valid semua, perbaikan tertutup (browser 3/12, tanpa temuan)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #270 (ke branch #268), #268

**Prompt AI (salin):**

```text
Kerjakan M09-17 + M10-13 PPh 23 dipotong pelanggan.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M09-17 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: docs.dbml, drizzle/schemas/tax.schema.ts, src/app/finance/constants/posting-roles.ts, src/app/sale/services/receipt-ledger.service.ts, src/app/finance/services/posting.service.ts, src/app/tax/services/exported-tax.service.ts, src/app/tax/services/tax.service.ts, components/tax/withholding-list.tsx, packages/locales/src/{en,id}/tax.ts, finance.ts, docs/database/logical-references.md.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/finance/ar-postings.test.ts, test/tax/tax.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M09-17 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M09-17.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M09-18 Pembayaran upah freelance (Tinggi, KL-4)

- **Seharusnya:**
  - Bella membayar upah freelance dari **rekap B-45** (harian: tarif × hari kerja sah; borongan: nilai per pekerjaan) (KL-4).
  - Dicatat sebagai **biaya proyek**, bukan slip gaji; status bayar terlihat di rekap dan di portal "Rekap upah" (PK-10).
- **Sekarang:** `payment.payment_allocations.payable_type` hanya `sale_invoice`, `supplier_bill`, `employee_advance`, `expense_claim`, `expense_settlement`, `employee_salary_record` (`drizzle/schemas/payment.schema.ts:95-102`); rekap freelance belum ada (B-45).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| skema | `docs.dbml` + `drizzle/schemas/payment.schema.ts` | `PAYABLE_TYPES` + `freelance_wage` (CHECK `payment_allocations_payable_type_check`) |
| backend | `src/app/payment/services/payment.service.ts` | Validasi payable lewat kontrak HR (B-45) |
| backend | `src/app/finance/constants/posting-roles.ts`, `src/app/finance/services/posting.service.ts` | Biaya proyek tenaga kerja (akun dicek dengan Bella) |
| web-admin | `components/finance/freelance-wage-payment-dialog.tsx` **(baru)**; layar rekap milik B-45 | Tombol Bayar dari rekap |
| locale | `packages/locales/src/{en,id}/finance.ts` | Teks |
| test | `test/unit/payment-gateway.test.ts` atau `test/finance/expense-flows.test.ts` | Bayar rekap → biaya proyek bertambah |
| tambahan (dikerjakan 01/12, grill Q1–Q14 di `uat/M09-18.md`) | skema: `docs.dbml` + `human-resource.schema.ts` (`freelance_wages`, `freelance_wage_days`), `project.schema.ts` (`costs.category` + `labor`, `MANUAL_COST_CATEGORIES`), migrasi `20261201045644_erp0231_freelance_wage`; `docs/database/module-ownership.md`, `data-dictionary.md`, `integrity-and-consistency.md`, `logical-references.md` (generator) | Upah freelance tersimpan di HR; kategori biaya `labor` |
| tambahan | HR: `contracts/freelance-wage.contract.ts`, `repositories/freelance-wage.repository.ts`, `services/freelance-wage.service.ts`, `services/exported-freelance-wage.service.ts`, `services/freelance-pay.service.ts` (hari dibayar, sisa, daftar upah), `controllers/freelance-pay.controller.ts` (`POST/GET /wages`, `POST /wages/:id/void`, `payment:execute`), `controllers/employee-portal.controller.ts` (`GET /me/freelance-wages`), `errors/hr.errors.ts`, `constants/di.ts`, `container.ts` | Alur bayar/batalkan diorkestrasi HR |
| tambahan | finance: `services/freelance-wage-ledger.service.ts` (akrual + pembalikan), `constants/di.ts`, `container.ts`, `contracts/ledger-settlement.port.ts` + `services/ledger-settlement.port.service.ts` (lawan kas `freelance_wage_payable`), `services/month-end-close.service.ts` (void pembayaran upah ditolak); `posting.service.ts` tidak diubah (`postBusinessEvent` + `reverse` sudah cukup) | Akun 5-1500 / 2-1610 usulan, dicek Bella |
| tambahan | payment: `contracts/payment.service.interface.ts` (`payNow`, `reverseFreelanceWagePayment`) | Bayar satu klik dan pembalikan di transaksi HR |
| tambahan | project (modul Dafrin, ditinjau di PR): `services/project-lookup.service.ts` (`recordLaborCosts`, `voidLaborCosts`), `repositories/project.repository.ts` + interface (`voidLaborCostsByJournal`), `services/project.service.ts` (void `labor` ditolak), `contracts/project.contract.ts`, `errors/project.errors.ts` | Biaya proyek dari upah |
| tambahan | shared: `packages/common/src/money/index.ts` (`times`, `splitEvenly` lewat dinero) + `test/money.test.ts` | ADR-0032: hitungan uang lewat modul uang |
| tambahan | web-admin: `routes/_authed/hr/freelance-pay/index.tsx` (tombol Bayar/Batalkan, kolom Hari dibayar/Belum dibayar, Cara pakai), `lib/hr-records-api.ts`, `lib/finance-api.ts` (peran/event posting), `lib/project-api.ts`, `components/projects/project-costs-card.tsx`; portal `apps/web-employee`: `routes/_authed.wages.tsx`, `lib/portal-api.ts`, `lib/labels.ts`, `components/sidebar/portal-nav.ts`, `components/layout/build-crumbs.ts`, `routeTree.gen.ts` | Layar |
| tambahan | locale `api`, `hr`, `projects`, `employee`, `nav` (en/id); `locale-dead-keys.test.ts` (prefix dinamis) | Teks + teks bantuan RF-28–RF-34 |
| tambahan | seeder `chart-of-accounts.seeder.ts` (5-1500, 2-1610), `freelance-wage-demo.seeder.ts` (baru), `seeders/index.ts`; test `test/finance/freelance-wage.test.ts` (baru), `test/unit/project.service.test.ts`; `docs/architecture/role-permission.md` (generator) | A-10, A-6 |

- **Skema/migrasi:** ya (`payment` CHECK, dua tabel HR, `project.costs` CHECK); `docs.dbml` dulu.
- **Test:** di atas.
- **UAT:**
  1. Rekap upah Ade (harian, 5 hari sah) → Bella Bayar → status Dibayar.
  2. Detail proyek → Biaya bertambah sebesar upah.
  3. Ade melihat status Dibayar di portal Rekap upah.
- **Bergantung pada:** B-45 (Dafrin: data tarif + rekap), M09-3 (pola pembayaran).

**Progres:** ✅ Selesai · PR #238 (ERP-0231) di `main`; [`uat/M09-18.md`](uat/M09-18.md) Valid semua (test + DB; browser 2026-12-01 langkah 1, 2, 4–7; portal Ade langkah 3 belum dilihat di browser karena Ade tanpa login)

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul" (grill lewat opencode question, jawaban di `uat/M09-18.md`)
- [x] Kode + test sesuai "File yang diubah" (daftar diperluas di baris "tambahan")
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10) di database sekali pakai (run 2: 0 baris)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/M09-18.md`](uat/M09-18.md) Valid semua, perbaikan tertutup (test + DB, browser 2026-12-01 kecuali portal langkah 3)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #238

**Prompt AI (salin):**

```text
Kerjakan M09-18 Pembayaran upah freelance.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M09-18 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: docs.dbml, drizzle/schemas/payment.schema.ts, src/app/payment/services/payment.service.ts, src/app/finance/constants/posting-roles.ts, src/app/finance/services/posting.service.ts, components/finance/freelance-wage-payment-dialog.tsx, packages/locales/src/{en,id}/finance.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/unit/payment-gateway.test.ts, test/finance/expense-flows.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M09-18 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M09-18.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M09-19 Biaya perjalanan: kasbon, nota, klaim, batas (Tinggi, BP-1–BP-6)

- **Seharusnya:**
  - Portal: kasbon perjalanan, pertanggungjawaban **per baris dengan foto nota**, klaim penggantian pakai uang sendiri (BP-1, BP-3).
  - Pengaturan → Perjalanan (Pemilik): uang makan dalam/luar kota, batas hotel per malam, batas per kategori (BP-2, BP-4).
  - Melebihi batas boleh diajukan dengan **alasan** + peringatan untuk Aqim (BP-4); disetujui Aqim, dibayar Bella (BP-6).
  - Kategori makan dan tiket; semua masuk biaya proyek (BP-5; kategori proyek oleh Dafrin B-48).
- **Sekarang:** `finance.expense_settlement_items` sudah punya `category_code` dan `receipt_document_id` (`drizzle/schemas/finance.schema.ts:1278-1318`); kategori biaya proyek dibatasi `material, transport, accommodation, subcontract, other` (`drizzle/schemas/project.schema.ts:381`); klaim karyawan dari portal belum ada (KF-K10).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| skema | `docs.dbml` + `drizzle/schemas/finance.schema.ts` | Pengaturan perjalanan (kolom di `finance.finance_settings` `:1473` atau tabel baru; dicek saat desain); `over_limit_reason` di baris settlement |
| backend | `src/app/finance/services/employee-advance.service.ts`, `src/app/finance/services/expense-claim.service.ts` | Batas + alasan, klaim dari portal |
| backend | `src/app/finance/controllers/employee-portal-finance.controller.ts` **(baru)** | `guards: 'employee-portal'`, prefix `/finance/me` (ajukan kasbon, settlement, klaim, unggah nota lewat `document`) |
| backend | `src/app/finance/controllers/finance-setup.controller.ts` | Pengaturan perjalanan |
| web-admin | `routes/_authed/settings/` halaman Perjalanan **(baru)** | Form pengaturan |
| portal | `routes/_authed.advances.tsx` **(baru)**, `routes/_authed.claims.tsx` **(baru)**, `lib/finance-portal-api.ts` **(baru)** | Layar portal |
| locale | `packages/locales/src/{en,id}/employee.ts`, `finance.ts`, `settings.ts` | Teks |
| test | `test/finance/employee-advances.test.ts`, `test/finance/expense-flows.test.ts` | Batas, alasan wajib, biaya proyek |
| **ditambah 02/12** skema | `drizzle/schemas/project.schema.ts`, migrasi `20261201180555_erp0246_travel_expenses` | `project.costs.source_type`, sumber dana `employee_advance` (perlu ditinjau Dafrin) |
| **ditambah 02/12** backend finance | `contracts/travel-setting.contract.ts`, `repositories/travel-setting.repository.ts`, `services/travel-setting.service.ts`, `errors/travel.errors.ts`, `utils/travel-limit.util.ts`, `utils/receipt-file.util.ts`, `utils/travel-form.util.ts` **(baru)**; `contracts/employee-advance.contract.ts`, `contracts/expense-claim.repository.interface.ts`, `services/exported-finance.service.ts`, `constants/di.ts`, `container.ts` | Batas, nota, akun dari aturan `project_cogs`, `travelMealAllowance` untuk B-48 |
| **ditambah 02/12** backend project | `services/project-lookup.service.ts`, `services/project.service.ts`, `repositories/project.repository.ts`, `contracts/project.repository.interface.ts`, `errors/project.errors.ts` | `hasTaskInProject`, `recordTravelCosts`, tolak batal biaya dari Keuangan |
| **ditambah 02/12** bersama | `packages/common/src/authorization/erp-permissions.ts` | Izin `travel_setting:read/update` |
| **ditambah 02/12** seeder | `database/seeders/seed/travel-expense-demo.seeder.ts` **(baru)**, `database/seeders/index.ts` | Pengaturan, batas, klaim contoh |
| **ditambah 02/12** web-admin | `components/finance/advances-panel.tsx`, `expense-detail.tsx`, `expense-list.tsx`, `travel-line-info.tsx` **(baru)**, `travel-over-limit.ts` **(baru)**, `components/projects/project-costs-card.tsx`, `lib/finance-api.ts`, `lib/project-api.ts`, `sidebar/nav-config.ts`, `layout/build-crumbs.ts`, `routeTree.gen.ts` | Peringatan melebihi batas, biaya proyek dari Keuangan, menu |
| **ditambah 02/12** portal | `lib/travel-limits.ts`, `lib/travel-lines.ts`, `components/travel/*` **(baru)**, `sidebar/portal-nav.ts`, `layout/build-crumbs.ts`, `routeTree.gen.ts`, `test/unit/travel-limits.test.ts`, `test/unit/portal-menu.test.ts` | Form baris, menu Klaim |
| **ditambah 02/12** locale/test | `nav.ts`, `api.ts`, `projects.ts`, `locale-dead-keys.test.ts`; `test/unit/project.service.test.ts` | Teks, prefix kunci dinamis |

- **Keputusan grill 02/12 (Oki, lewat opencode question):** pengaturan di tabel bertipe `finance.travel_settings`; satu batas per kategori di `finance.travel_limits` (`per_line`/`per_day`/`per_night`, hotel per malam × jumlah malam; per hari = jumlah baris satu kategori pada tanggal yang sama dalam satu dokumen); baris menyimpan `is_over_limit`, salinan `limit_amount` dan alasan (min. 10 karakter); karyawan memilih kategori perjalanan, akun dari aturan posting `project_cogs` per kategori (bawaan 5-1200); nota lewat object storage, wajib kecuali makan; makan/konsumsi boleh; biaya proyek lewat `recordTravelCosts` saat disetujui, tidak bisa dibatalkan dari proyek; proyek di header wajib, klaim hanya untuk proyek tempat karyawan punya tugas; diajukan satu langkah; ubah pengaturan Pemilik, baca Keuangan; form ERP lama tetap; `travelMealAllowance` untuk B-48; kasbon = `employee_advance`. Rincian di [`uat/M09-19.md`](uat/M09-19.md).
- **Skema/migrasi:** ya; `docs.dbml` dulu.
- **Test:** di atas.
- **UAT:**
  1. Aqim mengisi batas hotel Rp 400.000/malam.
  2. Fahri di portal menambah baris hotel Rp 500.000 + foto nota → muncul peringatan, wajib alasan.
  3. Aqim menyetujui; detail proyek → Biaya memuat hotel per orang.
- **Bergantung pada:** M09-7, PH-PORTAL (kasbon portal), B-48 (Dafrin: kategori + uang makan dari check-in).

**Progres:** ✅ Selesai · PR #255 (ERP-0246) di `main`; [`uat/M09-19.md`](uat/M09-19.md) Valid semua (service nyata + test, lalu UAT browser 2026-12-03 di web-admin dan portal karyawan)

- [x] Gate 1/2 dijalankan (grill 02/12 lewat opencode question)
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` OK)
- [x] UAT [`uat/M09-19.md`](uat/M09-19.md) Valid semua, perbaikan tertutup (layar langkah 1, 2, 3, 5, 6 di browser 2026-12-03)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #255

---

**Prompt AI (salin):**

```text
Kerjakan M09-19 Biaya perjalanan: kasbon, nota, klaim, batas.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M09-19 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: docs.dbml, drizzle/schemas/finance.schema.ts, src/app/finance/services/employee-advance.service.ts, src/app/finance/services/expense-claim.service.ts, src/app/finance/controllers/employee-portal-finance.controller.ts, src/app/finance/controllers/finance-setup.controller.ts, routes/_authed/settings/, routes/_authed.advances.tsx, routes/_authed.claims.tsx, lib/finance-portal-api.ts, packages/locales/src/{en,id}/employee.ts, finance.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/finance/employee-advances.test.ts, test/finance/expense-flows.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M09-19 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M09-19.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

## M10 Pajak

### M10-1 Jenis pajak memakai kosakata server (Tinggi, OC1)

- **Seharusnya:** form jenis pajak memakai pilihan `ppn`, `pph`, `ppn_input`, `ppn_output`, `other` (OC1 a); ada aksi **Ubah** jenis pajak.
- **Sekarang (sebelum M10-1):** form mengirim `taxType: 'vat'` (ternyata di `components/tax/tax-type-dialog.tsx:31`, bukan `tax-type-list.tsx`); server hanya menerima `TAX_TYPE_KINDS` (`drizzle/schemas/tax.schema.ts:34-40`); `updateTaxType` sudah ada di service dan di `lib/tax-api.ts:95`, tetapi `PATCH /taxes/:id` hanya menerima nama, aktif, dan berlaku hingga, sehingga UAT 2 "ubah tarif" tidak bisa jalan.
- **Keputusan grill 30/11 (Oki):** tarif, dasar, dan "termasuk pajak" hanya bisa diubah selama baris **belum berlaku** (`effective_from` > hari ini, Asia/Jakarta) **dan** belum dirujuk catatan pajak, pemotongan, `sale.receipts` atau `payment.payments` (baris belum dihapus, status apa pun); bila terkunci → 409 `accounting.taxTypeLocked`, tarif baru = baris baru. Kode, jenis, dan berlaku mulai tidak bisa diubah. Hapus ditolak hanya bila dirujuk (lintas modul). List membawa `inUse`. Form memuat semua isian kontrak; keterangan menu untuk enam sub-menu Pajak.
- **File yang diubah** (diperluas di PR yang sama sesuai keputusan di atas):

| Lapisan | Path | Perubahan |
|---|---|---|
| backend tax | `src/app/tax/contracts/tax.contract.ts`, `contracts/tax.repository.interface.ts`, `services/tax.service.ts`, `repositories/tax.repository.ts`, `errors/tax.errors.ts`, `controllers/tax.controller.ts` | `taxTypeUpdateSchema` ketat (+`rate`, `baseType`, `isInclusive`); `TaxTypeLockedError`; `countUsage` batch; `inUse` di list; hapus memakai pemakaian lintas modul |
| backend sale | `src/app/sale/contracts/{exported-invoice.contract,invoice.repository.interface}.ts`, `services/exported-invoice.service.ts`, `repositories/invoice.repository.ts` | `countReceiptsByWithholdingTaxIds` |
| backend payment | `src/app/payment/contracts/{payment-ledger.gateway.interface,payment.repository.interface}.ts`, `services/exported-payment.service.ts`, `repositories/payment.repository.ts` | `countByWithholdingTaxIds` |
| web-admin | `components/tax/tax-type-dialog.tsx`, `components/tax/tax-type-form.ts` **(baru)**, `components/tax/tax-type-list.tsx` | Dialog Tambah/Ubah, Select jenis dari kosakata server, isian terkunci, kolom Jenis, aksi Ubah, (i) kolom, legenda, keadaan kosong |
| web-admin | `lib/tax-api.ts` | `TAX_TYPE_KINDS`, `TAX_BASE_TYPES`, `inUse`, tipe body create/patch |
| web-admin | `components/sidebar/{sidebar-item.ts,nav-config.ts,sidebar-section.tsx}` | `hintKey` (RF-28) untuk sub-menu Pajak |
| locale | `packages/locales/src/{en,id}/{tax,nav,api}.ts`, `locale-dead-keys.test.ts` | Label jenis/dasar, teks bantuan, keterangan menu, galat terkunci |
| seeder | `database/seeders/seed/tax.seeder.ts` | `PPN_IN` (ppn_input 11%) |
| test | `test/authorization/tax-authorization.test.ts`, `test/tax/tax.service.test.ts`, `test/unit/payment-gateway.test.ts` (double), web-admin `test/tax-type-list.test.tsx` **(baru)**, `test/unit/tax-type-form.test.ts` **(baru)** | Buat `pph` berhasil, `vat` ditolak, kunci tarif, `inUse`, hapus |
| docs | `docs/database/module-ownership.md` | Dua metode kontrak + aturan kunci |

- **Skema/migrasi:** tidak (`docs.dbml` tetap; `validate-dbml` OK).
- **Test:** di atas.
- **UAT:**
  1. Pajak → Jenis pajak → Tambah "PPh 23" jenis PPh 2% → tersimpan. Pakai kode `PPH23-UAT` dan berlaku mulai **besok**: seed sudah punya `PPH23` mulai 2026-01-01 tanpa akhir, jadi kode `PPH23` akan ditolak karena tumpang tindih.
  2. Ubah tarifnya → tersimpan (baris belum berlaku dan belum dipakai). Baris yang sudah berlaku menolak ubah tarif.
- **Bergantung pada:** — .

**Progres:** ✅ Selesai · PR #225 (ERP-0219) di `main`; [`uat/M10-1.md`](uat/M10-1.md) Valid semua (UAT browser 2026-12-01); M10-1-F1 (galat pajak mengikuti bahasa antarmuka) diperbaiki di `docs/uat-browser-oki-2026-12-01`

- [x] Gate 1/2 dijalankan (grill 30/11; `module-ownership.md` diperbarui, `docs.dbml` tidak berubah)
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-31 (menu, kolom, legenda, keadaan kosong, isian)
- [x] Seeder diperbarui dan dijalankan dua kali (A-10) — `ims_erp_scratch_m101`, seed kedua 0 baris
- [x] Cek otomatis hijau (typecheck backend + web-admin, lint 0 error, test; `validate-dbml` OK)
- [x] UAT [`uat/M10-1.md`](uat/M10-1.md) Valid semua, perbaikan tertutup (browser 2026-12-01; M10-1-F1 ditutup)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #225

**Prompt AI (salin):**

```text
Kerjakan M10-1 Jenis pajak memakai kosakata server.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M10-1 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: components/tax/tax-type-list.tsx, lib/tax-api.ts, packages/locales/src/{en,id}/tax.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/authorization/tax-authorization.test.ts, test/tax/tax.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M10-1 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M10-1.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M10-2 Hitung ulang catatan pajak draf (Tinggi, OC2)

- **Seharusnya:** saat DPP catatan draf diubah, **service** menghitung ulang pajak = DPP × tarif (half-up rupiah) (OC2 a).
- **Sekarang:** `updateDraftTaxRecord` meneruskan patch apa adanya ke repository (`src/app/tax/services/tax.service.ts:293-303`); dialog hanya mengirim dasar (`components/tax/tax-record-edit-dialog.tsx:46`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/app/tax/services/tax.service.ts` | Ambil tarif (`resolveRate` `:199`), hitung via `src/app/tax/utils/tax-math.ts` |
| web-admin | `components/tax/tax-record-edit-dialog.tsx` | Tampilkan pajak hasil hitung (pratinjau `previewTax` `:215`) |
| locale | `packages/locales/src/{en,id}/tax.ts` | Teks bantuan DPP dan pajak hitung (RF-31) |
| seeder | `database/seeders/seed/tax.seeder.ts` | Catatan draf PPN 2026-11 DPP Rp 10.000.000 (A-10) |
| test | `test/tax/tax.service.test.ts`, `test/tax/tax-math.test.ts` | DPP berubah → pajak berubah |

- **Skema/migrasi:** tidak.
- **Test:** di atas.
- **UAT:** ubah DPP draf dari 10.000.000 ke 12.000.000 (PPN 11%) → pajak menjadi 1.320.000 setelah simpan.
- **Bergantung pada:** M10-1.

**Progres:** ✅ Selesai · PR #253 (ERP-0245) di `main`; [`uat/M10-2.md`](uat/M10-2.md) Valid semua (test + DB, lalu UAT browser 2026-12-03 langkah 2 dan 6)

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul" (tidak menyentuh skema/modul; grill 01/12 Q1–Q10 di `uat/M10-2.md`)
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34 (form ubah)
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/M10-2.md`](uat/M10-2.md) Valid semua, perbaikan tertutup (langkah 2 dan 6 di browser 2026-12-03)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #253

**Prompt AI (salin):**

```text
Kerjakan M10-2 Hitung ulang catatan pajak draf.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M10-2 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: src/app/tax/services/tax.service.ts, components/tax/tax-record-edit-dialog.tsx.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/tax/tax.service.test.ts, test/tax/tax-math.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M10-2 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M10-2.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M10-3 Masa Bupot otomatis (Tinggi, OC3)

- **Seharusnya:** masa (tahun/bulan) pemotongan diisi otomatis dari tanggal transaksi (Asia/Jakarta), bisa dikoreksi manual (OC3 a + b).
- **Sekarang:** form tidak mengirim periode (`components/tax/withholding-list.tsx:90-96`); kolom `period_year/period_month` ada (`drizzle/schemas/tax.schema.ts:207-230`) dan ekspor XML menyaring per periode (`src/app/tax/repositories/tax.repository.ts:475-488`).
- **Keputusan grill 01/12:** form punya isian Tanggal transaksi wajib (bawaan hari ini, Asia/Jakarta); masa ikut tanggal sampai pengguna mengubahnya. Server: masa kosong → dari `transactionDate`; tanggal juga kosong → bulan sekarang Asia/Jakarta (`transactionDate` tetap null); masa setengah ditolak 400; ubah tanggal tanpa masa → masa diturunkan ulang; masa eksplisit selalu menang, batas tetap 2000–2100 / 1–12. Tanpa backfill; baris lama tanpa masa terisi saat diubah.
- **File yang diubah** (diperluas di PR yang sama sesuai keputusan di atas):

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/app/tax/services/tax.service.ts` (`createWithholding`, `updateWithholding`, `withholdingPeriodOf` **(baru)**) | Isi periode dari `transactionDate` (atau bulan sekarang WIB) bila kosong; turunkan ulang saat tanggal diubah |
| backend | `src/app/tax/contracts/tax.contract.ts`, `contracts/tax.repository.interface.ts`, `repositories/tax.repository.ts` | Patch menerima `periodYear/periodMonth`; masa harus berpasangan (create + patch) |
| web-admin | `components/tax/withholding-list.tsx`, `withholding-edit-dialog.tsx`, `withholding-period.ts` **(baru)** | Isian tanggal + masa (ikut tanggal, bisa diubah), kolom Tanggal transaksi dan Masa Bupot dengan (i), teks bantuan |
| locale | `packages/locales/src/{en,id}/tax.ts` | Label tanggal/masa, teks bantuan RF-30/RF-31 |
| seeder | `database/seeders/seed/tax.seeder.ts` | `SEED-WHT-001` (15/12/2026 → 12/2026), `SEED-WHT-002` (31/01/2026 → 01/2026), `SEED-WHT-003` (02/01/2027, dikoreksi ke 12/2026) |
| test | `test/tax/tax.service.test.ts` | 31 Jan 23.00 WIB → masa Januari; 1 Feb 00.30 WIB → Februari; masa eksplisit menang; update; kontrak masa berpasangan |

- **Skema/migrasi:** tidak (`docs.dbml` tetap; `validate-dbml` OK).
- **Test:** di atas.
- **UAT:** catat pemotongan bertanggal 15/12 tanpa mengisi masa → masa Desember; muncul di ekspor Coretax Desember.
- **Bergantung pada:** — .

**Progres:** ✅ Selesai · PR #254 (ERP-0244) di `main`; [`uat/M10-3.md`](uat/M10-3.md) Valid semua (test + DB, lalu UAT browser 2026-12-03 langkah 1, 3, 4, 6)

- [x] Gate 1/2 dijalankan (grill 01/12; skema tidak berubah, `validate-dbml` OK)
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-30/RF-31 (kolom Masa Bupot, isian tanggal dan masa)
- [x] Seeder diperbarui dan dijalankan dua kali (A-10) — `ims_erp_m10_3_scratch`, seed kedua 0 baris
- [x] Cek otomatis hijau (typecheck backend + web-admin, lint 0 error, test; `validate-dbml` OK)
- [x] UAT [`uat/M10-3.md`](uat/M10-3.md) Valid semua, perbaikan tertutup (langkah 1, 3, 4, 6 di browser 2026-12-03)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #254

**Prompt AI (salin):**

```text
Kerjakan M10-3 Masa Bupot otomatis.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M10-3 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: src/app/tax/services/tax.service.ts, components/tax/withholding-list.tsx, withholding-edit-dialog.tsx.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/tax/tax.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M10-3 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M10-3.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M10-9 Gerbang sebelum lapor (Tinggi sebelum lapor, OC8)

- **Seharusnya:** gerbang D12/D14/D18 ditutup bersama Bella + Pemilik; **uji impor Coretax** sebelum dipakai lapor; potongan PPh saat bayar pemasok lewat M09-3. Tabel TER **tidak** diperlukan sekarang (OC8).
- **Sekarang:** ERP-0016/0138/0140 belum ditutup (`docs/plan/backlog.md`); ekspor ada di `src/app/tax/services/coretax-export.service.ts`, `src/app/tax/utils/coretax-xml.ts`.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/app/tax/utils/coretax-xml.ts`, `tax-csv.ts` | Perbaikan kolom sesuai hasil uji impor (dicek saat uji). **Dikerjakan 02/12:** BPPU ikut kolom templat DJP (`GovTreasurerOpt`, `SP2DNumber`, `Document` per baris), DPP/PPN rupiah bulat (D14); `tax-csv.ts` tidak diubah (D12 menunggu Bella) |
| test | `test/tax/tax-xlsx.test.ts` + test XML **(baru bila perlu)** | Contoh berkas lolos skema. **Baru:** `test/tax/coretax-xml.test.ts` |
| docs | `docs/plan/backlog.md`, `docs/adjustment/catatan-progres.md` | Hasil uji impor |

**File tambahan (grill 02/12, keputusan 4–15):**

| Lapisan | Path | Perubahan |
|---|---|---|
| skema | `docs/database/docs.dbml`, `drizzle/schemas/tax.schema.ts`, migrasi `20261202153425_erp0257_withholding_reference_document` | `tax.withholding_tax_records` + `reference_document_type/number/date` (nullable, CHECK 5 kode DJP) |
| backend | `src/app/tax/contracts/tax.contract.ts`, `tax.repository.interface.ts`, `repositories/tax.repository.ts`, `services/tax.service.ts`, `exported-tax.service.ts`, `coretax-export.service.ts` | Isian dokumen referensi; ekspor jatuh ke PaymentProof + kode + tanggal transaksi |
| backend | `src/app/payment/services/payment.service.ts`, `src/app/payment/utils/withholding-split.ts` (baru) | Satu Bupot per tagihan, DPP tanpa PPN, PPh dibagi rupiah bulat, NPWP pemasok |
| backend | `src/app/finance/contracts/ledger-settlement.port.ts`, `services/ledger-settlement.port.service.ts`, `src/app/supplier/services/exported-supplier.service.ts` | Data tagihan (`TSettlementBill`) dan `findCompanyTaxId` |
| bersama | `packages/common/src/money/index.ts` | `toWholeRupiah` (rupiah bulat half-up) |
| web-admin | `components/tax/withholding-reference-fields.tsx` (baru), `withholding-list.tsx`, `withholding-edit-dialog.tsx`, `coretax-panel.tsx`, `lib/tax-api.ts` | Isian dan kolom dokumen referensi, teks bantuan |
| locale | `packages/locales/src/{en,id}/tax.ts`, `locale-dead-keys.test.ts` | Teks |
| seeder | `database/seeders/seed/supplier-demo.seeder.ts`, `tax.seeder.ts` | NPWP `HIT`/`ZKT`; data Coretax `SEED-WHT-001..003` |
| test | `test/payment/withholding-split.test.ts` (baru), `test/finance/ap-flows.test.ts`, `tax-postings.test.ts`, `test/tax/tax.service.test.ts`, `packages/common/test/money.test.ts` | |

- **Skema/migrasi:** ~~tidak~~ **ya** (grill 02/12 keputusan 8).
- **Test:** di atas.
- **UAT:** Bella mengunggah XML Bupot satu masa ke Coretax (lingkungan uji DJP) tanpa galat.
- **Bergantung pada:** M09-3, M10-3, keputusan Bella.

**Progres:** 🔄 Di `main` lewat #268 (ERP-0257); UAT browser dan seed Valid 3/12 (F3, F4 diperbaiki di `docs/uat-browser-oki-2026-12-03-c`); tersisa langkah 1 (uji impor Coretax) dan 6 (kolom D12) menunggu Bella

- [x] Gate 1/2 dijalankan (grill 02/12, 4 ronde; jawaban di `uat/M10-9.md`)
- [x] Kode + test sesuai "File yang diubah" (dan file tambahan)
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10): database dev lokal 3/12, run kedua 0 baris
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` OK)
- [ ] UAT [`uat/M10-9.md`](uat/M10-9.md) Valid semua, perbaikan tertutup (langkah 2, 3, 4, 5, 7, 8 ✅, F3 dan F4 ditutup 3/12; 1 dan 6 menunggu Bella)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #268

**Prompt AI (salin):**

```text
Kerjakan M10-9 Gerbang sebelum lapor.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M10-9 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: src/app/tax/utils/coretax-xml.ts, tax-csv.ts, docs/plan/backlog.md, docs/adjustment/catatan-progres.md.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/tax/tax-xlsx.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M10-9 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M10-9.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M10-11 Terutang / dibayar / sisa per masa (Tinggi, KF-T1)

- **Seharusnya:** per masa dan jenis pajak tampil **terutang, dibayar, sisa**; setor pajak di Keuangan tersambung ke catatan pajak dan pemotongan (status bayar otomatis).
- **Sekarang:** setor pajak hanya di Keuangan (`src/app/finance/services/tax-ledger.service.ts:137` `payLiability`; layar `components/finance/tax-payment-dialog.tsx`); `filing_status` catatan pajak hanya `draft/verified/filed/corrected` (`drizzle/schemas/tax.schema.ts:168-169`); status `paid` pemotongan diubah manual (`tax.service.ts:44-49`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| skema | `docs.dbml` + `drizzle/schemas/tax.schema.ts` | Penanda bayar per catatan/masa (mis. `paid_amount`, `payment_reference`) atau tabel setoran (dicek saat desain) |
| backend | `src/app/tax/services/exported-tax.service.ts` | Kontrak `markPaid(period, taxType, amount, ref)` |
| backend | `src/app/finance/services/tax-ledger.service.ts` | Panggil kontrak tax setelah posting setoran |
| backend | `src/app/tax/services/tax.service.ts` (`recap` `:383`) | Kolom terutang/dibayar/sisa |
| web-admin | `components/tax/tax-recap.tsx` | Tabel per masa |
| locale | `packages/locales/src/{en,id}/tax.ts` | Teks |
| test | `test/finance/tax-postings.test.ts`, `test/tax/tax.service.test.ts` | Setor → sisa nol |

**File tambahan (grill 03/12, keputusan 2–10):** skema = tabel baru `tax.tax_payments` (bukan kolom di catatan), migrasi `20261203063929_erp0259_tax_payments`.

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/app/tax/contracts/tax.repository.interface.ts`, `repositories/tax.repository.ts`, `errors/tax.errors.ts` | Kunci catatan, Σ setoran, sisipkan/batalkan setoran, pindahkan status pemotongan per masa; `recapForPeriod` + kode/jenis pajak; galat setoran |
| backend | `src/app/finance/services/cash-bank.service.ts` | `reverseInTx` (pembatalan M09-16 di dalam transaksi pemanggil, sumber `tax_payment` diizinkan) |
| backend | `src/app/finance/controllers/receivables.controller.ts` | `POST /finance/tax/payments` memakai `taxRecordId`; baru `POST /finance/tax/payments/:id/reverse` (`cash_bank:reverse`) |
| web-admin | `components/finance/tax-payment-dialog.tsx`, `lib/finance-api.ts`, `lib/tax-api.ts` | Dialog Setor: masa + catatan bersisa; `reverseTaxPayment`; tipe rekap |
| locale | `packages/locales/src/{en,id}/{finance,api}.ts`, `locale-dead-keys.test.ts` | Teks dialog, galat, prefix dinamis |
| seeder | `database/seeders/seed/tax-payment-demo.seeder.ts` (baru), `database/seeders/index.ts` | PPh 23 Nov 2026 Rp 600.000 belum disetor + PPN Okt 2026 lunas |
| test | `test/finance/finance-flows.test.ts` | `reverseInTx` sumber sendiri |
| docs | `docs.dbml`, `module-ownership.md`, `role-permission.md` (dibuat ulang), `AGENTS.md` (228 tabel) | |

- **Skema/migrasi:** ~~mungkin~~ **ya**: `tax.tax_payments`; `docs.dbml` dulu, `validate-dbml` OK.
- **Test:** di atas.
- **UAT:**
  1. Rekap pajak November: PPh 23 terutang Rp 600.000, dibayar 0, sisa 600.000.
  2. Keuangan → Setor pajak Rp 600.000 → rekap: dibayar 600.000, sisa 0; pemotongan terkait berstatus Dibayar.
- **Bergantung pada:** M09-17 (kredit PPh 23), M10-3.

**Progres:** ✅ Selesai · #271 (ERP-0259) masuk ke `main` lewat #268; [`uat/M10-11.md`](uat/M10-11.md) Valid semua 3/12 (UAT browser + seed di database dev lokal)

- [x] Gate 1/2 dijalankan (grill 03/12, 4 ronde; jawaban di `uat/M10-11.md`)
- [x] Kode + test sesuai "File yang diubah" (dan file tambahan)
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10): database dev lokal 3/12 (5 baris, lalu 0)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` OK)
- [x] UAT [`uat/M10-11.md`](uat/M10-11.md) Valid semua, perbaikan tertutup (browser 3/12, tanpa temuan)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #271 (ke branch #268), #268

**Prompt AI (salin):**

```text
Kerjakan M10-11 Terutang / dibayar / sisa per masa.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M10-11 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: docs.dbml, drizzle/schemas/tax.schema.ts, src/app/tax/services/exported-tax.service.ts, src/app/finance/services/tax-ledger.service.ts, src/app/tax/services/tax.service.ts, components/tax/tax-recap.tsx, packages/locales/src/{en,id}/tax.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/finance/tax-postings.test.ts, test/tax/tax.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M10-11 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M10-11.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M10-12 Pengaturan rezim pajak (Sedang, Tinggi bila UMKM, KF-T2)

- **Seharusnya:** pengaturan rezim (normal / PPh Final 0,5% UMKM) dan status PKP; bila UMKM, rekap PPh Final 0,5% omzet per bulan. **Menunggu pilihan Bella.**
- **Sekarang:** tidak ada pengaturan rezim (dicek saat desain di `src/app/tax/`).
- **File yang diubah:** pengaturan di `drizzle/schemas/tax.schema.ts` (tabel/kolom baru, `docs.dbml` dulu), `src/app/tax/services/tax.service.ts`, `components/tax/tax-recap.tsx`, `packages/locales/src/{en,id}/tax.ts`, `test/tax/tax.service.test.ts`.
- **Skema/migrasi:** ya bila dikerjakan.
- **UAT:** rezim UMKM dipilih → rekap bulan menampilkan omzet × 0,5%.
- **Bergantung pada:** keputusan Bella.

**Progres:** ⬜ Belum

- [ ] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [ ] Kode + test sesuai "File yang diubah"
- [ ] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [ ] Seeder diperbarui dan dijalankan dua kali (A-10)
- [ ] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [ ] UAT [`uat/M10-12.md`](uat/M10-12.md) Valid semua, perbaikan tertutup
- [ ] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

---

**Prompt AI (salin):** tugas ini penunjuk; pakai prompt di entri yang dirujuk.

## M06 Aset & Peralatan

### M06-1 Daftar unit yang bisa dipinjam (Tinggi, OD1)

- **Seharusnya:** endpoint daftar unit **siap pinjam** yang dijaga `asset_borrowing:create` (bukan `asset:read`), hanya nama/kode/seri/lokasi tanpa nilai aset (OD1 b, X7); dipakai form peminjaman Teknisi, PM, Gudang, Pekerja Lepas.
- **Sekarang:** form memuat unit dari `assetsQueryOptions({ status: 'ready' })` yang butuh `asset:read` (`components/assets/borrowing-form.tsx:83-85`); Teknisi hanya punya `asset_borrowing: read, create` (`packages/common/src/authorization/erp-permissions.ts:677-692`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/app/inventory/controllers/borrowing.controller.ts` | `GET /inventory/borrowings/available-units?search=` (`asset_borrowing:create`) |
| backend | `src/app/inventory/services/borrowing-request.service.ts` | `listAvailableUnits` (status `ready`, belum ada di pengajuan disetujui) |
| backend | `src/app/inventory/repositories/` (repository item/serial, dicek saat desain) | Query ringkas |
| web-admin | `components/assets/borrowing-form.tsx`, `lib/borrowing-api.ts` | Pakai endpoint baru + pencarian |
| web-admin | `components/assets/unit-combobox.tsx` **(baru, 30/11)** | Pemilih unit berpencarian (pola `AccountCombobox` M09-2) |
| backend | `src/app/inventory/contracts/borrowing.repository.interface.ts`, `borrowing-view.types.ts`, `borrowing.contract.ts` **(ditambah 30/11)** | Tipe dan query schema daftar unit |
| backend | `src/app/inventory/repositories/borrowing-item.repository.ts` **(30/11)** | `paginateBorrowableUnits` (dipilih di grill, bukan repository item) |
| backend | `src/app/inventory/services/borrowing.service.ts`, `errors/borrowing.errors.ts` **(ditambah 30/11)** | Tolak serah sendiri dari `requested` (`BorrowingSelfIssueForbiddenError`) |
| backend | `src/app/warehouse/services/exported-warehouse.service.ts`, `contracts/warehouse-storage.repository.interface.ts`, `repositories/warehouse-storage.repository.ts` **(ditambah 30/11, modul programmer B)** | `getStorageNameMap` + `findLabelsByIds` untuk nama rak |
| bersama | `packages/common/src/authorization/erp-permissions.ts` **(ditambah 30/11, K11)** | `warehouse` mendapat `asset_borrowing:create` |
| locale | `packages/locales/src/{en,id}/assets.ts`, `api.ts` **(ditambah 30/11)** | Teks bantuan kolom Unit, keadaan kosong, pesan tolak serah sendiri |
| seeder | `database/seeders/seed/organization-members.seeder.ts`, `seed/borrowing-demo.seeder.ts` **(baru)**, `seeders/index.ts` **(30/11)** | Akun Fahri; pengajuan `PJM-SEED-001` disetujui belum diserahkan; AST-SEED-004 di rak B1 |
| test | `test/unit/borrowing.service.test.ts`, `test/authorization/inventory-authorization.test.ts` | Teknisi boleh, tanpa nilai aset |
| test | `test/unit/warehouse.service.test.ts`, `test/authorization/warehouse-authorization.test.ts`, `test/authorization/stock-test-doubles.ts` **(30/11)** | Test double repository storage ikut metode baru |
| docs | `docs/architecture/role-permission.md` (generator) | Rute baru |

- **Skema/migrasi:** tidak.
- **Test:** di atas.
- **UAT:**
  1. Login Fahri (Teknisi) → Peminjaman → Baru → daftar unit siap pinjam muncul (tanpa harga).
  2. Unit yang sedang dipinjam tidak muncul.
  3. **(30/11)** Pencarian kode/seri menyaring daftar.
  4. **(30/11)** Akun Gudang (`warehouse_seed`) bisa membuka form dan melihat daftar.
  5. **(30/11)** `warehouse_seed` membuat pengajuan lalu mencoba Serahkan sendiri → ditolak; setelah disetujui orang lain → boleh.
  6. **(30/11)** Teks bantuan kolom Unit dan keadaan kosong tampil dalam `id` dan `en`.
- **Bergantung pada:** P7-4 (hak freelancer untuk peminjaman).

> **Catatan pengerjaan 2026-11-30 (AI, atas keputusan pemilik di sesi grill):**
> - **Gudang diberi `asset_borrowing:create`** (entri menyebut Gudang memakai
>   form, tetapi role `warehouse` belum punya hak itu). Ini mengubah hak role
>   P7-4; `role-permission.md` dibuat ulang.
> - Akibatnya **serah sendiri ditolak**: Gudang punya `issue`, dan menyerahkan
>   dari `requested` sama dengan menyetujui diam-diam. Pengecualian sementara
>   `canApprove` (sama dengan `approve`); **M06-2 (K1)** mengganti keduanya
>   menjadi hanya Pemilik.
> - **Nama rak** ditampilkan lewat kontrak baru modul warehouse
>   (`getStorageNameMap`); PR minta tinjauan Dafrin (modul warehouse dan
>   `packages/common`, K11).
> - Unit **siap pinjam** = `ready`, ada gudang, milik organisasi sesi atau
>   tanpa organisasi (sama dengan aturan create; K12 satu organisasi tidak
>   mengubahnya), dan tidak ada di pengajuan `approved` yang belum diserahkan.
>   Unit di pengajuan `requested` tetap tampil (penyetuju yang memutuskan).
> - Query di `BorrowingItemRepository`; paginasi memakai skema paginasi yang
>   sudah ada.
> - Temuan di luar tugas (dicatat, tidak dikerjakan): sidebar akun Teknisi
>   menampilkan "Tidak ada organisasi" walau sesi punya organisasi aktif.

**Progres:** ✅ Selesai · PR #222 (ERP-0217) di `main`; [`uat/M06-1.md`](uat/M06-1.md) Valid semua (UAT browser 2026-12-01); M06-1-F1 (pesan peminjaman mengikuti bahasa antarmuka) diperbaiki di `docs/uat-browser-oki-2026-12-01`

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul" (tanpa perubahan skema; grill dicatat di catatan pengerjaan)
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/M06-1.md`](uat/M06-1.md) Valid semua, perbaikan tertutup (browser 2026-12-01; M06-1-F1 ditutup)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #222

**Prompt AI (salin):**

```text
Kerjakan M06-1 Daftar unit yang bisa dipinjam.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M06-1 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: src/app/inventory/controllers/borrowing.controller.ts, src/app/inventory/services/borrowing-request.service.ts, src/app/inventory/repositories/, components/assets/borrowing-form.tsx, lib/borrowing-api.ts, docs/architecture/role-permission.md.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/unit/borrowing.service.test.ts, test/authorization/inventory-authorization.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M06-1 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M06-1.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M06-2 Persetujuan sendiri peminjaman ikut K1 (Tinggi, OD2)

- **Seharusnya:** pembuat pengajuan tidak bisa menyetujui sendiri **kecuali Pemilik**, dan itu dicatat audit `meta.self_approved` (OD2 a, K1); pesan pembatalan diperbaiki.
- **Sekarang:** `canApprove` diisi dari hak `approve` (`src/app/inventory/controllers/borrowing.controller.ts:38`) dan rute approve mewajibkan hak itu, sehingga pengecualian `!actor.canApprove && …` selalu lolos (`src/app/inventory/services/borrowing-request.service.ts:256-266`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/app/inventory/services/borrowing-request.service.ts` | Pakai helper K1 (P7-3): `requestedBy === actor` → hanya Pemilik + audit dalam tx |
| backend | `src/app/inventory/controllers/borrowing.controller.ts` | Kirim `isOwner` alih-alih `canApprove` sebagai pengecualian |
| backend | `src/app/inventory/errors/borrowing.errors.ts` | Pesan pembatalan |
| test | `test/unit/borrowing.service.test.ts` | PM ditolak menyetujui miliknya; Pemilik boleh + audit |
| backend | `src/app/inventory/contracts/borrowing-view.types.ts` **(ditambah 30/11)** | `TBorrowingActor.canApprove` diganti `roles` (pola adjustment P7-3) |
| backend | `src/app/inventory/services/borrowing.service.ts` **(ditambah 30/11)** | Serah dari `requested` ikut K1 + audit persetujuan implisit dalam tx |
| frontend | `components/assets/borrowing-detail.tsx`, `routes/_authed/admin/audit/index.tsx` **(ditambah 30/11)** | Teks bantuan K1 di detail berstatus Diajukan; label aksi `borrowing.approved`/`borrowing.cancelled`, sasaran `borrowing`, lencana "Dibatalkan oleh Pemilik" |
| locale | `packages/locales/src/{en,id}/api.ts`, `assets.ts`, `admin.ts` **(ditambah 30/11)** | Pesan K1, pesan pembatalan baru, teks bantuan, label Log Audit |
| seeder | `database/seeders/seed/borrowing-demo.seeder.ts` **(ditambah 30/11)** | `PJM-SEED-002` diajukan Agus, `PJM-SEED-003` diajukan Aqim (keduanya `requested`) |

- **Skema/migrasi:** tidak.
- **Test:** di atas.
- **UAT:**
  1. Agus (PM) membuat pengajuan lalu menekan Setujui → ditolak dengan pesan K1.
  2. Aqim membuat dan menyetujui pengajuannya → berhasil; Log Audit "disetujui oleh pembuat".
- **Bergantung pada:** P7-1, P7-2, P7-3 (helper K1).

> **Catatan pengerjaan 2026-11-30 (AI, atas keputusan di sesi grill):**
> - Helper K1 sudah ada: `src/shared/approval/maker-checker.ts`
>   (`decideMakerChecker`, `OWNER_ROLE`); controller mengirim `roles`
>   (bukan `isOwner`), sama dengan adjustment.
> - **Serah dari `requested` ikut K1** (catatan M06-1): pembuat hanya boleh
>   menyerahkan pengajuannya sendiri bila Pemilik; `canIssue` tetap syarat
>   melewati persetujuan.
> - **Setiap persetujuan diaudit** `borrowing.approved` lewat `recordInTx`
>   (termasuk persetujuan implisit saat serah, meta `via: 'issue'`);
>   `self_approved: true` hanya untuk Pemilik yang menyetujui miliknya.
> - **Pembatalan:** galat baru `BorrowingCancelForbiddenError`
>   (`assets.borrowingCancelForbidden`); **Pemilik boleh membatalkan
>   pengajuan orang lain**, audit `borrowing.cancelled` dengan meta
>   `cancelled_by_owner: true`.
> - K12 (satu organisasi) tidak mengubah aturan: role dibaca dari keanggotaan
>   organisasi tunggal sesi (`erp.member.role`).
> - Kosakata audit tidak berubah (`borrowing.approved`/`borrowing.cancelled`
>   sudah ada di `AUDIT_ACTIONS`), jadi `docs.dbml` tidak diubah.

**Progres:** ✅ Selesai · PR #224 (ERP-0218) di `main`; [`uat/M06-2.md`](uat/M06-2.md) Valid semua (UAT browser 2026-12-01)

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul" (tanpa perubahan skema; grill dicatat di catatan pengerjaan)
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/M06-2.md`](uat/M06-2.md) Valid semua, perbaikan tertutup (browser 2026-12-01)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #224

**Prompt AI (salin):**

```text
Kerjakan M06-2 Persetujuan sendiri peminjaman ikut K1.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M06-2 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: src/app/inventory/services/borrowing-request.service.ts, src/app/inventory/controllers/borrowing.controller.ts, src/app/inventory/errors/borrowing.errors.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/unit/borrowing.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M06-2 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M06-2.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M06-3 Sen di penyimpanan, rupiah di layar (Tinggi, OD3)

- **Seharusnya:** semua nilai aset disimpan dalam sen (aturan uang di `AGENTS.md`) dan tampil sebagai rupiah: form, detail, disposal, penyusutan, seeder (OD3 a). **Diperluas 01/12 (T-8, ADR-0032, grill M06-3):** aturan yang sama untuk seluruh aplikasi lewat satu modul uang `@ims-erp/common/money` berbasis dinero.js; hanya IDR; tanpa mengubah aturan pembulatan (itu M06-15).
- **Sekarang:** form aset sudah mengonversi (`components/assets/asset-form.tsx:4, 71`), tetapi `formatMoney` tidak membagi 100 (`lib/asset-api.ts:605-611`, dipakai `asset-detail.tsx:133, 179, 188`, `asset-disposal-list.tsx:132`, `asset-depreciation-list.tsx:73`); hasil penjualan disposal dikirim tanpa konversi (`asset-disposal-list.tsx:253`); seeder `acquisitionCost: 2_500_000` = Rp 25.000 (`database/seeders/seed/inventory.seeder.ts:48`). Dikoreksi saat mengerjakan: form penyusutan manual ada di `asset-depreciation-list.tsx:221` (bukan `asset-detail.tsx`) dan juga mengirim tanpa konversi; `asset-detail.tsx` dan `asset-service-record-list.tsx` hanya menampilkan; seeder produk dan PO demo punya bug yang sama (pengendali pintu Rp 25.000).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| paket | `packages/common/src/money/index.ts` **(baru)**, `packages/common/package.json` (`exports["./money"]`, `dinero.js` 2.0.2), `packages/common/src/procurement/po-placeholders.ts` | Modul uang: `rupiah`, `toMinor`, `fromMinor`, `formatIdr`, `toRupiahNumber`, `idr`; `formatPoRupiah` memakainya |
| web-admin | `lib/format.ts` | `formatIdr`, `rupiahToMinor`, `minorToRupiah`, `toRupiahNumber` dari modul uang; `formatAmount` (angka id-ID) baru |
| web-admin | `lib/asset-api.ts` | `formatMoney` dihapus |
| web-admin | `components/assets/asset-disposal-list.tsx`, `asset-depreciation-list.tsx`, `asset-form.tsx`, `asset-detail.tsx`, `asset-register-list.tsx`, `asset-service-record-list.tsx` | Tampil `formatIdr`; kirim `rupiahToMinor`; teks bantuan isian uang (RF-31) |
| web-admin | `components/finance/*` (29 file), `components/tax/*` (8), `components/{crm,dashboard,projects,procurement,sales}/*` (8), `lib/finance-api.ts`, `routes/_authed/{reports/monthly-archives,settings/payroll,tickets/$ticketId}` | Formatter dan parser lokal `/ 100`, `* 100`, `toLocaleString()` diganti helper bersama; dokumen cetak tetap tata letaknya |
| web-employee | `lib/format.ts` | Helper dari modul uang |
| web-landing, web-customer-portal | `src/lib/format.ts` | `formatRupiah` lewat modul uang, tetap `Rp 38.500.000` |
| backend | `database/seeders/seed/inventory.seeder.ts`, `product.seeder.ts`, `purchase-order-demo.seeder.ts` | Nilai lewat `rupiah(...)`; baris seed lama ditimpa nilai seed (idempoten) |
| locale | `packages/locales/src/{en,id}/assets.ts` | `form.moneyHint`, `form.proceedsHint` |
| test | `packages/common/test/money.test.ts` **(baru)**, `apps/web-admin/test/unit/money-format.test.ts` **(baru)**, `apps/backend/test/unit/inventory-seeder.data.test.ts` | Konversi/format; UAT 1–2; seeder sen |
| docs | ADR-0032 **(baru)**, ADR-0002 (status), `AGENTS.md`, `stack-compatibility.md`, `data-dictionary.md` §1.4, `5-pengerjaan/README.md` A-4, `lembar-keputusan-rapat.md` T-5/T-8 | Aturan uang |

- **Skema/migrasi:** tidak (data dev diperbaiki lewat seed ulang).
- **Test:** di atas; seed dua kali.
- **UAT:**
  1. Aset baru harga Rp 2.500.000 → daftar dan detail menampilkan Rp 2.500.000.
  2. Penghapusan dengan hasil jual Rp 500.000 → tampil Rp 500.000; jurnal di Keuangan sama.
- **Bergantung pada:** — .

**Progres:** ✅ Selesai · PR #234 (ERP-0225) di `main`; [`uat/M06-3.md`](uat/M06-3.md) Valid semua (UAT browser 2026-12-01)

- [x] Gate 1/2 dijalankan: tidak menyentuh skema (`docs.dbml` ditinjau, tidak berubah); grill M06-3 dengan programmer B 01/12 (T-8, ADR-0032)
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34 (RF-31 isian uang aset)
- [x] Seeder diperbarui dan dijalankan dua kali (A-10): database buangan, seed 3× (koreksi baris lama, lalu tanpa perubahan)
- [x] Cek otomatis hijau: typecheck 6/6 + web-admin `tsc`, lint 0 galat; test 8/8 dan build 7/7 di hook pre-commit (lihat `progress.md`)
- [x] UAT [`uat/M06-3.md`](uat/M06-3.md) Valid semua, perbaikan tertutup (langkah 4 database buangan; 1, 2, 3, 5 browser 2026-12-01)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #234

**Prompt AI (salin):**

```text
Kerjakan M06-3 Sen di penyimpanan, rupiah di layar.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M06-3 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: lib/asset-api.ts, components/assets/asset-disposal-list.tsx, asset-detail.tsx, asset-service-record-list.tsx, database/seeders/seed/inventory.seeder.ts, lib/asset-api.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/inventory-seeder.data.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M06-3 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M06-3.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M06-15 Semua hitungan uang lewat dinero (Tinggi, T-8, ADR-0032)

- **Seharusnya:** setiap hitungan uang (jumlah baris, qty × harga, persen/PPN/PPh, diskon, alokasi, sisa/terbayar) di backend dan pratinjau web lewat `@ims-erp/common/money` (dinero.js), sehingga pratinjau = hasil server. Pembulatan **half-even** sampai sen, kecuali: PPh 21/BPJS/PKP ke bawah, tagihan gateway ke atas, penyusutan dan pendapatan ditangguhkan dengan `allocate` (sisa ke periode terakhir). Pajak sampai sen (T-5 diubah); ekspor Coretax dibulatkan saat ekspor hanya bila skema DJP mewajibkan rupiah penuh (dicek dulu). `SUM(bigint)` tetap di SQL; `ROUND(qty * harga)` per baris pindah ke JS. `apps/backend/src/utils/money.util.ts` dihapus.
- **Sekarang:** sekitar 83 lokasi di 9 modul backend dengan empat perilaku pembulatan (BigInt half-up `money.util.ts`/`tax-math.ts`, float `Math.round`, floor rupiah penuh, ceil gateway); total faktur `totalsOf` / `computeInvoiceTotals` mengalikan kuantitas float tanpa pembulatan (`src/app/sale/services/invoice.service.ts:476-490`, `src/app/sale/contracts/invoice.repository.interface.ts:263-277`); `ROUND` di SQL (`src/app/sale/repositories/delivery-note.repository.ts:158`, `src/app/procurement/repositories/purchase-order.repository.ts:284`); pratinjau web menyalin rumus server dengan float (`lib/quotation-api.ts:221, 284-292`, `lib/procurement-api.ts:369-376`, `components/sales/invoice-form.tsx:70, 124-128`, `components/finance/supplier-payment-dialog.tsx:44-48`); `packages/common/src/procurement/po-placeholders.ts` `share()` float; batas slider harga `components/inventory/item-filters-popover.tsx:74`; `lib/terbilang.ts:63` (integer, belum lewat modul). Daftar lengkap per modul: inventaris grill M06-3 (ADR-0032 bagian Context).
- **File yang diubah:** dirinci saat mengerjakan, per modul: `sale`, `procurement`, `inventory`, `finance`, `payment`, `tax`, `human-resource`, `product`, `project`, `src/shared/export/list-export.ts`; web-admin pratinjau di atas; `packages/common/src/money/index.ts` (operasi `add`, `subtract`, `multiplyQuantity`, `percentOf(bps, rounding)`, `allocate`).
- **Skema/migrasi:** tidak.
- **Test:** test hitungan yang ada harus tetap lulus; ekspektasi yang berubah karena half-even dicatat satu per satu di PR; test baru untuk setiap pengecualian pembulatan.
- **UAT:**
  1. SPH dengan qty desimal dan PPN: pratinjau = dokumen tersimpan = PDF, sampai sen.
  2. PPh 21 slip gaji dan BPJS tetap dibulatkan ke bawah.
  3. Tagihan gateway untuk faktur dengan sen dibulatkan ke atas.
  4. Penyusutan 12 bulan: jumlah = nilai yang disusutkan, tanpa selisih sen.
- **Bergantung pada:** M06-3. Peninjau wajib Dafrin (modul `sale`, `procurement`). Pemilik dan Aqim diberi tahu (tindak lanjut 5 di lembar keputusan) sebelum merge.

**Progres:** ⬜ Belum

- [ ] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [ ] Kode + test sesuai "File yang diubah"
- [ ] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [ ] Seeder diperbarui dan dijalankan dua kali (A-10)
- [ ] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [ ] UAT [`uat/M06-15.md`](uat/M06-15.md) Valid semua, perbaikan tertutup
- [ ] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

### M06-6 Tolak hapus/nonaktif aset yang dipinjam (Tinggi, OD6)

- **Seharusnya:** pengajuan penghapusan dan nonaktif ditolak selama status `borrowed` (OD6 a), dengan pesan jelas.
- **Sekarang:** disposal hanya menolak `disposed` (`src/app/inventory/services/disposal.service.ts:62`); transisi `borrowed → inactive` diizinkan (`src/app/inventory/services/item.service.ts:44`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/app/inventory/services/disposal.service.ts`, `src/app/inventory/services/item.service.ts` | Tolak bila `borrowed`; hapus `inactive` dari daftar transisi `borrowed`; Setujui/Eksekusi membatalkan penghapusan otomatis bila aset dipinjam |
| backend | `src/app/inventory/errors/item.errors.ts` | Galat "aset sedang dipinjam" (`ItemBorrowedError`, `assets.assetBorrowed`) dan `DisposalCancelledAssetBorrowedError` (`assets.disposalCancelledAssetBorrowed`) |
| backend | `drizzle/schemas/audit.schema.ts` | Aksi audit `asset.disposal_auto_cancelled` (tanpa migrasi; kolom text) |
| database | `docs/database/docs.dbml` | Note `audit_logs.action`: aksi baru |
| web-admin | `components/assets/asset-register-list.tsx`, `components/assets/asset-disposal-list.tsx`, `routes/_authed/admin/audit/index.tsx` | Menu kartu memakai teks bantuan aset; daftar penghapusan dimuat ulang saat galat; label aksi + target `asset_disposal` di Log Audit |
| locale | `packages/locales/src/{en,id}/api.ts`, `{en,id}/assets.ts`, `{en,id}/admin.ts` | Pesan; teks bantuan dialog Nonaktifkan dan Ajukan penghapusan (RF-31); label Log Audit |
| test | `test/unit/item-operations.test.ts` | Penolakan, pembatalan otomatis, tabel transisi (`serial-status-matrix.test.ts` menguji status unit serial, bukan aset, jadi tidak diubah) |

- **Skema/migrasi:** tidak ada tabel/kolom berubah; kosakata `AUDIT_ACTIONS` bertambah satu (Note `docs.dbml`, `validate-dbml` OK).
- **Test:** di atas.
- **UAT:** aset berstatus Dipinjam → Nonaktifkan atau Ajukan penghapusan → pesan "Aset sedang dipinjam".
- **Bergantung pada:** — .
- **Catatan pengerjaan (2026-12-01, keputusan di sesi kerja):** "Seharusnya" hanya menolak. Diputuskan juga: bila aset dipinjam **setelah** penghapusan diajukan, Setujui dan Eksekusi **membatalkan penghapusan otomatis** (tersimpan, diaudit `asset.disposal_auto_cancelled`) lalu menjawab 422 "Aset sedang dipinjam, jadi penghapusan ini dibatalkan otomatis." Sisi peminjaman (aset dengan penghapusan terbuka masih bisa dipinjam) tidak diubah; perlu tugas baru bila diinginkan.

**Progres:** ✅ Selesai · PR #233 (ERP-0227) di `main`; [`uat/M06-6.md`](uat/M06-6.md) Valid semua (UAT browser 2026-12-01); M06-6-F1 (pesan aset mengikuti bahasa antarmuka) diperbaiki di `docs/uat-browser-oki-2026-12-01`

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul" (Gate 1: `docs.dbml` Note `audit_logs.action`; Gate 2: grill lewat opencode question, jawaban di `uat/M06-6.md`)
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34 (RF-31 di dialog; menu, tabel, status tidak berubah)
- [x] Seeder diperbarui dan dijalankan dua kali (A-10): tidak perlu, `AST-SEED-001` sudah `borrowed`; seeder tidak berubah
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/M06-6.md`](uat/M06-6.md) Valid semua, perbaikan tertutup (test, lalu browser 2026-12-01; M06-6-F1 ditutup)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #233

**Prompt AI (salin):**

```text
Kerjakan M06-6 Tolak hapus/nonaktif aset yang dipinjam.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M06-6 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: src/app/inventory/services/disposal.service.ts, src/app/inventory/services/item.service.ts, src/app/inventory/errors/item.errors.ts, packages/locales/src/{en,id}/api.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/unit/serial-status-matrix.test.ts, test/unit/item-operations.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M06-6 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M06-6.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M06-14 Satu jalur penyusutan (Tinggi, KF-A1)

- **Seharusnya:** penyusutan hanya lewat "Jalankan penyusutan" di Keuangan yang memposting jurnal; entri manual di Aset → Penyusutan **dihapus** atau ikut memposting jurnal (keputusan desain), supaya tidak ada aset yang terlewat.
- **Sekarang:** `POST /finance/depreciations` mencatat entri tanpa jurnal (`src/app/finance/controllers/depreciation.controller.ts:32-37`, dipanggil `recordDepreciation` di `lib/asset-api.ts:518-526`); `runMonth` melewati aset yang sudah punya entri bulan itu (`src/app/finance/services/fixed-asset.service.ts:154-205`, `:162`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/app/finance/controllers/depreciation.controller.ts`, `src/app/finance/services/depreciation.service.ts` | Hapus POST manual atau arahkan ke posting jurnal per aset |
| backend | `src/app/finance/services/fixed-asset.service.ts` | Satu jalur posting |
| web-admin | `components/assets/asset-detail.tsx`, `components/assets/asset-depreciation-list.tsx`, `lib/asset-api.ts` | Hapus form manual; tautan ke Keuangan → Aset tetap |
| locale | `packages/locales/src/{en,id}/assets.ts` | Hapus kunci mati |
| test | `test/finance/fixed-assets.test.ts`, `test/unit/finance-depreciation-gateway.test.ts` | Tidak ada entri tanpa jurnal |
| docs | `docs/architecture/role-permission.md` (generator) | Rute dihapus |
| backend (ditambah 01/12, grill) | `src/app/finance/contracts/depreciation.contract.ts`, `contracts/depreciation.repository.interface.ts`, `repositories/depreciation.repository.ts` (`setJournalEntry`), `errors/depreciation.errors.ts` (dihapus), `constants/posting-roles.ts` (`capitalization_counterpart`, bawaan 3-1000) | Skema create dan galat periode dihapus; entri tanpa jurnal diadopsi run |
| backend inventory (ditambah) | `src/app/inventory/contracts/item.repository.interface.ts`, `repositories/item.repository.ts`, `services/item.service.ts` | Kontrak `listDepreciable` (biaya > 0, bukan disposed/lost, + default kategori) |
| seeder (ditambah) | `database/seeders/seed/fixed-asset-demo.seeder.ts` (baru), `seed/inventory.seeder.ts`, `seeders/index.ts` | AST-SEED-006 dikapitalisasi 2026-11-01 + jurnal; umur bawaan kategori TOOLS 48 / EQUIP 60; koreksi biaya M06-3 tidak lagi mereset nilai buku |
| web-admin (ditambah) | `routes/_authed/assets/depreciation/index.tsx` (dihapus), `routeTree.gen.ts`, `components/sidebar/nav-config.ts`, `components/finance/fixed-assets-page.tsx`, `components/finance/posting-rules-page.tsx`, `lib/finance-api.ts` | Halaman dan menu Penyusutan dihapus; hasil run + daftar dilewati; peran posting baru |
| locale (ditambah) | `packages/locales/src/{en,id}/{nav,finance,api}.ts`, `locale-dead-keys.test.ts` | Teks bantuan RF-28/RF-31, alasan dilewati, kunci mati dihapus |
| docs (ditambah) | `docs/database/docs.dbml` (catatan tabel saja), `3-rancangan/menu-dan-form-per-role.md` | Satu jalur; menu Penyusutan dihapus |

- **Keputusan grill 01/12 (programmer B):** POST manual dihapus total (Q1); halaman + menu Aset → Penyusutan dihapus (Q2); run mencakup semua aset register, aset tanpa buku dikapitalisasi otomatis dalam run, jurnal bertanggal akhir bulan run, tanpa mengejar bulan lampau, akun lawan peran `capitalization_counterpart` (Q4, Q10, Q13); ikut bila biaya > 0 dan bukan disposed/lost (Q11); umur kosong pakai default kategori, sisanya disebut di daftar "dilewati" (Q12); entri bulan itu tanpa jurnal diadopsi ke jurnal run (Q3, Q15); seeder buku + jurnal lewat PostingService (Q5, Q16). Rinciannya di `catatan-progres.md` 2026-12-01.
- **Skema/migrasi:** tidak (hanya catatan tabel di `docs.dbml`; peran posting tidak dicek database).
- **Test:** di atas.
- **UAT:**
  1. Detail aset tidak lagi punya form penyusutan manual.
  2. Keuangan → Jalankan penyusutan November → semua aset aktif tersusutkan dan jurnal terbentuk.
- **Bergantung pada:** M06-3.

**Progres:** ✅ Selesai · PR #235 (ERP-0228) di `main`; [`uat/M06-14.md`](uat/M06-14.md) Valid semua (UAT browser 2026-12-01)

- [x] Gate 1/2 dijalankan: `docs.dbml` dibaca (finance `asset_depreciations`, `fixed_asset_books`, inventory `items`, `item_categories`), grill 18 pertanyaan 01/12
- [x] Kode + test sesuai "File yang diubah" (termasuk file tambahan)
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10), database buangan
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` OK)
- [x] UAT [`uat/M06-14.md`](uat/M06-14.md) Valid semua, perbaikan tertutup (langkah 3 database buangan; 1, 2, 4, 5 browser 2026-12-01)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #235

**Prompt AI (salin):**

```text
Kerjakan M06-14 Satu jalur penyusutan.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M06-14 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: src/app/finance/controllers/depreciation.controller.ts, src/app/finance/services/depreciation.service.ts, src/app/finance/services/fixed-asset.service.ts, components/assets/asset-detail.tsx, components/assets/asset-depreciation-list.tsx, lib/asset-api.ts, packages/locales/src/{en,id}/assets.ts, docs/architecture/role-permission.md.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/finance/fixed-assets.test.ts, test/unit/finance-depreciation-gateway.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M06-14 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M06-14.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### PH-PINJAM Halaman Peminjaman Aset (Tinggi, OD4, C13, OD7, FU13)

- **Seharusnya:**
  - Nama, bukan ID, untuk peminjam, nomor seri, gudang, penanggung jawab (OD4).
  - Unit hanya bisa diserahkan setelah disetujui; serah tidak lagi menyetujui otomatis (C13).
  - Pengembalian dengan kondisi Baik/Rusak/Tidak lengkap + catatan; semua unit hilang menutup peminjaman; konfirmasi Tandai hilang (OD7).
  - Status Terlambat terlihat (FU13).
- **Sekarang:** `issue` menyetujui otomatis bila status `requested` (`src/app/inventory/services/borrowing.service.ts:160-185`); kondisi kembali selalu `'good'` (`components/assets/borrowing-detail.tsx:133`); ID mentah di `borrowing-list.tsx:285`, `borrowing-detail.tsx:458, 494, 512` (dari OD4); transisi tanpa jalur "hilang → tutup" (`borrowing.service.ts:55-60`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/app/inventory/services/borrowing.service.ts` | Tolak serah bila `requested`; tutup bila semua unit hilang; kondisi kembali dari input |
| backend | `src/app/inventory/services/borrowing-request.service.ts` (`getById` `:128`) | Lengkapi nama lewat kontrak `user`/`human_resource`/`warehouse` |
| web-admin | `components/assets/borrowing-detail.tsx`, `borrowing-list.tsx`, `lib/borrowing-api.ts` | Pilihan kondisi + catatan, konfirmasi, nama, lencana Terlambat |
| locale | `packages/locales/src/{en,id}/assets.ts` | Teks |
| test | `test/unit/borrowing.service.test.ts` | C13, hilang menutup, kondisi |

- **Skema/migrasi:** tidak (kolom kondisi item dicek saat desain).
- **UAT:**
  1. Pengajuan Diajukan → tombol Serahkan tidak ada/ditolak sampai disetujui.
  2. Kembalikan dengan kondisi Rusak + catatan → tampil di riwayat unit.
  3. Daftar peminjaman menampilkan nama peminjam dan lencana Terlambat.
- **Bergantung pada:** M06-1, M06-2.

**Progres:** ✅ Selesai (ERP-0242, branch `feat/erp-0242-ph-pinjam`, dikerjakan Dafrin untuk Oki); [`uat/PH-PINJAM.md`](uat/PH-PINJAM.md) Valid semua, satu temuan (PH-PINJAM-F1) ditutup.

Tindak lanjut 2026-12-02 (ERP-0250, Dafrin): temuan PH-PINJAM-F2–F5 dari penulisan panduan NM-8c ditutup: **Pinjamkan** di daftar hanya untuk Pemilik, pemilih nama peminjam (pengguna/pelanggan) menggantikan isian Id, jenis dokumen identitas diterjemahkan, catatan perpanjangan "Jatuh tempo baru: …".

Yang dibangun: serah hanya setelah disetujui, kecuali Pemilik (C13, `BorrowingNotApprovedError` 409); nama orang, pelanggan, unit (kode · nama · nomor seri) dan gudang di daftar dan detail (OD4, lewat kontrak `user`/`customer`/`warehouse`); dialog Kembalikan dengan kondisi + catatan wajib bila Rusak/Tidak lengkap, konfirmasi Tandai hilang, semua unit hilang → Ditutup, sebagian kembali + sisanya hilang → Dikembalikan (OD7); lencana Terlambat di daftar dan detail (FU13). F1: serah dengan jatuh tempo lewat kini 409 `assets.borrowingDuePassed` (bukan 500), dan Perpanjang pengajuan ikut memindahkan jatuh tempo unitnya.

- [x] Gate 1/2: tanpa skema (kolom kondisi/catatan sudah ada); lintas modul hanya lewat kontrak yang sudah diekspor
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder: tidak perlu (demo `PJM-SEED-001..003` dan unit `AST-SEED-*` sudah ada)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/PH-PINJAM.md`](uat/PH-PINJAM.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

---

**Prompt AI (salin):**

```text
Kerjakan PH-PINJAM Halaman Peminjaman Aset.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian PH-PINJAM (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: src/app/inventory/services/borrowing.service.ts, src/app/inventory/services/borrowing-request.service.ts, components/assets/borrowing-detail.tsx, borrowing-list.tsx, lib/borrowing-api.ts, packages/locales/src/{en,id}/assets.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/unit/borrowing.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri PH-PINJAM terpenuhi; buat docs/adjustment/5-pengerjaan/uat/PH-PINJAM.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

## M11 Bonus & Investor

> **Rencana implementasi 2/12:** M11-5, M11-6, dan M11-7 dipecah menjadi 6 PR
> (backend dan web-admin per tugas, fondasi lalu fitur web-investor) di
> [`rencana-m11-investor.md`](../4-rencana-kerja/rencana-m11-investor.md),
> termasuk rute, service, kontrak lintas modul, halaman web-admin dan
> web-investor, seeder, test, dan keputusan terbuka R-1–R-8.

### M11-4 ADR dan schema investor (Tinggi, IV-1)

- **Seharusnya:**
  - ADR baru: letak tabel investor (schema `investor` baru atau di `finance`), mengganti status ditunda K10/OE1 (IV-1).
  - Tabel minimal (dicek saat desain): investor, perjanjian (bentuk modal/pinjaman/dana proyek), setoran + bukti, jadwal angsuran, pengaturan porsi + cadangan, periode bagi hasil + baris per investor, laporan yang dipublikasikan, tautan akun portal.
  - Uang integer sen; tanggal bisnis `date` Asia/Jakarta; soft delete; referensi ke `project`/`auth` sebagai id nullable tanpa FK.
  - **Alur Pemilik 2/12 (grill G1–G18, ADR-0033):** Aqim menambah investor + modal awal lalu mengundang (seperti karyawan); investor me-request tambah modal dan penarikan dari portal, Aqim setuju/tolak; bagi hasil dengan frekuensi global (bulan/kuartal/6 bulan/tahun), satu % global dibagi menurut rata-rata modal harian, dari laba bersih dikurangi cadangan % dan dibatasi saldo kas minimum (sisa tertunda). IV-5 dan IV-8 diubah (lihat `rancangan-investor-m11.md`).
- **Sekarang (sebelum M11-4):** schema `investor` dihapus (riwayat ADR-0024/ADR-0030, tidak perlu dibuka); hanya halaman "Segera hadir" `routes/_authed/finance/investors/{index,registry/index,profit-sharing/index}.tsx`; izin `investor`, `investor_report`, `investor_portal` masih ada (`packages/common/src/authorization/erp-permissions.ts:164-169, 232, 461`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| docs | `docs/architecture/decisions/ADR-00xx-investor-module.md` **(baru)** | Keputusan letak + batas |
| skema | `docs/database/docs.dbml` (bagian MODULE baru), `docs/database/module-ownership.md`, `AGENTS.md` (jumlah schema/tabel) | Kontrak dulu |
| skema | `drizzle/schemas/investor.schema.ts` **(baru)** atau tambahan di `finance.schema.ts` | Tabel |
| backend | `database/migrations/` (generate) | Migrasi baru |
| backend | `database/seeders/seed/investor.seeder.ts` **(baru)** | "Bapak Budi Santoso" deterministik (IV-7) |
| tambahan (2/12, grill) | `docs/architecture/decisions/ADR-0033-investor-module.md`; `drizzle/schemas/investor.schema.ts` (10 tabel, tanpa `organization_id`); migrasi `20261201222939_erp0248_investor_schema` | Schema `investor` |
| tambahan | `database/seeders/seed/investor-demo.data.ts` **(baru)**, `seeders/index.ts`, `seed/chart-of-accounts.seeder.ts` (2-2200, 2-2300, 5-1600, 8-4000) | Budi (modal, request tambah modal, request penarikan, pinjaman, dana proyek) + Sari; jurnal lewat `CashBankService.postMovement` |
| tambahan | `src/app/investor/utils/loan-schedule.ts` **(baru)**; `packages/common/src/money/index.ts` (`percentOf`, half-even) + `test/money.test.ts` | Jadwal flat (G14) |
| tambahan | `src/app/finance/constants/posting-roles.ts`, web `lib/finance-api.ts`, `components/finance/posting-rules-page.tsx`, locale `finance` en/id | 7 peran posting + 3 event + teks bantuan RF-31 |
| tambahan | `docs/database/` (`module-ownership.md`, `data-dictionary.md`, `integrity-and-consistency.md`, `logical-references.md`); `rancangan-investor-m11.md`, `lembar-keputusan-rapat.md` | Kontrak dan keputusan |
| test | `test/unit/investor-schema.test.ts`, `investor-loan-schedule.test.ts`, `investor-seeder.data.test.ts` **(baru)** | Kosakata = CHECK, batas schema, jadwal, data seed (menggantikan `module-seams.test.ts`: belum ada service investor) |

- **Skema/migrasi:** ya; `docs.dbml` → `gen-logical-references.ts` → `validate-dbml.ts` OK → `drizzle:generate` → migrasi diuji di DB lokal; seed dua kali.
- **Test:** `test/unit/module-seams.test.ts` (batas modul), seeder test **(baru)**.
- **UAT:** Dafrin/Oki meninjau ADR; `validate-dbml.ts` OK.
- **Bergantung pada:** Gate 1–2; ~~jawaban Aqim untuk rincian dana per proyek (IV-5)~~ alur Pemilik 2/12 (aturan margin dana proyek rinci pindah ke M11-6).

**Progres:** 🔄 Dikerjakan (`feat/erp-0248-m11-4-investor-schema`, ERP-0248); [`uat/M11-4.md`](uat/M11-4.md) langkah 2–8 Valid (database sekali pakai + test), langkah 1 (tinjauan ADR-0033) menunggu PR. Tanpa UAT browser (tugas skema, permintaan pengguna).

- [x] Gate 1/2 dijalankan: `docs.dbml` (header, Identity, Finance, HR sebagai pola), `module-ownership.md`, ADR-0018, ADR-0031; grill G1–G18 lewat opencode question (ADR-0033, `uat/M11-4.md`)
- [x] Kode + test sesuai "File yang diubah" (termasuk baris tambahan)
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34 (label dan teks bantuan peran posting baru; belum ada layar investor)
- [x] Seeder diperbarui dan dijalankan dua kali (A-10): run 1 2/4/6/12/1, run 2 semua 0
- [x] Cek otomatis hijau (typecheck 6/6 + web-admin tsc, lint 0 error, test backend 2100; `validate-dbml` OK)
- [ ] UAT [`uat/M11-4.md`](uat/M11-4.md) Valid semua, perbaikan tertutup (langkah 1 tinjauan PR; butir terbuka M11-4-O1..O8 di file UAT: tinjauan ADR-0033 dan `percentOf` (Dafrin), akun usulan (Bella), angka awal pengaturan, aturan margin dana proyek, data investor sungguhan (Aqim), kontrak margin proyek (Dafrin))
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

**Prompt AI (salin):**

```text
Kerjakan M11-4 ADR dan schema investor.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M11-4 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: docs/architecture/decisions/ADR-00xx-investor-module.md, docs/database/docs.dbml, docs/database/module-ownership.md, AGENTS.md, drizzle/schemas/investor.schema.ts, finance.schema.ts, database/migrations/, database/seeders/seed/investor.seeder.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: tambahkan/jalankan test yang disebut di bagian Test entri ini.
Selesai bila semua butir UAT di entri M11-4 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M11-4.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M11-5 Daftar investor dan dana (Tinggi, IV-2–IV-4, IV-7, IV-8)

- **Seharusnya:**
  - Aqim mencatat investor dan perjanjian: **modal**, **pinjaman** (pokok, imbal tetap %/nominal, jadwal angsuran, pengingat), **dana per proyek** (IV-2, IV-4).
  - Setoran dicatat Aqim dengan tanggal, rekening, bukti transfer; diaudit (IV-3, IV-8).
  - Jurnal otomatis: Kas/Bank vs Modal Disetor 3-1000 / Utang investor / dana proyek; angsuran dibayar Bella lewat Keuangan.
  - **Alur Pemilik 2/12 (ADR-0033, IV-8 diubah, IV-11–IV-13):** Aqim menambah investor **beserta modal awal** (setoran `initial`, langsung diterima + jurnal) dan mengirim undangan (tipe `investor`, kodenya di M11-7); request tambah modal dan penarikan dari portal masuk ke daftar Aqim: **setujui** (pilih akun kas/bank → `received` + jurnal dalam satu transaksi) atau **tolak** (alasan wajib); penarikan yang disetujui dibayar Bella (Modal Disetor (D) / Kas (K), saldo modal tidak boleh negatif). Pinjaman (jadwal flat dari `src/app/investor/utils/loan-schedule.ts`) dan dana per proyek dibuat Aqim saja. Skema, akun, peran posting, dan seed sudah ada (M11-4); `payment_allocations.payable_type` untuk pembayaran investor ditambahkan di sini.
- **Sekarang:** schema `investor` + seed Budi/Sari ada sejak M11-4 (ERP-0248); belum ada service/rute; rute "Segera hadir" di atas; guard rute induk `/finance/investors` lolos karena bukan daun menu (`lib/route-guard.ts:31`, OE2).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/app/investor/` **(baru)**: `container.ts`, `index.ts`, `constants/di.ts`, `contracts/`, `repositories/`, `services/investor.service.ts`, `services/investor-funding.service.ts`, `controllers/investor.controller.ts`, `errors/investor.errors.ts`, `queues/installment-due.queue.ts` | Modul sesuai `elysia-module` (lokasi mengikuti ADR M11-4) |
| backend | `src/index.ts`, `src/app/app.ts` | Daftar + mount |
| backend | `src/app/finance/services/exported-finance.service.ts`, `posting-roles.ts` | Kontrak posting setoran/angsuran (peran `investor_loan_payable`, `investor_interest_expense`; akun dicek dengan Bella) |
| backend | `src/app/document/` (kontrak unggah) | Bukti transfer |
| web-admin | `routes/_authed/finance/investors/registry/index.tsx`, `routes/_authed/finance/investors/funding/index.tsx` **(baru)** | Ganti "Segera hadir" |
| web-admin | `components/investor/` **(baru)**, `lib/investor-api.ts` **(baru)**, `components/sidebar/nav-config.ts:271-282`, `lib/route-guard.ts` | Layar, menu, guard rute induk |
| locale | `packages/locales/src/{en,id}/finance.ts` (atau namespace `investor` baru + `i18next.d.ts`) | Teks |
| test | `test/unit/investor.service.test.ts` **(baru)**, `test/authorization/investor-authorization.test.ts` **(baru)** | Hak, jurnal, jadwal angsuran |
| docs | `docs/architecture/role-permission.md` (generator) | Rute |

- **Skema/migrasi:** lihat M11-4.
- **Test:** di atas.
- **UAT:**
  1. Aqim menambah Bapak Budi Santoso, perjanjian pinjaman Rp 100.000.000, imbal 10%/tahun, 12 angsuran → jadwal tampil.
  2. Catat setoran + bukti → jurnal Kas (D) / Utang investor (K).
  3. Bella membayar angsuran pertama → jadwal berstatus lunas.
  4. Role selain Pemilik/Keuangan tidak bisa membuka `/finance/investors`.
- **Bergantung pada:** M11-4, P7-1.

**Progres:** ✅ Selesai · PR #265 (ERP-0254) dan #267 (ERP-0256) di `main`; [`uat/M11-5.md`](uat/M11-5.md) Valid semua (test + database, lalu UAT browser 2026-12-03); M11-5-F4 (tautan request di kartu dasbor hanya untuk Pemilik) diperbaiki di `docs/uat-browser-oki-2026-12-03-b`. Butir O1, O2, O4 tetap terbuka (konfirmasi Bella/Aqim, opsional).

- [x] Gate 1/2 dijalankan (grill Q1–Q29, ADR-0033 bagian "Implementation decisions")
- [x] Kode + test sesuai "File yang diubah" (nama file mengikuti rencana `rencana-m11-investor.md`)
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` OK)
- [x] UAT [`uat/M11-5.md`](uat/M11-5.md) Valid semua, perbaikan tertutup (browser 2026-12-03, M11-5-F4 ditutup; butir O1, O2, O4 bukan langkah UAT)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #265, #267

**Prompt AI (salin):**

```text
Kerjakan M11-5 Daftar investor dan dana.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M11-5 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: src/app/investor/, container.ts, index.ts, constants/di.ts, contracts/, repositories/, services/investor.service.ts, services/investor-funding.service.ts, controllers/investor.controller.ts, errors/investor.errors.ts, queues/installment-due.queue.ts, src/index.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/unit/investor.service.test.ts, test/authorization/investor-authorization.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M11-5 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M11-5.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M11-6 Bagi hasil tahunan (Tinggi, IV-5)

- **Seharusnya:**
  - ~~Periode **tahunan**; porsi % per investor~~ **Diubah 2/12 (IV-5 revisi, ADR-0033):** frekuensi **global** (bulanan/kuartalan/6 bulan/tahunan) dari `investor.profit_sharing_settings`, berlaku mulai batas periode berikut; periode kalender, dihitung bila semua bulannya terkunci.
  - Dasar **laba sesudah pajak** (laba rugi sudah memuat beban operasional dan gaji) dengan rincian: rugi dibawa (G12) → bagian dana proyek (G13) → **cadangan %** → laba dibagi → **pool investor %** (satu % global) → dibagi menurut **rata-rata modal harian** (G7) → dibatasi **saldo kas minimum** di akhir periode, sisa **tertunda** ke periode berikut (G8–G10).
  - Dana per proyek mendapat **% margin proyek** per perjanjian (rincian margin dikonfirmasi Aqim, kontrak margin dari `project`, Dafrin).
  - Alur draf → disetujui Aqim (jurnal 3-4000 / 2-1900) → dibayar Bella per investor; publikasi ke portal.
- **Sekarang:** kontrak laba periode tertutup ada: `ExportedProfitService.closedPeriodProfit` (`src/app/finance/services/exported-profit.service.ts:46, 59`); belum ada perhitungan bagi hasil.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/app/investor/services/profit-sharing.service.ts` **(baru)** | Hitung dari `ExportedProfitService` (agregat tahunan, dicek saat desain) |
| backend | `src/app/finance/services/exported-profit.service.ts` | Metode tahunan bila perlu |
| backend | `src/app/project/services/` kontrak margin proyek **(Dafrin, baru)** | Nilai kontrak, biaya, margin per proyek |
| web-admin | `routes/_authed/finance/investors/profit-sharing/index.tsx`, `components/investor/profit-sharing-*.tsx` **(baru)** | Rincian, setujui, bayar, publikasi |
| locale | sama dengan M11-5 | Teks |
| test | `test/unit/profit-sharing.service.test.ts` **(baru)**, `test/finance/exported-profit.test.ts` | Perhitungan, cadangan, porsi, pembulatan |

- **Skema/migrasi:** lihat M11-4.
- **Test:** di atas.
- **UAT:**
  1. ~~Laba sesudah pajak 2026 Rp 500.000.000, cadangan 20%, porsi Budi 10% → bagian Rp 40.000.000~~ **(diubah 2/12)** Pengaturan seed kuartalan, pool 30%, cadangan 20%: laba sesudah pajak kuartal Rp 500.000.000 → laba dibagi Rp 400.000.000 → pool Rp 120.000.000 → dibagi Budi : Sari menurut rata-rata modal harian, dengan rincian langkah.
  2. Saldo kas akhir periode di bawah batas minimum → bagian dipotong dan tercatat tertunda; periode berikut menambahkannya.
  3. Aqim menyetujui, Bella membayar → status Dibayar, jurnal Prive/Dividen 3-4000 lewat Utang Bagi Hasil 2-1900.
- **Bergantung pada:** M11-5; kontrak margin proyek dari Dafrin; aturan rinci dari Aqim.

**Progres:** 🔄 Dikerjakan (`feat/erp-0254-m11-investor-portal`, ERP-0254); aturan margin dana proyek sementara (Q12, R-3) dan pengurangan kedua bagian dana proyek dihapus (Q29); [`uat/M11-6.md`](uat/M11-6.md) langkah otomatis Valid; 3/12 layar langkah 1 dan 3 Valid di browser (M11-6-F3 diperbaiki di `docs/uat-browser-oki-2026-12-03-b`), layar langkah 2 dan 4 belum (data dev tanpa kas di bawah minimum dan tanpa proyek berdana yang `closed`). Sudah di `main` lewat #265.

- [x] Gate 1/2 dijalankan (grill Q12–Q15, Q26, Q27, Q29)
- [x] Kode + test sesuai "File yang diubah" (`profit-sharing.service.ts`, `projectMargin` di `ProjectLookupService`, saldo kas akhir periode di finance)
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [ ] Seeder diperbarui dan dijalankan dua kali (A-10) — pengaturan demo ada sejak M11-4; periode contoh belum (butuh bulan terkunci, butir O4)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` OK)
- [ ] UAT [`uat/M11-6.md`](uat/M11-6.md) Valid semua, perbaikan tertutup (butir O1–O4)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

**Prompt AI (salin):**

```text
Kerjakan M11-6 Bagi hasil tahunan.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M11-6 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: src/app/investor/services/profit-sharing.service.ts, src/app/finance/services/exported-profit.service.ts, src/app/project/services/, routes/_authed/finance/investors/profit-sharing/index.tsx, components/investor/profit-sharing-*.tsx.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/unit/profit-sharing.service.test.ts, test/finance/exported-profit.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M11-6 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M11-6.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M11-7 Portal investor (Tinggi, IV-6, IV-9, IV-10)

- **Seharusnya:**
  - `apps/web-investor`: masuk lewat **undangan email** → buat kata sandi → ~~**kode verifikasi email** di perangkat baru (IV-9)~~ **(dibatalkan 2/12, ERP-0256: tanpa verifikasi perangkat)**. Undangan memakai `auth.user_invitations` tipe `investor` (ADR-0033, G15): klaim memberi app role `investor` dan mengisi `investor.investors.user_id`; gerbang login (ADR-0018) dibuka untuk investor di portal investor saja.
  - **Tautan undangan investor membuka `apps/web-investor`, bukan `apps/web-admin`** (G19, 2/12). Sekarang semua tautan dibangun `${APP_WEB_URL}/invite/<token>` (`apps/backend/src/app/user/adapters/queue-mailer.ts:30`, juga `logger-mailer.ts:26`); undangan tipe `investor` memakai alamat dasar portal investor (usulan env `INVESTOR_WEB_URL` di `config/loaders/config.loader.ts` dan `.env.example`), halaman klaim `apps/web-investor` (rute `/invite/$token`), lalu masuk ke dasbor investor. Halaman klaim web-admin menolak token tipe `investor`.
  - **Tampilan memakai `packages/ui` seperti web-admin** (G20, 2/12): `apps/web-investor` bergantung pada `@ims-erp/ui` (komponen shadcn bersama, `@import '@ims-erp/ui/globals.css'`, Tailwind v4 lewat `@tailwindcss/vite`), `@ims-erp/locales` (en/id) dan `@ims-erp/common` (uang, hak akses), sama dengan `apps/web-admin` dan `apps/web-employee`; tidak membuat pustaka komponen atau gaya sendiri. Templat Vite (`App.css`, `assets/`, `index.css` bawaan) dibuang. Komponen yang belum ada (mis. grafik dasbor) ditambahkan ke `packages/ui` (bagian bersama K11), bukan di aplikasi.
  - **Request dari portal (IV-8 diubah 2/12):** form tambah modal (jumlah, tanggal transfer, bukti) dan penarikan modal; investor melihat statusnya (diajukan / diterima / ditolak + alasan / dibayar).
  - **Satu halaman dasbor analitik**: kartu ringkas, grafik, rincian bagi hasil, pinjaman, proyek didanai, kinerja ringkas yang dipublikasikan, riwayat setoran; saringan tahun; ekspor PDF (berkop) dan Excel (IV-10, bagian 3a).
  - Investor hanya melihat datanya sendiri (cek di server).
- **Sekarang:** `apps/web-investor/src/App.tsx` templat Vite kosong; tidak ada di compose/CI (`docker-compose.yml`, `.github/workflows/` tanpa `web-investor`); app role `investor` sudah ada (`packages/common/src/authorization/erp-permissions.ts:344, 461`; riwayat ADR-0018, tidak perlu dibuka).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/app/investor/controllers/investor-portal.controller.ts` **(baru)** | Prefix `/investors/portal/v1`, guard app role `investor` (pola `src/authorization/portal-auth.ts`, dicek saat desain) |
| backend | `src/providers/better-auth/plugins/email-otp.auth.ts`, `src/app/user/services/invitation.service.ts` | Undangan investor + verifikasi perangkat baru (dicek saat desain) |
| backend (G19) | `src/app/user/adapters/queue-mailer.ts`, `logger-mailer.ts`, `config/loaders/config.loader.ts`, `apps/backend/.env.example` | Tautan undangan tipe `investor` ke `INVESTOR_WEB_URL`, bukan `APP_WEB_URL` |
| portal (G19) | `apps/web-investor/src/` rute klaim `/invite/$token`; web-admin halaman klaim menolak token `investor` | Klaim di portal investor |
| portal (G20) | `apps/web-investor/package.json` (`@ims-erp/ui`, `@ims-erp/locales`, `@ims-erp/common`, `tailwindcss`, `@tailwindcss/vite`), `vite.config.ts`, `src/index.css` (`@import '@ims-erp/ui/globals.css'`), hapus `App.css` dan `assets/` templat; pola `apps/web-admin` / `apps/web-employee` | UI bersama `packages/ui` |
| backend | `src/app/investor/services/investor-dashboard.service.ts` **(baru)** | Agregat dasbor + ekspor XLSX/PDF |
| portal | `apps/web-investor/src/` (router, auth-client, i18n, `routes/login`, `routes/index` dasbor) | Bangun aplikasi (pola `apps/web-employee`) |
| deploy | `apps/web-investor/Dockerfile` **(baru)**, `docker-compose.yml`, `.github/workflows/main-{test-and-build,deploy}-web-investor.yml` **(baru)** | Deploy |
| locale | `packages/locales/src/{en,id}/investor.ts` **(baru, bila namespace baru)** | Teks |
| test | `test/unit/investor-portal.test.ts` **(baru)**; test web-investor **(baru)** | Kepemilikan data, ekspor |

- **Skema/migrasi:** lihat M11-4.
- **Test:** di atas.
- **UAT:**
  1. Aqim mengundang Budi → email masuk → tautan membuka **portal investor** (bukan web-admin) → Budi membuat kata sandi → kode verifikasi di perangkat baru. Token investor yang dibuka di web-admin ditolak.
  2. Dasbor menampilkan dana, sisa pinjaman, bagi hasil 2026 dengan rincian.
  3. Ekspor PDF berkop dan Excel per bagian terunduh.
  4. Budi tidak bisa membuka data investor lain (ganti id di URL → ditolak).
- **Bergantung pada:** M11-5, M11-6, P7-7 (SMTP, Chromium).

**Progres:** ✅ Selesai · PR #265 (ERP-0254) dan #267 (ERP-0256, verifikasi perangkat dibatalkan) di `main`; [`uat/M11-7.md`](uat/M11-7.md) Valid semua (test, browser 2/12 lewat ERP-0256, lalu browser 3/12: dasbor, rincian, Excel, PDF berkop dengan Chromium lokal, batas data). Butir O2, O3 tetap terbuka.

- [x] Gate 1/2 dijalankan (grill Q5–Q7, Q16–Q18, Q22, Q23, Q28)
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` (namespace baru `investor`) + teks bantuan
- [x] Seeder diperbarui dan dijalankan dua kali (A-10): Budi sudah klaim, Sari undangan pending
- [x] Cek otomatis hijau (typecheck, lint, test, build web-investor; `validate-dbml` OK)
- [x] UAT [`uat/M11-7.md`](uat/M11-7.md) Valid semua, perbaikan tertutup (browser 2026-12-03; O1 ditutup, O2 dan O3 bukan langkah UAT)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #265, #267

---

**Prompt AI (salin):**

```text
Kerjakan M11-7 Portal investor.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian M11-7 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: src/app/investor/controllers/investor-portal.controller.ts, src/providers/better-auth/plugins/email-otp.auth.ts, src/app/user/services/invitation.service.ts, src/app/investor/services/investor-dashboard.service.ts, apps/web-investor/src/, routes/login, routes/index, apps/web-investor/Dockerfile, docker-compose.yml, packages/locales/src/{en,id}/investor.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: .github/workflows/main-{test-and-build,deploy}-web-investor.yml, test/unit/investor-portal.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M11-7 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M11-7.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

## Portal karyawan

### PK-9 Layar admin kunjungan lokasi (Tinggi, KF-E1)

- **Seharusnya:** di web-admin, Aqim melihat **semua** check-in lokasi (termasuk karyawan kantor yang ditugaskan): saring per orang, proyek, tanggal; swafoto, jarak, peta (KL 6.4).
- **Sekarang:** daftar hanya di portal: milik sendiri `GET /projects/me/site-attendance` dan semua orang **hanya PIC** `GET /projects/me/projects/:id/site-attendance` (`src/app/project/controllers/portal-project.controller.ts:110-118`, prefix `/projects/me` `:48-52`); tabel `project.site_attendances` dengan `selfie_key` (`drizzle/schemas/project.schema.ts:953-977`). Modul `project` milik Dafrin.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/app/project/controllers/project.controller.ts` (Bersama, K11/PR ke Dafrin) | `GET /projects/site-attendance` (hak `attendance:read` atau `project:read`, dicek saat desain) |
| backend | `src/app/project/services/site-attendance.service.ts`, repository terkait | `listAll(filter)` + URL swafoto bertanda tangan |
| web-admin | `routes/_authed/hr/site-visits/index.tsx` **(baru)**, `components/hr/site-visit-list.tsx` **(baru)**, `lib/project-api.ts` | Tabel + pratinjau foto + tautan peta |
| web-admin | `components/sidebar/nav-config.ts` | Menu di SDM |
| locale | `packages/locales/src/{en,id}/hr.ts` | Teks |
| test | `test/unit/site-attendance.service.test.ts` | Saringan, hak |
| docs | `docs/architecture/role-permission.md` (generator) | Rute |

- **Skema/migrasi:** tidak.
- **Test:** di atas.
- **UAT:**
  1. Aqim → SDM → Kunjungan lokasi → tampil check-in hari ini dengan swafoto dan jarak.
  2. Saring proyek tertentu → hanya kunjungan proyek itu.
  3. Teknisi tidak bisa membuka halaman ini.
- **Bergantung pada:** persetujuan Dafrin (modul `project`).

**Progres:** ✅ Kode selesai (ERP-0236, branch `feat/erp-0236-pk-9-site-visits`, dikerjakan Dafrin untuk Oki); [`uat/PK-9.md`](uat/PK-9.md) Valid semua, tanpa temuan. Perubahan modul `project` disetujui Dafrin 2026-12-01.

Hasil Gate 2 (dijawab Dafrin 2026-12-01): hak `attendance:read` (Pemilik + SDM; `project:read` tidak dipakai karena Teknisi memegangnya); peta berupa tautan Google Maps; saringan dibuka pada hari ini dan bisa rentang. Rute akhir: `GET /projects/site-attendance` (`from`, `to`, `projectId`, `employeeId`, `status`; nama karyawan lewat kontrak HR `names()`, URL swafoto bertanda tangan). File tambahan di luar daftar: `project/contracts/site-attendance.contract.ts`, `site-attendance.repository.interface.ts`, `repositories/site-attendance.repository.ts`, web `components/layout/build-crumbs.ts`, `packages/locales/src/{en,id}/nav.ts`, test `test/authorization/dashboard-aggregates.test.ts` (token layanan didaftarkan).

**Pengembangan berikutnya (permintaan Dafrin 2026-12-01):** peta tertanam di halaman Kunjungan lokasi memakai **Leaflet**, menggantikan tautan Google Maps.

- [x] Gate 1/2: skema tidak berubah (`docs/database/` dibaca, tidak diubah); grill 3 pertanyaan dijawab Dafrin (lihat di atas)
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder: tidak perlu (kunjungan dari portal dan seeder portal-demo)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/PK-9.md`](uat/PK-9.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

**Prompt AI (salin):**

```text
Kerjakan PK-9 Layar admin kunjungan lokasi.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian PK-9 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: src/app/project/controllers/project.controller.ts, src/app/project/services/site-attendance.service.ts, routes/_authed/hr/site-visits/index.tsx, components/hr/site-visit-list.tsx, lib/project-api.ts, components/sidebar/nav-config.ts, packages/locales/src/{en,id}/hr.ts, docs/architecture/role-permission.md.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/unit/site-attendance.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri PK-9 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/PK-9.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### PK-10 Menu portal per penempatan dan freelance (Tinggi, KL-2, KL-5, KL-10)

- **Seharusnya:**
  - Menu mengikuti **penempatan** (Kantor: absen kantor; Lapangan: check-in lokasi) dan **jenis Freelance** (tanpa cuti, lembur, jadwal, slip gaji; dengan Rekap upah) (KL 6.2).
  - Kartu **"Hari ini"** mengikuti keadaan hari (tugas lapangan, sudah hadir, cuti) (KL 6.1); menu Kasbon hanya untuk yang punya tugas proyek aktif atau kasbon terbuka (KL-10).
  - Pekerja Lepas melihat proyek yang ditugaskan, pinjam alat, kasbon, tanpa tiket (KL-6, P7-4).
- **Sekarang:** menu tetap untuk semua (`components/sidebar/portal-nav.ts:57-80`: cuti, lembur, slip gaji); `human_resource.employees.employment_type` tanpa `freelance` dan tanpa kolom penempatan (`apps/backend/drizzle/schemas/human-resource.schema.ts:137, 165-166`; skema oleh Dafrin B-45).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/app/human-resource/services/employee-portal.service.ts`, `src/app/human-resource/controllers/employee-portal.controller.ts` (Dafrin, B-45) | Profil portal memuat `placement`, `employmentType`, `hasActiveProjectTask` |
| portal | `components/sidebar/portal-nav.ts`, `components/sidebar/portal-sidebar.tsx`, `portal-bottom-bar.tsx` | Saring menu per profil |
| portal | `routes/_authed.index.tsx` | Kartu "Hari ini" |
| portal | `routes/_authed.wages.tsx` **(baru)** | Rekap upah freelance (data B-45/M09-18) |
| portal | `lib/portal-api.ts`, `lib/portal-guard.ts` | Profil + guard rute (cuti dll. ditolak untuk freelance) |
| locale | `packages/locales/src/{en,id}/employee.ts` | Teks kartu dan pesan KL 6.3 |
| test | `test/unit/employee-portal.service.test.ts`; test web-employee **(baru)** | Menu per profil |

- **Skema/migrasi:** tidak di bagian Oki (kolom penempatan/freelance oleh Dafrin di B-45, `docs.dbml` dulu).
- **Test:** di atas.
- **UAT:**
  1. Login Ade (Freelance) → tidak ada Cuti, Lembur, Slip gaji; ada Rekap upah dan Proyek saya.
  2. Bilal (Kantor) yang punya tugas proyek hari ini → kartu "Tugas lapangan: {proyek}" + tombol Check-in di lokasi; menu Kasbon tampil.
  3. Karyawan kantor tanpa tugas → kartu Absen kantor Masuk/Pulang; menu Kasbon tidak tampil.
- **Bergantung pada:** B-45 (Dafrin), P7-4, M09-18.

**Progres:** ✅ Kode selesai (ERP-0237, branch `feat/erp-0237-pk-10-portal-menu`, dikerjakan Dafrin untuk Oki); [`uat/PK-10.md`](uat/PK-10.md) Valid semua, tanpa temuan.

Catatan "Sekarang" di atas sudah lama: B-45 (penempatan, freelance) dan M09-18 (`/wages`) sudah di `main` sebelum tugas ini. Yang dibuat: konteks portal memuat `placement`, `employmentType`, `activeTaskProjects` (lewat `ProjectLookupService.activeTaskProjects`); menu per karyawan (`portal-nav.ts` `show`, `usePortalMenuFacts`), gerbang rute `PortalRouteGate`, kartu "Hari ini" `components/home/today-card.tsx`; seeder `portal-menu-demo.seeder.ts` (Ade, Bilal, Bella) + orang uji `ade`. Keputusan bawaan (Gate 2): tugas lapangan = tugas terbuka di proyek aktif tanpa tanggal; kasbon terbuka = Draf/Menunggu/Disetujui/Dicairkan; check-in lokasi tetap di halaman proyek. Belum: alamat lokasi, tombol peta, jam mulai lapangan di kartu (bisa bersama peta Leaflet PK-9).

- [x] Gate 1/2: skema tidak berubah (`docs/database/` dibaca, tidak diubah); keputusan bawaan di atas
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder `portal-menu-demo.seeder.ts` dijalankan dua kali (3 karyawan + 2 tugas, lalu 0)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/PK-10.md`](uat/PK-10.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

**Prompt AI (salin):**

```text
Kerjakan PK-10 Menu portal per penempatan dan freelance.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian PK-10 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: src/app/human-resource/services/employee-portal.service.ts, src/app/human-resource/controllers/employee-portal.controller.ts, components/sidebar/portal-nav.ts, components/sidebar/portal-sidebar.tsx, portal-bottom-bar.tsx, routes/_authed.index.tsx, routes/_authed.wages.tsx, lib/portal-api.ts, lib/portal-guard.ts, packages/locales/src/{en,id}/employee.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/unit/employee-portal.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri PK-10 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/PK-10.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### PH-PORTAL Portal karyawan: kasbon, riwayat lokasi, lupa sandi, radius (Tinggi, OB13, OG1–OG3, PK-1)

- **Seharusnya:**
  - Halaman **Kasbon** di portal: ajukan dan lihat kasbon sendiri; dicairkan Aqim (OB13/RO6, KL-10).
  - Pekerja non-PIC melihat **riwayat absen lokasinya sendiri** (OG2).
  - Halaman **lupa kata sandi** (OG3).
  - Absen lokasi di luar radius **ditolak**, saat check-in **dan** check-out; petunjuk radius dari setting (OG1, PK-1).
- **Sekarang:** tautan `/forgot-password` tanpa rute (`apps/web-employee/src/components/form/login-form.tsx:182`; rute di `routes/` tidak ada); di luar radius dicatat `out_of_range`, tidak ditolak (`src/app/project/services/site-attendance.service.ts:65-70, 119-176`), check-out tanpa cek radius (`:187`); `listMine` sudah ada di backend (`portal-project.controller.ts:110`, cek "tugas saya" di `routes/_authed.projects.$projectId.tsx:193`); tidak ada rute kasbon portal (kasbon hanya `guards: 'erp'`, `src/app/finance/controllers/employee-advance.controller.ts:23`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `src/app/finance/controllers/employee-portal-finance.controller.ts` **(baru, sama dengan M09-19)** | Kasbon sendiri |
| backend | `src/app/project/services/site-attendance.service.ts` (Bersama, PR ke Dafrin) | Tolak di luar radius pada check-in/out |
| portal | `routes/_authed.advances.tsx` **(baru)**, `routes/forgot-password.tsx` **(baru)**, `routes/reset-password.tsx` **(baru)**, `routes/_authed.projects.$projectId.tsx`, `routes/_authed.attendance.tsx` | Layar |
| portal | `components/sidebar/portal-nav.ts`, `lib/portal-api.ts`, `lib/auth-client.ts` | Menu + `requestPasswordReset` Better Auth |
| locale | `packages/locales/src/{en,id}/employee.ts`, `api.ts` | Pesan radius KL 6.3 |
| test | `test/unit/site-attendance.service.test.ts`, `test/finance/employee-advances.test.ts` | Tolak radius; kasbon portal milik sendiri |

- **Skema/migrasi:** tidak.
- **UAT:**
  1. Fahri check-in 300 m dari lokasi (radius 100 m) → ditolak dengan jarak dan batas.
  2. Fahri (non-PIC) membuka tab kunjungan saya → riwayatnya tampil.
  3. Lupa kata sandi → email reset → masuk dengan kata sandi baru.
  4. Fahri mengajukan kasbon di portal → Aqim melihatnya di Keuangan.
- **Bergantung pada:** P7-7 (SMTP), M09-7, persetujuan Dafrin (site attendance).

**Progres:** ✅ Kode selesai (ERP-0235, branch `feat/erp-0235-ph-portal`, dikerjakan Dafrin untuk Oki); [`uat/PH-PORTAL.md`](uat/PH-PORTAL.md) Valid semua, tanpa temuan. Perubahan absensi lokasi (modul `project`) disetujui Dafrin 2026-12-01.

Hasil Gate 2 (dijawab Dafrin 2026-12-01): kasbon portal langsung diajukan (tanpa draf); karyawan boleh menarik kasbonnya selama belum disetujui; absen di luar radius ditolak tanpa dicatat (baris `out_of_range` lama tetap). Rute akhir: `GET/POST /finance/me/advances`, `POST /finance/me/advances/:id/cancel` (penjaga `employee-portal`, kelayakan KL-10/FU12 di service), `GET /projects/me/site-attendance/radius`; portal `/advances`, `/forgot-password`, `/reset-password` (form sama dengan web-admin). File tambahan di luar daftar: `finance/contracts/employee-advance.contract.ts`, `finance/services/employee-advance.service.ts`, `finance/index.ts`, `project/errors/project.errors.ts`, `project/controllers/portal-project.controller.ts`, portal `components/projects/selfie-capture.tsx`, `lib/project-api.ts`, `components/form/{forgot,reset}-password-form.tsx`, `components/layout/build-crumbs.ts`, `packages/locales/src/{en,id}/nav.ts`. Seeder: tidak ada data baru (data M09-7 dan portal-demo dipakai).

- [x] Gate 1/2: skema tidak berubah (`docs/database/` dibaca, tidak diubah); grill 3 pertanyaan dijawab Dafrin (lihat di atas)
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder: tidak perlu data baru (Fahri, tugas dan kasbon dari seeder M09-7; dijalankan di database dev 1/12)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/PH-PORTAL.md`](uat/PH-PORTAL.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

---

**Prompt AI (salin):**

```text
Kerjakan PH-PORTAL Portal karyawan: kasbon, riwayat lokasi, lupa sandi, radius.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian PH-PORTAL (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: src/app/finance/controllers/employee-portal-finance.controller.ts, src/app/project/services/site-attendance.service.ts, routes/_authed.advances.tsx, routes/forgot-password.tsx, routes/reset-password.tsx, routes/_authed.projects.$projectId.tsx, routes/_authed.attendance.tsx, components/sidebar/portal-nav.ts, lib/portal-api.ts, lib/auth-client.ts, packages/locales/src/{en,id}/employee.ts, api.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/unit/site-attendance.service.test.ts, test/finance/employee-advances.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri PH-PORTAL terpenuhi; buat docs/adjustment/5-pengerjaan/uat/PH-PORTAL.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

## Halaman lain dari peta halaman (Oki)

### PH-MASUK Halaman Masuk tanpa Google, pesan nonaktif (Tinggi, K13, OA3, OA14)

- **Seharusnya:** tombol Google dihapus di web-admin dan portal karyawan (K13, OA3; M12-4, PK-8); pesan login akun **nonaktif** berbeda dari akun yang **belum klaim undangan** (OA14; M12-9). Provider Google tetap untuk portal pelanggan (OA4, Dafrin).
- **Sekarang:** `signIn.social({ provider: 'google' })` di `apps/web-admin/src/components/form/login-form.tsx:98` dan `apps/web-employee/src/components/form/login-form.tsx:99`; satu kunci `auth.accountNotActive` untuk semua status (`src/providers/better-auth/options/session.auth.ts:46-49`, `ac/login-gate.ts:49`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| web-admin | `components/form/login-form.tsx`, `lib/last-login.ts` | Hapus tombol dan "terakhir dipakai Google" |
| portal | `apps/web-employee/src/components/form/login-form.tsx`, `lib/last-login.ts` | Sama |
| backend | `src/providers/better-auth/ac/login-gate.ts`, `options/session.auth.ts` | Kode `ACCOUNT_DEACTIVATED` vs `INVITATION_PENDING` |
| locale | `packages/locales/src/{en,id}/api.ts`, `auth.ts` | Dua pesan; hapus kunci Google yang mati |
| test | `test/unit/login-gate.test.ts`, `test/authorization/login-gate.guard.test.ts`, `test/unit/google-login-hardening.auth.test.ts` | Pesan berbeda |

- **Skema/migrasi:** tidak.
- **UAT:** halaman Masuk tanpa tombol Google (kedua aplikasi); akun nonaktif → "Akun dinonaktifkan, hubungi Pemilik"; akun undangan belum diklaim → "Selesaikan undangan dari email".
- **Bergantung pada:** — .

**Progres:** ✅ Kode selesai (ERP-0223, branch `feat/erp-0223-ph-masuk`, dikerjakan Dafrin untuk Oki); [`uat/PH-MASUK.md`](uat/PH-MASUK.md) Valid semua, tanpa temuan. Tambahan di luar daftar file: plugin `plugins/pending-invitation.auth.ts` (akun undangan tidak punya kata sandi, jadi pesannya harus keluar sebelum cek kata sandi) dan `options/account-link.auth.ts` (kode baru).

- [x] Gate 1/2: tidak menyentuh skema/modul (hanya Better Auth provider, form login, locale)
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder: tidak perlu (tidak ada data baru; uji memakai akun undangan dan akun dev yang ada)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/PH-MASUK.md`](uat/PH-MASUK.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

**Prompt AI (salin):**

```text
Kerjakan PH-MASUK Halaman Masuk tanpa Google, pesan nonaktif.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian PH-MASUK (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: components/form/login-form.tsx, lib/last-login.ts, apps/web-employee/src/components/form/login-form.tsx, src/providers/better-auth/ac/login-gate.ts, options/session.auth.ts, packages/locales/src/{en,id}/api.ts, auth.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/unit/login-gate.test.ts, test/authorization/login-gate.guard.test.ts, test/unit/google-login-hardening.auth.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri PH-MASUK terpenuhi; buat docs/adjustment/5-pengerjaan/uat/PH-MASUK.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### PH-UNDANG Pengguna / Undang (Tinggi, OA12, OA13, K12)

- **Seharusnya:** hanya Pemilik mengundang (OA12, hak di P7-4); isian organisasi dihapus dari dialog (K12); dialog konfirmasi untuk hapus undangan dan nonaktifkan pengguna (OA13).
- **Sekarang:** dialog punya pemilih organisasi (`components/invite/invite-dialog.tsx:57-60`); hapus undangan tanpa konfirmasi (`components/admin/pending-invitations-panel.tsx:194-198`); nonaktifkan langsung dari menu baris (`routes/_authed/admin/users/index.tsx:568-573`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| web-admin | `components/invite/invite-dialog.tsx` | Hapus pemilih organisasi (pakai organisasi tunggal) |
| web-admin | `components/admin/pending-invitations-panel.tsx`, `routes/_authed/admin/users/index.tsx` | `confirm-dialog.tsx` |
| backend | `src/app/user/services/invitation.service.ts` | Isi organisasi tunggal bila tidak dikirim |
| backend | `src/app/user/contracts/organization-slug-resolver.port.ts`, `src/app/organization/adapters/organization-slug-resolver.ts` | **(ditambah 30/11)** `resolveSoleOrganizationId()`: sumber "organisasi tunggal" untuk service (null bila 0 atau lebih dari 1 organisasi hidup) |
| locale | `packages/locales/src/{en,id}/admin.ts` | Teks konfirmasi |
| test | `test/unit/invitation.service.test.ts` | Tanpa organisasi → organisasi tunggal |
| backend | `src/app/user/controllers/invitation.controller.ts` | **(ditambah 30/11, ERP-0212, F2)** guard `invitation:create`/`invitation:cancel` menggantikan admin aplikasi; bukan admin dikunci ke organisasi terpilih |
| backend | `src/app/user/adapters/better-auth-user-management.ts` | **(ditambah 30/11, ERP-0212, F3)** cabut sesi lewat `internalAdapter.deleteUserSessions` |
| web-admin | `components/sidebar/nav-config.ts`, `routes/_authed/admin.tsx` | **(ditambah 30/11, ERP-0212, F2)** menu dan halaman Pengguna untuk Pemilik |
| test | `test/authorization/invitation-authorization.test.ts` (baru), `test/authorization/test-app.ts`, `test/unit/user-management-gateway.test.ts` (baru), web-admin `test/unit/route-guard.test.ts` | **(ditambah 30/11, ERP-0212)** |

- **Skema/migrasi:** tidak.
- **UAT:** SDM tidak melihat tombol Undang; Aqim mengundang tanpa memilih organisasi; Hapus undangan dan Nonaktifkan meminta konfirmasi.
- **Bergantung pada:** P7-4, M12-2.
- **Keputusan grill 30/11:** undangan tingkat aplikasi (tanpa organisasi) dihapus total; backend mengisi organisasi tunggal lewat port, bila tidak tepat satu organisasi hidup → `InvalidInvitationError` yang sudah ada; tab Massal memakai format `email, nama, peran`, kolom `organizationSlug` di file diabaikan; **Batalkan** undangan ikut meminta konfirmasi; tanpa seeder baru (undangan dibuat lewat UI saat UAT). **Tugas baru (di luar PH-UNDANG):** templat unduhan undangan (`/admin/invitations/template`) masih memuat kolom `organizationSlug`.

**Progres:** ✅ Selesai (1/12): Unggah file diuji di browser; F8 (pesan kesalahan baris dari file berbahasa Inggris) ditutup di ERP-0234, branch `fix/erp-0234-ph-undang-sheet-errors`; [`uat/PH-UNDANG.md`](uat/PH-UNDANG.md) Valid semua. Riwayat: #210 dan #213 (ERP-0212) di `main`; putaran 3 (30/11, Mailpit) menutup klaim dari email dan bahasa `en`, menemukan F6 (undangan tetap tertunda setelah klaim) dan F7 (tanggal dibuat maju 7 jam), diperbaiki di `fix/ph-undang-claim-accepted` (ERP-0222, dikerjakan Dafrin). Terbuka: klik **Unggah file** di browser (langkah 4, logika sudah Valid).

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul" (tidak menyentuh skema; port lintas modul user→organization diperluas satu metode)
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [ ] Seeder diperbarui dan dijalankan dua kali (A-10): tidak ada data baru (keputusan grill); undangan dibuat lewat UI saat UAT
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/PH-UNDANG.md`](uat/PH-UNDANG.md) Valid semua, perbaikan tertutup (putaran 4, 1/12)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #210; ERP-0212 belum di-push

**Prompt AI (salin):**

```text
Kerjakan PH-UNDANG Pengguna / Undang.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian PH-UNDANG (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: components/invite/invite-dialog.tsx, components/admin/pending-invitations-panel.tsx, routes/_authed/admin/users/index.tsx, src/app/user/services/invitation.service.ts, packages/locales/src/{en,id}/admin.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: test/unit/invitation.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri PH-UNDANG terpenuhi; buat docs/adjustment/5-pengerjaan/uat/PH-UNDANG.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### PH-IMPOR Impor data awal, modul Oki (Tinggi, L-12, NM-1, NM-2)

- **Seharusnya:** templat Excel, unggah, **semua baris diperiksa**, semua-atau-tidak, kesalahan per baris (NM-1). Bagian Oki: daftar akun + saldo awal + piutang/utang awal, aset (NM-2). Pelanggan/pemasok/barang/karyawan oleh Dafrin.
- **Sekarang:** templat CSV saldo awal subledger sudah ada (`src/app/finance/controllers/ledger.controller.ts:416-421`, `src/app/finance/services/opening-subledger.service.ts`); pola XLSX templat ada di HR (`src/app/human-resource/controllers/attendance.controller.ts:47`).
- **File yang diubah:** `src/app/finance/controllers/ledger.controller.ts`, `src/app/finance/services/opening-balance.service.ts`, `opening-subledger.service.ts`, `src/app/finance/services/account.service.ts` (impor akun), `src/app/inventory/controllers/item-operations.controller.ts` + service impor aset **(baru)**, `components/finance/opening-balance-page.tsx`, `components/assets/asset-register-list.tsx`, komponen impor bersama **(baru, bentuk dari P7-6)**, `packages/locales/src/{en,id}/finance.ts`, `assets.ts`, test `test/finance/opening-subledger.test.ts` + test impor aset **(baru)**.
- **Skema/migrasi:** tidak.
- **UAT:** unggah templat akun dengan satu baris salah → tidak ada yang masuk, kesalahan menyebut baris; perbaiki → semua masuk.
- **Bergantung pada:** P7-6 (komponen form/kesalahan bersama), P7-3 untuk stok awal (Dafrin).

**Progres:** ✅ Selesai: PR 1 Keuangan #247 (ERP-0239) dan PR 2 Aset (ERP-0240, branch `feat/erp-0240-ph-impor-assets`), dikerjakan Dafrin untuk Oki; [`uat/PH-IMPOR.md`](uat/PH-IMPOR.md) Valid semua. PR 2: `inventory/services/asset-import.service.ts` **(baru)**, `IItemRepository.serialsTaken`, rute `GET/POST /inventory/items/import[/template]` (`asset:create`), tombol Impor di Register aset (`OPENING_IMPORTS.assets`); hanya register, tanpa jurnal (kapitalisasi lewat run penyusutan M06-14).

Hasil Gate 2 (dijawab Dafrin 2026-12-01): dipecah 2 PR (Keuangan, lalu aset); kode akun yang sudah ada ditolak sebagai kesalahan baris; impor saldo awal mengganti draf yang belum diposting (ditolak bila batch sudah diposting); aset dikapitalisasi lewat run penyusutan bulanan (M06-14), tanpa jurnal saat impor. PR 1: `finance/services/opening-import.service.ts` **(baru)** (akun + saldo awal, memakai `@shared/import` dari L-12-D), rute `GET/POST /finance/ledger/accounts/import[/template]`, `GET/POST /finance/ledger/opening-balances/import[/template]` (`?asOfDate`), templat piutang/utang awal `.xlsx` (`/subledger/template`, impor menerima `.xlsx`/`.csv`), `upsertOpeningBalanceDraft` (indeks unik akun+tanggal menghitung baris terhapus), web: tombol Impor di Daftar akun dan Saldo awal (`components/finance/opening-balance-import.tsx`, `OPENING_IMPORTS.accounts/openingBalances`). Seeder: tidak perlu (templat). Komponen impor bersama dari L-12-D dipakai ulang, bukan dibuat baru.

- [x] Gate 1/2: skema tidak berubah (`docs/database/` dibaca, tidak diubah); grill 4 pertanyaan dijawab Dafrin
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder: tidak perlu (data datang dari templat)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/PH-IMPOR.md`](uat/PH-IMPOR.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

**Prompt AI (salin):** tugas ini penunjuk; pakai prompt di entri yang dirujuk.

### PH-LAPHARIAN Portal: laporan harian (Tinggi, B-44 Dafrin + Oki)

- **Seharusnya:** layar portal mengisi laporan harian, tanda "belum diisi", susulan maks. 2 hari (B-44, KL 6.1). Backend dan aturan oleh Dafrin; layar portal oleh Oki.
- **Sekarang:** tabel laporan harian di schema `project` (`apps/backend/drizzle/schemas/project.schema.ts`, dicek nama tabel saat desain); portal belum punya rute laporan (`apps/web-employee/src/routes/`).
- **File yang diubah:** `apps/web-employee/src/routes/_authed.reports.tsx` **(baru)**, `components/sidebar/portal-nav.ts`, `routes/_authed.index.tsx` (kartu), `lib/project-api.ts`, `packages/locales/src/{en,id}/employee.ts`.
- **Skema/migrasi:** tidak di bagian Oki.
- **UAT:** isi laporan hari ini → kartu Beranda "Sudah diisi pukul …"; laporan 3 hari lalu tidak bisa disusul.
- **Bergantung pada:** B-44 (Dafrin).

**Progres:** ✅ Selesai (ERP-0238, branch `feat/erp-0238-ph-lapharian`, dikerjakan Dafrin untuk Oki); [`uat/PH-LAPHARIAN.md`](uat/PH-LAPHARIAN.md) Valid semua, tanpa temuan.

Catatan "Sekarang" di atas sudah lama: layar portal `/reports` (isi, belum diisi, susulan 2 hari, ringkasan) sudah dibangun di B-44 (#199, ERP-0201; tabel di schema `human_resource`). Yang ditambahkan: kartu Beranda "Laporan harian" (`components/home/work-report-card.tsx`: hari ini sudah/belum diisi + tombol Isi laporan, hari susulan bertanda kuning, KL 6.1). Tanpa skema, tanpa rute baru, seeder tidak berubah.

- [x] Gate 1/2: tidak menyentuh skema/modul (hanya layar portal)
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder: tidak perlu (demo laporan kerja B-44, karyawan PK-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/PH-LAPHARIAN.md`](uat/PH-LAPHARIAN.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

**Prompt AI (salin):** tugas ini penunjuk; pakai prompt di entri yang dirujuk.

### PH-WA Profil pengguna: nomor WA staf (Tinggi, B-46)

- **Seharusnya:** staf mengisi nomor WhatsApp di profil sebagai penerima pesan n8n (B-46, N8-3).
- **Sekarang:** kolom `phone` ada di `auth.users` (`apps/backend/drizzle/schemas/auth.schema.ts:61-63`); form profil `apps/web-admin/src/components/profile/profile-edit-form.tsx` (dicek apakah sudah memuat telepon).
- **File yang diubah:** `components/profile/profile-edit-form.tsx` (`type="tel"`), `src/app/user/services/user.service.ts` + kontrak, `packages/locales/src/{en,id}/account.ts`, `test/unit/user.service.test.ts`.
- **Skema/migrasi:** tidak (kolom ada).
- **UAT:** Bella mengisi 0812… di profil → tersimpan dalam format E.164; pesan uji n8n masuk.
- **Bergantung pada:** B-46 (Dafrin), X-14.

**Progres:** ⬜ Belum

- [ ] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [ ] Kode + test sesuai "File yang diubah"
- [ ] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [ ] Seeder diperbarui dan dijalankan dua kali (A-10)
- [ ] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [ ] UAT [`uat/PH-WA.md`](uat/PH-WA.md) Valid semua, perbaikan tertutup
- [ ] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

**Prompt AI (salin):** tugas ini penunjuk; pakai prompt di entri yang dirujuk.

### PH-DASBOR Dasbor (Sedang, RD1–RD3, OF1–OF3)

Bukan Tinggi; dicatat karena baris O di peta halaman. M01-1..M01-4 semuanya Rendah/Sedang.

- **Seharusnya:** kartu per role dan baris "Hari ini" (RD1–RD3); tautan disembunyikan bila tidak berhak (OF1); lencana "Sementara" dihapus (OF2); `dashboard:read` diperiksa (OF3).
- **Sekarang:** lencana tetap `widget.profit.provisional` (`components/dashboard/dashboard-page.tsx:346`); rute dasbor tanpa cek hak (`routes/_authed.index.tsx:14-28`).
- **File yang diubah:** `components/dashboard/dashboard-page.tsx`, `dashboard-shared.tsx`, `routes/_authed.index.tsx`, `lib/dashboard-api.ts`, `packages/locales/src/{en,id}/dashboard.ts`, `test/authorization/dashboard-aggregates.test.ts`.
- **Skema/migrasi:** tidak.
- **UAT:** login Penjualan → tidak ada tautan Stok yang berujung 403; kartu Laba tanpa "Sementara".
- **Bergantung pada:** P7-4; kartu modul Dafrin (RD1).

**Progres:** ⬜ Belum

- [ ] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [ ] Kode + test sesuai "File yang diubah"
- [ ] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [ ] Seeder diperbarui dan dijalankan dua kali (A-10)
- [ ] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [ ] UAT [`uat/PH-DASBOR.md`](uat/PH-DASBOR.md) Valid semua, perbaikan tertutup
- [ ] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

---

**Prompt AI (salin):** tugas ini penunjuk; pakai prompt di entri yang dirujuk.

## Lintas modul

### X-1 Autentikasi dan organisasi (Tinggi)

Pecah ke [M12-2](#m12-2-k12-satu-organisasi-tambah-organisasi-dimatikan-tinggi-oa1-oa2), [PH-MASUK](#ph-masuk-halaman-masuk-tanpa-google-pesan-nonaktif-tinggi-k13-oa3-oa14), [PH-UNDANG](#ph-undang-pengguna--undang-tinggi-oa12-oa13-k12), [P7-4](#p7-4-hak-role-baru-tinggi-k2-k2b-k2d-ro1-ro4-oa8-oa12-kl-6-kl-10-b4). Portal pelanggan (OA4) di Dafrin.

**Progres:** ikut [M12-2](#m12-2-k12-satu-organisasi-tambah-organisasi-dimatikan-tinggi-oa1-oa2) (🧪), [PH-MASUK](#ph-masuk-halaman-masuk-tanpa-google-pesan-nonaktif-tinggi-k13-oa3-oa14) (⬜), [PH-UNDANG](#ph-undang-pengguna--undang-tinggi-oa12-oa13-k12) (🔄), [P7-4](#p7-4-hak-role-baru-tinggi-k2-k2b-k2d-ro1-ro4-oa8-oa12-kl-6-kl-10-b4) (✅ #185).

**Prompt AI (salin):** tugas ini penunjuk; pakai prompt di entri yang dirujuk.

### X-2 Aturan persetujuan K1 bersama (Tinggi)

Dikerjakan Dafrin sebagai P7-3 (lihat `peta-kode-dafrin.md`). Bagian Oki: `AuditWriter.recordInTx` + `meta.self_approved` (P7-1), ADR-0006 (P7-2), dan meninjau PR. Helper K1 diusulkan di `apps/backend/src/shared/approval/` **(baru, bagian bersama K11)**; dipakai juga M06-2 dan M09-7.

**Progres:** ikut [P7-3](peta-kode-dafrin.md#p7-3--b-1-aturan-persetujuan-k1-tinggi-k1-a1-b-1-x-2) di peta Dafrin (✅ #197); bagian Oki ikut P7-1 (✅ #192) dan P7-2 (🧪 #196).

**Prompt AI (salin):** tugas ini penunjuk; pakai prompt di entri yang dirujuk.

### X-3 Penomoran bersama (Tinggi)

Dikerjakan Dafrin sebagai P7-5 (`src/shared/numbering`, `CODE_MAX_LENGTH`, nomor di dalam transaksi). Bagian Oki: meninjau PR, dan memastikan `FinanceNumberingService` (`src/app/finance/services/finance-numbering.service.ts`), `TaxNumberingService`, `PaymentNumberingService`, `InventoryNumberingService` (aset) ikut pola baru setelah P7-5 masuk.

**Progres:** ikut [P7-5](peta-kode-dafrin.md#p7-5-penomoran-tanpa-celah-dan-kode-pemasok-pendek-tinggi-t-1-k6-l-2-b-27) di peta Dafrin (✅ #180).

- [ ] Bagian Oki: `FinanceNumberingService`, `TaxNumberingService`, `PaymentNumberingService`, `InventoryNumberingService` (aset) diperiksa memakai pola baru P7-5

**Prompt AI (salin):** tugas ini penunjuk; pakai prompt di entri yang dirujuk.

### X-4 Audit sebagai aktivitas bisnis (Tinggi)

Sama dengan [P7-1](#p7-1-audit-di-dalam-transaksi-tinggi-oa5oa7-l-1).

**Progres:** ikut [P7-1](#p7-1-audit-di-dalam-transaksi-tinggi-oa5oa7-l-1) (✅ #192).

**Prompt AI (salin):** tugas ini penunjuk; pakai prompt di entri yang dirujuk.

### X-5 Chromium untuk PDF (Tinggi untuk produksi)

Bagian dari [P7-7](#p7-7-server-siap-pakai-dan-batas-login-tinggi-nm-5-nm-6-l-10-l-11). Pelebaran `document.documents.code` hanya bila opsi 3 penomoran dipilih di P7-5 (dicek saat P7-5).

**Progres:** ikut [P7-7](#p7-7-server-siap-pakai-dan-batas-login-tinggi-nm-5-nm-6-l-10-l-11) (⬜).

**Prompt AI (salin):** tugas ini penunjuk; pakai prompt di entri yang dirujuk.

### X-7 Deploy: S3, SMTP, scheduler, web-investor, backup (Tinggi untuk produksi)

S3/SMTP/scheduler di [P7-7](#p7-7-server-siap-pakai-dan-batas-login-tinggi-nm-5-nm-6-l-10-l-11); `web-investor` di [M11-7](#m11-7-portal-investor-tinggi-iv-6-iv-9-iv-10); backup di [X-13](#x-13-backup-harian-dan-panduan-deploy-tinggi-nm-3-nm-10-l-13).

**Progres:** ⬜ Belum

- [ ] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [ ] Kode + test sesuai "File yang diubah"
- [ ] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [ ] Seeder diperbarui dan dijalankan dua kali (A-10)
- [ ] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [ ] UAT [`uat/X-7.md`](uat/X-7.md) Valid semua, perbaikan tertutup
- [ ] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

**Prompt AI (salin):** tugas ini penunjuk; pakai prompt di entri yang dirujuk.

### X-13 Backup harian dan panduan deploy (Tinggi, NM-3, NM-10, L-13)

- **Seharusnya:**
  - Backup otomatis tiap malam: database + berkas S3, **disalin ke luar server**, simpan **30 hari**; uji restore **tiap bulan** dan dicatat (NM-3).
  - Panduan deploy, rollback, backup/restore ditulis Oki, ditinjau Dafrin (NM-10).
  - Server siap pakai dan batas login di P7-7 (NM-5, NM-6).
- **Sekarang:** tidak ada layanan atau skrip backup di `docker-compose.yml` maupun repo; `docs/architecture/runbook.md` tanpa bagian backup/restore (dicek saat desain).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| deploy | `docker-compose.yml` | Layanan backup terjadwal (mis. `pg_dump` + salin S3, dicek saat desain) |
| deploy | `apps/backend/scripts/backup/` **(baru)** atau `deploy/backup/` **(baru)** | Skrip backup + restore + rotasi 30 hari |
| docs | `docs/architecture/runbook.md` | Panduan deploy, rollback, backup, uji restore |
| docs | `docs/adjustment/catatan-progres.md` | Catatan uji restore bulanan |

- **Skema/migrasi:** tidak.
- **Test:** uji restore ke database lokal yang bisa dibuang (manual, dicatat).
- **UAT:**
  1. Pagi hari ada berkas backup tadi malam di lokasi luar server.
  2. Restore ke server uji → login dan data terakhir ada.
  3. Dafrin bisa mengikuti panduan rollback tanpa bertanya.
- **Bergantung pada:** P7-7, akses server (NM-4) dan lokasi penyimpanan luar dari Aqim.

**Progres:** ⬜ Belum

- [ ] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [ ] Kode + test sesuai "File yang diubah"
- [ ] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [ ] Seeder diperbarui dan dijalankan dua kali (A-10)
- [ ] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [ ] UAT [`uat/X-13.md`](uat/X-13.md) Valid semua, perbaikan tertutup
- [ ] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

**Prompt AI (salin):**

```text
Kerjakan X-13 Backup harian dan panduan deploy.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian X-13 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: docker-compose.yml, apps/backend/scripts/backup/, deploy/backup/, docs/architecture/runbook.md, docs/adjustment/catatan-progres.md.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: tambahkan/jalankan test yang disebut di bagian Test entri ini.
Selesai bila semua butir UAT di entri X-13 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/X-13.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### X-14 n8n dan WAHA self-host (Tinggi, N8-1, N8-2)

- **Seharusnya:** n8n Community di Docker pada server perusahaan dengan **HTTPS publik**, ikut backup harian (N8-1); WAHA di server yang sama dengan nomor khusus perusahaan, pindah ke Meta Cloud API nanti (N8-2).
- **Sekarang:** compose tanpa layanan n8n/WAHA (`docker-compose.yml:12-207`); webhook ERP sudah di `/webhooks/whatsapp` (modul `webhook`) dan outbox di `automation` (rincian keputusan di `3-rancangan/rancangan-n8n-whatsapp.md`; ADR-0020 tidak perlu dibuka).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| deploy | `docker-compose.yml` (atau `docker-compose.automation.yml` **(baru)**) | Layanan `n8n`, `waha`, volume, reverse proxy HTTPS |
| deploy | skrip backup X-13 | Volume n8n ikut |
| backend | `apps/backend/.env.example` | Nama env URL n8n/WAHA (nama saja) |
| docs | `docs/architecture/runbook.md` | Pasang, pindah nomor, ganti ke Meta |

- **Skema/migrasi:** tidak.
- **Test:** cek manual webhook dari WAHA ke ERP dan event outbox ke n8n.
- **UAT:**
  1. n8n terbuka lewat HTTPS dengan domain perusahaan.
  2. Event ERP (mis. SPH terkirim) memicu workflow; pesan WA terkirim dari nomor perusahaan.
  3. Volume n8n ada di backup malam.
- **Bergantung pada:** P7-7, X-13, B-46 (Dafrin: sakelar pesan).

**Progres:** ⬜ Belum

- [ ] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [ ] Kode + test sesuai "File yang diubah"
- [ ] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [ ] Seeder diperbarui dan dijalankan dua kali (A-10)
- [ ] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [ ] UAT [`uat/X-14.md`](uat/X-14.md) Valid semua, perbaikan tertutup
- [ ] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

---

**Prompt AI (salin):**

```text
Kerjakan X-14 n8n dan WAHA self-host.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-oki.md bagian X-14 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: docker-compose.yml, docker-compose.automation.yml, apps/backend/.env.example, docs/architecture/runbook.md.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: tambahkan/jalankan test yang disebut di bagian Test entri ini.
Selesai bila semua butir UAT di entri X-14 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/X-14.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

## Tugas yang tidak dirinci di sini

| ID | Alasan |
|---|---|
| M12-4, M12-6..M12-9, M12-13, M12-17 | Bukan Tinggi (M12-4/M12-9 Tinggi lewat PH-MASUK). Cek 2026-12-01: M12-6, M12-7, M12-13 gugur; M12-8, M12-9 sudah; M12-10..M12-12 dirinci di [M12-SISA](#m12-sisa-undangan-pesan-masuk-dan-log-audit-sedang-m12-10-m12-11-m12-12). M12-3 (role ke tingkat pengguna) gugur: K12 diubah 28/11, role tetap per organisasi |
| M09-5, M09-6, M09-9..M09-14 | Sedang/Rendah (M09-5 tercakup P7-4/M09-4; M09-10 tercakup M12-16) |
| M10-4..M10-8, M10-10 | Sedang/Rendah (M10-4 bersama Dafrin, OC4) |
| M06-4, M06-5, M06-7..M06-13, M06-15 | Sedang/Rendah (M06-4, M06-7 tercakup PH-PINJAM) |
| M11-1..M11-3 | Diganti M11-4..M11-7 (IV-1) |
| M01-1..M01-4 | Rendah; ringkas di PH-DASBOR |
| PK-1..PK-8 | Sedang/Rendah (PK-1, PK-2, PK-3 tercakup PH-PORTAL; PK-8 di PH-MASUK) |
| X-6, X-8..X-12 | Sedang/Rendah |
| Peta halaman O: Tagihan manual (OB14), Servis & Kondisi (OD5), Pengaturan Gaji (OC8) | Sedang |
