import { describe, expect, test } from 'bun:test';
import { CustomerService } from '../../src/app/customer/services/customer.service';
import { CustomerTaxIdTakenError } from '../../src/app/customer/errors/customer.errors';
import { EmployeeService } from '../../src/app/human-resource/services/employee.service';
import { AdjustmentService } from '../../src/app/inventory/services/adjustment.service';
import { ProductService } from '../../src/app/product/services/product.service';
import { ProductSerialTakenError } from '../../src/app/product/errors/product.errors';
import { SupplierService } from '../../src/app/supplier/services/supplier.service';
import { SupplierTaxIdTakenError } from '../../src/app/supplier/errors/supplier.errors';
import { ImportFileError } from '../../src/shared/import';

/**
 * L-12-D (NM-1, NM-2): opening data imports. Every import is all rows or none:
 * one wrong row means nothing is written and the problems come back per row.
 */

const csv = (lines: string[]) => new File([lines.join('\n')], 'data.csv', { type: 'text/csv' });
const runner = { run: <T>(work: (tx: never) => Promise<T>) => work({} as never) };
/** A service instance with only the fields an import touches. */
const bare = <T extends object>(proto: T, fields: Record<string, unknown>): T => Object.assign(Object.create(proto), fields);

describe('customer companies (L-12-D)', () => {
	function setup(existing: { taxId: string | null; code: string }[] = []) {
		const created: Record<string, unknown>[] = [];
		let seq = 0;
		const service = bare(CustomerService.prototype, {
			companies: {
				findByTaxIds: async (taxIds: string[]) => existing.filter((row) => row.taxId && taxIds.includes(row.taxId)).map((row) => ({ ...row, id: 'old' })),
				findByCode: async (code: string) => (existing.some((row) => row.code === code) ? { id: 'old', code } : null),
				create: async (data: Record<string, unknown>) => {
					created.push(data);
					return data;
				},
			},
			people: { findByCode: async () => null },
			numbering: { next: async () => `CMP-${String((seq += 1)).padStart(5, '0')}` },
			transactions: runner,
		});
		return { service, created };
	}
	const header = 'kode,nama,jenis,nama_legal,npwp,email,telepon,website,catatan';
	const tenRows = (taxOf: (index: number) => string) =>
		Array.from({ length: 10 }, (_, index) => `,PT Pelanggan ${index + 1},perusahaan,,${taxOf(index)},,,,`);

	test('UAT 1-2: one duplicate NPWP rejects all ten rows; fixed, all ten are saved', async () => {
		const { service, created } = setup();
		const npwp = (index: number) => `0123456789012${String(index).padStart(2, '0')}`;
		const rejected = await service.importCompanies('u1', 'org', csv([header, ...tenRows((index) => (index === 9 ? npwp(0) : npwp(index)))]));
		expect(rejected).toEqual({ imported: 0, errors: [{ row: 11, code: 'duplicate', value: npwp(0) }] });
		expect(created).toHaveLength(0);
		const accepted = await service.importCompanies('u1', 'org', csv([header, ...tenRows(npwp)]));
		expect(accepted).toEqual({ imported: 10, errors: [] });
		expect(created.map((row) => row.code)).toEqual(Array.from({ length: 10 }, (_, index) => `CMP-${String(index + 1).padStart(5, '0')}`));
	});

	test('row errors: invalid NPWP and type, NPWP and code already used', async () => {
		const { service, created } = setup([{ taxId: '0123456789012345', code: 'C-1' }]);
		const result = await service.importCompanies(
			'u1',
			'org',
			csv([header, ',PT A,perusahaan,,12345,,,,', ',PT B,koperasi,,,,,,', ',PT C,,,01.234.567.8-901.2345,,,,', 'C-1,PT D,,,,,,,']),
		);
		expect(result.errors).toEqual([
			{ row: 2, code: 'taxIdInvalid', value: '12345' },
			{ row: 3, code: 'typeInvalid', value: 'koperasi' },
			{ row: 4, code: 'taxIdTaken', value: '0123456789012345' },
			{ row: 5, code: 'codeTaken', value: 'C-1' },
		]);
		expect(created).toHaveLength(0);
	});

	test('an empty file is refused; the form rejects a used NPWP', async () => {
		const { service } = setup([{ taxId: '0123456789012345', code: 'C-1' }]);
		await expect(service.importCompanies('u1', 'org', csv([header]))).rejects.toBeInstanceOf(ImportFileError);
		await expect(service.createCompany({ name: 'X', taxId: '0123456789012345' } as never, 'u1', 'org')).rejects.toBeInstanceOf(CustomerTaxIdTakenError);
	});
});

describe('suppliers (L-12-D)', () => {
	test('NPWP normalised and unique, all rows or none, bank details not imported', async () => {
		const created: Record<string, unknown>[] = [];
		const service = bare(SupplierService.prototype, {
			companies: {
				findByTaxIds: async (taxIds: string[]) => (taxIds.includes('0987654321098765') ? [{ id: 'old', taxId: '0987654321098765' }] : []),
				findByCode: async () => null,
				create: async (data: Record<string, unknown>) => {
					created.push(data);
					return data;
				},
			},
			numbering: { next: async () => 'SUP-1' },
			transactions: runner,
		});
		const header = 'kode,nama,jenis,nama_legal,npwp,email,telepon,website,catatan';
		const bad = await service.importCompanies('u1', 'org', csv([header, ',PT Satu,,,01.234.567.8-901.000,,,,', ',PT Dua,,,0987654321098765,,,,']));
		expect(bad).toEqual({ imported: 0, errors: [{ row: 3, code: 'taxIdTaken', value: '0987654321098765' }] });
		expect(created).toHaveLength(0);
		const good = await service.importCompanies('u1', 'org', csv([header, ',PT Satu,pemerintah,,01.234.567.8-901.000,,,,']));
		expect(good.imported).toBe(1);
		expect(created[0]).toMatchObject({ name: 'PT Satu', supplierType: 'government', taxId: '012345678901000', code: 'SUP-1' });
		expect(created[0]).not.toHaveProperty('bankAccountNumber');
		await expect(service.createCompany({ name: 'X', supplierType: 'company', taxId: '0987654321098765' } as never, 'u1', 'org')).rejects.toBeInstanceOf(SupplierTaxIdTakenError);
	});
});

describe('products (L-12-D, BE-9-1)', () => {
	function setup() {
		const created: Record<string, unknown>[] = [];
		const units: Array<{ productId: unknown; serialNumber: string; storageWarehouseId: string }> = [];
		const audit: unknown[] = [];
		const service = bare(ProductService.prototype, {
			products: {
				findBySku: async (_org: string | null, sku: string) => (sku === 'OLD-1' ? { id: 'old' } : null),
				create: async (data: Record<string, unknown>, code: string) => {
					const row = { ...data, id: `p${created.length + 1}`, code };
					created.push(row);
					return row;
				},
			},
			units: {
				assertNewUnit: async (unit: { serialNumber: string }) => {
					if (unit.serialNumber === 'SN-TAKEN') throw new ProductSerialTakenError();
				},
				createUnit: async (model: { id: string }, unit: { serialNumber: string; storageWarehouseId: string }) => {
					units.push({ productId: model.id, ...unit });
					return { id: `u${units.length}` };
				},
			},
			warehouses: {
				warehousesByCode: async () =>
					new Map([
						['GDG-UTAMA', { id: 'w1', name: 'Utama', isActive: true }],
						['GDG-TUTUP', { id: 'w9', name: 'Tutup', isActive: false }],
					]),
			},
			numbering: { next: async (type: string) => `${type}-1` },
			audit: { record: async (entry: unknown) => void audit.push(entry) },
			transactions: runner,
		});
		return { service, created, units, audit };
	}
	const header = 'sku,nama,satuan,merek,harga_jual,harga_beli,garansi_bulan,deskripsi,nomor_seri,gudang';

	test('row errors: SKU taken, rupiah amounts, unit label, warehouse, duplicate and taken serials', async () => {
		const { service, created } = setup();
		const bad = await service.importProducts('org', { userId: 'u1' }, csv([
			header,
			'OLD-1,Lama,unit,,0,0,,,,',
			'KTR-1,Kontroler,unit,,abc,0,,,,',
			'KTR-2,Kabel,ember,,0,0,,,,',
			'KTR-3,Sensor,pcs,,0,0,,,SN-1,GDG-TUTUP',
			'KTR-3,,,,,,,,SN-2,GDG-UTAMA',
			'KTR-3,,,,,,,,SN-2,GDG-UTAMA',
			'KTR-4,Sensor,pcs,,0,0,,,SN-TAKEN,GDG-UTAMA',
		]));
		expect(bad.errors.map((error) => [error.row, error.code])).toEqual([
			[2, 'skuTaken'],
			[3, 'amountInvalid'],
			[4, 'unitInvalid'],
			[5, 'warehouseUnknown'],
			[7, 'duplicate'],
			[8, 'serialTaken'],
		]);
		expect(created).toHaveLength(0);
	});

	test('rows sharing a SKU are one model; each serial becomes a unit in its warehouse', async () => {
		const { service, created, units, audit } = setup();
		const good = await service.importProducts('org', { userId: 'u1' }, csv([
			header,
			'KTR-1,Kontroler,unit,Entragate,"2.500.000","1.800.000",12,,SN-1,GDG-UTAMA',
			'KTR-1,,,,,,,,SN-2,gdg-utama',
			'KTR-2,Panel,unit,,0,0,,,,',
		]));
		expect(good.imported).toBe(2);
		expect(created[0]).toMatchObject({ sku: 'KTR-1', sellingPrice: 250_000_000, purchasePrice: 180_000_000, organizationId: 'org', code: 'item_product-1' });
		expect(created[0]).not.toHaveProperty('productKind');
		expect(units).toEqual([
			{ productId: 'p1', serialNumber: 'SN-1', storageWarehouseId: 'w1' },
			{ productId: 'p1', serialNumber: 'SN-2', storageWarehouseId: 'w1' },
		]);
		expect(audit).toHaveLength(2);
	});
});

describe('opening stock (L-12-D)', () => {
	function setup() {
		const drafts: Record<string, unknown>[] = [];
		const service = bare(AdjustmentService.prototype, {
			warehouses: {
				warehousesByCode: async () =>
					new Map([
						['GDG-UTAMA', { id: 'w1', name: 'Utama', isActive: true }],
						['GDG-2', { id: 'w2', name: 'Kedua', isActive: true }],
					]),
			},
			products: {
				productsBySku: async () =>
					new Map([
						['ktr-1', { id: 'p1', isStockTracked: true, isSerialized: false }],
						['cam-1', { id: 'p2', isStockTracked: true, isSerialized: true, productKind: 'product' }],
						['jasa-1', { id: 'p3', isStockTracked: false, isSerialized: false }],
						['mat-1', { id: 'p4', isStockTracked: true, isSerialized: false }],
					]),
			},
			// BE-9-2: material p4 is limited to warehouse w2.
			stockService: {
				materialStorableIn: async (productId: string, warehouseId: string) => productId !== 'p4' || warehouseId === 'w2',
			},
			// ERP-0295: SN-TAKEN is already used by a live unit.
			serials: { serialsTaken: async (_itemId: string, serials: string[]) => serials.filter((serial) => serial === 'SN-TAKEN') },
		});
		service.create = (async (_org: string, data: Record<string, unknown>) => {
			drafts.push(data);
			return { adjustment: { id: 'adj-1', code: 'ADJ-1' }, lines: [] };
		}) as never;
		return { service, drafts };
	}
	const header = 'gudang,sku,jumlah,harga_beli,catatan';
	const actor = { actorUserId: 'u1', roles: ['owner'] };

	test('UAT 3: opening stock becomes one draft adjustment waiting for approval', async () => {
		const { service, drafts } = setup();
		const linked: string[] = [];
		const result = await service.importOpeningStock('org', csv([header, 'GDG-UTAMA,KTR-1,10,"1.800.000",awal']), actor, {
			withCost: true,
			assertWarehouseLive: async (id) => void linked.push(id),
		});
		expect(result).toMatchObject({ imported: 1, errors: [], adjustmentId: 'adj-1', adjustmentCode: 'ADJ-1' });
		expect(linked).toEqual(['w1']);
		expect(drafts[0]).toMatchObject({
			warehouseId: 'w1',
			adjustmentType: 'recount',
			reasonCode: 'opening_stock',
			lines: [{ itemType: 'material', itemId: 'p1', quantityAfter: '10.000', unitCost: 180_000_000, note: 'awal' }],
		});
	});

	test('ERP-0295: a serialized item is one row per unit; the rows become one line adding the serials', async () => {
		const { service, drafts } = setup();
		const result = await service.importOpeningStock(
			'org',
			csv(['gudang,sku,jumlah,harga_beli,catatan,serial', 'GDG-UTAMA,CAM-1,1,2500000,,SN-1', 'GDG-UTAMA,CAM-1,,2500000,,SN-2']),
			actor,
			{ withCost: true, assertWarehouseLive: async () => {} },
		);
		expect(result).toMatchObject({ imported: 1, errors: [] });
		expect(drafts[0]).toMatchObject({
			lines: [{ itemType: 'product', itemId: 'p2', addedSerialNumbers: ['SN-1', 'SN-2'], unitCost: 250_000_000 }],
		});
	});

	test('ERP-0295: per-unit rows refuse a repeated or used serial, a quantity other than 1, mixed costs and a serial on a material', async () => {
		const { service, drafts } = setup();
		const result = await service.importOpeningStock(
			'org',
			csv([
				'gudang,sku,jumlah,harga_beli,catatan,serial',
				'GDG-UTAMA,CAM-1,1,100,,SN-1',
				'GDG-UTAMA,CAM-1,1,100,,SN-1',
				'GDG-UTAMA,CAM-1,2,100,,SN-3',
				'GDG-UTAMA,CAM-1,1,200,,SN-4',
				'GDG-UTAMA,CAM-1,1,100,,SN-TAKEN',
				'GDG-UTAMA,KTR-1,5,,,SN-9',
			]),
			actor,
			{ withCost: true, assertWarehouseLive: async () => {} },
		);
		expect(result.errors.map((error) => [error.row, error.code])).toEqual([
			[3, 'duplicate'],
			[4, 'quantityInvalid'],
			[5, 'amountInvalid'],
			[6, 'serialTaken'],
			[7, 'serialNotAllowed'],
		]);
		expect(drafts).toHaveLength(0);
	});

	test('unknown, serialized, untracked and mixed warehouses are row errors; no draft', async () => {
		const { service, drafts } = setup();
		const result = await service.importOpeningStock(
			'org',
			csv([header, 'GDG-UTAMA,KTR-1,5,,', 'GDG-2,KTR-1,5,,', 'GDG-UTAMA,CAM-1,1,,', 'GDG-UTAMA,JASA-1,1,,', 'GDG-X,NOPE,0,,']),
			actor,
			{ withCost: false, assertWarehouseLive: async () => {} },
		);
		expect(result.errors.map((error) => [error.row, error.code])).toEqual([
			[3, 'warehouseMixed'],
			[3, 'duplicate'],
			[4, 'serialized'],
			[5, 'notStockTracked'],
			[6, 'warehouseUnknown'],
			[6, 'productUnknown'],
			[6, 'quantityInvalid'],
		]);
		expect(drafts).toHaveLength(0);
	});
});

describe('opening stock — material storage warehouse (BE-9-2)', () => {
	const header = 'gudang,sku,jumlah,harga_beli,catatan';
	const actor = { actorUserId: 'u1', roles: ['owner'] };
	const make = () => {
		const drafts: Record<string, unknown>[] = [];
		const service = bare(AdjustmentService.prototype, {
			warehouses: {
				warehousesByCode: async () =>
					new Map([
						['GDG-UTAMA', { id: 'w1', name: 'Utama', isActive: true }],
						['GDG-2', { id: 'w2', name: 'Kedua', isActive: true }],
					]),
			},
			products: { productsBySku: async () => new Map([['mat-1', { id: 'p4', isStockTracked: true, isSerialized: false }]]) },
			stockService: { materialStorableIn: async (_productId: string, warehouseId: string) => warehouseId === 'w2' },
		});
		service.create = (async (_org: string, data: Record<string, unknown>) => {
			drafts.push(data);
			return { adjustment: { id: 'adj-1', code: 'ADJ-1' }, lines: [] };
		}) as never;
		return { service, drafts };
	};

	test('a material limited to another warehouse is a row error; no draft', async () => {
		const { service, drafts } = make();
		const result = await service.importOpeningStock('org', csv([header, 'GDG-UTAMA,MAT-1,5,,']), actor, {
			withCost: false,
			assertWarehouseLive: async () => {},
		});
		expect(result.errors.map((error) => [error.row, error.code])).toEqual([[2, 'storageWarehouseMismatch']]);
		expect(drafts).toHaveLength(0);
	});

	test('the same material into its storage warehouse imports', async () => {
		const { service, drafts } = make();
		const result = await service.importOpeningStock('org', csv([header, 'GDG-2,MAT-1,5,,']), actor, {
			withCost: false,
			assertWarehouseLive: async () => {},
		});
		expect(result.imported).toBe(1);
		expect(drafts).toHaveLength(1);
	});
});

describe('employees (L-12-D)', () => {
	function setup() {
		const inserted: Record<string, unknown>[] = [];
		const service = bare(EmployeeService.prototype, {
			repository: {
				codeTaken: async (_org: string, code: string) => code === 'EMP-OLD',
				findByEmail: async (email: string) => (email === 'ada@contoh.id' ? { id: 'e-old' } : null),
				insert: async (row: Record<string, unknown>) => {
					inserted.push(row);
					return row;
				},
			},
			numbering: { next: async () => `EMP-${String(inserted.length + 1).padStart(5, '0')}` },
			transactions: runner,
		});
		return { service, inserted };
	}
	const ctx = { actor: { userId: 'hr' }, organizationId: 'org', isPlatformAdmin: false, canManage: true } as never;
	const header = 'kode,nama,panggilan,email,telepon,nik,npwp,ptkp,bpjs_kesehatan,bpjs_ketenagakerjaan,jenis,tipe_kerja,penempatan,tanggal_masuk';

	test('imported without a login, into the caller organization', async () => {
		const { service, inserted } = setup();
		const result = await service.importEmployees(ctx, csv([header, ',Budi Santoso,Budi,budi@contoh.id,,3171234567890001,,tk/0,,,kontrak,,lapangan,2026-01-05']));
		expect(result).toEqual({ imported: 1, errors: [] });
		expect(inserted[0]).toMatchObject({
			fullName: 'Budi Santoso',
			employeeCode: 'EMP-00001',
			organizationId: 'org',
			userId: null,
			employmentType: 'contract',
			placement: 'field',
			ptkpStatus: 'TK/0',
		});
	});

	test('taken code or email, freelancers and bad dates are row errors; nothing inserted', async () => {
		const { service, inserted } = setup();
		const result = await service.importEmployees(
			ctx,
			csv([header, 'EMP-OLD,A,,,,,,,,,,,,', ',B,,ada@contoh.id,,,,,,,,,,', ',C,,,,,,,,,freelance,,,', ',D,,,,,,,,,,,,05-01-2026']),
		);
		expect(result.errors.map((error) => [error.row, error.code])).toEqual([
			[2, 'codeTaken'],
			[3, 'emailTaken'],
			[4, 'freelanceNotImported'],
			[5, 'dateInvalid'],
		]);
		expect(inserted).toHaveLength(0);
	});

	test('inviting an imported employee links the login; one with a login is refused', async () => {
		const invites: unknown[] = [];
		const service = bare(EmployeeService.prototype, {
			repository: {
				findById: async (id: string) =>
					id === 'e1'
						? { id: 'e1', organizationId: 'org', userId: null, email: 'budi@contoh.id', fullName: 'Budi' }
						: { id: 'e2', organizationId: 'org', userId: 'u2', email: null, fullName: 'Ani' },
				findByEmail: async () => null,
			},
			inviteService: {
				inviteExisting: async (row: Record<string, unknown>, email: string, roles: unknown) => {
					invites.push({ id: row.id, email, roles });
					return { invitation: {}, employee: { ...row, userId: 'new-user' } };
				},
			},
			personalFields: { read: async () => ({}), readMany: async () => new Map() },
		});
		await service.inviteExisting(ctx, 'e1', { organizationRoles: ['technician'] }).catch(() => undefined);
		expect(invites).toEqual([{ id: 'e1', email: 'budi@contoh.id', roles: ['technician'] }]);
		await expect(service.inviteExisting(ctx, 'e2', {})).rejects.toMatchObject({ key: 'hr.employeeInvite' });
	});
});
