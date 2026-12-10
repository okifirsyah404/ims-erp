# Rencana Gudang + Inventaris (global dulu, lalu 2 subagent, micro commit)

Acuan: `docs/adjustment/spec/web-admin-adjustment.md` (Side Nav, All User
Interface, Address forms, WA-5, WA-7, WA-8, WA-9, WA-10),
`docs/adjustment/spec/backend-adjustment.md` (BE-2, BE-8, BE-9, BE-10, BE-11),
`docs/adjustment/spec/database-adjustment.md` (DB-2, DB-7, DB-8, DB-9),
`docs/architecture/decisions/ADR-0036-catalog-and-serial-tables.md`.

Branch: `fix/adjustment-warehouse-inventory` (tree bersih, HEAD `3ae6bf70`).
ID backlog terakhir: `ERP-0274`.

## 1. Keputusan

| No | Keputusan |
| --- | --- |
| Q1 | Dua subagent, split vertikal: W = Warehouse, PI = Product + Inventory. |
| Q2 | Fondasi backend product/inventory wajib. WA-5/9/10 fase terakhir, boleh ditunda. |
| Q3 | Address forms prasyarat, tetapi **dikerjakan main agent di awal**, bukan subagent. |
| Q4 | Subagent mulai setelah fondasi global selesai. |
| Q5 | Satu worktree, satu branch; file bersama satu penulis per fase. |
| Q6 | Dokumen rencana hanya di `C:\Users\okifi\.opencode\plan`. |
| Q7 | Migrasi append-only per schema. |
| Q8 | Backend: `test`/`lint`/`typecheck`/`validate-dbml`. UI: UAT browser + file UAT. |
| Q9 | BE-2-1 + DB-2-1 full, 8 tabel alamat, semua modul, 3 app, letterhead. |
| Q10 | **Tanpa centroid/boundary.** DB-2-2 dan BE-2-2 dibuang total. Cukup point pick; titik salah = tanggung jawab user. |
| Q11 | Main agent mengerjakan seluruh fondasi global lebih dulu. |
| Q12 | PI: stock/unit dulu, katalog/detail menyusul. |
| Q13 | Slice 0 DB-8-1 satu PR; migrasi per schema. |
| Q14 | Main agent orkestrasi, memegang gerbang, commit, dan `progress.md`. |
| Q15 | WA-7 baru mulai setelah full BE-2-1 selesai. |
| Q16 | Reseed saja, tanpa backfill alamat lama. |
| Q17 | Drop 8 tabel alamat digabung ke commit terakhir fondasi global. |
| Q18 | web-admin + web-employee + web-customer-portal + ekspor/letterhead ikut fondasi. WA-3-1 sites UI dan portal site routes ditunda. |
| Q19 | Satu `ERP-*` per fase, mulai `ERP-0275`. |
| Q20 | BE-8-2 dikerjakan PI; CRUD gudang + WA-7 dikerjakan W. |
| Q21 | Urutan cutover alamat: location/service → warehouse → company → customer → supplier → project → HR → web+drop. |
| Q22 | Satu penulis migrasi (`docs.dbml` + schema + generate + snapshot) pada satu waktu. |
| Q23 | UI foundation (Stepper + Leaflet picker) dikerjakan main agent di awal. |
| Q24 | **Micro commit:** satu commit setiap fase selesai dan gate-nya hijau. Tidak ada commit WIP. |
| Q25 | Main agent satu-satunya yang menjalankan `git commit` (menghindari dua penulis index/`progress.md`). Subagent bekerja, lalu melapor. |

**Deviasi spec:** DB-2-2 dan BE-2-2 dibatalkan owner 2026-12-06. Saat eksekusi,
catat di `progress.md` dan perbarui tabel Status check di
`database-adjustment.md` + `backend-adjustment.md`.

## 2. Kondisi kode sekarang

- Warehouse: CRUD + `PATCH /:id`, `PUT/DELETE /:id/address`, link organisasi,
  manager, storage, image; `warehouse_addresses` tabel sendiri.
- Inventory: `items`, `item_serials`, `stocks` untuk semua jenis; `/products`
  melayani product/component/material.
- Product: `product.products`, `product_components`, `product_categories`.
- `location.*` belum punya `addresses`; 8 tabel alamat masih hidup. Tidak ada
  centroid/boundary dan tidak akan ditambahkan.
- `packages/ui` belum punya Stepper; `AddressLocationPicker` belum ada.
- `list-state-store`, `PaginationControls`, `DataTable`, `RowActions`, `Empty`,
  `Skeleton` sudah ada di web-admin.
- BE-8/9, DB-8/9, WA-7/8 = `not started`.

## 3. Model eksekusi

### 3.1 Pembagian

| Pelaku | Wilayah | Kapan |
| --- | --- | --- |
| Main agent | Fondasi global: location, AddressService, cutover 8 modul, web alamat 3 app, Stepper, Leaflet picker, drop tabel lama | Fase 0, serial |
| Subagent W | Warehouse backend (`BE-8-1`, `BE-8-3`, `DB-7-1`) + halaman `WA-7-1`, `WA-7-2` | Fase 1, async |
| Subagent PI | Database product/inventory, `BE-9`, `BE-10-1`, `BE-11-1`, `BE-8-2`, halaman `WA-5`, `WA-8`, `WA-9`, `WA-10` | Fase 1, async |

Main agent tidak mengerjakan halaman warehouse/product/inventory; subagent
tidak mengerjakan location/address/Stepper/Leaflet.

### 3.2 Aturan fase dan micro commit

1. Satu fase = satu unit yang bisa diverifikasi sendiri (satu migrasi, satu
   service, satu halaman, satu dialog).
2. Fase selesai hanya bila gate-nya hijau.
3. Main agent menulis entri `progress.md`/`backlog.md`/`features.md`, lalu
   `git add` file fase itu dan `git commit` dengan Conventional Commit.
4. Satu commit berisi: kode + test + locale + docs + entri progress fase itu.
5. Tidak ada commit WIP, tidak ada commit gabungan dua fase, tidak ada commit
   yang meninggalkan typecheck/test merah.
6. Subagent bekerja async, tetapi commit diserialisasi oleh main agent
   (Q25). Subagent melapor: file berubah, command gate, hasil, sisa risiko.
7. PR dibuka setelah semua fase selesai (satu branch), atau lebih awal bila
   pemilik minta review bertahap; commit history tetap per fase.

### 3.3 Gate per fase

| Jenis fase | Gate |
| --- | --- |
| Database | `docs.dbml` → schema → migrasi → `gen-logical-references.ts` → `validate-dbml.ts` `OK`; migrate + seed 2x di DB lokal yang boleh di-drop; backend test |
| Backend | `bun run test` workspace, `bun run lint`, typecheck, OpenAPI, `gen-role-permission.ts`, test otorisasi/ownership baru |
| UI | Gate backend + `bunx tsc -p tsconfig.app.json --noEmit` + locale parity/dead-key + UAT browser + file `docs/adjustment/5-pengerjaan/uat/<ERP>-<slug>.md` |
| Alamat | Gate backend + UAT form di 3 app + cek letterhead/ekspor memakai alamat `default` |

### 3.4 Antrian dan file bersama

- **Migrasi:** satu jendela pada satu waktu. Urutan: `ERP-0302` (location) →
  `ERP-0309` (drop 8 tabel) → `ERP-0315` (product/inventory) →
  `ERP-0316` (sale/procurement/finance/project/ticket) → `ERP-0311`
  (warehouse organizations) → fase migrasi berikutnya.
- **`routeTree.gen.ts`:** regenerate tepat sebelum commit fase yang mengubah
  route; tidak dua stream bersamaan.
- **File bersama:** `nav-config.ts`, `packages/locales/src/*/nav.ts`,
  `app/app.ts`, `src/index.ts` ditulis pemilik fase. Fase 0 tidak menyentuh
  nav inventory.
- **Larangan:** subagent tidak mengedit `docs/plan/*`, tidak commit, tidak
  push, tidak mengubah fase milik stream lain.

## 4. Fase 0 — Fondasi global (main agent, serial)

Setiap baris = satu fase = satu commit. Tidak ada subagent.

> **Penomoran ulang 2026-12-07:** ID fase G3..I13 digeser +25 (ERP-0277..0302 → ERP-0302..0327) karena main sudah memakai ERP-0277..0301. Pesan commit lama dan nama folder migrasi (`erp0277` … `erp0296`) tetap memakai nomor lama.

| Fase | ERP | Isi | Commit |
| --- | --- | --- | --- |
| G1 | 0275 | `packages/ui` Stepper + `components/form/step-tracker.tsx`; animasi `tw-animate-css`, reduced-motion; cek `TooltipProvider` di `MainLayout` | `feat(ui): add stepper and step tracker` |
| G2 | 0276 | `packages/map` baru (leaflet + react-leaflet) + `AddressLocationPicker` pin-pick: klik/drag, input lat/long, combobox manual; tanpa fly-to/reverse/geocode; `VITE_MAP_TILE_URL` + `.env.example` + OSM attribution; lazy client-only | `feat(map): add address location picker` |
| G3 | 0302 | DB-2-1 step 1: `location.addresses` (tags, `default` partial unique, point, checks, index), `owner_type` kanonik 8 nilai, tanpa `organization_id`; docs.dbml + migrasi `location` | `feat(database): add polymorphic location addresses` |
| G4 | 0303 | BE-2-1 `AddressService` (`listByOwner/get/create/update/softDelete/setDefault/measureDistances`), normalisasi tag, point sekali tulis; tanpa endpoint alamat generik | `feat(location): add shared address service` |
| G5 | 0304 | Cutover warehouse ke `location.addresses` + adaptasi web minimal (list/detail/form); route `PUT/DELETE /:id/address` tetap sampai W1; seeder warehouse | `refactor(warehouse): read addresses through location` |
| G6 | 0305 | Cutover company + letterhead backend + halaman print/ekspor; seeder company | `refactor(company): use shared addresses in letterhead` |
| G7 | 0306 | Cutover customer person/company + import + invitation; adaptasi form customer | `refactor(customer): use shared addresses` |
| G8 | 0307 | Cutover supplier person/company + import; adaptasi form supplier | `refactor(supplier): use shared addresses` |
| G9 | 0308 | Cutover project (tag `site`/`default`, `measureDistances` pindah) + HR employee; adaptasi halaman project/employee; seeder | `refactor(project,human-resource): use shared addresses` |
| G10 | 0309 | Web address forms 3 app (customer, supplier, warehouse, company profile, employee, claim, web-employee, portal), tag picker + `Set as default`; drops: 8 tabel alamat + `project.projects.address_id`; hapus key `kind`/primary | `feat(web): move address forms to shared shape` |

Gate akhir Fase 0: typecheck + test + lint + locale + `validate-dbml.ts` `OK` +
UAT alamat 3 app. Baru subagent dipanggil.

## 5. Fase 1 — Subagent

Fase W dan PI berjalan async. Commit tetap dilakukan main agent setelah gate
fase hijau.

### 5.1 Subagent W — Warehouse

| Fase | ERP | Isi | Butuh | Commit |
| --- | --- | --- | --- | --- |
| W1 | 0310 | BE-8-1: `PUT /warehouses/:id` satu body + satu transaksi + satu audit; hapus `PATCH` + `PUT/DELETE /:id/address`; update `lib/warehouse-api.ts` | G10 | `feat(warehouse): update warehouse and address in one put` |
| W2 | 0311 | BE-8-3 + DB-7-1: hapus link organisasi gudang, ganti cek jadi "warehouse live", `/warehouses/linked` semua live, hapus tab/helper web; migrasi drop `warehouse_organizations` | G10 | `refactor(warehouse): remove organization links` |
| W3 | 0312 | WA-7-1: dialog create 2 langkah (StepTracker + AddressLocationPicker), tanpa switch active, `WarehouseDataFields`/`WarehouseAddressFields`, `WarehouseEditDialog`, hapus route edit + crumb, row action buka dialog, nav/locale | W1, W2, G1, G2 | `feat(web): add two-step warehouse create and edit dialogs` |
| W4 | 0313 | WA-7-2 bagian address card + map read-only, person in charge section, skeleton, locale, hapus tab Organizations; section 1/3 ditunda | W3 | `feat(web): add warehouse address and person in charge sections` |
| W5 | 0314 | WA-7-2 section 1 (count + goods value) dan section 3 (tab full-width berikon unit/material/storage) memakai `unit-stock-table`/`material-balance-table` PI | W4, I8 | `feat(web): complete warehouse detail with units and value` |

### 5.2 Subagent PI — Product + Inventory

| Fase | ERP | Isi | Butuh | Commit |
| --- | --- | --- | --- | --- |
| I1 | 0315 | DB-8-1 + DB-8-2 + DB-8-3 + DB-9-1 schema `product` + `inventory`: `product_models`/`product_units`/`component_models`/`component_units`, kategori inventory, stok material, `installed_components`, seeders unit/install/stok | G10 | `feat(database): split catalogs and units per kind` |
| I2 | 0316 | DB-8-1 lanjutan: `item_type`+`item_id` (+ unit id) di 19 tabel `sale`/`procurement`/`finance`/`project`, `ticket.tickets.product_unit_id`/`component_unit_id`; seeders; update module-ownership, table count, `AGENTS.md` | I1 | `feat(database): reference catalog items and units in documents` |
| I3 | 0317 | BE-9-1 inti product/inventory: katalog per jenis, `GET/POST /:id/units`, `GET/PATCH /:unitId`, create with first unit, `storageWarehouseId` per status, transisi status, composition CRUD paginated, hapus `productKind`, `unitsInStock`, opening import per katalog; adaptasi minimal web list | I2 | `feat(product,inventory): add per-kind catalogs and unit endpoints` |
| I4 | 0318 | BE-9-2 material storage warehouse (guard semua jalur tulis, `storableIn`, archive ditolak) + BE-9-3 kategori component/material; wiring kategori web minimal | I3 | `feat(inventory): add material warehouse and category routes` |
| I5 | 0319 | BE-10-1 install/remove component units + BE-11-1 service history per unit | I4 | `feat(product,ticket): install component units and track service` |
| I6 | 0320 | BE-9-1 ekor sale + procurement: quotation/order/invoice/PR/PO/receipt/return pindah `itemType`+`itemId`, receipt membuat unit per serial + supplier warranty, delivery memilih unit, return memakai unit yang sama, movement unit, stock receive/issue/adjust unit-aware; adaptasi web item picker | I5 | `feat(sale,procurement,inventory): move documents to units` |
| I7 | 0321 | BE-9-1 ekor finance + project: supplier bill items, journal lines, lead items; transaksi lintas modul; adaptasi minimal web | I6 | `feat(finance,project): reference catalog items and units` |
| I8 | 0322 | BE-8-2 + tabel bersama: `GET /products/units`, `GET /inventory/component-units`, `GET /stock` material-only + `averageCost`/`totalValue`, `GET /stock/valuation` split, count `GET /warehouses/:id`; `unit-stock-table.tsx` + `material-balance-table.tsx`; WA-8-7 stock tabs + dialog receive/issue | I7 | `feat(warehouse,inventory): add unit stock lists and valuation` |
| I9 | 0323 | Side Nav + route moves + WA-8-1/8-4: rebuild nav Inventory, `/products/list`, `components/list`, `materials/list`, `/inventory/stock/list`; hapus value/receive/issue pages, crumb, locale; update `build-crumbs`, `itemListLink`, dashboard links, duplikasi route adjust | I8 | `feat(web): rebuild inventory nav and stock pages` |
| I10 | 0324 | WA-8-1/8-4 list + dialog create 2 langkah (component first unit, material opening qty + storage warehouse), import template icon | I9 | `feat(web): add component and material catalogs` |
| I11 | 0325 | WA-5-2/5-4 + WA-8-2/8-14: detail product/component per section, gallery, composition, units, add/edit unit dialog, unit detail product/component, install/remove UI, link unit | I10 | `feat(web): add product and component unit details` |
| I12 | 0326 | WA-8-12/8-13 kategori component/material + combobox/filter per kind | I11 | `feat(web): add component and material categories` |
| I13 | 0327 | WA-5-1/5-3, WA-9-1/9-2, WA-10-1, WA-8-10/8-11, import product per unit, locale sisa | I12 | `feat(web): complete product, receipt and delivery pages` |

## 6. Peta halaman → fase

| Halaman | Fase |
| --- | --- |
| WA-7-1 warehouses | W3 |
| WA-7-2 warehouse detail | W4 + W5 |
| WA-8-1 components | I10 |
| WA-8-2 component detail | I11 |
| WA-8-3 component edit | I13 |
| WA-8-4 materials | I10 |
| WA-8-5 material detail | I11 |
| WA-8-6 material edit | I13 |
| WA-8-7 stock | I8 + I9 |
| WA-8-8/8-9 receive/issue | I8 |
| WA-8-10/8-11 adjust/movements | I13 |
| WA-8-12/8-13 categories | I12 |
| WA-8-14 component unit detail | I11 |
| WA-5-1 products | I13 |
| WA-5-2 product detail | I11 |
| WA-5-3 product edit | I13 |
| WA-5-4 product unit detail | I11 |
| WA-9-1/9-2 goods receipts | I13 |
| WA-10-1 sales deliveries | I13 |

Side Nav dalam rencana: edit gudang dihapus (W3), blok Inventory dibangun
ulang (I9), Inventory Value dihapus (I9), kategori baru (I12). Side Nav lain
(Reports, Projects, Integrations, Administration, HR) di luar scope.

## 7. Standar per jenis fase

### 7.1 Database

1. Baca `docs/database/` (Gate 1), catat yang dilewati.
2. `docs.dbml` dulu, lalu schema, lalu satu migrasi append-only per schema.
3. `gen-logical-references.ts` + `validate-dbml.ts` → `OK`.
4. Seeder deterministik + idempoten (jalan 2x).
5. Migrate + seed di DB lokal yang boleh di-drop; jangan edit migrasi lama.
6. `location.addresses`: tanpa `organization_id`; `owner_type` 8 nilai; `tags`
   kanonik + normalisasi; `default` partial unique; tanpa endpoint generik.

### 7.2 Backend

- Controller HTTP; service use case; repository query.
- Lintas modul lewat contract/service DI; cross-module id nullable, tanpa FK.
- Uang `@ims-erp/common/money`; datetime unix ms.
- Guard izin + ownership server-side; daftar unit menghormati scope PIC.
- OpenAPI + `gen-role-permission.ts`; test otorisasi/ownership/validasi.
- Setiap perubahan shape endpoint **wajib** memperbarui pemanggil web minimal
  di fase yang sama; tidak meninggalkan aplikasi merah.

### 7.3 UI

- Create/Add dialog + ikon; row action ikon + Tooltip + `aria-label`.
- `Card`, `Empty` berikon, `Skeleton`, `DataTable` + `ServerSortHeader`,
  `PaginationControls` + `TPaginationMeta`, filter dropdown.
- State list di `useListState`; page reset saat filter/sort berubah.
- Multi-step pakai `StepTracker`; validasi per langkah; simpan sekali.
- Item picker memilih katalog; unit hanya di delivery/issue/receive/adjust/
  install.
- Locale `en`+`id`; hapus key mati; route/crumb/link tidak yatim.
- UAT browser + file UAT per fase UI.

### 7.4 Address forms (G2, G4, G10)

- Satu `AddressLocationPicker` di `packages/map`; pin opsional.
- Tanpa fly-to, reverse, geocode, approximate, warning jarak.
- Combobox manual; map ikut pin/lat-long; teks diketik manual. Tidak saling
  mengisi.
- Leaflet: `VITE_MAP_TILE_URL`, atribusi OSM, CSS sekali, ikon diimpor,
  client-only, lazy-load.
- Tag picker + `Set as default`; ekspor/letterhead baca alamat `default`.
- Titik salah = tanggung jawab user.

## 8. Paralel dan dependensi

- W1/W2 bisa mulai setelah G10; tidak butuh tabel unit.
- W3 setelah W1+W2+G1+G2.
- W5 menunggu I8 (BE-8-2 + tabel bersama).
- I1 setelah G10; I3 setelah I1+I2; I8 setelah I7.
- I9 setelah I8; I10 setelah I9; I11 setelah I10; I12 setelah I11; I13
  setelah I12.
- W dan PI boleh async, tetapi:
  - hanya satu jendela migrasi (Q22);
  - `routeTree.gen.ts`/`nav.ts` hanya satu penulis per fase (W hanya route
    gudang; PI hanya route inventory);
  - commit oleh main agent, bukan dua subagent.

## 9. Risiko

| Risiko | Mitigasi |
| --- | --- |
| Fase 0 besar dan serial | Dipecah 10 fase + commit per fase; gate tiap fase |
| Full BE-2-1 menyentuh 8 modul/3 app | Cutover per modul (G5–G9), web akhir (G10) |
| Aplikasi merah antar fase | Aturan shape-endpoint: pemanggil web ikut fase yang sama |
| 19 tabel + ticket | I1/I2 satu PR-style run, migrasi per schema, test per modul |
| Transaksi lintas modul receipt | Satu pola tx lewat contract; test rollback |
| Migrasi/routeTree/doc bentrok | Antrian satu penulis; commit diserialisasi |
| Tanpa fly-to/geocode | Diterima owner; tidak ada validasi wilayah |
| Leaflet SSR/bundle | Lazy client-only, CSS sekali |
| OSM tile policy | Env var tile + atribusi |
| Reseed menghapus data lokal | Diterima (belum deploy) |

## 10. Status

Fase 0 = 10 commit (G1–G10). Fase 1 W = 5 commit, PI = 13 commit. Total 28
commit, satu branch, satu PR di akhir (atau review bertahap bila diminta).

Mulai: G1 (ERP-0275) → G2 → ... → G10; lalu subagent W dan PI.

## 11. Update dokumen

- `progress.md`: entri per fase (tanggal, command, hasil) di commit fase itu.
- `backlog.md` + `features.md`: status `ERP-*` di commit fase itu.
- `docs/adjustment/5-pengerjaan/uat/<ERP>-<slug>.md`: file UAT per fase UI.
- `docs/database/`: `docs.dbml` + generator + validator di fase schema.
- Tabel Status check di `docs/adjustment/spec/*` diperbarui saat fase merge.

Hanya main agent yang menulis `progress.md`/`backlog.md`/`features.md` dan
melakukan commit.
