# Daftar istilah (glosarium layar web-admin)

> **Draf, menunggu persetujuan Oki/Pemilik (U-9).** Keputusan RU-4: daftar
> istilah adalah dokumen sendiri di `docs/adjustment/`, ditautkan dari
> [`GLOSSARY.md`](../../../GLOSSARY.md) di akar repo. Kembali ke
> [catatan penyesuaian](../README.md).

**Aturan pakai:**

- Nama menu, judul halaman, tombol, dan pesan memakai kolom **Istilah dipakai**.
  Judul halaman sama persis dengan nama menu yang membukanya (U-9).
- Istilah di kolom **Jangan dipakai** tidak dipakai lagi di layar berbahasa
  Indonesia; bila masih ditemukan, ganti ke istilah yang dipakai.
- Kolom **Kode/istilah Inggris** adalah nama di kode, API, dan bahasa Inggris
  layar; kode dan identifier tetap bahasa Inggris (AGENTS.md).
- Nama menu diambil dari `packages/locales/src/id/nav.ts` (keadaan 2026-12-06).

## Dokumen penjualan dan pembelian

| Istilah dipakai | Arti singkat | Jangan dipakai / sinonim | Kode/istilah Inggris |
|---|---|---|---|
| Penawaran (SPH) | Surat penawaran harga ke pelanggan sebelum pesanan. Menu dan judul: "Penawaran (SPH)". | Quotation, Quote, Penawaran harga saja tanpa (SPH) di menu | Quotation (`quotation`) |
| Pesanan Penjualan | Pesanan pelanggan yang sudah disepakati (SO); dasar surat jalan dan faktur. Menu sekarang masih "Sales order"; diganti setelah istilah ini disetujui. | Sales order, SO (boleh sebagai singkatan di kolom sempit) | Sales order (`sales_order`) |
| Surat Jalan | Dokumen pengiriman barang ke pelanggan. | Delivery note, DO | Delivery note (`delivery_note`) |
| Retur Penjualan | Pengembalian barang dari pelanggan (penggantian). | Sales return, retur jual | Sales return (`sales_return`) |
| Faktur | Tagihan ke pelanggan (termasuk faktur uang muka). Menu dan judul: "Faktur". Teks lain di layar masih banyak memakai "invoice"; diganti bertahap. | Invoice, tagihan (untuk dokumen) | Invoice (`invoice`) |
| Uang Muka | Faktur uang muka (DP) sebelum pelunasan. | DP sebagai judul, down payment | Down payment (`down_payment`) |
| Kuitansi | Bukti penerimaan uang dari pelanggan atas faktur. | Kwitansi (ejaan lama), receipt | Receipt (`receipt`) |
| Permintaan Pembelian | Permintaan internal untuk membeli barang; disetujui lalu menjadi pesanan pembelian. | Purchase request, PR | Purchase request (`purchase_request`) |
| Pesanan Pembelian | Pesanan resmi ke pemasok. | Purchase order, PO (boleh sebagai singkatan) | Purchase order (`purchase_order`) |
| Penerimaan Barang (BPB) | Bukti barang dari pemasok diterima di gudang. | Goods receipt, GR | Goods receipt (`goods_receipt`) |
| Retur Pembelian | Pengembalian barang ke pemasok (penggantian). | Purchase return, retur beli | Purchase return (`purchase_return`) |
| Templat | Kerangka dokumen atau syarat yang dipakai ulang (Templat, Templat Syarat). | Template, format | Template (`template`) |

## Pihak dan peran

| Istilah dipakai | Arti singkat | Jangan dipakai / sinonim | Kode/istilah Inggris |
|---|---|---|---|
| Prospek | Calon pelanggan yang belum membeli. | Lead, Daftar lead | Lead (`lead`) |
| Pelanggan | Perusahaan atau perorangan yang membeli. | Customer, klien | Customer (`customer`) |
| Pemasok | Perusahaan tempat kita membeli barang/jasa. | Supplier, vendor | Supplier (`supplier`) |
| Pemilik | Peran pemilik usaha; menyetujui hal penting (gaji, penyesuaian stok). | Owner, direktur (sebagai nama peran) | Owner (`owner`) |
| Admin Kantor | Peran staf kantor untuk data harian penjualan, pembelian, dan gudang. | Admin, staff admin | Office admin |
| Keuangan | Peran yang mengelola kas, faktur, kuitansi, dan laporan keuangan. | Finance, akunting (sebagai nama peran) | Finance (`finance`) |
| Teknisi | Peran pekerja lapangan (instalasi, servis); memakai portal karyawan. | Technician, montir | Technician (`technician`) |
| SDM | Peran/menu Sumber Daya Manusia: karyawan, absensi, cuti, gaji. | HR, HRD | Human resource (`hr`) |
| Pengguna | Akun login web-admin. | User, akun (untuk orang) | User (`user`) |
| Undangan | Tautan/email agar orang membuat akun login. | Invitasi, invite | Invitation (`invitation`) |

## Pembayaran

| Istilah dipakai | Arti singkat | Jangan dipakai / sinonim | Kode/istilah Inggris |
|---|---|---|---|
| Gateway pembayaran | Layanan pembayaran online (Xendit, SingaPay) untuk link pembayaran faktur. | Payment gateway, PG | Payment gateway (`payment_gateway`) |
| Penyelesaian pembayaran | Pencairan dana dari gateway pembayaran ke rekening perusahaan (settlement). | Settlement, pencairan gateway | Settlement (`settlement`) |
| Pembayaran online | Link pembayaran yang dibuat dari faktur lewat gateway pembayaran. | Payment link | Gateway payment |

## SDM dan pekerjaan

| Istilah dipakai | Arti singkat | Jangan dipakai / sinonim | Kode/istilah Inggris |
|---|---|---|---|
| Karyawan | Orang yang bekerja untuk perusahaan (kantor, lapangan, atau freelance). | Employee, pegawai | Employee (`employee`) |
| Freelance | Karyawan lepas yang dibayar per hari kerja yang dilaporkan. Menu: "Rekap upah freelance". | Pekerja lepas (boleh di teks penjelasan), harian | Freelancer (`freelance`) |
| Lembur | Jam kerja di luar jadwal yang diajukan dan disetujui. | Overtime | Overtime (`overtime`) |
| Cuti | Izin tidak bekerja (jatah 12 hari per tahun). | Leave, izin (untuk cuti) | Leave (`leave`) |
| Penggajian | Proses menghitung dan membayar gaji per periode. | Payroll | Payroll (`payroll`) |
| Slip gaji | Rincian gaji satu karyawan untuk satu periode (tunjangan, potongan). | Payslip, slip | Payslip (`payslip`) |
| Laporan kerja | Laporan harian karyawan atas pekerjaan yang dilakukan. | Work report, laporan harian | Work report (`work_report`) |
| Tugas | Satu pekerjaan yang diberikan ke karyawan, dengan atau tanpa proyek. | Task, todo | Task (`task`) |
| Jadwal Kerja | Jadwal hari kerja karyawan. | Schedule, shift | Schedule (`schedule`) |
| Absensi | Catatan hadir harian karyawan. | Attendance, presensi | Attendance (`attendance`) |

## Proyek, layanan, dan aset

| Istilah dipakai | Arti singkat | Jangan dipakai / sinonim | Kode/istilah Inggris |
|---|---|---|---|
| Proyek | Pekerjaan instalasi untuk pelanggan dengan tahapan, biaya, dan tugas. | Project, job | Project (`project`) |
| BAST | Berita Acara Serah Terima: bukti pekerjaan proyek diserahkan ke pelanggan. | Handover, serah terima (boleh di teks penjelasan) | Handover (`handover`) |
| Garansi | Jaminan perbaikan setelah serah terima. | Warranty | Warranty (`warranty`) |
| Tiket | Permintaan servis/keluhan pelanggan yang ditangani tim. Menu dan judul: "Tiket". | Tiket Servis (sebagai judul), ticket | Ticket (`ticket`) |
| Aset | Barang milik perusahaan yang dipakai sendiri (alat, kendaraan), bukan untuk dijual. | Asset, inventaris (untuk aset) | Asset (`asset`) |
| Peminjaman | Pinjam-kembali aset/alat oleh karyawan. | Borrowing, pinjam alat | Borrowing (`borrowing`) |
| Set Peralatan | Kumpulan alat yang dipinjam bersama. | Set Perkakas, tool set | Tool set (`tool_set`) |
| Mutasi Barang | Riwayat keluar-masuk stok. | Pergerakan stok, stock movement | Stock movement (`stock_movement`) |
| Material | Barang yang dihitung dengan jumlah, tanpa nomor seri (kabel, RJ45). | Bahan | Material (`material`) |

## Judul halaman yang disamakan dengan menu (U-9)

Judul halaman yang semula berbeda dari nama menu, kini sama (id / en):
Prospek, Penawaran (SPH), Surat Jalan, Retur Penjualan, Faktur, Uang Muka,
Kuitansi, Daftar Akun, Rekonsiliasi, Beban, Tutup Periode, Rekap Pajak,
Pemotongan Pajak, Tiket, Aplikasi, Kunci API, Validasi & Aktivasi,
Nilai Persediaan, Material, Stok, Terima Stok, Keluarkan Stok,
Penyesuaian Stok, Kategori Barang, Mutasi Barang, Set Peralatan,
Penghapusan Aset, Permintaan Pembelian, Pesanan Pembelian, Templat Syarat,
Penerimaan Barang, Retur Pembelian, Jadwal Kerja, Berkas, Tanda tangan
dokumen/Minta tanda tangan/Tanda tangan saya (teks Inggris), Arsip Bulanan,
Katalog Website, Percakapan, Basis Pengetahuan FAQ, Webhook (n8n),
Log Audit, Perusahaan, Dokumen, Perjalanan.

**Masih terbuka (perlu persetujuan):** menu "Sales order" → "Pesanan
Penjualan"; kata "invoice" di teks layar → "faktur".
