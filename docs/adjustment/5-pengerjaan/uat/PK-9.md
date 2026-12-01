# UAT PK-9 Layar admin kunjungan lokasi

- Tugas: PK-9 (peta kode: [peta-kode-oki.md#pk-9](../peta-kode-oki.md#pk-9-layar-admin-kunjungan-lokasi-tinggi-kf-e1)) · backlog ERP-0236
- Keputusan: KF-E1, KL 6.4
- Penulis kode: Dafrin (dibantu AI), mengerjakan tugas Oki · Branch: `feat/erp-0236-pk-9-site-visits`
- Lingkungan: lokal (backend :3001, web-admin :5173), database dev PostGIS (:15432), penyimpanan S3 dev (:9000)
- Tanggal uji: 2026-12-01

## Ringkasan
| Langkah | Status |
|---|---|
| 1 | ✅ Valid |
| 2 | ✅ Valid |
| 3 | ✅ Valid |
| 4 | ✅ Valid (tambahan: SDM boleh) |

**Hasil akhir:** Valid semua, tanpa temuan perbaikan.

**Keputusan Gate 2 (dijawab Dafrin 2026-12-01):**
1. Hak akses **Pemilik + SDM** lewat `attendance:read` yang sudah ada.
   `project:read` tidak dipakai karena Teknisi juga memegangnya.
2. Peta berupa **tautan Google Maps** dulu. **Pengembangan berikutnya:** peta
   tertanam di halaman memakai **Leaflet** (permintaan Dafrin, dicatat di peta
   kode).
3. Saringan tanggal dibuka pada **hari ini**, bisa diubah menjadi rentang.

Perubahan modul `project` disetujui Dafrin 2026-12-01. Browser: Chromium
otomatis (Playwright), UI `id`. Data: kunjungan Fahri hari ini dari UAT
PH-PORTAL.

## Langkah

### 1. Aqim → SDM → Kunjungan lokasi → check-in hari ini dengan swafoto dan jarak
**Akun:** Pemilik - `aqim_seed`
**Menu:** Sumber Daya Manusia → Kunjungan lokasi
**Harus terlihat:** kunjungan hari ini: tanggal, jam masuk/keluar (WIB), karyawan, proyek, jarak dan batas radius, status, swafoto, tautan peta.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| Menu di bawah SDM (setelah Absensi); breadcrumb "Sumber Daya Manusia › Kunjungan lokasi"; 1 baris: "1 Desember 2026 · Masuk 18.27 · keluar 18.27 · Fahri · DEMO-M097-FAHRI · Instalasi Demo Portal Karyawan · PRJ-DEMO-001 · 0 m (batas 100 m) · Dalam radius"; swafoto termuat (URL bertanda tangan); "Lihat di peta" → `google.com/maps/search/?api=1&query=-6.1753920,106.8271530` | Sama | Swafoto uji berupa gambar putih (dibuat otomatis saat UAT PH-PORTAL). Keterangan halaman dan tooltip kolom Jarak/status tampil (RF-29, RF-32) |

### 2. Saring proyek tertentu → hanya kunjungan proyek itu
**Akun:** Pemilik - `aqim_seed`
**Isi dengan:** Proyek = PRJ-DEMO-001, lalu proyek lain (DEMO/PRJ/B40/0001)
**Harus terlihat:** hanya kunjungan proyek yang dipilih; proyek tanpa kunjungan → keadaan kosong.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| PRJ-DEMO-001: 1 baris, semuanya PRJ-DEMO-001; DEMO/PRJ/B40/0001: "Tidak ada kunjungan lokasi pada periode ini" + petunjuk | Sama | Permintaan: `from=2026-12-01&to=2026-12-01&projectId=…` |

### 3. Teknisi tidak bisa membuka halaman ini
**Akun:** Teknisi - `fahri_seed`
**Klik:** `GET /projects/site-attendance`
**Harus terlihat:** ditolak; menu tidak tampil (hak `attendance.read`).

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| 403 | Ditolak | Halaman juga menampilkan "Anda tidak memiliki izin untuk melihat kunjungan lokasi." bila dibuka langsung |

### 4. SDM boleh membuka (tambahan)
**Akun:** SDM - `hr_seed`
**Klik:** `GET /projects/site-attendance`
**Harus terlihat:** 200.

- [x] ✅ Valid  - [ ] ❌ Tidak valid

| Yang terlihat | Seharusnya | Catatan |
|---|---|---|
| 200 | Sama | `role-permission.md` dibuat ulang (868 rute) |

## Daftar perbaikan
| ID | Langkah | Temuan | Sebab (file:baris) | Status | Ditutup (tanggal, commit) |
|---|---|---|---|---|---|
| - | - | Tidak ada | - | - | - |

## Catatan

- Pengembangan berikutnya (permintaan Dafrin): peta tertanam di halaman
  dengan Leaflet, menggantikan tautan Google Maps.
- Seeder tidak diubah: kunjungan lokasi dibuat lewat portal (UAT PH-PORTAL)
  dan seeder portal-demo.
