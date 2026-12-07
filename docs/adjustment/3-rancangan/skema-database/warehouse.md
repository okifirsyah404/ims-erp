# Schema warehouse

Data fisik gudang: gudang, alamatnya, rak/lokasi simpan, foto, penanggung jawab, dan pengaturan per gudang.

- **Modul/pemilik:** M05 (Inventaris & Pembelian), programmer B.
- **Backend:** `apps/backend/src/app/warehouse/` (dipisah dari `inventory` oleh ADR-0026). Drizzle: `apps/backend/drizzle/schemas/warehouse.schema.ts`.
- **Lingkup:** semua gudang global; `warehouses.organization_id` dibekukan NULL (ADR-0010). Dengan satu organisasi (ADR-0031) semua gudang hidup tersedia untuknya; tabel `warehouse_organizations` dihapus (DB-7-1, ERP-0311). Menulis data gudang hanya untuk admin aplikasi.

## Tabel

| Tabel | Fungsi | Kolom penting | Status (vocabulary) |
|---|---|---|---|
| `warehouses` | Master gudang | `code`, `name`, `responsible_employee_id`, `is_default`, `image_object_key` | `is_active` (boolean) |
| `warehouse_images` | Galeri foto gudang (maks. 10) | `warehouse_id`, `object_key`, `sort_order` | — |
| `warehouse_addresses` | Alamat gudang, tepat 1:1 | `warehouse_id` (unik), `address_line`, `rt`, `rw`, `village_id`, `latitude`, `longitude` | — |
| `warehouse_storages` | Rak/lokasi simpan, satu level (gudang → rak) | `warehouse_id`, `code`, `bin_type`, `capacity` | `is_active` (boolean) |
| `warehouse_managers` | Penanggung jawab gudang per pengguna (ADR-0017); bukan role, tidak memberi hak operasi stok | `warehouse_id`, `user_id`, `assigned_by` | — |
| `warehouse_settings` | Pengaturan per gudang | `warehouse_id`, `setting_key` | `value_type`: string, number, boolean, json, date |
| `settings` | Pengaturan modul | `setting_group`, `setting_key` | `value_type` sama |
| `code_numberings` | Seri kode gudang | `code_type`, `pattern` | `reset_policy`: never, yearly, monthly |

## Relasi

Foreign key di dalam schema: semua tabel anak → `warehouses.id` dengan `delete: cascade` (`warehouse_addresses`, `warehouse_images`, `warehouse_storages`, `warehouse_managers`, `warehouse_settings`). Unik: (warehouse_id, code) rak; (warehouse_id, user_id) manajer.

### Referensi lintas modul

| Kolom | Target | Diperiksa oleh |
|---|---|---|
| `warehouses.responsible_employee_id` | `human_resource.employees` | `ExportedEmployeeService.findEmployeeById` |
| `warehouse_addresses.village_id` | `location.villages` | `ExportedLocationService.assertVillage` |
| `warehouse_managers.user_id`, `assigned_by` | `auth.users` | Modul `user` / sesi |

Yang merujuk ke sini: `inventory.movements/stocks/item_serials/items/stock_adjustments`, `procurement.goods_receipts`, `procurement.purchase_returns`, `sale.delivery_notes`, `sale.returns` (gudang dan rak). Kontraknya `ExportedWarehouseService`: `warehouseExists`, `warehouseIsActive`, `storageInWarehouse` (rak harus milik gudang yang sama), `organizationScope`, `idsInScope`, `getNameMap`, `hasAddress`.

## Alur data

1. **Buat gudang** (admin aplikasi): insert `warehouses` + `warehouse_addresses` (1:1); kode kosong → `code_numberings` (`warehouse`).
2. **Tambah rak**: insert `warehouse_storages`.
3. **Tunjuk penanggung jawab**: insert `warehouse_managers`.
4. **Dipakai transaksi**: BPB, surat jalan, retur, dan penyesuaian memilih gudang + rak; modul lain memanggil `warehouseIsActive` dan `storageInWarehouse` sebelum menulis `inventory.movements`. Saldo stok tidak disimpan di sini (S2).

```mermaid
erDiagram
    warehouses ||--|| warehouse_addresses : "alamat"
    warehouses ||--o{ warehouse_storages : "rak"
    warehouses ||--o{ warehouse_managers : "penanggung jawab"
    warehouses ||--o{ warehouse_images : "foto"
```

## Penomoran

| `code_type` | Singkatan | Pola bawaan | Reset |
|---|---|---|---|
| `warehouse` | WH | `{TYPE}-{COMPANY}-{SEQ:4}` (contoh WH-IMS-0001) | never |

## Catatan dan temuan

- **Parity:** kolom dan tipe sama (validator OK). Drizzle punya indeks unik parsial "satu gudang default" (`is_default`) per lingkup yang tidak ditulis di dbml.
- `warehouses.image_url` adalah kolom lama yang tidak lagi ditulis atau dibaca (diganti `image_object_key`); dipertahankan karena migrasi append-only.
- `warehouses.organization_id` selalu NULL; kolomnya tetap ada hanya untuk riwayat ADR-0010.
- **Halaman Gudang hanya untuk admin aplikasi** (A2, M05 A11). Role Gudang tidak bisa menambah rak sendiri.
- Link gudang-organisasi (ADR-0010, ERP-0031) dihapus oleh DB-7-1 / BE-8-3 (ERP-0311): pengecekan "gudang tertaut" diganti "gudang hidup" (ada, belum soft delete).

## Perubahan mendatang

| Perubahan | Sumber | Dampak ke schema | Status |
|---|---|---|---|
| Data gudang dan rak dikelola role Gudang, bukan hanya admin aplikasi | B3 (`bahan-keputusan.md`) | none (guard halaman/hak) | disetujui 27/11 (B3): data gudang dan rak ikut hak role / PIC |
| Hapus link gudang-organisasi | DB-7-1, BE-8-3 (keputusan owner 05/12, ADR-0031) | tabel `warehouse_organizations` di-drop (migrasi `erp0286_drop_warehouse_organizations`) | implemented (ERP-0311) |
| Pindah stok antar gudang/rak | ERP-0032 (lihat `inventory.md`) | none di schema ini | usulan (ADR-0010 belum diterima) |
| Hapus kolom `image_url` lewat migrasi baru | Temuan dokumen ini | kolom | usulan |
