/**
 * Warehouse service unit tests.
 *
 * @remarks
 * The rules under test are the ones the **database cannot express**, so they
 * are the ones that silently rot:
 *
 * - **D-A** — at most one default per scope, and scopes must not interfere.
 *   `warehouses.is_default` has a plain index; a partial unique index cannot
 *   say "at most one `organization_id IS NULL` row".
 * - **D-C** — `organizationId` defaults to `NULL` (global) and is never
 *   changed by an update.
 * - Archive is guarded by live unit custody.
 *
 * Repositories are fakes typed against the real contracts, so a drift between
 * a fake and the interface is a compile error rather than a runtime surprise.
 */
import { describe, expect, test } from 'bun:test';
import type {
	TWarehouseSelect,
	TWarehouseStorageSelect,
} from '@drizzle/schemas/warehouse.schema';
import type { IWarehouseRepository } from '../../src/app/warehouse/contracts/warehouse.repository.interface';
import type { AddressService } from '../../src/app/location/services/address.service';
import type { IWarehouseStorageRepository } from '../../src/app/warehouse/contracts/warehouse-storage.repository.interface';
import type { ExportedInventoryService } from '../../src/app/inventory/services/exported-inventory.service';
import { WarehouseService } from '../../src/app/warehouse/services/warehouse.service';
import { AuditWriterDouble } from '../helpers/audit-writer-double';
import {
	StorageCodeTakenError,
	StorageNotFoundError,
	WarehouseCodeTakenError,
	WarehouseHasMaterialsError,
	WarehouseHasUnitsError,
	WarehouseInactiveError,
	WarehouseNotFoundError,
	WarehousePicInvalidError,
} from '../../src/app/warehouse/errors/warehouse.errors';

const ORG_A = 'org-a';

let sequence = 0;
const nextId = () => `01920000-0000-7000-8000-${String(++sequence).padStart(12, '0')}`;

function makeWarehouse(
	overrides: Partial<TWarehouseSelect> = {},
): TWarehouseSelect {
	return {
		id: nextId(),
		organizationId: null,
		code: 'MAIN',
		name: 'Main warehouse',
		responsibleEmployeeId: null,
		isDefault: false,
		isActive: true,
		createdAt: new Date(0),
		updatedAt: null,
		deletedAt: null,
		...overrides,
	} as TWarehouseSelect;
}

/**
 * The inventory facade double.
 *
 * @remarks
 * ADR-0026 moved every "what is physically in this warehouse" question into
 * `inventory`, so the counts the list/detail pages decorate with arrive
 * through {@link EXPORTED_INVENTORY_SERVICE_TOKEN} — not through warehouse
 * repositories any more. The maps below are live so a test can seed them.
 */
function makeInventoryFacade() {
	/** Live serialized units per warehouse (archive guard). */
	const liveUnits = new Map<string, number>();
	/** Distinct products with a positive on-hand balance per warehouse. */
	const materialStocks = new Map<string, number>();
	/** Alive `equipment`-typed assets per warehouse. */
	const equipments = new Map<string, number>();
	/** Live serialized units per warehouse, keyed by the product's kind. */
	const serialKinds = new Map<string, Map<string, number>>();
	/** BE-9-2: live materials limited to a warehouse. */
	const limitedMaterials = new Map<string, Array<{ id: string; code: string; name: string }>>();

	const inventory: Pick<
		ExportedInventoryService,
		| 'countItemsByWarehouse'
		| 'countLiveUnits'
		| 'countMaterialStocks'
		| 'countSerialKindsByWarehouse'
		| 'materialsLimitedTo'
	> = {
		async materialsLimitedTo(warehouseId) {
			return limitedMaterials.get(warehouseId) ?? [];
		},
		async countItemsByWarehouse(warehouseIds, _itemKind) {
			return warehouseIds
				.filter((id) => equipments.has(id))
				.map((warehouseId) => ({
					warehouseId,
					value: equipments.get(warehouseId)!,
				}));
		},
		async countLiveUnits(warehouseId) {
			return liveUnits.get(warehouseId) ?? 0;
		},
		async countMaterialStocks(warehouseIds) {
			return warehouseIds
				.filter((id) => materialStocks.has(id))
				.map((warehouseId) => ({
					warehouseId,
					value: materialStocks.get(warehouseId)!,
				}));
		},
		async countSerialKindsByWarehouse(warehouseIds) {
			return warehouseIds.flatMap((warehouseId) =>
				[...(serialKinds.get(warehouseId) ?? new Map<string, number>())].map(
					([key, value]) => ({ warehouseId, key, value }),
				),
			);
		},
	};

	return { inventory, liveUnits, materialStocks, equipments, serialKinds, limitedMaterials };
}

/**
 * In-memory warehouse repository.
 *
 * @remarks
 * `clearDefaultExcept` reproduces the real SQL's scope predicate, which is the
 * whole point: a fake that just cleared every default would let a bug in the
 * scope predicate pass unnoticed.
 */
/** A fake HR employee row, as `ExportedEmployeeService.findEmployeeById` returns it. */
type TFakeEmployee = {
	id: string;
	organizationId: string | null;
	employmentStatus: string;
	userId: string | null;
};

function makeRepos(seed: TWarehouseSelect[] = [], employees: TFakeEmployee[] = []) {
	const rows = [...seed];
	const clearDefaultCalls: Array<{
		organizationId: string | null;
		exceptId: string;
	}> = [];

	const warehouseRepository: IWarehouseRepository = {
		async paginate(r) {
			return {
				meta: { page: r.page, limit: r.limit, total: rows.length, totalPages: 1 },
				data: rows,
			};
		},
		async findById(id: string) {
			return rows.find((row) => row.id === id) ?? null;
		},
		async findAlive(ids?: readonly string[]) {
			const alive = rows.filter((row) => row.deletedAt === null);
			return ids ? alive.filter((row) => ids.includes(row.id)) : alive;
		},
		async findByCode(organizationId: string | null, code: string) {
			return (
				rows.find(
					(row) =>
						row.organizationId === organizationId &&
						row.code === code &&
						row.deletedAt === null,
				) ?? null
			);
		},
		async create(data) {
			const row = makeWarehouse({
				...data,
				organizationId: data.organizationId ?? null,
			} as Partial<TWarehouseSelect>);
			rows.push(row);
			return row;
		},
		async update(id: string, data) {
			const row = rows.find((r) => r.id === id);
			if (!row) return null;
			Object.assign(row, data);
			return row;
		},
		async archive(id: string) {
			const row = rows.find((r) => r.id === id);
			if (!row) return null;
			row.deletedAt = new Date();
			return row;
		},
		async findNamesByIds(ids: string[]) {
			return rows
				.filter((r) => ids.includes(r.id) && r.deletedAt === null)
				.map((r) => ({ id: r.id, name: r.name }));
		},
		async findByIds(ids: string[]) {
			return rows
				.filter((r) => ids.includes(r.id) && r.deletedAt === null)
				.map((r) => ({ id: r.id, code: r.code, name: r.name }));
		},
		async clearDefaultExcept(organizationId: string | null, exceptId: string) {
			clearDefaultCalls.push({ organizationId, exceptId });
			for (const row of rows) {
				if (row.organizationId === organizationId && row.id !== exceptId) {
					row.isDefault = false;
				}
			}
		},
		async countStorages(warehouseIds) {
			// ADR-0026: the storage count is the one per-warehouse projection the
			// warehouse module still owns. A warehouse absent from the map has none.
			const counts = new Map<string, number>();
			for (const warehouseId of warehouseIds) {
				const live = storageRows.filter(
					(row) => row.warehouseId === warehouseId && row.deletedAt === null,
				).length;
				if (live > 0) counts.set(warehouseId, live);
			}
			return counts;
		},
	};

	const addressCalls: Array<{ name: string; args: unknown[] }> = [];
	const addressService = {
		async listByOwner(...args: unknown[]) {
			addressCalls.push({ name: 'listByOwner', args });
			return [];
		},
		async create(...args: unknown[]) {
			addressCalls.push({ name: 'create', args });
			return {} as never;
		},
		async update(...args: unknown[]) {
			addressCalls.push({ name: 'update', args });
			return {} as never;
		},
		async softDelete(...args: unknown[]) {
			addressCalls.push({ name: 'softDelete', args });
			return true;
		},
		async upsertDefault(...args: unknown[]) {
			addressCalls.push({ name: 'upsertDefault', args });
			return {} as never;
		},
	} as unknown as AddressService;

	const storageRows: Array<Record<string, unknown>> = [];
	const storageRepository: IWarehouseStorageRepository = {
		async listByWarehouse(warehouseId: string, options?: { includeArchived?: boolean }) {
			return storageRows.filter(
				(row) =>
					row.warehouseId === warehouseId &&
					(options?.includeArchived === true || row.deletedAt === null),
			) as unknown as TWarehouseStorageSelect[];
		},
		async findLabelsByIds() {
			return [];
		},
		async findById(id: string) {
			return (
				(storageRows.find((row) => row.id === id) as unknown as TWarehouseStorageSelect) ??
				null
			);
		},
		async findByCode(warehouseId: string, code: string) {
			return (
				(storageRows.find(
					(row) =>
						row.warehouseId === warehouseId &&
						row.code === code &&
						row.deletedAt === null,
				) as unknown as TWarehouseStorageSelect) ?? null
			);
		},
		async create(data) {
			const row = {
				id: nextId(),
				warehouseId: data.warehouseId,
				code: data.code,
				name: data.name ?? null,
				binType: data.binType ?? null,
				capacity: data.capacity ?? null,
				isActive: data.isActive ?? true,
				deletedAt: null,
			};
			storageRows.push(row);
			return row as unknown as TWarehouseStorageSelect;
		},
		async update(id: string, data) {
			const row = storageRows.find((r) => r.id === id);
			if (!row) return null;
			Object.assign(row, data);
			return row as unknown as TWarehouseStorageSelect;
		},
		async archive(id: string) {
			const row = storageRows.find((r) => r.id === id);
			if (!row) return null;
			row.deletedAt = new Date();
			return row as unknown as TWarehouseStorageSelect;
		},
	};

	const inventory = makeInventoryFacade();

	const service = new WarehouseService(
		warehouseRepository,
		addressService,
		storageRepository,
		new AuditWriterDouble(),
		// ADR-0026: physical truth about a warehouse (units, balances, open
		// borrowings) is read through the inventory facade.
		inventory.inventory,
		// ERP-0034: HR rows come from `employees` (none by default, so tests
		// that do not pass any must clear the PIC with `null`). The service
		// narrows its dependency to `Pick<ExportedEmployeeService,
		// 'findEmployeeById'>`, so a structural double is enough (ADR-0026).
		{
			findEmployeeById: async (id: string) => employees.find((row) => row.id === id) ?? null,
		},
		// ERP-0042: no code allocation in these tests - every create passes a code.
		{ next: async (codeType: string) => `WH-${codeType}` },
	);
	return {
		service,
		rows,
		clearDefaultCalls,
		warehouseRepository,
		inventory,
		addressCalls,
		addressService,
	};
}

describe('BE-8-3: no organization links — every live warehouse is available', () => {
	const EMPLOYEE_ORG = '01920000-0000-7000-8000-00000000e001';
	const EMPLOYEE_GLOBAL = '01920000-0000-7000-8000-00000000e002';
	const EMPLOYEE_TERMINATED = '01920000-0000-7000-8000-00000000e003';
	const EMPLOYEES: TFakeEmployee[] = [
		{ id: EMPLOYEE_ORG, organizationId: ORG_A, employmentStatus: 'active', userId: null },
		{ id: EMPLOYEE_GLOBAL, organizationId: null, employmentStatus: 'active', userId: null },
		{ id: EMPLOYEE_TERMINATED, organizationId: ORG_A, employmentStatus: 'terminated', userId: null },
	];

	test('listLinkedWarehouses returns every live warehouse, archived ones excluded', async () => {
		const first = makeWarehouse({ code: 'FIRST' });
		const archived = makeWarehouse({ code: 'ARCHIVED', deletedAt: new Date() });
		const second = makeWarehouse({ code: 'SECOND' });
		const { service } = makeRepos([first, archived, second]);

		const result = await service.listLinkedWarehouses();
		expect(result.map((row) => row.code)).toEqual(['FIRST', 'SECOND']);
		expect(result.every((row) => Array.isArray(row.storages))).toBe(true);
	});

	test('an organization employee can be the PIC of any live warehouse', async () => {
		const warehouse = makeWarehouse({ code: 'MAIN' });
		const { service, rows } = makeRepos([warehouse], EMPLOYEES);

		await service.updateWarehouse(warehouse.id, {
			name: warehouse.name,
			isDefault: warehouse.isDefault,
			isActive: warehouse.isActive,
			responsibleEmployeeId: EMPLOYEE_ORG,
			address: null,
		});

		expect(rows[0].responsibleEmployeeId).toBe(EMPLOYEE_ORG);
	});

	test('a company-level employee can be the PIC on create', async () => {
		const { service } = makeRepos([], EMPLOYEES);

		const created = await service.createWarehouse({
			code: 'NEW',
			name: 'New warehouse',
			responsibleEmployeeId: EMPLOYEE_GLOBAL,
		} as never);

		expect(created.responsibleEmployeeId).toBe(EMPLOYEE_GLOBAL);
	});

	test('a terminated employee is refused as PIC (422)', async () => {
		const warehouse = makeWarehouse({ code: 'MAIN' });
		const { service } = makeRepos([warehouse], EMPLOYEES);

		await expect(
			service.updateWarehouse(warehouse.id, {
				name: warehouse.name,
				isDefault: warehouse.isDefault,
				isActive: warehouse.isActive,
				responsibleEmployeeId: EMPLOYEE_TERMINATED,
				address: null,
			}),
		).rejects.toBeInstanceOf(WarehousePicInvalidError);
	});

	test('an unknown employee is refused as PIC (422)', async () => {
		const { service } = makeRepos([], EMPLOYEES);

		await expect(
			service.createWarehouse({
				code: 'NEW',
				name: 'New warehouse',
				responsibleEmployeeId: '01920000-0000-7000-8000-00000000e999',
			} as never),
		).rejects.toBeInstanceOf(WarehousePicInvalidError);
	});
});

describe('createWarehouse — scope', () => {
	test('omitting organizationId creates a GLOBAL warehouse (D-C)', async () => {
		const { service } = makeRepos();

		const created = await service.createWarehouse({
			code: 'GLOBAL-1',
			name: 'Global warehouse',
		} as never);

		expect(created.organizationId).toBeNull();
	});

	test('ERP-0031 (D1): a client-supplied organizationId is dropped — every warehouse is global', async () => {
		const { service, rows } = makeRepos();

		const created = await service.createWarehouse({
			code: 'MAIN',
			name: 'Org',
			organizationId: ORG_A,
		} as never);

		expect(created.organizationId).toBeNull();
		expect(rows.find((r) => r.id === created.id)?.organizationId).toBeNull();
	});

	test('a duplicate code is a 409 (single global scope)', async () => {
		const { service } = makeRepos();

		await service.createWarehouse({ code: 'MAIN', name: 'First' } as never);

		await expect(
			service.createWarehouse({ code: 'MAIN', name: 'Second' } as never),
		).rejects.toBeInstanceOf(WarehouseCodeTakenError);
	});

	test('a nested address is written through the shared address service', async () => {
		const { service, addressCalls } = makeRepos();

		await service.createWarehouse({
			code: 'ADDR-1',
			name: 'With address',
			address: {
				addressLine: 'Jl. Contoh 1',
				villageId: 'village-1',
				latitude: -6.2,
				longitude: 106.8,
			},
		} as never);

		const create = addressCalls.find((call) => call.name === 'create');
		expect(create?.args[0]).toMatchObject({
			ownerType: 'warehouse',
			tags: ['default'],
			addressLine: 'Jl. Contoh 1',
			latitude: -6.2,
			longitude: 106.8,
		});
	});
});

describe('is_default — one per scope (D-A)', () => {
	test('creating a default clears siblings in the same scope', async () => {
		const existing = makeWarehouse({
			organizationId: null,
			code: 'OLD',
			isDefault: true,
		});
		const { service, rows, clearDefaultCalls } = makeRepos([existing]);

		const created = await service.createWarehouse({
			code: 'NEW',
			name: 'New',
			isDefault: true,
		} as never);

		expect(clearDefaultCalls).toEqual([
			{ organizationId: null, exceptId: created.id },
		]);
		expect(rows.find((r) => r.id === existing.id)?.isDefault).toBe(false);
	});

	test('promoting an existing warehouse clears siblings in its own scope', async () => {
		const first = makeWarehouse({
			organizationId: null,
			code: 'A',
			isDefault: true,
		});
		const second = makeWarehouse({
			organizationId: null,
			code: 'B',
			isDefault: false,
		});
		const { service, rows } = makeRepos([first, second]);

		await service.updateWarehouse(second.id, {
			name: second.name,
			isDefault: true,
			isActive: second.isActive,
			address: null,
		});

		expect(rows.find((r) => r.id === second.id)?.isDefault).toBe(true);
		expect(rows.find((r) => r.id === first.id)?.isDefault).toBe(false);
	});

	test('demoting the only default leaves the scope with none', async () => {
		const only = makeWarehouse({
			organizationId: null,
			code: 'ONLY',
			isDefault: true,
		});
		const { service, rows, clearDefaultCalls } = makeRepos([only]);

		await service.updateWarehouse(only.id, {
			name: only.name,
			isDefault: false,
			isActive: only.isActive,
			address: null,
		});

		expect(rows.find((r) => r.id === only.id)?.isDefault).toBe(false);
		// No auto-promotion: picking a replacement would be a guess.
		expect(rows.filter((r) => r.isDefault)).toHaveLength(0);
		expect(clearDefaultCalls).toHaveLength(0);
	});

	test('a non-default update never touches the default flags', async () => {
		const current = makeWarehouse({ organizationId: null, isDefault: false });
		const { service, clearDefaultCalls } = makeRepos([current]);

		await service.updateWarehouse(current.id, {
			name: 'Renamed',
			isDefault: false,
			isActive: current.isActive,
			address: null,
		});

		expect(clearDefaultCalls).toHaveLength(0);
	});
});

describe('updateWarehouse — immutability', () => {
	test('organizationId is not accepted on update (D-C)', async () => {
		const current = makeWarehouse({ organizationId: null });
		const { service, rows } = makeRepos([current]);

		// The zod schema rejects the key as unknown, so the service never sees
		// it. Assert the row is unchanged even if a caller bypasses parsing.
		await service.updateWarehouse(current.id, {
			name: 'Renamed',
			isDefault: current.isDefault,
			isActive: current.isActive,
			address: null,
			organizationId: ORG_A,
		} as never);

		expect(rows[0].organizationId).toBeNull();
	});

	test('updating a missing warehouse is a 404', async () => {
		const { service } = makeRepos();

		await expect(
			service.updateWarehouse('01920000-0000-7000-8000-999999999999', {
				name: 'x',
				isDefault: false,
				isActive: true,
				address: null,
			}),
		).rejects.toBeInstanceOf(WarehouseNotFoundError);
	});

	test('BE-8-1: the address is written in the same call as the row', async () => {
		const current = makeWarehouse({ name: 'Old' });
		const { service, addressCalls } = makeRepos([current]);

		await service.updateWarehouse(current.id, {
			name: 'New',
			isDefault: false,
			isActive: true,
			address: { addressLine: 'Jl. Baru 2', latitude: -6.2, longitude: 106.8 },
		});

		expect(addressCalls.map((call) => call.name)).toEqual([
			'listByOwner',
			'upsertDefault',
			'listByOwner',
		]);
		expect(addressCalls[1].args.slice(0, 3)).toMatchObject([
			'warehouse',
			current.id,
			{ addressLine: 'Jl. Baru 2', latitude: -6.2, longitude: 106.8 },
		]);
	});

	test('BE-8-1: address null removes the existing address', async () => {
		const current = makeWarehouse();
		const { service, addressCalls, addressService } = makeRepos([current]);
		(addressService as unknown as { listByOwner: () => Promise<unknown[]> }).listByOwner =
			async () => [{ id: 'addr-1' }];

		await service.updateWarehouse(current.id, {
			name: current.name,
			isDefault: current.isDefault,
			isActive: current.isActive,
			address: null,
		});

		expect(addressCalls).toContainEqual({ name: 'softDelete', args: ['addr-1', undefined] });
	});
});

describe('archiveWarehouse', () => {
	test('archives a warehouse with no live units', async () => {
		const current = makeWarehouse();
		const { service, rows } = makeRepos([current]);

		await service.archiveWarehouse(current.id);

		expect(rows[0].deletedAt).not.toBeNull();
	});

	test('refuses to archive a warehouse holding live units', async () => {
		const current = makeWarehouse();
		const { service, rows, inventory } = makeRepos([current]);
		// Live units are an `inventory` fact (ADR-0026).
		inventory.liveUnits.set(current.id, 3);

		await expect(service.archiveWarehouse(current.id)).rejects.toBeInstanceOf(
			WarehouseHasUnitsError,
		);
		expect(rows[0].deletedAt).toBeNull();
	});

	test('refuses to archive the storage warehouse of live materials (BE-9-2)', async () => {
		const current = makeWarehouse();
		const { service, rows, inventory } = makeRepos([current]);
		inventory.limitedMaterials.set(current.id, [
			{ id: 'm1', code: 'MAT-00001', name: 'Kabel' },
			{ id: 'm2', code: 'MAT-00002', name: 'Konektor' },
		]);

		const error = await service.archiveWarehouse(current.id).catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(WarehouseHasMaterialsError);
		expect((error as WarehouseHasMaterialsError).params).toEqual({ materials: 'MAT-00001, MAT-00002' });
		expect(rows[0].deletedAt).toBeNull();
	});

	test('archiving the default does not promote a replacement', async () => {
		const def = makeWarehouse({ organizationId: ORG_A, isDefault: true });
		const other = makeWarehouse({
			organizationId: ORG_A,
			code: 'OTHER',
			isDefault: false,
		});
		const { service, rows } = makeRepos([def, other]);

		await service.archiveWarehouse(def.id);

		expect(rows.find((r) => r.id === other.id)?.isDefault).toBe(false);
	});

	test('archiving a missing warehouse is a 404', async () => {
		const { service } = makeRepos();

		await expect(
			service.archiveWarehouse('01920000-0000-7000-8000-999999999999'),
		).rejects.toBeInstanceOf(WarehouseNotFoundError);
	});
});

describe('storages', () => {
	test('creates a storage under its warehouse', async () => {
		const current = makeWarehouse();
		const { service } = makeRepos([current]);

		const storage = await service.createStorage(current.id, { code: 'A1' });

		expect(storage.warehouseId).toBe(current.id);
		expect(storage.code).toBe('A1');
	});

	test('a duplicate code in the same warehouse is a 409', async () => {
		const current = makeWarehouse();
		const { service } = makeRepos([current]);

		await service.createStorage(current.id, { code: 'A1' });

		await expect(
			service.createStorage(current.id, { code: 'A1' }),
		).rejects.toBeInstanceOf(StorageCodeTakenError);
	});

	test('the same storage code is allowed in a different warehouse', async () => {
		const first = makeWarehouse({ code: 'W1' });
		const second = makeWarehouse({ code: 'W2' });
		const { service } = makeRepos([first, second]);

		await service.createStorage(first.id, { code: 'A1' });
		const storage = await service.createStorage(second.id, { code: 'A1' });

		expect(storage.warehouseId).toBe(second.id);
	});

	test('a storage from another warehouse is not reachable through this one', async () => {
		const first = makeWarehouse({ code: 'W1' });
		const second = makeWarehouse({ code: 'W2' });
		const { service } = makeRepos([first, second]);

		const storage = await service.createStorage(second.id, { code: 'A1' });

		// Cross-warehouse isolation: the storage exists, but not under `first`.
		await expect(
			service.updateStorage(first.id, storage.id, { name: 'nope' }),
		).rejects.toBeInstanceOf(StorageNotFoundError);
		await expect(
			service.archiveStorage(first.id, storage.id),
		).rejects.toBeInstanceOf(StorageNotFoundError);
	});

	test('storage operations on a missing warehouse are a 404', async () => {
		const { service } = makeRepos();
		const missing = '01920000-0000-7000-8000-999999999999';

		await expect(
			service.createStorage(missing, { code: 'A1' }),
		).rejects.toBeInstanceOf(WarehouseNotFoundError);
		await expect(
			service.listStorages(missing),
		).rejects.toBeInstanceOf(WarehouseNotFoundError);
	});

	test('creating a storage in an inactive warehouse is a 422 (D4)', async () => {
		const inactive = makeWarehouse({ code: 'CLOSED' });
		const { service, rows } = makeRepos([inactive]);

		const storage = await service.createStorage(inactive.id, { code: 'A1' });
		rows[0].isActive = false;

		await expect(
			service.createStorage(inactive.id, { code: 'B2' }),
		).rejects.toBeInstanceOf(WarehouseInactiveError);
		void storage;
	});

	test('updating a storage in an inactive warehouse is a 422 (D4)', async () => {
		const inactive = makeWarehouse({ code: 'CLOSED' });
		const { service, rows } = makeRepos([inactive]);

		const storage = await service.createStorage(inactive.id, { code: 'A1' });
		rows[0].isActive = false;

		await expect(
			service.updateStorage(inactive.id, storage.id, { name: 'nope' }),
		).rejects.toBeInstanceOf(WarehouseInactiveError);
	});

	test('archiving a storage in an inactive warehouse stays allowed (D4)', async () => {
		const inactive = makeWarehouse({ code: 'CLOSED' });
		const { service, rows } = makeRepos([inactive]);

		const storage = await service.createStorage(inactive.id, { code: 'A1' });
		rows[0].isActive = false;

		const archived = await service.archiveStorage(inactive.id, storage.id);

		expect(archived.deletedAt).not.toBeNull();
	});
});
