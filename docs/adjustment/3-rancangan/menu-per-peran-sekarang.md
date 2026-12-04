# Menu per peran dan akun (keadaan kode sekarang)

Dihitung otomatis 2026-12-04 dari `apps/web-admin/src/components/sidebar/nav-config.ts`,
aturan tampil `filter-nav.ts` dan hak peran `packages/common/src/authorization/erp-permissions.ts`,
setelah B-51 (#282). Kembali ke [catatan penyesuaian](../README.md).

Ini **keadaan sekarang**, bukan target. Target ada di
[`menu-dan-form-per-role.md`](menu-dan-form-per-role.md) dan
[`rancangan-menu-dasbor-dan-form.md`](rancangan-menu-dasbor-dan-form.md) (langkah 10),
lalu spec Oki bagian Side Nav ([`spec/web-admin-adjustment.md`](../spec/web-admin-adjustment.md)).

**Cara membaca:**
- Menu tampil bila peran punya hak yang diminta menu itu; kebanyakan cukup hak **baca**.
  Karena itu peran yang perlu membaca dokumen banyak modul (Keuangan) mendapat menu panjang.
- Setiap baris menu = satu halaman (alamat di kolom kanan); halaman detail dibuka dari daftar itu.
- Server tetap memeriksa hak setiap tindakan; menu hanya tampilan.
- Kata sandi akun uji: `<nama akun tanpa _seed>123456` (contoh `bella_seed` → `bella123456`).
- Teknisi atau Pekerja Lepas **saja** yang punya data karyawan tidak memakai web-admin (B51-7):
  mereka diarahkan ke portal karyawan (:5174).

## 1. Ringkasan per akun

| Akun | Orang | Peran | Admin aplikasi | Data karyawan | Jumlah menu web-admin |
|---|---|---|---|---|---|
| `aqim_seed` | Aqim | Pemilik + SDM | ya | - | 95 |
| `bella_seed` | Bella | Keuangan | - | ada | 62 |
| `agus_md_seed` | Agus MD | Penjualan | - | - | 22 |
| `bilal_seed` | Bilal | Penjualan + Gudang + Layanan Pelanggan + Pemasaran | - | ada | 34 |
| `agus_seed` | Agus | Manajer Proyek + Teknisi + Gudang | - | - | 34 |
| `fahri_seed` | Fahri | Teknisi | - | ada | portal karyawan (tidak masuk web-admin) |
| `ade_seed` | Ade | Pekerja Lepas | - | ada | portal karyawan (tidak masuk web-admin) |
| `dafrin_seed` | Dafrin | Pekerja Lepas | - | - | 9 |
| `oki_seed` | Oki | Pekerja Lepas | - | - | 9 |
| `operations_manager_seed` | (akun per peran) | Manajer Operasional | - | ada | 25 |
| `sales_seed` | (akun per peran) | Penjualan | - | ada | 22 |
| `project_manager_seed` | (akun per peran) | Manajer Proyek | - | - | 19 |
| `technician_seed` | (akun per peran) | Teknisi | - | - | 11 |
| `freelancer_seed` | (akun per peran) | Pekerja Lepas | - | - | 9 |
| `purchasing_seed` | (akun per peran) | Pengadaan | - | - | 20 |
| `warehouse_seed` | (akun per peran) | Gudang (PIC gudang) | - | ada | 20 |
| `finance_seed` | (akun per peran) | Keuangan | - | ada | 62 |
| `hr_seed` | (akun per peran) | SDM | - | ada | 15 |
| `customer_service_seed` | (akun per peran) | Layanan Pelanggan | - | - | 15 |
| `marketing_seed` | (akun per peran) | Pemasaran | - | - | 14 |

Akun lama `accountant_seed`, `auditor_seed`, `sales_manager_seed`, `admin_seed`, `member_seed`
sisa peran yang dihapus (P7-4); hanya berperan dasar dan tidak dipakai untuk uji.

## 1a. Kenapa Keuangan (Bella) melihat 62 menu

Peran Keuangan diberi hak **baca** di banyak modul supaya bisa memeriksa dokumen
sumber sebelum menagih, membayar, dan menjurnal. Menu tampil untuk setiap hak
baca itu, jadi menunya ikut panjang:

| Grup | Jumlah | Isi | Pekerjaan Keuangan sendiri? |
|---|---|---|---|
| Keuangan, Pajak, Bonus & Investor | 25 | Kas & Bank, jurnal, piutang, utang, laporan, pajak, investor | Ya |
| Penjualan | 7 | Faktur, Uang Muka, Kuitansi | Ya (3) |
| | | SPH, Sales order, Surat Jalan, Retur Penjualan | Hanya membaca (4) |
| SDM | 4 | Penggajian, Rekap upah freelance | Ya (2) |
| | | Karyawan, Laporan kerja | Hanya membaca (2) |
| Inventaris | 14 | Nilai Persediaan, Produk, Barang (5), Aset & Peralatan (5), Pemasok, Penerimaan Barang | Hanya membaca (nilai stok, penyusutan, mencocokkan tagihan pemasok) |
| Proyek | 5 | Proyek, Garansi, Langganan & Lisensi (3) | Hanya membaca (biaya proyek, tagihan lisensi) |
| Dokumen | 4 | Berkas, Tanda tangan (3) | Umum |
| Dasbor, Laporan, Pengaturan | 3 | Dasbor, Arsip Bulanan, Perjalanan | Ya |

Jadi **33 menu adalah pekerjaannya**, 4 menu dokumen umum, dan **25 menu hanya
untuk membaca**. Pemangkasan sudah direncanakan tetapi belum dikodekan: langkah 10
(rancangan 2.2a, ±12 menu Keuangan dipindah ke tab di halaman lain) dan spec
Oki bagian Side Nav (Laporan, Nilai Persediaan, Garansi, Langganan keluar dari
menu). Pemilik (Aqim) paling panjang: 95 menu.

## 1b. Usulan uji UI/UX per peran (belum diputuskan)

Menu dan halaman sekarang membingungkan (catatan Dafrin 04/12). Usulan: uji
UI/UX dengan akun tiap peran **sebelum** menu langkah 10 dikodekan, supaya
susunan barunya berdasar temuan nyata, bukan tebakan.

- **Cara:** per peran, 3 sampai 5 pekerjaan harian (misalnya Bella: catat
  pembayaran faktur, buat jurnal penyesuaian, lihat utang jatuh tempo). Penguji
  mencari menunya sendiri tanpa petunjuk.
- **Yang dicatat per pekerjaan:** menu yang dicari pertama kali; ketemu atau
  tidak; jumlah klik; di mana bingung (nama menu, letak grup, halaman kosong,
  teks bahasa Inggris, tombol yang tidak jelas).
- **Penguji:** Dafrin dengan akun uji; idealnya juga pemakai nyata (Bella,
  Bilal, Agus) bila sempat.
- **Hasil:** satu daftar temuan per peran (format UAT yang biasa) yang menjadi
  dasar keputusan RM1/RM2 dan penyesuaian Side Nav bersama Oki.

## 2. Menu per peran

Satu akun per peran, tanpa peran lain. Orang dengan beberapa peran melihat gabungannya.

### Pemilik (`aqim_seed`, tanpa SDM) - 94 menu

| Grup | Menu | Halaman |
|---|---|---|
| Dasbor | Dasbor | `/` |
| CRM & Penjualan | CRM › Prospek | `/crm/leads` |
| CRM & Penjualan | CRM › Pelanggan | `/crm/customers` |
| CRM & Penjualan | Penjualan › SPH | `/sales/quotes` |
| CRM & Penjualan | Penjualan › Sales order | `/sales/orders` |
| CRM & Penjualan | Penjualan › Surat Jalan | `/sales/deliveries` |
| CRM & Penjualan | Penjualan › Retur Penjualan | `/sales/returns` |
| CRM & Penjualan | Penjualan › Faktur | `/sales/invoices` |
| CRM & Penjualan | Penjualan › Uang Muka | `/sales/down-payments` |
| CRM & Penjualan | Penjualan › Kuitansi | `/sales/receipts` |
| Keuangan | Keuangan › Kas & Bank | `/finance/cash-bank` |
| Keuangan | Keuangan › Saldo Awal | `/finance/opening-balances` |
| Keuangan | Keuangan › Daftar Akun | `/finance/accounts` |
| Keuangan | Keuangan › Jurnal | `/finance/journal` |
| Keuangan | Keuangan › Aturan Posting | `/finance/posting-rules` |
| Keuangan | Keuangan › Pusat Biaya | `/finance/cost-centers` |
| Keuangan | Keuangan › Anggaran proyek | `/finance/project-budgets` |
| Keuangan | Keuangan › Aset tetap | `/finance/fixed-assets` |
| Keuangan | Keuangan › Rekonsiliasi | `/finance/reconciliation` |
| Keuangan | Keuangan › Piutang | `/finance/receivables` |
| Keuangan | Keuangan › Utang | `/finance/payables` |
| Keuangan | Keuangan › Beban | `/finance/expenses` |
| Keuangan | Keuangan › Laporan Keuangan | `/finance/reports` |
| Keuangan | Keuangan › Tutup Periode | `/finance/closing` |
| Keuangan | Pajak › Jenis & Tarif Pajak | `/finance/tax/types` |
| Keuangan | Pajak › Catatan Pajak | `/finance/tax/records` |
| Keuangan | Pajak › Rekap Pajak | `/finance/tax/recap` |
| Keuangan | Pajak › Pemotongan Pajak | `/finance/tax/withholding` |
| Keuangan | Pajak › Tabel PPh 21 | `/finance/tax/pph21` |
| Keuangan | Pajak › Koreksi & Bukti | `/finance/tax/corrections` |
| Keuangan | Bonus & Investor › Data Investor | `/finance/investors/registry` |
| Keuangan | Bonus & Investor › Request Investor | `/finance/investors/requests` |
| Keuangan | Bonus & Investor › Pembayaran Investor | `/finance/investors/payables` |
| Keuangan | Bonus & Investor › Dana Proyek | `/finance/investors/project-funds` |
| Keuangan | Bonus & Investor › Bagi Hasil | `/finance/investors/profit-sharing` |
| Keuangan | Bonus & Investor › Pengaturan Bagi Hasil | `/finance/investors/profit-sharing/settings` |
| Keuangan | Bonus & Investor › Laporan Investor | `/finance/investors/reports` |
| Proyek | Proyek | `/projects` |
| Proyek | Tiket | `/tickets` |
| Proyek | Garansi | `/warranties` |
| Proyek | Langganan & Lisensi › Kontrak lisensi | `/subscription` |
| Proyek | Langganan & Lisensi › Aplikasi | `/subscription/applications` |
| Proyek | Langganan & Lisensi › Kunci API | `/subscription/api-keys` |
| Proyek | Langganan & Lisensi › Validasi & Aktivasi | `/subscription/activations` |
| Inventaris | Nilai Persediaan | `/inventory/stock/value` |
| Inventaris | Produk | `/products` |
| Inventaris | Barang › Komponen | `/inventory/components` |
| Inventaris | Barang › Material | `/inventory/materials` |
| Inventaris | Barang › Stok | `/inventory/stock` |
| Inventaris | Barang › Terima Stok | `/inventory/stock/receive` |
| Inventaris | Barang › Keluarkan Stok | `/inventory/stock/issue` |
| Inventaris | Barang › Penyesuaian Stok | `/inventory/stock/adjustments` |
| Inventaris | Barang › Kategori barang | `/product-categories` |
| Inventaris | Barang › Mutasi Barang | `/inventory/stock/movements` |
| Inventaris | Aset & Peralatan › Register Aset | `/assets/register` |
| Inventaris | Aset & Peralatan › Peminjaman | `/assets/borrowings` |
| Inventaris | Aset & Peralatan › Catatan Servis | `/assets/service-records` |
| Inventaris | Aset & Peralatan › Kategori Aset | `/assets/categories` |
| Inventaris | Aset & Peralatan › Set Peralatan | `/assets/tool-sets` |
| Inventaris | Aset & Peralatan › Penghapusan Aset | `/assets/disposals` |
| Inventaris | Pengadaan › Pemasok | `/procurement/suppliers` |
| Inventaris | Pengadaan › Permintaan Pembelian | `/procurement/purchase-requests` |
| Inventaris | Pengadaan › Pesanan Pembelian | `/procurement/purchase-orders` |
| Inventaris | Pengadaan › Template Syarat | `/procurement/term-templates` |
| Inventaris | Pengadaan › Penerimaan Barang | `/procurement/receipts` |
| Inventaris | Pengadaan › Retur Pembelian | `/procurement/purchase-returns` |
| Sumber Daya Manusia | Karyawan | `/hr/employees` |
| Sumber Daya Manusia | Tugas | `/hr/tasks` |
| Sumber Daya Manusia | Jadwal Kerja | `/hr/schedule` |
| Sumber Daya Manusia | Absensi | `/hr/attendance` |
| Sumber Daya Manusia | Kunjungan lokasi | `/hr/site-visits` |
| Sumber Daya Manusia | Cuti | `/hr/leave` |
| Sumber Daya Manusia | Lembur | `/hr/overtime` |
| Sumber Daya Manusia | Laporan kerja | `/hr/work-reports` |
| Sumber Daya Manusia | Penggajian | `/hr/payroll` |
| Sumber Daya Manusia | Rekap upah freelance | `/hr/freelance-pay` |
| Dokumen | Berkas | `/documents/files` |
| Dokumen | Tanda tangan › Tanda tangan dokumen | `/documents/signatures/documents` |
| Dokumen | Tanda tangan › Minta tanda tangan | `/documents/signatures/request` |
| Dokumen | Tanda tangan › Tanda tangan saya | `/documents/signatures/mine` |
| Laporan | Laporan › Arsip Bulanan | `/reports/monthly-archives` |
| Integrasi | Katalog Website | `/integrations/website-catalog` |
| Integrasi | WhatsApp AI (otomatisasi) › Percakapan | `/integrations/whatsapp-ai` |
| Integrasi | WhatsApp AI (otomatisasi) › Basis Pengetahuan FAQ | `/integrations/whatsapp-ai/faq` |
| Integrasi | Webhook (n8n) | `/integrations/webhooks` |
| Administrasi | Pengguna | `/admin/users` |
| Administrasi | Log Audit | `/admin/audit` |
| Pengaturan | Perusahaan | `/settings/company` |
| Pengaturan | Organisasi | `/settings/organizations` |
| Pengaturan | Nomor Kode | `/settings/code-numbers` |
| Pengaturan | Gateway pembayaran | `/settings/payment-gateways` |
| Pengaturan | Dokumen | `/settings/documents` |
| Pengaturan | Penggajian | `/settings/payroll` |
| Pengaturan | Perjalanan | `/settings/travel` |

### Manajer Operasional (`operations_manager_seed`) - 25 menu

| Grup | Menu | Halaman |
|---|---|---|
| Dasbor | Dasbor | `/` |
| CRM & Penjualan | Penjualan › Surat Jalan | `/sales/deliveries` |
| Keuangan | Keuangan › Aset tetap | `/finance/fixed-assets` |
| Proyek | Proyek | `/projects` |
| Proyek | Garansi | `/warranties` |
| Inventaris | Barang › Stok | `/inventory/stock` |
| Inventaris | Barang › Penyesuaian Stok | `/inventory/stock/adjustments` |
| Inventaris | Barang › Mutasi Barang | `/inventory/stock/movements` |
| Inventaris | Aset & Peralatan › Register Aset | `/assets/register` |
| Inventaris | Aset & Peralatan › Peminjaman | `/assets/borrowings` |
| Inventaris | Aset & Peralatan › Catatan Servis | `/assets/service-records` |
| Inventaris | Aset & Peralatan › Kategori Aset | `/assets/categories` |
| Inventaris | Aset & Peralatan › Set Peralatan | `/assets/tool-sets` |
| Inventaris | Aset & Peralatan › Penghapusan Aset | `/assets/disposals` |
| Inventaris | Pengadaan › Permintaan Pembelian | `/procurement/purchase-requests` |
| Inventaris | Pengadaan › Pesanan Pembelian | `/procurement/purchase-orders` |
| Inventaris | Pengadaan › Penerimaan Barang | `/procurement/receipts` |
| Inventaris | Pengadaan › Retur Pembelian | `/procurement/purchase-returns` |
| Sumber Daya Manusia | Karyawan | `/hr/employees` |
| Sumber Daya Manusia | Tugas | `/hr/tasks` |
| Sumber Daya Manusia | Laporan kerja | `/hr/work-reports` |
| Dokumen | Berkas | `/documents/files` |
| Dokumen | Tanda tangan › Tanda tangan dokumen | `/documents/signatures/documents` |
| Dokumen | Tanda tangan › Minta tanda tangan | `/documents/signatures/request` |
| Dokumen | Tanda tangan › Tanda tangan saya | `/documents/signatures/mine` |

### Penjualan (`sales_seed`) - 22 menu

| Grup | Menu | Halaman |
|---|---|---|
| Dasbor | Dasbor | `/` |
| CRM & Penjualan | CRM › Prospek | `/crm/leads` |
| CRM & Penjualan | CRM › Pelanggan | `/crm/customers` |
| CRM & Penjualan | Penjualan › SPH | `/sales/quotes` |
| CRM & Penjualan | Penjualan › Sales order | `/sales/orders` |
| CRM & Penjualan | Penjualan › Surat Jalan | `/sales/deliveries` |
| CRM & Penjualan | Penjualan › Retur Penjualan | `/sales/returns` |
| Proyek | Langganan & Lisensi › Kontrak lisensi | `/subscription` |
| Proyek | Langganan & Lisensi › Aplikasi | `/subscription/applications` |
| Proyek | Langganan & Lisensi › Validasi & Aktivasi | `/subscription/activations` |
| Inventaris | Produk | `/products` |
| Inventaris | Barang › Komponen | `/inventory/components` |
| Inventaris | Barang › Material | `/inventory/materials` |
| Inventaris | Barang › Kategori barang | `/product-categories` |
| Inventaris | Aset & Peralatan › Peminjaman | `/assets/borrowings` |
| Dokumen | Berkas | `/documents/files` |
| Dokumen | Tanda tangan › Tanda tangan dokumen | `/documents/signatures/documents` |
| Dokumen | Tanda tangan › Minta tanda tangan | `/documents/signatures/request` |
| Dokumen | Tanda tangan › Tanda tangan saya | `/documents/signatures/mine` |
| Integrasi | Katalog Website | `/integrations/website-catalog` |
| Integrasi | WhatsApp AI (otomatisasi) › Percakapan | `/integrations/whatsapp-ai` |
| Integrasi | WhatsApp AI (otomatisasi) › Basis Pengetahuan FAQ | `/integrations/whatsapp-ai/faq` |

### Manajer Proyek (`project_manager_seed`) - 19 menu

| Grup | Menu | Halaman |
|---|---|---|
| Dasbor | Dasbor | `/` |
| CRM & Penjualan | CRM › Pelanggan | `/crm/customers` |
| Keuangan | Keuangan › Anggaran proyek | `/finance/project-budgets` |
| Keuangan | Keuangan › Aset tetap | `/finance/fixed-assets` |
| Proyek | Proyek | `/projects` |
| Proyek | Tiket | `/tickets` |
| Proyek | Garansi | `/warranties` |
| Inventaris | Aset & Peralatan › Register Aset | `/assets/register` |
| Inventaris | Aset & Peralatan › Peminjaman | `/assets/borrowings` |
| Inventaris | Aset & Peralatan › Catatan Servis | `/assets/service-records` |
| Inventaris | Aset & Peralatan › Kategori Aset | `/assets/categories` |
| Inventaris | Aset & Peralatan › Set Peralatan | `/assets/tool-sets` |
| Inventaris | Aset & Peralatan › Penghapusan Aset | `/assets/disposals` |
| Inventaris | Pengadaan › Permintaan Pembelian | `/procurement/purchase-requests` |
| Sumber Daya Manusia | Tugas | `/hr/tasks` |
| Dokumen | Berkas | `/documents/files` |
| Dokumen | Tanda tangan › Tanda tangan dokumen | `/documents/signatures/documents` |
| Dokumen | Tanda tangan › Minta tanda tangan | `/documents/signatures/request` |
| Dokumen | Tanda tangan › Tanda tangan saya | `/documents/signatures/mine` |

### Teknisi (`technician_seed`) - 11 menu

Bila orangnya punya data karyawan, ia tidak masuk web-admin (B51-7); menu di bawah hanya untuk yang tanpa data karyawan.

| Grup | Menu | Halaman |
|---|---|---|
| Dasbor | Dasbor | `/` |
| Proyek | Proyek | `/projects` |
| Proyek | Tiket | `/tickets` |
| Proyek | Garansi | `/warranties` |
| Inventaris | Aset & Peralatan › Peminjaman | `/assets/borrowings` |
| Inventaris | Pengadaan › Permintaan Pembelian | `/procurement/purchase-requests` |
| Sumber Daya Manusia | Tugas | `/hr/tasks` |
| Dokumen | Berkas | `/documents/files` |
| Dokumen | Tanda tangan › Tanda tangan dokumen | `/documents/signatures/documents` |
| Dokumen | Tanda tangan › Minta tanda tangan | `/documents/signatures/request` |
| Dokumen | Tanda tangan › Tanda tangan saya | `/documents/signatures/mine` |

### Pekerja Lepas (`freelancer_seed`) - 9 menu

Bila orangnya punya data karyawan, ia tidak masuk web-admin (B51-7); menu di bawah hanya untuk yang tanpa data karyawan.

| Grup | Menu | Halaman |
|---|---|---|
| Dasbor | Dasbor | `/` |
| Proyek | Proyek | `/projects` |
| Proyek | Garansi | `/warranties` |
| Inventaris | Aset & Peralatan › Peminjaman | `/assets/borrowings` |
| Sumber Daya Manusia | Tugas | `/hr/tasks` |
| Dokumen | Berkas | `/documents/files` |
| Dokumen | Tanda tangan › Tanda tangan dokumen | `/documents/signatures/documents` |
| Dokumen | Tanda tangan › Minta tanda tangan | `/documents/signatures/request` |
| Dokumen | Tanda tangan › Tanda tangan saya | `/documents/signatures/mine` |

### Pengadaan (`purchasing_seed`) - 20 menu

| Grup | Menu | Halaman |
|---|---|---|
| Dasbor | Dasbor | `/` |
| CRM & Penjualan | Penjualan › Surat Jalan | `/sales/deliveries` |
| Inventaris | Nilai Persediaan | `/inventory/stock/value` |
| Inventaris | Produk | `/products` |
| Inventaris | Barang › Komponen | `/inventory/components` |
| Inventaris | Barang › Material | `/inventory/materials` |
| Inventaris | Barang › Stok | `/inventory/stock` |
| Inventaris | Barang › Penyesuaian Stok | `/inventory/stock/adjustments` |
| Inventaris | Barang › Kategori barang | `/product-categories` |
| Inventaris | Barang › Mutasi Barang | `/inventory/stock/movements` |
| Inventaris | Pengadaan › Pemasok | `/procurement/suppliers` |
| Inventaris | Pengadaan › Permintaan Pembelian | `/procurement/purchase-requests` |
| Inventaris | Pengadaan › Pesanan Pembelian | `/procurement/purchase-orders` |
| Inventaris | Pengadaan › Template Syarat | `/procurement/term-templates` |
| Inventaris | Pengadaan › Penerimaan Barang | `/procurement/receipts` |
| Inventaris | Pengadaan › Retur Pembelian | `/procurement/purchase-returns` |
| Dokumen | Berkas | `/documents/files` |
| Dokumen | Tanda tangan › Tanda tangan dokumen | `/documents/signatures/documents` |
| Dokumen | Tanda tangan › Minta tanda tangan | `/documents/signatures/request` |
| Dokumen | Tanda tangan › Tanda tangan saya | `/documents/signatures/mine` |

### Gudang (`warehouse_seed`) - 20 menu, termasuk Gudang karena PIC gudang

| Grup | Menu | Halaman |
|---|---|---|
| Dasbor | Dasbor | `/` |
| CRM & Penjualan | Penjualan › Surat Jalan | `/sales/deliveries` |
| CRM & Penjualan | Penjualan › Retur Penjualan | `/sales/returns` |
| Inventaris | Gudang | `/warehouses` |
| Inventaris | Produk | `/products` |
| Inventaris | Barang › Komponen | `/inventory/components` |
| Inventaris | Barang › Material | `/inventory/materials` |
| Inventaris | Barang › Stok | `/inventory/stock` |
| Inventaris | Barang › Terima Stok | `/inventory/stock/receive` |
| Inventaris | Barang › Keluarkan Stok | `/inventory/stock/issue` |
| Inventaris | Barang › Penyesuaian Stok | `/inventory/stock/adjustments` |
| Inventaris | Barang › Kategori barang | `/product-categories` |
| Inventaris | Barang › Mutasi Barang | `/inventory/stock/movements` |
| Inventaris | Aset & Peralatan › Peminjaman | `/assets/borrowings` |
| Inventaris | Pengadaan › Penerimaan Barang | `/procurement/receipts` |
| Inventaris | Pengadaan › Retur Pembelian | `/procurement/purchase-returns` |
| Dokumen | Berkas | `/documents/files` |
| Dokumen | Tanda tangan › Tanda tangan dokumen | `/documents/signatures/documents` |
| Dokumen | Tanda tangan › Minta tanda tangan | `/documents/signatures/request` |
| Dokumen | Tanda tangan › Tanda tangan saya | `/documents/signatures/mine` |

### Keuangan (`finance_seed`) - 62 menu

| Grup | Menu | Halaman |
|---|---|---|
| Dasbor | Dasbor | `/` |
| CRM & Penjualan | Penjualan › SPH | `/sales/quotes` |
| CRM & Penjualan | Penjualan › Sales order | `/sales/orders` |
| CRM & Penjualan | Penjualan › Surat Jalan | `/sales/deliveries` |
| CRM & Penjualan | Penjualan › Retur Penjualan | `/sales/returns` |
| CRM & Penjualan | Penjualan › Faktur | `/sales/invoices` |
| CRM & Penjualan | Penjualan › Uang Muka | `/sales/down-payments` |
| CRM & Penjualan | Penjualan › Kuitansi | `/sales/receipts` |
| Keuangan | Keuangan › Kas & Bank | `/finance/cash-bank` |
| Keuangan | Keuangan › Saldo Awal | `/finance/opening-balances` |
| Keuangan | Keuangan › Daftar Akun | `/finance/accounts` |
| Keuangan | Keuangan › Jurnal | `/finance/journal` |
| Keuangan | Keuangan › Aturan Posting | `/finance/posting-rules` |
| Keuangan | Keuangan › Pusat Biaya | `/finance/cost-centers` |
| Keuangan | Keuangan › Anggaran proyek | `/finance/project-budgets` |
| Keuangan | Keuangan › Aset tetap | `/finance/fixed-assets` |
| Keuangan | Keuangan › Rekonsiliasi | `/finance/reconciliation` |
| Keuangan | Keuangan › Piutang | `/finance/receivables` |
| Keuangan | Keuangan › Utang | `/finance/payables` |
| Keuangan | Keuangan › Beban | `/finance/expenses` |
| Keuangan | Keuangan › Laporan Keuangan | `/finance/reports` |
| Keuangan | Keuangan › Tutup Periode | `/finance/closing` |
| Keuangan | Pajak › Jenis & Tarif Pajak | `/finance/tax/types` |
| Keuangan | Pajak › Catatan Pajak | `/finance/tax/records` |
| Keuangan | Pajak › Rekap Pajak | `/finance/tax/recap` |
| Keuangan | Pajak › Pemotongan Pajak | `/finance/tax/withholding` |
| Keuangan | Pajak › Tabel PPh 21 | `/finance/tax/pph21` |
| Keuangan | Pajak › Koreksi & Bukti | `/finance/tax/corrections` |
| Keuangan | Bonus & Investor › Data Investor | `/finance/investors/registry` |
| Keuangan | Bonus & Investor › Pembayaran Investor | `/finance/investors/payables` |
| Keuangan | Bonus & Investor › Dana Proyek | `/finance/investors/project-funds` |
| Keuangan | Bonus & Investor › Bagi Hasil | `/finance/investors/profit-sharing` |
| Keuangan | Bonus & Investor › Laporan Investor | `/finance/investors/reports` |
| Proyek | Proyek | `/projects` |
| Proyek | Garansi | `/warranties` |
| Proyek | Langganan & Lisensi › Kontrak lisensi | `/subscription` |
| Proyek | Langganan & Lisensi › Aplikasi | `/subscription/applications` |
| Proyek | Langganan & Lisensi › Validasi & Aktivasi | `/subscription/activations` |
| Inventaris | Nilai Persediaan | `/inventory/stock/value` |
| Inventaris | Produk | `/products` |
| Inventaris | Barang › Komponen | `/inventory/components` |
| Inventaris | Barang › Material | `/inventory/materials` |
| Inventaris | Barang › Stok | `/inventory/stock` |
| Inventaris | Barang › Kategori barang | `/product-categories` |
| Inventaris | Barang › Mutasi Barang | `/inventory/stock/movements` |
| Inventaris | Aset & Peralatan › Register Aset | `/assets/register` |
| Inventaris | Aset & Peralatan › Catatan Servis | `/assets/service-records` |
| Inventaris | Aset & Peralatan › Kategori Aset | `/assets/categories` |
| Inventaris | Aset & Peralatan › Set Peralatan | `/assets/tool-sets` |
| Inventaris | Aset & Peralatan › Penghapusan Aset | `/assets/disposals` |
| Inventaris | Pengadaan › Pemasok | `/procurement/suppliers` |
| Inventaris | Pengadaan › Penerimaan Barang | `/procurement/receipts` |
| Sumber Daya Manusia | Karyawan | `/hr/employees` |
| Sumber Daya Manusia | Laporan kerja | `/hr/work-reports` |
| Sumber Daya Manusia | Penggajian | `/hr/payroll` |
| Sumber Daya Manusia | Rekap upah freelance | `/hr/freelance-pay` |
| Dokumen | Berkas | `/documents/files` |
| Dokumen | Tanda tangan › Tanda tangan dokumen | `/documents/signatures/documents` |
| Dokumen | Tanda tangan › Minta tanda tangan | `/documents/signatures/request` |
| Dokumen | Tanda tangan › Tanda tangan saya | `/documents/signatures/mine` |
| Laporan | Laporan › Arsip Bulanan | `/reports/monthly-archives` |
| Pengaturan | Perjalanan | `/settings/travel` |

### SDM (`hr_seed`) - 15 menu

| Grup | Menu | Halaman |
|---|---|---|
| Dasbor | Dasbor | `/` |
| Sumber Daya Manusia | Karyawan | `/hr/employees` |
| Sumber Daya Manusia | Tugas | `/hr/tasks` |
| Sumber Daya Manusia | Jadwal Kerja | `/hr/schedule` |
| Sumber Daya Manusia | Absensi | `/hr/attendance` |
| Sumber Daya Manusia | Kunjungan lokasi | `/hr/site-visits` |
| Sumber Daya Manusia | Cuti | `/hr/leave` |
| Sumber Daya Manusia | Lembur | `/hr/overtime` |
| Sumber Daya Manusia | Laporan kerja | `/hr/work-reports` |
| Sumber Daya Manusia | Penggajian | `/hr/payroll` |
| Sumber Daya Manusia | Rekap upah freelance | `/hr/freelance-pay` |
| Dokumen | Berkas | `/documents/files` |
| Dokumen | Tanda tangan › Tanda tangan dokumen | `/documents/signatures/documents` |
| Dokumen | Tanda tangan › Minta tanda tangan | `/documents/signatures/request` |
| Dokumen | Tanda tangan › Tanda tangan saya | `/documents/signatures/mine` |

### Layanan Pelanggan (`customer_service_seed`) - 15 menu

| Grup | Menu | Halaman |
|---|---|---|
| Dasbor | Dasbor | `/` |
| CRM & Penjualan | CRM › Pelanggan | `/crm/customers` |
| Proyek | Proyek | `/projects` |
| Proyek | Tiket | `/tickets` |
| Proyek | Garansi | `/warranties` |
| Proyek | Langganan & Lisensi › Kontrak lisensi | `/subscription` |
| Proyek | Langganan & Lisensi › Aplikasi | `/subscription/applications` |
| Proyek | Langganan & Lisensi › Validasi & Aktivasi | `/subscription/activations` |
| Inventaris | Aset & Peralatan › Peminjaman | `/assets/borrowings` |
| Dokumen | Berkas | `/documents/files` |
| Dokumen | Tanda tangan › Tanda tangan dokumen | `/documents/signatures/documents` |
| Dokumen | Tanda tangan › Minta tanda tangan | `/documents/signatures/request` |
| Dokumen | Tanda tangan › Tanda tangan saya | `/documents/signatures/mine` |
| Integrasi | WhatsApp AI (otomatisasi) › Percakapan | `/integrations/whatsapp-ai` |
| Integrasi | WhatsApp AI (otomatisasi) › Basis Pengetahuan FAQ | `/integrations/whatsapp-ai/faq` |

### Pemasaran (`marketing_seed`) - 14 menu

| Grup | Menu | Halaman |
|---|---|---|
| Dasbor | Dasbor | `/` |
| CRM & Penjualan | CRM › Pelanggan | `/crm/customers` |
| Inventaris | Produk | `/products` |
| Inventaris | Barang › Komponen | `/inventory/components` |
| Inventaris | Barang › Material | `/inventory/materials` |
| Inventaris | Barang › Kategori barang | `/product-categories` |
| Dokumen | Berkas | `/documents/files` |
| Dokumen | Tanda tangan › Tanda tangan dokumen | `/documents/signatures/documents` |
| Dokumen | Tanda tangan › Minta tanda tangan | `/documents/signatures/request` |
| Dokumen | Tanda tangan › Tanda tangan saya | `/documents/signatures/mine` |
| Integrasi | Katalog Website | `/integrations/website-catalog` |
| Integrasi | WhatsApp AI (otomatisasi) › Percakapan | `/integrations/whatsapp-ai` |
| Integrasi | WhatsApp AI (otomatisasi) › Basis Pengetahuan FAQ | `/integrations/whatsapp-ai/faq` |
| Integrasi | Webhook (n8n) | `/integrations/webhooks` |
