# UIUX-1 Sapuan UI/UX web-admin per peran

- Usulan: [`menu-per-peran-sekarang.md` bagian 1b](../../3-rancangan/menu-per-peran-sekarang.md) (Dafrin, 04/12: menu dan halaman membingungkan)
- Keputusan cara uji (Dafrin, 05/12): **semua peran sekaligus**; AI menyapu dulu, Dafrin menilai. Yang diperhatikan: halaman, form, **kolom tabel**, dan **tata letak** (UX).
- Lingkungan: lokal (web-admin :5173, backend :3001), database dev PostGIS (:15432), keadaan `main` sesudah B-51 dan B-37
- Tanggal sapuan: 2026-12-05
- Status: **menunggu penilaian Dafrin** (kolom "Nilai" kosong)

## Cara sapuan

1. Login dengan akun per orang: `aqim_seed` (95 halaman), `bella_seed` (62),
   `agus_md_seed` (22), `bilal_seed` (34), `agus_seed` (34), `dafrin_seed` (9).
   Fahri dan Ade bekerja di portal karyawan (belum disapu).
2. Setiap menu yang tampil dibuka di layar 1440×900, diambil tangkapan layar
   satu halaman penuh; tombol Tambah/Buat/…baru di halaman itu dibuka dan form-nya ikut difoto.
3. Pemeriksaan otomatis: halaman galat atau dialihkan, "Segera hadir", teks
   Inggris, breadcrumb, kolom tabel, tabel melebar, jenis isian form.
4. Semua tangkapan layar Aqim (95 halaman, ±70 form) ditinjau satu per satu
   dengan kriteria: judul dan breadcrumb, kolom tabel, tata letak, form,
   istilah. Temuan "Tinggi" yang paling berat dicocokkan ulang dengan gambarnya.
5. Tangkapan layar ada di `.tmp/uiux/<akun>/` (lokal, tidak di-commit).

**Hasil otomatis:** tidak ada halaman yang galat atau dialihkan karena hak
akses pada keenam akun; tidak ada halaman "Segera hadir" yang tampil di menu
(Templat sudah disembunyikan B-51). Peran selain Pemilik melihat halaman yang
sama dengan Aqim, hanya tombolnya lebih sedikit, jadi temuan di bawah berlaku
untuk semua peran yang membuka halaman itu.

## 1. Pola utama (urut dampak)

| No | Pola | Contoh | Jumlah kira-kira | Usulan perbaikan |
|---|---|---|---|---|
| P1 | **Data teknis tampil ke pengguna** | Piutang: nama pelanggan berupa ID `01a222ea-…`; Penyesuaian stok dan Log Audit: "Diajukan oleh"/"Pelaku" berisi ID pengguna; Rekonsiliasi: status `finance.reconciliation.status.draft`; Log aktivasi: `result.scheduled`; Nomor Kode: `numbering.type.expense_claim`, nama tabel `customer.code_numberings`; Berkas: jenis `employment_agreement`; Jurnal: sumber `procurement / goods_receipt`; Mutasi: rujukan `purchase_return:01a2…`; Template Syarat dan PO: `{{buyer_pic}}`; Webhook: UUID; peringatan berisi nama variabel server | ±15 halaman | Tampilkan nama (orang, pelanggan), label terjemahan, dan teks yang bisa dibaca; sembunyikan ID dan kode internal |
| P2 | **Breadcrumb bahasa Inggris** | "Cash bank", "Down payments", "Receipts", "Assets › Borrowings", "Documents", "Admin › Users", "Reports › Monthly archives", "Tax › Types" | 116 dari 256 halaman tersapu | Satu perbaikan di `components/layout/build-crumbs.ts`: label diambil dari daftar menu (`nav-config.ts`), bukan dari potongan alamat URL |
| P3 | **Judul halaman tidak sama dengan menu** | Prospek → "Daftar lead", Faktur → "Invoice", Kuitansi → "Kwitansi", Stok → "Saldo stok", Mutasi Barang → "Pergerakan stok", Material → "Bahan", Set Peralatan → "Set Perakas", Pesanan Pembelian → "Purchase order", Beban → "Klaim biaya", Berkas → "Dokumen", Penggajian → "Ringkasan gaji" | ±25 halaman | Satu nama per halaman: menu, breadcrumb, dan judul sama |
| P4 | **Istilah Inggris atau campuran** | Invoice, Sales order, Deal, Owner, QUOTATION, settlement, payment gateway, Petty cash, Request Investor, Placeholder, Template, company-level, pesan galat "The n8n webhook is not configured" | ±30 halaman | Daftar istilah baku Indonesia (glosarium) lalu diterapkan di locale `id` |
| P5 | **Format tanggal, angka, dan uang tidak seragam** | "5 Des 2026", "4 Desember 2026", "4/12/2026", "2026-11-20", "29/11/2026, 22.09.43", timestamp mentah di Dasbor; jumlah stok "3.000" (3 desimal, terbaca tiga ribu); uang "Rp 250.000,00" vs "250.000"; "0.24" pakai titik | Hampir semua tabel | Satu format tanggal di tabel ("5 Des 2026", jam bila perlu); jumlah tanpa desimal bila bulat; uang tanpa ",00" |
| P6 | **Tanda isian wajib tidak konsisten** | Sebagian form memakai "* wajib diisi", sebagian hanya menandai "(Opsional)"; tombol simpan kadang berlabel sama dengan judul dialog ("Tugas baru", "Catat lembur"), kadang "Buat" | Hampir semua form | Aturan baku form (RF dari langkah 7): tanda * pada isian wajib, tombol "Simpan" / "Batal" di posisi sama |
| P7 | **Tata letak header tidak seragam** | Judul di dalam kartu (Peminjaman), tombol utama di kiri bawah deskripsi (Retur Penjualan, Retur Pembelian, Gateway), di dalam kartu (Kunci API, Kas & Bank) atau dua kali (Aset tetap); halaman lebih menjorok (Anggaran proyek, Kunjungan lokasi, PPh 21) | ±20 halaman | Satu pola: judul + deskripsi di atas, tombol utama kanan atas, filter/pencarian di bawahnya |
| P8 | **Aksi baris hanya ikon tanpa label** | ‖, ✓, ⊘, ▷, panah balik, gembok, kertas pesawat; posisi ikon bergeser antar baris | ±15 tabel | Tooltip pada semua ikon, atau menu "⋮" dengan teks |
| P9 | **Satu pilihan dipecah jadi dua isian** | Form SPH ("Cari pelanggan" + "Pelanggan"), Proyek ("Cari deal" + "Deal"), PO ("Cari pemasok" + "Pemasok"); PO juga punya "Proyek" teks dan "Proyek (anggaran)" dropdown | 3 form utama | Satu kotak pilihan yang bisa diketik (seperti form Faktur) |
| P10 | **Tampilan kartu untuk daftar master** | Gudang, Produk, Komponen, Bahan, Register Aset, Berkas: harga dan nama terpotong ("Rp 2.500…", "Main wa…"), 107 berkas sulit dipindai | 6 halaman | Tabel dengan kolom tetap, atau kartu yang tidak memotong angka |

## 2. Temuan tingkat Tinggi (dicek ulang)

| No | Menu | Halaman | Temuan | Dicek |
|---|---|---|---|---|
| T1 | Keuangan › Piutang | `/finance/receivables` | Kolom Pelanggan berisi ID `01a222ea-62c4-…`, bukan nama | ✅ gambar |
| T2 | Keuangan › Rekonsiliasi | `/finance/reconciliation` | Status tampil `finance.reconciliation.status.draft` | ✅ gambar |
| T3 | Barang › Penyesuaian Stok | `/inventory/stock/adjustments` | "Diajukan oleh" berisi ID pengguna `jEIICK6N573…` | ✅ gambar |
| T4 | Administrasi › Log Audit | `/admin/audit` | "Pelaku" sebagian ID; Metadata kunci Inggris dan angka mentah | peninjau |
| T5 | Langganan › Validasi & Aktivasi | `/subscription/activations` | Badge `result.scheduled`; rincian bahasa Inggris | peninjau |
| T6 | Pengaturan › Nomor Kode | `/settings/code-numbers` | Label `numbering.type.*` belum diterjemahkan; nama tabel tampil | peninjau |
| T7 | Pengaturan › Dokumen | `/settings/documents` | Pesan kosong berisi `document.signature_request_expiry_days` dan "(ERP-0048)" | peninjau |
| T8 | Keuangan › Utang | `/finance/payables` | Tabel tagihan tanpa kolom Pemasok; "Belum dibayar 0" padahal total 832.500 dan belum ada pembayaran (perlu dicek apakah data atau tampilan) | peninjau |
| T9 | Keuangan › Jurnal | `/finance/journal` | Sumber `module / snake_case`, deskripsi otomatis bahasa Inggris | peninjau |
| T10 | Keuangan › Laporan Keuangan | `/finance/reports` | Semua laporan dalam satu halaman ±6.000 px tanpa tab | peninjau |
| T11 | Keuangan › Anggaran proyek | `/finance/project-budgets` | Halaman kosong hanya dropdown "Tanpa proyek", tanpa petunjuk | peninjau |
| T12 | Pajak › Pemotongan Pajak | `/finance/tax/withholding` | Form 11 isian tanpa label (hanya placeholder) langsung di atas daftar | peninjau |
| T13 | Barang › Stok, Mutasi Barang | `/inventory/stock`, `/inventory/stock/movements` | Jumlah 3 desimal ("3.000" untuk 3 pcs); tabel mutasi melebar, kolom Catatan/Waktu tersembunyi | peninjau |
| T14 | Aset › Catatan Servis | `/assets/service-records` | Satu tabel kosong per aset, halaman sangat panjang | peninjau |
| T15 | Penjualan › Faktur, Uang Muka, Kuitansi | `/sales/invoices`, `/sales/down-payments`, `/sales/receipts` | Judul "Invoice" dan "Kwitansi"; halaman Uang Muka memakai teks faktur | peninjau |
| T16 | Garansi | `/warranties` | Pesan kosong "Proyek ini belum punya surat garansi" di daftar semua garansi (temuan NM-8f) | peninjau |
| T17 | Integrasi › Webhook (n8n) | `/integrations/webhooks` | UUID di kolom Data; galat bahasa Inggris | peninjau |
| T18 | Dokumen › Berkas | `/documents/files` | Jenis dokumen kode mentah, tanggal ISO | peninjau |
| T19 | Dasbor | `/` | Tanggal campur termasuk timestamp mentah `2026-11-28T19:11:01.231Z` | peninjau |

"peninjau" = dari tinjauan tangkapan layar, belum dicocokkan ulang satu per satu.

## 3. Temuan per peran (bukan tampilan semata)

| No | Akun | Halaman | Temuan |
|---|---|---|---|
| R1 | `dafrin_seed` (Pekerja Lepas) dan peran lain tanpa hak menyetujui | Aset › Peminjaman | Tombol Setujui/Tolak/Batal tampil untuk semua yang bisa membaca daftar (`components/assets/borrowing-list.tsx` tidak memeriksa `asset_borrowing:approve`); server menolak, tetapi tombolnya menyesatkan |
| R2 | `bella_seed` | semua | 62 menu, 25 di antaranya hanya untuk membaca ([menu-per-peran-sekarang 1a](../../3-rancangan/menu-per-peran-sekarang.md)) |
| R3 | `bilal_seed`, `agus_seed` | Gudang | Peran Gudang tetapi bukan PIC gudang di DB dev, menu Gudang tidak tampil (alur gudang ditahan, catatan 05/12) |

## 4. Rincian per halaman

Kolom **Nilai** diisi Dafrin: ✅ setuju diperbaiki, ❌ bukan masalah, ✏️ catatan.

### 4.1 Dasbor, CRM, Penjualan, Proyek

| Menu | Halaman | Temuan | Tingkat | Nilai |
|---|---|---|---|---|
| Dasbor | / | Tidak ada judul; breadcrumb hanya "Beranda" | Rendah | |
| Dasbor | / | Tanggal campur: "26/11/2026", ISO "2026-12-01 s.d. 2026-12-05", timestamp mentah di Aktivitas terbaru | Tinggi | |
| Dasbor | / | Kartu "Organisasi" di paling atas tidak berguna bagi staf; "Rp 0,00" turun baris | Sedang | |
| CRM › Prospek | /crm/leads | Judul "Daftar lead", tombol "Lead baru" tidak sama dengan menu "Prospek"; breadcrumb "Crm" | Sedang | |
| CRM › Prospek | /crm/leads | Tidak ada kolom kontak (telepon/WA) dan estimasi nilai | Rendah | |
| CRM › Prospek | form | Isian telepon sangat sempit (hanya "81" terlihat); "Follow-up berikutnya" tampak nonaktif | Sedang | |
| CRM › Pelanggan | /crm/customers | Label "Owner" bahasa Inggris; tanggal "4/12/2026" | Sedang | |
| CRM › Pelanggan | /crm/customers | Kolom Kode monospace; tanda kosong "-" vs "—" | Rendah | |
| CRM › Pelanggan | form | Nama dan Email tanpa tanda wajib | Sedang | |
| Penjualan › SPH | /sales/quotes | Status "Deal" bahasa Inggris; tanggal ditulis panjang | Rendah | |
| Penjualan › SPH | form | Pilih pelanggan dua isian ("Cari pelanggan" + "Pelanggan") | Sedang | |
| Penjualan › SPH | form | Judul dokumen bawaan "QUOTATION"; label "Up (ditujukan kepada)" kurang jelas; Perihal tanpa tanda wajib | Sedang | |
| Penjualan › Sales order | /sales/orders | "Sales order" vs "Pesanan penjualan" di halaman lain | Sedang | |
| Penjualan › Sales order | /sales/orders | Tidak ada petunjuk bahwa SO dibuat dari SPH | Rendah | |
| Penjualan › Surat Jalan | /sales/deliveries | Tidak ada filter status | Rendah | |
| Penjualan › Surat Jalan | form | Label "Pesanan penjualan", teks bawaan "Pilih sales order" | Rendah | |
| Penjualan › Retur Penjualan | /sales/returns | Tombol utama "Retur barang" di kiri bawah deskripsi | Sedang | |
| Penjualan › Retur Penjualan | /sales/returns | Status "Diterima" berwarna seperti peringatan | Rendah | |
| Penjualan › Faktur | /sales/invoices | Judul, kartu, dan kolom memakai "Invoice" | Tinggi | |
| Penjualan › Faktur | /sales/invoices | Kolom "Termin tagihan" kosong semua; tidak ada kolom tanggal faktur | Sedang | |
| Penjualan › Faktur | form | "Jatuh tempo" memakai pemilih tanggal bawaan browser; tidak ada tombol Batal | Sedang | |
| Penjualan › Uang Muka | /sales/down-payments | Judul kartu "Invoice"; pesan kosong membahas faktur | Tinggi | |
| Penjualan › Kuitansi | /sales/receipts | Judul "Kwitansi" vs menu "Kuitansi"; kolom "Nomor invoice" | Tinggi | |
| Proyek | /projects | Pencarian di kanan filter status (halaman lain di kiri) | Rendah | |
| Proyek | form | Pilih deal dua isian ("Cari deal" + "Deal (Sales Order)") | Sedang | |
| Tiket | /tickets | Judul "Tiket Servis" vs menu "Tiket"; kolom Teknisi kosong semua | Rendah | |
| Tiket | form | Isian wajib tidak ditandai; "Kontak pelapor" bukan isian telepon | Sedang | |
| Garansi | /warranties | Pesan kosong dan placeholder pencarian disalin dari Proyek | Tinggi | |
| Langganan › Kontrak lisensi | /subscription | Breadcrumb tanpa "Kontrak lisensi" | Rendah | |
| Langganan › Aplikasi | /subscription/applications | Aksi hanya ikon; deskripsi bahasa Inggris | Sedang | |
| Langganan › Kunci API | /subscription/api-keys | Tombol "Kunci API baru" di dalam kartu; kolom "Diawali" terpotong dan istilahnya tidak jelas | Sedang | |
| Langganan › Validasi & Aktivasi | /subscription/activations | Badge `result.scheduled`; rincian bahasa Inggris; judul "Log validasi & aktivasi" | Tinggi | |

### 4.2 Keuangan, Pajak, Bonus & Investor

| Menu | Halaman | Temuan | Tingkat | Nilai |
|---|---|---|---|---|
| Keuangan | Kas & Bank | "Pemakaian invoice", "Catat settlement payment gateway", "Petty cash" | Sedang | |
| Keuangan | Kas & Bank | Tanggal ISO; teks bantuan tiga baris di atas tabel | Rendah | |
| Keuangan | Kas & Bank (form) | Kode, Nama, Akun GL tanpa tanda wajib; "Saldo awal (informasional)" membingungkan | Sedang | |
| Keuangan | Saldo Awal | Tanggal ISO; dua pemilih tanggal berbeda (1 Des dan 4 Des) | Sedang | |
| Keuangan | Saldo Awal | Tombol "Posting batch sebagai entri jurnal" istilah teknis; label "Cocok" berwarna peringatan | Rendah | |
| Keuangan | Daftar Akun | Judul "Bagan Akun" vs menu "Daftar Akun" | Sedang | |
| Keuangan | Daftar Akun | Ikon "‖" tanpa label; posisi ikon bergeser | Sedang | |
| Keuangan | Jurnal | Sumber `procurement / goods_receipt`; deskripsi otomatis bahasa Inggris | Tinggi | |
| Keuangan | Jurnal | Tanggal ISO; ikon panah merah tanpa label; desimal tidak konsisten | Sedang | |
| Keuangan | Jurnal (form) | Baris tanpa label kolom; peringatan "Debit harus sama dengan kredit" sudah muncul di form kosong | Rendah | |
| Keuangan | Aturan Posting | ±60 baris tanpa pencarian/filter; kolom "Transaksi bisnis" hampir selalu "Semua transaksi (bawaan)" | Sedang | |
| Keuangan | Aturan Posting | Nilai pembeda mentah bahasa Inggris (furniture, it, vehicle, cash, PPH4_2) | Sedang | |
| Keuangan | Pusat Biaya | Kolom Deskripsi kosong semua | Rendah | |
| Keuangan | Anggaran proyek | Halaman kosong tanpa petunjuk | Tinggi | |
| Keuangan | Aset tetap | Tombol "Kapitalisasi barang" dua kali; input tahun/bulan tanpa label | Sedang | |
| Keuangan | Aset tetap | Tanggal ISO; kelompok fiskal diubah langsung di tabel tanpa konfirmasi | Rendah | |
| Keuangan | Rekonsiliasi | Status `finance.reconciliation.status.draft` | Tinggi | |
| Keuangan | Rekonsiliasi | Tidak ada kolom akun kas/bank; tanggal ISO | Sedang | |
| Keuangan | Piutang | Kolom Pelanggan berisi ID | Tinggi | |
| Keuangan | Piutang | Tombol Ekspor terpisah di atas judul; "on-demand dari sub-buku AR"; "Tanggal per" ISO | Sedang | |
| Keuangan | Utang | Tanpa kolom Pemasok; "Belum dibayar 0" | Tinggi | |
| Keuangan | Utang | Ikon ✓ dan ⊘ tanpa label; tanggal ISO | Sedang | |
| Keuangan | Utang (form) | Subjudul salah konteks; tombol "Buat" vs "Simpan"; tanpa tanda wajib | Sedang | |
| Keuangan | Beban | Judul "Klaim biaya"; empat tabel dengan pola aksi berbeda | Sedang | |
| Keuangan | Beban (form) | Dropdown karyawan dan proyek tanpa label | Sedang | |
| Keuangan | Laporan Keuangan | Semua laporan satu halaman panjang tanpa tab | Tinggi | |
| Keuangan | Laporan Keuangan | "Marjin" vs "Margin"; teks kecil abu-abu | Rendah | |
| Keuangan | Tutup Periode | Judul "Penutupan Periode"; input tanpa label; tombol tidak tampak seperti tombol | Sedang | |
| Pajak | Jenis & Tarif Pajak | Tanggal ISO; ikon "‖" tanpa label | Sedang | |
| Pajak | Jenis & Tarif Pajak (form) | Teks bantuan sangat panjang | Rendah | |
| Pajak | Catatan Pajak | Tombol simpan berlabel "Catatan baru"; "Pratinjau" tidak jelas | Rendah | |
| Pajak | Rekap Pajak | Judul "Rekap Periode"; input tahun tanpa label | Sedang | |
| Pajak | Pemotongan Pajak | Form 11 isian tanpa label di atas daftar | Tinggi | |
| Pajak | Pemotongan Pajak | Teks bantuan teknis (Coretax, BPPU, 1-1820) | Sedang | |
| Pajak | Tabel PPh 21 | "Sejak 2024-01-01"; header lebih menjorok | Rendah | |
| Pajak | Koreksi & Bukti | Tidak ada tombol tambah; pesan kosong tidak menjelaskan cara memulai | Sedang | |
| Bonus & Investor | Data Investor | Breadcrumb diawali "Keuangan" | Rendah | |
| Bonus & Investor | Data Investor (form) | Tidak ada isian modal awal padahal disebut di deskripsi | Sedang | |
| Bonus & Investor | Request Investor | Judul "Request"; filter terpotong | Sedang | |
| Bonus & Investor | Pembayaran Investor | Pesan kosong ganda | Rendah | |
| Bonus & Investor | Dana Proyek | Tidak ada tombol tambah | Sedang | |
| Bonus & Investor | Pengaturan Bagi Hasil | Placeholder "contoh: 12,5" mirip nilai asli | Rendah | |
| Bonus & Investor | Bagi Hasil, Laporan Investor | Sesuai | - | |

### 4.3 Inventaris, Aset, Pengadaan

| Menu | Halaman | Temuan | Tingkat | Nilai |
|---|---|---|---|---|
| Gudang | /warehouses | Nama dan label statistik terpotong/tumpang tindih di kartu | Sedang | |
| Gudang | form | Tanpa tanda wajib; unggah foto di paling atas | Rendah | |
| Nilai Persediaan | /inventory/stock/value | Breadcrumb "Stok › …"; "Global warehouse"; kolom Gudang hanya kode | Rendah | |
| Produk | /products | Kartu memotong harga dan pelacakan; tombol "Barang baru" vs judul "Produk" | Sedang | |
| Produk | form | Tanpa tanda wajib; "Nomor seri" di master barang membingungkan | Sedang | |
| Barang › Komponen | /inventory/components | Deskripsi sama dengan Produk; tidak ada kolom stok | Rendah | |
| Barang › Komponen, Material | form | "Jenis" masih bisa diubah; tanpa tanda wajib | Rendah | |
| Barang › Material | /inventory/materials | Breadcrumb "Material", judul "Bahan"; kategori bahasa Inggris | Sedang | |
| Barang › Stok | /inventory/stock | Judul "Saldo stok"; "Global warehouse"; jumlah 3 desimal; tanggal "29/11/2026, 22.09.43" | Tinggi | |
| Barang › Stok | /inventory/stock | "Hitung ulang dari buku besar" teknis; kolom "Cakupan" tidak jelas | Sedang | |
| Barang › Terima Stok, Keluarkan Stok | form | Breadcrumb "Stok"; Jumlah tanpa satuan; tidak ada tombol Batal | Rendah | |
| Barang › Penyesuaian Stok | /inventory/stock/adjustments | "Diajukan oleh" berisi ID; aksi hanya ikon | Tinggi | |
| Barang › Kategori barang | /product-categories | Kolom "Slug URL" teknis; nama bahasa Inggris | Sedang | |
| Barang › Kategori barang | form | "Slug URL" isian pertama; urutan Batal/Simpan berbeda | Sedang | |
| Barang › Mutasi Barang | /inventory/stock/movements | Judul "Pergerakan stok"; rujukan kode teknis; tabel melebar | Tinggi | |
| Barang › Mutasi Barang | /inventory/stock/movements | Tidak ada kolom Gudang; "Keterangan status" selalu "Tercatat" | Sedang | |
| Aset › Register Aset | /assets/register | Nilai buku terpotong; label lokasi tidak seragam | Sedang | |
| Aset › Peminjaman | /assets/borrowings | Judul di dalam kartu; tanggal "11/12/2026"; filter "Permintaan" mirip tombol aksi; tidak ada kolom unit | Sedang | |
| Aset › Peminjaman | form | Halaman penuh (form lain dialog); tanpa tanda wajib dan tombol Batal | Sedang | |
| Aset › Catatan Servis | /assets/service-records | Satu tabel kosong per aset; tanpa tombol tambah, pencarian, filter | Tinggi | |
| Aset › Kategori Aset | /assets/categories | Nama bahasa Inggris; angka rata kiri | Rendah | |
| Aset › Set Peralatan | /assets/tool-sets | Judul "Set Perakas"; form hanya isian Nama tanpa label | Sedang | |
| Aset › Penghapusan Aset | /assets/disposals | Tombol "Penghapusan" tidak jelas; deskripsi teknis | Sedang | |
| Pengadaan › Pemasok | /procurement/suppliers | Ikon di judul; label kecil di atas pencarian; aksi hanya ikon | Rendah | |
| Pengadaan › Pemasok | form | Tidak ada isian alamat; Nama tanpa tanda wajib | Rendah | |
| Pengadaan › Permintaan Pembelian | form | Proyek isian teks bebas; dua gaya pemilih tanggal | Sedang | |
| Pengadaan › Pesanan Pembelian | /procurement/purchase-orders | Judul dan tombol "Purchase order"; tanggal ditulis panjang | Sedang | |
| Pengadaan › Pesanan Pembelian | form | Pilih pemasok dua isian; "Proyek" teks dan "Proyek (anggaran)" dropdown; placeholder "dd/mm/tttt" | Tinggi | |
| Pengadaan › Pesanan Pembelian | form | Template syarat menampilkan `{{grand_total_pct:50}}` | Sedang | |
| Pengadaan › Template Syarat | /procurement/term-templates | Placeholder teknis `{{supplier_quote_ref}}`; aksi hanya ikon | Sedang | |
| Pengadaan › Penerimaan Barang | /procurement/receipts | Tidak ada kolom Gudang; deskripsi teknis ("diposting", "HPP") | Sedang | |
| Pengadaan › Retur Pembelian | /procurement/purchase-returns | Tombol "Retur barang" di kiri bawah deskripsi | Sedang | |

### 4.4 SDM, Dokumen, Laporan, Integrasi, Administrasi, Pengaturan

| Menu | Halaman | Temuan | Tingkat | Nilai |
|---|---|---|---|---|
| SDM | Karyawan | Kolom "Tingkat" selalu "Organisasi"; kolom "Dibuat" tidak perlu; tanggal "1/12/2026"; "company-level" | Sedang | |
| SDM | Karyawan (form) | Nama lengkap dan Email login tanpa tanda wajib | Rendah | |
| SDM | Tugas | Judul "Tugas karyawan"; tombol simpan berlabel "Tugas baru" | Rendah | |
| SDM | Jadwal Kerja | Sel "Libur" paling mencolok; tanpa pencarian/filter untuk 46 karyawan | Sedang | |
| SDM | Absensi | Tombol "Simpan hari ini" di bawah 46 baris; freelance/lapangan ikut tampil | Sedang | |
| SDM | Kunjungan lokasi | Lebar halaman berbeda | Rendah | |
| SDM | Cuti | Kolom "Dari" berisi rentang; aksi tidak konsisten antarbaris; filter bulan tanpa label | Sedang | |
| SDM | Cuti (form) | Sisa kuota cuti tidak ditampilkan | Rendah | |
| SDM | Lembur (form) | "Jam" tanpa satuan atau batas | Rendah | |
| SDM | Laporan kerja | "Hari tanpa laporan" mendaftar semua tanggal merah; "Disusulkan" kurang jelas | Sedang | |
| SDM | Penggajian | Judul "Ringkasan gaji"; kata "owner"; "Tambah baris" teknis | Sedang | |
| SDM | Penggajian (form) | Uang dengan ",00"; tanpa tanda wajib | Sedang | |
| SDM | Rekap upah freelance | Uang "Rp 250.000,00"; kolom angka berisi teks; baris borongan sesak | Sedang | |
| Dokumen | Berkas | Judul "Dokumen" vs menu "Berkas"; jenis kode mentah; tanggal ISO; kartu besar sulit dipindai | Tinggi | |
| Dokumen | Tanda tangan dokumen, Minta tanda tangan, Tanda tangan saya | Gaya judul berbeda; tombol "Kirim permintaan" di kiri | Sedang | |
| Laporan | Arsip Bulanan | Tahun dan bulan diketik bebas | Sedang | |
| Integrasi | WhatsApp AI › Percakapan | Peringatan berisi nama variabel server; judul "WhatsApp AI" | Sedang | |
| Integrasi | FAQ asisten | Judul beda dengan menu; "Urutan" tanpa penjelasan | Rendah | |
| Integrasi | Webhook (n8n) | UUID di kolom Data; galat bahasa Inggris; judul "Event n8n" | Tinggi | |
| Administrasi | Pengguna | Tiga ikon aksi tanpa label; tanggal dengan detik; "Undangan tertunda" berisi undangan kedaluwarsa | Sedang | |
| Administrasi | Pengguna (form) | Saklar "Karyawan tetap" di form undang membingungkan | Sedang | |
| Administrasi | Log Audit | "Pelaku" berisi ID; Metadata kunci Inggris dan angka mentah | Tinggi | |
| Pengaturan | Perusahaan | Kartu "Pengaturan kunci/nilai" teknis; token "{COMPANY}"; tombol Simpan hanya di kartu pertama | Sedang | |
| Pengaturan | Organisasi | Tumpang tindih dengan Perusahaan (nama dan logo ganda) | Sedang | |
| Pengaturan | Nomor Kode | Nama tabel tampil; `numbering.type.*` belum diterjemahkan; contoh nomor PO merah "Lebih dari 12 karakter" | Tinggi | |
| Pengaturan | Gateway pembayaran | Tombol "Tambah gateway" di kiri; "xendit" huruf kecil | Sedang | |
| Pengaturan | Dokumen | Pesan kosong berisi kunci teknis dan "(ERP-0048)"; breadcrumb tanpa "Pengaturan" | Tinggi | |
| Pengaturan | Dokumen (form) | Input file bawaan browser tanpa gaya | Sedang | |
| Pengaturan | Penggajian | Tiga tombol Simpan; nama menu sama dengan Penggajian di SDM; "0.24" pakai titik | Sedang | |
| Pengaturan | Perjalanan | Judul "Biaya perjalanan"; Simpan di luar kartu | Rendah | |

## 5. Usulan langkah berikutnya (belum diputuskan)

1. Dafrin menilai kolom **Nilai** (atau cukup setuju/tolak per pola P1–P10).
2. Perbaikan yang murah dan berdampak besar lebih dulu, sebagai satu tugas:
   P2 breadcrumb (satu berkas), P1 data teknis tampil (±15 halaman), P3 judul
   = menu, P5 format tanggal/angka, R1 tombol peminjaman.
3. Pola tata letak (P6 form, P7 header, P8 ikon, P9 isian ganda, P10 kartu)
   masuk aturan baku halaman dan form di langkah 10, lalu diterapkan per halaman.
4. Istilah (P4): glosarium istilah Indonesia disepakati dulu (Faktur, Kuitansi,
   Pesanan Penjualan, Pesanan Pembelian, Prospek, …), lalu locale `id` disamakan.
5. Halaman yang akan berubah karena spec Oki (Laporan, Garansi, Langganan,
   Nilai Persediaan, WhatsApp AI, Katalog Website, Kunci API) tidak perlu
   dirapikan dulu.

## 6. Keputusan Dafrin (05/12)

- **Sumber teks Inggris dipisahkan** di penilaian: (a) terjemahan `id` yang
  memang memakai istilah Inggris (pilihan istilah, masuk glosarium P4);
  (b) teks yang tidak lewat terjemahan (breadcrumb dari URL, deskripsi dari
  backend, kunci terjemahan yang hilang, pesan galat server) = kekurangan
  kode; (c) isi data contoh seeder ("Petty cash", "Global warehouse",
  kategori bahasa Inggris) = bukan tampilan, dirapikan di seeder.
- **Tahap 2 (UIUX-2): sapuan khusus form**, ketiganya: (1) semua form
  termasuk form ubah dan dialog dari halaman detail (catat pembayaran, terima
  barang, setujui/tolak, kirim, tutup); (2) mencoba simpan form kosong untuk
  melihat pesan galat; (3) per form dicatat isian, wajib/tidak, jenis isian,
  urutan, dan pesan galatnya. Selama sapuan semua permintaan yang mengubah
  data diblokir di browser, jadi data dev tidak berubah.
- **Halaman login perlu dirancang ulang:** login web-admin, portal karyawan,
  portal investor, dan portal pelanggan tampil sama sehingga sulit dibedakan.
  Tangkapan layar keempatnya ikut diambil di UIUX-2 sebagai bahan rancangan.
