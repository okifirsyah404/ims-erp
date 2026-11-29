# UAT PH-ADJ Halaman Penyesuaian Stok

- Tugas: PH-ADJ (peta kode: [peta-kode-dafrin.md#ph-adj](../peta-kode-dafrin.md#ph-adj-halaman-penyesuaian-stok-tinggi-fu8-k1-tf-9)) · backlog ERP-0203
- Keputusan: FU8, FR3, K1 (P7-3), TF-9
- Penulis kode: Dafrin (dibantu AI) · Branch: `feat/ph-adj-penyesuaian-stok` (dari `main` `d3cd6c7c`) · Commit uji: belum di-commit
- Lingkungan: lokal (`turbo dev` backend :3001 + web-admin :5173), database dev Docker (:15432), migrasi `20261129145035_erp0203_adjustment_rejection_reason` diterapkan
- Tanggal uji: 2026-11-29

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ✅ Valid |
| 2 | ✅ Valid |
| 3 | ✅ Valid |
| 4 | ✅ Valid |
| 5 | ✅ Valid |

**Hasil akhir:** Semua langkah Valid. Tiga temuan kecil saat uji sudah diperbaiki (PH-ADJ-F1 s.d. F3).

## Langkah

### 1. Agus membuat penyesuaian: tidak ada kolom harga; Simpan → toast draf
**Akun:** Gudang - `agus_seed` (Agus: Manajer Proyek + Teknisi + Gudang)
**Menu:** Inventaris → Barang → Stok → **Penyesuaian baru** (`/inventory/stock/adjust`)
**Isi dengan:** Gudang `GLOBAL-MAIN`; baris 1 `CMP-PSU-12V` hasil hitung 10 (sistem 8); baris 2 `CTRL-DOOR-01` hasil hitung 3 (sistem 0)
**Klik:** **Buat penyesuaian**
**Harus terlihat:**
- Breadcrumb "Penyesuaian baru".
- Kartu Baris berisi teks bantuan "… Harga tidak diisi di sini: baris yang menambah stok memakai harga rata-rata barang, dan Pemilik bisa mengubahnya saat menyetujui."
- **Tidak ada** isian harga di baris. Isian baris tersusun 2 kolom di layar sedang, 7 kolom di layar lebar.
- Toast "Penyesuaian 0002/ADJ/DEV/XI/26 disimpan sebagai draf"; halaman detail terbuka; **Ajukan persetujuan** → Diajukan.
**Uji salah:**
- Harga yang dikirim Agus lewat API (`unitCost` 99.900) dibuang (tersimpan `null`).
- Barang yang sama dua kali untuk satu penyimpanan → "Barang {nama} muncul dua kali untuk penyimpanan yang sama. Sisakan satu baris." (unit test).
- Agus menyetujui lewat API → 403.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Isian Barang terjepit: 7 isian di grid 6 kolom | Isian terbaca | PH-ADJ-F1, ditutup |
| Breadcrumb "Adjust" (bahasa Inggris) | "Penyesuaian baru" | PH-ADJ-F2, ditutup |
| Baris ganda: "An adjustment cannot move from "duplicate line" to "…"" | Pesan yang menyebut barangnya | PH-ADJ-F3, ditutup |

### 2. Aqim membuka detail: harga terisi rata-rata, bisa diubah; tanpa rata-rata wajib diisi
**Akun:** Pemilik - `aqim_seed`
**Menu:** Inventaris → Stok → Penyesuaian Stok → `0002/ADJ/DEV/XI/26` → **Setujui**
**Harus terlihat:**
- Dialog "Setujui penyesuaian 0002/ADJ/DEV/XI/26" dengan keterangan "Baris yang menambah stok masuk dengan harga satuan ini. Sudah terisi harga rata-rata; ubah bila perlu."
- `12V power supply module`: **Rp 50.000** terisi, "Rata-rata: Rp 50.000".
- `Door access controller`: kosong, "Belum ada rata-rata: isi harganya"; **Setujui** nonaktif sampai diisi.
- Diisi Rp 18.000 → Setujui → toast "Penyesuaian disetujui"; tabel menampilkan harga Rp 50.000 dan Rp 18.000; Disetujui oleh Aqim.
**Uji salah:** setujui lewat API tanpa harga untuk barang tanpa rata-rata (`CAT6 cable`) → 422 "Barang CAT6 cable belum punya harga pokok. Isi harga sebelum posting." dan dokumen tetap Diajukan.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Sesuai | Sama | Mengubah harga yang sudah terisi dibuktikan unit test ("the approver may enter the price instead"); otomasi keyboard tidak stabil di isian uang |

### 3. Posting → dialog konfirmasi
**Akun:** Pemilik - `aqim_seed`
**Klik:** **Catat ke stok**
**Harus terlihat:**
- Dialog konfirmasi "Catat penyesuaian 0002/ADJ/DEV/XI/26 ke stok?" dengan penjelasan "Stok akan berubah sesuai selisih tiap baris dan dicatat ke akun persediaan. Penyesuaian yang sudah dicatat tidak bisa dibatalkan."
- **Batal** menutup dialog tanpa perubahan.
- **Catat ke stok** → status Tercatat, toast "Penyesuaian dicatat ke stok"; saldo `Door access controller` 3 unit dengan rata-rata Rp 18.000; satu jurnal persediaan untuk dokumen ini.
**Uji salah:** baris yang sejak disetujui berubah menjadi penambahan stok tanpa harga dan tanpa rata-rata → seluruh posting ditolak dan dokumen tetap Disetujui (unit test).

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Judul "Posting …" sementara tombolnya "Catat ke stok" | Istilah sama | Diperbaiki saat uji (judul "Catat penyesuaian … ke stok?") |

### 4. Tolak tanpa alasan → tidak bisa; alasan terlihat oleh pengaju
**Akun:** Pemilik - `aqim_seed`; Gudang - `agus_seed`
**Klik:** **Tolak** pada penyesuaian yang Diajukan
**Harus terlihat:**
- Dialog "Tolak penyesuaian …" dengan isian **Alasan**, keterangan "Wajib diisi. Pengaju melihatnya di penyesuaian."; tombol **Tolak** nonaktif selama kosong.
- Lewat API tanpa alasan → 400 `errors: [{ field: reason, key: required, message: "Wajib diisi." }]`.
- Dengan alasan (`0003/ADJ/DEV/XI/26`) → Ditolak, `rejectionReason` tersimpan; Agus membuka detail dan melihat "Alasan ditolak: …".
- Di daftar penyesuaian, aksi Setujui/Tolak/Catat ke stok membuka halaman detail (tempat dialog harga, alasan, dan konfirmasi).

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Sesuai | Sama | |

### 5. Test otomatis, skema, seeder
**Harus terlihat:** `adjustment.service.test.ts` 62 lulus (baru: harga dari rata-rata, harga dari Pemilik, tanpa rata-rata ditolak dengan nama barang, pengurangan tanpa harga, cek ulang saat posting, alasan tolak tersimpan, pesan baris ganda); `stock-authorization.test.ts` lulus; root test 8/8; lint 0 error (peringatan tetap); tsc backend dan web-admin bersih; `validate-dbml` OK; migrasi diterapkan.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Hijau | Hijau | |

## Catatan

- **Gate 1 / Gate 2:**
  - Dibaca: `docs.dbml` (`inventory.stock_adjustments`, `stock_adjustment_items`, `stocks`), `module-ownership.md` (inventory), `integrity-and-consistency.md` (status).
  - Satu kolom baru `inventory.stock_adjustments.rejection_reason text` (pola yang sama dengan `procurement`/`sale`). Peta menyebut "tanpa migrasi", tetapi tanpa kolom ini alasan tolak tidak bisa terlihat oleh pengaju.
  - Harga hanya untuk baris yang **menambah** stok (hasil hitung di atas snapshot sistem): harga isian Pemilik, lalu harga yang sudah tersimpan, lalu rata-rata saldo (gudang + penyimpanan baris itu); tanpa ketiganya ditolak.
  - Baris yang mengurangi stok tetap memakai rata-rata bergerak, tanpa harga.
  - Harga dari pengguna tanpa `product:read_cost` dibuang di controller.
  - Rata-rata per baris (`averageCosts`) hanya dikirim ke pemegang `product:read_cost`.
- **Data seeder (A-10):** `inventory.seeder.ts` sekarang menilai stok pembuka dengan harga beli produk (`purchasePrice`), jadi saldo hasil seed punya harga rata-rata sebagai bawaan harga persetujuan. Saldo yang sudah ada tidak diubah (seeder melewati baris yang sudah ada). DB dev sudah punya `12V power supply module` dengan rata-rata dan `Door access controller`/`CAT6 cable` tanpa rata-rata.
- **Tambahan di luar daftar file:**
  - backend: kontrak `adjustment.contract.ts` (`approveAdjustmentSchema`, `rejectAdjustmentSchema`), `adjustment.repository.interface.ts` + `adjustment.repository.ts` (`setLineCosts`), `adjustment.controller.ts`, `drizzle/schemas/inventory.schema.ts`, `inventory.seeder.ts`; test `stock-authorization.test.ts` + `stock-test-doubles.ts`;
  - web-admin: `components/inventory/adjustment-decision-dialogs.tsx` (baru), `adjustment-list.tsx`, `lib/adjustment-api.ts`, `components/layout/build-crumbs.ts`;
  - locale: `nav.ts`.
- **Data uji di DB dev:** `0002/ADJ/DEV/XI/26` tercatat (catu daya +2 @ Rp 50.000, Door controller +3 @ Rp 18.000); `0003/ADJ/DEV/XI/26` ditolak.

## Daftar perbaikan
| ID | Langkah | Temuan | Sebab (file:baris) | Status | Ditutup (tanggal, commit) |
|---|---|---|---|---|---|
| PH-ADJ-F1 | 1 | Isian Barang terjepit di baris penyesuaian | `apps/web-admin/src/components/inventory/adjustment-form.tsx` grid `sm:grid-cols-[2fr_1fr_1fr_1fr_2fr_auto]`: 6 kolom untuk 7 isian | Ditutup | 2026-11-29, belum di-commit (`sm:grid-cols-2 xl:grid-cols-[…7 kolom]`) |
| PH-ADJ-F2 | 1 | Breadcrumb halaman baru "Adjust" | `apps/web-admin/src/components/layout/build-crumbs.ts`: rute `/inventory/stock/adjust` tidak terdaftar | Ditutup | 2026-11-29, belum di-commit (`breadcrumb.adjustmentNew` en/id) |
| PH-ADJ-F3 | 1 | Baris ganda menampilkan "An adjustment cannot move from "duplicate line" to …" | `apps/backend/src/app/inventory/services/adjustment.service.ts` `buildLines`: memakai `AdjustmentTransitionError` | Ditutup | 2026-11-29, belum di-commit (`AdjustmentDuplicateLineError` dengan nama barang, en/id) |
