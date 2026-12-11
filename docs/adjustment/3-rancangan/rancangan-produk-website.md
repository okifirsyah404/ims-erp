# Rancangan produk website dinamis (landing page)

Disusun 2026-12-12. Kembali ke [catatan penyesuaian](../README.md).

**Status: keputusan Dafrin 12/12 (WP-1–WP-8). Tugas ERP-0333. Kode selesai
12/12 (branch `feat/erp-0333-website-products`), UAT
[`5-pengerjaan/uat/ERP-0333.md`](../5-pengerjaan/uat/ERP-0333.md) belum diuji.** Portal pelanggan tidak termasuk: portal tidak punya
katalog, pesanan online ada di B-38 ([`rancangan-portal-pesanan.md`](rancangan-portal-pesanan.md)).

## 1. Kondisi sekarang (dicek di kode 12/12)

ERP sudah punya katalog publik `/products/public/v1/catalog` (kunci website
`ewk_…`) dari kartu **Website Listing** di detail produk. Landing baru memakainya
di sebagian halaman:

| Bagian landing | Sumber sekarang |
|---|---|
| Daftar produk `/products` (daftar, filter, urutan, jumlah per kategori) | ERP |
| Pencarian | ERP |
| Pilihan filter/chip kategori, mega menu, menu mobile | Statis (`data/catalog.ts`) |
| Detail produk `/products/[slug]` (ringkasan, fitur, spesifikasi, galeri, datasheet) | Statis (`data/product-details.ts`); produk baru dari ERP memakai templat |
| Produk terkait | Statis |
| Beranda: produk unggulan dan kartu kategori (jumlah ditulis manual) | Statis (`data/home.ts`) |
| Keranjang, checkout (tampilan harga), validasi produk di form penawaran | Statis |
| Bandingkan produk, harga bertingkat di Minta Penawaran | Statis |

Kekurangan di ERP: tidak ada ringkasan website, fitur, tabel spesifikasi,
datasheet, tanda unggulan, ikon/gambar kategori; galeri `product.product_images`
sudah ada tetapi tidak dibuka ke publik; rating selalu 0 (tidak ada ulasan).
Bug: filter kategori membuang kategori yang hanya ada di ERP (dicek ke daftar
statis).

## 2. Keputusan

| No | Keputusan |
|---|---|
| WP-1 | **Isi detail website diisi di kartu Website Listing** pada detail produk ERP (yang mengisi: pemegang izin `catalog:*`, yaitu Pemilik, Penjualan, dan Pemasaran, termasuk Bilal; ikon dan gambar kategori ikut izin `product:update`, yaitu Pemilik dan Pembelian): ringkasan, daftar fitur, tabel spesifikasi (label + nilai), datasheet (berkas PDF). Galeri memakai **foto produk yang sudah ada** (urutan foto = urutan galeri, foto pertama = sampul) |
| WP-2 | **Rating disembunyikan** di kartu dan detail produk sampai ada fitur ulasan |
| WP-3 | **Tanda "Unggulan"** di Website Listing menentukan produk di beranda; **ikon dan gambar kategori** diisi di master kategori ERP; jumlah produk per kategori dihitung otomatis dari produk terbit |
| WP-4 | **Bandingkan produk dan harga bertingkat** di Minta Penawaran: belum ada datanya di ERP, jadi **ditampilkan "Segera hadir"** dulu; dikerjakan di pembaruan lanjutan |
| WP-5 | Produk terkait otomatis: produk terbit lain dalam kategori yang sama (tanpa isian baru) |
| WP-6 | Landing membaca semua data produk dari ERP (detail, terkait, beranda, menu, chip/filter kategori, keranjang, checkout, validasi form penawaran); data statis hanya untuk mode demo (`WEB_DATA_SOURCE=demo`) |
| WP-7 | **Produk saja.** Komponen dan material (modul Inventori, `inventory.component_models` / `inventory.materials`) tidak tampil di website; katalog dirancang supaya sumber komponen bisa ditambah nanti tanpa membongkar landing (tugas lanjutan, dibahas dengan Oki) |
| WP-8 | **Form produk di web-admin memberi tahu isian mana yang tampil di website / portal pelanggan**: kartu Website Listing diberi keterangan "Data di kartu ini tampil di landing page"; setiap isian yang dipakai publik diberi penanda "Tampil di website" (termasuk Nama, Foto, Harga jual, Kategori di form utama) dan keterangan tempat tampilnya (kartu produk, detail, beranda) |

## 3. Perubahan yang direncanakan

**ERP, data (`docs/database/docs.dbml` dulu, lalu Drizzle + migrasi):**

| Tabel | Kolom baru | Isi |
|---|---|---|
| `product.product_models` | `website_summary` text | Ringkasan/pengantar di halaman detail |
| | `website_features` jsonb | Daftar fitur (array teks) |
| | `website_specs` jsonb | Tabel spesifikasi (array `{label, value}`) |
| | `website_datasheet_object_key` text | Berkas PDF datasheet di object storage |
| | `is_featured` boolean (bawaan false) | Tanda Unggulan |
| `product.product_categories` | `icon` varchar | Nama ikon dari daftar tetap |
| | `image_object_key` text | Gambar kartu kategori |

**ERP, backend:** endpoint publik detail produk (ringkasan, fitur, spesifikasi,
galeri, datasheet, produk terkait); kategori membawa ikon, gambar, jumlah;
filter `featured`; berkas galeri/datasheet/gambar kategori lewat redirect seperti
foto produk sekarang.

**ERP, web-admin:** kartu Website Listing menambah isian di atas + Unggulan;
form kategori menambah ikon dan gambar. Penanda "Tampil di website" dan keterangan
tempat tampil di setiap isian publik (WP-8), juga di form utama produk (Nama,
Foto, Harga jual, Kategori) dan form kategori.

**Landing:** semua bagian di tabel 1 membaca ERP (WP-6); rating disembunyikan
(WP-2); halaman Bandingkan dan harga bertingkat jadi "Segera hadir" (WP-4);
bug filter kategori diperbaiki; respons ERP divalidasi (zod) untuk semua
operasi katalog.

## 4. Di luar lingkup

Ulasan/rating, varian/opsi produk, harga bertingkat, perbandingan produk,
katalog di portal pelanggan, checkout dan pesanan online (B-38).

**Sisa yang disadari saat pengerjaan (12/12):**

- Mega menu dan menu mobile di header tetap statis. Header ikut halaman yang
  dibangun saat build (prerender), jadi tidak bisa membaca ERP tanpa mengubah
  cara build. Usul lanjutan: server island untuk daftar kategori menu.
- Halaman proyek dan solusi (prerender) tetap memakai produk contoh pilihan.
- Gambar, galeri, dan datasheet publik hanya punya tautan bila `APP_URL`
  backend memakai https (aturan lama foto produk).
