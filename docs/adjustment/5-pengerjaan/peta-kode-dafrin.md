# Peta kode pekerjaan Dafrin (programmer B)

Disusun 2026-11-28. Kembali ke [catatan penyesuaian](../README.md).

**Tujuan:** untuk setiap paket langkah 7 dan setiap tugas prioritas **Tinggi**
milik Dafrin, peta ini menyebut perilaku target ("Seharusnya"), keadaan kode
sekarang dengan bukti `path:baris`, file yang harus disentuh, perlu tidaknya
migrasi, test, dan cek UAT. Sumber tugas:
[`rencana-langkah-7.md`](../4-rencana-kerja/rencana-langkah-7.md),
[`rencana-perubahan.md`](../4-rencana-kerja/rencana-perubahan.md),
[`peta-halaman.md`](../4-rencana-kerja/peta-halaman.md), dan rancangan di
`3-rancangan/`.

**Cara pakai:**
1. Cari ID tugas di indeks, lalu buka bagiannya.
2. Buka **hanya** file yang ada di tabel "File yang diubah". Path relatif dari
   root repo. Baris yang disebut dicek 2026-11-28 dan bisa bergeser.
3. "(baru)" = file belum ada; path-nya usulan yang mengikuti konvensi modul
   (`AGENTS.md`, skill `elysia-module` / `elysia-layered-architecture`).
4. "dicek saat desain" = belum pasti dari kode; diputuskan saat Gate 1 (baca
   `docs/database/`) dan Gate 2 (grill).
5. Cek UAT di setiap bagian disalin ke
   [`uat-pengerjaan.md`](uat-pengerjaan.md).

**Aturan yang berlaku di semua tugas** (tidak diulang per bagian):
- Skema berubah: edit `docs/database/docs.dbml` **dulu**, lalu
  `bun docs/database/gen-logical-references.ts` dan
  `bun docs/database/validate-dbml.ts` (harus `OK`), baru Drizzle
  (`apps/backend/drizzle/schemas/*.schema.ts`) dan
  `bunx --bun drizzle-kit generate` di `apps/backend`. Kolom lintas modul =
  id biasa, nullable, tanpa FK.
- Rute/guard/hak baru: `bun docs/architecture/gen-role-permission.ts`.
- Teks layar: kunci di `packages/locales/src/en/<ns>.ts` **dan**
  `packages/locales/src/id/<ns>.ts`; pesan error server di
  `packages/locales/src/{en,id}/api.ts`.
- Rute web-admin baru: `apps/web-admin/src/routeTree.gen.ts` ikut berubah;
  menu di `apps/web-admin/src/components/sidebar/nav-config.ts`.
- Setiap PR: `docs/plan/progress.md`, `docs/plan/backlog.md`,
  `docs/plan/features.md`, dan `docs/adjustment/catatan-progres.md`.

---

## Indeks

**Cara memakai:** kerjakan dari **nomor terkecil** yang semua isi kolom
"Mulai setelah" sudah masuk `main`. Kalau masih menunggu orang lain, lompat
ke nomor berikutnya yang sudah bisa, lalu kembali. Jangan membuka tugas di
luar daftar ini. Urutan disusun 2026-11-28 dari baris "Bergantung pada"
setiap entri: tugas yang ditunggu banyak tugas lain ada di atas. Tugas
yang menunggu Oki, Aqim, atau Bella ditulis dengan nama orangnya.

**Kolom Progres** (diperbarui di PR yang menutup tugas, lihat
[README §1 langkah 10](README.md#langkah-rinci)): ⬜ Belum · 🔄 Dikerjakan
(tulis nama branch) · 🧪 UAT terbuka (sudah di `main`, tetapi `uat/<ID>.md`
belum Valid semua) · ✅ Selesai (sudah di `main` dan UAT Valid semua).
Rincian per tugas ada di blok **Progres** setiap entri. Status awal diisi
2026-11-29 dari riwayat merge dan file `uat/`.

**Ringkasan 2026-12-07 (INT dimulai):** sisa UI/UX masuk `main` (#295). Dafrin mengerjakan sendiri seluruh penyesuaian Integrasi (spec WA-4, BE-5, BE-6-1, DB-5, ADR-0034) sebagai tugas **INT** (ERP-0301, satu PR setelah UAT, commit kecil per langkah). B-46 dibatalkan karena digantikan INT.

**Ringkasan 2026-12-06 (perbaikan UI/UX dimulai):** eksekusi rencana [`rencana-perbaikan-uiux.md`](../4-rencana-kerja/rencana-perbaikan-uiux.md) dimulai dari **U-18** (ERP-0277, pemilih karyawan yang bisa diketik), karena tidak bentrok dengan pekerjaan gudang yang tersimpan di stash dan menjadi dasar U-15 sampai U-23. Tugas U-* lain dimasukkan ke peta saat dikerjakan.

**Ringkasan 2026-12-04 (B-51 selesai, B-49 digabung):** ✅ 35 dari 39 · 🧪 0 · 🔄 0 · ⬜ 4. B-48 (#275) dan B-51 (#282, #283) selesai dengan UAT Valid. B-49 digabung ke spec Oki DB-3-3/BE-3-3/WA-3-1/WE-2 (dikerjakan Dafrin, menunggu pembagian DB-2-1/BE-2-1). Sisa ⬜: B-37 (contoh surat Aqim), B-38, B-46 (bertentangan dengan ADR-0034 Oki), B-49.

**Ringkasan 2026-12-04 (urutan baru):** B-48 tahap 2 di-merge (#275). Keputusan Dafrin: sambil menunggu modul Oki, langkah 10 dimajukan sebagian. Urutan: **B-51 rapikan menu sementara** (daftar menu target di `rancangan-menu-dasbor-dan-form.md` 2.2b, diperiksa dulu) → B-49 → menu per pekerjaan + tab (RM1, RM2, PM-1, PM-2; Oki meninjau) → Perlu Tindakan → yang menunggu Aqim/Oki (B-37, B-38, B-46, langkah 9). Teknisi dan Pekerja Lepas tidak memakai web-admin (kecuali Pekerja Lepas tanpa data karyawan, KL-6).

**Ringkasan 2026-12-04 (ERP-0263):** situs panduan `apps/user-guide` dihapus seluruhnya atas keputusan Dafrin (buku NM-8a–8f ada di riwayat git; skrip `dev:guide` ikut dihapus); PR #276 (NM-8g) ditutup. Bentuk panduan serah terima (NM-8) diputuskan ulang. B-48 tahap 2 (ERP-0261) di PR #275. Berikutnya B-49.

**Ringkasan 2026-12-03 (B-48 tahap 2):** ✅ 33 dari 38 · 🧪 1 · 🔄 0 · ⬜ 4. B-48 langkah 3 dikerjakan (ERP-0261, branch `feat/erp-0261-b48-uang-makan`): teknisi memilih dalam/luar kota saat check-in, uang makan harian tampil di detail proyek, Pemilik/PM bisa mengoreksi zona; UAT browser Valid semua, PR dibuka. Berikutnya B-49. Terblokir: B-37 (contoh surat Aqim, NM-11), B-38 dan B-46 (rancang dulu; X-14 Oki).

**Ringkasan 2026-12-02 (B-50):** ✅ 33 dari 38 · 🧪 1 · 🔄 0 · ⬜ 4. B-50 selesai (tenggat tugas proyek). B-49 (lokasi proyek dari tautan Google Maps, radius per proyek, hanya Pemilik) dicatat keputusannya dan dikerjakan berikutnya. Terbuka: B-48 langkah 3 (M09-19 sudah merge di #255, tinggal dicek). Terblokir: B-37 (contoh surat Aqim, NM-11), B-38 dan B-46 (rancang dulu; X-14 Oki).

**Ringkasan 2026-12-02 (NM-8f):** ✅ 32 dari 36 · 🧪 1 · 🔄 0 · ⬜ 3. Buku Proyek & Teknisi selesai (NM-8f); buku Portal pelanggan ditunda sampai B-38 dan terjemahan portal; berikutnya Keuangan & Pajak, Pemilik, lalu Alur lengkap. Terbuka: B-48 langkah 3 (M09-19 sudah merge di #255, tinggal dicek). Terblokir: B-37 (contoh surat Aqim, NM-11), B-38 dan B-46 (rancang dulu; X-14 Oki).

**Ringkasan 2026-12-02 (NM-8e):** ✅ 31 dari 35 · 🧪 1 · 🔄 0 · ⬜ 3. Buku Penjualan & Admin kantor selesai (NM-8e); buku modul Oki (Keuangan & Pajak, Pemilik, Proyek & Teknisi) dan Portal pelanggan menyusul. Terbuka: B-48 langkah 3 (M09-19 sudah merge di #255, tinggal dicek). Terblokir: B-37 (contoh surat Aqim, NM-11), B-38 dan B-46 (rancang dulu; X-14 Oki).

**Ringkasan 2026-12-02 (NM-8d):** ✅ 30 dari 34 · 🧪 1 · 🔄 0 · ⬜ 3. Buku SDM selesai (NM-8d); berikutnya buku Penjualan. Terbuka: B-48 langkah 3 (M09-19 sudah merge di #255, tinggal dicek). Terblokir: B-37 (contoh surat Aqim, NM-11), B-38 dan B-46 (rancang dulu; X-14 Oki).

**Ringkasan 2026-12-02 (NM-8c):** ✅ 29 dari 33 · 🧪 1 · 🔄 0 · ⬜ 3. Buku Pengadaan & Gudang selesai (NM-8c); berikutnya buku SDM atau Penjualan. Terbuka: B-48 langkah 3 (M09-19 sudah merge di #255, tinggal dicek). Terblokir: B-37 (contoh surat Aqim, NM-11), B-38 dan B-46 (rancang dulu; X-14 Oki).

**Ringkasan 2026-12-02 (NM-8b):** ✅ 28 dari 32 · 🧪 1 · 🔄 0 · ⬜ 3. Buku Portal karyawan selesai (NM-8b); berikutnya buku Pengadaan & Gudang. Terbuka: B-48 langkah 3 (M09-19 sudah merge di #255, tinggal dicek). Terblokir: B-37 (contoh surat Aqim, NM-11), B-38 dan B-46 (rancang dulu; X-14 Oki).

**Ringkasan 2026-12-02 (NM-8a):** ✅ 27 dari 31 · 🧪 1 · 🔄 0 · ⬜ 3. NM-8a (situs panduan, kerangka + Buku 0) selesai; buku per peran menyusul satu PR per buku. Terbuka: B-48 langkah 3 (M09-19 sudah merge di #255, tinggal dicek). Terblokir: B-37 (contoh surat Aqim, NM-11), B-38 dan B-46 (rancang dulu; X-14 Oki).

**Ringkasan 2026-12-01 (B-35):** ✅ 26 dari 30 · 🧪 1 · 🔄 0 · ⬜ 3. B-35 selesai (notifikasi tugas proyek + pengingat tenggat; P7-7 sudah selesai). Terbuka: B-48 langkah 3 (M09-19 Oki). Terblokir: B-37 (contoh surat Aqim, NM-11), B-38 dan B-46 (rancang dulu; X-14 Oki).

**Ringkasan 2026-11-30:** ✅ 25 dari 30 · 🧪 1 · 🔄 0 · ⬜ 4. Terbuka: B-48 langkah 3 (M09-19 Oki). Terblokir: B-35 (P7-7 Oki), B-37 (contoh surat Aqim, NM-11), B-38 dan B-46 (rancang dulu; X-14 Oki).

| No | Tugas | Judul | Prioritas | Mulai setelah | Progres |
|---|---|---|---|---|---|
| 1 | [P7-6](#p7-6-dasar-form-tinggi-rf-a-tf-a-tf-1tf-3-rf-27-l-7) | Dasar form: error per isian, pembaca error, komponen form (mencakup L-7) | Tinggi | — (mulai sekarang) | ✅ #179 · [UAT](uat/P7-6.md) |
| 2 | [P7-5](#p7-5-penomoran-tanpa-celah-dan-kode-pemasok-pendek-tinggi-t-1-k6-l-2-b-27) | Penomoran tanpa celah + kode pemasok pendek (mencakup L-2, B-27, halaman Nomor Dokumen) | Tinggi | — | ✅ #180 · [UAT](uat/P7-5.md) |
| 3 | [B-21](#b-21-hapus-tandai-terkirim-pada-po-tinggi-k3--b1) | Hapus "Tandai terkirim" PO | Tinggi | — | ✅ #181 · [UAT](uat/B-21.md) |
| 4 | [B-32](#b-32-tutup-po-kurang-kirim-tinggi-kf-b1) | Tutup PO kurang kirim | Tinggi | B-21 | ✅ #182 · [UAT](uat/B-32.md) |
| 5 | [B-30](#b-30-cek-garansi-barang-tanpa-proyek-tinggi-kf-p2) | Cek garansi barang tanpa proyek | Tinggi | — | ✅ #186 · [UAT](uat/B-30.md) |
| 6 | [B-42](#b-42-faktur-tanpa-so-tinggi-kf-s6) | Faktur tanpa SO | Tinggi | P7-6 | ✅ #187 · [UAT](uat/B-42.md) |
| 7 | [B-31](#b-31-tiket-berbayar-bisa-ditagih-tinggi-kf-p1) | Tiket berbayar bisa ditagih | Tinggi | B-42, B-30 | ✅ #189 · [UAT](uat/B-31.md) |
| 8 | [B-29](#b-29-layar-terimakeluarkan-stok-manual-tinggi-kf-g1-kf-1) | Layar terima/keluarkan stok manual | Tinggi | P7-6 | ✅ #184 · [UAT](uat/B-29.md) |
| 9 | [B-13](#b-13-retur-penjualan-rusak-tidak-menambah-stok-jual-tinggi-m02-e5) | Retur penjualan "Rusak" tidak menambah stok jual | Tinggi | — | ✅ #188 · [UAT](uat/B-13.md) |
| 10 | [B-40](#b-40-riwayat-dan-saldo-pelanggan-tinggi-kf-s1) | Riwayat dan saldo pelanggan | Tinggi | — | ✅ #190 · [UAT](uat/B-40.md) |
| 11 | [B-36](#b-36-tombol-konfirmasi-tiket-di-portal-pelanggan-tinggi-alur-lengkap-10) | Konfirmasi tiket di portal pelanggan | Tinggi | — | ✅ #191 · [UAT](uat/B-36.md) |
| 12 | [L-18](#l-18-dokumentasi-api-request-body-dan-response-body-per-endpoint-tinggi-untuk-endpoint-eksternal-bersama-nm-8-t32) | Dokumentasi API request/response | Tinggi (eksternal) | P7-6 | ✅ #201 · [UAT](uat/L-18.md) |
| 13 | [P7-3](#p7-3--b-1-aturan-persetujuan-k1-tinggi-k1-a1-b-1-x-2) | Aturan persetujuan K1 (= B-1) | Tinggi | Oki: P7-1, P7-2 | ✅ #197 · [UAT](uat/P7-3.md) |
| 14 | [PH-ADJ](#ph-adj-halaman-penyesuaian-stok-tinggi-fu8-k1-tf-9) | Halaman Penyesuaian Stok | Tinggi | P7-3, P7-6 | ✅ #202 · [UAT](uat/PH-ADJ.md) |
| 15 | [PH-SPH](#ph-sph-halaman-penawaran-sph-tinggi-fu3-oc4-k1) | Halaman Penawaran (SPH) | Tinggi | P7-3, P7-6; Oki: tarif PPN (OC4) | ✅ #203 · [UAT](uat/PH-SPH.md) |
| 16 | [PH-PO](#ph-po-halaman-pesanan-pembelian-harga-beli-terakhir-dan-konfirmasi-tinggi-fu6-k6) | Halaman PO: harga beli terakhir, konfirmasi | Tinggi | B-21, P7-3, P7-6 | ✅ #205 · [UAT](uat/PH-PO.md) |
| 17 | [B-33](#b-33-pph-23-dipotong-pelanggan-di-kuitansi-tinggi-kf-k3-kf-t3-bersama-oki-m09-17) | PPh 23 dipotong pelanggan di kuitansi | Tinggi | P7-6; dikerjakan bersama Oki M09-17 | ✅ #194 · [UAT](uat/B-33.md) |
| 18 | [B-45](#b-45-penempatan-kantorlapangan-freelance-dan-tarif-tinggi-kl-1kl-12) | Penempatan, Freelance, tarif freelance | Tinggi | Oki: P7-4. Bagian data dulu; layar Oki (M09-18, PK-10) menyusul | ✅ #199 · [UAT](uat/B-45.md) |
| 19 | [B-44](#b-44-laporan-kerja-karyawan-tinggi-lk-1lk-7) | Laporan kerja karyawan | Tinggi | B-45; Oki: layar `web-employee`, P7-7 | ✅ #199 · [UAT](uat/B-44.md) |
| 20 | [B-39](#b-39-gaji-memakai-absensi-dan-pengaturan-potongan-tinggi-kf-h1-kf-h2-pg-1pg-6) | Gaji memakai absensi + pengaturan potongan | Tinggi | B-45 | ✅ #211 · [UAT](uat/B-39.md) |
| 21 | [B-48](#b-48-biaya-perjalanan-di-proyek-tinggi-bp-1bp-6) | Biaya perjalanan di proyek | Tinggi | B-45; dikerjakan bersama Oki M09-19 | ✅ #211 (tahap 1) · #275 (tahap 2, ERP-0261) · [UAT](uat/B-48.md) |
| 22 | [M12-14-D](#m12-14-d-form-ubah-karyawan-tidak-menimpa-role-tinggi-kf-r2-bagian-dafrin) | Form ubah karyawan tidak menimpa role (bagian Dafrin) | Tinggi | Oki: M12-14 | ✅ #198 (dicatat di #206) · [UAT](uat/M12-14.md) |
| 23 | [M12-16-D](#m12-16-d-ekspor-daftar-utama-modul-dafrin-tinggi-kf-r5-bagian-pemilik-modul) | Ekspor daftar utama modul Dafrin | Tinggi | Oki: pola ekspor M12-16 | ✅ #207 · [UAT](uat/M12-16-D.md) |
| 24 | [B-41](#b-41-kirim-sphfaktur-tanpa-n8n-tinggi-kf-s2) | Kirim SPH/faktur tanpa n8n | Tinggi | Oki: P7-7 (Chromium) | ✅ #193 · [UAT](uat/B-41.md) |
| 25 | [B-35](#b-35-notifikasi-tugas-proyek-ke-teknisi-tinggi-alur-lengkap-7) | Notifikasi tugas proyek | Tinggi | P7-7 (scheduler) ✅ | ✅ PR (ERP-0243) · [UAT](uat/B-35.md) |
| 26 | [B-37](#b-37-halaman-cetak-so-kuitansi-bpb-retur-tinggi-alur-lengkap-6-nm-11) | Cetak SO, kuitansi, BPB, retur | Tinggi (kuitansi dulu) | — (contoh surat tidak ditunggu, 04/12) | 🔄 Kode selesai, UAT manual Dafrin |
| 27 | [L-12-D](#l-12-d-templat-impor-data-awal-modul-dafrin-tinggi-nm-1-nm-2) | Templat impor data awal modul Dafrin | Tinggi | P7-6, PH-ADJ | ✅ #219 · [UAT](uat/L-12-D.md) |
| 28 | [B-38](#b-38-portal-pelanggan-dan-website-pesanan-online-tinggi-pp-1pp-8-t21-t25) | Portal pelanggan + website: pesanan online | Tinggi (rancang dulu) | B-37, B-24, B-22; dirancang bersama B-46; Oki: payment | ⬜ |
| 29 | [B-46](#b-46-n8n-dan-whatsapp-dijalankan-sungguhan-tinggi-n8-1n8-10) | n8n dan WhatsApp sungguhan | Tinggi | P7-3, B-38, B-44; Oki: X-14; Aqim: nomor WA, penyedia AI | ⛔ Dibatalkan 07/12: digantikan [INT](#int-integrasi-api-webhook-dan-mcp-pengganti-whatsapp-dan-n8n-tinggi-adr-0034) (ADR-0034) |
| 30 | [B-14](#b-14-masa-perpanjangan-lisensi-dan-kode-aplikasi-sedang-t-2-t-3) | Perpanjangan lisensi + kode aplikasi | **Sedang** (diminta masuk peta) | — (Sedang, langkah 9) | ✅ #195 · [UAT](uat/B-14.md) |
| 31 | [NM-8a](#nm-8a-panduan-pengguna-kerangka-situs-dan-buku-0-mulai-di-sini-langkah-12-nm-8) | Panduan pengguna: kerangka + Buku 0 | Langkah 12 (dimulai lebih awal) | — | ✅ PR (ERP-0247) · [UAT](uat/NM-8a.md) |
| 32 | [NM-8b](#nm-8b-buku-panduan-portal-karyawan-langkah-12-nm-8) | Buku panduan Portal karyawan | Langkah 12 (dimulai lebih awal) | NM-8a | ✅ PR (ERP-0248) · [UAT](uat/NM-8b.md) |
| 33 | [NM-8c](#nm-8c-buku-panduan-pengadaan--gudang-langkah-12-nm-8) | Buku panduan Pengadaan & Gudang | Langkah 12 (dimulai lebih awal) | NM-8a, PH-PINJAM | ✅ PR (ERP-0249) · [UAT](uat/NM-8c.md) |
| 34 | [NM-8d](#nm-8d-buku-panduan-sdm-langkah-12-nm-8) | Buku panduan SDM | Langkah 12 (dimulai lebih awal) | NM-8a | ✅ PR (ERP-0251) · [UAT](uat/NM-8d.md) |
| 35 | [NM-8e](#nm-8e-buku-panduan-penjualan--admin-kantor-langkah-12-nm-8) | Buku panduan Penjualan & Admin kantor | Langkah 12 (dimulai lebih awal) | NM-8a | ✅ PR (ERP-0252) · [UAT](uat/NM-8e.md) |
| 36 | [NM-8f](#nm-8f-buku-panduan-proyek--teknisi-langkah-12-nm-8) | Buku panduan Proyek & Teknisi | Langkah 12 (dimulai lebih awal) | NM-8a | ✅ PR (ERP-0253) · [UAT](uat/NM-8f.md) |
| 37 | [B-49](#b-49-lokasi-proyek-dan-radius-check-in-per-proyek-tinggi-digabung-ke-spec-oki-be-3-3) | Lokasi proyek + radius check-in per proyek (digabung ke spec Oki BE-3-3/WA-3-1/WE-2/DB-3-3) | Tinggi | Spec Oki DB-2-1/BE-2-1 (location.addresses, AddressService) | ⬜ |
| 39 | [B-51](#b-51-rapikan-menu-sementara-sebelum-langkah-10-tinggi-rm4-kl) | Rapikan menu sementara sebelum langkah 10 | Tinggi (dimajukan 04/12) | — (daftar menu target disetujui 04/12) | ✅ #282 + #283 (ERP-0265) · [UAT](uat/B-51.md) |
| 38 | [B-50](#b-50-tenggat-tugas-proyek-di-web-admin-tinggi-tindak-lanjut-nm-8f-b-35) | Tenggat tugas proyek di web-admin | Tinggi | B-35 | ✅ PR (ERP-0254) · [UAT](uat/B-50.md) |
| 40 | [U-18](#u-18-pemilih-karyawan-yang-bisa-diketik-dipakai-di-semua-tempat-sedang-uiux-3) | Pemilih karyawan yang bisa diketik (perbaikan UI/UX fase 2) | Tinggi (dasar U-15–U-23) | — | 🧪 UAT Valid semua, PR menunggu merge · [UAT](uat/U-18.md) |
| 41 | [U-14](#u-14-halaman-karyawan-sdm-peran-ganda-data-diri-detail-arsip-ekspor-tata-letak-sedang-uiux-3) | Halaman Karyawan SDM: peran ganda, data diri, detail, arsip, ekspor, tata letak (perbaikan UI/UX fase 2) | Tinggi | U-18 | ✅ #292 (ERP-0278) · [UAT](uat/U-14.md) |
| 42 | [U-15](#u-15-halaman-tugas-sdm-dialog-lebar-tugas-di-detail-karyawan-data-contoh-sedang-uiux-3) | Halaman Tugas SDM: dialog lebar, tugas di detail karyawan, data contoh (perbaikan UI/UX fase 2) | Sedang | U-18 | ✅ #293 (ERP-0279) · [UAT](uat/U-15.md) |
| 43 | [U-16](#u-16-jadwal-kerja-sdm-hapus-sekaligus-isi-pola-beberapa-karyawan-label-shift-sedang-uiux-3) | Jadwal kerja SDM: hapus sekaligus, isi pola beberapa karyawan, label shift (perbaikan UI/UX fase 2) | Tinggi | U-18 | 🧪 UAT Valid semua, PR menunggu merge · [UAT](uat/U-16.md) |
| 44 | U-2–U-5, U-7a/b/c/e/f/g, U-8–U-13, U-17, U-19–U-25 ([rencana](../4-rencana-kerja/rencana-perbaikan-uiux.md)) | Sisa perbaikan UI/UX dalam satu cabang `feat/erp-0281-uiux-sisa` | Tinggi | U-18 | ✅ #295 (ERP-0281–ERP-0300) · [UAT](uat/UIUX-sisa.md) |
| 45 | [INT](#int-integrasi-api-webhook-dan-mcp-pengganti-whatsapp-dan-n8n-tinggi-adr-0034) | Integrasi: hapus WhatsApp/n8n, kunci API pribadi, event + webhook, notifikasi ERP, API Docs + MCP (spec WA-4, BE-5, BE-6-1, DB-5; menggantikan B-46) | Tinggi | — (ADR-0034) | 🔄 `feat/erp-0301-integrations-api-webhook-mcp` (ERP-0301) |



**Tidak dipetakan di sini (bukan pekerjaan Dafrin):** L-1 (= P7-1), P7-2,
P7-4, L-4/L-10 (= P7-7), L-11, L-13, L-14 (Oki atau bersama tanpa kode
modul Dafrin); PK-10 dan semua layar `apps/web-employee` (Oki; Dafrin hanya
menyiapkan data/backend di B-44, B-45, B-48). L-7 masuk P7-6; L-2 dan B-27
masuk P7-5; B-1 = P7-3.


---

## Langkah 7

### P7-5 Penomoran tanpa celah dan kode pemasok pendek (Tinggi, T-1, K6, L-2, B-27)

- **Seharusnya:**
  - Nomor diambil **di dalam transaksi yang sama** dengan penyimpanan
    dokumen; simpan gagal tidak memakan nomor (T-1, B-27).
  - Pola bawaan kode pemasok pendek sehingga nomor PO (pola
    `{TYPE}/{COMPANY}-{SUPPLIER}/{CATEGORY}/{MM}{YY}/{SEQ:3}`) muat 32 karakter
    (K6, L-2).
  - Pratinjau di Pengaturan → Nomor Dokumen memakai **kode pemasok asli**
    (yang terpanjang / dipilih), bukan `SUP` (K6).
  - `warranty` dibatasi di `CODE_MAX_LENGTH` (32, mengikuti
    `document.documents.code`).
  - Pesan FU6: "Nomor PO melebihi 32 karakter. Persingkat kode pemasok di
    Pengaturan → Nomor Dokumen."
- **Sekarang:**
  - `repository-base.ts:118-146` sudah menerima `tx`, tetapi beberapa pemanggil
    tidak meneruskannya, misalnya `purchase-order.service.ts:249` (nomor diambil
    lalu `transition` + `documents.register` di luar satu transaksi, baris
    253-270), juga `purchase-request.service.ts:186`,
    `purchase-return.service.ts:349`, `quotation.service.ts:323`,
    `sales-order.service.ts:146`, `sales-return.service.ts:357`,
    `invoice.service.ts:488`, `licensing.service.ts:243,441`,
    `project.service.ts:329`, `ticket.service.ts:162`,
    `customer.service.ts:153,231,235`, `supplier.service.ts:97`,
    `product.service.ts:132`, `warehouse.service.ts:287`,
    `employee-invite.service.ts:177` (daftar hasil grep, dicek lagi saat desain).
  - Pola pemasok `{COMPANY}-{ORG}-{TYPE}-{SEQ:5}` di `domain.ts:186`;
    `CODE_MAX_LENGTH` tanpa `warranty` (`domain.ts:196-204`); pratinjau memakai
    `PREVIEW_CONTEXT.supplier = 'SUP'` (`domain.ts:239-243`,
    `service-base.ts:244`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend (bersama) | `apps/backend/src/shared/numbering/domain.ts` | Pola bawaan `supplier_company` pendek (misal `{TYPE}{SEQ:3}` atau setara, dipilih saat desain); `warranty: 32` di `CODE_MAX_LENGTH` |
| backend (bersama) | `apps/backend/src/shared/numbering/service-base.ts` | Pratinjau PO memakai kode pemasok asli terpanjang (lewat konteks yang diberikan modul `procurement`/`supplier`), bukan `SUP` |
| backend (bersama) | `apps/backend/src/shared/numbering/controller.ts` | Pratinjau menerima konteks opsional (misal `supplierCompanyId`) bila dibutuhkan |
| backend | Service di daftar "Sekarang" | Bungkus ambil nomor + simpan dokumen dalam `this.transactions.run(tx => ...)` dan teruskan `tx` ke `numbering.next` |
| backend | `apps/backend/src/app/procurement/services/purchase-order.service.ts` | `decide()`: nomor, transisi, `documents.register` dalam satu transaksi (cek apakah `DocumentService.register` menerima `tx`, dicek saat desain) |
| web-admin | `apps/web-admin/src/components/settings/numbering-settings.tsx`, `apps/web-admin/src/lib/code-numbering-api.ts` | Tampilkan contoh dengan kode pemasok asli dan peringatan bila > 32 |
| locale | `packages/locales/src/{en,id}/settings.ts`, `packages/locales/src/{en,id}/api.ts` | Teks peringatan dan pesan `numbering.codeTooLong` sesuai FU6 |
| test | `apps/backend/test/unit/code-numbering.test.ts`, `apps/backend/test/unit/procurement.service.test.ts` | Nomor tidak maju bila simpan gagal (mock transaksi melempar); pola pemasok bawaan → nomor PO ≤ 32; `warranty` > 32 ditolak |
| test | `apps/web-admin/test/unit/code-numbering-api.test.ts` | Pratinjau dengan konteks pemasok |
| tambahan (dikerjakan 28/11) | `apps/backend/src/shared/numbering/errors.ts`, `repository-base.ts`; `apps/backend/src/providers/database/transaction-runner.ts` (`inTransaction`); `apps/backend/src/app/procurement/services/procurement-numbering.service.ts` (pratinjau PO); `apps/backend/src/app/supplier/` (`findLongestCompanyCode`, `create(…, tx)`); service + repository penerbit nomor lain: `quotation`, `invoice` (kwitansi), `delivery-note`, `goods-receipt`, `receivable-adjustment` (nota kredit), `gateway-checkout`, `handover` (BAST), `warranty`; `apps/backend/database/seeders/seed/supplier-demo.seeder.ts` + `index.ts`; `apps/backend/test/preload.ts`; `docs/database/module-ownership.md` | Daftar "Sekarang" ditambah 8 titik dari audit (SPH, kwitansi, BPB, SJ, nota kredit, pembayaran gateway, BAST, garansi); semua 24 titik mengambil nomor dengan `tx` |
| docs | `docs/adjustment/3-rancangan/lintas-modul/penomoran-dokumen.md` | Tandai temuan 1, 3, 5, 6 selesai |

- **Skema/migrasi:** Tidak (perubahan pola bawaan dan alur transaksi).
  Kode pemasok lama yang panjang diperpendek Aqim lewat pengaturan, bukan
  migrasi data.
- **Test:** lihat tabel.
- **UAT:**
  1. Pengaturan → Nomor Dokumen → PO: contoh nomor memakai kode pemasok asli;
     bila > 32 karakter tampil peringatan.
  2. Pemasok baru dengan kode otomatis → buat dan setujui PO → disetujui, nomor
     ≤ 32 karakter.
  3. Paksa simpan gagal (misal PO dengan anggaran proyek terlampaui) lalu
     simpan PO lain → nomor urut tidak melompat.
- **Bergantung pada:** — (ditinjau Oki, K11).

**Progres:** ✅ Selesai: PR #180 (ERP-0182), UAT [`uat/P7-5.md`](uat/P7-5.md) Valid semua.

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/P7-5.md`](uat/P7-5.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #180

**Prompt AI (salin):**

```text
Kerjakan P7-5 Penomoran tanpa celah dan kode pemasok pendek.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian P7-5 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: apps/backend/src/shared/numbering/domain.ts, apps/backend/src/shared/numbering/service-base.ts, apps/backend/src/shared/numbering/controller.ts, apps/backend/src/app/procurement/services/purchase-order.service.ts, apps/web-admin/src/components/settings/numbering-settings.tsx, apps/web-admin/src/lib/code-numbering-api.ts, packages/locales/src/{en,id}/settings.ts, packages/locales/src/{en,id}/api.ts, docs/adjustment/3-rancangan/lintas-modul/penomoran-dokumen.md.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/code-numbering.test.ts, apps/backend/test/unit/procurement.service.test.ts, apps/web-admin/test/unit/code-numbering-api.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri P7-5 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/P7-5.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### P7-6 Dasar form (Tinggi, RF-A, TF-A, TF-1–TF-3, RF-27, L-7)

> **Dokumen yang ikut diperbarui (A-14):** `docs/architecture/api-conventions.md` (amplop galat: semua kesalahan + kunci terjemahan + nomor referensi), `docs/architecture/stack-compatibility.md` (TanStack Form), `docs/architecture/testing-strategy.md` (pola test form).

- **Seharusnya:**
  - Server mengirim **semua** kesalahan validasi, masing-masing `field` +
    **kunci terjemahan**, pesan berbahasa Indonesia sesuai pola 4.5 (TF-1, L-7).
  - Satu pembaca error API di web-admin menggantikan salinan di ±40
    `lib/*-api.ts`; mengembalikan pesan per isian (TF-2).
  - Komponen form bersama: label wajib `*`, pesan di bawah isian, ringkasan di
    atas form yang bisa diklik, fokus ke isian salah pertama (TF-3, RF-6,
    RF-14–RF-17).
  - TanStack Form + skema zod bersama lewat `packages/common` (TF-A).
  - Konfirmasi baku `confirm-dialog.tsx`; error server non-isian menampilkan
    nomor referensi (RF-27, memakai `meta.requestId` yang sudah ada).
  - Satu form contoh memakai semua ini: **Prospek (FU1)**.
- **Sekarang:**
  - `apps/backend/src/http/plugin.ts:74-92` hanya membaca **satu**
    `valueError` dan teks Zod Inggris; `plugin.ts:146-155` menggabungkan
    pesan Zod dengan `;` tanpa `field`; `plugin.ts:170-174` error 500 tanpa ref.
  - `apps/web-admin/src/lib/lead-api.ts:113` (dan pola yang sama di ±40 file
    `lib/*-api.ts`) hanya mengambil `errors[0].message`.
    `apps/web-admin/src/components/form/field-label.tsx` hanya menandai
    "(Opsional)". `@tanstack/react-form` sudah jadi dependensi
    (`apps/web-admin/package.json:22`) tetapi belum dipakai.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend (bersama) | `apps/backend/src/http/plugin.ts` | Kumpulkan semua issue Zod/TypeBox → `errors[] { field, message, key }`; pesan diterjemahkan lewat `t()`; 500 menyertakan `requestId` di pesan |
| backend (bersama) | `apps/backend/src/http/response.ts` | `errorEnvelope` tetap; pastikan `meta.requestId` terisi untuk RF-27 |
| shared | `packages/common/src/contracts/api-response.ts` | `TApiErrorMessage` ditambah `key?: string` (dan `params?`) |
| shared | `packages/common/src/forms/` (baru) | Pemetaan issue Zod → kunci terjemahan (`required`, `invalidFormat`, `min`, `max`, `dateOrder`, `taken`, `exceedsRemaining`, `emptyTable`) |
| shared | `packages/common/src/crm/lead.schema.ts` (baru) | Skema zod Prospek yang dipakai backend dan web-admin (contoh TF-A) |
| backend | `apps/backend/src/app/project/contracts/lead.contract.ts` | Memakai skema bersama di atas |
| web-admin | `apps/web-admin/src/lib/api-error.ts` (baru) | `readApiError(envelope)` → `{ message, fieldErrors, ref }`; `ApiError` class |
| web-admin | `apps/web-admin/src/lib/*-api.ts` (±40 file, misal `lead-api.ts:113`) | Ganti `throw new Error(errors[0]...)` dengan `readApiError` (bertahap; minimal lead dulu) |
| web-admin | `apps/web-admin/src/components/form/field-label.tsx` | Tambah `required` → `*` merah |
| web-admin | `apps/web-admin/src/components/form/form-error-summary.tsx` (baru), `apps/web-admin/src/components/form/form-field.tsx` (baru) | Ringkasan atas form + pembungkus isian TanStack Form dengan `FieldError` dari `packages/ui/src/components/field.tsx` |
| web-admin | `apps/web-admin/src/components/confirm-dialog.tsx` | Dipakai sebagai konfirmasi baku (teks akibat sebagai prop) |
| web-admin | `apps/web-admin/src/components/crm/lead-form-dialog.tsx` | Form contoh FU1 memakai komponen baru |
| locale | `packages/locales/src/{en,id}/common.ts`, `packages/locales/src/{en,id}/api.ts` | Kunci pola pesan 4.5 dan "\* wajib diisi", "Ada {{count}} isian yang perlu diperbaiki", pesan ref RF-27 |
| test | `apps/backend/test/unit/http-plugin-unhandled-error.test.ts` (perluas), `apps/backend/test/unit/http-plugin-validation.test.ts` (baru) | Dua isian salah → dua `errors` dengan `field` + `key`; 500 berisi ref |
| test | `apps/web-admin/test/unit/api-error.test.ts` (baru) | Pemetaan envelope → per isian |
| test | `apps/backend/test/unit/lead.service.test.ts` | Skema bersama menolak lead tanpa kontak dengan `field` |
| tambahan (dikerjakan 28/11) | `apps/web-admin/src/lib/form-validation.ts`, `apps/web-admin/src/components/form/use-issue-text.ts`, `apps/web-admin/src/routes/_authed/crm/leads/index.tsx`, `.../leads/$leadId.tsx`, `packages/locales/src/{en,id}/crm.ts`, `packages/locales/src/locale-{parity,dead-keys}.test.ts`, `apps/backend/database/seeders/seed/lead-demo.seeder.ts` + `index.ts`, `apps/backend/test/unit/notification.controller.test.ts` | Pemetaan issue → isian dan fokus; kata pesan dengan label; halaman prospek meneruskan kegagalan ke dialog; teks bantuan prospek; data seeder A-10; test lama yang memeriksa teks Zod Inggris |

- **Skema/migrasi:** Tidak.
- **Test:** lihat tabel; locale parity lewat `bun run test` di
  `packages/locales`.
- **UAT:**
  1. Prospek baru, kosongkan nama dan semua kontak, klik Simpan → ringkasan di
     atas "Ada 2 isian yang perlu diperbaiki", pesan Indonesia di bawah tiap
     isian, kursor ke isian pertama.
  2. Isian wajib bertanda `*` merah; di atas form tertulis "\* wajib diisi".
  3. Matikan backend sementara / picu 500 → pesan "Terjadi kesalahan di server
     (ref: ...)"; isian yang diketik tidak hilang.
- **Bergantung pada:** — (ditinjau Oki, K11). Dipakai semua perbaikan form
  langkah 8.

**Progres:** ✅ Selesai: PR #179 (ERP-0181), UAT [`uat/P7-6.md`](uat/P7-6.md) Valid semua.

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/P7-6.md`](uat/P7-6.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #179

**Prompt AI (salin):**

```text
Kerjakan P7-6 Dasar form.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian P7-6 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: apps/backend/src/http/plugin.ts, apps/backend/src/http/response.ts, packages/common/src/contracts/api-response.ts, packages/common/src/forms/, packages/common/src/crm/lead.schema.ts, apps/backend/src/app/project/contracts/lead.contract.ts, apps/web-admin/src/lib/api-error.ts, apps/web-admin/src/lib/*-api.ts, lead-api.ts:113, apps/web-admin/src/components/form/field-label.tsx, apps/web-admin/src/components/form/form-error-summary.tsx, apps/web-admin/src/components/form/form-field.tsx.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/http-plugin-unhandled-error.test.ts, apps/backend/test/unit/http-plugin-validation.test.ts, apps/web-admin/test/unit/api-error.test.ts, apps/backend/test/unit/lead.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri P7-6 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/P7-6.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### P7-3 = B-1 Aturan persetujuan K1 (Tinggi, K1, A1, B-1, X-2)

- **Seharusnya:**
  - Satu aturan bersama: **pembuat ≠ penyetuju, kecuali Pemilik**; persetujuan
    Pemilik atas dokumennya sendiri dicatat di audit (`meta.self_approved`)
    dalam transaksi yang sama (K1, L-1/P7-1).
  - Berlaku di 7 tempat: PR, PO, retur pembelian, SPH, retur penjualan,
    cuti/lembur, penyesuaian stok. Penyesuaian stok: pengecualian
    `canSelfApprove` (siapa pun yang punya hak approve) **diganti** aturan K1.
  - Tombol Setujui tampil untuk Pemilik pada dokumennya sendiri, dengan
    konfirmasi "Anda menyetujui {dokumen} buatan Anda sendiri. Tindakan ini
    dicatat di log audit." (FU3, FU6).
  - Riwayat dokumen menampilkan "disetujui oleh pembuat" (RF-26). Jurnal
    manual tetap orang kedua (K1a, modul Oki, tidak disentuh).
- **Sekarang:**
  - Larangan mutlak: `purchase-request.service.ts:204,214`,
    `purchase-order.service.ts:241` (rencana menulis :225, baris sudah
    bergeser), `purchase-return.service.ts:342`, `quotation.service.ts:367`,
    `sales-return.service.ts:350`, `leave.service.ts:152,185,287`.
  - Penyesuaian: `adjustment.controller.ts:68` memberi `canSelfApprove` ke
    semua pemegang `stock_adjustment:approve`, dipakai di
    `adjustment.service.ts:373-378`. Web menyembunyikan tombol untuk pembuat:
    `purchase-orders/$purchaseOrderId/index.tsx:142,183,216`,
    `purchase-requests/$purchaseRequestId/index.tsx:139`,
    `purchase-returns/$purchaseReturnId/index.tsx:148`,
    `sales/quotes/$quotationId/index.tsx:162`,
    `sales/returns/$salesReturnId/index.tsx:167`,
    `components/hr/request-actions.tsx:49,56,70`,
    `components/inventory/adjustment-detail.tsx:144,262`.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend (bersama) | `apps/backend/src/shared/approval/maker-checker.ts` (baru) | `decideMakerChecker({ makerUserId, actor: { userId, roles } })` → `{ selfApproved }` atau lempar error modul; "Pemilik" = role `owner` dari `packages/common/src/authorization/erp-permissions.ts` |
| backend | `apps/backend/src/authorization/elysia-auth.ts` (`ErpContext`, baris 70) | Dibaca controller untuk mengirim `roles` aktor ke service (tidak diubah bila sudah cukup) |
| backend | `apps/backend/src/app/procurement/services/purchase-request.service.ts`, `purchase-order.service.ts`, `purchase-return.service.ts` | Ganti `if (... === actorUserId) throw` dengan aturan bersama; catat audit `self_approved` di transaksi (penulis audit dari P7-1) |
| backend | `apps/backend/src/app/sale/services/quotation.service.ts`, `sales-return.service.ts` | Sama |
| backend | `apps/backend/src/app/human-resource/services/leave.service.ts` | Sama untuk cuti dan lembur (approve + reject) |
| backend | `apps/backend/src/app/inventory/controllers/adjustment.controller.ts`, `apps/backend/src/app/inventory/services/adjustment.service.ts` | Hapus `canSelfApprove`; pakai aturan bersama |
| backend | Controller terkait (`procurement/controllers/purchase-*.controller.ts`, `sale/controllers/quotation.controller.ts`, `sale/controllers/sales-return.controller.ts`, `human-resource/controllers/leave.controller.ts`) | Kirim aktor `{ userId, roles }` dari `erp` |
| backend | `apps/backend/src/app/*/errors/*.errors.ts` (procurement, sale, human-resource, inventory) | Pesan error menyebut "harus disetujui rekan atau Pemilik" |
| web-admin | 7 halaman/komponen di "Sekarang" | `own && !isOwner` menyembunyikan Setujui; `own && isOwner` menampilkan Setujui dengan `confirm-dialog.tsx` + teks K1; peran dari `apps/web-admin/src/lib/use-caller-org-roles.ts` |
| web-admin | Halaman detail dokumen (riwayat) | Label "disetujui oleh pembuat" bila audit/kolom menandai (sumber data dicek saat desain: audit `meta.self_approved`) |
| locale | `packages/locales/src/{en,id}/api.ts` (`procurement.selfApproval`, `sales.selfApproval`, `hr.selfDecision`, `inventory.selfApprovalForbidden`, ...), `packages/locales/src/{en,id}/common.ts` | Teks error dan konfirmasi K1 |
| test | `apps/backend/test/unit/purchase-request.service.test.ts`, `procurement.service.test.ts`, `purchase-return.service.test.ts`, `quotation.service.test.ts`, `sales-return.service.test.ts`, `hr-records.service.test.ts`, `adjustment.service.test.ts`, `apps/backend/test/unit/maker-checker.test.ts` (baru) | Pemilik menyetujui milik sendiri → lolos + audit `self_approved`; non-Pemilik → 403; orang lain → lolos tanpa tanda |
| tambahan (dikerjakan 29/11) | `audit` (kosakata aksi dan sasaran), `sale/repositories/quotation.repository.ts` (kait `inTx`), `human-resource/repositories/leave.repository.ts` (lembur dalam transaksi), `hr-context.ts`, `hr-records.contract.ts`, error modul, web-admin `lib/use-self-approval.ts` (baru), `admin/audit/index.tsx`, `hr/overtime/index.tsx`, locale `common`/`admin`/`procurement`/`sales`/`hr`/`inventory` | "Disetujui oleh pembuat" lewat lencana Log Audit (`meta.self_approved`), tanpa kolom baru; organisasi aktif ikut dicatat (P7-3-F1); test otorisasi inventaris tidak menguji alur penyesuaian, K1 dibuktikan unit test |
| docs | `docs/architecture/decisions/` (ADR-0006 diubah di P7-2 oleh Oki) | Dirujuk, tidak ditulis di paket ini |

- **Skema/migrasi:** Tidak (audit memakai `meta`; kolom audit bila ada di
  P7-1).
- **Test:** lihat tabel; test otorisasi di
  `apps/backend/test/authorization/inventory-authorization.test.ts` diperbarui
  untuk penyesuaian.
- **UAT:**
  1. Aqim membuat PO, mengajukan, lalu menyetujui sendiri → dialog K1 tampil,
     PO disetujui, Log Audit mencatat "disetujui oleh pembuat".
  2. Bilal membuat SPH dan mencoba menyetujui sendiri → tombol Setujui tidak
     ada; lewat API → pesan "harus disetujui rekan Penjualan atau Pemilik".
  3. Agus (Gudang) membuat penyesuaian stok → Agus tidak bisa menyetujui;
     Aqim bisa.
  4. Cuti yang dicatat Aqim sendiri bisa disetujui Aqim dan tercatat di audit.
- **Bergantung pada:** P7-1 (audit dalam transaksi), P7-2 (ADR-0006).

**Progres:** ✅ Selesai: PR #197 (ERP-0200), UAT [`uat/P7-3.md`](uat/P7-3.md) Valid semua.

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10) (tidak ada seeder baru; data seeder yang ada dipakai)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/P7-3.md`](uat/P7-3.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #197

---

**Prompt AI (salin):**

```text
Kerjakan P7-3 Aturan persetujuan K1.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian P7-3 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: apps/backend/src/shared/approval/maker-checker.ts, apps/backend/src/authorization/elysia-auth.ts, apps/backend/src/app/procurement/services/purchase-request.service.ts, purchase-order.service.ts, purchase-return.service.ts, apps/backend/src/app/sale/services/quotation.service.ts, sales-return.service.ts, apps/backend/src/app/human-resource/services/leave.service.ts, apps/backend/src/app/inventory/controllers/adjustment.controller.ts, apps/backend/src/app/inventory/services/adjustment.service.ts, procurement/controllers/purchase-*.controller.ts, sale/controllers/quotation.controller.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/purchase-request.service.test.ts, procurement.service.test.ts, purchase-return.service.test.ts, quotation.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri P7-3 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/P7-3.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

## Langkah 8: Pembelian dan Gudang

### B-21 Hapus "Tandai terkirim" pada PO (Tinggi, K3 / B1)

- **Seharusnya:**
  - PO yang **disetujui** langsung bisa diterima di Penerimaan Barang; tombol
    "Tandai terkirim" hilang (K3, B1).
  - Setelah disetujui: "PO {nomor} disetujui dan siap diterima di gudang." (FU6).
  - PO lama berstatus `sent` tetap bisa diterima (data lama).
- **Sekarang:**
  - `purchase-order.service.ts:281-286` `markSent` (approved → sent),
    rute `purchase-order.controller.ts:53`.
  - Penerimaan hanya untuk `sent`/`partially_received`:
    `goods-receipt.service.ts:150,193`, `purchase-order.repository.ts:164`;
    pembatalan penerimaan mengembalikan ke `sent`
    (`purchase-order.repository.ts:232`). Web: tombol di
    `purchase-orders/$purchaseOrderId/index.tsx:196-201`,
    `lib/procurement-api.ts:275`.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `apps/backend/src/app/procurement/services/goods-receipt.service.ts` | Terima PO `approved`, `sent`, `partially_received` (baris 150, 193) |
| backend | `apps/backend/src/app/procurement/repositories/purchase-order.repository.ts` | Baris 164: izinkan `approved`; baris 232: tanpa penerimaan kembali ke `approved` |
| backend | `apps/backend/src/app/procurement/services/purchase-order.service.ts`, `controllers/purchase-order.controller.ts` | Hapus `markSent` dan rute `POST /:id/send` |
| web-admin | `apps/web-admin/src/routes/_authed/procurement/purchase-orders/$purchaseOrderId/index.tsx` | Hapus tombol markSent; tombol Terima tampil untuk `approved` |
| web-admin | `apps/web-admin/src/lib/procurement-api.ts` | Hapus `sendPurchaseOrder` |
| web-admin | `apps/web-admin/src/routes/_authed/procurement/receipts/new.tsx` | Pilihan PO memuat `approved` |
| locale | `packages/locales/src/{en,id}/procurement.ts` | Hapus `pos.markSent`, `pos.sent` (dead-key test); teks sukses FU6 |
| test | `apps/backend/test/unit/goods-receipt.service.test.ts`, `procurement.service.test.ts` | PO approved bisa diterima; rute send hilang |
| docs | `docs/architecture/role-permission.md` (generator) | Rute `/send` hilang |
| tambahan (dikerjakan 28/11) | `apps/backend/src/app/procurement/contracts/` (tidak berubah), `docs/database/docs.dbml` (catatan status PO) | Pesan FU6 memakai kunci baru `pos.approvedReady` karena `pos.approved` juga dipakai halaman retur pembelian; izin `purchase_order:send` dibiarkan (tidak dipakai rute) |

- **Skema/migrasi:** Tidak. Nilai `sent` tetap di CHECK
  (`procurement.schema.ts:281`) untuk baris lama; catatan di `docs.dbml`
  (status `sent` = historis) diperbarui.
- **Test:** lihat tabel; e2e `apps/web-admin/e2e/` bila ada skenario PO.
- **UAT:**
  1. Setujui PO → tidak ada tombol "Tandai terkirim"; PO langsung muncul di
     Penerimaan Barang → BPB baru.
  2. Buat BPB sebagian → status "diterima sebagian"; sisa tetap bisa diterima.
- **Bergantung pada:** — (bisa sebelum/bersama P7-3).

**Progres:** ✅ Selesai: PR #181 (ERP-0183), UAT [`uat/B-21.md`](uat/B-21.md) Valid semua.

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10) (tidak ada seeder baru; data seeder yang ada dipakai)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/B-21.md`](uat/B-21.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #181

**Prompt AI (salin):**

```text
Kerjakan B-21 Hapus "Tandai terkirim" pada PO.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian B-21 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: apps/backend/src/app/procurement/services/goods-receipt.service.ts, apps/backend/src/app/procurement/repositories/purchase-order.repository.ts, apps/backend/src/app/procurement/services/purchase-order.service.ts, controllers/purchase-order.controller.ts, apps/web-admin/src/routes/_authed/procurement/purchase-orders/$purchaseOrderId/index.tsx, apps/web-admin/src/lib/procurement-api.ts, apps/web-admin/src/routes/_authed/procurement/receipts/new.tsx, packages/locales/src/{en,id}/procurement.ts, docs/architecture/role-permission.md.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/goods-receipt.service.test.ts, procurement.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri B-21 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/B-21.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### PH-PO Halaman Pesanan Pembelian: harga beli terakhir dan konfirmasi (Tinggi, FU6, K6)

- **Seharusnya:**
  - Harga baris **terisi otomatis dari harga beli terakhir** barang itu,
    bisa diubah; selisih > 20% memunculkan peringatan kuning (FU6).
  - Ajukan/Setujui/Batalkan memakai konfirmasi; Batalkan wajib alasan dan
    ditolak bila sudah ada penerimaan (RF-23, RF-24).
  - Pesan nomor terlalu panjang sesuai K6 (dari P7-5).
- **Sekarang:**
  - Tidak ada endpoint/metode "harga beli terakhir" (grep `lastPurchase`
    kosong); harga baris diketik manual di
    `components/procurement/purchase-order-form.tsx`.
  - Setujui tanpa konfirmasi: `purchase-orders/$purchaseOrderId/index.tsx:183-190`.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `apps/backend/src/app/procurement/repositories/purchase-order.repository.ts` | `lastUnitPrices(productIds)` dari baris PO `approved`/`sent`/`received` terbaru |
| backend | `apps/backend/src/app/procurement/services/purchase-order.service.ts`, `controllers/purchase-order.controller.ts` | `GET /procurement/purchase-orders/last-prices?productIds=` (hak `purchase_order:create` + `product:read_cost`, dicek saat desain) |
| web-admin | `apps/web-admin/src/components/procurement/purchase-order-form.tsx` | Isi harga otomatis, peringatan > 20% |
| web-admin | `apps/web-admin/src/lib/procurement-api.ts` | Fungsi `getLastPurchasePrices` |
| web-admin | `apps/web-admin/src/routes/_authed/procurement/purchase-orders/$purchaseOrderId/index.tsx` | Konfirmasi Ajukan/Setujui (`confirm-dialog.tsx`) |
| locale | `packages/locales/src/{en,id}/procurement.ts` | Teks peringatan harga dan konfirmasi |
| test | `apps/backend/test/unit/procurement.service.test.ts` | Harga terakhir per barang; tanpa riwayat → kosong |
| tambahan (dikerjakan 29/11) | `contracts/procurement.repository.interface.ts` (`lastUnitPrices`), `contracts/purchase-order.contract.ts` (`lastPurchasePricesQuerySchema`); seeder `purchase-order-demo.seeder.ts` + index | Hak cukup `purchase_order:create` (pembuat PO sudah melihat harga beli); "terakhir" = PO terbaru yang disetujui atau lebih jauh |

- **Skema/migrasi:** Tidak.
- **UAT:**
  1. PO baru, pilih barang yang pernah dibeli → harga terisi harga PO
     terakhir.
  2. Ubah harga 30% lebih tinggi → peringatan kuning menyebut harga terakhir.
  3. Klik Setujui → dialog konfirmasi "Setelah disetujui, PO tidak bisa diubah
     dan langsung muncul di Penerimaan Barang."
- **Bergantung pada:** B-21, P7-6, P7-3.

**Progres:** ✅ Selesai (#205)

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/PH-PO.md`](uat/PH-PO.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #205

**Prompt AI (salin):**

```text
Kerjakan PH-PO Halaman Pesanan Pembelian: harga beli terakhir dan konfirmasi.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian PH-PO (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: apps/backend/src/app/procurement/repositories/purchase-order.repository.ts, apps/backend/src/app/procurement/services/purchase-order.service.ts, controllers/purchase-order.controller.ts, apps/web-admin/src/components/procurement/purchase-order-form.tsx, apps/web-admin/src/lib/procurement-api.ts, apps/web-admin/src/routes/_authed/procurement/purchase-orders/$purchaseOrderId/index.tsx, packages/locales/src/{en,id}/procurement.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/procurement.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri PH-PO terpenuhi; buat docs/adjustment/5-pengerjaan/uat/PH-PO.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### B-32 Tutup PO kurang kirim (Tinggi, KF-B1)

- **Seharusnya:**
  - Tindakan **Tutup** untuk PO `partially_received`, wajib alasan; sisa tidak
    lagi ditunggu dan tidak muncul di Penerimaan Barang (KF-B1).
  - Komitmen anggaran proyek dan saldo GR/IR mengikuti jumlah yang diterima
    (dicek saat desain dengan Oki; `budgets.check` di
    `purchase-order.service.ts:248`).
- **Sekarang:**
  - `purchase-order.service.ts:288-290` menolak batal bila sudah ada
    penerimaan; tidak ada tindakan tutup. CHECK status tanpa `closed`
    (`procurement.schema.ts:281`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| docs | `docs/database/docs.dbml` (`procurement.purchase_orders`) | Status `closed`; kolom `closed_by`, `closed_at`, `closed_reason` |
| skema | `apps/backend/drizzle/schemas/procurement.schema.ts` | Sama + CHECK |
| backend | `apps/backend/src/app/procurement/services/purchase-order.service.ts`, `repositories/purchase-order.repository.ts`, `controllers/purchase-order.controller.ts`, `contracts/` (zod alasan) | `close(actor, id, reason)` hanya dari `partially_received`; rute `POST /:id/close` (hak `purchase_order:cancel` atau baru, dicek saat desain) |
| backend | `apps/backend/src/app/procurement/services/goods-receipt.service.ts` | PO `closed` tidak bisa diterima |
| web-admin | `apps/web-admin/src/routes/_authed/procurement/purchase-orders/$purchaseOrderId/index.tsx`, `apps/web-admin/src/lib/procurement-api.ts` | Tombol Tutup + dialog alasan; badge status |
| locale | `packages/locales/src/{en,id}/procurement.ts`, `common.ts` (status) | Teks |
| test | `apps/backend/test/unit/procurement.service.test.ts`, `goods-receipt.service.test.ts` | Tutup hanya dari diterima sebagian; PO tertutup ditolak di BPB |
| tambahan (dikerjakan 28/11) | `apps/backend/database/migrations/20261128132133_erp0184_po_closed/`, `apps/backend/src/app/procurement/services/purchase-billing.service.ts` (PO tertutup tetap bisa ditagih), `errors/procurement.errors.ts` (`notClosable`), `packages/locales/src/{en,id}/api.ts`, `docs/architecture/role-permission.md` | Hak tutup memakai `purchase_order:cancel` (owner); komitmen anggaran PO tertutup = nilai diterima (`listOpenForProject`), modul finance tidak diubah |

- **Skema/migrasi:** Ya: `procurement.purchase_orders` (status `closed`,
  `closed_by`, `closed_at`, `closed_reason`); `docs.dbml` dulu.
- **UAT:**
  1. PO 10 unit, diterima 6 → tombol Tutup; isi alasan → status "Ditutup",
     alasan tampil di detail.
  2. PO tertutup tidak muncul di pilihan Penerimaan Barang baru.
- **Bergantung pada:** B-21.

**Progres:** ✅ Selesai: PR #182 (ERP-0184), UAT [`uat/B-32.md`](uat/B-32.md) Valid semua.

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10) (tidak ada seeder baru; data seeder yang ada dipakai)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/B-32.md`](uat/B-32.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #182

**Prompt AI (salin):**

```text
Kerjakan B-32 Tutup PO kurang kirim.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian B-32 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: docs/database/docs.dbml, procurement.purchase_orders, apps/backend/drizzle/schemas/procurement.schema.ts, apps/backend/src/app/procurement/services/purchase-order.service.ts, repositories/purchase-order.repository.ts, controllers/purchase-order.controller.ts, contracts/, apps/backend/src/app/procurement/services/goods-receipt.service.ts, apps/web-admin/src/routes/_authed/procurement/purchase-orders/$purchaseOrderId/index.tsx, apps/web-admin/src/lib/procurement-api.ts, packages/locales/src/{en,id}/procurement.ts, common.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/procurement.service.test.ts, goods-receipt.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri B-32 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/B-32.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### PH-ADJ Halaman Penyesuaian Stok (Tinggi, FU8, K1, TF-9)

- **Seharusnya:**
  - Gudang tidak mengisi harga pokok; sistem memakai **harga rata-rata**
    barang; Aqim bisa mengubahnya saat menyetujui (kolom hanya untuk pemegang
    `product:read_cost`) (FU8).
  - Bila belum ada harga rata-rata saat disetujui: "Barang {nama} belum punya
    harga pokok. Isi harga sebelum posting."
  - Toast setelah simpan; konfirmasi posting; Tolak wajib alasan (FU8, FR3).
  - Konversi uang memakai `rupiahToMinor` (TF-9). Aturan K1 dari P7-3.
- **Sekarang:**
  - `components/inventory/adjustment-form.tsx:204` mengonversi
    `Math.round(Number(line.unitCost) * 100)`; kolom harga di form
    (`:456-463`). Simpan tanpa toast (temuan K-6). Rata-rata tersedia di
    `inventory/repositories/stock.repository.ts:268-297`.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `apps/backend/src/app/inventory/services/adjustment.service.ts` | Saat approve/post: harga baris kosong → `averageCost` saldo; tanpa rata-rata → error baru; Aqim boleh kirim harga |
| backend | `apps/backend/src/app/inventory/errors/inventory.errors.ts` | `AdjustmentCostMissingError` (baru) |
| web-admin | `apps/web-admin/src/components/inventory/adjustment-form.tsx` | Hapus isian harga untuk Gudang; pakai `rupiahToMinor` dari `apps/web-admin/src/lib/format.ts:73` |
| web-admin | `apps/web-admin/src/components/inventory/adjustment-detail.tsx` | Harga bisa diubah saat setujui (pemegang read_cost); konfirmasi posting; alasan tolak; toast |
| locale | `packages/locales/src/{en,id}/inventory.ts`, `api.ts` | Teks |
| test | `apps/backend/test/unit/adjustment.service.test.ts` | Harga dari rata-rata; tanpa rata-rata ditolak |
| tambahan (dikerjakan 29/11) | `docs.dbml` + `drizzle/schemas/inventory.schema.ts` + migrasi ERP-0203 (`stock_adjustments.rejection_reason`); kontrak `adjustment.contract.ts`, repository + port (`setLineCosts`), `adjustment.controller.ts`; `inventory.seeder.ts`; web-admin `adjustment-decision-dialogs.tsx` (baru), `adjustment-list.tsx`, `lib/adjustment-api.ts`, `build-crumbs.ts`; locale `nav.ts`; test `stock-authorization.test.ts` + doubles | Kolom alasan tolak ditambahkan (tanpa itu pengaju tidak bisa melihat alasan); harga hanya untuk baris yang menambah stok; pesan baris ganda diperbaiki (`AdjustmentDuplicateLineError`); temuan UAT PH-ADJ-F1 s.d. F3 |

- **Skema/migrasi:** Tidak.
- **UAT:**
  1. Agus membuat penyesuaian rusak → tidak ada kolom harga; Simpan → toast
     "Penyesuaian ADJ/... disimpan sebagai draf".
  2. Aqim membuka detail → harga terisi rata-rata, bisa diubah; Posting → dialog
     "Stok akan berubah sesuai selisih...".
  3. Tolak tanpa alasan → tidak bisa.
- **Bergantung pada:** P7-3, P7-6.

**Progres:** ✅ Selesai (#202)

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/PH-ADJ.md`](uat/PH-ADJ.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #202

**Prompt AI (salin):**

```text
Kerjakan PH-ADJ Halaman Penyesuaian Stok.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian PH-ADJ (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: apps/backend/src/app/inventory/services/adjustment.service.ts, apps/backend/src/app/inventory/errors/inventory.errors.ts, apps/web-admin/src/components/inventory/adjustment-form.tsx, apps/web-admin/src/components/inventory/adjustment-detail.tsx, packages/locales/src/{en,id}/inventory.ts, api.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/adjustment.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri PH-ADJ terpenuhi; buat docs/adjustment/5-pengerjaan/uat/PH-ADJ.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### B-29 Layar terima/keluarkan stok manual (Tinggi, KF-G1, KF-1)

- **Seharusnya:**
  - Layar **Terima stok** dan **Keluarkan stok** manual untuk bahan proyek dan
    pemakaian sendiri, dengan pilihan **proyek** dan **nomor seri** (KF-G1).
  - Barang keluar ke proyek tercatat sebagai bahan/biaya proyek (cara posting
    dicek saat desain dengan Oki).
- **Sekarang:**
  - Backend ada: `inventory/controllers/stock.controller.ts:116` (`/receipts`,
    hak `stock:receive`) dan `:143` (`/issues`, `stock:issue`); skema
    `inventory/contracts/stock.contract.ts:113-125` tanpa seri/proyek
    (proyek hanya lewat `referenceType`/`referenceId` bebas).
  - Fungsi web ada tanpa layar: `lib/stock-api.ts:205` `receiveStock`,
    `:219` `issueStock`.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `apps/backend/src/app/inventory/contracts/stock.contract.ts` | `projectId` (logical ref) dan `serialNumbers[]` opsional |
| backend | `apps/backend/src/app/inventory/services/stock.service.ts`, `controllers/stock.controller.ts` | Validasi proyek lewat kontrak modul `project` (`ProjectLookupService`, dicek saat desain); seri keluar/masuk lewat `serial-unit.service.ts` |
| web-admin | `apps/web-admin/src/routes/_authed/inventory/stock/receive.tsx` (baru), `apps/web-admin/src/routes/_authed/inventory/stock/issue.tsx` (baru) | Form gudang, rak, barang (pencarian), jumlah, proyek, seri, catatan |
| web-admin | `apps/web-admin/src/components/inventory/stock-movement-form.tsx` (baru) | Form bersama dua layar (komponen P7-6) |
| web-admin | `apps/web-admin/src/components/sidebar/nav-config.ts`, `apps/web-admin/src/lib/stock-api.ts` | Menu (dekat `/inventory/stock`, baris ±390) dan tipe input baru |
| locale | `packages/locales/src/{en,id}/inventory.ts`, `nav.ts` | Teks |
| test | `apps/backend/test/unit/stock.service.test.ts`, `apps/backend/test/authorization/stock-authorization.test.ts` | Seri dan proyek; hak receive/issue |
| tambahan (dikerjakan 28/11) | `docs/database/docs.dbml` + `apps/backend/drizzle/schemas/inventory.schema.ts` (status seri `issued`), migrasi `20261128145617_erp0185_serial_issued`, `inventory/constants/serial-status.ts`, `serial-matrix.ts`, `services/serial-unit.service.ts`, `repositories/item-serial.repository.ts`, `repositories/movement.repository.ts` (`listForProject`), `services/exported-inventory.service.ts` (`projectMaterialMovements`), `errors/inventory.errors.ts`, `project/services/project-lookup.service.ts` (`activeProjectOptions`), `project/services/project.service.ts` (bahan proyek), `web-admin/src/lib/inventory-api.ts`, `components/layout/build-crumbs.ts`, locale `api.ts`, `product.ts`, `locale-dead-keys.test.ts`, `docs/database/module-ownership.md`, `docs/architecture/role-permission.md` | Proyek = `reference_type 'project'` (tanpa kolom baru); pilihan proyek lewat `GET /stock/project-options` (hak `stock:issue`, Gudang tidak punya `project:read`); biaya bahan proyek tampil di halaman proyek; jurnal GL pengeluaran bahan belum (catatan untuk Oki) |

- **Skema/migrasi:** Tidak bila proyek memakai `reference_type = 'project'`
  pada `inventory.stock_movements`; dicek saat desain (Gate 1).
- **UAT:**
  1. Gudang → Keluarkan stok: pilih kabel 50 m, proyek X → stok berkurang,
     mutasi menyebut proyek X.
  2. Keluarkan barang bernomor seri → wajib pilih seri; seri berstatus keluar.
  3. Terima stok manual → stok bertambah, tercatat di Mutasi Stok.
- **Bergantung pada:** P7-6.

**Progres:** ✅ Selesai: PR #184 (ERP-0185), UAT [`uat/B-29.md`](uat/B-29.md) Valid semua.

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10) (tidak ada seeder baru; data seeder yang ada dipakai)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/B-29.md`](uat/B-29.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #184

---

**Prompt AI (salin):**

```text
Kerjakan B-29 Layar terima/keluarkan stok manual.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian B-29 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: apps/backend/src/app/inventory/contracts/stock.contract.ts, apps/backend/src/app/inventory/services/stock.service.ts, controllers/stock.controller.ts, apps/web-admin/src/routes/_authed/inventory/stock/receive.tsx, apps/web-admin/src/routes/_authed/inventory/stock/issue.tsx, apps/web-admin/src/components/inventory/stock-movement-form.tsx, apps/web-admin/src/components/sidebar/nav-config.ts, apps/web-admin/src/lib/stock-api.ts, packages/locales/src/{en,id}/inventory.ts, nav.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/stock.service.test.ts, apps/backend/test/authorization/stock-authorization.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri B-29 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/B-29.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

## Langkah 8: Penjualan dan Penagihan

### B-13 Retur penjualan "Rusak" tidak menambah stok jual (Tinggi, M02 E5)

- **Seharusnya:**
  - Baris retur berkondisi **Rusak** tidak menambah stok yang bisa dijual,
    juga untuk barang tanpa nomor seri (B-13, peta halaman).
  - Barang rusak tetap tercatat (jejak dan nilai) di tempat terpisah (rak
    karantina/rusak atau penghapusan; pilihan dicek saat desain).
- **Sekarang:**
  - `sale/services/sales-return.service.ts:443-458` selalu memposting
    `return_in` ke stok gudang untuk semua kondisi; hanya seri yang diberi
    status `damaged` (`:468`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `apps/backend/src/app/sale/services/sales-return.service.ts` | Kondisi `damaged`: posting ke rak/stok rusak atau langsung `disposal`, bukan stok jual (sesuai keputusan desain) |
| backend | `apps/backend/src/app/inventory/services/stock.service.ts` / kontrak ekspor inventory | Bila perlu, gerakan/rak "rusak" yang tidak dihitung tersedia (dicek saat desain) |
| web-admin | `apps/web-admin/src/routes/_authed/sales/returns/$salesReturnId/index.tsx` | Teks bantuan "Barang rusak tidak masuk stok jual" pada dialog terima |
| locale | `packages/locales/src/{en,id}/sales.ts` | Teks |
| test | `apps/backend/test/unit/sales-return.service.test.ts` | Baris rusak tanpa seri tidak menambah stok jual; baris baik tetap |
| tambahan (dikerjakan 29/11) | `docs/database/docs.dbml` + `apps/backend/drizzle/schemas/inventory.schema.ts` (`stocks.quantity_damaged`, `movements.damaged_quantity`, CHECK tersedia), migrasi `20261128182827_erp0190_damaged_stock`, `inventory/repositories/stock.repository.ts` + interface (guard stok rusak, `includeShared`), `inventory/repositories/movement.repository.ts` + interface (total rusak untuk hitung ulang), `inventory/controllers/stock.controller.ts` (saldo gudang global tampil untuk non-admin), `web-admin/src/components/inventory/stock-list.tsx` + `lib/stock-api.ts` (kolom Rusak), locale `inventory.ts`, seeder `inventory.seeder.ts`, test `stock.service.test.ts`, `stock-authorization.test.ts` + doubles, `docs/database/module-ownership.md` | Keputusan: stok rusak terpisah di gudang yang sama (bisa diretur ke pemasok, nilai tetap tercatat); retur ke pemasok mengambil stok rusak dulu; jurnal retur tidak berubah; penghapusan (write-off) barang rusak belum ada |
| docs | `docs/database/docs.dbml` (catatan `sale.returns`, baris 2267) | Perbarui catatan "Receiving posts return_in..." |

- **Skema/migrasi:** Mungkin (bila dibuat jenis rak/penanda stok rusak di
  `warehouse`/`inventory`); dicek saat desain, `docs.dbml` dulu.
- **UAT:**
  1. Retur 2 unit barang tanpa seri, kondisi Rusak → stok jual di Stok Barang
     tidak bertambah.
  2. Retur kondisi Baik → stok jual bertambah.
  3. Barang rusak terlihat di tempat yang diputuskan (rak rusak / penghapusan).
- **Bergantung pada:** —.

**Progres:** ✅ Selesai: PR #188 (ERP-0190), UAT [`uat/B-13.md`](uat/B-13.md) Valid semua.

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/B-13.md`](uat/B-13.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #188

**Prompt AI (salin):**

```text
Kerjakan B-13 Retur penjualan "Rusak" tidak menambah stok jual.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian B-13 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: apps/backend/src/app/sale/services/sales-return.service.ts, apps/backend/src/app/inventory/services/stock.service.ts, apps/web-admin/src/routes/_authed/sales/returns/$salesReturnId/index.tsx, packages/locales/src/{en,id}/sales.ts, docs/database/docs.dbml, sale.returns.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/sales-return.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri B-13 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/B-13.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### PH-SPH Halaman Penawaran (SPH) (Tinggi, FU3, OC4, K1)

- **Seharusnya:**
  - **Berlaku sampai wajib**, bawaan Tanggal SPH + 14 hari, ≥ Tanggal SPH;
    lewat tanggal tampil **Kedaluwarsa** dan muncul di dasbor Penjualan (FU3).
  - Diskon per baris **Rp atau %**, yang lain dihitung otomatis (FU3).
  - PPN dari **master pajak bertanggal**; mengubah tarif membuka isian
    **Alasan** wajib (OC4).
  - Revisi: SPH disetujui/dikirim tidak bisa diubah; tombol **Revisi** →
    versi baru draf (sudah ada di skema), versi lama "Diganti revisi" (FU3).
  - Konfirmasi Ajukan/Setujui/Tolak (wajib alasan); aturan K1 dari P7-3.
- **Sekarang:**
  - `sale/contracts/quotation.contract.ts:91` `validUntil` opsional
    (`nullish`), urutan tanggal dicek `:99-101`; `docs.dbml` baris ±1977
    menulis "Expiry is shown, never a status".
  - Diskon hanya `discountAmount` (`quotation.contract.ts:52`); `vatRateBps`
    diketik (`:94`), belum dari master (`ExportedTaxService` belum punya
    tarif PPN bertanggal).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `apps/backend/src/app/sale/contracts/quotation.contract.ts` | `validUntil` wajib (bawaan +14 di layar); alasan perubahan PPN |
| backend | `apps/backend/src/app/sale/services/quotation.service.ts` | Isi tarif PPN dari master; tolak tarif berbeda tanpa alasan |
| backend (Oki) | `apps/backend/src/app/tax/services/exported-tax.service.ts` | Metode tarif PPN pada tanggal (diminta ke Oki, K11) |
| web-admin | `apps/web-admin/src/components/sales/quotation-form.tsx` | Bawaan +14 hari; diskon Rp/%; PPN dari master + alasan; komponen P7-6 |
| web-admin | `apps/web-admin/src/routes/_authed/sales/quotes/$quotationId/index.tsx`, `apps/web-admin/src/routes/_authed/sales/quotes/index.tsx` | Badge Kedaluwarsa (turunan tanggal); konfirmasi; tombol Revisi |
| locale | `packages/locales/src/{en,id}/sales.ts` | Teks FU3 |
| test | `apps/backend/test/unit/quotation.service.test.ts`, `apps/web-admin/test/unit/quotation-helpers.test.ts` | Berlaku sampai wajib; diskon % → jumlah; PPN master |
| tambahan (dikerjakan 29/11) | `docs.dbml` + `sale.schema.ts` + migrasi ERP-0204 (`vat_rate_reason`); `quotation.errors.ts`, `quotation.repository.ts` (filter `expired`), `quotation.controller.ts` (`GET /sales/quotations/vat-rate`); web-admin `lib/quotation-api.ts`, `dashboard-page.tsx` (kartu Penawaran kedaluwarsa); seeder `quotation-validity-demo.seeder.ts`; locale `dashboard.ts`, `api.ts`; `test-app.ts` | `exported-tax.service.ts` tidak diubah: `taxInForce` (B-33) sudah memberi tarif PPN bertanggal, jadi tidak menunggu Oki; temuan UAT PH-SPH-F1 (pesan urutan tanggal) |

- **Skema/migrasi:** Mungkin: kolom alasan perubahan PPN di
  `sale.quotations` (OC4 "pengecualian per dokumen dengan alasan"); diskon %
  dihitung di layar dan disimpan sebagai `discount_amount` (dicek saat desain).
  Kedaluwarsa tetap turunan, bukan status.
- **UAT:**
  1. SPH baru → Berlaku sampai terisi Tanggal SPH + 14 hari; dikosongkan →
     "Berlaku sampai wajib diisi."
  2. Diskon 10% pada baris Rp 1.000.000 → kolom Rp terisi 100.000.
  3. Ubah tarif PPN → isian Alasan muncul dan wajib.
  4. SPH lewat Berlaku sampai → label Kedaluwarsa di daftar.
- **Bergantung pada:** P7-3, P7-6; tarif PPN master dari Oki (OC4).

**Progres:** ✅ Selesai (#203)

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/PH-SPH.md`](uat/PH-SPH.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #203

**Prompt AI (salin):**

```text
Kerjakan PH-SPH Halaman Penawaran (SPH).
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian PH-SPH (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: apps/backend/src/app/sale/contracts/quotation.contract.ts, apps/backend/src/app/sale/services/quotation.service.ts, apps/backend/src/app/tax/services/exported-tax.service.ts, apps/web-admin/src/components/sales/quotation-form.tsx, apps/web-admin/src/routes/_authed/sales/quotes/$quotationId/index.tsx, apps/web-admin/src/routes/_authed/sales/quotes/index.tsx, packages/locales/src/{en,id}/sales.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/quotation.service.test.ts, apps/web-admin/test/unit/quotation-helpers.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri PH-SPH terpenuhi; buat docs/adjustment/5-pengerjaan/uat/PH-SPH.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### B-33 PPh 23 dipotong pelanggan di kuitansi (Tinggi, KF-K3, KF-T3, bersama Oki M09-17)

- **Seharusnya:**
  - Form kuitansi punya isian **potongan PPh 23** (jumlah, no. bukti potong
    opsional); jumlah diterima + potongan menutup sisa faktur, faktur bisa
    Lunas (KF-K3).
  - Akun "PPh 23 dibayar dimuka" dan bupot sebagai kredit pajak di sisi Oki
    (M09-17, M10-13).
- **Sekarang:**
  - `sale/services/invoice.service.ts:477-486` `addReceipt` hanya membandingkan
    `amount` dengan sisa; `sale/contracts/invoice.contract.ts:153`
    `createReceiptSchema` tanpa potongan; `sale.receipts` tanpa kolom
    potongan (`docs.dbml` baris 2415-2447).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| docs | `docs/database/docs.dbml` (`sale.receipts`) | `withholding_amount bigint`, `withholding_tax_id uuid` (logical ref `tax.taxes`), `withholding_slip_number` (nama final saat desain) |
| skema | `apps/backend/drizzle/schemas/sale.schema.ts` | Sama + CHECK `withholding_amount >= 0` |
| backend | `apps/backend/src/app/sale/contracts/invoice.contract.ts`, `services/invoice.service.ts` | `amount + withholding ≤ outstanding`; status faktur dihitung dari keduanya |
| backend | `apps/backend/src/app/sale/services/receipt-ledger.service.ts` | Kirim potongan ke posting jurnal Oki (port finance; dicek saat desain) |
| web-admin | `apps/web-admin/src/routes/_authed/sales/invoices/$invoiceId/index.tsx`, `apps/web-admin/src/lib/invoice-api.ts` | Isian potongan PPh 23 di dialog kuitansi |
| locale | `packages/locales/src/{en,id}/finance.ts` (kunci `receipt.*`), `api.ts` | Teks |
| test | `apps/backend/test/unit/invoice-billing.service.test.ts` / `invoice-summary.test.ts` | Faktur 100, bayar 98 + PPh 2 → lunas |
| tambahan (dikerjakan 29/11) | `sale/repositories/invoice.repository.ts`, `sale/services/invoice-billing.service.ts`, `sale/errors/invoice.errors.ts`, `sale/utils/invoice-events.ts`, `tax/services/exported-tax.service.ts` (`taxInForce`), `finance/constants/posting-roles.ts` (`wht_prepaid` → 1-1820), web-admin `routes/_authed/sales/receipts/index.tsx`, seeder `invoice-demo.seeder.ts`, test `test/finance/receipts-gateway.test.ts`, `module-ownership.md` | Nama kolom final: `withholding_amount`, `withholding_tax_id` (diisi server dengan tarif PPH23 yang berlaku), `withholding_slip_number`; tidak membuat `tax.withholding_tax_records` (itu M10-13) |

- **Skema/migrasi:** Ya: `sale.receipts` (kolom potongan); `docs.dbml` dulu;
  logical reference ke `tax.taxes` lewat kontrak modul `tax`.
- **UAT:**
  1. Faktur jasa Rp 10.000.000 → Catat pembayaran Rp 9.800.000 + PPh 23
     Rp 200.000 → faktur Lunas.
  2. Kuitansi menampilkan potongan PPh 23.
  3. Potongan + bayar melebihi sisa → ditolak dengan pesan.
- **Bergantung pada:** M09-17 / M10-13 (Oki), P7-6.

**Progres:** ✅ Selesai: PR #194 (ERP-0199), UAT [`uat/B-33.md`](uat/B-33.md) Valid semua.

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/B-33.md`](uat/B-33.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #194

**Prompt AI (salin):**

```text
Kerjakan B-33 PPh 23 dipotong pelanggan di kuitansi.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian B-33 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: docs/database/docs.dbml, sale.receipts, apps/backend/drizzle/schemas/sale.schema.ts, apps/backend/src/app/sale/contracts/invoice.contract.ts, services/invoice.service.ts, apps/backend/src/app/sale/services/receipt-ledger.service.ts, apps/web-admin/src/routes/_authed/sales/invoices/$invoiceId/index.tsx, apps/web-admin/src/lib/invoice-api.ts, packages/locales/src/{en,id}/finance.ts, receipt.*, api.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/invoice-billing.service.test.ts, invoice-summary.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri B-33 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/B-33.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### B-37 Halaman cetak SO, kuitansi, BPB, retur (Tinggi, alur lengkap 6, NM-11)

- **Keputusan (Dafrin, 2026-12-04):**
  - Kantor belum memakai kertas kuitansi, SO, BPB, maupun retur, dan Aqim belum punya contoh suratnya. B-37 **tetap dikerjakan** karena hanya menambah halaman cetak/unduh (pencatatan tidak berubah); **bentuk suratnya dirancang sendiri** mengikuti gaya cetak yang sudah ada (kop surat jalan, tabel faktur, kertas A4). Bila nanti ada contoh dari Aqim, bentuknya disesuaikan.
  - Kuitansi dicetak **per pembayaran**: "Telah terima dari / Uang sejumlah (terbilang) / Untuk pembayaran faktur …", jumlah = uang yang benar-benar diterima; bila pelanggan memotong PPh 23 ada rincian uang diterima + PPh 23 (dengan nomor bukti potong) = jumlah pelunasan; **kotak materai Rp10.000** bila jumlah ≥ Rp5.000.000; penanda tangan = penanda tangan perusahaan di profil (sama dengan faktur); kuitansi yang dibatalkan tetap bisa dicetak dengan cap **DIBATALKAN**.
  - Cetak lewat browser (Cetak / Simpan sebagai PDF), sama seperti dokumen lain; PDF dari server untuk unduhan portal menyusul di B-38.
  - Tombol Cetak: kuitansi di tiap baris pembayaran faktur; SO dan BPB selalu; retur pembelian setelah disetujui (suratnya ikut barang); retur penjualan setelah barang diterima.
- **Seharusnya:** lima dokumen di atas bisa dicetak dari halaman detailnya dengan kop perusahaan, berbahasa Indonesia.
- **Sekarang (sebelum B-37):** cetak hanya ada untuk SPH, PO, faktur, surat jalan, BAST, garansi.
- **File yang diubah (dikerjakan 04/12, ERP-0266):**

| Lapisan | Path | Perubahan |
|---|---|---|
| web-admin | `apps/web-admin/src/components/documents/print-parts.tsx` (baru) | Bingkai halaman cetak, kop, judul, cap DIBATALKAN, isian, catatan, tanda tangan |
| web-admin | `apps/web-admin/src/components/finance/receipt-document.tsx` (baru) | Kuitansi (terbilang, PPh 23, materai) |
| web-admin | `apps/web-admin/src/components/documents/goods-documents.tsx` (baru) | SO, BPB, retur pembelian, retur penjualan |
| web-admin | `routes/_authed/sales/invoices/$invoiceId/receipts/$receiptId/print.tsx`, `sales/orders/$orderId_.print.tsx`, `procurement/receipts/$receiptId_.print.tsx`, `procurement/purchase-returns/$purchaseReturnId/print.tsx`, `sales/returns/$salesReturnId/print.tsx` (baru), `routeTree.gen.ts` | Lima halaman cetak |
| web-admin | detail faktur, SO, BPB, retur pembelian, retur penjualan | Tombol Cetak |
| locale | `packages/locales/src/{en,id}/common.ts` | `printDoc.*` |
| test | `apps/web-admin/test/receipt-document.test.tsx` (baru) | Kuitansi: terbilang, materai mulai Rp5 juta, PPh 23, cap DIBATALKAN |

- **Backend:** tidak berubah (kuitansi diambil dari detail faktur, yang sudah memuat pembayarannya).
- **Skema/migrasi:** tidak.
- **UAT:** [`uat/B-37.md`](uat/B-37.md).
- **Bergantung pada:** — (contoh surat dari Aqim tidak ditunggu, keputusan 04/12).

**Progres:** 🔄 Kode selesai 04/12 (ERP-0266, branch `feat/erp-0266-b37-cetak-dokumen`): tsc web-admin bersih, test web-admin dan locale lulus, lint 0 galat. UAT browser diuji manual oleh Dafrin.

**Prompt AI (salin):**

```text
Kerjakan B-37 Halaman cetak SO, kuitansi, BPB, retur.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian B-37 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: apps/web-admin/src/routes/_authed/sales/receipts/$receiptId/print.tsx, apps/web-admin/src/components/sales/receipt-document.tsx, apps/web-admin/src/routes/_authed/sales/orders/$orderId_.print.tsx, components/sales/sales-order-document.tsx, apps/web-admin/src/routes/_authed/procurement/receipts/$receiptId_.print.tsx, components/procurement/goods-receipt-document.tsx, apps/web-admin/src/routes/_authed/procurement/purchase-returns/$purchaseReturnId/print.tsx, apps/web-admin/src/routes/_authed/sales/returns/$salesReturnId/print.tsx, apps/backend/src/app/sale/controllers/invoice.controller.ts, receipt.controller.ts, apps/backend/src/app/sale/controllers/quotation-render.controller.ts, packages/locales/src/{en,id}/sales.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/web-admin/test/unit/ (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri B-37 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/B-37.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### B-40 Riwayat dan saldo pelanggan (Tinggi, KF-S1)

- **Seharusnya:**
  - Detail pelanggan menampilkan tab/kartu **SPH, SO, faktur, sisa piutang,
    proyek, lisensi, tiket** (KF-S1), masing-masing dengan tautan.
- **Sekarang:**
  - `crm/customers/$customerId.tsx:231` kartu data, alamat, kartu portal saja.
  - Filter `customerId` sudah ada di daftar SPH
    (`quotation.contract.ts:130`), SO (`sales-order.contract.ts:35`), faktur
    (`invoice.contract.ts:99`), lisensi (`licensing.contract.ts:71`); **belum**
    di daftar proyek (`project.contract.ts:43-49`) dan tiket
    (`ticket.contract.ts:51-56`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `apps/backend/src/app/project/contracts/project.contract.ts`, `repositories/project.repository.ts` | Filter `customerId` |
| backend | `apps/backend/src/app/ticket/contracts/ticket.contract.ts`, repositori tiket | Filter `customerId` |
| backend | `apps/backend/src/app/sale/services/invoice.service.ts` (atau `invoice-lookup.service.ts`) | Ringkasan sisa piutang per pelanggan (endpoint `GET /sales/invoices/summary?customerId=`, dicek saat desain) |
| web-admin | `apps/web-admin/src/routes/_authed/crm/customers/$customerId.tsx` | Kartu saldo + tab riwayat |
| web-admin | `apps/web-admin/src/components/crm/customer-history.tsx` (baru) | Tabel per jenis, memakai `lib/quotation-api.ts`, `sales-order-api.ts`, `invoice-api.ts`, `project-api.ts`, `license-api.ts`, `service-ticket-api.ts` |
| locale | `packages/locales/src/{en,id}/crm.ts` | Teks |
| test | `apps/backend/test/unit/project.service.test.ts`, `service-ticket.service.test.ts` | Filter pelanggan; hak lihat tetap per modul |
| tambahan (dikerjakan 29/11) | `apps/backend/src/app/ticket/repositories/ticket.repository.ts`, `sale/contracts/invoice.repository.interface.ts` + `repositories/invoice.repository.ts` (`customerBalance`), `sale/controllers/invoice.controller.ts` (`GET /sales/invoices/customer-balance`, hak `invoice:read`), web-admin `lib/invoice-api.ts`, `lib/project-api.ts`, `lib/service-ticket-api.ts`, `lib/license-api.ts` (param `customerId`), seeder `customer-history-demo.seeder.ts` + `index.ts`, `locale-parity.test.ts`, `locale-dead-keys.test.ts`, `role-permission.md` | Endpoint saldo bernama `customer-balance` (bukan `summary`); hanya halaman pelanggan perorangan; 20 baris terbaru per tab |

- **Skema/migrasi:** Tidak (indeks `customer_id` pada `project.projects` dan
  `ticket.tickets` dicek saat desain).
- **UAT:**
  1. Buka pelanggan yang punya SPH, SO, faktur → semua tampil dengan tautan.
  2. Kartu saldo menunjukkan total sisa piutang sama dengan jumlah sisa faktur.
  3. Pengguna tanpa hak lihat faktur tidak melihat tab faktur.
- **Bergantung pada:** —.

**Progres:** ✅ Selesai: PR #190 (ERP-0192), UAT [`uat/B-40.md`](uat/B-40.md) Valid semua.

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/B-40.md`](uat/B-40.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #190

**Prompt AI (salin):**

```text
Kerjakan B-40 Riwayat dan saldo pelanggan.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian B-40 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: apps/backend/src/app/project/contracts/project.contract.ts, repositories/project.repository.ts, apps/backend/src/app/ticket/contracts/ticket.contract.ts, apps/backend/src/app/sale/services/invoice.service.ts, invoice-lookup.service.ts, apps/web-admin/src/routes/_authed/crm/customers/$customerId.tsx, apps/web-admin/src/components/crm/customer-history.tsx, packages/locales/src/{en,id}/crm.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/project.service.test.ts, service-ticket.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri B-40 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/B-40.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### B-41 Kirim SPH/faktur tanpa n8n (Tinggi, KF-S2)

- **Seharusnya:**
  - Detail SPH dan faktur: **Unduh PDF**, **Salin tautan** berbagi, tombol
    **WhatsApp** (`wa.me` dengan teks + tautan) dan **email** (`mailto:`)
    (KF-S2).
- **Sekarang:**
  - PDF SPH dan tautan 30 hari hanya dibuat di antrean dan dikirim ke n8n:
    `sale/services/quotation-delivery.service.ts:25-35,64-68`. Faktur hanya
    punya halaman cetak `sales/invoices/$invoiceId/print.tsx`.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `apps/backend/src/app/sale/services/quotation-delivery.service.ts`, `controllers/quotation.controller.ts` | Endpoint ambil/buat tautan PDF SPH (`GET /sales/quotations/:id/share-link`) |
| backend | `apps/backend/src/app/sale/controllers/invoice.controller.ts` (+ service) | Sama untuk faktur (render lewat pola `quotation-render.controller.ts`) |
| web-admin | `apps/web-admin/src/routes/_authed/sales/quotes/$quotationId/index.tsx`, `apps/web-admin/src/routes/_authed/sales/invoices/$invoiceId/index.tsx` | Menu Kirim: unduh, salin, WA, email |
| web-admin | `apps/web-admin/src/lib/share-links.ts` (baru) | Penyusun URL `wa.me` (nomor dari `lib/phone.ts`) dan `mailto:` |
| locale | `packages/locales/src/{en,id}/sales.ts` | Teks pesan bawaan |
| test | `apps/backend/test/unit/quotation-delivery.service.test.ts`; `apps/web-admin/test/unit/share-links.test.ts` (baru) | Tautan dibuat sekali; format `wa.me` |
| tambahan (dikerjakan 29/11) | `sale/utils/pdf-link.ts`, `sale/errors/pdf-link.errors.ts`, `sale/services/invoice-delivery.service.ts`, `sale/controllers/invoice-render.controller.ts`, `sale/constants/ar-di.ts`, `sale/container.ts`, `sale/index.ts`, `document/services/document.service.ts` (`findLiveShare`), `finance/services/exported-finance.service.ts` (`invoiceBankAccounts`), web-admin `components/sales/send-document-card.tsx`, `components/finance/invoice-document.tsx`, `routes/print/invoices.$invoiceId.tsx`, `lib/quotation-api.ts`, `lib/invoice-api.ts`, locale `api.ts`, test `test-app.ts`, `dashboard-aggregates.test.ts`, `module-ownership.md`, `role-permission.md` | Rute `POST .../share-link` (bukan GET: panggilan pertama membuat berkas); faktur tanpa SO kini mencetak barisnya (B-41-F1); tanpa seeder (PDF butuh dokumen tercatat di registri) |

- **Skema/migrasi:** Tidak.
- **UAT:**
  1. Detail SPH terkirim → Unduh PDF mengunduh SPH.
  2. Salin tautan → tautan dibuka di jendela samaran menampilkan PDF.
  3. Tombol WhatsApp membuka `wa.me/62...` dengan teks dan tautan.
- **Bergantung pada:** Chromium di server (P7-7, Oki).

**Progres:** ✅ Selesai: PR #193 (ERP-0195), UAT [`uat/B-41.md`](uat/B-41.md) Valid semua.

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10) (tidak ada seeder baru; data seeder yang ada dipakai)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/B-41.md`](uat/B-41.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #193

**Prompt AI (salin):**

```text
Kerjakan B-41 Kirim SPH/faktur tanpa n8n.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian B-41 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: apps/backend/src/app/sale/services/quotation-delivery.service.ts, controllers/quotation.controller.ts, apps/backend/src/app/sale/controllers/invoice.controller.ts, apps/web-admin/src/routes/_authed/sales/quotes/$quotationId/index.tsx, apps/web-admin/src/routes/_authed/sales/invoices/$invoiceId/index.tsx, apps/web-admin/src/lib/share-links.ts, packages/locales/src/{en,id}/sales.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/quotation-delivery.service.test.ts, apps/web-admin/test/unit/share-links.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri B-41 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/B-41.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### B-42 Faktur tanpa SO (Tinggi, KF-S6)

- **Seharusnya:**
  - Layar **Faktur baru** tanpa SO untuk jasa, biaya tambahan, perpanjangan
    lisensi: pelanggan, baris bebas/katalog, PPN, jatuh tempo wajib (FU9).
  - Dipakai juga dari tiket berbayar (B-31) dan lisensi.
- **Sekarang:**
  - Backend siap: `sale/contracts/invoice.contract.ts:32-33` (`customerId`,
    `orderId` nullable). Web hanya membuat faktur dari SO:
    `components/finance/billing-card.tsx:132`.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| web-admin | `apps/web-admin/src/routes/_authed/sales/invoices/new.tsx` (baru) | Form faktur tanpa SO (komponen P7-6), parameter opsional `ticketId`/`licenseContractId` untuk isi awal |
| web-admin | `apps/web-admin/src/components/sales/invoice-form.tsx` (baru) | Baris barang/jasa, total |
| web-admin | `apps/web-admin/src/routes/_authed/sales/invoices/index.tsx`, `apps/web-admin/src/lib/invoice-api.ts` | Tombol "+ Faktur baru"; `createInvoice` tanpa `orderId` |
| backend | `apps/backend/src/app/sale/services/invoice.service.ts` | Validasi pelanggan aktif lewat kontrak `customer`; jatuh tempo wajib saat terbit (FU9) |
| locale | `packages/locales/src/{en,id}/finance.ts` / `sales.ts` | Teks |
| test | `apps/backend/test/unit/invoice-billing.service.test.ts` | Faktur tanpa SO: buat, terbit, bayar |
| tambahan (dikerjakan 29/11) | `apps/backend/src/app/sale/contracts/invoice.contract.ts` + `invoice.repository.interface.ts` (`title`, `vatEnabled`, `vatRateBps`), `sale/errors/invoice.errors.ts`, `sale/controllers/invoice.controller.ts` (`GET /sales/invoices/customer-options`, hak `invoice:create`), `customer/services/exported-customer.service.ts` (`activeCustomerOptions`), `web-admin/src/components/finance/invoice-list.tsx` (slot tombol), `routes/_authed/sales/invoices/$invoiceId/index.tsx` (faktur tanpa termin), `components/layout/build-crumbs.ts`, locale `api.ts` + `nav.ts`, seeder `invoice-demo.seeder.ts`, test `test/finance/ar-flows.test.ts`, `docs/database/docs.dbml` (catatan `customer_snapshot`), `module-ownership.md`, `role-permission.md` | Keuangan tidak punya `customer:read` → pemilih pelanggan sendiri; PPN dihitung server; FU9 berlaku untuk semua faktur saat terbit; `?ticketId=` mengisi awal dari tiket (B-31); isi awal dari kontrak lisensi belum (belum ada layar penagihan lisensi) |

- **Skema/migrasi:** Tidak (kecuali kolom sumber tiket di B-31).
- **UAT:**
  1. Penagihan → Faktur baru → pilih pelanggan, baris "Jasa servis" Rp 500.000
     → simpan draf → terbitkan → bernomor.
  2. Catat pembayaran → Lunas.
- **Bergantung pada:** P7-6.

**Progres:** ✅ Selesai: PR #187 (ERP-0189), UAT [`uat/B-42.md`](uat/B-42.md) Valid semua.

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/B-42.md`](uat/B-42.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #187

---

**Prompt AI (salin):**

```text
Kerjakan B-42 Faktur tanpa SO.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian B-42 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: apps/web-admin/src/routes/_authed/sales/invoices/new.tsx, apps/web-admin/src/components/sales/invoice-form.tsx, apps/web-admin/src/routes/_authed/sales/invoices/index.tsx, apps/web-admin/src/lib/invoice-api.ts, apps/backend/src/app/sale/services/invoice.service.ts, packages/locales/src/{en,id}/finance.ts, sales.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/invoice-billing.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri B-42 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/B-42.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

## Langkah 8: Proyek, tiket, portal pelanggan

### B-30 Cek garansi barang tanpa proyek (Tinggi, KF-P2)

- **Seharusnya:**
  - Seri yang dijual lewat SO biasa (tanpa proyek) dinilai garansinya dari
    `item_serials.warranty_expires_on`, atau tanggal kirim SO + masa garansi
    produk (KF-P2).
  - Seri tidak ditemukan atau garansi habis: tiket tetap dibuat, ditandai
    berbayar (FU10).
- **Sekarang:**
  - `project/services/warranty.service.ts:182-205` hanya lewat seri →
    pengiriman → **proyek** → sertifikat; tanpa proyek selalu
    `inWarranty: false`. Kolom `inventory.item_serials.warranty_expires_on`
    (`inventory.schema.ts:496`) tidak dipakai. Produk tidak punya kolom masa
    garansi.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `apps/backend/src/app/project/services/warranty.service.ts` | Urutan cek: sertifikat proyek → `warranty_expires_on` seri → tanggal kirim + masa garansi produk |
| backend | `apps/backend/src/app/inventory/services/exported-inventory.service.ts` | Metode baca garansi seri (kontrak lintas modul) |
| backend | `apps/backend/src/app/sale/services/sales-fulfilment.service.ts` | `findShipmentBySerial` mengembalikan tanggal kirim (dicek) |
| backend | `apps/backend/src/app/sale/services/delivery-note.service.ts` | Saat kirim tanpa proyek: isi `warranty_expires_on` seri (opsional, dicek saat desain) |
| docs/skema | `docs/database/docs.dbml` (`product.products`), `apps/backend/drizzle/schemas/product.schema.ts` | Kolom masa garansi (bulan) bila dipilih |
| web-admin | `apps/web-admin/src/components/inventory/item-form.tsx` | Isian masa garansi produk (bila kolom dibuat) |
| web-admin | `apps/web-admin/src/routes/_authed/tickets/new.tsx` | Peringatan kuning FU10 |
| test | `apps/backend/test/unit/handover-warranty.test.ts` | Seri dari SO tanpa proyek dalam/luar garansi |
| tambahan (dikerjakan 28/11) | migrasi `20261128174034_erp0188_product_warranty_months`, `apps/backend/src/app/product/contracts/product.contract.ts` + `services/exported-product.service.ts` (`warrantyMonths` di snapshot), `inventory/contracts/item-serial.repository.interface.ts` + `repositories/item-serial.repository.ts` (`sell` membekukan `warranty_expires_on`, `findAnyBySerial`), `services/serial-unit.service.ts`, `web-admin/src/lib/inventory-api.ts`, `lib/service-ticket-api.ts`, `routes/_authed/tickets/$ticketId.tsx`, seeder `product.seeder.ts`, locale `product.ts` + `projects.ts`, test `delivery-note.service.test.ts`, `module-seams.test.ts`, `product-authorization.test.ts`, `docs/database/module-ownership.md` | Kolom `product.products.warranty_months` (0–120, null = tanpa garansi); dibekukan ke seri saat surat jalan tanpa proyek dikirim; urutan cek: surat garansi proyek → tanggal unit → tanggal kirim + bulan produk; berbayar = `in_warranty false` (penagihan di B-31) |

- **Skema/migrasi:** Mungkin: `product.products.warranty_months` (nama final
  saat desain); `docs.dbml` dulu.
- **UAT:**
  1. Jual barang bernomor seri lewat SO tanpa proyek, kirim → buat tiket dengan
     seri itu → "Dalam garansi" sampai tanggal yang benar.
  2. Seri tidak dikenal → peringatan kuning, tiket ditandai berbayar.
- **Bergantung pada:** —.

**Progres:** ✅ Selesai: PR #186 (ERP-0188), UAT [`uat/B-30.md`](uat/B-30.md) Valid semua.

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/B-30.md`](uat/B-30.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #186

**Prompt AI (salin):**

```text
Kerjakan B-30 Cek garansi barang tanpa proyek.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian B-30 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: apps/backend/src/app/project/services/warranty.service.ts, apps/backend/src/app/inventory/services/exported-inventory.service.ts, apps/backend/src/app/sale/services/sales-fulfilment.service.ts, apps/backend/src/app/sale/services/delivery-note.service.ts, docs/database/docs.dbml, product.products, apps/backend/drizzle/schemas/product.schema.ts, apps/web-admin/src/components/inventory/item-form.tsx, apps/web-admin/src/routes/_authed/tickets/new.tsx.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/handover-warranty.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri B-30 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/B-30.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### B-31 Tiket berbayar bisa ditagih (Tinggi, KF-P1)

- **Seharusnya:**
  - Dari tiket **selesai** yang berbayar (di luar garansi, `service_cost > 0`)
    tersedia tombol **Buat SPH** dan **Buat faktur** dengan biaya servis terisi
    (KF-P1).
  - Tiket menyimpan tautan ke SPH/faktur yang dibuat, agar tidak ditagih dua
    kali.
- **Sekarang:**
  - `ticket.tickets.service_cost` tersimpan (`docs.dbml` baris 5182) tetapi
    tidak dibaca modul lain; detail tiket hanya Selesaikan/Tutup
    (`routes/_authed/tickets/$ticketId.tsx:147-153`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| docs/skema | `docs/database/docs.dbml` (`sale.invoices`, `sale.quotations`), `apps/backend/drizzle/schemas/sale.schema.ts` | `ticket_id uuid` logical ref (atau sebaliknya di `ticket.tickets`; arah dicek saat grill) |
| backend | `apps/backend/src/app/ticket/services/exported-ticket.service.ts` (baru) + token di `ticket/constants/di.ts` | `resolveBillableTicket(id)` untuk dipakai `sale` |
| backend | `apps/backend/src/app/sale/services/invoice.service.ts`, `quotation.service.ts` | Terima `ticketId`, validasi lewat kontrak tiket, tolak bila sudah ditagih |
| web-admin | `apps/web-admin/src/routes/_authed/tickets/$ticketId.tsx` | Tombol Buat SPH / Buat faktur → `sales/quotes/new` atau `sales/invoices/new` (B-42) dengan `ticketId` |
| locale | `packages/locales/src/{en,id}/projects.ts` (`ticket.*`) | Teks |
| test | `apps/backend/test/unit/service-ticket.service.test.ts`, `invoice-billing.service.test.ts` | Tiket garansi tidak bisa ditagih; tagih dua kali ditolak |
| tambahan (dikerjakan 29/11) | migrasi `20261128184746_erp0191_ticket_billing`, `ticket/container.ts`, `ticket/index.ts`, `ticket/errors/ticket.errors.ts` (`TicketNotBillableError`), `sale/services/ticket-billing.service.ts` (baru: `billingOf`, `assertBillable`), `sale/errors/ticket-billing.errors.ts` (baru) + `invoice.errors.ts`, `sale/constants/di.ts`, `sale/container.ts`, repository + interface faktur/SPH (`findLiveByTicket`), `sale/contracts/invoice.contract.ts` + `quotation.contract.ts` (`ticketId`), `sale/controllers/invoice.controller.ts` (`GET /sales/invoices/by-ticket/:ticketId`), web-admin `lib/invoice-api.ts`, `lib/quotation-api.ts`, `components/sales/invoice-form.tsx`, `components/sales/quotation-form.tsx`, `routes/_authed/sales/invoices/new.tsx`, `routes/_authed/sales/quotes/new.tsx`, locale `api.ts`, `locale-dead-keys.test.ts`, seeder `ticket-demo.seeder.ts`, test `quotation.service.test.ts`, `test-app.ts`, `dashboard-aggregates.test.ts`, `docs/database/module-ownership.md`, `role-permission.md` | Arah tautan: `ticket_id` di dokumen `sale` (void/batal membebaskan tiket); tombol hanya untuk yang bisa membuka tiket **dan** membuat faktur/SPH, saat ini hanya Pemilik; hak `service_ticket:read` untuk Keuangan/Sales perlu keputusan Oki/pemilik |

- **Skema/migrasi:** Ya (kolom tautan tiket); `docs.dbml` dulu, logical
  reference + kontrak di modul `ticket`.
- **UAT:**
  1. Tiket di luar garansi, selesaikan dengan biaya Rp 350.000 → tombol Buat
     faktur → form faktur terisi pelanggan dan baris biaya servis.
  2. Setelah faktur dibuat, tombol berubah jadi tautan ke faktur itu.
  3. Tiket dalam garansi → tombol tidak tampil.
- **Bergantung pada:** B-42, B-30.

**Progres:** ✅ Selesai: PR #189 (ERP-0191), UAT [`uat/B-31.md`](uat/B-31.md) Valid semua.

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/B-31.md`](uat/B-31.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #189

**Prompt AI (salin):**

```text
Kerjakan B-31 Tiket berbayar bisa ditagih.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian B-31 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: docs/database/docs.dbml, sale.invoices, sale.quotations, apps/backend/drizzle/schemas/sale.schema.ts, apps/backend/src/app/ticket/services/exported-ticket.service.ts, ticket/constants/di.ts, apps/backend/src/app/sale/services/invoice.service.ts, quotation.service.ts, apps/web-admin/src/routes/_authed/tickets/$ticketId.tsx, packages/locales/src/{en,id}/projects.ts, ticket.*.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/service-ticket.service.test.ts, invoice-billing.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri B-31 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/B-31.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### B-35 Notifikasi tugas proyek ke teknisi (Tinggi, alur lengkap 7)

- **Seharusnya:**
  - Teknisi diberi notifikasi saat **tugas proyek** ditugaskan kepadanya dan
    saat tenggat dekat (seperti tugas SDM), muncul di portal karyawan dan
    Perlu Tindakan (B-35, N8-3).
- **Sekarang:**
  - `project/services/project.service.ts:408-421` `addTask`/`updateTask` tanpa
    notifikasi; tugas SDM sudah memanggil `notify` dengan `hr.task_assigned`
    (`human-resource/services/task.service.ts:42-55`). Kode template di
    `drizzle/schemas/notification.schema.ts:44-56`.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `apps/backend/drizzle/schemas/notification.schema.ts` | Kode `project.task_assigned`, `project.task_due` + alias |
| backend | `apps/backend/database/seeders/seed/notification-templates.seeder.ts` | Template baru |
| backend | `apps/backend/src/app/project/services/project.service.ts`, `project/container.ts` | Panggil `ExportedNotificationService.notify` saat penugasan berubah |
| backend | `apps/backend/src/app/project/queues/task-due.queue.ts` (baru), `task-due.worker.ts` (baru) | Pengingat tenggat (pola `license-due.queue.ts`; butuh `SCHEDULER_ENABLED`) |
| locale | `packages/locales/src/{en,id}/notifications.ts` | Teks notifikasi |
| test | `apps/backend/test/unit/project.service.test.ts`, `notification.producers.test.ts` | Penugasan memicu notifikasi; tanpa perubahan petugas tidak |

- **Skema/migrasi:** Tidak bila kode template hanya konstanta (CHECK di
  `notification.schema.ts` baris 109/157/161 dicek saat desain).
- **UAT:**
  1. Tugaskan tugas proyek ke Teknisi → lonceng/portal karyawan menampilkan
     "Tugas baru: {judul}".
  2. Tugas dengan tenggat besok → pengingat muncul.
- **Bergantung pada:** P7-7 (scheduler aktif) — sudah selesai.

**Progres:** ✅ Selesai (ERP-0243, branch `feat/erp-0243-b35-notifikasi-tugas`); [`uat/B-35.md`](uat/B-35.md) Valid semua, tanpa temuan.

Yang dibangun: kode `project.task_assigned` dan `project.task_due` (konstanta + alias, tanpa migrasi) dan templatnya di seeder; `ProjectService` memberi tahu petugas saat tugas ditambah atau petugasnya berganti (tidak saat mengubah judul/tanggal, tidak saat menugaskan diri sendiri); `remindDueTasks` + antrean `project-task-due` (`queues/task-due.queue.ts`, `task-due.worker.ts`, bawaan 07:00 WIB, `SCHEDULER_PROJECT_TASK_DUE_CRON`) untuk tugas terbuka bertenggat besok di proyek aktif; teks en/id dan `notification-text.ts` di admin dan portal karyawan. Perlu Tindakan (N8-3) belum ada sebagai halaman; notifikasi tampil di lonceng dan halaman Notifikasi.

- [x] Gate 1/2: tanpa tabel/kolom; kode template hanya konstanta (kolom `code` tanpa CHECK), tanpa migrasi
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder template diperbarui dan dijalankan dua kali (inserted 2, lalu 0)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/B-35.md`](uat/B-35.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

**Prompt AI (salin):**

```text
Kerjakan B-35 Notifikasi tugas proyek ke teknisi.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian B-35 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: apps/backend/drizzle/schemas/notification.schema.ts, apps/backend/database/seeders/seed/notification-templates.seeder.ts, apps/backend/src/app/project/services/project.service.ts, project/container.ts, apps/backend/src/app/project/queues/task-due.queue.ts, task-due.worker.ts, packages/locales/src/{en,id}/notifications.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/project.service.test.ts, notification.producers.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri B-35 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/B-35.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### B-36 Tombol konfirmasi tiket di portal pelanggan (Tinggi, alur lengkap 10)

- **Seharusnya:**
  - Tiket **Selesai (resolved)** di portal menampilkan tombol **Konfirmasi
    selesai**; setelah diklik tiket **Ditutup** (B-36, FU10).
- **Sekarang:**
  - Backend ada: `customer/controllers/portal.controller.ts:312-314`
    (`POST /customers/portal/v1/tickets/:id/confirm`). Portal belum memetakan:
    `web-customer-portal/src/services/portal/erp-routes.ts:57-61`; halaman
    `pages/support/[id].astro:26,100` hanya teks "This ticket is resolved".
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| portal | `apps/web-customer-portal/src/services/portal/erp-routes.ts` | `confirmTicket: ${PORTAL}/tickets/:id/confirm` |
| portal | `apps/web-customer-portal/src/api/portal.ts`, `apps/web-customer-portal/src/services/portal/demo.ts` | Metode `confirmTicket` (sumber ERP + demo) |
| portal | `apps/web-customer-portal/src/actions/index.ts` | Action konfirmasi + flash |
| portal | `apps/web-customer-portal/src/pages/support/[id].astro` | Tombol + konfirmasi; teks Indonesia |
| test | `apps/web-customer-portal/src/services/portal/erp-source.test.ts` | Panggilan POST ke rute benar |
| tambahan (dikerjakan 29/11) | `apps/web-customer-portal/src/features/support/ConfirmTicket.astro` (baru), `features/support/SupportDesktop.astro` (slot `confirm` untuk tampilan desktop), seeder `apps/backend/database/seeders/seed/ticket-confirm-demo.seeder.ts` + `index.ts` | Form action + dialog konfirmasi, redirect 303; teks mengikuti cookie bahasa portal (en bawaan, id bila dipilih) |

- **Skema/migrasi:** Tidak.
- **UAT:**
  1. Staf menyelesaikan tiket → pelanggan membuka tiket di portal → tombol
     Konfirmasi selesai.
  2. Klik → status Ditutup di portal dan di web-admin.
- **Bergantung pada:** —.

**Progres:** ✅ Selesai: PR #191 (ERP-0193), UAT [`uat/B-36.md`](uat/B-36.md) Valid semua.

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/B-36.md`](uat/B-36.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #191

**Prompt AI (salin):**

```text
Kerjakan B-36 Tombol konfirmasi tiket di portal pelanggan.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian B-36 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: apps/web-customer-portal/src/services/portal/erp-routes.ts, apps/web-customer-portal/src/api/portal.ts, apps/web-customer-portal/src/services/portal/demo.ts, apps/web-customer-portal/src/actions/index.ts, apps/web-customer-portal/src/pages/support/[id].astro.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/web-customer-portal/src/services/portal/erp-source.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri B-36 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/B-36.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### B-38 Portal pelanggan dan website: pesanan online (Tinggi, PP-1–PP-8, T21, T25)

Butuh rancangan dulu (Gate 1 + Gate 2 per bagian). Rencana port:
`docs/plan/port-portal-onto-main.md`; kode lama di cabang
`feat/erp-0069-portal-session` (di-port, tidak digabung).

- **Seharusnya:**
  - Urutan PP-8: (1) **P2 + P7** akun portal (satu jenis akun, Google, PP-3)
    dan modul `website` (schema ke-21, ADR baru); (2) **P3** keranjang → draf
    SPH (PP-1, PP-2), pemegang Bilal (PP-4), terima/revisi SPH → SO, faktur
    termin tampil dengan tombol Bayar dan tautan gateway otomatis (PP-5),
    ketersediaan stok tampil (PP-6); (3) **P5** unduh dokumen + notifikasi;
    (4) **P4** lacak pesanan.
  - Data perusahaan dari portal = permintaan yang diperiksa Penjualan (PP-7).
- **Sekarang:**
  - Portal: `web-customer-portal/src/services/portal/erp-routes.ts:22-23`
    menyatakan belum ada rute backend untuk pesanan, SPH, faktur, bayar;
    halaman `pages/orders/`, `pages/quotations/`, `pages/payments/` masih data
    demo (`services/portal/demo.ts`). Website: `apps/web-landing/src/pages/cart.astro`,
    `checkout.astro` belum tersambung.
  - Login portal masih email + kata sandi (`customer/services/portal-auth.service.ts`).
- **File yang diubah (garis besar per bagian):**

| Lapisan | Path | Perubahan |
|---|---|---|
| docs | `docs/database/docs.dbml`, `AGENTS.md`, `docs/database/module-ownership.md`, `docs/architecture/decisions/` (ADR baru) | Schema `website` (P7) dan tabel keranjang/wishlist di `customer` |
| skema | `apps/backend/drizzle/schemas/website.schema.ts` (baru), `customer.schema.ts` | Tabel P7 / keranjang (dicek saat desain) |
| backend | `apps/backend/src/app/website/` (baru: `container.ts`, `controllers/`, `services/`, `repositories/`, `contracts/`) | Modul website + mount di `src/index.ts` dan `src/app/app.ts` |
| backend | `apps/backend/src/app/customer/controllers/portal.controller.ts`, `customer/services/portal.service.ts`, `portal-auth.service.ts` | Rute portal pesanan/SPH/faktur/bayar; login Google (K13) |
| backend | `apps/backend/src/app/sale/services/quotation.service.ts` (+ kontrak ekspor `sale`) | Buat draf SPH dari keranjang; terima/minta revisi dari portal |
| backend | `apps/backend/src/app/payment/` (Oki, kontrak ekspor) | Tautan gateway per faktur dari portal (PP-5) |
| portal | `apps/web-customer-portal/src/services/portal/erp-routes.ts`, `src/api/portal.ts`, `src/actions/index.ts`, `src/pages/orders/*`, `src/pages/quotations/*`, `src/pages/payments/*`, `src/pages/documents.astro`, `src/pages/track.astro` | Ganti demo dengan ERP |
| website | `apps/web-landing/src/pages/cart.astro`, `checkout.astro`, `track.astro` | Keranjang dan checkout ke ERP |
| web-admin | `apps/web-admin/src/routes/_authed/integrations/website-catalog/index.tsx` dan rute editor website (baru) | Editor modul website; pengaturan petugas bawaan (PP-4) |
| locale | `packages/locales/src/{en,id}/sales.ts`, `crm.ts`, `integrations.ts` | Teks web-admin |
| test | `apps/backend/test/unit/portal-data.test.ts`, `portal-account.test.ts`, `quotation.service.test.ts`; `apps/web-customer-portal/src/services/portal/erp-source.test.ts` | Per bagian |

- **Skema/migrasi:** Ya (schema `website` baru, tabel keranjang/wishlist,
  kemungkinan kolom sumber pesanan online di `sale.quotations`); `docs.dbml`
  dulu dan ADR baru.
- **UAT (ringkas, rinci per bagian saat desain):**
  1. Pelanggan masuk portal dengan Google → isi keranjang (1 barang berharga +
     1 "harga menyusul") → checkout → muncul draf SPH di Perlu Tindakan Bilal.
  2. Bilal melengkapi harga, mengajukan; Agus MD menyetujui; kirim → pelanggan
     melihat SPH di portal dan klik Terima → SO terbentuk.
  3. Bella menerbitkan faktur termin → faktur tampil di portal dengan tombol
     Bayar → bayar di gateway → faktur Lunas, kuitansi bisa diunduh.
  4. Lacak pesanan menunjukkan tahap sesuai status SO.
- **Bergantung pada:** B-37 (PDF SO/kuitansi untuk P5), B-46 (notifikasi),
  K13/B-24 (login Google), C1/B-22 (status SO otomatis untuk P4), Oki
  (payment, gateway).

**Progres:** ⬜ Belum

- [ ] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [ ] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` (parity dan dead-key lulus) + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10): template `automation.business_event`, run kedua 0 baris
- [ ] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [ ] UAT [`uat/B-38.md`](uat/B-38.md) Valid semua, perbaikan tertutup
- [ ] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

---

**Prompt AI (salin):**

```text
Kerjakan B-38 Portal pelanggan dan website: pesanan online.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian B-38 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: docs/database/docs.dbml, AGENTS.md, docs/database/module-ownership.md, docs/architecture/decisions/, apps/backend/drizzle/schemas/website.schema.ts, customer.schema.ts, apps/backend/src/app/website/, container.ts, controllers/, services/, repositories/, contracts/.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/portal-data.test.ts, portal-account.test.ts, quotation.service.test.ts, apps/web-customer-portal/src/services/portal/erp-source.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri B-38 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/B-38.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

## Langkah 8: SDM

### B-45 Penempatan Kantor/Lapangan, Freelance, dan tarif (Tinggi, KL-1–KL-12)

- **Seharusnya:**
  - Data karyawan: **Penempatan Kantor/Lapangan** (dua pilihan, KL-1, KL-11),
    jenis kepegawaian **Freelance** (KL-3), **tarif freelance harian atau
    borongan** per orang (KL-4).
  - Freelance tanpa kuota cuti dan tanpa gaji bulanan; rekap **hari kerja sah**
    = check-in lokasi diterima + laporan harian hari itu (KL-4).
  - Karyawan kantor dengan tugas proyek bekerja cara lapangan hari itu tanpa
    mengubah penempatan (KL-7); pilihan petugas tugas proyek = semua karyawan
    aktif + label, isian **jam mulai lapangan** opsional (KL-9, tampilan 6.4).
  - Pembayaran upah freelance oleh Bella (M09-18, Oki); menu portal (PK-10, Oki).
- **Sekarang:**
  - `employment_type` CHECK tanpa `freelance`
    (`drizzle/schemas/human-resource.schema.ts:165-166`,
    `packages/common/src/hr/employment.ts`); `work_type` = onsite/remote/hybrid
    (`docs.dbml` HR employees), bukan penempatan; tidak ada kolom tarif.
  - Check-in lokasi di `project/services/site-attendance.service.ts:119-155`;
    `project.tasks` tanpa jam mulai lapangan.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| docs | `docs/database/docs.dbml` (`human_resource.employees`, `project.tasks`) | `placement` (`office`/`field`), `employment_type` + `freelance`, `freelance_rate_type` (`daily`/`lump_sum`), `freelance_daily_rate bigint`; `project.tasks.field_start_time` (nama final saat desain) |
| skema | `apps/backend/drizzle/schemas/human-resource.schema.ts`, `project.schema.ts` | Sama |
| shared | `packages/common/src/hr/employment.ts` | `EMPLOYMENT_TYPES` + `freelance`; `PLACEMENTS` |
| backend | `apps/backend/src/app/human-resource/contracts/hr.contract.ts`, `services/employee.service.ts`, `services/leave.service.ts` | Isian baru; freelance tidak punya kuota cuti/lembur |
| backend | `apps/backend/src/app/human-resource/services/freelance-pay.service.ts` (baru) + controller (baru) | Rekap hari kerja sah per periode (data check-in lewat kontrak `project`, laporan harian dari B-44) |
| backend | `apps/backend/src/app/project/services/project.service.ts`, `contracts/project.contract.ts` | Jam mulai lapangan di tugas; petugas = karyawan aktif |
| backend | `apps/backend/src/app/human-resource/services/salary.service.ts` | Freelance dilewati di rekap gaji bulanan |
| web-admin | `apps/web-admin/src/components/hr/employee-create-dialog.tsx`, `employee-edit-form.tsx` | Isian penempatan, jenis, tarif |
| web-admin | `apps/web-admin/src/components/projects/project-tasks-card.tsx` | Label penempatan/jenis; jam mulai lapangan |
| web-admin | `apps/web-admin/src/routes/_authed/hr/freelance-pay/index.tsx` (baru), `apps/web-admin/src/lib/hr-api.ts`, `nav-config.ts` | Rekap upah freelance (tombol bayar milik Oki, M09-18) |
| locale | `packages/locales/src/{en,id}/hr.ts`, `projects.ts`, `nav.ts` | Teks |
| test | `apps/backend/test/unit/hr-records.service.test.ts`, `site-attendance.service.test.ts`, `freelance-pay.service.test.ts` (baru) | Freelance tanpa kuota; rekap hari sah |
| tambahan (dikerjakan 29/11) | HR `errors/hr.errors.ts`, `contracts/hr-records.contract.ts`, `contracts/employee.repository.interface.ts`, `repositories/employee.repository.ts`, `services/exported-employee.service.ts`, `services/employee.mappers.ts`, `controllers/freelance-pay.controller.ts`, `constants/di.ts`, `container.ts`, `index.ts`; project `site-attendance` repository + port, `project-lookup.service.ts`, `project.repository.interface.ts`; web-admin `components/hr/placement-fields.tsx`, detail/list karyawan, `lib/project-api.ts`, `lib/hr-records-api.ts`, `components/sidebar/nav-config.ts`, `build-crumbs.ts`; seeder `freelance-demo.seeder.ts`; test `project.service.test.ts` | Nama final: `placement`, `freelance_rate_type`, `freelance_daily_rate`, `field_start_time`; perbaikan B-45-F1 (PATCH karyawan mereset isian berdefault); syarat laporan harian di hari sah menunggu B-44 (B-45-F2) |

- **Skema/migrasi:** Ya: `human_resource.employees` (penempatan, freelance,
  tarif), `project.tasks` (jam mulai lapangan); `docs.dbml` dulu.
- **UAT:**
  1. Ubah karyawan → pilih Penempatan Lapangan, simpan, tampil di detail.
  2. Karyawan baru jenis Freelance, tarif harian Rp 200.000 → tidak muncul di
     rekap gaji; tidak bisa mengajukan cuti.
  3. Freelance check-in di lokasi 3 hari + laporan harian 2 hari → rekap upah
     menunjukkan 2 hari sah × Rp 200.000.
  4. Tugas proyek: pilihan petugas memuat karyawan kantor dengan label "Kantor".
- **Bergantung pada:** B-44 (laporan harian untuk hari sah), P7-4 (hak
  Pekerja Lepas, Oki), M09-18 dan PK-10 (Oki).

**Progres:** ✅ Selesai (#199)

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/B-45.md`](uat/B-45.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #199

**Prompt AI (salin):**

```text
Kerjakan B-45 Penempatan Kantor/Lapangan, Freelance, dan tarif.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian B-45 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: docs/database/docs.dbml, human_resource.employees, project.tasks, apps/backend/drizzle/schemas/human-resource.schema.ts, project.schema.ts, packages/common/src/hr/employment.ts, apps/backend/src/app/human-resource/contracts/hr.contract.ts, services/employee.service.ts, services/leave.service.ts, apps/backend/src/app/human-resource/services/freelance-pay.service.ts, apps/backend/src/app/project/services/project.service.ts, contracts/project.contract.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/hr-records.service.test.ts, site-attendance.service.test.ts, freelance-pay.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri B-45 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/B-45.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### B-39 Gaji memakai absensi dan pengaturan potongan (Tinggi, KF-H1, KF-H2, PG-1–PG-6)

- **Seharusnya:**
  - Pengaturan → Gaji (Aqim): aktif/tidak per potongan, toleransi terlambat
    (menit), nominal per keterlambatan, jenis cuti tidak dibayar (PG-1, PG-4).
  - Potongan per hari = gaji pokok ÷ hari kerja bulan itu dari jadwal (PG-2);
    dipotong alpa, izin tanpa gaji, terlambat, pro-rata masuk/keluar (PG-3).
  - Hari tugas lapangan: check-in pertama di kantor/lokasi = hadir; terlambat
    tidak dihitung kecuali ada jam mulai lapangan (PG-6, KL-8, KL-9).
  - **Upah lembur dihitung** dari jam lembur yang disetujui (KF-H2); potongan
    tampil per baris di rekap dan slip, bisa diubah SDM sebelum disetujui
    (PG-5).
- **Sekarang:**
  - `human-resource/services/salary.service.ts:182` mengisi
    `overtimePay: 0, deductions: 0`; `payroll-calculation.service.ts:38-55`
    hanya PPh 21/BPJS. `human_resource.employee_salary_records` hanya kolom
    `deductions` tunggal; `leave_types` tanpa penanda tidak dibayar.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| docs | `docs/database/docs.dbml` (`human_resource.employee_salary_records`, `leave_types`, `settings`) | Kolom rincian potongan (`absence_deduction`, `unpaid_leave_deduction`, `late_deduction`, `prorate_deduction`, `field_days`) + `overtime_hours`; `leave_types.is_paid`; kunci pengaturan potongan di `settings` (key-value) |
| skema | `apps/backend/drizzle/schemas/human-resource.schema.ts` | Sama |
| backend | `apps/backend/src/app/human-resource/services/payroll-deduction.service.ts` (baru) | Hitung hari kerja (jadwal), alpa, izin tanpa gaji, terlambat, pro-rata, hari lapangan |
| backend | `apps/backend/src/app/human-resource/services/salary.service.ts`, `payroll-calculation.service.ts` | Pakai hasil potongan + upah lembur (tarif lembur dari pengaturan, dicek saat desain) |
| backend | `apps/backend/src/app/human-resource/contracts/payroll-settings.contract.ts`, `controllers/payroll-settings.controller.ts`, `repositories/hr-settings.repository.ts` | Isian pengaturan potongan |
| backend | `apps/backend/src/app/project/services/site-attendance.service.ts` (kontrak ekspor) | Check-in lokasi per karyawan per hari untuk hari lapangan |
| backend | `apps/backend/src/app/human-resource/services/payslip.service.ts`, `apps/web-admin/src/components/hr/payslip-document.tsx` | Baris potongan di slip |
| web-admin | `apps/web-admin/src/routes/_authed/settings/payroll/index.tsx` | Bagian Potongan |
| web-admin | `apps/web-admin/src/routes/_authed/hr/payroll/index.tsx`, `apps/web-admin/src/components/hr/employee-salary-cards.tsx` | Kolom potongan, hari lapangan, lembur |
| locale | `packages/locales/src/{en,id}/hr.ts`, `settings.ts` | Teks |
| test | `apps/backend/test/unit/payroll-deduction.service.test.ts` (baru), `hr-salary-period.service.test.ts`, `hr-payslip.service.test.ts`, `payroll-statutory.test.ts` | Contoh angka PG-2; hari lapangan tanpa jam mulai tidak terlambat; lembur |
| dikerjakan 29/11 | `utils/payroll-deduction.ts`, `leave.repository.ts`, `task-salary.repository.ts`, `hr-records.contract.ts`, `controllers/salary.controller.ts`, `routes/_authed/hr/payroll/index.tsx`, `components/sidebar/nav-config.ts`, `test/unit/hr-records.service.test.ts`, seeder `payroll-attendance-demo.seeder.ts` | Rincian potongan + jumlah hari di rekap; `deductions` tetap total; tombol **Hitung dari absensi**; pengaturan potongan untuk `payroll:approve` (Pemilik) atau admin aplikasi; hari lapangan dari kontrak B-45 (`site-attendance.service.ts` tidak diubah) |

- **Skema/migrasi:** Ya: rincian potongan di `employee_salary_records`,
  `leave_types.is_paid`; pengaturan di `settings` (data, bukan kolom);
  `docs.dbml` dulu.
- **UAT:**
  1. Pengaturan → Gaji: aktifkan potongan alpa dan terlambat (toleransi 15
     menit, Rp 25.000/kejadian), simpan.
  2. Karyawan gaji Rp 4.400.000, 22 hari kerja, 1 alpa, 2 kali terlambat 20
     menit → rekap: potongan alpa Rp 200.000, terlambat Rp 50.000.
  3. Lembur 3 jam disetujui → upah lembur terisi di rekap.
  4. Hari check-in di lokasi proyek tanpa jam mulai lapangan → tidak terlambat.
- **Bergantung pada:** B-45 (hari lapangan, freelance dikecualikan).

**Progres:** ✅ Selesai (#211; putaran browser 30/11, B-39-F1 diperbaiki)

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/B-39.md`](uat/B-39.md) Valid semua, perbaikan tertutup (tampilan browser dicek pengguna)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #211

**Prompt AI (salin):**

```text
Kerjakan B-39 Gaji memakai absensi dan pengaturan potongan.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian B-39 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: docs/database/docs.dbml, human_resource.employee_salary_records, apps/backend/drizzle/schemas/human-resource.schema.ts, apps/backend/src/app/human-resource/services/payroll-deduction.service.ts, apps/backend/src/app/human-resource/services/salary.service.ts, payroll-calculation.service.ts, apps/backend/src/app/human-resource/contracts/payroll-settings.contract.ts, controllers/payroll-settings.controller.ts, repositories/hr-settings.repository.ts, apps/backend/src/app/project/services/site-attendance.service.ts, apps/backend/src/app/human-resource/services/payslip.service.ts, apps/web-admin/src/components/hr/payslip-document.tsx.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/payroll-deduction.service.test.ts, hr-salary-period.service.test.ts, hr-payslip.service.test.ts, payroll-statutory.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri B-39 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/B-39.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### B-44 Laporan kerja karyawan (Tinggi, LK-1–LK-7)

- **Seharusnya:**
  - Laporan harian wajib semua karyawan (termasuk freelance yang ditugaskan)
    di portal karyawan: pekerjaan, proyek/tugas, jam, foto, kendala, rencana
    besok (LK-1, LK-2).
  - Pengingat sore; hari tanpa laporan tercatat; boleh menyusul maks. 2 hari
    (LK-3).
  - Laporan mingguan/bulanan otomatis + ringkasan karyawan (LK-4); penilaian
    Aqim skor 1–5 per aspek + komentar (LK-5, LK-6); PDF per karyawan (LK-7).
- **Sekarang:**
  - `project.daily_reports`, `kpi_definitions`, `kpi_evaluations` hanya target
    di `docs.dbml` (baris 4886, 4942, 4968); tidak ada di Drizzle
    (`drizzle/schemas/project.schema.ts:11` hanya menyebut di komentar).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| docs | `docs/database/docs.dbml` | Pemilik tabel diputuskan saat grill (`human_resource` laporan kerja karyawan, atau `project.daily_reports` + tabel baru); tabel laporan periodik dan penilaian |
| skema | `apps/backend/drizzle/schemas/human-resource.schema.ts` atau `project.schema.ts` | Tabel laporan harian, ringkasan periode, penilaian |
| backend | `apps/backend/src/app/human-resource/services/work-report.service.ts` (baru), `repositories/work-report.repository.ts` (baru), `controllers/work-report.controller.ts` (baru), `contracts/work-report.contract.ts` (baru) | CRUD harian (batas susulan 2 hari), rangkuman otomatis, penilaian Aqim, PDF |
| backend | `apps/backend/src/app/human-resource/controllers/employee-portal.controller.ts`, `services/employee-portal.service.ts` | Rute portal karyawan untuk laporan saya |
| backend | `apps/backend/src/app/human-resource/queues/work-report-reminder.queue.ts` (baru) + worker | Pengingat sore + event n8n (B-46) |
| web-employee (Oki, PR bersama) | `apps/web-employee/src/routes/_authed.reports.tsx` (baru), `apps/web-employee/src/lib/portal-api.ts` | Layar isi laporan |
| web-admin | `apps/web-admin/src/routes/_authed/hr/work-reports/index.tsx` (baru), `apps/web-admin/src/components/hr/work-report-document.tsx` (baru), `lib/hr-api.ts`, `nav-config.ts` | Rekap, penilaian, PDF |
| locale | `packages/locales/src/{en,id}/hr.ts`, `employee.ts`, `notifications.ts` | Teks |
| test | `apps/backend/test/unit/work-report.service.test.ts` (baru); `apps/web-employee/test/unit/` | Susulan > 2 hari ditolak; rangkuman; hanya Aqim menilai |
| tambahan (dikerjakan 29/11) | HR `utils/work-report.ts`, `errors/hr.errors.ts`, `constants/di.ts`, `container.ts`, `index.ts`, `queues/work-report-reminder.worker.ts`, `services/freelance-pay.service.ts`, employee repository + port; `src/index.ts`, `config.loader.ts` + `config.schema.ts`, `.env.example`; project `project.repository(.interface).ts`, `project-lookup.service.ts` (`tasksDoneBy`); `notification.schema.ts` + seeder templat; web-employee `lib/work-report.ts`, nav, crumbs, `notification-text.ts`; web-admin `lib/hr-records-api.ts` (bukan `hr-api.ts`), `routes/_authed/hr/work-reports/$employeeId.print.tsx`, nav, `build-crumbs.ts`, `notification-text.ts`, halaman rekap upah freelance; locale `nav`, `api` + locale guards; seeder `work-report-demo.seeder.ts`; `module-ownership.md`, `role-permission.md` | Pemilik tabel diputuskan `human_resource` (`work_reports`, `work_report_photos`, `work_report_reviews`); `project.daily_reports` tetap target terpisah; `employee-portal.service.ts` tidak diubah (rute portal memanggil `WorkReportService`); event n8n pengingat masuk B-46; PDF lewat halaman cetak; temuan UAT B-44-F1 s.d. F3 |

- **Skema/migrasi:** Ya (tabel baru); `docs.dbml` dulu.
- **UAT:**
  1. Karyawan mengisi laporan harian di portal (dengan foto) → tampil "Sudah
     diisi pukul ..." .
  2. Hari kemarin belum diisi → tanda kuning, bisa diisi; 3 hari lalu → ditolak.
  3. Akhir minggu → laporan mingguan otomatis; Aqim memberi skor 1–5 dan
     komentar; unduh PDF per karyawan.
- **Bergantung pada:** B-45 (freelance), Oki (layar `web-employee`), P7-7
  (scheduler).

**Progres:** ✅ Selesai (#199)

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/B-44.md`](uat/B-44.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #199

**Prompt AI (salin):**

```text
Kerjakan B-44 Laporan kerja karyawan.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian B-44 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: docs/database/docs.dbml, apps/backend/drizzle/schemas/human-resource.schema.ts, project.schema.ts, apps/backend/src/app/human-resource/services/work-report.service.ts, repositories/work-report.repository.ts, controllers/work-report.controller.ts, contracts/work-report.contract.ts, apps/backend/src/app/human-resource/controllers/employee-portal.controller.ts, services/employee-portal.service.ts, apps/backend/src/app/human-resource/queues/work-report-reminder.queue.ts, apps/web-employee/src/routes/_authed.reports.tsx, apps/web-employee/src/lib/portal-api.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/work-report.service.test.ts, apps/web-employee/test/unit/ (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri B-44 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/B-44.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M12-14-D Form ubah karyawan tidak menimpa role (Tinggi, KF-R2, bagian Dafrin)

- **Seharusnya:**
  - Menyimpan form Ubah Karyawan **tidak menghapus** role tambahan anggota;
    pengaturan beberapa role dilakukan di halaman Pengguna (M12-14, Oki).
- **Sekarang:**
  - `components/hr/employee-edit-form.tsx:95-109` dropdown satu role dan
    `updateMemberRole(..., [effectiveRole])` mengganti seluruh set role;
    `hiddenRoles` (`:103`) ikut hilang.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| web-admin | `apps/web-admin/src/components/hr/employee-edit-form.tsx` | Role tampil baca saja + tautan ke halaman Pengguna, atau simpan dengan mempertahankan role lain (keputusan bersama Oki) |
| locale | `packages/locales/src/{en,id}/hr.ts` | Teks tautan |
| test | `apps/web-admin/test/unit/` (helper gabung role bila dibuat) | Role lain tetap |
| dikerjakan 29/11 | — | Tercakup ERP-0180 (#198, Oki): form karyawan memakai dialog multi-role yang sama dengan halaman Pengguna, peran lain tetap saat disimpan. Versi "baca saja + tautan" di PR #206 dibatalkan saat sinkron dengan `main` 30/11; PR #206 tinggal dokumen |

- **Skema/migrasi:** Tidak.
- **UAT:**
  1. Anggota dengan dua role → ubah data karyawannya → simpan → kedua role
     tetap di halaman Pengguna.
- **Bergantung pada:** M12-14 (Oki, halaman Pengguna multi-role).

**Progres:** ✅ Selesai (tercakup #198; langkah 8 `uat/M12-14.md` Valid di browser 30/11; langkah 6, 9, 10 milik M12-14 Oki)

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10) (tidak ada seeder baru; Bilal sudah punya 4 role + baris karyawan)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/M12-14.md`](uat/M12-14.md) Valid semua, perbaikan tertutup (langkah 7–11)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #198

---

**Prompt AI (salin):**

```text
Kerjakan M12-14-D Form ubah karyawan tidak menimpa role.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian M12-14-D (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: apps/web-admin/src/components/hr/employee-edit-form.tsx, packages/locales/src/{en,id}/hr.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/web-admin/test/unit/ (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M12-14-D terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M12-14-D.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

## Langkah 8: Proyek, integrasi, lintas modul

### B-48 Biaya perjalanan di proyek (Tinggi, BP-1–BP-6)

- **Seharusnya:**
  - Kategori biaya proyek baru **makan/konsumsi** dan **tiket perjalanan**;
    transport dirinci bensin/tol/parkir (BP-5).
  - **Uang makan harian** dihitung dari check-in lokasi sah (dalam/luar kota,
    nominal di Pengaturan → Perjalanan milik Oki) (BP-2).
  - Detail proyek → Biaya: per kategori dan **per orang** (tampilan BP).
  - Kasbon, pertanggungjawaban, klaim, batas: Oki (M09-19).
- **Sekarang:**
  - `COST_CATEGORIES` = material, transport, accommodation, subcontract, other
    (`drizzle/schemas/project.schema.ts:90-96`, CHECK `:381`); `project.costs`
    tanpa kolom orang/rincian transport (`docs.dbml` baris 4437-4466).
    Tampilan di `components/projects/project-costs-card.tsx`.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| docs | `docs/database/docs.dbml` (`project.costs`) | Kategori `meal`, `travel_ticket`; `transport_kind` (`fuel`/`toll`/`parking`/`other`); `employee_id` logical ref ke `human_resource.employees` |
| skema | `apps/backend/drizzle/schemas/project.schema.ts` | Sama |
| backend | `apps/backend/src/app/project/contracts/project.contract.ts`, `services/project.service.ts`, `repositories/project.repository.ts` | Validasi kategori/rincian; ringkasan per orang |
| backend | `apps/backend/src/app/project/services/meal-allowance.service.ts` (baru) | Hitung uang makan dari `site_attendances` sah × nominal pengaturan (sumber pengaturan dari Oki, dicek saat desain) |
| web-admin | `apps/web-admin/src/components/projects/project-costs-card.tsx`, `apps/web-admin/src/lib/project-api.ts` | Kategori baru, rincian transport, tabel per orang, uang makan |
| locale | `packages/locales/src/{en,id}/projects.ts` | Teks kategori |
| test | `apps/backend/test/unit/project.service.test.ts`, `meal-allowance.service.test.ts` (baru) | Hari lapangan sah → uang makan; out_of_range tidak dihitung |
| dikerjakan 03/12 (tahap 2, ERP-0261) | `docs/database/docs.dbml` + `drizzle/schemas/project.schema.ts` (`site_attendances.meal_zone`, `MEAL_ZONES`), migrasi `20261203153209_erp0261_site_attendance_meal_zone`, `project/services/meal-allowance.service.ts` (baru), `site-attendance.contract.ts` (zona wajib saat check-in, body koreksi), `site-attendance.repository.ts` + interface (`mealDays`, `setMealZone`), `project.service.ts` (`costs.mealAllowance`), `project.controller.ts` (`PATCH /projects/:id/site-attendance/:childId/meal-zone`, hak `project:read_cost` + `project:assign`), `project-response.contract.ts`, `constants/di.ts`, `container.ts`, web-employee `_authed.projects.$projectId.tsx` + `lib/project-api.ts`, web-admin `components/projects/project-meal-allowance-card.tsx` (baru), `lib/project-api.ts`, `routes/_authed/projects/$projectId/index.tsx`, `components/hr/site-visit-list.tsx`, locale `employee.ts` + `projects.ts` en/id, seeder `freelance-demo.seeder.ts` + `meal-zone-demo.seeder.ts` (baru), test `meal-allowance.service.test.ts` (baru), `site-attendance.service.test.ts`, `dashboard-aggregates.test.ts` | Keputusan grill 03/12: zona dipilih per hari saat check-in (wajib), koreksi Pemilik/PM; check-in lama belum ditandai = tidak dihitung; hanya hitungan tampilan (tanpa jurnal, di luar total biaya); freelance ikut; dua proyek sehari = dua uang makan |
| dikerjakan 30/11 (tahap 1) | `human-resource/services/exported-employee.service.ts` (`names`), `repositories/employee.repository.ts` (`listByIds`), `project/errors/project.errors.ts`, `packages/locales/src/{en,id}/api.ts`, `locale-dead-keys.test.ts` | Kategori makan/tiket, rincian transport, orang per biaya, ringkasan per kategori/orang. **Belum:** `meal-allowance.service.ts` dan uang makan harian (menunggu M09-19 Oki: nominal dalam/luar kota) |

- **Skema/migrasi:** Ya: `project.costs` (kategori, rincian, orang);
  `docs.dbml` dulu.
- **UAT:**
  1. Catat biaya proyek kategori Makan dan Tiket perjalanan → tersimpan dan
     tampil per kategori.
  2. Biaya transport memilih rincian Tol.
  3. Teknisi check-in sah 3 hari luar kota → uang makan 3 × nominal luar kota
     tampil di biaya per orang.
- **Bergantung pada:** B-45, M09-19 (Oki, pengaturan dan kasbon).

**Progres:** ✅ Selesai (#211: tahap 1 dari #209; tahap 2 uang makan ERP-0261 di-merge #275 04/12, UAT Valid semua)

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/B-48.md`](uat/B-48.md) Valid semua, perbaikan tertutup (03/12)
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #211

**Prompt AI (salin):**

```text
Kerjakan B-48 Biaya perjalanan di proyek.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian B-48 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: docs/database/docs.dbml, project.costs, apps/backend/drizzle/schemas/project.schema.ts, apps/backend/src/app/project/contracts/project.contract.ts, services/project.service.ts, repositories/project.repository.ts, apps/backend/src/app/project/services/meal-allowance.service.ts, apps/web-admin/src/components/projects/project-costs-card.tsx, apps/web-admin/src/lib/project-api.ts, packages/locales/src/{en,id}/projects.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/project.service.test.ts, meal-allowance.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri B-48 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/B-48.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### B-46 n8n dan WhatsApp dijalankan sungguhan (Tinggi, N8-1–N8-10)

- **Seharusnya:**
  - Penerima di workflow mengikuti role baru; nomor WA staf dari profil
    pengguna (N8-4).
  - Event baru: dokumen menunggu persetujuan, pesanan online masuk, SO
    terkirim/selesai, pengingat laporan harian (N8-6).
  - Halaman **Pengaturan → Notifikasi WhatsApp** (Pemilik): sakelar per pesan
    pelanggan/pemasok, bawaan mati; status sakelar ikut di setiap event (N8-5).
  - Teks pesan dikelola di n8n (N8-9); WAHA nomor perusahaan; asisten AI aktif
    (N8-7). Server n8n: Oki (X-14).
- **Sekarang:**
  - 13 topik di `automation/contracts/outbox.contract.ts:11-31`; tidak ada
    pengaturan sakelar (tidak ada tabel `automation.settings`); workflow
    `docs/integrations/n8n/erp-event-router.workflow.json` memakai role lama.
    Nomor telepon pengguna ada di `auth.users.phone`
    (`drizzle/schemas/auth.schema.ts:61-63`).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| docs | `docs/database/docs.dbml` (`automation`) | `automation.settings` (key-value, pola `sale.settings`) untuk sakelar |
| skema | `apps/backend/drizzle/schemas/automation.schema.ts` | Sama |
| backend | `apps/backend/src/app/automation/contracts/outbox.contract.ts` | Topik baru: `approval.pending`, `online_order.created`, `sales_order.delivered`, `sales_order.completed`, `work_report.reminder` (nama final saat desain) |
| backend | `apps/backend/src/app/automation/services/outbox.service.ts` | Sertakan `customerNotifications` (status sakelar) di payload |
| backend | `apps/backend/src/app/automation/services/notification-settings.service.ts` (baru), `controllers/notification-settings.controller.ts` (baru), `repositories/` | GET/PUT sakelar (hanya Pemilik) |
| backend | Penerbit event: `procurement`, `sale`, `inventory`, `human-resource` services (P7-3 titik persetujuan), `sale/services/sales-order.service.ts`, `human-resource` pengingat laporan (B-44) | Publish event baru |
| web-admin | `apps/web-admin/src/routes/_authed/settings/whatsapp-notifications/index.tsx` (baru), `apps/web-admin/src/lib/automation-api.ts`, `nav-config.ts` | Halaman sakelar |
| web-admin | `apps/web-admin/src/routes/_authed/integrations/webhooks/index.tsx` | Topik baru terlihat dan bisa dikirim ulang |
| web-admin | `apps/web-admin/src/components/profile/profile-edit-form.tsx` | Nomor WA staf (bila belum bisa diubah; bersama Oki) |
| integrasi | `docs/integrations/n8n/erp-event-router.workflow.json`, `docs/integrations/n8n/build-workflow.ts`, `docs/integrations/n8n/samples.ts`, `send-test-event.ts` | Penerima role baru, cek sakelar dari payload, teks dari `teks-pesan-wa-pelanggan.md` |
| locale | `packages/locales/src/{en,id}/settings.ts`, `integrations.ts`, `nav.ts` | Teks |
| test | `apps/backend/test/unit/outbox.service.test.ts`, `sales-invoice-events.test.ts`, `whatsapp-assistant.test.ts` | Payload membawa sakelar; topik baru |
| docs | `docs/integrations/n8n/guide-workflows.id.md`, `docs/integrations/whatsapp/waha-n8n-setup.id.md` | Penerima dan sakelar |

- **Skema/migrasi:** Ya: `automation.settings` (atau pengaturan di schema
  lain, dicek saat desain); `docs.dbml` dulu.
- **UAT:**
  1. Pengaturan → Notifikasi WhatsApp: semua sakelar mati bawaan; hidupkan "SPH
     terkirim" → simpan.
  2. Kirim SPH → event `quotation.sent` di Integrasi → Webhook memuat status
     sakelar; WA tim uji menerima pesan.
  3. Ajukan PO → Aqim menerima WA "menunggu persetujuan".
  4. Sakelar mati → pelanggan tidak menerima pesan, staf tetap.
- **Bergantung pada:** P7-3 (titik persetujuan), B-38 (pesanan online), B-44
  (pengingat), Oki (server n8n, X-14), Aqim (nomor WA, penyedia AI).

**Progres:** ⬜ Belum

- [ ] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [ ] Kode + test sesuai "File yang diubah"
- [ ] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [ ] Seeder diperbarui dan dijalankan dua kali (A-10)
- [ ] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [ ] UAT [`uat/B-46.md`](uat/B-46.md) Valid semua, perbaikan tertutup
- [ ] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

**Prompt AI (salin):**

```text
Kerjakan B-46 n8n dan WhatsApp dijalankan sungguhan.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian B-46 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: docs/database/docs.dbml, apps/backend/drizzle/schemas/automation.schema.ts, apps/backend/src/app/automation/contracts/outbox.contract.ts, apps/backend/src/app/automation/services/outbox.service.ts, apps/backend/src/app/automation/services/notification-settings.service.ts, controllers/notification-settings.controller.ts, repositories/, sale/services/sales-order.service.ts, apps/web-admin/src/routes/_authed/settings/whatsapp-notifications/index.tsx, apps/web-admin/src/lib/automation-api.ts, nav-config.ts, apps/web-admin/src/routes/_authed/integrations/webhooks/index.tsx.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: send-test-event.ts, apps/backend/test/unit/outbox.service.test.ts, sales-invoice-events.test.ts, whatsapp-assistant.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri B-46 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/B-46.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### M12-16-D Ekspor daftar utama modul Dafrin (Tinggi, KF-R5, bagian pemilik modul)

- **Seharusnya:**
  - Ekspor CSV/XLSX untuk daftar utama yang punya izin `export` tetapi belum
    punya endpoint, dengan audit ekspor (M12-16; pola dan audit dari Oki,
    P7-1). Bagian Dafrin: pelanggan, faktur/piutang, karyawan.
- **Sekarang:**
  - Ekspor hanya di beberapa laporan keuangan
    (`finance/controllers/finance-operations.controller.ts:421,441,460`) dan
    `management-pack.xlsx` (`finance/controllers/cost-report.controller.ts:102`).
    `exceljs` sudah dependensi backend.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `apps/backend/src/app/customer/controllers/customer.controller.ts` (+ service) | `GET /customers/export.xlsx` (hak `customer:export`, dicek di `erp-permissions.ts`) |
| backend | `apps/backend/src/app/sale/controllers/invoice.controller.ts` (+ service) | Ekspor faktur/piutang |
| backend | `apps/backend/src/app/human-resource/controllers/employee.controller.ts` (+ service) | Ekspor karyawan (data sensitif sesuai hak) |
| web-admin | `apps/web-admin/src/routes/_authed/crm/customers/index.tsx`, `sales/invoices/index.tsx`, `hr/employees/index.tsx`, `apps/web-admin/src/lib/download.ts` | Tombol Ekspor |
| test | `apps/backend/test/authorization/permission-matrix.test.ts`, unit per modul | Hak export; audit tercatat |
| dikerjakan 29/11 | `apps/backend/src/shared/export/`, `*/utils/*-export-columns.ts`, `apps/web-admin/src/components/export-list-button.tsx`, `components/finance/invoice-list.tsx`, `components/hr/employee-list.tsx`, `test/unit/list-export.test.ts` | URL mengikuti daftar (`/customers/people/export`, `/sales/invoices/export`, `/human-resources/employees/export`), XLSX dengan filter daftar; helper bersama dan audit wajib `export.performed`; tombol di komponen daftar; ekspor karyawan tanpa NIK/NPWP/BPJS |

- **Skema/migrasi:** Tidak.
- **UAT:**
  1. Daftar pelanggan → Ekspor → file XLSX berisi kolom yang tampil.
  2. Pengguna tanpa hak export tidak melihat tombol; Log Audit mencatat ekspor.
- **Bergantung pada:** pola ekspor + audit Oki (M12-16, P7-1).

**Progres:** ✅ Selesai (#207)

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul" (tanpa skema; `validate-dbml` OK)
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10) (tidak perlu data baru)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/M12-16-D.md`](uat/M12-16-D.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #207

**Prompt AI (salin):**

```text
Kerjakan M12-16-D Ekspor daftar utama modul Dafrin.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian M12-16-D (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: apps/backend/src/app/customer/controllers/customer.controller.ts, apps/backend/src/app/sale/controllers/invoice.controller.ts, apps/backend/src/app/human-resource/controllers/employee.controller.ts, apps/web-admin/src/routes/_authed/crm/customers/index.tsx, sales/invoices/index.tsx, hr/employees/index.tsx, apps/web-admin/src/lib/download.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/authorization/permission-matrix.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri M12-16-D terpenuhi; buat docs/adjustment/5-pengerjaan/uat/M12-16-D.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### L-12-D Templat impor data awal modul Dafrin (Tinggi, NM-1, NM-2)

- **Seharusnya:**
  - Impor Excel **semua-atau-tidak** dengan templat: pelanggan + pemasok,
    barang + stok awal (lewat penyesuaian yang disetujui Aqim), karyawan (tanpa
    login sampai diundang). Daftar kesalahan per baris (NM-1, NM-2, L-12).
- **Sekarang:**
  - Pola impor sudah ada di HR: `human-resource/controllers/attendance.controller.ts:47-52`
    dan `salary.controller.ts:52-57` (`/template`, `/import`), utilitas
    `human-resource/utils/import-file.ts`, `human-resource/utils/spreadsheet.ts`;
    dialog `components/hr/import-dialog.tsx`.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend (bersama) | `apps/backend/src/shared/import/` (baru) | Pindahkan `import-file.ts` + `spreadsheet.ts` jadi utilitas bersama (K11) |
| backend | `apps/backend/src/app/customer/`, `supplier/`, `product/` + `inventory/`, `human-resource/` (controller + service per modul) | `GET .../import/template`, `POST .../import` dalam satu transaksi; stok awal membuat penyesuaian draf |
| web-admin | `apps/web-admin/src/components/import-dialog.tsx` (baru, dari `components/hr/import-dialog.tsx`) + tombol di daftar pelanggan, pemasok, barang, karyawan | Unggah, daftar kesalahan per baris |
| locale | `packages/locales/src/{en,id}/common.ts` dan namespace modul | Teks |
| test | `apps/backend/test/unit/customer.service.test.ts`, `supplier.service.test.ts`, `product.service.test.ts`, `hr-records.service.test.ts` | Satu baris salah → tidak ada yang tersimpan |
| dikerjakan 30/11 | `apps/backend/src/shared/import/` (pindahan HR + `rowIssues`), `customer/`, `supplier/`, `product/` (impor barang), `inventory/` (stok awal = penyesuaian draf, kontrak `productsBySku`/`warehousesByCode`), `human-resource/` (impor tanpa login + `POST /employees/:id/invite`), migrasi `erp0216_unique_tax_id`, web `components/import-dialog.tsx`, `components/opening-import-button.tsx`, `lib/import-api.ts`, `components/hr/employee-invite-section.tsx`, `test/unit/opening-data-import.test.ts` | Keputusan 30/11: perusahaan pelanggan saja (orang punya login), NPWP unik (pelanggan + pemasok), karyawan tanpa login lalu diundang, hak impor = `create` per modul (`product:import` untuk barang); satu file stok awal = satu gudang |

- **Skema/migrasi:** Tidak.
- **UAT:**
  1. Unduh templat pelanggan, isi 10 baris (1 NPWP ganda) → unggah → ditolak,
     daftar menyebut baris yang salah, tidak ada pelanggan tersimpan.
  2. Perbaiki → unggah → 10 pelanggan tersimpan.
  3. Impor stok awal → muncul penyesuaian draf menunggu persetujuan Aqim.
- **Bergantung pada:** P7-6 (pesan per baris), PH-ADJ (stok awal).

**Progres:** ✅ Selesai (#219)

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/L-12-D.md`](uat/L-12-D.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #219

---

**Prompt AI (salin):**

```text
Kerjakan L-12-D Templat impor data awal modul Dafrin.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian L-12-D (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: apps/backend/src/shared/import/, apps/backend/src/app/customer/, supplier/, product/, inventory/, human-resource/, apps/web-admin/src/components/import-dialog.tsx, components/hr/import-dialog.tsx, packages/locales/src/{en,id}/common.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/customer.service.test.ts, supplier.service.test.ts, product.service.test.ts, hr-records.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri L-12-D terpenuhi; buat docs/adjustment/5-pengerjaan/uat/L-12-D.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

## Sedang (diminta masuk peta)

### B-14 Masa perpanjangan lisensi dan kode aplikasi (Sedang, T-2, T-3)

- **Seharusnya:**
  - Masa perpanjangan dihitung **tahun/bulan kalender** (tidak kurang 1 hari
    lewat 29 Februari) (T-2).
  - Kunci/aktivasi pindah ke kontrak baru **saat periode baru mulai**, bukan
    saat perpanjangan diaktifkan lebih awal (T-2).
  - Kode/sumber aplikasi **dikunci** setelah aplikasi punya kontrak atau kunci
    API (T-3).
- **Sekarang:**
  - `project/utils/license.ts:35-44` `renewalPeriod` memakai jumlah hari
    periode lama (`periodDays`), bukan kalender.
  - `project/services/licensing.service.ts:273-316` `activateDraft` langsung
    menandai kontrak lama `renewed` dan memindah kunci; `updateApplication`
    (`:127-136`) mengizinkan kode berubah kapan saja.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `apps/backend/src/app/project/utils/license.ts` | Periode kalender (tambah tahun/bulan sesuai `billingCycle`) |
| backend | `apps/backend/src/app/project/services/licensing.service.ts`, `queues/license-due.worker.ts` | Pindah kunci saat `startDate` tiba (job harian); kunci kode aplikasi yang sudah dipakai |
| backend | `apps/backend/src/app/project/errors/licensing.errors.ts` | Error kode aplikasi terkunci |
| web-admin | `apps/web-admin/src/routes/_authed/subscription/applications/index.tsx`, `apps/web-admin/src/routes/_authed/subscription/$contractId/index.tsx` | Isian kode terkunci; info "kunci pindah pada {tanggal}" |
| locale | `packages/locales/src/{en,id}/licensing.ts`, `api.ts` | Teks |
| test | `apps/backend/test/unit/licensing.service.test.ts`, `license-api.service.test.ts` | 2028-02-29 → 2029-02-28; perpanjangan dini tidak memindah kunci sebelum mulai |
| tambahan (dikerjakan 29/11) | `project/repositories/licensing.repository.ts` (`applicationsInUse`, `listStartedRenewals`), `project/contracts/licensing.contract.ts`, `project/services/license-api.service.ts` (komentar), web-admin `lib/license-api.ts`, seeder `license-demo.seeder.ts` + `seeders/index.ts` | `license-due.worker.ts` tidak diubah: job harian sudah memanggil pemeriksaan yang sama (`activatePaidRenewals` kini juga memindah perpanjangan yang sudah mulai); sumber aplikasi ikut dikunci bersama kode |

- **Skema/migrasi:** Tidak.
- **UAT:**
  1. Kontrak 1 Mar 2027–29 Feb 2028 → Perpanjang → periode 1 Mar 2028–28 Feb
     2029.
  2. Perpanjangan dibayar lebih awal → pelanggan tetap aktif di kontrak lama
     sampai periode baru mulai.
  3. Aplikasi yang sudah punya kontrak → kode tidak bisa diubah.
- **Bergantung pada:** —.

**Progres:** ✅ Selesai: PR #195 (ERP-0197), UAT [`uat/B-14.md`](uat/B-14.md) Valid semua.

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/B-14.md`](uat/B-14.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #195

**Prompt AI (salin):**

```text
Kerjakan B-14 Masa perpanjangan lisensi dan kode aplikasi.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian B-14 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: apps/backend/src/app/project/utils/license.ts, apps/backend/src/app/project/services/licensing.service.ts, queues/license-due.worker.ts, apps/backend/src/app/project/errors/licensing.errors.ts, apps/web-admin/src/routes/_authed/subscription/applications/index.tsx, apps/web-admin/src/routes/_authed/subscription/$contractId/index.tsx, packages/locales/src/{en,id}/licensing.ts, api.ts.
Jangan menjelajah folder lain, jangan refactor di luar tugas. Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Bila skema berubah: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
Tambahkan data seeder untuk fitur ini (A-10) dan teks bantuan menu/tabel/form (RF-28–RF-34, A-11).
Test: apps/backend/test/unit/licensing.service.test.ts, license-api.service.test.ts (jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri B-14 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/B-14.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### L-18 Dokumentasi API: request body dan response body per endpoint (Tinggi untuk endpoint eksternal, bersama, NM-8, T32)

> **Dokumen yang ikut diperbarui (A-14):** `docs/architecture/api-conventions.md` (cara mendokumentasikan request/response dengan `requestBodyDoc`/`responseDoc`).

- **Seharusnya:**
  - Dokumen OpenAPI di `/docs` memuat **request body** (skema zod yang sama dengan validasi) dan **response body** (amplop `ok`/`okPaginated`/`errorEnvelope` + bentuk `data`) untuk setiap endpoint.
  - Didahulukan **endpoint eksternal** yang diserahkan di T32 ("dokumentasi endpoint dan callback"): `/webhooks/{xendit,singapay,whatsapp}`, `/projects/api/v1/licenses`, `/projects/public/v1`, `/products/public/v1/catalog`, `/sales/public/v1/render/quotations`, `/documents/public/v1/shares`, `/customers/portal/v1`, lalu endpoint baru portal pesanan (B-38) dan investor (M11-7).
  - Endpoint internal web-admin menyusul bertahap: setiap tugas yang menyentuh controller ikut melengkapi request/response-nya.
  - `docs/architecture/api/licensing.yaml` diganti tautan ke dokumen OpenAPI yang dibuat dari kode (tidak ada dua sumber).
- **Sekarang:**
  - `@elysia/openapi` dipasang di `apps/backend/src/app/app.ts:77` (`path: '/docs'`), tetapi isinya terutama skema Better Auth.
  - Helper `requestBodyDoc` (`apps/backend/src/http/openapi.ts:29`) baru dipakai di `app/customer/controllers/portal.controller.ts`; dari 95 controller **tidak ada yang mendeklarasikan skema response**, jadi dokumen API belum punya response body.
  - `apps/api-docs/` di komputer lokal hanya berisi `dist/` dan `node_modules/` (tidak ada di repo).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend (bersama) | `apps/backend/src/http/openapi.ts` | Tambah helper `responseDoc(dataSchema, { paginated? })` yang membungkus skema `data` dengan amplop dari `src/http/response.ts`; dokumentasikan `errorEnvelope` sekali |
| backend (bersama) | `apps/backend/src/http/response.ts` | Ekspor skema zod amplop (tanpa mengubah perilaku) |
| backend | `apps/backend/src/app/webhook/controllers/webhook.controller.ts`, `apps/backend/src/app/project/controllers/public-website.controller.ts`, `apps/backend/src/app/product/controllers/public-catalog.controller.ts`, `apps/backend/src/app/sale/controllers/quotation-render.controller.ts`, `apps/backend/src/app/document/controllers/document.controller.ts`, `apps/backend/src/app/customer/controllers/portal.controller.ts`, `apps/backend/src/app/project/controllers/license-api.controller.ts` | Pasang `requestBodyDoc` + `responseDoc` di setiap rute eksternal |
| backend | `apps/backend/src/app/app.ts` | Gabungkan dokumen modul ke `/docs` (bukan hanya Better Auth); judul, versi, server |
| docs | `docs/architecture/api/licensing.yaml` | Dihapus, diganti tautan ke `/docs` |
| test | `apps/backend/test/unit/openapi-docs.test.ts` (baru) | Memastikan setiap rute eksternal punya request (bila ada body) dan response di dokumen OpenAPI |
| tambahan (dikerjakan 29/11) | kontrak `project/contracts/license-api.contract.ts`, `product/contracts/product-listing.contract.ts`, `document/contracts/document.contract.ts`, `customer/contracts/portal-response.contract.ts` (baru); controller render `sale/controllers/invoice-render.controller.ts`, `human-resource/controllers/payslip.controller.ts`, `employee-document.controller.ts` | Skema respons di `contracts/` modul pemilik, dikunci ke tipe hasil service lewat `AssertDoc<DocFits<…>>`; helper tambahan `rawResponseDoc`, `queryDoc`, `renderDoc`, `securityDoc`; 50 operasi eksternal (termasuk render faktur, slip gaji, perjanjian kerja) |

- **Skema/migrasi:** tidak.
- **Test:** `apps/backend/test/unit/openapi-docs.test.ts` (baru).
- **UAT:**
  - Buka `/docs`: setiap endpoint eksternal menampilkan contoh request body dan response body (sukses dan galat).
  - Contoh response `/projects/api/v1/licenses` sama dengan respons nyata.
  - Rute tanpa body tidak menampilkan request body palsu.
- **Bergantung pada:** P7-6 (amplop galat dengan kunci terjemahan dan semua kesalahan validasi), agar response galat yang didokumentasikan sudah final.

**Progres:** ✅ Selesai (#201)

- [x] Gate 1/2 dijalankan, atau dicatat "tidak menyentuh skema/modul"
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan RF-28–RF-34
- [x] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml` bila skema)
- [x] UAT [`uat/L-18.md`](uat/L-18.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [x] PR di-merge ke `main`: #201

**Prompt AI (salin):**

```text
Kerjakan L-18 Dokumentasi API: request body dan response body per endpoint.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian L-18 (Seharusnya, File yang diubah, Test, UAT).
Buka hanya file ini: apps/backend/src/http/openapi.ts, apps/backend/src/http/response.ts, apps/backend/src/app/app.ts, controller eksternal yang disebut di tabel.
Mulai dari endpoint eksternal; jangan mengubah perilaku endpoint, hanya dokumentasinya.
Ikuti AGENTS.md dan 5-pengerjaan/README.md.
Test: apps/backend/test/unit/openapi-docs.test.ts (baru; jalankan hanya ini saat iterasi).
Selesai bila semua butir UAT di entri L-18 terpenuhi; buat docs/adjustment/5-pengerjaan/uat/L-18.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

---

## Langkah 12: Serah terima

### NM-8a Panduan pengguna: kerangka situs dan Buku 0 "Mulai di sini" (Langkah 12, NM-8)

> **2026-12-04 (ERP-0263):** `apps/user-guide` dihapus seluruhnya atas keputusan Dafrin. Entri NM-8a–8f di bawah adalah riwayat; isinya ada di git (terakhir di `main` `d2e8590d`).

> **Dokumen yang ikut diperbarui (A-14):** `docs/adjustment/3-rancangan/rancangan-serah-terima.md` (NM-8: alat dan bentuk panduan), `docs/user-guide/README.md`, `docs/architecture/runbook.md`.

- **Seharusnya:**
  - Panduan pengguna disusun **per peran (POV)**, satu buku per peran, ditambah buku "Alur lengkap" untuk pelatihan (NM-7, NM-8).
  - Bentuknya **situs dokumentasi** `apps/user-guide` (Astro + Starlight), tampilan Bahasa Indonesia, pencarian bawaan, langkah memakai format UAT (menu, isian, klik, harus terlihat). **Tanpa ekspor PDF** (diputuskan 2026-12-02).
  - Tahap ini: kerangka 10 buku dan **Buku 0 "Mulai di sini"** lengkap dengan tangkapan layar asli. Buku per peran menyusul sebagai NM-8b dan seterusnya, mulai dari modul yang layarnya sudah stabil (modul Dafrin dulu, lalu modul Oki dengan tinjauan Oki).
- **Sekarang:** panduan hanya satu file Markdown `docs/user-guide/finance-accounting-guide.md` (Keuangan & Pajak, 27/11); belum ada panduan per peran.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| app baru | `apps/user-guide/package.json`, `astro.config.mjs`, `tsconfig.json`, `.gitignore`, `src/content.config.ts` | Situs Starlight, bahasa `id`, menu samping per buku (port 4323) |
| konten | `apps/user-guide/src/content/docs/index.mdx`, `mulai/*.mdx` (7 halaman), `<buku>/index.mdx` (9 buku) | Beranda, Buku 0, rencana bab buku lain |
| konten | `apps/user-guide/src/assets/mulai/*.png` | Tangkapan layar dari web-admin dan portal karyawan (akun seeder) |
| terjemahan | `apps/user-guide/src/content/i18n/id.json` | Teks pencarian (Pagefind) berbahasa Indonesia |
| root | `package.json` (`dev:guide`), `bun.lock` | Skrip dan dependensi |

- **Skema/migrasi:** tidak.
- **Test:** `bun run build` dan `bun run check` di `apps/user-guide`.
- **UAT:**
  1. Situs terbuka dengan teks tampilan Bahasa Indonesia dan kartu 10 buku.
  2. Buku 0 berisi 7 halaman dengan langkah bernomor dan tangkapan layar.
  3. Pencarian "kata sandi" menampilkan hasil dengan teks Indonesia.
  4. Buku lain menampilkan "Sedang disusun" dan rencana bab.
- **Bergantung pada:** —

**Progres:** ✅ Selesai (ERP-0247, branch `feat/user-guide-starlight`); [`uat/NM-8a.md`](uat/NM-8a.md) Valid semua, dua temuan (NM-8a-F1 teks pencarian, NM-8a-F2 format menu) ditutup.

- [x] Gate 1/2: tidak menyentuh skema/modul (situs dokumentasi terpisah)
- [x] Kode + test sesuai "File yang diubah"
- [x] Locale: situs panduan sendiri berbahasa Indonesia; locale aplikasi tidak berubah
- [x] Seeder: tidak perlu (akun uji seeder untuk tangkapan layar)
- [x] Cek otomatis hijau (`astro build`, `astro check`)
- [x] UAT [`uat/NM-8a.md`](uat/NM-8a.md) Valid semua, perbaikan tertutup
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

**Prompt AI (salin) untuk buku berikutnya (NM-8b dan seterusnya):**

```text
Kerjakan NM-8<huruf> buku panduan <nama buku> di apps/user-guide.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian NM-8a (bentuk panduan) dan rencana bab di apps/user-guide/src/content/docs/<folder>/index.mdx.
Buka hanya: apps/user-guide/src/content/docs/<folder>/, apps/user-guide/src/assets/<folder>/, locale id aplikasi (packages/locales/src/id/<ns>.ts) untuk nama layar yang tepat, dan file UAT modulnya di docs/adjustment/5-pengerjaan/uat/.
Tulis dalam Bahasa Indonesia; satu halaman per bab; langkah memakai <Steps>; nama menu, isian, dan tombol persis seperti di locale id; tangkapan layar diambil dengan Playwright memakai akun seeder (tanpa tombol pengembang).
Jangan mengubah kode aplikasi. Cek: bun run build dan bun run check di apps/user-guide.
Buat docs/adjustment/5-pengerjaan/uat/NM-8<huruf>.md dari templat uat-pengerjaan.md.
Laporkan hanya: halaman yang ditulis dan hasil cek.
```

### NM-8b Buku panduan Portal karyawan (Langkah 12, NM-8)

- **Seharusnya:** buku Portal karyawan di `apps/user-guide` menjelaskan setiap menu portal untuk karyawan kantor, teknisi lapangan, dan freelancer, dengan nama layar persis seperti locale `id` dan tangkapan layar asli (bentuk dan prompt: NM-8a).
- **Sekarang:** halaman buku hanya berisi rencana bab (NM-8a).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| konten | `apps/user-guide/src/content/docs/portal-karyawan/*.mdx` | Gambaran umum + 9 bab: Beranda, Absensi kantor, Check-in di lokasi proyek, Laporan harian, Jadwal cuti dan lembur, Tugas dan proyek, Kasbon dan klaim perjalanan, Slip gaji dan rekap upah, Berkas tanda tangan dan profil |
| konten | `apps/user-guide/src/assets/portal-karyawan/*.png` | 18 tangkapan layar (akun `fahri_seed`, `bilal_seed`, `ade_seed`, termasuk tampilan ponsel) |

- **Skema/migrasi:** tidak.
- **Test:** `bun run build` dan `bun run check` di `apps/user-guide`; pemeriksaan tautan di `dist/`.
- **UAT:**
  1. Menu samping buku menampilkan gambaran umum + 9 bab.
  2. Isi cocok dengan layar portal (label, aturan menu, batas).
  3. Semua gambar tampil dan tautan antarhalaman terbuka.
  4. Pencarian "kasbon" menemukan buku ini.
- **Bergantung pada:** NM-8a.

**Progres:** ✅ Selesai (ERP-0248, branch `feat/user-guide-portal-karyawan`); [`uat/NM-8b.md`](uat/NM-8b.md) Valid semua. Empat temuan pada layar portal (label "Selfie" di tab Bukti, kolom "Tahap" di tabel kunjungan, lencana "Tandai semua dibaca" per baris dan halaman Notifikasi tanpa tautan, tindakan tanpa pesan berhasil) dicatat di UAT untuk Oki; kode portal tidak diubah di sini.

- [x] Gate 1/2: tidak menyentuh skema/modul (konten panduan saja)
- [x] Konten sesuai "File yang diubah"
- [x] Locale aplikasi tidak berubah
- [x] Seeder: tidak perlu (akun dan data demo seeder)
- [x] Cek otomatis hijau (`astro build`, `astro check`)
- [x] UAT [`uat/NM-8b.md`](uat/NM-8b.md) Valid semua
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

Prompt AI: pakai prompt di entri NM-8a dengan `<folder>` = `portal-karyawan`.

### NM-8c Buku panduan Pengadaan & Gudang (Langkah 12, NM-8)

- **Seharusnya:** buku Pengadaan & Gudang di `apps/user-guide` menjelaskan alur pembelian (PR → PO → BPB → retur), stok, penyesuaian, gudang, dan peminjaman aset untuk pengadaan, gudang, manajer operasional, dan Pemilik, dengan label persis locale `id`, aturan persetujuan per peran, dan tangkapan layar asli (bentuk dan prompt: NM-8a).
- **Sekarang:** halaman buku hanya berisi rencana bab (NM-8a).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| konten | `apps/user-guide/src/content/docs/pengadaan-gudang/*.mdx` | Gambaran umum + 9 bab: Pemasok, Permintaan pembelian, Purchase order (cetak, template syarat), Penerimaan barang, Retur pembelian, Stok (masuk/keluar, pergerakan, nilai), Penyesuaian stok, Gudang, Peminjaman aset |
| konten | `apps/user-guide/src/assets/pengadaan-gudang/*.png` | 20 tangkapan layar (akun `aqim_seed`) |

- **Skema/migrasi:** tidak.
- **Test:** `bun run build` dan `bun run check` di `apps/user-guide`; pemeriksaan tautan di `dist/`.
- **UAT:**
  1. Menu samping buku menampilkan gambaran umum + 9 bab.
  2. Isi cocok dengan layar, hak per peran, dan aturan persetujuan.
  3. Semua gambar tampil, tautan terbuka, placeholder template tampil sebagai teks.
  4. Pencarian "retur" menemukan buku ini.
- **Bergantung pada:** NM-8a; PH-PINJAM (#251) untuk bab peminjaman.

**Progres:** ✅ Selesai (ERP-0249, branch `feat/user-guide-pengadaan-gudang`); [`uat/NM-8c.md`](uat/NM-8c.md) Valid semua. Temuan pada layar aplikasi dicatat di UAT: tombol **Pinjamkan** di daftar peminjaman tampil untuk semua baris "Diminta" (server menolak selain Pemilik), formulir peminjaman masih memakai Id pengguna/pelanggan mentah dan kode dokumen identitas, catatan perpanjangan berbahasa Inggris; toast retur memakai teks PO; penamaan menu vs judul halaman berbeda; remah roti ID mentah.

- [x] Gate 1/2: tidak menyentuh skema/modul (konten panduan saja)
- [x] Konten sesuai "File yang diubah"
- [x] Locale aplikasi tidak berubah
- [x] Seeder: tidak perlu (data demo seeder; PR dan retur memakai formulir baru)
- [x] Cek otomatis hijau (`astro build`, `astro check`)
- [x] UAT [`uat/NM-8c.md`](uat/NM-8c.md) Valid semua
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

Prompt AI: pakai prompt di entri NM-8a dengan `<folder>` = `pengadaan-gudang`.

### NM-8d Buku panduan SDM (Langkah 12, NM-8)

- **Seharusnya:** buku SDM di `apps/user-guide` menjelaskan data karyawan dan undangan, jadwal, absensi (termasuk impor), cuti dan lembur, tugas dan laporan kerja (nilai Pemilik), kunjungan lokasi, penggajian (persetujuan Pemilik, slip gaji, draf otomatis, pengaturan), dan upah freelance, untuk SDM, Pemilik, dan Keuangan, dengan label persis locale `id` dan tangkapan layar asli (bentuk dan prompt: NM-8a).
- **Sekarang:** halaman buku hanya berisi rencana bab (NM-8a).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| konten | `apps/user-guide/src/content/docs/sdm/*.mdx` | Gambaran umum + 7 bab: Karyawan dan undangan, Jadwal dan absensi, Cuti dan lembur, Tugas dan laporan kerja, Kunjungan lokasi, Penggajian dan slip gaji, Rekap upah freelance |
| konten | `apps/user-guide/src/assets/sdm/*.png` | 14 tangkapan layar (akun `aqim_seed`) |

- **Skema/migrasi:** tidak.
- **Test:** `bun run build` dan `bun run check` di `apps/user-guide`; pemeriksaan tautan di `dist/`.
- **UAT:**
  1. Menu samping buku menampilkan gambaran umum + 7 bab.
  2. Isi cocok dengan layar, hak per peran, dan aturan persetujuan.
  3. Semua gambar tampil dan tautan terbuka.
  4. Pencarian "slip gaji" menemukan buku ini.
- **Bergantung pada:** NM-8a.

**Progres:** ✅ Selesai (ERP-0251, branch `feat/user-guide-sdm`); [`uat/NM-8d.md`](uat/NM-8d.md) Valid semua, tanpa temuan.

- [x] Gate 1/2: tidak menyentuh skema/modul (konten panduan saja)
- [x] Konten sesuai "File yang diubah"
- [x] Locale aplikasi tidak berubah
- [x] Seeder: tidak perlu (data demo seeder)
- [x] Cek otomatis hijau (`astro build`, `astro check`)
- [x] UAT [`uat/NM-8d.md`](uat/NM-8d.md) Valid semua
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

Prompt AI: pakai prompt di entri NM-8a dengan `<folder>` = `sdm`.

### NM-8e Buku panduan Penjualan & Admin kantor (Langkah 12, NM-8)

- **Seharusnya:** buku Penjualan & Admin kantor di `apps/user-guide` menjelaskan prospek, pelanggan (termasuk akses portal), penawaran (SPH), sales order, surat jalan, faktur dan pembayaran (termasuk potongan PPh 23, untuk Keuangan), retur penjualan, dan tiket servis, dengan label persis locale `id`, aturan persetujuan, dan tangkapan layar asli (bentuk dan prompt: NM-8a).
- **Sekarang:** halaman buku hanya berisi rencana bab (NM-8a).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| konten | `apps/user-guide/src/content/docs/penjualan/*.mdx` | Gambaran umum + 8 bab: Prospek, Pelanggan, Penawaran (SPH), Sales order, Surat jalan, Faktur dan pembayaran, Retur penjualan, Tiket servis |
| konten | `apps/user-guide/src/assets/penjualan/*.png` | 19 tangkapan layar (akun `aqim_seed`) |

- **Skema/migrasi:** tidak.
- **Test:** `bun run build` dan `bun run check` di `apps/user-guide`; pemeriksaan tautan di `dist/`.
- **UAT:**
  1. Menu samping buku menampilkan gambaran umum + 8 bab.
  2. Isi cocok dengan layar, hak per peran, dan aturan persetujuan.
  3. Semua gambar tampil dan tautan terbuka.
  4. Pencarian "PPh 23" menemukan bab Faktur dan pembayaran.
- **Bergantung pada:** NM-8a. Bab cetak SO/kuitansi (B-37) dan pesanan online (B-38) diperbarui saat tugas itu selesai.

**Progres:** ✅ Selesai (ERP-0252, branch `feat/user-guide-penjualan`); [`uat/NM-8e.md`](uat/NM-8e.md) Valid semua. Temuan kecil di layar dicatat di UAT: catatan riwayat status SO berbahasa Inggris, penamaan menu vs judul halaman (Faktur/Invoice, Kuitansi/Kwitansi), izin `sales_discount` belum dipakai.

- [x] Gate 1/2: tidak menyentuh skema/modul (konten panduan saja)
- [x] Konten sesuai "File yang diubah"
- [x] Locale aplikasi tidak berubah
- [x] Seeder: tidak perlu (data demo seeder)
- [x] Cek otomatis hijau (`astro build`, `astro check`)
- [x] UAT [`uat/NM-8e.md`](uat/NM-8e.md) Valid semua
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

Prompt AI: pakai prompt di entri NM-8a dengan `<folder>` = `penjualan`.

### NM-8f Buku panduan Proyek & Teknisi (Langkah 12, NM-8)

- **Seharusnya:** buku Proyek & Teknisi di `apps/user-guide` menjelaskan membuat proyek dari deal, tahapan dan tugas, bukti dan penutupan proyek, biaya proyek, BAST dan surat garansi, serta check-in teknisi di lokasi, untuk manajer proyek, teknisi, dan Pemilik, dengan label persis locale `id` dan tangkapan layar asli (bentuk dan prompt: NM-8a). Layar proyek milik modul Oki: minta Oki melirik di PR.
- **Sekarang:** halaman buku hanya berisi rencana bab (NM-8a).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| konten | `apps/user-guide/src/content/docs/proyek/*.mdx` | Gambaran umum + 6 bab |
| konten | `apps/user-guide/src/assets/proyek/*.png` | 8 tangkapan layar (akun `aqim_seed`) |
| konten | `apps/user-guide/src/content/docs/portal-pelanggan/index.mdx` | Catatan buku Portal pelanggan ditunda |

- **Skema/migrasi:** tidak.
- **Test:** `bun run build` dan `bun run check` di `apps/user-guide`; pemeriksaan tautan di `dist/`.
- **UAT:**
  1. Menu samping buku menampilkan gambaran umum + 6 bab.
  2. Isi cocok dengan layar, hak per peran, dan aturan.
  3. Semua gambar tampil dan tautan terbuka.
  4. Pencarian "BAST" menemukan buku ini.
- **Bergantung pada:** NM-8a.

**Progres:** ✅ Selesai (ERP-0253, branch `feat/user-guide-proyek`); [`uat/NM-8f.md`](uat/NM-8f.md) Valid semua. Temuan aplikasi dicatat di UAT: koordinat lokasi proyek dan radius check-in tidak bisa diatur dari layar (hanya seeder), tugas proyek tanpa isian tenggat (pengingat B-35 praktis tidak terkirim), teks kosong daftar Garansi; serta temuan portal pelanggan (tampilan Inggris, menu Coming soon, `PORTAL_URL` dev kosong, token reset hilang setelah isian ditolak). Buku Portal pelanggan ditunda sampai B-38 dan terjemahan portal (keputusan 2026-12-02).

- [x] Gate 1/2: tidak menyentuh skema/modul (konten panduan saja)
- [x] Konten sesuai "File yang diubah"
- [x] Locale aplikasi tidak berubah
- [x] Seeder: tidak perlu (data demo seeder)
- [x] Cek otomatis hijau (`astro build`, `astro check`)
- [x] UAT [`uat/NM-8f.md`](uat/NM-8f.md) Valid semua
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

Prompt AI: pakai prompt di entri NM-8a dengan `<folder>` = `proyek`.

---

## Dimajukan dari langkah 10 (2026-12-04)

### B-51 Rapikan menu sementara sebelum langkah 10 (Tinggi, RM4, KL)

- **Keputusan (Dafrin, 2026-12-04):** urutan B-51 → B-49 → menu per pekerjaan + tab → Perlu Tindakan; Teknisi dan Pekerja Lepas tidak memakai web-admin; daftar menu target dibuat dulu dan diperiksa.
- **Seharusnya:** tiap peran hanya melihat menu pekerjaannya; halaman "Segera hadir" tidak tampil; Teknisi dan Pekerja Lepas yang punya data karyawan diarahkan ke portal karyawan. Aturan B51-1 sampai B51-7 dan jumlah menu per peran: [`rancangan-menu-dasbor-dan-form.md` bagian 2.2b](../3-rancangan/rancangan-menu-dasbor-dan-form.md).
- **Sekarang:** menu disaring hanya dengan hak baca, jadi Templat (Segera hadir) tampil untuk semua, Anggaran proyek untuk semua yang bisa melihat proyek, Pengaturan › Dokumen untuk semua peran, Template Syarat dan SO/PO untuk Gudang, Kunci API untuk Penjualan; semua peran ERP lolos login web-admin (`apps/backend/src/providers/better-auth/ac/login-gate.ts` `isWebAdminAllowed`).
- **File yang diubah (dikerjakan 04/12):**

| Lapisan | Path | Perubahan |
|---|---|---|
| web-admin | `apps/web-admin/src/components/sidebar/nav-config.ts` | B51-1 Templat `menuHidden`; B51-2 Anggaran proyek butuh `project.read` + `project.read_cost`; B51-3 Pengaturan › Dokumen dan B51-6 Kunci API `ownerOnly`; B51-4 Template Syarat butuh `purchase_order.create`; B51-5 Sales order dan Pesanan Pembelian `menuHiddenForOnlyRoles: ['warehouse']` |
| web-admin | `apps/web-admin/src/components/sidebar/sidebar-item.ts`, `filter-nav.ts`, `main-sidebar.tsx` | Dua aturan "hanya menu" (`menuHidden`, `menuHiddenForOnlyRoles`) diterapkan `filterNav` saja, bukan penjaga rute: halaman tetap terbuka dari tautan di form; peran organisasi diteruskan ke filter |
| web-admin | `apps/web-admin/src/lib/employee-portal-only.ts`, `routes/_authed.tsx`, `routes/employee-portal.tsx` (baru), `routeTree.gen.ts`, `.env.example` (`VITE_EMPLOYEE_PORTAL_URL`) | B51-7: orang yang hanya Teknisi/Pekerja Lepas dan punya data karyawan (dicek lewat `GET /human-resources/me/context`) diarahkan ke halaman "Gunakan portal karyawan" |
| test | `apps/web-admin/test/unit/b51-menu.test.ts` (baru), `filter-nav.test.ts` | Aturan B51-1..7 dan jumlah menu tiap peran sesuai tabel 2.2b |
| locale | `packages/locales/src/{en,id}/auth.ts` | `employeePortal.*` |

- **Perubahan desain B51-7 (saat dikerjakan):** rencana awal menolak di gerbang login backend (`login-gate.ts`). Gerbang itu dipakai bersama portal karyawan (sesi yang sama, `sessionGuard` memeriksanya ulang tiap permintaan), jadi menolak Teknisi di sana akan menutup portal karyawan juga, dan backend tidak tahu permintaan datang dari aplikasi mana. Karena itu B51-7 dikerjakan di web-admin sebagai pengarahan; hak akses server tetap dari peran masing-masing.

- **Skema/migrasi:** tidak.
- **UAT (rencana):** menu tiap akun peran sesuai tabel 2.2b; Fahri dan Ade ditolak di web-admin dengan pesan portal karyawan, tetap bisa masuk portal karyawan; Agus (Manajer Proyek + Teknisi + Gudang) tetap masuk; `dafrin_seed` masuk dengan 9 menu.
- **Bergantung pada:** — (daftar menu target diperiksa: Q-B51-1 sampai Q-B51-4 dijawab Dafrin 04/12, semua sesuai usulan; Gudang memilih SO/PO dari form, Manajer Operasional tanpa Anggaran proyek).

**Prompt AI:**

```text
Kerjakan B-51 (rapikan menu sementara) di repo ims-erp. Baca dulu AGENTS.md,
docs/adjustment/5-pengerjaan/README.md, entri B-51 di peta-kode-dafrin.md, dan
rancangan-menu-dasbor-dan-form.md bagian 2.2b (aturan B51-1 sampai B51-7,
tabel jumlah menu per peran, jawaban Q-B51-1..4). Buka hanya file di tabel
"File yang diubah". Menu disaring di nav-config.ts/filter-nav.ts; hak akses
server tidak diubah kecuali gerbang login web-admin B51-7 (data karyawan
dicek lewat kontrak modul HR, bukan repository HR). Teks baru en + id.
Tulis uat/B-51.md (format UAT), uji per akun peran dengan Playwright,
perbarui backlog/features/progress/catatan-progres, regenerasi
role-permission.md bila rute/guard berubah, commit --no-verify, PR sebagai
RogexSan.
```

**Progres:** ✅ Selesai 04/12 (ERP-0265, #282 + #283): tsc web-admin bersih, test web-admin 314 dan locale 114 lulus, lint 0 galat. UAT [`uat/B-51.md`](uat/B-51.md) diuji manual oleh Dafrin di browser: Valid semua (04/12). PR #282. Catatan: B51-6 (Kunci API hanya Pemilik) berlaku sampai WA-4-1 spec Oki (Kunci API pribadi untuk semua staf) dikerjakan.

## Perbaikan UI/UX (rencana-perbaikan-uiux.md, dieksekusi mulai 2026-12-06)

### U-18 Pemilih karyawan yang bisa diketik, dipakai di semua tempat (Sedang, UIUX-3)

- **Keputusan:** RU-1 (Dafrin mengerjakan semua U-*), RU-2 (urutan fase), U-18 disetujui 06/12; temuan D10, D14, D16, D19, D21 di [`uat/UIUX-3-SDM.md`](uat/UIUX-3-SDM.md).
- **Seharusnya:** satu kotak pilihan karyawan yang bisa diketik (nama atau kode) di semua form dan filter SDM; mode filter dengan pilihan "semua karyawan" sebagai placeholder dan tombol hapus.
- **Sekarang (sebelum):** `components/hr/employee-select.tsx` dropdown biasa di 6 berkas; Kunjungan lokasi membuat dropdown sendiri dari daftar karyawan (maks. 100).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| web-admin | `apps/web-admin/src/components/hr/employee-combobox.tsx` (baru) | `EmployeeCombobox` (props sama dengan pemilih lama) + `matchesEmployee` (nama/kode, setiap kata) |
| web-admin | `components/hr/employee-select.tsx` | Dihapus (tidak dipakai lagi) |
| web-admin | `components/hr/attendance-list.tsx`, `routes/_authed/hr/{leave,overtime,payroll,schedule,tasks}/index.tsx` | Pemilih lama diganti; dua filter memakai lebar `w-64` |
| web-admin | `routes/_authed/hr/site-visits/index.tsx` | Dropdown karyawan buatan sendiri (maks. 100) diganti `EmployeeCombobox` |
| locale | `packages/locales/src/{en,id}/hr.ts` | `pick.employeeSearch`, `pick.employeeEmpty` (kunci `pick.employee` dihapus) |
| test | `apps/web-admin/test/unit/employee-combobox.test.ts` (baru) | Aturan pencarian |

- **Backend/skema:** tidak (memakai `GET /human-resources/active-employees`, hak `employee:read`, semua karyawan aktif tanpa batas halaman).
- **Mode ganda** (pilih beberapa karyawan) belum dibuat: ditambahkan di U-16 (Isi dari pola) saat dibutuhkan.
- **UAT:** [`uat/U-18.md`](uat/U-18.md).

**Progres:** 🔄 Kode selesai 06/12 (ERP-0277, branch `feat/erp-0277-u18-pemilih-karyawan`): tsc web-admin bersih, test web-admin 327 dan locale 114 lulus, lint 0 galat. UAT browser diuji manual oleh Dafrin: Valid semua (06/12).

### U-14 Halaman Karyawan SDM: peran ganda, data diri, detail, arsip, ekspor, tata letak (Sedang, UIUX-3)

- **Keputusan:** RU-3 (Simpan tidak dinonaktifkan), RU-6 (a) data diri tetap di akun login, RU-7 filter Diarsipkan + Pulihkan dengan konfirmasi; temuan D1–D7 dan S2–S4 di [`uat/UIUX-3-SDM.md`](uat/UIUX-3-SDM.md).
- **Seharusnya:** lihat [rencana U-14](../4-rencana-kerja/rencana-perbaikan-uiux.md#u-14-halaman-karyawan-sdm-peran-ganda-data-diri-detail-arsip-ekspor-tata-letak---s---dafrin).
- **Sekarang (sebelum):** form tambah memakai satu dropdown peran dengan bawaan "Manajer Operasional"; form ubah hanya menampilkan peran sebagai lencana (ubah lewat dialog terpisah); data diri tidak bisa diisi di form ubah maupun `/accounts`; tabel tanpa aksi Detail; arsip tidak bisa dilihat/dipulihkan; ekspor galat 500; dialog rekening sempit.
- **Penyebab galat ekspor (D6):** DTO karyawan bertipe teks tetapi membawa `Date` dari Drizzle sampai diserialisasi JSON; `dayOf` di `shared/export/list-export.ts` memanggil `.slice()` pada `Date`. Diperbaiki: `dayOf` menerima `Date` atau teks dan membaca tanggal Jakarta.
- **Temuan tambahan:** profil `GET /users/me` di-cache 5 menit dan adapter data diri menulis langsung ke tabel tanpa membuang cache, sehingga perubahan data diri (dari SDM maupun sendiri) baru terlihat setelah cache habis. Diperbaiki: penulisan lewat `UserRepository.update` (membuang cache).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `apps/backend/src/shared/export/list-export.ts` | `dayOf` menerima `Date`/teks, tanggal Jakarta (galat 500 ekspor) |
| backend | `app/human-resource/contracts/hr.contract.ts` | query daftar `archived=yes|no` (bawaan `no`) |
| backend | `app/human-resource/repositories/employee.repository.ts` + interface | filter arsip di `paginate`; `findArchivedById`, `restore` |
| backend | `app/human-resource/services/employee.service.ts` | `restore` (aturan cakupan sama dengan arsip; 409 bila kode/login sudah dipakai karyawan aktif) |
| backend | `app/human-resource/errors/hr.errors.ts` | `EmployeeRestoreConflictError` (`hr.employeeRestoreConflict`) |
| backend | `app/human-resource/controllers/employee.controller.ts` | `POST /human-resources/employees/:id/restore` (`employee:archive`) |
| backend | `app/user/contracts/user-personal-fields.contract.ts` | `updateSelfPersonalSchema`, `selfPersonalPatch`, `birthDateOf` |
| backend | `app/user/services/user.service.ts`, `controllers/user.controller.ts` | `PATCH /users/me/personal` (sesi, data diri sendiri) |
| backend | `app/user/adapters/user-personal-fields.ts` | tulis lewat `UserRepository.update` (cache profil dibuang) |
| web-admin | `components/admin/role-checkboxes.tsx` (baru) | `RoleCheckboxes` + `toggleRole`, dipakai dialog Ubah peran, form tambah, form ubah |
| web-admin | `components/hr/employee-create-dialog.tsx` | kotak centang peran tanpa bawaan (wajib ≥1), `*`, pesan di bawah isian + ringkasan, tombol "Undang & buat" tidak dinonaktifkan |
| web-admin | `components/hr/employee-edit-form.tsx` | tata letak 2×2 + kartu Peran; data diri (bila punya login); peran kotak centang disimpan bersama Simpan; tombol kanan bawah |
| web-admin | `components/account/personal-data-fields.tsx`, `personal-data-card.tsx` (baru), `routes/_authed.accounts.tsx`, `lib/user-api.ts`, `lib/account-search.ts` | kartu "Data diri" di `/accounts` (`?section=personal`) |
| web-admin | `components/hr/employee-list.tsx`, `routes/_authed/hr/employees/index.tsx`, `lib/hr-api.ts` | aksi Detail (ikon mata), nama bisa diklik, filter Arsip + Pulihkan, kolom Tingkat/Dibuat dibuang (S4) |
| web-admin | `components/hr/employee-salary-cards.tsx` | dialog rekening `sm:max-w-xl` |
| locale | `packages/locales/src/{en,id}/{hr,account,api}.ts` | kunci baru; `form.role`, `form.roleHint`, `form.editRoles`, `form.rolesSaved`, `list.created` dihapus; "Invitasi & buat" → "Undang & buat" |
| test | `apps/backend/test/unit/u14-employee-page.test.ts`, `list-export.test.ts`, `openapi-modules/hr-personnel.ts`; `apps/web-admin/test/unit/u14-employee-page.test.ts` | pulihkan, data diri sendiri, cache, `dayOf` |

- **Keputusan tambahan Dafrin 06/12:** tipe kepegawaian **Alih daya disembunyikan** dari form tambah, form ubah, dan filter (`SELECTABLE_EMPLOYMENT_TYPES` di `lib/hr-api.ts`); API dan skema tetap menerima `outsourced`, karyawan lama bertipe itu tetap tampil dan pilihannya tetap ada di form ubahnya. Alasan: tidak dipakai, dan bila dipakai akan ikut penggajian padahal digaji vendor.
- **Skema/migrasi:** tidak (`docs/database/` ditinjau, tidak berubah).
- **Di luar U-14:** breadcrumb dengan kode karyawan ikut U-1 (menunggu stash gudang); format tanggal U-10; istilah U-9.
- **UAT:** [`uat/U-14.md`](uat/U-14.md).

**Progres:** 🔄 Kode selesai 06/12 (ERP-0278, branch `feat/erp-0278-u14-halaman-karyawan`): tsc backend dan web-admin bersih; test backend 2320, web-admin 332, locale 114 lulus; lint 0 galat. UAT browser diuji manual oleh Dafrin: Valid semua (06/12).

### U-15 Halaman Tugas SDM: dialog lebar, tugas di detail karyawan, data contoh (Sedang, UIUX-3)

- **Keputusan:** RU-3, RU-8 (dialog lebar dua kolom, tanpa rute `/new`), RU-9 (bagian Tugas di detail karyawan); temuan D8–D13 dan S15 di [`uat/UIUX-3-SDM.md`](uat/UIUX-3-SDM.md).
- **Seharusnya:** lihat [rencana U-15](../4-rencana-kerja/rencana-perbaikan-uiux.md#u-15-halaman-tugas-sdm-hrtasks---s---dafrin).
- **Sekarang (sebelum):** dialog kecil di `routes/_authed/hr/tasks/index.tsx` (rincian 3 baris, tombol "Tugas baru" nonaktif saat kosong, tanpa `*`); judul halaman "Tugas karyawan"; detail karyawan tanpa daftar tugas; seeder tanpa tugas.
- **Hubungan dengan spec Oki:** BE-7-1/WA-6-1 (modul tugas, API `/tasks`, ADR-0035) belum dimulai. U-15 memakai API sekarang; semua panggilan tetap di `lib/hr-records-api.ts`, jadi perpindahan nanti hanya mengganti helper itu (tanpa helper ganda).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| web-admin | `components/hr/task-form-dialog.tsx` (baru) | `TaskFormDialog` lebar (`sm:max-w-3xl`) dua kolom, pola P7-6, karyawan bisa diisi dari luar; `taskBody` |
| web-admin | `routes/_authed/hr/tasks/index.tsx` | dialog lama diganti `TaskFormDialog`; tombol dengan ikon + |
| web-admin | `components/hr/employee-tasks-card.tsx` (baru), `components/hr/employee-records.tsx` | kartu Tugas di detail karyawan (`task.read`): jumlah terbuka/terlambat/selesai, daftar terbuka dan selesai terakhir, tombol tambah (`task.create`); `isOverdue` |
| web-admin | `lib/hr-records-api.ts` | `tasksQueryOptions` menerima `limit` |
| backend | `database/seeders/seed/hr-tasks.seeder.ts` (baru), `database/seeders/index.ts` | 8 tugas contoh (terbuka, terlambat, hari ini, tanpa tenggat, selesai, dibatalkan), idempoten per (karyawan, judul) |
| locale | `packages/locales/src/{en,id}/hr.ts` | `tasks.title` = "Tugas"; kunci baru untuk dialog dan kartu |
| test | `apps/web-admin/test/unit/u15-hr-tasks.test.ts`, `apps/backend/test/unit/u15-hr-tasks-seed.test.ts` | isi body, terlambat, cakupan data contoh |

- **Backend/skema:** tidak ada rute atau tabel baru (`docs/database/` ditinjau, tidak berubah). Prioritas tugas belum ada di skema, tidak ditambahkan.
- **UAT:** [`uat/U-15.md`](uat/U-15.md).

**Progres:** 🔄 Kode selesai 06/12 (ERP-0279, branch `feat/erp-0279-u15-tugas-sdm`). tsc backend dan web-admin bersih; test backend 2322, web-admin 334, locale 114 lulus; lint 0 galat. Seeder tugas dijalankan dua kali di DB dev: 8 lalu 0. UAT browser diuji manual oleh Dafrin: Valid semua (06/12).

### U-16 Jadwal kerja SDM: hapus sekaligus, isi pola beberapa karyawan, label shift (Sedang, UIUX-3)

- **Keputusan:** RU-10 (a) centang baris + "Hapus jadwal" dengan rentang tanggal, RU-11 (a) "Label shift (opsional)" dengan contoh; temuan D15–D18 dan S10 di [`uat/UIUX-3-SDM.md`](uat/UIUX-3-SDM.md).
- **Seharusnya:** lihat [rencana U-16](../4-rencana-kerja/rencana-perbaikan-uiux.md#u-16-jadwal-kerja-sdm-hrschedule---s---dafrin).
- **Sekarang (sebelum):** hapus hanya per sel; Isi dari pola satu karyawan atau semua; "Nama shift" tanpa penjelasan; dialog sempit; 46 baris tanpa pencarian.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| backend | `app/human-resource/contracts/schedule.contract.ts`, `schedule-response.contract.ts` | `scheduleBulkDeleteSchema` (employeeIds 1–500, from/to, `dryRun`), `scheduleBulkDeleteResultSchema` |
| backend | `app/human-resource/repositories/schedule.repository.ts` + interface | `countBetween`, `softDeleteBetween` (bisa dalam transaksi) |
| backend | `app/human-resource/services/schedule.service.ts` | `bulkRemove`: karyawan harus terlihat pemanggil, rentang maks. 62 hari, hapus lunak + audit `schedule.bulk_deleted` dalam satu transaksi (tidak menulis audit bila 0 terhapus) |
| backend | `app/human-resource/controllers/schedule.controller.ts` | `POST /human-resources/schedules/bulk-delete` (`schedule:delete`) |
| backend | `drizzle/schemas/audit.schema.ts`, `app/audit/contracts/audit.repository.interface.ts` | aksi `schedule.bulk_deleted`, target `schedule` (kosakata di kode, tanpa migrasi) |
| web-admin | `components/hr/employee-combobox.tsx` | `EmployeeMultiCombobox` (chip, cari nama/kode) |
| web-admin | `routes/_authed/hr/schedule/index.tsx` | kotak cari, kolom centang + pilih semua, tombol "Hapus jadwal (n)" + `BulkDeleteDialog` (hitung lewat `dryRun`, konfirmasi), Isi dari pola dengan banyak karyawan (terisi dari centang), pola sebagai tabel, dialog sel `sm:max-w-xl` dan Isi pola `sm:max-w-3xl`, label shift dengan contoh |
| web-admin | `lib/hr-records-api.ts` | `bulkDeleteSchedules` |
| locale | `packages/locales/src/{en,id}/{hr,admin}.ts` | kunci jadwal baru; "Nama shift" → "Label shift (opsional)"; label audit aksi dan target |
| docs | `docs/database/docs.dbml` | catatan kosakata `audit_logs.action` / `target_type` |
| test | `apps/backend/test/unit/hr-schedule.service.test.ts`, `apps/web-admin/test/unit/u16-schedule.test.ts` | hapus banyak, dry run, tanpa audit bila 0, cakupan dan batas rentang; pencarian tabel |

- **Skema/migrasi:** tidak (hanya catatan kosakata audit di `docs.dbml`; `validate-dbml.ts` OK).
- **Di luar U-16:** pembeda karyawan lapangan/freelance dan warna sel Libur (S10) ikut U-10.
- **UAT:** [`uat/U-16.md`](uat/U-16.md).

**Progres:** 🔄 Kode selesai 06/12 (ERP-0280, branch `feat/erp-0280-u16-jadwal-kerja`): tsc backend dan web-admin bersih; test backend 2326, web-admin 335, locale 114 lulus; lint 0 galat. UAT browser menunggu uji manual Dafrin.

### INT Integrasi: API, webhook dan MCP pengganti WhatsApp dan n8n (Tinggi, ADR-0034)

- **Keputusan:** [ADR-0034](../../architecture/decisions/ADR-0034-open-api-mcp-and-webhooks.md);
  Dafrin 07/12: (1) seluruh penyesuaian Integrasi dikerjakan Dafrin sendiri;
  (2) secret webhook dienkripsi dengan helper AES-256-GCM yang sama dengan
  secret gateway pembayaran, kunci env baru `WEBHOOK_SECRET_KEY`;
  (3) halaman Website Catalog dihapus di tugas ini, isian listing pindah ke
  bagian **Website Listing** di detail produk (bagian WA-5-2 itu saja);
  (4) satu PR (ERP-0301) setelah UAT Valid semua, commit kecil per langkah.
- **Seharusnya:** spec
  [DB-5-1..DB-5-3](../spec/database-adjustment.md#db-5-automation),
  [BE-5-1..BE-5-4](../spec/backend-adjustment.md#be-5-automation),
  [BE-6-1](../spec/backend-adjustment.md#be-6-1-erp-notifications-without-n8n),
  [Side Nav](../spec/web-admin-adjustment.md#side-nav) (bagian Integrasi dan
  API Keys), [WA-4-1..WA-4-4](../spec/web-admin-adjustment.md#wa-4-automation),
  dan bagian Website Listing dari
  [WA-5-2](../spec/web-admin-adjustment.md#wa-5-2-product-detail).
- **Sekarang (sebelum):** modul `automation` berisi asisten WhatsApp (WAHA,
  adapter OpenAI-compatible, FAQ, percakapan), outbox yang hanya dikirim ke satu
  URL n8n dari config, `/webhooks/whatsapp`; kunci API hanya kunci lisensi di
  `/subscription/api-keys`; menu Integrasi = WhatsApp AI, Webhooks, Website
  Catalog.
- **Langkah (satu commit per langkah):**

| Tahap | Langkah | Spec |
|---|---|---|
| 1 Hapus WhatsApp/n8n | tabel asisten + kanal notifikasi `whatsapp`; kode asisten/FAQ; `/webhooks/whatsapp`; adapter + config n8n; izin; halaman WhatsApp AI; aksi kirim lewat asisten; Website Catalog → Website Listing di detail produk | DB-5-1, BE-5-1, Side Nav, WA-5-2 (sebagian) |
| 2 Kunci API pribadi | `audit_logs.api_key_id`; config `personal` (`epk_`); rute `/integrations/api-keys`; guard kunci (role live ∩ scope); rute khusus sesi; audit `apiKeyId`; halaman kunci di `/integrations/api-keys` | DB-5-3 (kunci, audit), BE-5-3, WA-4-1 |
| 3 Event + webhook | `outbox_messages` → `automation.events`; `webhooks`, `webhook_deliveries`; `EventService`; peta topik → izin; 4 topik SPH baru; `GET /events`; rute webhook; worker kirim (HMAC, retry, SSRF); retensi 90 hari | DB-5-2, BE-5-2 |
| 4 Notifikasi ERP + halaman Webhooks | `automation.settings`; notifikasi staf; email pelanggan per sakelar; `/integrations/notifications`; kartu Webhooks, Pengiriman, Email pelanggan | DB-5-3 (settings), BE-6-1, WA-4-4 |
| 5 API Docs + MCP | penanda `exposed`; set awal; `openapi.json` tersaring; `automation.mcp_tools`; server `/mcp`; rute pengaturan MCP; halaman API Docs dan MCP; urutan menu akhir | DB-5-3 (MCP), BE-5-4, WA-4-2, WA-4-3 |

- **Skema/migrasi:** Ya, append-only per tahap; `docs.dbml` dulu, lalu
  `gen-logical-references.ts` + `validate-dbml.ts` OK.
- **UAT:** [`uat/INT.md`](uat/INT.md).

**Progres:** 🔄 Dikerjakan 07/12 (ERP-0301, branch `feat/erp-0301-integrations-api-webhook-mcp`). Tahap 1 selesai di commit lokal (07/12): typecheck backend/web-admin/web-employee bersih, test penuh lewat pre-commit hook, migrasi `20261206210047_int_drop_whatsapp_assistant` di database sementara + seed dua kali, `validate-dbml` OK (227 tabel). UAT browser setelah tahap 5.

- [x] Gate 1/2 dijalankan (jawaban grill ada di ADR-0034 Q1–Q37; Gate 1: `docs.dbml` modul automation dan notification, `module-ownership.md`, `integrity-and-consistency.md`, `data-dictionary.md` dibaca dan diperbarui)
- [x] Tahap 1 Hapus WhatsApp/n8n
- [x] Tahap 2 Kunci API pribadi (07/12, commit lokal; uji HTTP di backend sementara)
- [x] Tahap 3 Event + webhook (07/12; uji ujung ke ujung dengan penerima lokal)
- [x] Tahap 4 Notifikasi ERP + halaman Webhooks (07/12)
- [x] Tahap 5 API Docs + MCP (07/12; uji MCP di backend sementara)
- [ ] Locale `en`/`id`
- [ ] Seeder diperbarui dan dijalankan dua kali (A-10)
- [x] Cek otomatis hijau (typecheck, lint, test; `validate-dbml`) di setiap commit
- [ ] UAT [`uat/INT.md`](uat/INT.md) Valid semua, perbaikan tertutup
- [ ] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

**Prompt AI (salin):**

```text
Kerjakan INT Integrasi (ERP-0301), tahap <n>.
Acuan: docs/adjustment/5-pengerjaan/peta-kode-dafrin.md bagian INT, lalu spec yang ditunjuk tahap itu di docs/adjustment/spec/ (database → backend → web-admin).
Buka hanya file yang disebut spec tahap itu. Satu commit lokal per langkah; jangan push sebelum UAT Valid semua.
Ikuti AGENTS.md dan 5-pengerjaan/README.md. Skema: edit docs/database/docs.dbml dulu, lalu validate-dbml harus OK.
```

## Tindak lanjut dari penulisan panduan (2026-12-02)

### B-49 Lokasi proyek dan radius check-in per proyek (Tinggi, digabung ke spec Oki BE-3-3)

> **Sumber desain: masukan Oki.** Sejak 04/12 isi B-49 mengikuti spec Oki
> (#281, `docs/adjustment/spec/`): [DB-3-3](../spec/database-adjustment.md#db-3-3-project-sites-and-attendance-radius),
> [BE-3-3](../spec/backend-adjustment.md#be-3-3-project-sites-and-site-attendance),
> [WA-3-1](../spec/web-admin-adjustment.md#wa-3-1-project-detail),
> [WE-2](../spec/web-employee-adjustment.md#we-2-site-check-in-with-several-sites).
> Rinciannya dibaca di spec itu; entri ini hanya mencatat keputusan Dafrin,
> perbedaan dari spec, dan urutan kerja.

- **Keputusan (Dafrin, 2026-12-04):**
  - B-49 **digabung** ke BE-3-3/WA-3-1/WE-2/DB-3-3 dan **dikerjakan Dafrin** (bukan Oki).
  - Keputusan 02/12 (tempel tautan Google Maps, satu titik per proyek, hanya Pemilik) **dibatalkan**, diganti desain spec Oki: beberapa lokasi per proyek, titik dipilih di peta Leaflet (OpenStreetMap) yang terhubung dengan isian alamat, radius per proyek (bawaan 50 m) dan radius sendiri per lokasi, diubah oleh pemegang `project:update`; pengaturan radius 100 m seluruh perusahaan dihapus.
  - **Beda dari spec (keputusan Dafrin):** proyek yang **belum punya titik lokasi** tetap **menerima check-in** (swafoto + GPS tersimpan) dengan **tanda "belum ada titik lokasi"** untuk diperiksa, bukan ditolak seperti BE-3-3/WE-2. Catatan ini juga ditulis di BE-3-3, WE-2 dan DB-3-3.
- **Seharusnya:** lihat spec di atas. Tambahan: kunjungan tanpa titik tampil dengan tanda di halaman Kunjungan lokasi (SDM) dan di riwayat portal karyawan.
- **Sekarang:** koordinat hanya di `project.addresses` (diisi seeder); radius satu nilai global `project.settings` `attendance.site_radius_meters` (100 m); proyek baru menolak check-in ("Proyek ini belum punya koordinat lokasi") (`apps/backend/src/app/project/repositories/site-attendance.repository.ts`).
- **File yang diubah:** sesuai bagian "What should you do" di DB-3-3, BE-3-3, WA-3-1 (bagian lokasi dan radius) dan WE-2, ditambah penanda kunjungan tanpa titik (kolom dan nama final saat Gate 2).
- **Skema/migrasi:** ya; `docs.dbml` dulu, `validate-dbml` harus OK.
- **Bergantung pada (spec Oki, pembagian kerja dipastikan dengan Oki):**
  - [DB-2-1](../spec/database-adjustment.md#db-2-1-polymorphic-locationaddresses) `location.addresses` polimorfik dan [BE-2-1](../spec/backend-adjustment.md#be-2-1-location-address-service) `AddressService` (titik lokasi dan `measureDistances`);
  - [Address forms](../spec/web-admin-adjustment.md#address-forms) + [BE-2-2](../spec/backend-adjustment.md#be-2-2-map-reverse-lookup-and-geocoding) (peta Leaflet dan pencarian alamat) untuk memilih titik di web-admin.
- **Pertanyaan terbuka ke Oki:**
  1. Radius bawaan: spec menulis **50 m** (DB-3-3, WA-3-1, WE-2), tetapi aturan BE-3-3 menulis "**10** bila tidak diisi". Usulan: 50 m.
  2. Usulan Dafrin (belum diputuskan): tombol **"Jadikan posisi saya titik lokasi"** di portal karyawan untuk yang berhak, supaya titik bisa diambil dari HP saat survei pertama.
- **UAT (rencana):**
  1. Proyek dengan dua lokasi: satu mengikuti radius proyek, satu radius sendiri; titik dipilih di peta.
  2. Teknisi check-in di dalam radius salah satu lokasi → diterima dan tercatat lokasi terdekat; di luar → ditolak dengan nama lokasi terdekat dan radiusnya.
  3. Proyek tanpa titik → check-in diterima dengan tanda "belum ada titik lokasi"; tanda terlihat di Kunjungan lokasi (SDM).
  4. Ubah radius proyek → lokasi tanpa radius sendiri ikut berubah; riwayat kunjungan lama tetap memakai radius saat itu.

**Progres:** ⬜ Digabung ke spec Oki 04/12; dikerjakan Dafrin setelah DB-2-1/BE-2-1 jelas.

**Prompt AI (salin):**

```text
Kerjakan B-49 (lokasi proyek dan radius check-in per proyek) mengikuti spec
Oki: docs/adjustment/spec/database-adjustment.md DB-3-3, backend-adjustment.md
BE-3-3, web-admin-adjustment.md WA-3-1 (bagian lokasi dan radius) dan
web-employee-adjustment.md WE-2, plus entri B-49 di peta-kode-dafrin.md
(keputusan dan perbedaan dari spec: proyek tanpa titik tetap menerima
check-in dengan tanda "belum ada titik lokasi").
Pastikan dulu DB-2-1 dan BE-2-1 (location.addresses polimorfik, AddressService)
sudah ada atau dikerjakan lebih dulu.
Gate 1: baca docs/database/docs.dbml modul Project dan Location serta
module-ownership; Gate 2: grill manual (kolom penanda, nullability, batas
radius, siapa menulis). Edit docs.dbml dulu, lalu Drizzle schema, migrasi
(drizzle:generate, periksa SQL, terapkan ke DB dev), validate-dbml harus OK.
Regenerasi role-permission.md (rute baru). Teks baru en + id.
Perbarui tabel "Status check" di spec DB-3-3/BE-3-3/WA-3-1/WE-2.
Buat docs/adjustment/5-pengerjaan/uat/B-49.md dari templat uat-pengerjaan.md.
Laporkan hanya: file yang diubah dan hasil test.
```

### B-50 Tenggat tugas proyek di web-admin (Tinggi, tindak lanjut NM-8f, B-35)

- **Seharusnya:** manajer proyek mengisi **Tenggat** saat menambah tugas dan mengubahnya di baris tugas, supaya pengingat "Tenggat besok" (B-35) terkirim.
- **Sekarang:** backend sudah menerima `dueDate`, tetapi `components/projects/project-tasks-card.tsx` mengirim `dueDate: null` dan tidak punya isiannya.
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| web-admin | `apps/web-admin/src/components/projects/project-tasks-card.tsx` | Isian tanggal **Tenggat** di formulir tambah tugas dan di setiap baris (disimpan saat keluar dari isian) |
| locale | `packages/locales/src/{en,id}/projects.ts` | `tasks.dueDate`, `tasks.dueOf`, `tasks.dueHint` |
| panduan | `apps/user-guide/src/content/docs/proyek/tahapan-dan-tugas.mdx`, `src/assets/proyek/checklist.png` | Isian Tenggat dan pengingatnya |

- **Skema/migrasi:** tidak.
- **UAT:**
  1. Tambah tugas dengan tenggat → baris menampilkan "tenggat <tanggal>".
  2. Ubah tenggat di baris → label ikut berubah.
  3. Petugas menerima "Tugas baru" dengan tenggat dan "Tenggat besok" dari penjadwal.
- **Bergantung pada:** B-35.

**Progres:** ✅ Selesai (ERP-0254, branch `feat/erp-0254-b50-tenggat-tugas`); [`uat/B-50.md`](uat/B-50.md) Valid semua.

- [x] Gate 1/2: tidak menyentuh skema/modul (hanya layar)
- [x] Kode sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan
- [x] Seeder: tidak perlu
- [x] Cek otomatis hijau (typecheck, lint, test)
- [x] UAT [`uat/B-50.md`](uat/B-50.md) Valid semua
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…

### ERP-0333 Produk website dinamis: detail, Unggulan, ikon/gambar kategori, landing dari ERP (Tinggi, WP-1–WP-8)

- **Seharusnya:** isi halaman produk website (pengantar, fitur, tabel spesifikasi, datasheet), tanda Unggulan, ikon dan gambar kategori diisi di ERP; landing membaca semuanya dari ERP; rating hilang; Bandingkan dan harga bertingkat "Segera hadir"; form web-admin menandai isian yang tampil di website.
- **Rancangan:** [`3-rancangan/rancangan-produk-website.md`](../3-rancangan/rancangan-produk-website.md).
- **File yang diubah:**

| Lapisan | Path | Perubahan |
|---|---|---|
| database | `docs/database/docs.dbml`, `apps/backend/drizzle/schemas/product.schema.ts`, migrasi `20261211190143_erp0333_website_product_detail` | 5 kolom `product_models`, 2 kolom `product_categories` |
| common | `packages/common/src/catalog/website-listing.ts` | Daftar ikon, tipe baris spesifikasi, batas isian |
| backend | `apps/backend/src/app/product/{contracts,controllers,services,repositories,utils,errors}/…` | Isian listing baru, datasheet, gambar/ikon kategori, detail publik + redirect, filter `featured`, rating dihapus |
| web-admin | `components/inventory/{product-website-listing,item-form,item-category-list,website-field-badge}.tsx`, `lib/{catalog-api,item-category-api}.ts` | Isian baru + lencana "Tampil di website" |
| locale | `packages/locales/src/{en,id}/{integrations,product,api}.ts` | Kunci baru |
| landing | `apps/web-landing/src/{api/catalog.ts,lib/catalog.ts,lib/server/catalog/*,components/{product,catalog,home,rfq}/…,pages/{index,quote}.astro,pages/products/*}` | Semua data produk dari sumber katalog, rating hilang, "Coming soon", zod |

- **Skema/migrasi:** ya (tambah kolom saja).
- **UAT:** [`uat/ERP-0333.md`](uat/ERP-0333.md).
- **Bergantung pada:** ERP-0071.

**Progres:** 🟡 Kode selesai, UAT belum (branch `feat/erp-0333-website-products`).

- [x] Gate 1/2: `docs.dbml` modul product dibaca; grill manual dicatat di rancangan
- [x] Kode sesuai "File yang diubah"
- [x] Locale `en`/`id` + teks bantuan
- [x] Seeder: tidak perlu (kolom baru punya nilai bawaan); seed 2× di DB sementara OK
- [x] Cek otomatis hijau (typecheck, lint, test, astro check, validate-dbml)
- [ ] UAT [`uat/ERP-0333.md`](uat/ERP-0333.md) Valid semua
- [x] `progress.md`, `backlog.md`, `features.md`, `catatan-progres.md` diperbarui
- [ ] PR di-merge ke `main`: #…
