# Rencana implementasi M11 investor: backend, web-admin, web-investor

Disusun 2026-12-02. Kembali ke [catatan penyesuaian](../README.md).

**Status (2/12, ERP-0254):** dikerjakan dalam **satu PR** (grill Q3), bukan 6 PR,
di branch `feat/erp-0254-m11-investor-portal` di atas branch M11-4. Keputusan
grill Q1–Q29 ada di ADR-0033 bagian "Implementation decisions"; R-4 dijawab
(opsi b, tabel `investor.trusted_devices`), R-7 dijawab (`finance` untuk
web-admin, `investor` untuk portal); R-1, R-2, R-3, R-5, R-6, R-8 dikerjakan
dengan usulan dan tetap terbuka. Bagian dana proyek tidak dikurangkan lagi dari
dasar bagi hasil (Q29). Teks rencana di bawah dibiarkan sebagai acuan desain.

**Status awal: rencana, belum dikerjakan.** Dasar sudah ada di `main` setelah PR
M11-4 (ERP-0248): ADR-0033, schema `investor` (10 tabel), akun dan peran
posting, seeder Budi + Sari, helper jadwal pinjaman. Rencana ini memecah
M11-5, M11-6, dan M11-7 di [`peta-kode-oki.md`](../5-pengerjaan/peta-kode-oki.md)
menjadi PR yang bisa dikerjakan berurutan, untuk **backend**, **web-admin**,
dan **web-investor**.

**Acuan keputusan:** IV-1–IV-18 di
[`rancangan-investor-m11.md`](../3-rancangan/rancangan-investor-m11.md);
G1–G20 di `docs/architecture/decisions/ADR-0033-investor-module.md` dan
[`uat/M11-4.md`](../5-pengerjaan/uat/M11-4.md). Bila rencana ini bertentangan
dengan keputusan itu, keputusan yang menang (A-2).

---

## 1. Siapa memakai apa

| Aktor | Aplikasi | Pekerjaan |
|---|---|---|
| Pemilik (Aqim) | web-admin | Tambah investor + modal awal + undang; buat perjanjian pinjaman dan dana proyek; setujui/tolak request tambah modal dan penarikan; atur pengaturan bagi hasil; hitung, setujui, publikasikan bagi hasil; publikasikan laporan ringkas |
| Keuangan (Bella) | web-admin | Lihat investor dan dana; bayar penarikan, angsuran, bagi hasil, penyelesaian dana proyek (lewat Keuangan/pembayaran) |
| Investor (Budi, Sari) | web-investor | Klaim undangan, masuk (kata sandi + kode email di perangkat baru), lihat dasbor, kirim request tambah modal/penarikan, ekspor PDF/Excel |
| Sistem | backend | Jurnal otomatis lewat Keuangan, pengingat jatuh tempo, notifikasi ke Pemilik dan email ke investor |

## 2. Alur utama

```mermaid
sequenceDiagram
    actor A as Aqim (web-admin)
    actor B as Bella (web-admin)
    actor I as Investor (web-investor)
    participant API as backend /investors
    participant FIN as finance + payment

    A->>API: tambah investor + modal awal (akun kas/bank, bukti)
    API->>FIN: mutasi kas + jurnal Kas / Modal Disetor 3-1000
    A->>API: undang ke portal
    API-->>I: email tautan ke web-investor /invite/<token> (G19)
    I->>API: klaim: buat kata sandi, app role investor
    I->>API: masuk (kata sandi + kode email di perangkat baru, IV-9)
    I->>API: request tambah modal (jumlah, tanggal, bukti) / penarikan
    API-->>A: notifikasi "request investor menunggu"
    A->>API: setujui (pilih akun kas/bank) atau tolak (alasan)
    API->>FIN: tambah modal: jurnal saat disetujui
    B->>FIN: penarikan yang disetujui: bayar
    A->>API: hitung bagi hasil periode -> setujui -> publikasikan
    API->>FIN: akrual 3-4000 / 2-1900
    B->>FIN: bayar per investor
    I->>API: dasbor: dana, saldo, angsuran, bagi hasil + rincian, laporan
```

## 3. Urutan PR

Satu PR = satu tugas (A-8). Nomor ERP dipesan saat branch dibuat.

| No | PR | Isi | Mulai setelah | Pemegang |
|---|---|---|---|---|
| 1 | **M11-5 PR 1** backend investor | Modul `src/app/investor/`: investor, perjanjian, dana (setoran/penarikan), persetujuan, angsuran, nomor, audit, rute admin; kontrak posting di finance; jenis pembayaran investor di payment | M11-4 di `main` | Oki |
| 2 | **M11-5 PR 2** web-admin investor | Ganti halaman "Segera hadir": Daftar investor, detail, form tambah + modal awal, Request masuk, Pinjaman & angsuran, Dana proyek | PR 1 | Oki |
| 3 | **M11-6 PR 1** bagi hasil backend | Pengaturan berversi, hitung periode (rincian lengkap), setujui/bayar/publikasi, penyelesaian dana proyek | PR 1; kontrak margin proyek (Dafrin); jawaban Aqim (O5, O6) | Oki + Dafrin |
| 4 | **M11-6 PR 2** bagi hasil web-admin | Pengaturan bagi hasil, daftar periode, rincian, setujui, bayar, publikasi; laporan ringkas | PR 3 | Oki |
| 5 | **M11-7 PR 1** fondasi web-investor | `packages/ui` (G20), router, auth, i18n, undangan investor ke web-investor (G19), gerbang + guard portal, verifikasi perangkat baru, deploy dev | PR 1, P7-7 (SMTP) | Oki |
| 6 | **M11-7 PR 2** fitur web-investor | Dasbor analitik (3a), request tambah modal/penarikan, riwayat, ekspor PDF/Excel | PR 4, PR 5 | Oki |

PR 5 boleh dikerjakan paralel dengan PR 3–4 karena hanya butuh PR 1.

---

## 4. Backend

### 4.1 Struktur modul (`elysia-module`, `elysia-layered-architecture`)

```text
apps/backend/src/app/investor/
  container.ts            registerInvestor(container)
  index.ts                investorModule() memasang semua controller
  constants/di.ts         token repository/service
  contracts/              zod + interface repository/port
  repositories/           investor, agreement, fund-transaction, installment,
                          profit-sharing, settlement, report, code-numbering
  services/               lihat 4.2
  controllers/            investor-admin.controller.ts (/investors)
                          investor-portal.controller.ts (/investors/portal/v1)
  errors/investor.errors.ts
  queues/installment-due.queue.ts
  utils/loan-schedule.ts  (sudah ada, M11-4)
```

Didaftarkan di `src/index.ts`, dipasang di `src/app/app.ts`.

### 4.2 Service

| Service | Tugas | PR |
|---|---|---|
| `InvestorNumberingService` | Kode `investor`, `agreement`, `fund_transaction`, `profit_sharing_period`, `project_fund_settlement`, `report` dari `investor.code_numberings` | 1 |
| `InvestorService` | Tambah investor **beserta modal awal** dalam satu transaksi (investor, perjanjian modal aktif, setoran `initial` diterima, jurnal); ubah, nonaktifkan; daftar dengan ringkasan dana | 1 |
| `InvestorInvitationService` | Undang/kirim ulang/batal lewat kontrak modul `user` (tipe undangan `investor`, G15/G19); isi `investors.user_id` saat klaim lewat port | 1 (backend), 5 (tautan) |
| `InvestorAgreementService` | Pinjaman (jadwal flat dari `loan-schedule.ts`, G14) dan dana proyek (cek proyek lewat `ProjectLookupService.getProject`); aktifkan saat dana diterima; batal dengan alasan | 1 |
| `InvestorFundService` | Request tambah modal/penarikan (portal), catatan Pemilik, **setujui** (tambah modal: pilih akun kas/bank → `received` + jurnal dalam satu transaksi, G3), **tolak** (alasan), batal oleh investor selama `submitted`; saldo modal tidak boleh negatif (G17) | 1 |
| `InvestorPaymentService` | Bayar penarikan dan angsuran lewat `PaymentService.payNow` (pola M09-18), `markPaid` dari sisi payment | 1 |
| `ExportedInvestorPayableService` | Fasad repository-only untuk payment (`payable`, `markPaid`), memutus siklus DI (pola `ExportedFreelanceWageService`) | 1 |
| `ProfitSharingSettingsService` | Versi baru berlaku di batas periode berikut (G11); validasi kesejajaran kalender | 3 |
| `ProfitSharingService` | Hitung periode: laba bulan terkunci (`ExportedProfitService.closedPeriodProfit` per bulan), rugi dibawa, bagian dana proyek periode itu, cadangan, pool, rata-rata modal harian per investor, saldo kas akhir periode, potongan kas → tertunda (G6–G12); hitung ulang selama draf; setujui (akrual), bayar per baris, publikasi | 3 |
| `ProjectFundSettlementService` | Saat proyek selesai: margin dari kontrak `project`, bagian = margin × bps, pokok kembali; setujui, bayar | 3 |
| `InvestorReportService` | Laporan ringkas tahunan (pendapatan, laba dari laporan keuangan), terbitkan/tarik | 3 |
| `InvestorPortalService` | Semua bacaan portal **dibatasi investor pemilik sesi**: ringkasan, grafik, rincian bagi hasil, pinjaman, proyek didanai, laporan terbit, riwayat; request | 5–6 |
| `InvestorExportService` | Ekspor dasbor PDF (Chromium, kop perusahaan) dan Excel per bagian (pembantu `src/shared/export`), diaudit | 6 |

Semua uang lewat `@ims-erp/common/money` (`percentOf`, `splitEvenly`, ADR-0032).
Pembagian pool ke investor memakai alokasi (`allocate`) supaya jumlah baris =
pool, tanpa selisih sen.

### 4.3 Kontrak lintas modul

| Pemilik | Kontrak | Dipakai untuk | PR |
|---|---|---|---|
| finance | `InvestorLedgerService` (baru, pola `FreelanceWageLedgerService`): `postDeposit`, `postWithdrawal`, `postInstallment`, `postProfitShareAccrual`, `postProfitSharePayment`, `postProjectSettlement`, `reverse*` | Jurnal + mutasi kas; `source_type = investor_fund_transaction` dst. (seperti seeder M11-4); `journal_entries.source_module` tetap `finance` | 1, 3 |
| finance | `cashBankLedgerBalanceAt(organizationId, date)` (baru) | Saldo kas/bank akhir periode (G10) | 3 |
| finance | `ExportedProfitService.closedPeriodProfit` (ada) | Laba per bulan terkunci | 3 |
| payment | `PAYABLE_TYPES` + `investor_withdrawal`, `investor_installment`, `investor_profit_share`, `project_fund_settlement` (migrasi CHECK `payment_allocations`) | Pembayaran Bella | 1, 3 |
| project (Dafrin) | `ProjectLookupService.projectMargin(projectId)` (baru): nilai kontrak, biaya, status selesai | Dana per proyek (G13) | 3 |
| user | Undangan tipe `investor`: buat, kirim ulang, batal, klaim → app role `investor`, callback isi `investors.user_id` | Akun portal | 1, 5 |
| document | Unggah bukti transfer (`proof_document_id`) | Request dan setoran | 1 |
| notification | Templat `investor.request_submitted` (ke Pemilik), `investor.installment_due` (ke Pemilik + Keuangan) | Pemberitahuan | 1 |
| audit | Aksi baru (lihat 4.6) | Jejak | 1, 3 |

### 4.4 Rute

**Admin** (`/investors`, guard `erp+session`):

| Rute | Hak | PR |
|---|---|---|
| `GET/POST /investors`, `GET/PATCH /investors/:id`, `POST /investors/:id/deactivate` | `investor:read/create/update/archive` | 1 |
| `POST /investors/:id/invitations` (+ kirim ulang, batal) | `investor:update` | 1 |
| `GET/POST /investors/agreements`, `POST /investors/agreements/:id/{activate,cancel}` | `capital_commitment:read/create/approve` | 1 |
| `GET /investors/funds` (saring status/arah/investor), `POST /investors/funds` (catat Pemilik) | `capital_deposit:read/create` | 1 |
| `POST /investors/funds/:id/approve`, `/reject` | `capital_deposit:verify` | 1 |
| `POST /investors/funds/:id/pay` (penarikan) | `capital_deposit:post` | 1 |
| `GET /investors/installments`, `POST /investors/installments/:id/pay` | `capital_deposit:read/post` | 1 |
| `GET/POST /investors/profit-sharing/settings` | `profit_distribution:read/calculate` | 3 |
| `GET/POST /investors/profit-sharing/periods`, `.../:id/{recalculate,approve,publish,cancel}`, `.../lines/:id/pay` | `profit_distribution:calculate/approve/pay` | 3 |
| `GET/POST /investors/project-settlements`, `.../:id/{approve,pay}` | `fund_allocation:*` | 3 |
| `GET/POST /investors/reports`, `.../:id/{publish,withdraw}` | `investor_report:*` | 4 |

**Portal** (`/investors/portal/v1`, guard baru `investor-portal`):

| Rute | Hak (`investor_portal`) | PR |
|---|---|---|
| `GET /me` (profil + ringkasan kartu) | `read_commitment` | 5 |
| `GET /me/dashboard?year=` (grafik, rincian, pinjaman, proyek, kinerja, riwayat) | `read_*` | 6 |
| `GET /me/funds`, `POST /me/funds` (request tambah modal / penarikan, multipart bukti), `POST /me/funds/:id/cancel` | `read_deposit`, **baru** `request_deposit`, `request_withdrawal` | 6 |
| `GET /me/export.{pdf,xlsx}?year=` | `read_report` | 6 |

`docs/architecture/role-permission.md` dibuat ulang di setiap PR yang
menambah rute.

### 4.5 Hak role (cek ulang dengan `erp-permissions.ts` saat PR 1)

| Role | Hak investor |
|---|---|
| Pemilik | semua (`investor`, `capital_commitment`, `capital_deposit`, `fund_allocation`, `profit_distribution`, `investor_report`) |
| Keuangan | `investor:read` (sudah), `capital_deposit:read,post`, `profit_distribution:read,pay`, `fund_allocation:read`, `investor_report:read` (sudah ada `create/publish/export`, dicek ulang: publikasi hanya Pemilik sesuai IV-6) |
| Lain | tidak ada; rute induk `/finance/investors` ditutup (OE2, `lib/route-guard.ts`) |
| App role `investor` | `investor_portal:*` + `request_deposit`, `request_withdrawal` |

### 4.6 Aksi audit baru

`investor.created`, `investor.updated`, `investor.deactivated`,
`investor.invited`, `investor_agreement.activated`,
`investor_agreement.cancelled`, `investor_fund.requested`,
`investor_fund.received`, `investor_fund.rejected`,
`investor_fund.approved` (penarikan), `investor_fund.paid`,
`investor_installment.paid`, `profit_sharing_settings.updated`,
`profit_sharing_period.approved`, `profit_sharing_period.published`,
`profit_sharing_line.paid`, `project_fund_settlement.approved`,
`investor_report.published`, `investor_export.performed`. Persetujuan
ditulis dengan `recordInTx` (P7-1); persetujuan oleh pembuat sendiri
(Pemilik) memakai `meta.self_approved` (K1).

### 4.7 Pengingat dan notifikasi

- `queues/installment-due.queue.ts`: harian (`SCHEDULER_ENABLED`), angsuran
  jatuh tempo H-7 dan H-0 → notifikasi Pemilik + Keuangan, isi
  `reminder_sent_at`.
- Request baru dari portal → notifikasi Pemilik.
- Keputusan request (diterima/ditolak/dibayar) → email ke investor.

---

## 5. web-admin

Menu tetap di **Keuangan → Investor** (`components/sidebar/nav-config.ts`
baris 281–295), dengan keterangan menu (RF-28). Halaman "Segera hadir" di
`routes/_authed/finance/investors/` diganti.

| Halaman | Rute | Isi | Role | PR |
|---|---|---|---|---|
| Daftar investor | `/finance/investors/registry` | Tabel (kode, nama, status, akun portal, total modal, sisa pinjaman, dana proyek), cari, tombol **Tambah investor** | Pemilik, Keuangan (baca) | 2 |
| Tambah investor | dialog | Data investor (nama, email, telepon, NPWP, alamat, rekening) + **modal awal** (jumlah, tanggal terima, akun kas/bank, bukti) + centang **kirim undangan** (IV-11) | Pemilik | 2 |
| Detail investor | `/finance/investors/registry/$investorId` | Tab: Profil · Perjanjian · Dana (riwayat setoran/penarikan) · Angsuran · Bagi hasil · Akun portal (status undangan, kirim ulang/batal) | Pemilik, Keuangan | 2 (tab bagi hasil di 4) |
| Perjanjian baru | dialog | Pinjaman: pokok, imbal %/tahun atau nominal, jumlah angsuran, jatuh tempo pertama, **pratinjau jadwal**; dana proyek: proyek (combobox), jumlah, % margin | Pemilik | 2 |
| Request masuk | `/finance/investors/requests` | Daftar request `submitted` (tambah modal / penarikan), bukti; **Setujui** (tambah modal: pilih akun kas/bank + tanggal terima) / **Tolak** (alasan, `reason-dialog`) | Pemilik | 2 |
| Pembayaran investor | `/finance/investors/payables` | Penarikan disetujui + angsuran jatuh tempo + bagi hasil disetujui; tombol **Bayar** (akun kas/bank) | Keuangan, Pemilik | 2 (bagi hasil di 4) |
| Dana proyek | tab di detail + `/finance/investors/project-funds` | Proyek, dana, % margin, status proyek, penyelesaian | Pemilik, Keuangan | 2 (penyelesaian di 4) |
| Pengaturan bagi hasil | `/finance/investors/profit-sharing/settings` | Riwayat versi; versi baru: frekuensi, % investor, cadangan %, kas minimum; tanggal berlaku otomatis = awal periode berikut | Pemilik | 4 |
| Bagi hasil | `/finance/investors/profit-sharing` | Daftar periode + status; **Hitung periode**; rincian langkah (tabel 3a), baris per investor; **Setujui**, **Publikasikan**, **Batal** | Pemilik (Keuangan baca + bayar) | 4 |
| Laporan investor | `/finance/investors/reports` | Laporan ringkas tahunan, terbitkan/tarik | Pemilik | 4 |
| Dasbor | kartu Pemilik | Total dana per bentuk, request menunggu, angsuran jatuh tempo (RD) | Pemilik | 4 |

Aturan bersama: TanStack Form + zod, pesan per isian, konfirmasi baku
(TF-1–TF-3, RF-1–RF-27); uang lewat `MoneyInput`/`formatIdr`; teks bantuan
RF-28–RF-34; locale namespace `finance` (atau namespace baru `investor`,
diputuskan di PR 2). Halaman klaim web-admin `/invite/$token` **menolak
token tipe `investor`** (G19).

---

## 6. web-investor

### 6.1 Fondasi (PR 5)

| Bagian | Isi | Pola |
|---|---|---|
| Paket (G20) | `@ims-erp/ui`, `@ims-erp/locales`, `@ims-erp/common`, `tailwindcss` + `@tailwindcss/vite`, `@tanstack/react-router`, `@tanstack/react-query`, `@tanstack/react-form`, `better-auth` client, `zod`; buang `App.css`, `assets/`, `index.css` templat | `apps/web-employee/package.json` |
| Gaya | `src/index.css` → `@import '@ims-erp/ui/globals.css'`; mode terang/gelap | web-admin |
| Router | `routes/__root.tsx`, `login`, `forgot-password`, `reset-password`, `invite.$token.tsx`, `verify-device.tsx`, `_authed.tsx`, `_authed.index.tsx` (dasbor), `_authed.requests.tsx`, `_authed.profile.tsx` | web-employee |
| Lib | `api-url.ts`, `auth-client.ts`, `query-client.ts`, `investor-api.ts`, `format.ts` (uang dari `@ims-erp/common/money`), `portal-guard.ts` | web-employee |
| i18n | namespace baru `investor` en/id di `packages/locales` + `i18next.d.ts`; uji paritas dan dead keys mencakup web-investor | `packages/locales` |
| Deploy dev | `Dockerfile` + `nginx.conf`, layanan `web-investor` di `docker-compose.yml`, workflow `main-test-and-build-web-investor.yml` dan `main-deploy-web-investor.yml` (nama secret saja) | web-employee |
| Backend | env `INVESTOR_WEB_URL` (`config.loader.ts`, `.env.example`, runbook); CORS + `trustedOrigins` Better Auth memuat alamat portal investor; tautan undangan tipe `investor` ke `${INVESTOR_WEB_URL}/invite/<token>` di `queue-mailer.ts`/`logger-mailer.ts` (G19) | P7-7 |

### 6.2 Masuk dan keamanan (PR 5)

1. **Klaim undangan** di web-investor: kata sandi (+ nama), app role
   `investor`, `investors.user_id` terisi; langsung masuk.
2. **Masuk:** email/username + kata sandi; web-investor menolak akun tanpa
   app role `investor` atau tanpa baris investor aktif ("Akun ini bukan akun
   investor").
3. **Perangkat baru (IV-9), dibatalkan 2/12 (ERP-0256):** kode email 8 digit (`emailOTP` sudah ada,
   5 menit). Mekanisme "perangkat dipercaya" **diputuskan di grill PR 5**:
   (a) plugin `twoFactor` Better Auth dengan OTP email + `trustDevice`
   (butuh kolom/tabel `auth` baru, ditulis tangan, tanpa `auth:generate`), atau
   (b) cookie perangkat bertanda tangan + tabel ERP `auth.trusted_devices`.
4. **Guard `investor-portal`** (baru, pola `employee-portal-guard.ts`): sesi →
   app role `investor` → baris `investor.investors` aktif dengan `user_id`
   sesi → `ctx.investor`. Semua query portal dibatasi `ctx.investor.id`;
   tidak ada id investor di URL (UAT: id lain → 404/403).
5. Gerbang login: web-admin tetap menolak investor-saja (ADR-0018);
   web-employee tetap menolak app role `investor`.
6. Lupa kata sandi: `/forgot-password` dan `/reset-password` (pola PH-PORTAL).

### 6.3 Halaman (PR 6)

| Halaman | Isi |
|---|---|
| **Dasbor** `/` (satu halaman, bagian 3a) | Kepala: nama, saringan tahun, **Ekspor PDF**, **Ekspor Excel** · Kartu: total dana ditanam, saldo modal, sisa pinjaman, bagi hasil tahun ini, total bagi hasil, imbal hasil %, perubahan vs tahun lalu · Grafik: setoran vs bagi hasil per tahun, kumulatif imbal, komposisi dana · Rincian bagi hasil per periode (bisa dibuka, langkah lengkap termasuk tertunda dan potongan kas) · Pinjaman + jadwal (lunas/jatuh tempo/terlambat) · Proyek yang didanai · Kinerja ringkas (laporan terbit) · Riwayat setoran/penarikan |
| **Request** `/requests` | Form **Tambah modal** (jumlah, tanggal transfer, bukti wajib) dan **Penarikan** (jumlah ≤ saldo modal yang tidak sedang diajukan); daftar request dengan status (Diajukan, Diterima, Disetujui, Dibayar, Ditolak + alasan, Dibatalkan); batal selama Diajukan |
| **Profil** `/profile` | Data kontak (baca), ubah kata sandi, perangkat dipercaya (cabut) |

Grafik: komponen grafik ditambahkan ke `packages/ui` (G20, bagian bersama
K11), dipakai juga dasbor web-admin. Nyaman di ponsel; format rupiah
`formatIdr`.

---

## 7. Data seeder (A-10)

| PR | Tambahan |
|---|---|
| 1 | Request seed M11-4 (IVF-SEED-002/003) dibiarkan `submitted` untuk UAT persetujuan; undangan tipe `investor` untuk Budi (user pending); angsuran pertama pinjaman Budi dibayar lewat pembayaran (jurnal pokok + imbal) |
| 3 | Bulan Oktober–Desember 2026 terkunci dengan laba contoh → satu periode kuartal draf; penyelesaian dana proyek draf bila PRJ-DEMO-001 selesai |
| 5 | Budi sudah klaim (kata sandi seed, dicetak seperti akun portal karyawan), Sari belum klaim |
| 6 | Satu laporan ringkas 2026 terbit |

Semua deterministik, idempoten, dijalankan dua kali di database sekali pakai.

## 8. Test dan UAT

| PR | Test | UAT (file `uat/<tugas>.md`) |
|---|---|---|
| 1 | service investor/fund/agreement (modal awal satu transaksi, setuju = jurnal, tolak tanpa alasan 422, penarikan > saldo 422, jadwal), otorisasi rute (`investor-authorization.test.ts`), jurnal per jenis | lewat HTTP + database sekali pakai |
| 2 | komponen form (happy-dom), route guard | browser: tambah Budi + modal awal, undang, setujui/tolak request, bayar angsuran, Keuangan tidak melihat tombol Pemilik |
| 3 | `profit-sharing.service.test.ts`: rugi dibawa, cadangan, pool, rata-rata harian (setoran di tengah periode), potongan kas + tertunda, jumlah baris = pool, frekuensi berganti di batas periode | angka UAT M11-6 di peta kode |
| 4 | halaman bagi hasil | browser: hitung → setujui → publikasi → bayar |
| 5 | guard `investor-portal` (bukan investor 403, investor lain tidak terbaca), tautan undangan ke `INVESTOR_WEB_URL`, web-admin menolak token investor, verifikasi perangkat | browser: email Mailpit → klaim di web-investor → masuk → kode di perangkat baru |
| 6 | portal service (kepemilikan), ekspor diaudit | browser: dasbor, request, ekspor PDF/Excel; ponsel |

Semua PR: typecheck (termasuk `apps/web-investor`), lint, `bun run test`,
locale parity, `validate-dbml` bila skema, `role-permission.md` bila rute.

## 9. Yang perlu diputuskan sebelum/selama pengerjaan

| No | Pertanyaan | Kepada | Menahan |
|---|---|---|---|
| R-1 | Akun usulan 2-2200, 2-2300, 5-1600, 8-4000 (M11-4-O4) | Bella | PR 1 |
| R-2 | Angka awal pengaturan bagi hasil (M11-4-O5) | Aqim | PR 3 (data) |
| R-3 | Aturan margin dana proyek (M11-4-O6) + kontrak `projectMargin` (O7) | Aqim, Dafrin | PR 3 |
| R-4 | Mekanisme perangkat dipercaya: `twoFactor` Better Auth atau tabel ERP (6.2 butir 3) | grill PR 5 | PR 5 |
| R-5 | Domain portal investor (`INVESTOR_WEB_URL`) di server uji/produksi | Aqim (X-7) | deploy PR 5 |
| R-6 | Apakah investor boleh membatalkan request sendiri (usulan: ya, selama Diajukan) dan batas penarikan per periode | Aqim | PR 1 |
| R-7 | Namespace locale: `finance` atau `investor` untuk web-admin | grill PR 2 | PR 2 |
| R-8 | Isi laporan ringkas yang dipublikasikan (M11-4-O8) | Aqim | PR 4 |

## 10. Catatan terbuka setelah ERP-0254 (2/12)

Kode M11-5–M11-7 sudah dibangun dan di-push
(`feat/erp-0254-m11-investor-portal`, 4 commit, di atas branch M11-4). Butir
di bawah belum selesai. Status: **terbuka** kecuali disebut lain. Rincian per
tugas juga ada di bagian "Butir terbuka" file UAT
[`M11-5`](../5-pengerjaan/uat/M11-5.md), [`M11-6`](../5-pengerjaan/uat/M11-6.md),
[`M11-7`](../5-pengerjaan/uat/M11-7.md).

### 10.1 Keputusan orang (kode sudah memakai usulan)

| No | Butir | Kepada | Yang dibangun sekarang | Letak kode bila berubah |
|---|---|---|---|---|
| T-1 (R-1) | Akun investor: 2-2200 Utang Pinjaman Investor, 2-2300 Dana Proyek Investor, 5-1600 Bagi Hasil Dana Proyek, 8-4000 Beban Imbal Pinjaman Investor; dipakai bersama 3-1000, 3-4000, 2-1900 | Bella | Akun dan aturan posting di-seed; bisa dipetakan ulang dari halaman aturan posting tanpa ubah kode | `apps/backend/src/app/finance/constants/posting-roles.ts` (`DEFAULT_POSTING_RULE_CODES`), seeder bagan akun |
| T-2 (R-3) | Aturan margin dana proyek | Aqim | Sementara: nilai kontrak − biaya proyek yang tidak di-void, hanya proyek `closed`; margin ≤ 0 → bagian 0, pokok tetap kembali | `ProjectLookupService.projectMargin`, `IProjectRepository.costTotal` |
| T-3 | Tinjauan kode `projectMargin` (modul project milik Dafrin) | Dafrin | Ditambahkan oleh PR ini dengan test di `project.service.test.ts` | `apps/backend/src/app/project/services/project-lookup.service.ts`, `repositories/project.repository.ts` |
| T-4 (R-6) | Batal request dan batas penarikan | Aqim | Investor boleh batal selama Diajukan; tanpa batas selain saldo modal − penarikan yang masih Diajukan/Disetujui | `InvestorFundService` (`requestFromPortal`, `cancelByInvestor`) |
| T-5 | Definisi kartu imbal hasil % di dasbor portal | Aqim | (bagi hasil periode terbit + imbal pinjaman dibayar + bagian dana proyek dibayar) ÷ total uang yang pernah diterima × 100; perubahan vs tahun lalu = imbal tahun ini dibanding tahun lalu, `null` bila tak ada dasar | `apps/backend/src/app/investor/utils/portal-figures.ts` |
| T-6 (R-2) | Angka asli pengaturan bagi hasil | Aqim | Seed demo: kuartalan, pool 30%, cadangan 20% (diubah 2/12, sama dengan seed), kas minimum Rp 50.000.000 (diisi ulang Aqim lewat halaman Pengaturan bagi hasil) | data, bukan kode |
| T-7 (R-8) | Isi laporan ringkas tahunan | Aqim | Minimal: pendapatan, laba setelah pajak, bagi hasil tahun itu (`reports.profit_shared`), catatan Pemilik | `InvestorReportService` |
| T-8 (R-5) | Domain portal investor di server uji/produksi | Aqim (X-7) | Env `INVESTOR_WEB_URL` (dev `http://localhost:5175`), masuk CORS dan `trustedOrigins`; compose memakai port 8082 | `.env` server, `cors.json` |
| T-9 | Hak role Keuangan untuk laporan investor turun ke baca saja (sebelumnya buat/terbitkan/ekspor, P7-4) | Aqim | Mengikuti IV-6: terbitkan hanya Pemilik | `packages/common/src/authorization/erp-permissions.ts` (grant `finance`) |

### 10.2 Pekerjaan teknis yang belum dikerjakan

| No | Butir | Usulan | Catatan |
|---|---|---|---|
| T-10 | Nomor ERP-0248 milik M11-4 bentrok dengan PR #257 (sudah merge) | Beri M11-4 nomor baru (berikutnya yang bebas, sekarang ERP-0255) lewat commit dokumen di branch M11-4 (backlog, progress, features, peta kode, UAT, ADR), tanpa menulis ulang riwayat; nama folder migrasi `20261201222939_erp0248_investor_schema` tetap (nama historis, mengganti nama merusak database yang sudah migrasi); lalu rebase branch ERP-0254 | Perlu persetujuan pengguna |
| T-11 | Urutan PR | Buka PR M11-4 dulu (tinjauan menutup M11-4-O1 ADR-0033 dan O3 `percentOf`); setelah merge, rebase `feat/erp-0254-m11-investor-portal` ke `main` dan buka PR-nya | Tautan: `https://github.com/okifirsyah404/ims-erp/pull/new/feat/erp-0254-m11-investor-portal` |
| T-12 | Data contoh bagi hasil di seeder | Kuartal Jul–Sep 2026: jurnal pendapatan/beban contoh, bulan dikunci, satu periode dihitung lewat service asli (draf), satu laporan ringkas 2026 draf | Tanpa ini halaman bagi hasil dan bagian bagi hasil di portal kosong pada data seed |
| T-13 | Unggah bukti transfer dari web-admin | Endpoint admin yang menyimpan dokumen seperti portal (`investor_transfer_proof`), dipakai di form modal awal, aktifkan perjanjian, setoran Pemilik, setujui request | Opsional; bukti dari portal sudah tersimpan dan tampil |
| T-14 | Pembersihan lingkungan uji | Hapus database `ims_erp_scratch_m11p` di container Postgres lokal dan container `ims-erp-scratch-redis` | Docker berhenti merespons saat akhir sesi 2/12 |

### 10.3 Uji yang belum dijalankan

| No | Butir | Catatan |
|---|---|---|
| T-15 | UAT browser M11-5 (layar investor, request, pembayaran), M11-6 (hitung → setujui → publikasi → bayar), M11-7 (email Mailpit → klaim di web-investor → masuk → kode perangkat → dasbor → ekspor) | Tidak dijalankan atas permintaan pengguna; semua langkah otomatis Valid |
| T-16 | PDF ekspor portal dengan Chromium sungguhan | Tanpa Chromium endpoint PDF menjawab 503 (`investor.export.unavailable`); Excel selalu jalan |

### 10.4 Dicatat, tidak perlu tindakan

- Jurnal investor tetap `source_module = finance` (`source_type` investor), karena
  `JOURNAL_SOURCE_MODULES` tidak diperlebar (ADR-0033).
- Rute `POST /investors/portal/v1/me/funds` memeriksa hak (`request_deposit` /
  `request_withdrawal`) di handler menurut arah, sehingga `role-permission.md`
  tidak menampilkan hak pada baris itu.
- Bagian dana proyek pada periode bagi hasil hanya keterangan (Q29): sudah
  termasuk di laba lewat beban 5-1600.
