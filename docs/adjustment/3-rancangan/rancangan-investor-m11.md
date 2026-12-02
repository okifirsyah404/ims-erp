# Rancangan investor dan suntikan dana (M11)

Disusun 2026-11-28. Kembali ke [catatan penyesuaian](../README.md).

**Status: keputusan programmer B lewat tanya-jawab 2026-11-28, langsung
berlaku. Mengubah K10** (rapat 27/11: "M11 ditunda") **menjadi: M11 dibangun
lengkap sekarang, prioritas Tinggi**; perhitungan bagi hasil menunggu aturan
dari Aqim. Belum ada kode. M11 wilayah **Oki** (kontrak T13, T29, T30).

**Revisi 2026-12-02 (M11-4, grill dengan opencode question, alur dari
Pemilik):** IV-5 dan IV-8 **diubah**, IV-2 dipertajam, keputusan baru
IV-11–IV-20 ditambahkan. Skema dibangun di M11-4 (ADR-0033, schema
`investor`, ERP-0248). Bagian yang dicoret di bawah adalah bunyi lama.

**Kondisi sebelum M11-4:** tiga halaman "Segera hadir" di Keuangan → Bonus &
Investor; schema `investor` sudah dihapus (ADR-0024, ADR-0030); izin
investor masih ada di `erp-permissions.ts`; `apps/web-investor` templat
kosong; kontrak laba periode terkunci (`ExportedProfitService`) sudah ada
di finance. Daftar akun punya **Modal Disetor (3-1000)** dan **Prive dan
Dividen (3-4000)**.

## 1. Keputusan

| No | Keputusan |
|---|---|
| IV-1 | **M11 dibangun lengkap sekarang** (mengganti K10, OE1–OE4, MN5); prioritas **Tinggi** di langkah 8 |
| IV-2 | **Tiga bentuk dana:** (a) **modal** (masuk Modal Disetor, ikut bagi hasil); (b) **pinjaman** (masuk utang 2-2200, dibayar kembali + imbal); (c) **dana per proyek** (utang 2-2300 yang membiayai proyek tertentu; pokok kembali + bagian margin proyek itu). Ketiganya ada di skema M11-4 (G1) |
| IV-3 | **Aqim sendiri** yang mencatat investor, perjanjian, dan modal awal; Aqim yang menyetujui atau menolak request investor (tercatat di audit) |
| IV-4 | **Pinjaman:** pokok, **imbal/bunga tetap** (persen per tahun atau nominal), **jadwal angsuran flat bulanan** (pokok dibagi rata + imbal tetap, G14), pengingat jatuh tempo, pembayaran lewat Keuangan |
| IV-5 | ~~Periode tahunan; porsi persen per investor~~ **Diubah 2/12:** frekuensi bagi hasil **global** (bulanan, kuartalan, 6 bulan, tahunan; G11); satu **persen global** untuk pool investor modal, dibagi menurut **rata-rata modal harian** (G6, G7); dasar **laba bersih** (laba rugi sudah memuat beban operasional, gaji, dan pajak penghasilan), rugi dibawa ke periode berikut (G12), dikurangi bagian dana proyek (G13), lalu **cadangan %** dan **batas saldo kas minimum** ("kas perusahaan", G8–G10); **rincian** setiap langkah ditampilkan |
| IV-7 | **Banyak investor**; contoh data uji memakai nama samaran **"Bapak Budi Santoso"** dan **"Ibu Sari Wulandari"** (bukan orang sungguhan) |
| IV-8 | ~~Dicatat Aqim saja, investor tidak mengajukan dari portal~~ **Diubah 2/12:** investor **mengirim request tambah modal** (jumlah, tanggal transfer, bukti) dan **request penarikan modal** dari portal; Aqim menyetujui atau menolak (alasan wajib). Pinjaman dan dana per proyek tetap dibuat Aqim saja (G2) |
| IV-11 | **Pendaftaran investor:** Aqim menambah investor **beserta modal awal** (setoran sumber `initial`, langsung diterima, jurnal Kas/Bank (D) / Modal Disetor 3-1000 (K)); investor menerima **undangan email** seperti karyawan (`auth.user_invitations` tipe `investor`, G15) lalu masuk ke portal investor (G4). **Tautan undangan membuka `apps/web-investor`, bukan `apps/web-admin`** (G19, ditambahkan 2/12): halaman klaim ada di portal investor, alamat dasarnya sendiri (usulan env `INVESTOR_WEB_URL`); web-admin menolak token undangan investor |
| IV-12 | **Request tambah modal disetujui = uang diterima:** Aqim memilih akun kas/bank penerima, saldo modal bertambah, jurnal diposting dalam satu transaksi (G3) |
| IV-13 | **Penarikan modal** disediakan: investor request → Aqim setuju → Bella membayar (Modal Disetor (D) / Kas-Bank (K)); saldo modal tidak boleh negatif (G17) |
| IV-14 | **Bagian yang terpotong batas kas** menjadi **tertunda** dan ditambahkan ke periode berikutnya; saldo kas diukur dari buku besar kas/bank di **akhir periode** (G9, G10) |
| IV-15 | **Ganti frekuensi** berlaku mulai **batas periode berikutnya**; periode mengikuti kalender dan hanya dihitung bila semua bulannya sudah dikunci (G11) |
| IV-16 | **Dana per proyek** = **% margin proyek per perjanjian** (`margin_share_bps`), dihitung saat proyek selesai; aturan margin rinci tetap dikonfirmasi Aqim di M11-6 (G13) |
| IV-17 | **Letak data:** schema baru `investor` (ADR-0033), **tanpa `organization_id`** (satu perusahaan, G5, G16) |
| IV-18 | **Akun** (usulan, dicek Bella): 3-1000 Modal Disetor, 2-2200 Utang Pinjaman Investor, 2-2300 Dana Investor Proyek, 8-4000 Beban Imbal Pinjaman Investor, 5-1600 Bagi Hasil Dana Proyek, 3-4000 Prive dan Dividen lewat 2-1900 Utang Bagi Hasil (G18) |
| IV-9 | **Login portal investor:** didaftarkan Aqim → **undangan email** → investor membuat **kata sandi**; **kode verifikasi email** setiap masuk dari perangkat baru (2 langkah). **Diubah 2/12 (ERP-0256): verifikasi perangkat dibatalkan, investor masuk dengan nama pengguna/email + kata sandi saja.** |
| IV-10 | **Dasbor investor satu halaman, gaya analitik, terinci, bisa diekspor Excel dan PDF** (bagian 3a) |
| IV-6 | **Portal investor** (`apps/web-investor`): investor melihat **setoran dan saldo modal/pinjaman miliknya** (riwayat, sisa pinjaman, jadwal angsuran), **bagi hasil dan pembayarannya**, **laporan ringkas perusahaan** yang dipublikasikan Aqim (bukan buku besar), dan **hasil proyek yang ia danai** (nilai kontrak, biaya, margin, bagiannya) |

## 2. Alur

```mermaid
sequenceDiagram
    actor W as Pemilik - Aqim
    actor F as Keuangan - Bella
    actor I as Investor (portal investor)
    participant ERP as ERP

    W->>ERP: tambah investor + modal awal (diterima, jurnal) (IV-11)
    ERP->>I: email undangan, buat kata sandi, masuk portal
    I->>ERP: request tambah modal (jumlah, tanggal, bukti) atau penarikan (IV-8)
    W->>ERP: setujui (pilih akun kas/bank) atau tolak (alasan)
    ERP->>ERP: jurnal otomatis: Kas/Bank vs Modal Disetor (penarikan: dibayar Bella)
    W->>ERP: perjanjian pinjaman / dana per proyek + catat dana diterima
    ERP->>ERP: jurnal otomatis: Kas/Bank vs Utang investor 2-2200 / Dana Investor Proyek 2-2300
    alt pinjaman
        ERP->>W: jadwal angsuran, pengingat jatuh tempo
        F->>ERP: bayar angsuran + imbal
    else dana per proyek
        ERP->>ERP: hasil proyek (margin) setelah proyek ditutup
    end
    W->>ERP: hitung bagi hasil periode (frekuensi global, IV-5 revisi)
    W->>ERP: setujui dan publikasikan
    F->>ERP: bayar bagi hasil (jurnal Prive/Dividen atau beban imbal)
    I->>ERP: lihat setoran, saldo, angsuran, bagi hasil, laporan ringkas, hasil proyek
```

## 3. Tampilan

| Layar | Isi |
|---|---|
| Web-admin: Investor → Daftar Investor | Data investor (nama, kontak, NPWP, rekening), login portal, ringkasan dana |
| Web-admin: Investor → Dana | Setoran per investor dan bentuknya; pinjaman dengan jadwal angsuran; dana per proyek dengan proyeknya; bukti transfer |
| Web-admin: Investor → Bagi Hasil | Periode, dasar perhitungan, porsi per investor, status (draf / disetujui / dibayar), publikasi ke portal |
| Web-admin: Investor → Laporan | Laporan ringkas yang dipublikasikan (misal laba rugi tahunan) |
| Portal investor | **Satu halaman dasbor analitik** (bagian 3a), ditambah halaman masuk, undangan, dan kode verifikasi |
| Dasbor Aqim | Kartu total dana investor per bentuk; angsuran jatuh tempo |

### 3a. Dasbor investor (satu halaman, gaya analitik)

Urutan dari atas ke bawah, semua angka milik investor yang sedang masuk:

| Bagian | Isi |
|---|---|
| **Kepala** | Nama investor, saringan **tahun** (bawaan tahun berjalan), tombol **Ekspor PDF** dan **Ekspor Excel** (isi mengikuti saringan) |
| **Kartu ringkas** | Total dana ditanam; saldo modal; sisa pinjaman; bagi hasil tahun ini; total bagi hasil sejak awal; **imbal hasil (%)** = total bagi hasil ÷ total dana; setiap kartu dengan perubahan vs tahun lalu |
| **Grafik** | Batang per tahun: setoran vs bagi hasil diterima; garis kumulatif imbal hasil; komposisi dana (modal / pinjaman / per proyek) |
| **Rincian perhitungan bagi hasil** (per periode sesuai frekuensi, bisa dibuka) | Laba sebelum pajak → pajak → **laba sesudah pajak** → rugi dibawa → bagian dana proyek → cadangan (%) → laba yang dibagi → **pool investor (%)** → **rata-rata modal investor / total** → **bagian investor** → tertunda masuk / dipotong batas kas → dibayar → status (dihitung / disetujui / dibayar, tanggal bayar) |
| **Pinjaman** | Pokok, imbal, jadwal angsuran (lunas / jatuh tempo / terlambat), sisa |
| **Proyek yang didanai** | Nama proyek, nilai kontrak, biaya, margin, porsi, bagian investor, status proyek (berjalan / selesai) |
| **Kinerja ringkas perusahaan** | Pendapatan dan laba bersih per tahun dari laporan yang **dipublikasikan Aqim** (bukan buku besar) |
| **Riwayat setoran** | Tanggal, bentuk, jumlah, bukti |

Prinsip tampilan: angka besar dan jelas, format rupiah `Rp 1.250.000.000`,
grafik dengan keterangan, warna konsisten (masuk / keluar), tabel bisa
diurutkan, nyaman di ponsel, mode terang/gelap. PDF ekspor memakai kop
perusahaan dan tanggal cetak; Excel berisi sheet per bagian.

**Komponen (G20, 2/12):** `apps/web-investor` memakai `packages/ui`
(`@ims-erp/ui`, Tailwind v4) dan `@ims-erp/locales` seperti `apps/web-admin`,
jadi tampilannya sama dengan aplikasi lain; komponen yang belum ada (mis.
grafik) ditambahkan ke `packages/ui`, bukan dibuat di portal.

## 4. Yang perlu diperhatikan saat desain

| Hal | Catatan |
|---|---|
| ADR dan skema | **Selesai di M11-4 (2/12):** ADR-0033, schema `investor` (10 tabel), migrasi `20261201222939_erp0248_investor_schema`, seeder Budi + Sari; jumlah schema di AGENTS.md dan `docs/database/` menjadi 21 |
| Wilayah | Oki (M11, finance, portal investor); dana per proyek membaca margin proyek dari modul `project` (Dafrin) lewat kontrak antarmodul |
| Akun | Utang investor (pinjaman), beban imbal/bunga, Prive dan Dividen (3-4000) untuk bagi hasil modal; dicek dengan Bella |
| Persetujuan | Setoran dicatat Aqim (IV-3); bagi hasil disetujui Aqim; pembayaran oleh Bella |
| Pertanyaan untuk Aqim | Rincian margin dana per proyek (nilai kontrak dan biaya mana yang dipakai, IV-16, M11-6); data investor sungguhan (sementara samaran "Bapak Budi Santoso", "Ibu Sari Wulandari"); laporan apa yang dipublikasikan ke investor; angka awal pengaturan (frekuensi, % investor, cadangan, kas minimum; seed: kuartalan, 30%, 20%, Rp 50 jt) |
| Pertanyaan untuk Bella | Akun usulan IV-18 (bisa diubah lewat Aturan posting) |
