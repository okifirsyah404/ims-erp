/**
 * Stock ledger + balance service tests.
 *
 * These assert the invariants the module exists to guarantee, not the shape of
 * the code:
 *
 * 1. **The ledger is the truth.** However many posts and reversals happen, the
 *    incrementally maintained balance must equal a full recompute from
 *    `stock_movements`. This is the test that catches a "clever" incremental
 *    update that drifts.
 * 2. **Negative stock is refused** — for every movement type, not just issues.
 * 3. **The scope rule.** A global warehouse (`organization_id IS NULL`) has ONE
 *    shared balance that every organization contributes to and sees; an
 *    organization warehouse is isolated per organization.
 * 4. **Reversal is one-shot.** Reversing twice is a 409, never a silent no-op.
 *
 * The repositories are in-memory fakes that model the two behaviours the real
 * Drizzle repositories rely on: the atomic accumulate in `applyDelta` and the
 * conditional `status = 'posted'` claim in `claimForReversal`. The fakes are
 * deliberately dumb elsewhere — anything smarter would be testing the fake.
 *
 * ADR-0026: the product master and the warehouse estate moved to their own
 * modules, so `StockService` reads them through the repository-only export
 * facades. The warehouse fake therefore speaks the facade's contract, and the
 * product fake is only reached for row decoration.
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import { container } from 'tsyringe';
import type {
	TStockSelect,
	TMovementSelect,
} from '@drizzle/schemas/inventory.schema';
import type { TProductModelSelect as TProductSelect } from '@drizzle/schemas/product.schema';
import type { TWarehouseSelect } from '@drizzle/schemas/warehouse.schema';
import type {
	IMovementRepository,
	TProductMovementSelect,
	TMovementCreateData,
	TMovementPaginationRequest,
} from '../../src/app/inventory/contracts/movement.repository.interface';
import type {
	IStockRepository,
	TStockDelta,
	TStockKey,
	TStockPaginationRequest,
} from '../../src/app/inventory/contracts/stock.repository.interface';
import type { IProductRepository } from '../../src/app/product/contracts/product.repository.interface';
import type { ExportedProductService } from '../../src/app/product/services/exported-product.service';
import type { ExportedWarehouseService } from '../../src/app/warehouse/services/exported-warehouse.service';
import { MOVEMENT_REPOSITORY_TOKEN, STOCK_SERVICE_TOKEN, STOCK_REPOSITORY_TOKEN } from '../../src/app/inventory/constants/di';
import { StockService } from '../../src/app/inventory/services/stock.service';
import { StorageWarehouseMismatchError } from '../../src/app/inventory/errors/catalog.errors';
import { signedContribution } from '../../src/app/inventory/repositories/movement.repository';
import { createNumberingDouble } from '../helpers/numbering-double';
import { AuditWriterDouble } from '../helpers/audit-writer-double';
import {
	InsufficientStockError,
	InventoryReferenceError,
	ManualStockError,
	MovementAlreadyReversedError,
} from '../../src/app/inventory/errors/inventory.errors';
import { ExportedInventoryService } from '../../src/app/inventory/services/exported-inventory.service';

const ORG_A = 'org-a';
const ORG_B = 'org-b';
const ITEM_ID = '01920000-0000-7000-8000-000000000001';
/** B-29: a serialized product (one serial per unit). */
const SERIAL_ITEM_ID = '01920000-0000-7000-8000-000000000002';
const PROJECT_ID = '01920000-0000-7000-8000-0000000000p1';
const GLOBAL_WAREHOUSE = '01920000-0000-7000-8000-0000000000ga';
const ORG_A_WAREHOUSE = '01920000-0000-7000-8000-0000000000wa';
const ORG_B_WAREHOUSE = '01920000-0000-7000-8000-0000000000wb';

/** The two warehouses under test: one global, one per organization. */
const WAREHOUSES: TWarehouseSelect[] = [
	warehouse(GLOBAL_WAREHOUSE, null),
	warehouse(ORG_A_WAREHOUSE, ORG_A),
	warehouse(ORG_B_WAREHOUSE, ORG_B),
];

function warehouse(
	id: string,
	organizationId: string | null,
): TWarehouseSelect {
	return {
		id,
		organizationId,
		code: id.slice(-2).toUpperCase(),
		name: `Warehouse ${id.slice(-2)}`,
		responsibleEmployeeId: null,
		imageUrl: null,
		imageObjectKey: null,
		isDefault: false,
		isActive: true,
		createdAt: new Date(0),
		updatedAt: null,
		deletedAt: null,
	};
}

/** Balance key → sign-accumulating in-memory replica of the upsert. */
type BalanceStore = Map<string, TStockSelect>;

const keyOf = (key: TStockKey): string =>
	`${key.scopeOrganizationId ?? 'GLOBAL'}::${key.warehouseId}::${key.productId}::${key.binId ?? ''}`;

/**
 * In-memory movement repository.
 *
 * @remarks
 * `claimForReversal` mirrors the real SQL: it only succeeds on a row whose
 * status is still `posted`, which is what makes a double reversal impossible.
 */
function fakeMovements(): IMovementRepository & { rows: TProductMovementSelect[]; units: { movementId: string; productUnitId: string | null; componentUnitId: string | null }[] } {
	const rows: TProductMovementSelect[] = [];
	const units: { movementId: string; productUnitId: string | null; componentUnitId: string | null }[] = [];
	let sequence = 0;

	return {
		rows,
		units,
		async recordUnits(movementId, recorded) {
			units.push(...recorded.map((unit) => ({ movementId, ...unit })));
		},
		async paginate(request: TMovementPaginationRequest) {
			return {
				meta: {
					page: request.page,
					limit: request.limit,
					total: rows.length,
					totalPages: 1,
				},
				data: rows,
			};
		},
		async findById(id) {
			return rows.find((row) => row.id === id) ?? null;
		},
		async create(data: TMovementCreateData, _tx?: never) {
			sequence += 1;
			const row = {
				id: `movement-${sequence}`,
				...data,
				// The repository selects `catalog_item_id` as `productId` (ERP-0295).
				productId: data.catalogItemId,
				status: data.status ?? 'posted',
				createdAt: data.createdAt ?? new Date(),
			} as TProductMovementSelect;
			rows.push(row);
			return row;
		},
		async findReversalOf(movementId) {
			return (
				rows.find(
					(row) =>
						row.referenceType === 'reversal' &&
						row.referenceId === movementId,
				) ?? null
			);
		},
		async claimForReversal(id: string, _tx?: never) {
			const row = rows.find((row) => row.id === id);
			// Exactly the SQL predicate: a row that is no longer `posted` cannot
			// be claimed.
			if (!row || row.status !== 'posted') return null;
			row.status = 'reversed';
			return row;
		},
		// The real ledger reads are scoped by a warehouse id set (ADR-0026: the
		// warehouse→organization mapping is the `warehouse` module's).
		async ledgerRows(warehouseIds: string[]) {
			return rows
				.filter((row) => warehouseIds.includes(row.warehouseId))
				.map(({ productId, warehouseId, binId, movementType, quantity, unitCost }) => ({
					productId,
					warehouseId,
					binId,
					movementType,
					quantity,
					unitCost,
				}));
		},
		async listForProject(projectId: string) {
			return rows.filter(
				(row) =>
					row.referenceType === 'project' &&
					row.referenceId === projectId &&
					row.status === 'posted' &&
					(row.movementType === 'receipt' || row.movementType === 'issue'),
			);
		},
		async ledgerTotals(warehouseIds: string[]) {
			const signed = new Map<string, number>();
			const damaged = new Map<string, number>();
			for (const row of rows) {
				if (!warehouseIds.includes(row.warehouseId)) continue;
				const key = `${row.warehouseId}::${row.productId}::${row.binId ?? ''}`;
				// NOT `continue` for reversed rows: the entry must still exist so a
				// fully reversed key is reported with a total of 0 and the service
				// can remove its balance row.
				signed.set(
					key,
					(signed.get(key) ?? 0) +
						signedContribution(row.movementType, row.quantity, row.status),
				);
				damaged.set(
					key,
					(damaged.get(key) ?? 0) +
						signedContribution(row.movementType, row.damagedQuantity ?? '0', row.status),
				);
			}
			return [...signed.entries()].map(([key, quantity]) => {
				const [warehouseId, productId, binId] = key.split('::');
				return {
					productId: productId!,
					warehouseId: warehouseId!,
					binId: binId === '' ? null : binId!,
					quantity: quantity.toFixed(3),
					damaged: (damaged.get(key) ?? 0).toFixed(3),
				};
			});
		},
	};
}

/** In-memory balance repository, mirroring the real upsert semantics. */
function fakeBalances(store: BalanceStore): IStockRepository {
	return {
	availableTotals: async () => [],
		async paginate(request: TStockPaginationRequest) {
			return {
				meta: {
					page: request.page,
					limit: request.limit,
					total: store.size,
					totalPages: 1,
				},
				data: [...store.values()],
			};
		},
		async findByKey(key) {
			return store.get(keyOf(key)) ?? null;
		},
		async lockForCost(key) {
			const row = store.get(keyOf(key));
			return {
				quantityOnHand: row?.quantityOnHand ?? '0',
				quantityDamaged: row?.quantityDamaged ?? '0',
				availableCost: 0,
				averageCost: row?.averageCost ?? 0,
				totalValue: row?.totalValue ?? 0,
			};
		},
		async setCost(key, cost) {
			const row = store.get(keyOf(key));
			if (row) Object.assign(row, cost);
		},
		async listByScope(scopeOrganizationId) {
			return [...store.values()].filter(
				(row) => row.organizationId === scopeOrganizationId,
			);
		},
		async applyDelta(key, delta: TStockDelta) {
			const existing = store.get(keyOf(key));
			if (!existing) {
				// Mirror the repository: a negative opening delta is refused
				// (the CHECK constraints would reject it in the database).
				if (Number(delta.quantity) < 0) {
					throw new InsufficientStockError('0.000', delta.quantity);
				}
				const openingDamaged = Number(delta.damagedQuantity ?? '0');
				const created = {
					id: `balance-${store.size}`,
					organizationId: key.scopeOrganizationId,
					materialId: key.productId,
					warehouseId: key.warehouseId,
					binId: key.binId,
					quantityOnHand: delta.quantity,
					quantityReserved: '0',
					quantityDamaged: openingDamaged.toFixed(3),
					quantityAvailable: (Number(delta.quantity) - openingDamaged).toFixed(3),
					averageCost: 0,
					totalValue: 0,
					lastMovementAt: delta.occurredAt,
					createdAt: new Date(),
					updatedAt: null,
				} as TStockSelect;
				store.set(keyOf(key), created);
				return created;
			}
			// Accumulate — the whole point of the serialized upsert-then-lock
			// path. Mirrors the repository's conditional UPDATE: a delta that
			// would overdraw the balance is refused, not applied.
			const onHand = Number(existing.quantityOnHand) + Number(delta.quantity);
			// B-13: damaged units are on hand but never available.
			const damagedNow = Number(existing.quantityDamaged ?? '0') + Number(delta.damagedQuantity ?? '0');
			if (onHand < 0 || damagedNow < 0 || onHand - damagedNow < 0) {
				throw new InsufficientStockError(
					(Number(existing.quantityOnHand) - Number(existing.quantityDamaged ?? '0')).toFixed(3),
					delta.quantity,
				);
			}
			existing.quantityOnHand = onHand.toFixed(3);
			existing.quantityDamaged = damagedNow.toFixed(3);
			existing.quantityAvailable = (onHand - damagedNow).toFixed(3);
			existing.lastMovementAt = delta.occurredAt;
			return existing;
		},
		async setQuantity(key, quantity, _lastMovementAt, _tx, damagedQuantity = '0') {
			const existing = store.get(keyOf(key));
			if (existing) {
				existing.quantityOnHand = quantity;
				existing.quantityDamaged = damagedQuantity;
				existing.quantityAvailable = (Number(quantity) - Number(damagedQuantity)).toFixed(3);
				return existing;
			}
			const created = {
				id: `balance-${store.size}`,
				organizationId: key.scopeOrganizationId,
				materialId: key.productId,
				warehouseId: key.warehouseId,
				binId: key.binId,
				quantityOnHand: quantity,
				quantityReserved: '0',
				quantityAvailable: quantity,
				averageCost: 0,
				totalValue: 0,
				lastMovementAt: null,
				createdAt: new Date(),
				updatedAt: null,
			} as TStockSelect;
			store.set(keyOf(key), created);
			return created;
		},
		async remove(key) {
			return store.delete(keyOf(key));
		},
		async availableByProducts() {
			return [];
		},
		async countMaterialStocks() {
			return [];
		},
	};
}

/**
 * Product facade double.
 *
 * @remarks
 * `StockService` only asks it for row decoration (`productsById`,
 * `getNameMap`), so the fake answers from an empty catalogue: the ledger
 * assertions never look at names.
 */
function fakeProducts(): Pick<ExportedProductService, 'productsById' | 'getNameMap'> & {
	asyncProducts?: never;
} {
	return {
		// B-29: postManual reads whether a product is serialized.
		async productsById(ids: string[]) {
			const known = new Map([
				[ITEM_ID, { id: ITEM_ID, isSerialized: false }],
				[SERIAL_ITEM_ID, { id: SERIAL_ITEM_ID, isSerialized: true }],
			]);
			return new Map(ids.filter((id) => known.has(id)).map((id) => [id, known.get(id)!])) as never;
		},
		async getNameMap() {
			return new Map<string, string>();
		},
	};
}

/**
 * Warehouse facade double over the in-memory estate.
 *
 * @remarks
 * This replaces the old `IWarehouseRepository` fake: since ADR-0026 the
 * warehouse→scope mapping belongs to the `warehouse` module, and the only way
 * `inventory` may see it is this contract.
 */
function fakeWarehouses(): Pick<
	ExportedWarehouseService,
	'warehouseExists' | 'organizationScope' | 'getNameMap' | 'idsInScope'
> {
	return {
		async warehouseExists(warehouseId) {
			return WAREHOUSES.some((row) => row.id === warehouseId);
		},
		async organizationScope(warehouseId) {
			const row = WAREHOUSES.find((candidate) => candidate.id === warehouseId);
			return row === undefined
				? { found: false as const }
				: { found: true as const, organizationId: row.organizationId };
		},
		async getNameMap(ids) {
			return new Map(
				WAREHOUSES.filter((row) => ids.includes(row.id)).map((row) => [
					row.id,
					row.name,
				]),
			);
		},
		async idsInScope(organizationId) {
			return WAREHOUSES.filter((row) => row.organizationId === organizationId).map(
				(row) => row.id,
			);
		},
	};
}

/** Kept typed so a drift in the product contract is a compile error. */
export type TStockTestProductRow = TProductSelect;
export type TStockTestMovementRow = TMovementSelect;
/** The product repository is no longer injected by `StockService`; kept for
 * the type-level assertion that the contract still exists. */
export type TStockTestProductRepository = IProductRepository;

let balances: BalanceStore;
let movements: ReturnType<typeof fakeMovements>;
let service: StockService;
/** B-29: serial calls the service made, and serials the fake will refuse. */
let serialCalls: { op: 'issue' | 'receive'; productId: string; serials: readonly string[]; movementId: string | null }[];
let unavailableSerials: string[];

beforeEach(() => {
	balances = new Map();
	movements = fakeMovements();

	// The service brackets claim + reversal row + balance in
	// `database.transaction`, and relies on the rollback to undo a claim when a
	// guard fails. The fake models that with a snapshot: on throw, movements and
	// balances are restored to their pre-transaction state.
	const database = {
		transaction: async (callback: (tx: null) => unknown) => {
			const movementSnapshot = movements.rows.map((row) => ({ ...row }));
			const balanceSnapshot = new Map(
				[...balances.entries()].map(([key, row]) => [key, { ...row }]),
			);
			try {
				return await callback(null);
			} catch (error) {
				movements.rows.length = 0;
				movements.rows.push(...movementSnapshot);
				balances.clear();
				for (const [key, row] of balanceSnapshot) balances.set(key, row);
				throw error;
			}
		},
	} as never;

	container.register(MOVEMENT_REPOSITORY_TOKEN, { useValue: movements });
	container.register(STOCK_REPOSITORY_TOKEN, {
		useValue: fakeBalances(balances),
	});
	container.register(STOCK_SERVICE_TOKEN, {
		useValue: new StockService(
			movements,
			container.resolve(STOCK_REPOSITORY_TOKEN),
			fakeWarehouses() as never,
			fakeProducts() as never,
			// Photo URLs are decoration only; the ledger tests do not assert them.
			{ presignGet: () => '' },
			createNumberingDouble(),
			new AuditWriterDouble(),
			database,
			{
				async averageCostOf() {
					return 500;
				},
				async issueUnits(productId, serials, data) {
					serialCalls.push({ op: 'issue', productId, serials, movementId: data.movementId });
					return { missing: serials.filter((serial) => unavailableSerials.includes(serial)), units: [] };
				},
				async receiveManualUnits(productId, serials, data) {
					serialCalls.push({ op: 'receive', productId, serials, movementId: data.movementId });
					return [];
				},
			},
			{
				getProject: async (id: string) => (id === PROJECT_ID ? ({ id, status: 'active' } as never) : null),
				activeProjectOptions: async () => [],
			},
		),
	});
	serialCalls = [];
	unavailableSerials = [];
	service = container.resolve<StockService>(STOCK_SERVICE_TOKEN);
});

/** Reads the balance row a scope/warehouse/product combination should produce. */
async function balanceOf(
	scope: string | null,
	warehouseId: string,
): Promise<string> {
	const row = await service.balanceFor(scope, warehouseId, ITEM_ID, null);
	return row?.quantityOnHand ?? '0';
}

describe('stock — scope rule', () => {
	test('a receipt into an organization warehouse lands in that organization scope', async () => {
		const posted = await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: ORG_A_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'receipt',
			quantity: '10.000',
		});

		expect(posted.scopeOrganizationId).toBe(ORG_A);
		expect(posted.balance?.organizationId).toBe(ORG_A);
		expect(await balanceOf(ORG_A, ORG_A_WAREHOUSE)).toBe('10.000');
		// Isolation: org B's scope has no such balance.
		expect(await balanceOf(ORG_B, ORG_A_WAREHOUSE)).toBe('0');
	});

	test('a receipt into a global warehouse produces ONE shared row', async () => {
		const posted = await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: GLOBAL_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'receipt',
			quantity: '10.000',
		});

		// The scope follows the WAREHOUSE, not the caller.
		expect(posted.scopeOrganizationId).toBeNull();
		expect(posted.balance?.organizationId).toBeNull();
	});

	test('org B sees and adds to the stock org A received into a global warehouse', async () => {
		await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: GLOBAL_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'receipt',
			quantity: '10.000',
		});
		const second = await service.postMovement({
			actorOrganizationId: ORG_B,
			warehouseId: GLOBAL_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'receipt',
			quantity: '5.000',
		});

		// One shared balance, and the movement still records WHO acted.
		expect(second.balance?.quantityOnHand).toBe('15.000');
		expect(await balanceOf(null, GLOBAL_WAREHOUSE)).toBe('15.000');
		expect(second.movement.organizationId).toBe(ORG_B);
	});

	test('the shared and per-tenant balances for one product never mix', async () => {
		await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: GLOBAL_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'receipt',
			quantity: '10.000',
		});
		await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: ORG_A_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'receipt',
			quantity: '3.000',
		});

		expect(await balanceOf(null, GLOBAL_WAREHOUSE)).toBe('10.000');
		expect(await balanceOf(ORG_A, ORG_A_WAREHOUSE)).toBe('3.000');
		expect(balances.size).toBe(2);
	});

	test('an unknown warehouse is a 422 reference error, not a silent global scope', async () => {
		// ADR-0026: the scope answer comes from the `warehouse` facade, and a
		// `{ found: false }` answer must stop the write.
		await expect(
			service.resolveScope('01920000-0000-7000-8000-00000000dead'),
		).rejects.toBeInstanceOf(InventoryReferenceError);
	});

	test('assertWarehouseLive refuses an unknown or archived warehouse (BE-8-3)', async () => {
		// No organization link decides any more: a live warehouse passes and an
		// absent one is `warehouse.notFound`.
		await expect(
			service.assertWarehouseLive('01920000-0000-7000-8000-00000000dead'),
		).rejects.toMatchObject({ key: 'warehouse.notFound' });
		await expect(service.assertWarehouseLive(ORG_A_WAREHOUSE)).resolves.toBeUndefined();
	});
});

describe('stock — negative stock is refused', () => {
	test.each([
		'issue',
		'transfer_out',
		'adjustment_out',
		'return_out',
		'consumption',
		'issue',
	] as const)('%s cannot take the balance below zero', async (movementType) => {
		await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: ORG_A_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'receipt',
			quantity: '5.000',
		});

		await expect(
			service.postMovement({
				actorOrganizationId: ORG_A,
				warehouseId: ORG_A_WAREHOUSE,
				productId: ITEM_ID,
				movementType,
				quantity: '6.000',
				...(movementType === 'transfer_out'
					? { targetWarehouseId: ORG_B_WAREHOUSE }
					: {}),
			}),
		).rejects.toBeInstanceOf(InsufficientStockError);

		// The refusal left nothing behind.
		expect(await balanceOf(ORG_A, ORG_A_WAREHOUSE)).toBe('5.000');
	});

	test('an exact draw-down to zero is allowed', async () => {
		await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: ORG_A_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'receipt',
			quantity: '5.000',
		});
		await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: ORG_A_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'issue',
			quantity: '5.000',
		});

		expect(await balanceOf(ORG_A, ORG_A_WAREHOUSE)).toBe('0.000');
	});

	test('stock in another organization does not license a withdrawal', async () => {
		await service.postMovement({
			actorOrganizationId: ORG_B,
			warehouseId: ORG_B_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'receipt',
			quantity: '100.000',
		});

		// Org A's warehouse is empty even though org B is stocked.
		await expect(
			service.postMovement({
				actorOrganizationId: ORG_A,
				warehouseId: ORG_A_WAREHOUSE,
				productId: ITEM_ID,
				movementType: 'issue',
				quantity: '1.000',
			}),
		).rejects.toBeInstanceOf(InsufficientStockError);
	});
});

describe('stock — reversal', () => {
	test('reversing a receipt is refused when its stock has already been issued', async () => {
		const receipt = await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: ORG_A_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'receipt',
			quantity: '10.000',
		});
		await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: ORG_A_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'issue',
			quantity: '4.000',
		});
		expect(await balanceOf(ORG_A, ORG_A_WAREHOUSE)).toBe('6.000');

		// 6 - 10 = -4 would be negative, so it must be refused, not applied.
		// A reversal is not a licence to go negative.
		await expect(
			service.reverseMovement(receipt.movement.id, ORG_A),
		).rejects.toBeInstanceOf(InsufficientStockError);

		expect(await balanceOf(ORG_A, ORG_A_WAREHOUSE)).toBe('6.000');
	});

	test('a refused reversal leaves the movement posted and retryable', async () => {
		const receipt = await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: ORG_A_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'receipt',
			quantity: '10.000',
		});
		await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: ORG_A_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'issue',
			quantity: '10.000',
		});

		await expect(
			service.reverseMovement(receipt.movement.id, ORG_A),
		).rejects.toBeInstanceOf(InsufficientStockError);

		// The claim was rolled back with the transaction, so the row is still
		// reversable once stock exists again — and no reversal row was written.
		const stored = movements.rows.find((row) => row.id === receipt.movement.id);
		expect(stored?.status).toBe('posted');
		expect(
			movements.rows.filter((row) => row.referenceType === 'reversal'),
		).toHaveLength(0);
	});

	test('reversing an issue returns the stock', async () => {
		await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: ORG_A_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'receipt',
			quantity: '10.000',
		});
		const issue = await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: ORG_A_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'issue',
			quantity: '4.000',
		});
		expect(await balanceOf(ORG_A, ORG_A_WAREHOUSE)).toBe('6.000');

		await service.reverseMovement(issue.movement.id, ORG_A);

		expect(await balanceOf(ORG_A, ORG_A_WAREHOUSE)).toBe('10.000');
	});

	test('the reversal row points at its original and carries the opposite direction', async () => {
		const receipt = await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: ORG_A_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'receipt',
			quantity: '10.000',
		});

		const reversed = await service.reverseMovement(receipt.movement.id, ORG_A);

		expect(reversed.movement.referenceType).toBe('reversal');
		expect(reversed.movement.referenceId).toBe(receipt.movement.id);
		// Reversing an inbound receipt is an outbound movement.
		expect(reversed.movement.movementType).toBe('adjustment_out');
	});

	test('reversing twice is refused', async () => {
		const receipt = await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: ORG_A_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'receipt',
			quantity: '10.000',
		});
		await service.reverseMovement(receipt.movement.id, ORG_A);

		// The first reversal succeeded; a second must not re-apply it.
		await expect(
			service.reverseMovement(receipt.movement.id, ORG_A),
		).rejects.toBeInstanceOf(MovementAlreadyReversedError);
	});

	test('a reversal is reachable from a shared (global) balance', async () => {
		await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: GLOBAL_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'receipt',
			quantity: '10.000',
		});
		const issue = await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: GLOBAL_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'issue',
			quantity: '4.000',
		});

		// Org B reverses what org A posted into the shared space: the scope is
		// the warehouse's, so this touches the same balance row.
		await service.reverseMovement(issue.movement.id, ORG_B);

		expect(await balanceOf(null, GLOBAL_WAREHOUSE)).toBe('10.000');
	});
});

describe('stock — the ledger is the truth', () => {
	/**
	 * The core invariant: incremental balances must equal a full recompute.
	 *
	 * @remarks
	 * This is the test that would catch an incremental update that drifts —
	 * the failure mode D16 exists to prevent.
	 */
	test('balances agree with recomputeFromLedger after a mixed history', async () => {
		await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: ORG_A_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'receipt',
			quantity: '10.000',
		});
		const orgAIssue = await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: ORG_A_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'issue',
			quantity: '3.000',
		});
		await service.postMovement({
			actorOrganizationId: ORG_B,
			warehouseId: GLOBAL_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'receipt',
			quantity: '7.000',
		});
		const globalIssue = await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: GLOBAL_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'issue',
			quantity: '2.000',
		});

		// Reverse the ISSUES: that direction adds stock back, so it is legal.
		// Reversing the receipts would be refused (it would go negative), which
		// is a separate rule already covered above.
		await service.reverseMovement(orgAIssue.movement.id, ORG_A);
		await service.reverseMovement(globalIssue.movement.id, ORG_A);

		const before = {
			orgA: await balanceOf(ORG_A, ORG_A_WAREHOUSE),
			global: await balanceOf(null, GLOBAL_WAREHOUSE),
		};

		// Rebuild from the ledger only.
		await service.recomputeFromLedger(ORG_A);
		await service.recomputeFromLedger(null);

		// The invariant: incremental balances equal a full recompute.
		expect(await balanceOf(ORG_A, ORG_A_WAREHOUSE)).toBe(before.orgA);
		expect(await balanceOf(null, GLOBAL_WAREHOUSE)).toBe(before.global);
		// Sanity: those are the numbers the history implies. Reversing an issue
		// puts its quantity BACK, so both balances grow relative to the issue.
		expect(before.orgA).toBe('10.000'); // 10 - 3 + 3
		expect(before.global).toBe('7.000'); // 7 - 2 + 2
	});

	test('recompute is idempotent', async () => {
		await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: ORG_A_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'receipt',
			quantity: '9.000',
		});

		const first = await service.recomputeFromLedger(ORG_A);
		const second = await service.recomputeFromLedger(ORG_A);

		expect(await balanceOf(ORG_A, ORG_A_WAREHOUSE)).toBe('9.000');
		expect(second).toEqual(first);
	});

	test('recompute removes a fully reversed key instead of leaving a zero row', async () => {
		const receipt = await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: ORG_A_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'receipt',
			quantity: '4.000',
		});
		await service.reverseMovement(receipt.movement.id, ORG_A);

		// The incremental path leaves the zero row; recompute cleans it up.
		expect(balances.size).toBe(1);
		await service.recomputeFromLedger(ORG_A);
		expect(balances.size).toBe(0);
	});

	test('recompute only touches its own scope', async () => {
		await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: ORG_A_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'receipt',
			quantity: '9.000',
		});
		await service.postMovement({
			actorOrganizationId: ORG_B,
			warehouseId: ORG_B_WAREHOUSE,
			productId: ITEM_ID,
			movementType: 'receipt',
			quantity: '2.000',
		});

		await service.recomputeFromLedger(ORG_A);

		expect(await balanceOf(ORG_A, ORG_A_WAREHOUSE)).toBe('9.000');
		// Org B untouched.
		expect(await balanceOf(ORG_B, ORG_B_WAREHOUSE)).toBe('2.000');
	});
});

describe('stock — damaged stock (B-13, M02 E5)', () => {
	const post = (movementType: 'receipt' | 'issue' | 'return_in' | 'return_out', quantity: string, condition?: 'good' | 'damaged') =>
		service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: ORG_A_WAREHOUSE,
			productId: ITEM_ID,
			movementType,
			quantity,
			unitCost: 1_000,
			condition,
		});

	test('a damaged customer return is on hand but never available; a good one is sellable', async () => {
		await post('receipt', '5.000');
		const damaged = await post('return_in', '2.000', 'damaged');
		expect(damaged.movement.damagedQuantity).toBe('2.000');
		expect(damaged.balance).toMatchObject({ quantityOnHand: '7.000', quantityDamaged: '2.000', quantityAvailable: '5.000' });
		const good = await post('return_in', '1.000', 'good');
		expect(good.movement.damagedQuantity).toBe('0.000');
		expect(good.balance).toMatchObject({ quantityOnHand: '8.000', quantityDamaged: '2.000', quantityAvailable: '6.000' });
	});

	test('a delivery or issue cannot take damaged units', async () => {
		await post('receipt', '1.000');
		await post('return_in', '3.000', 'damaged');
		await expect(post('issue', '2.000')).rejects.toBeInstanceOf(InsufficientStockError);
		const issued = await post('issue', '1.000');
		expect(issued.balance).toMatchObject({ quantityOnHand: '3.000', quantityDamaged: '3.000', quantityAvailable: '0.000' });
	});

	test('a return to the supplier takes damaged units first, then sellable ones', async () => {
		await post('receipt', '4.000');
		await post('return_in', '2.000', 'damaged');
		const back = await post('return_out', '3.000');
		expect(back.movement.damagedQuantity).toBe('2.000');
		expect(back.balance).toMatchObject({ quantityOnHand: '3.000', quantityDamaged: '0.000', quantityAvailable: '3.000' });
	});

	test('reversal and recompute keep the damaged part', async () => {
		await post('receipt', '4.000');
		const damaged = await post('return_in', '2.000', 'damaged');
		const reversed = await service.reverseMovement(damaged.movement.id, ORG_A);
		expect(reversed.movement.damagedQuantity).toBe('2.000');
		expect(reversed.balance).toMatchObject({ quantityOnHand: '4.000', quantityDamaged: '0.000', quantityAvailable: '4.000' });
		await post('return_in', '1.000', 'damaged');
		await service.recomputeFromLedger(ORG_A);
		expect(await service.balanceFor(ORG_A, ORG_A_WAREHOUSE, ITEM_ID, null)).toMatchObject({
			quantityOnHand: '5.000',
			quantityDamaged: '1.000',
			quantityAvailable: '4.000',
		});
	});
});

describe('stock — moving-average cost (ADR-0011 §5)', () => {
	test('cost follows receipts, issues and reversals, and recompute rebuilds the same value', async () => {
		const post = (
			movementType: 'receipt' | 'issue',
			quantity: string,
			unitCost?: number,
		) =>
			service.postMovement({
				actorOrganizationId: ORG_A,
				warehouseId: ORG_A_WAREHOUSE,
				productId: ITEM_ID,
				movementType,
				quantity,
				unitCost,
			});
		const first = await post('receipt', '10.000', 1_000);
		expect(first.movement.unitCost).toBe(1_000);
		await post('receipt', '5.000', 1_300);
		const issue = await post('issue', '3.000');
		// Outbound leaves at the average of 16 500 / 15.
		expect(issue.movement.unitCost).toBe(1_100);
		expect(issue.balance).toMatchObject({ averageCost: 1_100, totalValue: 13_200 });
		const reversal = await service.reverseMovement(issue.movement.id, ORG_A);
		expect(reversal.movement.unitCost).toBe(1_100);
		expect(reversal.balance).toMatchObject({ averageCost: 1_100, totalValue: 16_500 });

		const before = await service.balanceFor(ORG_A, ORG_A_WAREHOUSE, ITEM_ID, null);
		await service.recomputeFromLedger(ORG_A);
		const after = await service.balanceFor(ORG_A, ORG_A_WAREHOUSE, ITEM_ID, null);
		expect(after).toMatchObject({
			averageCost: before!.averageCost,
			totalValue: before!.totalValue,
		});
	});
});

describe('stock — manual receipt and issue (B-29, KF-G1)', () => {
	const manual = (overrides: Record<string, unknown> = {}) => ({
		actorOrganizationId: ORG_A,
		warehouseId: ORG_A_WAREHOUSE,
		productId: ITEM_ID,
		quantity: '5.000',
		createdBy: 'warehouse-user',
		...overrides,
	});

	test('an issue to a project names the project on the movement and lowers the stock', async () => {
		await service.postManual('receipt', manual({ quantity: '50.000' }));
		const posted = await service.postManual('issue', manual({ projectId: PROJECT_ID }));
		expect(posted.movement).toMatchObject({ movementType: 'issue', referenceType: 'project', referenceId: PROJECT_ID });
		expect(await balanceOf(ORG_A, ORG_A_WAREHOUSE)).toBe('45.000');
	});

	test('an unknown project is refused before anything is posted', async () => {
		await service.postManual('receipt', manual({ quantity: '10.000' }));
		const before = movements.rows.length;
		await expect(
			service.postManual('issue', manual({ projectId: '01920000-0000-7000-8000-0000000000zz' })),
		).rejects.toBeInstanceOf(ManualStockError);
		expect(movements.rows).toHaveLength(before);
	});

	test('a serialized item needs one serial per unit and a whole quantity', async () => {
		await expect(
			service.postManual('receipt', manual({ productId: SERIAL_ITEM_ID, quantity: '2.000', serialNumbers: ['SN-1'] })),
		).rejects.toBeInstanceOf(ManualStockError);
		await expect(
			service.postManual('receipt', manual({ productId: SERIAL_ITEM_ID, quantity: '1.500', serialNumbers: ['SN-1'] })),
		).rejects.toBeInstanceOf(ManualStockError);
		// A non-serialized item refuses serials.
		await expect(service.postManual('receipt', manual({ serialNumbers: ['SN-X'] }))).rejects.toBeInstanceOf(ManualStockError);
		expect(movements.rows).toHaveLength(0);
	});

	test('serials follow the movement: receipt brings them in, issue takes them out with the movement id', async () => {
		const received = await service.postManual(
			'receipt',
			manual({ productId: SERIAL_ITEM_ID, quantity: '2.000', serialNumbers: ['SN-1', 'SN-2'] }),
		);
		const issued = await service.postManual(
			'issue',
			manual({ productId: SERIAL_ITEM_ID, quantity: '1.000', serialNumbers: ['SN-1'], projectId: PROJECT_ID }),
		);
		expect(serialCalls).toEqual([
			{ op: 'receive', productId: SERIAL_ITEM_ID, serials: ['SN-1', 'SN-2'], movementId: received.movement.id },
			{ op: 'issue', productId: SERIAL_ITEM_ID, serials: ['SN-1'], movementId: issued.movement.id },
		]);
	});

	test('a serial not in stock fails the whole issue: no movement, stock unchanged', async () => {
		await service.postManual('receipt', manual({ productId: SERIAL_ITEM_ID, quantity: '1.000', serialNumbers: ['SN-1'] }));
		unavailableSerials = ['SN-9'];
		const before = movements.rows.length;
		await expect(
			service.postManual('issue', manual({ productId: SERIAL_ITEM_ID, quantity: '1.000', serialNumbers: ['SN-9'] })),
		).rejects.toBeInstanceOf(ManualStockError);
		expect(movements.rows).toHaveLength(before);
	});

	test('project material: posted issues count at quantity x unit cost, receipts back from site subtract', async () => {
		const exported = new ExportedInventoryService(
			{} as never,
			{} as never,
			{} as never,
			{
				listForProject: async () => [
					{ id: 'm1', code: 'MV-1', movementType: 'issue', quantity: '5.000', unitCost: 1_000_00, occurredAt: new Date(0) },
					{ id: 'm2', code: 'MV-2', movementType: 'receipt', quantity: '1.000', unitCost: 1_000_00, occurredAt: new Date(0) },
				],
			} as never,
		);
		const rows = await exported.projectMaterialMovements(PROJECT_ID);
		expect(rows.map((row) => row.value)).toEqual([5_000_00, -1_000_00]);
		expect(rows[0]).toMatchObject({ id: 'm1', code: 'MV-1' });
	});
});

describe('stock — material storage warehouse guard (BE-9-2)', () => {
	const MATERIAL_LIMITED = '01920000-0000-7000-8000-0000000000m1';
	const MATERIAL_FREE = '01920000-0000-7000-8000-0000000000m2';
	let guarded: StockService;

	beforeEach(() => {
		const materials = new Map<string, { storageWarehouseId: string | null }>([
			[MATERIAL_LIMITED, { storageWarehouseId: ORG_A_WAREHOUSE }],
			[MATERIAL_FREE, { storageWarehouseId: null }],
		]);
		guarded = new StockService(
			movements,
			container.resolve(STOCK_REPOSITORY_TOKEN),
			fakeWarehouses() as never,
			fakeProducts() as never,
			{ presignGet: () => '' },
			createNumberingDouble(),
			new AuditWriterDouble(),
			{ transaction: async (callback: (tx: null) => unknown) => callback(null) } as never,
			undefined,
			undefined,
			{ findById: async (id: string) => (materials.get(id) as never) ?? null },
		);
	});

	const post = (movementType: string, warehouseId: string, productId = MATERIAL_LIMITED, extra: object = {}) =>
		guarded.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId,
			productId,
			movementType: movementType as never,
			quantity: '2.000',
			...extra,
		});

	// Every inbound write path ends here: manual receipt (`postManual`), goods
	// receipt posting (procurement), adjustment increase, sales return, transfer
	// in. The material create opening quantity and the opening stock import are
	// checked before they post (material / adjustment service tests).
	test.each([
		['receipt (stock receive, goods receipt)', 'receipt'],
		['adjustment increase', 'adjustment_in'],
		['return in', 'return_in'],
		['transfer in', 'transfer_in'],
	])('%s into another warehouse is refused with the storage warehouse name', async (_path, movementType) => {
		const error = await post(movementType, ORG_B_WAREHOUSE).catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(StorageWarehouseMismatchError);
		expect((error as StorageWarehouseMismatchError).params).toEqual({ warehouse: 'Warehouse wa' });
		expect(movements.rows).toHaveLength(0);
	});

	test('the same movements into the storage warehouse post', async () => {
		for (const movementType of ['receipt', 'adjustment_in', 'return_in', 'transfer_in']) await post(movementType, ORG_A_WAREHOUSE);
		expect(movements.rows).toHaveLength(4);
	});

	test('a transfer out is refused when its target is not the storage warehouse', async () => {
		await post('receipt', ORG_A_WAREHOUSE);
		await expect(post('transfer_out', ORG_A_WAREHOUSE, MATERIAL_LIMITED, { targetWarehouseId: ORG_B_WAREHOUSE })).rejects.toBeInstanceOf(
			StorageWarehouseMismatchError,
		);
	});

	test('outbound movements are never blocked (existing stock elsewhere stays usable)', async () => {
		await post('receipt', ORG_B_WAREHOUSE, MATERIAL_FREE);
		await expect(post('issue', ORG_B_WAREHOUSE, MATERIAL_FREE)).resolves.toBeDefined();
		// A limited material holding legacy stock elsewhere (posted before the
		// limit, here by the unguarded service) can still issue it.
		await service.postMovement({
			actorOrganizationId: ORG_A,
			warehouseId: ORG_B_WAREHOUSE,
			productId: MATERIAL_LIMITED,
			movementType: 'receipt',
			quantity: '5.000',
		});
		expect(await guarded.materialStorableIn(MATERIAL_LIMITED, ORG_B_WAREHOUSE)).toBe(false);
		await expect(post('issue', ORG_B_WAREHOUSE)).resolves.toBeDefined();
	});

	test('a material without storage warehouse, a product, or a component item type is not limited', async () => {
		await post('receipt', ORG_B_WAREHOUSE, MATERIAL_FREE);
		await post('receipt', ORG_B_WAREHOUSE, ITEM_ID);
		await post('receipt', ORG_B_WAREHOUSE, MATERIAL_LIMITED, { itemType: 'component' });
		expect(movements.rows).toHaveLength(3);
		expect(await guarded.materialStorableIn(MATERIAL_LIMITED, ORG_A_WAREHOUSE)).toBe(true);
	});
});

describe('stock — opening movement of a new unit (ERP-0295)', () => {
	test('a unit created outside a document enters the ledger as a one-piece receipt with its movement unit', async () => {
		const movementId = await service.postUnitOpening({
			itemType: 'product',
			itemId: SERIAL_ITEM_ID,
			unitId: 'unit-1',
			warehouseId: GLOBAL_WAREHOUSE,
			binId: null,
			unitCost: 2_500_000_00,
			createdBy: 'user-1',
		});
		const row = movements.rows.find((candidate) => candidate.id === movementId);
		expect(row).toMatchObject({ movementType: 'receipt', quantity: '1', referenceType: 'unit_opening', referenceId: 'unit-1' });
		expect(movements.units).toEqual([{ movementId, productUnitId: 'unit-1', componentUnitId: null }]);
	});
});
