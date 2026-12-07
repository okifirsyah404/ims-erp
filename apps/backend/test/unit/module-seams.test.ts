/**
 * The ADR-0026 module seams, tested without a database.
 *
 * @remarks
 * The module split moved three things behind export facades and left one pure
 * projection behind. Each of them is a **boundary**, so what is worth testing
 * is the boundary's own contract, not the rules behind it:
 *
 * - `ExportedProductService.assertProduct` — the "does this product exist"
 *   question every other module asks before writing a logical id (ADR-0014).
 *   An unknown id must surface as the product module's own 404 type, so
 *   callers never translate it.
 * - `ExportedWarehouseService.organizationScope` — the stock ledger derives a
 *   balance's scope from the warehouse, so "unknown warehouse" must be a
 *   distinguishable answer (`{ found: false }`) rather than a `null` scope,
 *   which is a legitimate value meaning "the global warehouse".
 * - `SerialUnitService.registerUnit` — a unit is only meaningful for a
 *   serialized product, and its status must be legal for the product's kind.
 * - `withWarehouseQuantity` — the product list's warehouse column, which used
 *   to be a correlated subquery over `inventory.stocks` (forbidden, ADR-0026)
 *   and is now a pure zip.
 *
 * Only repositories are doubled here; every service and function under test is
 * the real implementation.
 */
import { describe, expect, test } from 'bun:test';
import type {
	ProductKind,
	TProductModelSelect,
} from '@drizzle/schemas/product.schema';
import type { TWarehouseSelect } from '@drizzle/schemas/warehouse.schema';
import type { IProductRepository } from '../../src/app/product/contracts/product.repository.interface';
import type { IProductCategoryRepository } from '../../src/app/product/contracts/product-category.repository.interface';
import type { TProductInventoryPort } from '../../src/app/product/contracts/product-counts.port';
import type { TProductSnapshot } from '../../src/app/product/services/exported-product.service';
import { ExportedProductService } from '../../src/app/product/services/exported-product.service';
import { ProductNotFoundError } from '../../src/app/product/errors/product.errors';
import { withWarehouseQuantity } from '../../src/app/product/utils/warehouse-quantity';
import type { IWarehouseRepository } from '../../src/app/warehouse/contracts/warehouse.repository.interface';
import type { AddressService } from '../../src/app/location/services/address.service';
import type { IWarehouseStorageRepository } from '../../src/app/warehouse/contracts/warehouse-storage.repository.interface';
import { ExportedWarehouseService } from '../../src/app/warehouse/services/exported-warehouse.service';
import type { IUnitLedgerPort } from '../../src/shared/units/unit-move';
import { SerialUnitService } from '../../src/app/inventory/services/serial-unit.service';
import { InventoryRuleViolationError, SerialNumberTakenError } from '../../src/app/inventory/errors/inventory.errors';

/**
 * A product row as the legacy serial-unit service still reads it: the model
 * plus the pre-ADR-0036 kind flags (`item_serials` stays until phase I6).
 */
type TProductSelect = TProductModelSelect & { productKind: ProductKind; isSerialized: boolean; isStockTracked: boolean };

const ORG = 'org-a';
const PRODUCT = '01920000-0000-7000-8000-000000000001';
const WAREHOUSE = '01920000-0000-7000-8000-0000000000aa';
const UNKNOWN = '01920000-0000-7000-8000-00000000dead';

/** One alive product row, shaped like the repository's select. */
function productRow(overrides: Partial<TProductSelect> = {}): TProductSelect {
	return {
		id: PRODUCT,
		organizationId: ORG,
		code: 'PRD-00001',
		sku: 'CTRL-01',
		serialNumber: null,
		name: 'Door controller',
		description: null,
		productKind: 'product' satisfies ProductKind,
		productCategoryId: null,
		brand: null,
		specification: null,
		imageObjectKey: null,
		unitLabel: 'pcs',
		isActive: true,
		isSerialized: true,
		isStockTracked: true,
		minStockQty: '0',
		barcode: null,
		sellingPrice: 0,
		purchasePrice: 0,
		currencyCode: 'IDR',
		createdAt: new Date(0),
		updatedAt: null,
		deletedAt: null,
		...overrides,
	} as TProductSelect;
}

/** The product facade over an in-memory product table. */
function makeProductFacade(rows: TProductSelect[] = [productRow()]) {
	const products: Pick<IProductRepository, 'findById'> = {
		async findById(id: string) {
			return rows.find((row) => row.id === id && row.deletedAt === null) ?? null;
		},
	};
	const facade = new ExportedProductService(
		// Only `findById` is reached by `assertProduct`; the rest of the
		// repository surface is not exercised here.
		products as IProductRepository,
		{} as IProductCategoryRepository,
		// No component or material carries these ids (ADR-0036 catalogs).
		{ catalogItemsByIds: async () => [] } as unknown as TProductInventoryPort,
	);
	return { facade, rows };
}

describe('seam — ExportedProductService.assertProduct (ADR-0026)', () => {
	test('an unknown id is the product module’s own 404, not a raw null', async () => {
		const { facade } = makeProductFacade();

		await expect(facade.assertProduct(UNKNOWN)).rejects.toBeInstanceOf(
			ProductNotFoundError,
		);
	});

	test('a known id returns the snapshot another module may rely on', async () => {
		const { facade } = makeProductFacade();

		const snapshot: TProductSnapshot = await facade.assertProduct(PRODUCT);

		expect(snapshot).toEqual({
			id: PRODUCT,
			organizationId: ORG,
			code: 'PRD-00001',
			sku: 'CTRL-01',
			name: 'Door controller',
			unitLabel: 'pcs',
			sellingPrice: 0,
			purchasePrice: 0,
			specification: null,
			productKind: 'product',
			imageObjectKey: null,
			isActive: true,
			isSerialized: true,
			isStockTracked: true,
			productCategoryId: null,
			// B-30: the standard warranty months travel with the snapshot.
			warrantyMonths: null,
		});
	});

	test('a soft-deleted product is absent, exactly like an unknown id', async () => {
		// The archive is a soft delete, so "exists" must mean "alive": a line
		// written against an archived product would reference a row no read
		// path can decorate.
		const { facade } = makeProductFacade([
			productRow({ deletedAt: new Date(0) } as Partial<TProductSelect>),
		]);

		await expect(facade.assertProduct(PRODUCT)).rejects.toBeInstanceOf(
			ProductNotFoundError,
		);
	});
});

/** The warehouse facade over in-memory warehouse rows. */
function makeWarehouseFacade(rows: TWarehouseSelect[] = []) {
	const warehouses: Pick<IWarehouseRepository, 'findById'> = {
		async findById(id: string) {
			return rows.find((row) => row.id === id && row.deletedAt === null) ?? null;
		},
	};
	const facade = new ExportedWarehouseService(
		warehouses as IWarehouseRepository,
		{} as IWarehouseStorageRepository,
		{ listByOwner: async () => [] } as unknown as AddressService,
	);
	return { facade };
}

/** One warehouse row. `organizationId: null` is the GLOBAL scope, not "missing". */
function warehouseRow(
	overrides: Partial<TWarehouseSelect> = {},
): TWarehouseSelect {
	return {
		id: WAREHOUSE,
		organizationId: ORG,
		code: 'MAIN',
		name: 'Main warehouse',
		responsibleEmployeeId: null,
		isDefault: false,
		isActive: true,
		imageUrl: null,
		createdAt: new Date(0),
		updatedAt: null,
		deletedAt: null,
		...overrides,
	} as TWarehouseSelect;
}

describe('seam — ExportedWarehouseService.organizationScope (ADR-0026)', () => {
	test('an unknown warehouse is found:false, never a null scope', async () => {
		// The distinction matters: `null` is a real answer (the global
		// warehouse), so collapsing "missing" into it would post stock to the
		// shared balance of a warehouse that does not exist.
		const { facade } = makeWarehouseFacade([]);

		expect(await facade.organizationScope(UNKNOWN)).toEqual({ found: false });
	});

	test('an org-owned warehouse reports its organization', async () => {
		const { facade } = makeWarehouseFacade([warehouseRow()]);

		expect(await facade.organizationScope(WAREHOUSE)).toEqual({
			found: true,
			organizationId: ORG,
		});
	});

	test('a global warehouse is found with a null organization', async () => {
		const { facade } = makeWarehouseFacade([
			warehouseRow({ organizationId: null }),
		]);

		expect(await facade.organizationScope(WAREHOUSE)).toEqual({
			found: true,
			organizationId: null,
		});
	});
});

/** In-memory unit table behind {@link IUnitLedgerPort}: guarded moves like the SQL ones. */
function makeUnitLedger() {
	const rows: { id: string; modelId: string; serialNumber: string; status: string; storageWarehouseId: string | null; customerId: string | null; unitCost: number | null }[] = [];
	const ledger: IUnitLedgerPort = {
		async serialsIn(modelId, warehouseId, statuses) {
			return rows
				.filter((row) => row.modelId === modelId && row.storageWarehouseId === warehouseId && statuses.includes(row.status))
				.map((row) => row.serialNumber);
		},
		async unitsBySerials(modelId, serials) {
			return rows
				.filter((row) => row.modelId === modelId && serials.includes(row.serialNumber))
				.map((row) => ({ id: row.id, serialNumber: row.serialNumber, unitCost: row.unitCost }));
		},
		async serialsTaken(serials) {
			return rows.filter((row) => serials.includes(row.serialNumber)).map((row) => row.serialNumber);
		},
		async createUnits(modelId, units) {
			return units.map((unit) => {
				const row = {
					id: `unit-${rows.length + 1}`,
					modelId,
					serialNumber: unit.serialNumber,
					status: 'in_stock',
					storageWarehouseId: unit.storageWarehouseId,
					customerId: null,
					unitCost: unit.unitCost,
				};
				rows.push(row);
				return { id: row.id, serialNumber: row.serialNumber, unitCost: row.unitCost };
			});
		},
		async moveBySerials(modelId, serials, move) {
			const hit = rows.filter(
				(row) =>
					row.modelId === modelId &&
					serials.includes(row.serialNumber) &&
					move.from.includes(row.status as never) &&
					(!move.fromWarehouseId || row.storageWarehouseId === move.fromWarehouseId) &&
					(!move.fromCustomerId || row.customerId === move.fromCustomerId),
			);
			for (const row of hit) {
				row.status = move.to;
				row.storageWarehouseId = move.storageWarehouseId;
				if (move.customerId !== undefined) row.customerId = move.customerId;
			}
			return hit.map((row) => ({ id: row.id, serialNumber: row.serialNumber, unitCost: row.unitCost }));
		},
	};
	return { ledger, rows };
}

/** The unit ledger service over fresh in-memory product and component unit tables. */
function makeSerialUnitService(products: TProductSelect[] = [productRow()]) {
	const product = makeUnitLedger();
	const component = makeUnitLedger();
	const movementUnits: { movementId: string; productUnitId: string | null; componentUnitId: string | null }[] = [];
	const service = new SerialUnitService(component.ledger, {
		async assertProduct(productId: string) {
			const row = products.find((candidate) => candidate.id === productId);
			if (!row) throw new ProductNotFoundError();
			return { id: row.id, sku: row.sku, productKind: row.productKind } as never;
		},
		productUnitLedger: () => product.ledger,
	}, {
		async recordUnits(movementId, units) {
			movementUnits.push(...units.map((unit) => ({ movementId, ...unit })));
		},
	});
	return { service, product: product.rows, component: component.rows, movementUnits };
}

const TX = {} as never;
const newUnit = (serialNumber: string) => ({
	serialNumber,
	storageWarehouseId: WAREHOUSE,
	binId: null,
	acquiredOn: '2026-12-01',
	supplierWarrantyExpiresOn: '2027-12-01',
	unitCost: 1_000,
	purchaseOrderLineId: 'po-line',
	movementId: 'mv-receipt',
});

describe('seam — SerialUnitService unit ledger (ERP-0295, BE-9-1)', () => {
	test('a material has no units, and an unknown item is refused by the product contract', async () => {
		const { service, product, component } = makeSerialUnitService([productRow({ id: PRODUCT, productKind: 'material' })]);
		await expect(service.receiveUnits(PRODUCT, [newUnit('SN-1')], TX)).rejects.toBeInstanceOf(InventoryRuleViolationError);
		await expect(service.receiveUnits(UNKNOWN, [newUnit('SN-1')], TX)).rejects.toBeInstanceOf(ProductNotFoundError);
		expect([...product, ...component]).toHaveLength(0);
	});

	test('a receipt creates one in-stock unit per serial on the catalog unit table and records the movement units', async () => {
		const { service, product, component, movementUnits } = makeSerialUnitService();
		const units = await service.receiveUnits(PRODUCT, [newUnit('SN-1'), newUnit('SN-2')], TX);
		expect(units).toEqual([
			{ productUnitId: 'unit-1', componentUnitId: null, serialNumber: 'SN-1', unitCost: 1_000 },
			{ productUnitId: 'unit-2', componentUnitId: null, serialNumber: 'SN-2', unitCost: 1_000 },
		]);
		expect(product.map((row) => row.status)).toEqual(['in_stock', 'in_stock']);
		expect(component).toHaveLength(0);
		expect(movementUnits).toHaveLength(2);
	});

	test('a component unit lands on the component unit table', async () => {
		const { service, product, component } = makeSerialUnitService([productRow({ id: PRODUCT, productKind: 'component' })]);
		const [unit] = await service.receiveUnits(PRODUCT, [newUnit('C-1')], TX);
		expect(unit).toEqual({ productUnitId: null, componentUnitId: 'unit-1', serialNumber: 'C-1', unitCost: 1_000 });
		expect(product).toHaveLength(0);
		expect(component).toHaveLength(1);
	});

	test('a repeated or already used serial is refused before any write', async () => {
		const { service, product } = makeSerialUnitService();
		await expect(service.receiveUnits(PRODUCT, [newUnit('SN-1'), newUnit('SN-1')], TX)).rejects.toBeInstanceOf(SerialNumberTakenError);
		await service.receiveUnits(PRODUCT, [newUnit('SN-1')], TX);
		await expect(service.receiveUnits(PRODUCT, [newUnit('SN-1')], TX)).rejects.toBeInstanceOf(SerialNumberTakenError);
		expect(product).toHaveLength(1);
	});

	test('delivery sells only in-stock units of the warehouse; a sold unit cannot be sold again', async () => {
		const { service, product } = makeSerialUnitService();
		await service.receiveUnits(PRODUCT, [newUnit('SN-1'), newUnit('SN-2')], TX);
		const first = await service.sellUnits(PRODUCT, ['SN-1', 'SN-9'], { warehouseId: WAREHOUSE, customerId: 'cust', movementId: 'mv-1' }, TX);
		expect(first).toEqual({ missing: ['SN-9'], units: [{ productUnitId: 'unit-1', componentUnitId: null, serialNumber: 'SN-1', unitCost: 1_000 }] });
		const again = await service.sellUnits(PRODUCT, ['SN-1'], { warehouseId: WAREHOUSE, customerId: 'cust', movementId: 'mv-2' }, TX);
		expect(again.missing).toEqual(['SN-1']);
		expect(product[0]).toMatchObject({ status: 'sold', storageWarehouseId: null, customerId: 'cust' });
	});

	test('a customer return takes back the same unit; a purchase return sends it to the supplier', async () => {
		const { service, product } = makeSerialUnitService();
		await service.receiveUnits(PRODUCT, [newUnit('SN-1')], TX);
		await service.sellUnits(PRODUCT, ['SN-1'], { warehouseId: WAREHOUSE, customerId: 'cust', movementId: 'mv-1' }, TX);
		const back = await service.receiveCustomerUnits(PRODUCT, ['SN-1'], { warehouseId: WAREHOUSE, binId: null, status: 'damaged', movementId: 'mv-2' }, TX);
		expect(back.units).toEqual([{ productUnitId: 'unit-1', componentUnitId: null, serialNumber: 'SN-1', unitCost: 1_000 }]);
		const returned = await service.returnUnits(PRODUCT, ['SN-1'], { warehouseId: WAREHOUSE, movementId: 'mv-3' }, TX);
		expect(returned.missing).toEqual([]);
		expect(product).toHaveLength(1);
		expect(product[0]).toMatchObject({ status: 'returned', customerId: null });
	});

	test('a customer return only takes back units sold to that customer', async () => {
		const { service, product } = makeSerialUnitService();
		await service.receiveUnits(PRODUCT, [newUnit('SN-1')], TX);
		await service.sellUnits(PRODUCT, ['SN-1'], { warehouseId: WAREHOUSE, customerId: 'cust-a', movementId: 'mv-1' }, TX);
		const data = { warehouseId: WAREHOUSE, binId: null, status: 'in_stock' as const, movementId: 'mv-2' };
		const foreign = await service.receiveCustomerUnits(PRODUCT, ['SN-1'], { ...data, customerId: 'cust-b' }, TX);
		expect(foreign).toEqual({ missing: ['SN-1'], units: [] });
		expect(product[0]).toMatchObject({ status: 'sold', customerId: 'cust-a' });
		const own = await service.receiveCustomerUnits(PRODUCT, ['SN-1'], { ...data, customerId: 'cust-a' }, TX);
		expect(own.missing).toEqual([]);
	});

	test('the serial picker refuses an item of another catalog', async () => {
		const { service } = makeSerialUnitService();
		await expect(service.inStockSerials(PRODUCT, WAREHOUSE, 'component')).rejects.toBeInstanceOf(InventoryRuleViolationError);
		expect(await service.inStockSerials(PRODUCT, WAREHOUSE, 'product')).toEqual([]);
	});

	test('a manual receipt brings an issued unit back and creates a unit for an unknown serial', async () => {
		const { service, product } = makeSerialUnitService();
		await service.receiveUnits(PRODUCT, [newUnit('SN-1')], TX);
		expect((await service.issueUnits(PRODUCT, ['SN-1'], { warehouseId: WAREHOUSE, movementId: 'mv-1' }, TX)).missing).toEqual([]);
		const units = await service.receiveManualUnits(
			PRODUCT,
			['SN-1', 'SN-NEW'],
			{ warehouseId: WAREHOUSE, binId: null, movementId: 'mv-2', acquiredOn: '2026-12-02', unitCost: null },
			TX,
		);
		expect(units.map((unit) => unit.productUnitId)).toEqual(['unit-1', 'unit-2']);
		expect(product.map((row) => row.status)).toEqual(['in_stock', 'in_stock']);
	});
});

describe('seam — withWarehouseQuantity', () => {
	test('maps the on-hand totals onto the page rows', () => {
		const rows = [{ id: 'p1' }, { id: 'p2' }];
		const quantities = new Map<string, string | number>([
			['p1', '12.500'],
			['p2', 3],
		]);

		expect(withWarehouseQuantity(rows, quantities)).toEqual([
			{ id: 'p1', quantityOnHand: '12.500' },
			{ id: 'p2', quantityOnHand: '3' },
		]);
	});

	test('a product with no balance reports 0, matching the old COALESCE', () => {
		const rows = [{ id: 'p1' }, { id: 'p2' }];

		expect(
			withWarehouseQuantity(rows, new Map([['p1', '4.000']])),
		).toEqual([
			{ id: 'p1', quantityOnHand: '4.000' },
			{ id: 'p2', quantityOnHand: '0' },
		]);
	});

	test('without a map there is no column, so the field is null and not zero', () => {
		// `undefined` means "no warehouse was requested"; `0` would claim the
		// product is out of stock, which is a different statement.
		const rows = [{ id: 'p1' }];

		expect(withWarehouseQuantity(rows, undefined)).toEqual([
			{ id: 'p1', quantityOnHand: null },
		]);
	});

	test('the row keeps its own properties and is not mutated', () => {
		const rows = [{ id: 'p1', name: 'Kabel' }];
		const mapped = withWarehouseQuantity(rows, new Map([['p1', '1.000']]));

		expect(mapped[0]).toEqual({
			id: 'p1',
			name: 'Kabel',
			quantityOnHand: '1.000',
		});
		expect(rows[0]).toEqual({ id: 'p1', name: 'Kabel' });
	});
});
