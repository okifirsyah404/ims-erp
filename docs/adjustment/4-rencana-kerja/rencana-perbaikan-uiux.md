# Rencana pengerjaan perbaikan UI/UX

Disusun 2026-12-05 dari [`UIUX-perbaikan.md`](../5-pengerjaan/uat/UIUX-perbaikan.md)
(hasil sapuan [UIUX-1](../5-pengerjaan/uat/UIUX-1.md) dan
[UIUX-2](../5-pengerjaan/uat/UIUX-2.md)). Status: **usulan**; RU-1 diputuskan (semua dikerjakan Dafrin, 05/12),
RU-1 sampai RU-21 diputuskan (05–06/12). **Belum ada kode: semua dicatat dulu, eksekusi menunggu instruksi Dafrin** (06/12).

## 0. Dasar yang sudah ada di kode (dipakai ulang, tidak dibuat baru)

| Kebutuhan | Sudah ada | Dipakai sekarang |
|---|---|---|
| Form baku: label dengan `*`, aturan sebelum mengetik, pesan di bawah isian | `components/form/form-field.tsx` (P7-6) | sebagian form |
| Ringkasan "Ada n isian yang perlu diperbaiki" | `components/form/form-error-summary.tsx` | ±10 berkas |
| Dialog form baku | `components/form/form-dialog.tsx` | ±39 berkas (dari ±95 berkas yang memakai `Dialog`) |
| Dialog konfirmasi | `components/confirm-dialog.tsx` (`useConfirm`) | ±43 berkas |
| Isian uang | `components/money-input.tsx` | aset, prospek, beban, tagihan |
| Tanggal bisnis | `lib/format.ts` (`formatBusinessDate`) | ±67 berkas; ±30 berkas masih `toLocaleDateString` / `toLocaleString()` |
| Aturan semua halaman (dialog tambah, kartu, tooltip ikon, tabel, skeleton) | spec Oki "All User Interface", **sudah masuk #287** | – |

Jadi sebagian besar pekerjaan adalah **memindahkan form dan tombol lama ke
komponen yang sudah ada**, bukan membuat komponen baru.

## 1. Aturan pengerjaan (berlaku untuk semua tugas U-*)

- Ikuti `docs/adjustment/5-pengerjaan/README.md`: entri peta kode, berkas UAT,
  backlog/features/progress/catatan-progres di perubahan yang sama, nomor ERP
  diambil saat mulai kode.
- **Langkah pertama tiap tugas: cek ulang di `main`.** Sapuan dijalankan
  sebelum #287/#288; butir yang sudah beres dicoret di `UIUX-perbaikan.md`
  dengan bukti.
- Semua teks baru ada di `en` dan `id`; teks yang dihapus dihapus dari
  keduanya (uji paritas dan kunci mati).
- Halaman yang diubah atau dihapus spec Oki (`UIUX-perbaikan.md` bagian G)
  tidak disentuh.
- UAT per tugas di browser dengan akun per orang (`<nama>_seed`).

## 2. Daftar tugas

Ukuran: **K** kecil (≤1 hari), **S** sedang (2–3 hari), **B** besar (>3 hari).
Pemilik modul mengikuti pembagian modul (Dafrin: CRM/Penjualan, Lisensi,
Integrasi, Pengadaan/Gudang/Barang, Portal pelanggan, SDM; Oki: Keuangan,
Pajak, Investor, Aset; bagian bersama web-admin: Dafrin).

### Fase 1 - prioritas tinggi dan murah

#### U-1 Breadcrumb dari nama menu, nomor dokumen di breadcrumb detail (C1, A3 sebagian) - K - Dafrin

- **Sekarang:** `components/layout/build-crumbs.ts` hanya mengenal alamat yang
  terdaftar di `LABELS`; alamat lain diambil dari potongan URL
  (`prettifySegment`: `/finance/cash-bank` → "Cash bank"); halaman detail dan
  ubah menampilkan UUID.
- **Seharusnya:** label diambil otomatis dari `navSections`
  (`components/sidebar/nav-config.ts`, `url` → `titleKey`) sebelum jatuh ke
  potongan URL; grup induk (Pengaturan, Integrasi, Administrasi) ikut tampil;
  segmen `$id` memakai label dari halaman (kode dokumen) lewat `enrich` /
  `staticData.crumb`, bukan UUID.
- **Berkas:** `components/layout/build-crumbs.ts`, test `build-crumbs*.test.ts`,
  bila perlu `staticData.crumb` di beberapa rute detail.
- **Test:** tiap `url` di `navSections` menghasilkan label menu; tidak ada
  label hasil potongan URL untuk alamat menu.
- **UAT:** 10 halaman contoh dari UIUX-1 (Kas & Bank, Peminjaman, Pengguna,
  Berkas, Tarif pajak, detail SPH, ubah Karyawan) tampil berbahasa Indonesia
  dengan grup induk dan nomor dokumen.

#### U-2 Konfirmasi untuk tindakan berisiko (A1) - S - per pemilik modul

- **Sekarang:** 11 tindakan langsung mengirim perintah (UIUX-2 K1–K11).
- **Seharusnya:** setiap tindakan memakai `useConfirm` dengan kalimat akibatnya
  ("Pelanggan tidak bisa dipilih lagi di SPH baru"); tindakan yang mengubah
  status dokumen meminta **alasan** bila endpoint menerimanya (bila belum,
  konfirmasi saja dan catat sebagai usulan backend).
- **Berkas (web-admin):**

| Tindakan | Berkas | Pemilik |
|---|---|---|
| Nonaktifkan pelanggan | `routes/_authed/crm/customers/$customerId.tsx` | Dafrin |
| Nonaktifkan pemasok | `routes/_authed/procurement/suppliers/index.tsx`, `$supplierId.tsx` | Dafrin |
| Setujui permintaan pembelian | `routes/_authed/procurement/purchase-requests/$purchaseRequestId/index.tsx` | Dafrin |
| Ajukan / Batalkan penyesuaian stok | `components/inventory/adjustment-list.tsx`, `adjustment-detail.tsx` | Dafrin |
| Perpanjang lisensi | `routes/_authed/subscription/$contractId/index.tsx` (ikut spec bila kontrak pindah ke detail proyek) | Dafrin |
| Batalkan cuti yang disetujui | `routes/_authed/hr/leave/index.tsx` | Dafrin |
| Hapus tugas proyek | `components/projects/project-tasks-card.tsx` | Dafrin (berkas yang sama dengan B-50) |
| Nonaktifkan akun buku besar | `components/finance/account-list.tsx` | Oki |
| Tutup PPN masa, tutup periode | `components/finance/closing-page.tsx` | Oki |
| Arsipkan bulan | `routes/_authed/reports/monthly-archives/index.tsx` | ikut spec (halaman dihapus) |
| Kirim ulang webhook | `routes/_authed/integrations/webhooks/index.tsx` | ikut spec (WA-4) |

- **Test:** komponen menampilkan dialog sebelum memanggil API (mock API tidak
  dipanggil bila dibatalkan).
- **UAT:** tiap tindakan: klik → dialog → Batal tidak mengubah apa pun → Ya
  menjalankan.

#### U-3 Nama, bukan ID (A2) - S - backend + web, lintas modul

- **Sekarang:** Piutang menampilkan `customerId`
  (`components/finance/receivables-page.tsx` `partyKey='customerId'`);
  Penyesuaian stok menampilkan ID pengaju (`components/inventory/adjustment-list.tsx`,
  `adjustment-detail.tsx`); Log Audit jatuh ke `actorUserId` bila email kosong
  (`routes/_authed/admin/audit/index.tsx`).
- **Seharusnya:** respons membawa nama (pelanggan lewat kontrak modul
  customer, pengguna lewat kontrak `user` `summaries`), web menampilkan nama.
- **Berkas (dicek saat desain, Gate 1):** service laporan aging piutang
  (finance), service daftar penyesuaian (inventory), service log audit (audit)
  + kontraknya; tiga berkas web di atas.
- **Skema:** tidak. Lintas modul lewat kontrak ekspor (aturan modul).
- **Pemilik:** finance → Oki; inventory dan audit → Dafrin.
- **Test:** service mengisi nama; nama kosong bila rekaman sumber terhapus.

#### U-4 Kunci terjemahan dan kode internal tidak tampil (A3, A4) - S - web + locale

- **Sekarang (UIUX-1 T2, T5–T7, T9, T18):** status rekonsiliasi, hasil log
  aktivasi, jenis penomoran, jenis dokumen, sumber jurnal, rujukan mutasi,
  pesan kosong Pengaturan Dokumen, metadata Log Audit, pilihan surat jalan/BPB
  di form retur berupa UUID.
- **Seharusnya:** semua lewat label terjemahan (kunci dinamis didaftarkan di
  `DYNAMIC_PREFIXES`), rujukan ditampilkan sebagai nomor dokumen, metadata
  audit sebagai label + nilai terformat.
- **Berkas:** layar yang disebut di `UIUX-perbaikan.md` A3/A4; locale
  `finance`, `projects`, `settings`, `documents`, `admin`, `inventory`.
- **Pemilik:** per modul (rekonsiliasi, jurnal → Oki; sisanya Dafrin).
- **Test:** uji kunci mati dan paritas; test render untuk badge status.

#### U-5 Tombol sesuai hak dan galat jaringan (A7, A8) - K - Dafrin

- Peminjaman: Setujui/Tolak/Batal disembunyikan bila tidak punya
  `asset_borrowing:approve` / bukan pengaju (`components/assets/borrowing-list.tsx`).
- Galat jaringan: "Failed to fetch" diganti pesan `common` ("Tidak bisa
  terhubung ke server. Periksa koneksi lalu coba lagi.") di pembaca galat
  bersama (`lib/api-error.ts` dan klien API yang membaca `error.message`).
- **UAT:** `dafrin_seed` tidak melihat tombol Setujui; server dimatikan → pesan
  Indonesia.

#### U-6 Periksa dua kejanggalan data (A5, A6) - K - Oki

- Utang: kolom Pemasok dan "Belum dibayar 0" pada tagihan 832.500 tanpa
  pembayaran (data atau perhitungan).
- Ubah tarif pajak: pesan "diperbarui" muncul walau penyimpanan gagal
  (kemungkinan pesan sukses sebelum server menjawab).
- Hasilnya: perbaikan atau catatan "bukan masalah" dengan bukti.

### Fase 2 - pola form baku dan format

#### U-7 Form ke komponen baku, per modul (B1–B10) - B (dibagi per modul)

- **Seharusnya (sama untuk semua form):**
  1. Tombol Simpan **tidak dinonaktifkan** karena isian kosong; saat ditekan
     tampil `FormErrorSummary` + pesan per isian (`FormField`), fokus ke
     isian pertama yang salah.
  2. Isian wajib bertanda `*`; "(Opsional)" seragam; keterangan "* wajib diisi".
  3. Validasi aplikasi, bukan `required` bawaan browser (`noValidate` pada form).
  4. Label tombol: "Simpan" atau kata kerja spesifik untuk aksi berisiko;
     Batal kiri, aksi kanan; selalu ada Batal.
  5. Uang memakai `MoneyInput`, jumlah memakai input angka.
  6. Setiap isian berlabel; istilah teknis disembunyikan.
  7. Satu kotak pilihan yang bisa diketik untuk referensi (pelanggan, deal,
     pemasok, proyek), tanpa kotak "Cari …" terpisah.
  8. Satu komponen tanggal.
  9. Form panjang dibagi bagian.
  10. Perbaikan isi form tertentu (`UIUX-perbaikan.md` B10).
- **Dibagi:**

| Tugas | Modul / form (nomor UIUX-2) | Pemilik |
|---|---|---|
| U-7a | CRM dan Penjualan: Pelanggan, alamat, SPH, Sales order (buat faktur, buat surat jalan), Surat Jalan, Retur Penjualan, Faktur (F3–F16) | Dafrin |
| U-7b | Pengadaan, Gudang, Barang: PR, PO, Terima barang, Retur Pembelian, Template Syarat, Pemasok, Gudang, Barang/Komponen/Material, Kategori, Penyesuaian stok (F60–F66, F73–F87) | Dafrin |
| U-7c | Lisensi dan Integrasi: kontrak, kunci, aplikasi, Kunci API, FAQ (F54–F59, F99) | Dafrin (sebagian ikut spec) |
| U-7d | SDM: Karyawan, Tugas, Cuti, Lembur, Penggajian, Upah freelance (F88–F96) | Dafrin |
| U-7e | Proyek, Tiket, Aset: Proyek, BAST, Tiket (Dafrin); Peminjaman, Kategori aset, Set perkakas, Penghapusan (Oki, PH) (F48–F53, F68–F72) | Dafrin / Oki |
| U-7f | Keuangan, Pajak, Investor: Kas & Bank, Saldo Awal, Akun, Jurnal, Aturan Posting, Pusat Biaya, Aset tetap, Rekonsiliasi, Utang, Beban, Pajak, Investor (F17–F47) | Oki |
| U-7g | Administrasi dan Pengaturan: Undang pengguna, Ubah peran, Nomor Kode, Gateway, Kop surat, Tanda tangan (F97, F101–F105) | Dafrin |

- **Test:** per form, test render: simpan kosong menampilkan ringkasan dan
  pesan per isian, tombol tidak nonaktif.
- **UAT:** per tugas, setiap form: simpan kosong → ringkasan + pesan; isi
  lengkap → tersimpan.

#### U-8 Format tanggal dan angka (C4, C5) - S - Dafrin (bersama)

- Ganti `toLocaleDateString` / `toLocaleString()` di ±30 berkas dengan helper
  `lib/format.ts` (tanggal "5 Des 2026", tanggal + jam "5 Des 2026 14.30");
  tabel tanpa ISO; jumlah tanpa desimal bila bulat; uang tanpa ",00" kecuali
  ada sen.
- **Berkas:** `lib/format.ts` (+ test), berkas yang memakai format lokal.
- **Pemilik:** helper oleh Dafrin; berkas modul Oki dikabari / ikut U-7f.

### Fase 3 - istilah dan judul

#### U-9 Glosarium istilah dan judul = menu (C2, C3) - S - Dafrin + persetujuan

1. **Daftar istilah dulu** (dokumen, belum kode): Faktur, Kuitansi, Pesanan
   Penjualan, Pesanan Pembelian, Prospek, Pemilik, penyelesaian pembayaran,
   gateway pembayaran, permintaan, templat, dll. Diselaraskan dengan
   `GLOSSARY.md` (#289) dan disetujui Oki/Pemilik.
2. Locale `id` disamakan dengan daftar itu; judul halaman, menu, breadcrumb,
   dan tombol memakai nama yang sama.
3. Teks buatan backend (deskripsi jurnal, rincian log aktivasi) lewat kunci
   `api` (C6), oleh pemilik modulnya.

### Fase 4 - tata letak dan login

#### U-10 Tata letak halaman (D1–D9) - B - per pemilik modul, bersama langkah 10

- Header seragam, kartu yang memotong teks, tabel yang melebar atau kurang
  kolom kunci, Laporan Keuangan dengan tab, Catatan Servis satu tabel,
  Anggaran proyek, Pemotongan Pajak, Absensi.
- Dikerjakan bersama penataan menu langkah 10 dan Side Nav spec Oki supaya
  halaman tidak ditata dua kali.

#### U-11 Rancangan ulang halaman login (E1–E4) - S - Dafrin

1. **Mockup** keempat login (web-admin, portal karyawan, portal investor,
   portal pelanggan) untuk dipilih: nama aplikasi besar, warna aksen dan
   ilustrasi per aplikasi, kalimat untuk siapa, tautan ke portal lain,
   contoh isian yang tepat. Disetujui Dafrin dulu.
2. Kode: `apps/web-admin` (`components/form/login-form.tsx`, rute login),
   `apps/web-employee`, `apps/web-investor` (komponen login masing-masing),
   gambar login yang rusak diperbaiki.
3. Portal pelanggan diterjemahkan bersama B-38.

### Pelengkap

#### U-12 Data contoh seeder berbahasa Indonesia (C7) - K - pemilik seeder

- "Petty cash" → "Kas kecil", "Global warehouse" → "Gudang utama", kategori
  barang dan aset, nilai pembeda aturan posting. Seeder idempoten, dijalankan
  dua kali di database sementara.

#### U-14 Halaman Karyawan (SDM): peran ganda, data diri, detail, arsip, ekspor, tata letak - S - Dafrin

Dari uji manual Dafrin 06/12 ([UIUX-3 D1–D7](../5-pengerjaan/uat/UIUX-3-SDM.md))
ditambah S2–S4 sapuan SDM. Dikerjakan lebih dulu dari U-7d karena berdiri
sendiri.

- **Seharusnya:**
  1. **Peran ganda (D1, S2):** form Karyawan baru dan form Ubah memakai
     kotak centang peran seperti dialog Ubah peran
     (`components/admin/user-roles-dialog.tsx`), hanya peran yang boleh
     diberikan pemanggil (`useGrantableOrgRoles`), **tanpa peran bawaan**
     (wajib pilih minimal satu); di form Ubah, peran bisa diubah oleh yang
     berhak mengubah anggota.
  2. **Data diri (D4):** Jenis kelamin, Tempat lahir, Tanggal lahir, Status
     pernikahan bisa diisi di form Ubah karyawan dan diubah sendiri oleh
     pengguna di `/accounts` (kartu "Data diri"); di form tambah mengikuti
     keputusan RU-6.
  3. **Detail dari tabel (D3):** aksi baris "Detail" (ikon mata, tooltip)
     ke halaman detail karyawan; nama karyawan juga bisa diklik.
  4. **Arsip (D5):** sesuai keputusan RU-7 (usulan: filter "Diarsipkan" di
     daftar karyawan + tombol Pulihkan, dengan konfirmasi sebelum arsip).
  5. **Ekspor (D6):** galat 500 diperbaiki; berkas Excel berisi kolom yang
     tampil dengan filter yang sedang aktif.
  6. **Tata letak form Ubah (D2):** bagian Identitas, Data diri,
     Kepegawaian, Penempatan, Pajak & BPJS disusun rapat tanpa ruang kosong;
     teks bantuan dipendekkan; tombol Batal/Simpan di kanan bawah sesuai pola
     form; breadcrumb memakai kode karyawan (bersama U-1).
  7. **Dialog Tambah rekening (D7)** dilebarkan (`sm:max-w-lg` atau
     sesuai isi).
  8. Pola form baku U-7 (tanda `*`, tombol tidak nonaktif tanpa
     penjelasan, label tombol "Undang & buat", pemilih tanggal aplikasi)
     berlaku untuk form Karyawan baru dan Ubah (S3).
- **Berkas (rencana):** `apps/web-admin/src/components/hr/employee-create-dialog.tsx`,
  `employee-edit-form.tsx`, `employee-list.tsx`, `employee-salary-cards.tsx`,
  `employee-account-card.tsx`, rute `routes/_authed/accounts.tsx` (+ kartu
  data diri di `components/account/`), `lib/hr-api.ts`, `lib/account-api.ts`
  bila perlu; backend: `app/human-resource` (kontrak dan service ubah
  karyawan untuk data diri dan peran, ekspor, daftar arsip/pulihkan bila
  RU-7 disetujui), `app/user` (ubah data diri sendiri, `/users/me`), lewat
  kontrak antarmodul; locale `hr`, `account`.
- **Skema/migrasi:** tidak, kecuali RU-6 memilih memindahkan data diri ke
  data karyawan (`docs.dbml` dulu, Gate 1–2).
- **Test:** service ubah karyawan menyimpan peran ganda dan menolak peran
  yang tidak boleh diberikan; data diri tersimpan di akun login; ekspor
  mengembalikan berkas; daftar arsip dan pulihkan (bila RU-7).
- **UAT (rencana):**
  1. `hr_seed`: Karyawan baru dengan dua peran (kotak centang), tanpa peran
     bawaan → tersimpan dua peran.
  2. Ubah karyawan yang punya login: isi data diri → tampil di detail.
  3. `fahri_seed`/`bella_seed` di `/accounts`: ubah data diri sendiri.
  4. Tabel: ikon Detail membuka halaman detail.
  5. Arsipkan → konfirmasi → karyawan muncul di filter Diarsipkan → Pulihkan.
  6. Ekspor → berkas terunduh sesuai filter.
  7. Form Ubah tanpa ruang kosong besar, tombol di kanan bawah; dialog
     Tambah rekening lebar.

**Prompt AI (salin):**

```text
Kerjakan U-14 (halaman Karyawan SDM) dari
docs/adjustment/4-rencana-kerja/rencana-perbaikan-uiux.md dan temuan
docs/adjustment/5-pengerjaan/uat/UIUX-3-SDM.md (D1-D7, S2-S4), sesuai
keputusan RU-6 dan RU-7. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Peran ganda memakai pola components/admin/user-roles-dialog.tsx dan
useGrantableOrgRoles (server tetap memeriksa peran yang boleh diberikan).
Data diri tetap di akun login kecuali RU-6 memutuskan lain; lintas modul
lewat kontrak (human-resource -> user), bukan repository modul lain.
Cari dan perbaiki penyebab galat 500 GET /human-resources/employees/export.
Form memakai komponen P7-6 (FormField, FormErrorSummary, FormDialog).
Teks baru en + id. Tulis uat/U-14.md, uji di browser dengan hr_seed,
fahri_seed, bella_seed; perbarui backlog/features/progress/catatan-progres.
```

#### U-15 Halaman Tugas SDM (`/hr/tasks`) - S - Dafrin

Dari uji manual Dafrin 06/12 ([UIUX-3 D8–D13](../5-pengerjaan/uat/UIUX-3-SDM.md)) dan S15.
**Bersinggungan dengan spec Oki WA-6-1 / BE-7-1 / DB-6 (modul tugas, ADR-0035):
API pindah ke `/tasks`.** Kerjakan bersama atau sesudah perpindahan API itu
supaya halaman tidak dibuat dua kali.

- **Seharusnya:**
  1. **Tambah tugas** (RU-8): dialog lebar dua kolom (`max-w-3xl`), tanpa rute
     `/new`, dengan tata letak rapi (judul besar, rincian ±6 baris, kolom kanan:
     karyawan, tenggat, prioritas bila ada), tombol Batal/Simpan di kanan bawah.
  2. **Karyawan dipilih dengan kotak pilihan yang bisa diketik** (nama, kode,
     penempatan) menggantikan `EmployeeSelect` biasa; bila nanti ada daftar
     jenis tugas, pakai pola yang sama.
  3. **Isian judul dan rincian lebih besar**; tenggat memakai komponen tanggal
     aplikasi (bukan bawaan browser).
  4. **Daftar tugas per karyawan** (RU-9): bagian "Tugas" di detail karyawan
     (terbuka, terlambat, selesai) + tombol "Tambah tugas untuk karyawan ini"
     yang membuka dialog dengan karyawan sudah terpilih.
  7. **Filter Karyawan di daftar Tugas memakai kotak pilihan yang bisa
     diketik** (tabel tetap dipakai); dengan lebih dari 10 karyawan, dropdown
     biasa sulit dipakai (temuan Dafrin 06/12). Berlaku juga untuk filter dan
     pilihan karyawan di halaman SDM lain (Cuti, Lembur, Kunjungan lokasi,
     Penggajian, Absensi bila ada), lihat B7.
  5. Judul halaman = menu "Tugas"; tombol simpan "Simpan"; tanda `*` (S15).
  6. **Data contoh di seeder** (sekarang hanya dibuat lewat API di DB dev):
     tugas terbuka, lewat tenggat, tanpa tenggat, selesai, dibatalkan.
- **Berkas (rencana):** `apps/web-admin/src/routes/_authed/hr/tasks/index.tsx`
  `components/hr/employee-select.tsx` diganti/ditambah
  versi yang bisa diketik (dipakai di form dan filter), detail karyawan
  (`routes/_authed/hr/employees/$employeeId*`) untuk RU-9, `lib/hr-records-api.ts`
  (atau `lib/task-api.ts` bila WA-6-1 sudah masuk), locale `hr`, seeder
  `apps/backend/database/seeders/seed/hr*.seeder.ts`.
- **Skema:** tidak.
- **UAT (rencana):** tambah tugas dengan mencari karyawan "bel" → Bella;
  rincian panjang terlihat utuh; tenggat dengan pemilih tanggal aplikasi;
  tugas tampil di daftar dan di detail karyawan (RU-9); seeder dua kali tanpa
  duplikat.

**Prompt AI (salin):**

```text
Kerjakan U-15 (halaman Tugas SDM) dari
docs/adjustment/4-rencana-kerja/rencana-perbaikan-uiux.md dan temuan
docs/adjustment/5-pengerjaan/uat/UIUX-3-SDM.md D8-D13, sesuai keputusan RU-8 (dialog lebar dua kolom)
dan RU-9 (bagian Tugas di detail karyawan); filter Karyawan memakai kotak pilihan
yang bisa diketik. Cek dulu status spec Oki WA-6-1/BE-7-1 (modul tugas, API /tasks,
ADR-0035) di docs/adjustment/spec; jangan membuat helper API ganda.
Ikuti AGENTS.md dan 5-pengerjaan/README.md; form memakai komponen P7-6,
tombol Simpan tidak dinonaktifkan saat kosong (RU-3), tenggat memakai
komponen tanggal aplikasi. Tambahkan data contoh tugas ke seeder (idempoten,
dijalankan dua kali). Teks baru en + id. Tulis uat/U-15.md, uji dengan
hr_seed; perbarui backlog/features/progress/catatan-progres.
```

#### U-16 Jadwal kerja SDM (`/hr/schedule`) - S - Dafrin

Dari uji manual Dafrin 06/12 ([UIUX-3 D15–D18](../5-pengerjaan/uat/UIUX-3-SDM.md)) dan S10.

- **Seharusnya:**
  1. **Hapus sekaligus (D15, RU-10):** kotak centang per baris karyawan
     (dan "pilih semua" di kepala tabel) + tombol **"Hapus jadwal"** yang
     membuka dialog rentang tanggal (bawaan: minggu yang tampil) dengan
     ringkasan "n jadwal akan dihapus" dan konfirmasi. Hapus per sel tetap ada.
  2. **Isi dari pola (D16):** pilihan karyawan memakai kotak pilihan yang bisa
     diketik dan **bisa memilih beberapa karyawan** (atau "Semua karyawan
     aktif"); bila RU-10 (a), karyawan yang dicentang di tabel langsung
     terpilih.
  3. **Nama shift (D17, RU-11):** label diganti "Label shift (opsional)"
     dengan petunjuk "Contoh: Pagi, Siang, Malam. Tampil di bawah jam pada
     jadwal."
  4. **Dialog lebih lebar (D18):** dialog sel `sm:max-w-lg`, dialog Isi dari
     pola `sm:max-w-3xl` dengan pola mingguan sebagai tabel tujuh baris yang
     rapi.
  5. Pencarian karyawan di atas tabel jadwal dan pembeda karyawan lapangan/
     freelance (S10, bersama U-10).
- **Berkas (rencana):** `apps/web-admin/src/routes/_authed/hr/schedule/index.tsx`
  (pecah ke `components/hr/schedule-*.tsx` bila perlu), kotak pilihan karyawan
  yang bisa diketik (sama dengan U-15), `lib/hr-records-api.ts`, locale `hr`;
  backend `app/human-resource`: **rute hapus banyak** (mis.
  `POST /human-resources/schedules/bulk-delete` dengan daftar karyawan + rentang
  tanggal, hak `schedule:delete`, hapus lunak, satu transaksi, tercatat di
  audit) dan pengisian pola untuk beberapa karyawan bila kontrak sekarang hanya
  satu; `role-permission.md` diregenerasi.
- **Skema:** tidak.
- **Test:** service hapus banyak hanya menghapus jadwal karyawan dan rentang yang
  diminta, menolak tanpa hak, menolak rentang lebih dari batas (mis. 62 hari
  seperti pengisian); isi pola untuk beberapa karyawan.
- **UAT (rencana):** centang 3 karyawan → Hapus jadwal minggu ini → 3×7 sel
  kosong; Isi dari pola untuk 2 karyawan yang dicari dengan mengetik; label
  shift dengan petunjuk; dialog lebar.

**Prompt AI (salin):**

```text
Kerjakan U-16 (Jadwal kerja SDM) dari
docs/adjustment/4-rencana-kerja/rencana-perbaikan-uiux.md dan temuan
docs/adjustment/5-pengerjaan/uat/UIUX-3-SDM.md D15-D18, sesuai keputusan
RU-10 dan RU-11. Backend: rute hapus banyak jadwal (rentang tanggal + daftar
karyawan, hak schedule:delete, hapus lunak, satu transaksi, audit) di modul
human-resource; regenerasi docs/architecture/role-permission.md. Web: kotak
centang baris + dialog Hapus jadwal dengan ringkasan dan konfirmasi; Isi dari
pola dengan kotak pilihan karyawan yang bisa diketik dan bisa beberapa; label
shift dengan petunjuk; dialog lebih lebar. Ikuti AGENTS.md dan
5-pengerjaan/README.md; teks baru en + id; tulis uat/U-16.md, uji dengan
hr_seed; perbarui backlog/features/progress/catatan-progres.
```

#### U-17 Absensi SDM (`/hr/attendance`) - K - Dafrin

Dari uji manual Dafrin 06/12 ([UIUX-3 D19–D20](../5-pengerjaan/uat/UIUX-3-SDM.md)). **Tampilan sekarang dinilai cukup oleh Dafrin**; S9 (tombol simpan di bawah, pencarian) tidak dikerjakan kecuali filter karyawan.

- **Seharusnya:**
  1. **Filter karyawan memakai kotak pilihan yang bisa diketik** (tab Daftar dan Rekap bulanan; komponen sama dengan U-15).
  2. Sesuai RU-12: status **Cuti tidak bisa dipilih manual** (hanya dari menu Cuti); pilihan manual Hadir, Izin, Sakit, Alpa, Libur; baris karyawan yang absen lewat check-in lokasi (lapangan/freelance) diberi tanda "check-in lokasi" agar tidak diisi dua kali.
- **Berkas (rencana):** `apps/web-admin/src/components/hr/attendance-list.tsx`, `routes/_authed/hr/attendance/index.tsx`, kotak pilihan karyawan bersama; backend `app/human-resource/services/attendance.service.ts` (tolak status `leave` dari isian manual/impor bila RU-12 disetujui) + test; locale `hr`.
- **Skema:** tidak.
- **UAT (rencana):** cari karyawan dengan mengetik di filter; pilihan status tanpa Cuti; hari cuti yang disetujui tetap terkunci; impor dengan status Cuti ditolak dengan pesan jelas.

#### U-18 Pemilih karyawan (dan proyek) yang bisa diketik, dipakai di semua tempat - S - Dafrin

Dasar untuk U-15, U-16, U-17, U-19 dan B7. Temuan Dafrin 06/12
([UIUX-3 D10, D14, D16, D19, D21](../5-pengerjaan/uat/UIUX-3-SDM.md)).

- **Sekarang:** satu pemilih karyawan bersama berupa dropdown biasa
  (`components/hr/employee-select.tsx`, 6 berkas) dan beberapa halaman
  membuat dropdown sendiri (`employeesQueryOptions`, maks. 100 karyawan).
  Kotak pilihan yang bisa diketik sudah ada per fitur (`components/crm/company-combobox.tsx`,
  `finance/account-combobox.tsx`, `investor/project-combobox.tsx`,
  `assets/borrower-combobox.tsx`, `assets/unit-combobox.tsx`,
  `invite/role-combobox.tsx`).
- **Seharusnya:** satu `EmployeeCombobox` bersama dengan pola yang sama:
  mengetik nama/kode/penempatan, hasil dari server (tanpa batas 100), pilihan
  tunggal atau ganda (`multiple`), pilihan "Semua karyawan" untuk filter;
  mengganti `EmployeeSelect` dan dropdown karyawan buatan sendiri di semua
  halaman (Tugas, Jadwal, Absensi, Cuti, Lembur, Kunjungan lokasi,
  Penggajian, Laporan kerja, form karyawan/proyek). Bila pola dasar kotak
  pilihan diangkat jadi komponen umum, kotak pilihan per fitur di atas
  dipindah ke sana bertahap.
- **Berkas (rencana):** `apps/web-admin/src/components/hr/employee-combobox.tsx`
  (baru), semua pemakai `EmployeeSelect`/`employeesQueryOptions` sebagai
  pemilih; backend: daftar karyawan dengan `search` sudah ada
  (`GET /human-resources/employees?search=`), dicek saat desain.
- **Test:** komponen mencari lewat server, mode ganda, pilihan "Semua".
- **UAT:** di setiap halaman SDM, ketik "fah" → Fahri; filter dengan dua
  karyawan (bila ganda).

#### U-19 Kunjungan lokasi SDM (`/hr/site-visits`) - K - Dafrin

Dari pengecekan 06/12 ([UIUX-3 D22–D27](../5-pengerjaan/uat/UIUX-3-SDM.md)).
Bersinggungan dengan B-49 (lokasi proyek beberapa titik, radius per proyek).

- **Seharusnya:**
  1. **Filter proyek berisi proyek** untuk peran yang bisa membaca kunjungan
     lokasi tetapi tidak punya `project:read`: daftar pilihan proyek diambil
     dari rute yang memakai hak kunjungan lokasi (mis. pilihan proyek di rute
     site-attendance), bukan `GET /projects`; kotak pilihan bisa diketik (U-18).
  2. **Rentang bawaan minggu ini** (Senin sampai hari ini), bukan hanya hari ini.
  3. **Kolom dipisah:** Jarak (dengan lencana radius) dan **Uang makan**
     (Dalam kota/Luar kota) sebagai kolom sendiri; **Catatan** check-in tampil.
  4. Teks "Masuk 00.58 · belum keluar".
  5. Filter status: Semua, Dalam radius, Di luar radius (+ "Belum ada titik
     lokasi" sesudah B-49).
- **Berkas (rencana):** `apps/web-admin/src/routes/_authed/hr/site-visits/index.tsx`,
  `components/hr/site-visit-list.tsx`, `lib/project-api.ts`; backend
  `app/project` (pilihan proyek untuk kunjungan lokasi, filter status bila
  belum ada) + `role-permission.md`; locale `hr`.
- **UAT:** `hr_seed`: filter proyek berisi PRJ-DEMO-001; halaman dibuka
  menampilkan kunjungan minggu ini; kolom Uang makan dan Catatan; filter Di
  luar radius.

#### U-20 Cuti SDM (`/hr/leave`) - S - Dafrin

Dari uji manual Dafrin 06/12 ([UIUX-3 D28–D35](../5-pengerjaan/uat/UIUX-3-SDM.md)) dan S5–S7.

- **Seharusnya:**
  1. **Pencarian nama/kode karyawan** di atas tabel (D28), dengan kotak
     pilihan karyawan U-18 atau kotak cari biasa yang dikirim ke server.
  2. **Aksi sebagai ikon** dengan tooltip, tanpa menu ⋮ (D29, RU-13): Setujui,
     Tolak, Ubah, Batalkan.
  3. **Catat cuti** (D30): dialog lebar (`sm:max-w-2xl`); karyawan dengan kotak
     pilihan U-18; **jenis cuti sebagai radio button** berisi nama dan **sisa
     kuota** ("Cuti tahunan · sisa 10 dari 12 hari", D31) setelah karyawan
     dipilih; tanggal Dari–Sampai dengan pemilih tanggal aplikasi; **jumlah
     hari kerja tampil langsung** dan **peringatan** bila melebihi sisa kuota
     atau bertumpuk dengan cuti lain (D32); Alasan; tanda `*`; tombol
     "Simpan" tidak dinonaktifkan (RU-3).
  4. Kolom **Periode** dengan tanggal pendek (D33).
  5. **Batalkan cuti yang disetujui**: konfirmasi + alasan (D34, sama dengan U-2).
  6. **Lampiran (RU-14):** isian unggah berkas di dialog Catat cuti; **wajib
     untuk Sakit** (surat dokter, foto/PDF), opsional untuk jenis lain; tampil
     dan bisa dibuka dari daftar/detail cuti.
- **Berkas (rencana):** `apps/web-admin/src/routes/_authed/hr/leave/index.tsx`
  (dialog dipisah ke `components/hr/leave-dialog.tsx`), `components/hr/request-actions.tsx`
  atau `components/data-table/row-actions` (RU-13), `lib/hr-records-api.ts`,
  locale `hr`; backend `app/human-resource/services/leave.service.ts` bila
  perlu rute pratinjau hari/bentrok (atau dihitung di web dengan aturan yang
  sama) dan alasan pembatalan; RU-14 bila lampiran disetujui.
- **UAT (rencana):** cari "ami" → baris Ami; aksi tampil sebagai empat ikon;
  Catat cuti: pilih Bella dengan mengetik → radio menampilkan sisa kuota →
  pilih 3 hari → "3 hari kerja"; tanggal bertumpuk → peringatan; batalkan cuti
  disetujui → konfirmasi + alasan.

#### U-21 Lembur SDM (`/hr/overtime`) - S - Dafrin

Dari pertanyaan Dafrin 06/12 ([UIUX-3 D36–D39](../5-pengerjaan/uat/UIUX-3-SDM.md)) dan S8.

- **Sekarang:** pengajuan lembur berisi tanggal dan **jam desimal** (0 < jam ≤ 24); disetujui atasan; upah lembur dihitung di penggajian bila saklar "Upah lembur" di Pengaturan › Penggajian dinyalakan, dengan **tarif tetap per jam untuk semua karyawan** atau, bila kosong, **rumus PP 35/2021** (gaji pokok ÷ 173, jam pertama ×1,5, berikutnya ×2; `apps/backend/src/app/human-resource/utils/payroll-deduction.ts`).
- **Seharusnya:**
  1. **Isian jam mulai–jam selesai** (RU-15) dengan pemilih jam aplikasi; durasi tampil otomatis ("2 jam 30 menit"); disimpan sebagai jam desimal; pembulatan sesuai RU-15 dijelaskan di dialog.
  2. **Perkiraan upah** tampil di dialog dan di daftar lembur ("± Rp125.000") sesuai aturan yang berlaku (tarif karyawan / tarif perusahaan / rumus), dengan keterangan aturan mana yang dipakai; bila saklar upah lembur mati, tampil "Upah lembur tidak dihitung (Pengaturan › Penggajian)".
  3. **Tarif per karyawan** (RU-16, opsional) di data gaji karyawan, menimpa tarif perusahaan.
  4. **Pemilih karyawan** kotak pilihan bisa diketik (U-18) di dialog dan filter.
  5. Pola form baku (tanda `*`, tombol "Simpan" tidak dinonaktifkan, label tombol), aksi sebagai ikon (RU-13), dialog lebih lebar.
- **Berkas (rencana):** `apps/web-admin/src/routes/_authed/hr/overtime/index.tsx` (dialog dipisah), `settings/payroll/index.tsx` (keterangan aturan), data gaji karyawan (`components/hr/employee-salary-cards.tsx`) untuk RU-16; backend `app/human-resource` (kontrak lembur jam mulai/selesai atau tetap jam desimal + pembulatan, `utils/payroll-deduction.ts` urutan tarif, rute perkiraan upah bila dihitung server); skema bila RU-16 (`docs.dbml` dulu, Gate 1–2, migrasi, seeder).
- **Test:** perhitungan durasi dan pembulatan; urutan tarif (karyawan → perusahaan → rumus); upah lembur di penggajian sama dengan perkiraan.
- **UAT (rencana):** catat lembur 17:00–19:30 → "2 jam 30 menit", perkiraan sesuai tarif; karyawan dengan tarif sendiri dipakai tarifnya; setujui → Hitung dari absensi → upah lembur di gaji sama.

#### U-22 Laporan kerja SDM (`/hr/work-reports`) dirancang ulang - S - Dafrin

Dari pengecekan 06/12 atas permintaan Dafrin ("tidak user friendly sama sekali"),
[UIUX-3 D40–D48](../5-pengerjaan/uat/UIUX-3-SDM.md) dan S11. Laporan harian wajib
untuk semua karyawan (LK-1), jadi semua karyawan tetap terdaftar; yang diubah
cara menampilkannya.

- **Seharusnya (daftar):**
  1. **Ringkasan di atas:** jumlah karyawan lengkap / ada yang kosong / belum
     mengisi sama sekali pada periode, bisa diklik sebagai filter.
  2. **Satu pemilih periode** (Minggu ini, Minggu lalu, Bulan ini, rentang
     sendiri) dipakai daftar dan rincian; tidak ada dua pengatur periode.
  3. **Filter:** cari karyawan (U-18), penempatan (Kantor/Lapangan),
     kelengkapan (Lengkap/Ada yang kosong/Belum sama sekali).
  4. **Kolom:** Karyawan (+ penempatan), **Diisi x dari y hari** dengan bilah
     kemajuan, **Terlambat** (mengganti istilah "Disusulkan"), **Kosong** (jumlah
     hari sebagai lencana; tanggalnya di rincian, bukan deretan tanggal merah),
     **Nilai** terakhir bila sudah dinilai, aksi **"Lihat laporan"** (ikon mata,
     bukan ikon tautan keluar).
  5. Urutan bawaan: yang paling banyak kosong di atas.
- **Seharusnya (rincian, RU-17):** halaman `/hr/work-reports/$employeeId`:
  kartu ringkasan (diisi, terlambat, jam kerja, hadir, cuti, lembur, tugas
  selesai); **kalender atau daftar hari dengan lencana status** (Diisi,
  Terlambat, Kosong, Belum lewat, Cuti/Libur) dan isi pekerjaan; ringkasan dan
  rencana karyawan; **penilaian Pemilik dengan pilihan 1–5 berlabel** (radio
  atau bintang, bukan dropdown "1–5") + komentar; tombol PDF berikon.
- **Berkas (rencana):** `apps/web-admin/src/routes/_authed/hr/work-reports/index.tsx`
  (daftar), `$employeeId.tsx` (baru, rincian; `$employeeId.print.tsx` tetap),
  komponen `components/hr/work-report-*.tsx`, klien API HR; backend
  `app/human-resource` (ringkasan kelengkapan, filter penempatan/kelengkapan,
  jumlah hari kosong sebagai angka bila belum ada) + test; locale `hr`;
  `routeTree.gen.ts`.
- **Test:** ringkasan kelengkapan sesuai data; filter kelengkapan; urutan
  "paling banyak kosong".
- **UAT (rencana):** buka halaman → ringkasan dan tabel ringkas tanpa deretan
  tanggal; klik "Belum sama sekali" → tersaring; Lihat laporan Fahri → halaman
  rincian dengan status per hari; Pemilik memberi nilai dengan pilihan
  berlabel; Kembali → filter tetap.

#### U-23 Penggajian SDM (`/hr/payroll`) - S - Dafrin

Dari uji manual Dafrin 06/12 ([UIUX-3 D49–D55](../5-pengerjaan/uat/UIUX-3-SDM.md)), S12–S13.

- **Sekarang:** tabel 10 kolom per karyawan per bulan (Pokok, Tunjangan, Uang
  lembur, Bonus, Potongan, PPh 21, BPJS, Gaji bersih); tombol Isi dari bulan
  lalu, Impor, Tambah baris, Hitung dari absensi, Setujui (Pemilik), Unduh slip.
  Dialog "Tambah baris" sempit dengan `EmployeeSelect` biasa; "Potongan lain"
  satu angka; "Catatan" tercetak di slip gaji.
- **Seharusnya:**
  1. **Dialog lebar dua kolom** (`sm:max-w-3xl`): kiri Pendapatan (Pokok,
     Tunjangan, Uang lembur, Bonus), kanan Potongan (absensi: alpa, izin tanpa
     gaji, terlambat, pro-rata; potongan lain), bawah Gaji bersih yang
     dihitung langsung (tanpa ",00") + Catatan dengan petunjuk "Tercetak di
     slip gaji, contoh: Bonus proyek PRJ-001".
  2. **Karyawan dengan kotak pilihan bisa diketik** (U-18); karyawan yang sudah
     punya baris bulan itu ditandai/tidak bisa dipilih lagi.
  3. **Potongan dan tunjangan rinci** sesuai RU-18 (baris jenis + keterangan +
     nilai, tercetak di slip).
  4. **Halaman lebih jelas:** langkah kerja bulan itu sebagai urutan (1 Isi dari
     bulan lalu → 2 Hitung dari absensi → 3 Periksa → 4 Disetujui Pemilik → 5
     Slip) dengan status bulan; **kartu ringkasan** (jumlah karyawan, total gaji
     bersih, total potongan, karyawan aktif yang belum punya baris); kolom
     dikelompokkan **Pendapatan / Potongan / Gaji bersih** dengan baris yang bisa
     dibuka untuk rinciannya; judul "Penggajian" (bukan "Ringkasan gaji"),
     tombol "Tambah gaji karyawan".
  5. Pola form baku dan aksi ikon (RU-3, RU-13).
- **Berkas (rencana):** `apps/web-admin/src/routes/_authed/hr/payroll/index.tsx`
  (dialog dan ringkasan ke `components/hr/payroll-*.tsx`),
  `components/hr/payslip-document.tsx` (rincian di slip), klien API HR; backend
  `app/human-resource` (rincian potongan/tunjangan bila RU-18, ringkasan bulan)
  + skema (`docs.dbml` dulu) + seeder; locale `hr`.
- **UAT (rencana):** tambah gaji Bella dengan mengetik nama; dua potongan (kasbon,
  denda) dan satu tunjangan transport → total dan gaji bersih benar → slip memuat
  ketiganya dan catatan; kartu ringkasan dan urutan langkah sesuai status bulan.

#### U-24 Rekap upah freelance (`/hr/freelance-pay`) lebih rinci - S - Dafrin

Dari pertanyaan Dafrin 06/12 ([UIUX-3 D56–D58](../5-pengerjaan/uat/UIUX-3-SDM.md)), S14.
Pembayaran tetap oleh Keuangan; SDM melihat.

- **Seharusnya (RU-19):**
  1. **Daftar:** ringkasan periode (jumlah freelance, total upah, sudah dibayar,
     belum dibayar), filter proyek dan karyawan (U-18), uang tanpa ",00",
     kolom angka hanya berisi angka (borongan ditandai lencana, nilainya di
     rincian), aksi "Lihat rincian".
  2. **Halaman rincian per freelance** `/hr/freelance-pay/$employeeId`: daftar hari
     (tanggal, proyek, check-in diterima/ditolak dengan jarak, laporan harian
     ada/tidak, **sah/tidak beserta alasannya**, dibayar/belum), pekerjaan
     borongan (pekerjaan, proyek, nilai, status), **riwayat pembayaran**
     (tanggal, nilai, kas/bank, pembayar, dibatalkan beserta alasan).
  3. Kotak "Cara pakai" tetap, dipendekkan.
- **Berkas (rencana):** `apps/web-admin/src/routes/_authed/hr/freelance-pay/index.tsx`,
  `$employeeId.tsx` (baru), klien API; backend `app/human-resource`
  (rute rincian hari dan riwayat pembayaran per freelance; data sudah ada di
  check-in lokasi, laporan harian, dan pembayaran upah) + `role-permission.md`;
  locale `hr`.
- **UAT (rencana):** buka rincian Ade → hari 1–5 Des dengan alasan tidak sah
  (mis. "laporan harian kosong"), riwayat pembayaran; filter proyek di daftar.

#### U-25 Berkas dan Tanda tangan (grup Dokumen) - S - Dafrin

Rekomendasi tata letak atas permintaan Dafrin 06/12, dari sapuan UIUX-1/UIUX-3
(S16, S17, T18). Berlaku untuk semua peran (menu Dokumen terbuka untuk semua).

- **Sekarang:** Berkas berupa kartu besar empat per baris dengan ikon kosong
  yang sama, 107 dokumen jadi 6 halaman; jenis kode mentah
  (`employment_agreement`), tanggal ISO, judul "Dokumen" (menu "Berkas"),
  breadcrumb "Documents", pencarian dengan tombol "Cari". Tanda tangan terpecah
  tiga menu: Tanda tangan dokumen (log dengan filter metode), Minta tanda tangan
  (form langsung di halaman + daftar kiriman), Tanda tangan saya (gambar,
  menunggu, riwayat); pilihan metode di tingkat halaman; tenggat bawaan hari
  ini padahal paling cepat besok; judul berikon kecil, berbeda dari halaman lain.
- **Seharusnya:**
  1. **Berkas (RU-20):** tabel dengan kolom Nomor, Judul, **Jenis** (label
     Indonesia: Perjanjian Kerja, Slip Gaji, Retur Pembelian, …), **Pihak
     terkait** (pelanggan/pemasok/karyawan), **Tanggal** ("30 Nov 2026"),
     **Status** (Draf/Terbit/Dibatalkan), **Tanda tangan** (mis. 1/2), aksi ikon
     (Lihat, Unduh, Bagikan, Minta tanda tangan); filter Jenis, Status, rentang
     tanggal; pencarian langsung (tanpa tombol Cari); tab cepat Semua ·
     Penjualan · Pembelian · SDM · Proyek; klik baris membuka **panel pratinjau**
     (halaman pertama PDF, info, riwayat tanda tangan).
  2. **Tanda tangan (RU-21):** satu menu dengan tab **Menunggu saya** (bawaan,
     lencana jumlah; tombol Tanda tangani membuka dialog yang memuat pilihan
     metode Elektronik/Basah/Stempel per permintaan) · **Saya minta** (daftar
     kiriman dengan status per penandatangan; tombol "Minta tanda tangan"
     kanan atas membuka **dialog lebar**: dokumen dan penandatangan dengan
     kotak pilihan bisa diketik, catatan, tenggat bawaan +3 hari kerja) ·
     **Semua tanda tangan** (log lengkap untuk yang berhak).
  2a. **Pratinjau (keputusan Dafrin 06/12, wajib):** panel pratinjau di Berkas
     (halaman pertama/semua halaman PDF yang bisa digulir, perbesar, unduh);
     di Tanda tangan, dialog "Tanda tangani" menampilkan **pratinjau dokumen
     di sebelah kiri** dan pilihan metode di kanan, sehingga dokumen dibaca
     sebelum ditandatangani; di dialog "Minta tanda tangan", dokumen yang
     dipilih langsung tampil pratinjaunya; tab Saya minta dan Semua tanda
     tangan juga bisa membuka pratinjau dari baris. Dokumen yang belum punya
     berkas PDF menampilkan keterangan yang jelas (bukan area kosong).
  3. **Gambar tanda tangan saya** pindah ke halaman Akun saya (`/accounts`),
     diberi umpan balik unggah (S17).
  4. Judul halaman = menu; breadcrumb "Dokumen › Berkas" / "Dokumen › Tanda
     tangan" (U-1); header seragam.
- **Berkas (rencana):** `apps/web-admin/src/routes/_authed/documents/files/index.tsx`,
  `documents/signatures/*` (digabung ke satu rute bertab), `components/documents/*`,
  `routes/_authed/accounts.tsx` (kartu gambar tanda tangan),
  `components/sidebar/nav-config.ts` (satu menu Tanda tangan, rute lama dihapus
  tanpa alias), `build-crumbs.ts`, `routeTree.gen.ts`, locale `documents`,
  `signatures`, `nav`; backend `app/document` bila perlu label jenis/pihak
  terkait, jumlah tanda tangan per dokumen, dan filter tanggal/jenis.
- **UAT (rencana):** Berkas: tabel dengan jenis berlabel, filter Perjanjian
  Kerja, pratinjau di panel; Tanda tangan: tab Menunggu saya dengan jumlah,
  Minta tanda tangan dari aksi baris Berkas dengan dokumen terpilih, tanda
  tangani dengan metode di dialog, unggah gambar di Akun saya.

#### U-13 Sapuan pelengkap (F) - K - Dafrin

- Tombol yang belum tercakup, form portal karyawan dan portal pelanggan, dan
  form per peran; memakai skrip sapuan yang sama (permintaan pengubah data
  diblokir). Hasil ditambahkan ke `UIUX-perbaikan.md`.

## 3. Urutan dan ketergantungan

```text
Fase 1: U-1, U-5 (Dafrin, kecil)  ─┐
        U-2, U-4 (per modul)       ├─ bisa paralel
        U-3 (backend lintas modul) │
        U-6 (Oki, periksa)        ─┘
Fase 2: U-8 helper format ─→ U-7a..g per modul (paralel Dafrin / Oki)
Fase 3: daftar istilah disetujui ─→ U-9
Fase 4: U-10 bersama langkah 10 dan Side Nav spec Oki
        U-11 mockup ─→ setuju ─→ kode (boleh mulai kapan saja)
Kapan saja: U-12, U-13
```

Perkiraan total: Fase 1 ±1 minggu, Fase 2 ±2 minggu (dua orang paralel),
Fase 3 ±3 hari setelah istilah disetujui, Fase 4 mengikuti langkah 10.

## 4. Yang perlu diputuskan

| No | Pertanyaan | Usulan |
|---|---|---|
| RU-1 | Pembagian kerja dengan Oki sesuai kolom "Pemilik" di atas? | **Diputuskan Dafrin 05/12: semua tugas U-1 sampai U-13 dikerjakan Dafrin**, termasuk layar modul Oki (Keuangan, Pajak, Investor, Aset); kolom "Pemilik" tinggal penunjuk pemilik modul yang perlu dikabari/meninjau |
| RU-2 | Mulai dari Fase 1 (U-1, U-5, U-2) sekarang? | **Diputuskan Dafrin 06/12: ya, urutan fase dipakai**; eksekusi menunggu instruksi Dafrin (catat dulu) |
| RU-3 | Tombol Simpan tidak lagi dinonaktifkan saat kosong (pola U-7 butir 1) disepakati jadi aturan baku? | **Diputuskan Dafrin 06/12: ya**, sesuai komponen P7-6 |
| RU-4 | Daftar istilah (U-9) dibuat sebagai bagian `GLOSSARY.md` atau dokumen sendiri di `docs/adjustment`? | **Diputuskan Dafrin 06/12: dokumen sendiri berbahasa Indonesia**, ditautkan dari `GLOSSARY.md` |
| RU-5 | Login (U-11): mockup dibuat di kanvas desain atau langsung prototipe halaman? | **Diputuskan Dafrin 06/12: prototipe halaman** |
| RU-6 | Data diri (jenis kelamin, tempat/tanggal lahir, status pernikahan) disimpan di mana? | **Diputuskan Dafrin 06/12: (a) tetap di akun login.** Diisi di form Ubah karyawan bila sudah punya login dan diubah sendiri oleh pemiliknya di `/accounts`; form tambah tidak memuatnya (diisi saat klaim undangan). Tanpa perubahan skema |
| RU-7 | Karyawan yang diarsipkan ditampilkan di mana? | **Diputuskan Dafrin 06/12:** filter "Diarsipkan" di daftar karyawan + tombol **Pulihkan**; konfirmasi sebelum mengarsipkan |
| RU-8 | Tambah tugas SDM sebagai halaman baru atau dialog? | **Diputuskan Dafrin 06/12: (b) tetap dialog tetapi lebar dua kolom** (judul dan rincian besar di kiri, karyawan dengan kotak pilihan bisa dicari dan tenggat di kanan); tidak membuat rute `/new`, jadi sesuai aturan All User Interface |
| RU-9 | Daftar tugas per karyawan ditampilkan di mana (web-admin)? | **Diputuskan Dafrin 06/12: (a) bagian "Tugas" di detail karyawan** (terbuka, terlambat, selesai) + tombol "Tambah tugas untuk karyawan ini"; karyawan sendiri tetap di portal ("Tugas saya") |
| RU-10 | Hapus jadwal sekaligus memakai cara apa? | **Diputuskan Dafrin 06/12: (a)** centang baris karyawan + tombol "Hapus jadwal" dengan rentang tanggal (bawaan minggu yang tampil) |
| RU-11 | "Nama shift" dibuat seperti apa? | **Diputuskan Dafrin 06/12: (a)** tetap isian bebas opsional, diganti "Label shift (opsional)" dengan contoh |
| RU-12 | Apakah SDM perlu mengisi absensi (termasuk Cuti) secara manual? | **Diputuskan Dafrin 06/12 (sesuai usulan): SDM tetap bisa mengisi** sebagai koreksi dan cadangan (Sakit dengan surat dokter, Izin, Alpa, Libur, lupa check-in), karena potongan gaji B-39 membaca Alpa/Izin/Terlambat dari absensi dan tidak ada yang menandai Alpa sendiri; tetapi **status Cuti dihapus dari pilihan manual** (cuti hanya lewat menu Cuti supaya kuota tetap benar; hari cuti yang disetujui sudah terisi otomatis dan terkunci); karyawan lapangan/freelance yang absen lewat check-in lokasi ditandai di lembar harian agar tidak diisi dua kali |
| RU-13 | Aksi baris lebih dari 3 | **Diputuskan Dafrin 06/12: aturan umum maks. 4 ikon** (lebih dari 4 baru menu ⋮); dicatat sebagai pengecualian/perubahan aturan All User Interface di spec dan dikabarkan ke Oki |
| RU-14 | Lampiran surat dokter untuk cuti Sakit? | **Diputuskan Dafrin 06/12: wajib, tidak ditunda.** Cuti **Sakit wajib melampirkan surat dokter** (foto/PDF) saat dicatat; jenis lain (Izin, Cuti khusus) lampiran opsional. Berkas lewat modul dokumen, tampil di detail cuti |
| RU-15 | Lembur dihitung per menit atau per jam? | **Diputuskan Dafrin 06/12 (sesuai usulan):** **isian jam mulai–jam selesai**, durasi dihitung otomatis dalam jam dan menit, disimpan sebagai jam desimal; **pembulatan ke bawah per 30 menit** untuk upah (lembur 1 jam 20 menit dibayar 1 jam). Alternatif: tanpa pembulatan (per menit) |
| RU-16 | Tarif lembur dinamis (50 rb / 100 rb per jam)? | Sudah dinamis untuk seluruh perusahaan (Pengaturan › Penggajian: tarif tetap per jam atau rumus PP 35/2021). **Diputuskan Dafrin 06/12 (sesuai usulan): tambah tarif per karyawan (opsional)** yang menimpa tarif perusahaan (mis. teknisi senior 100 rb, staf 50 rb); urutan: tarif karyawan → tarif perusahaan → rumus pemerintah. Perlu perubahan skema kecil (kolom tarif lembur pada data gaji karyawan) |
| RU-17 | Rincian laporan kerja satu karyawan dibuka di mana? | **Diputuskan Dafrin 06/12: halaman sendiri `/hr/work-reports/$employeeId`** (lebih lega; Kembali menjaga filter) |
| RU-18 | Potongan lain (dan tunjangan) bila lebih dari satu? | Sekarang satu angka "Potongan lain" (dan satu "Tunjangan"); rincian hanya bisa ditulis di Catatan. **Diputuskan Dafrin 06/12 (sesuai usulan): baris rincian**: setiap potongan/tunjangan satu baris berisi jenis (Kasbon, Denda, Pinjaman, Seragam/alat, Lainnya; tunjangan: Transport, Makan, Jabatan, Lainnya) + keterangan + nilai; totalnya otomatis; semua baris tercetak di slip gaji. Perlu tabel rincian baru di modul `human_resource` (Gate 1–2, `docs.dbml` dulu). Cicilan kasbon dari Keuangan bisa ditarik otomatis menyusul |
| RU-19 | Rekap upah freelance cukup tampilan, atau dibuat lebih rinci? | **Diputuskan Dafrin 06/12 (sesuai usulan): lebih rinci**: halaman rincian per freelance (`/hr/freelance-pay/$employeeId`) berisi daftar hari (tanggal, proyek, check-in diterima/ditolak, laporan harian ada/tidak, sah/tidak beserta alasan, dibayar/belum), pekerjaan borongan, dan riwayat pembayaran (tanggal, nilai, kas/bank, pembayar); daftar utama diberi ringkasan dan filter proyek |
| RU-20 | Berkas tampil sebagai kartu atau tabel? | **Diputuskan Dafrin 06/12: tabel** (Nomor, Judul, Jenis berlabel Indonesia, Pihak terkait, Tanggal, Status, Tanda tangan x/y, Aksi) dengan filter jenis/status/tanggal dan tab kategori; pratinjau di panel samping saat baris diklik. **Dafrin: pratinjau wajib ada** (juga di alur Tanda tangan, lihat RU-21) |
| RU-21 | Tiga menu Tanda tangan digabung? | **Diputuskan Dafrin 06/12: satu menu "Tanda tangan" dengan tab** Menunggu saya (bawaan, dengan jumlah) · Saya minta · Semua tanda tangan (log, untuk yang berhak); gambar tanda tangan pindah ke halaman Akun saya; "Minta tanda tangan" juga dari aksi baris di Berkas. Menu berkurang dua (sejalan pemangkasan langkah 10). **Pratinjau dokumen** sebelum menandatangani dan saat memilih dokumen untuk diminta tanda tangan |
