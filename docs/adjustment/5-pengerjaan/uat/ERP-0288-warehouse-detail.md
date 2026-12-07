# UAT ERP-0288 WA-7-2 Detail gudang (kartu alamat + peta, penanggung jawab)

- Tugas: WA-7-2 Warehouse detail, bagian 2 dan 4,
  `docs/adjustment/spec/web-admin-adjustment.md` · backlog ERP-0288 ·
  rencana `rencana-gudang-inventaris.md` fase W4 (bagian 1 dan 3 di W5)
- Penulis kode: AI (Subagent W) · Branch: `fix/adjustment-warehouse-inventory`
- Lingkungan: lokal (web-admin :5173, backend :3001)
- Penguji: -
- Tanggal uji: -

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ⬜ Belum diuji |
| 2 | ⬜ Belum diuji |
| 3 | ⬜ Belum diuji |
| 4 | ⬜ Belum diuji |
| 5 | ⬜ Belum diuji |
| 6 | ⬜ Belum diuji |
| 7 | ⬜ Belum diuji |

**Hasil akhir:** belum diuji. UAT browser menunggu login admin oleh agen
utama.

**Cek awal:** hanya web-admin, `packages/map` (peta read-only baru) dan
locale; backend tidak berubah. Kartu statistik (bagian 1) dan tab barang
(bagian 3) masih versi lama sampai W5.

## Langkah

### 1. Skeleton
**Menu:** Inventaris → Gudang → buka satu gudang (throttle jaringan "Slow 4G")
**Harus terlihat:** skeleton berbentuk halaman: header, 6 kartu statistik,
kartu alamat dengan blok peta, judul seksi barang, baris tab dengan baris
tabel, dan (admin)
tabel penanggung jawab.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 2. Kartu alamat lengkap dengan peta
**Menu:** detail gudang yang alamatnya punya desa dan titik peta
**Harus terlihat:** kartu tanpa judul seksi di luar; judul "Alamat" di dalam
kartu dengan ikon pensil (tooltip "Ubah alamat"); label, alamat jalan,
RT/RW, desa, kecamatan, kabupaten/kota, provinsi, kode pos; peta read-only
dengan pin di titik tersimpan dan atribusi "© OpenStreetMap contributors"
(peta dimuat lazy).

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 3. Alamat tanpa titik peta
**Menu:** gudang beralamat tanpa lintang/bujur
**Harus terlihat:** di tempat peta tampil kotak kosong berikon "Belum ada
titik peta" dengan tombol "Ubah alamat" yang membuka dialog ubah.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 4. Gudang tanpa alamat
**Menu:** gudang tanpa alamat
**Harus terlihat:** `EmptyState` ikon pin "Belum ada alamat" dengan tombol
"Tambah alamat" (ikon `+`) yang membuka dialog ubah; setelah menyimpan
alamat, kartu menampilkan alamat dan peta.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 5. Seksi penanggung jawab (admin)
**Menu:** detail gudang sebagai admin aplikasi
**Harus terlihat:** di bawah tab, judul seksi "Penanggung jawab" dan
deskripsi; tidak ada lagi tab "Penanggung jawab" dan tidak ada tab
Organisasi; tabel: orang (avatar inisial, nama, email), ditugaskan sejak,
kolom Tindakan dengan ikon cabut (tooltip, merah). Tanpa penanggung jawab:
kotak kosong berikon.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 6. Tugaskan dan cabut
**Klik:** **Tugaskan** (ikon `+`) di header kartu → cari akun → **Tugaskan**;
lalu ikon cabut → konfirmasi
**Harus terlihat:** dialog pencarian akun; akun yang sudah ditugaskan tidak
muncul; toast "ditugaskan", baris muncul; cabut meminta konfirmasi, toast
"dicabut", baris hilang. Endpoint manager tidak berubah.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

### 7. Penanggung jawab non-admin
**Menu:** login sebagai PIC gudang (bukan admin) → detail gudang itu
**Harus terlihat:** kartu alamat dan tab Penyimpanan; **tidak** ada tab
produk/komponen/material dan **tidak** ada seksi penanggung jawab.

- [ ] ✅ Valid  - [ ] ❌ Tidak valid

## Temuan

Belum ada (`ERP-0288-F<n>` dicatat di sini bila langkah gagal).
