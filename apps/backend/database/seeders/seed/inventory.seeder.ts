/**
 * Seeds the inventory module (ADR-0026): the tool fleet and the opening stock.
 *
 * @remarks
 * ADR-0026 split the product master and the warehouse estate out of
 * `inventory`, so their fixtures moved with their tables. Idempotent on
 * natural keys like every other seeder: a second `drizzle:seed` inserts
 * nothing.
 */
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { rupiah } from '@ims-erp/common/money';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import { productModels, productUnits } from '../../../drizzle/schemas/product.schema';
import {
	componentCategories,
	componentModels,
	componentUnits,
	type ComponentUnitStatus,
	itemCategories,
	items,
	type ItemStatus,
	materialCategories,
	materials,
	movements,
	movementUnits,
	stocks,
} from '../../../drizzle/schemas/inventory.schema';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

const SEED_ITEMS: readonly {
	code: string;
	name: string;
	itemKind: 'equipment' | 'tool';
	serialNumber: string;
	status: ItemStatus;
	condition: 'good' | 'fair' | 'damaged';
	placed: boolean;
	acquisitionCost: number;
	/** M06-14: own useful life; without it the category default applies. */
	usefulLifeMonths?: number;
}[] = [
	{
		code: 'AST-SEED-001',
		name: 'Digital multimeter',
		itemKind: 'tool',
		serialNumber: 'SN-SEED-001',
		status: 'borrowed',
		condition: 'good',
		placed: false,
		acquisitionCost: rupiah(2_500_000),
	},
	{
		code: 'AST-SEED-002',
		name: 'Cordless drill',
		itemKind: 'tool',
		serialNumber: 'SN-SEED-002',
		status: 'ready',
		condition: 'good',
		placed: true,
		acquisitionCost: rupiah(3_200_000),
	},
	{
		code: 'AST-SEED-003',
		name: 'Cable tester',
		itemKind: 'tool',
		serialNumber: 'SN-SEED-003',
		status: 'lost',
		condition: 'damaged',
		placed: false,
		acquisitionCost: rupiah(1_750_000),
	},
	{
		code: 'AST-SEED-004',
		name: 'Crimping tool',
		itemKind: 'tool',
		serialNumber: 'SN-SEED-004',
		status: 'ready',
		condition: 'good',
		placed: true,
		acquisitionCost: rupiah(850_000),
	},
	{
		code: 'AST-SEED-005',
		name: 'Field toolbox',
		itemKind: 'tool',
		serialNumber: 'SN-SEED-005',
		status: 'ready',
		condition: 'fair',
		placed: true,
		acquisitionCost: rupiah(1_100_000),
	},
	{
		code: 'AST-SEED-006',
		name: 'Site projector',
		itemKind: 'equipment',
		serialNumber: 'SN-SEED-006',
		status: 'ready',
		condition: 'good',
		placed: true,
		acquisitionCost: rupiah(12_000_000),
		usefulLifeMonths: 60,
	},
] as const;

/**
 * Opening stock of the global (shared) warehouse, keyed on material SKU.
 * ERP-0295: `stocks` is material-only; components are counted from their seeded units.
 */
const SEED_GLOBAL_STOCK = [{ sku: 'MAT-CABLE-CAT6', quantity: '500.000' }] as const;

/** Opening stock of the organization warehouse (materials only). */
const SEED_ORG_STOCK = [{ sku: 'MAT-CABLE-CAT6', quantity: '150.000' }] as const;

/** Runs the whole inventory seed. */

/**

 * Seeds the stock-side fixtures against an already seeded product master and

 * warehouse estate.

 *

 * @param input - The warehouse ids from `seedWarehouse` and their scope

 */

export async function seedInventory(input: {

	organizationId: string | null;

	globalWarehouse: string;

	orgWarehouse: string;

}): Promise<void> {

	const { organizationId, globalWarehouse, orgWarehouse } = input;

	await ensureItemCategories(organizationId);

	await ensureItems(organizationId, orgWarehouse);

	// ERP-0292: the catalogs come first; the opening stock looks its items up there.
	await seedInventoryCatalogs({ globalWarehouse });
	await seedStock({ organizationId, globalWarehouse, orgWarehouse });

	logger.info({ organizationId, items: SEED_ITEMS.length }, 'Inventory seeding complete');

}

/**
 * Inserts the item categories of the dev tool fleet.
 *
 * @remarks
 * M06-14: each category carries a default useful life, so the monthly
 * depreciation run covers every seeded register item (straight line). A
 * category seeded before that gets the default once; a value set since is
 * kept.
 */
async function ensureItemCategories(organizationId: string | null): Promise<void> {
	const wanted = [
		{ code: 'TOOLS', name: 'Tools and instruments', itemKind: 'tool' as const, defaultUsefulLifeMonths: 48 },
		{ code: 'EQUIP', name: 'Site equipment', itemKind: 'equipment' as const, defaultUsefulLifeMonths: 60 },
	];
	const existing = await drizzleDB
		.select({ code: itemCategories.code })
		.from(itemCategories)
		.where(
			and(
				isNull(itemCategories.deletedAt),
				inArray(
					itemCategories.code,
					wanted.map((category) => category.code),
				),
			),
		);
	const have = new Set(existing.map((row) => row.code));
	for (const category of wanted.filter((row) => have.has(row.code))) {
		const updated = await drizzleDB
			.update(itemCategories)
			.set({ defaultUsefulLifeMonths: category.defaultUsefulLifeMonths, updatedAt: new Date() })
			.where(
				and(
					eq(itemCategories.code, category.code),
					isNull(itemCategories.defaultUsefulLifeMonths),
					isNull(itemCategories.deletedAt),
				),
			)
			.returning({ id: itemCategories.id });
		if (updated.length > 0) logger.info({ code: category.code }, 'Item category default useful life set');
	}
	const missing = wanted.filter((category) => !have.has(category.code));
	if (missing.length === 0) return;
	const now = new Date();
	await drizzleDB.insert(itemCategories).values(
		missing.map((category) => ({
			...category,
			organizationId,
			isActive: true,
			createdAt: now,
			updatedAt: now,
		})),
	);
	logger.info({ inserted: missing.length }, 'Item categories seeded');
}

/** Inserts the product master and its serialized units. */

/** Inserts the tool fleet as `items` rows, keyed on their code. */
async function ensureItems(organizationId: string | null, warehouseId: string): Promise<void> {
	const categoryRows = await drizzleDB
		.select({ id: itemCategories.id, code: itemCategories.code })
		.from(itemCategories)
		.where(isNull(itemCategories.deletedAt));
	const categoryIds = new Map(categoryRows.map((row) => [row.code, row.id]));

	for (const seed of SEED_ITEMS) {
		const [existing] = await drizzleDB
			.select({ id: items.id })
			.from(items)
			.where(
				and(
					organizationId === null ? isNull(items.organizationId) : eq(items.organizationId, organizationId),
					eq(items.code, seed.code),
					isNull(items.deletedAt),
				),
			)
			.limit(1);
		if (existing) {
			// M06-3: rows seeded before the fix hold the rupiah figure as sen
			// (Rp 25.000 for a Rp 2.500.000 multimeter). The seed cost wins on
			// these dev rows; once correct, the update changes nothing. M06-14:
			// the book value is cost minus the depreciation already booked, so
			// a second seed after a depreciation run leaves the valuation alone.
			const updated = await drizzleDB
				.update(items)
				.set({
					acquisitionCost: seed.acquisitionCost,
					bookValue: sql`${seed.acquisitionCost} - ${items.accumulatedDepreciation}`,
					updatedAt: new Date(),
				})
				.where(
					and(
						eq(items.id, existing.id),
						sql`${items.acquisitionCost} is distinct from ${seed.acquisitionCost}`,
					),
				)
				.returning({ id: items.id });
			if (updated.length > 0) logger.info({ code: seed.code }, 'Item seed cost corrected');
			if (seed.usefulLifeMonths) {
				await drizzleDB
					.update(items)
					.set({ usefulLifeMonths: seed.usefulLifeMonths, updatedAt: new Date() })
					.where(and(eq(items.id, existing.id), isNull(items.usefulLifeMonths)));
			}
			continue;
		}

		const now = new Date();
		await drizzleDB.insert(items).values({
			organizationId,
			code: seed.code,
			name: seed.name,
			itemKind: seed.itemKind,
			itemCategoryId: categoryIds.get(seed.itemKind === 'tool' ? 'TOOLS' : 'EQUIP') ?? null,
			serialNumber: seed.serialNumber,
			acquisitionDate: '2026-01-15',
			acquisitionCost: seed.acquisitionCost,
			bookValue: seed.acquisitionCost,
			currencyCode: 'IDR',
			usefulLifeMonths: seed.usefulLifeMonths ?? null,
			depreciationMethod: 'straight_line',
			condition: seed.condition,
			status: seed.status,
			warehouseId: seed.placed ? warehouseId : null,
			createdAt: now,
			updatedAt: now,
		});
	}
	logger.info({ items: SEED_ITEMS.length }, 'Item fleet seeded');
}

/**

 * Seeds opening stock as `receipt` movements plus their balances.
 *
 * @remarks
 * Written as a movement **and** a balance because the two must agree: a
 * balance without a movement is erased by `recomputeFromLedger`, a movement
 * without a balance leaves the list empty. Idempotent on
 * `(scope, warehouse, product, reference_type = 'seed')`.
 */
async function seedStock(input: {
	organizationId: string | null;
	globalWarehouse: string;
	orgWarehouse: string;
}): Promise<void> {
	const { organizationId, globalWarehouse, orgWarehouse } = input;

	for (const entry of SEED_GLOBAL_STOCK) {
		await ensureOpeningStock({
			scopeOrganizationId: null,
			warehouseId: globalWarehouse,
			sku: entry.sku,
			quantity: entry.quantity,
			productOrganizationId: organizationId,
		});
	}
	// B-13: a damaged customer return held apart from the sellable stock.
	await ensureDamagedReturn({ warehouseId: globalWarehouse, sku: 'MAT-CABLE-CAT6', quantity: '2.000', productOrganizationId: organizationId });
	if (organizationId === null) return;
	for (const entry of SEED_ORG_STOCK) {
		await ensureOpeningStock({
			scopeOrganizationId: organizationId,
			warehouseId: orgWarehouse,
			sku: entry.sku,
			quantity: entry.quantity,
			productOrganizationId: organizationId,
		});
	}
}

/**
 * B-13: one damaged customer return in the global warehouse, so the Stock list
 * shows a Damaged quantity that is not available.
 *
 * @remarks
 * Written like the service would: a `return_in` movement whose whole quantity
 * is damaged, and the balance's on hand and damaged both raised (available
 * unchanged). Idempotent on `reference_type = 'seed_damaged'`. Runs after the
 * opening stock, so the balance row exists.
 */
async function ensureDamagedReturn(input: {
	warehouseId: string;
	sku: string;
	quantity: string;
	productOrganizationId: string | null;
}): Promise<void> {
	const { warehouseId, sku, quantity, productOrganizationId } = input;
	// The seeded catalogue may be global or the organization's: take the
	// organization's row first, else the global one.
	const candidates = await catalogItemsBySku(sku);
	const product =
		candidates.find((row) => row.organizationId === productOrganizationId) ?? candidates.find((row) => row.organizationId === null);
	if (!product || product.kind !== 'material') return;
	const [existing] = await drizzleDB
		.select({ id: movements.id })
		.from(movements)
		.where(
			and(
				isNull(movements.organizationId),
				eq(movements.warehouseId, warehouseId),
				eq(movements.productId, product.id),
				eq(movements.referenceType, 'seed_damaged'),
			),
		)
		.limit(1);
	if (existing) return;

	const now = new Date();
	await drizzleDB.transaction(async (tx) => {
		await tx.insert(movements).values({
			organizationId: null,
			code: `MV-SEEDDMG-${warehouseId.slice(0, 8)}-${sku}`.slice(0, 32),
			movementType: 'return_in',
			productId: product.id,
			// ERP-0291: the catalog item pair names the same id (ADR-0036).
			catalogItemType: product.kind,
			catalogItemId: product.id,
			warehouseId,
			quantity,
			damagedQuantity: quantity,
			referenceType: 'seed_damaged',
			referenceId: sku,
			status: 'posted',
			occurredAt: now,
			notes: 'Damaged customer return seeded by database/seeders (B-13)',
			createdAt: now,
		});
		const raised = await tx
			.update(stocks)
			.set({
				quantityOnHand: sql`${stocks.quantityOnHand} + ${quantity}::numeric`,
				quantityDamaged: sql`${stocks.quantityDamaged} + ${quantity}::numeric`,
				updatedAt: now,
			})
			.where(and(isNull(stocks.organizationId), eq(stocks.warehouseId, warehouseId), eq(stocks.materialId, product.id), isNull(stocks.binId)))
			.returning({ id: stocks.id });
		if (raised.length === 0) {
			// No balance yet: the damaged units are the whole balance (none available).
			await tx.insert(stocks).values({
				organizationId: null,
				materialId: product.id,
				warehouseId,
				binId: null,
				quantityOnHand: quantity,
				quantityReserved: '0',
				quantityDamaged: quantity,
				quantityAvailable: '0',
				averageCost: 0,
				totalValue: 0,
				createdAt: now,
				updatedAt: now,
			});
		}
	});
	logger.info({ sku, warehouseId, quantity }, 'Seeded damaged return');
}

/**
 * Records one opening receipt and its balance when absent. The opening stock
 * is valued at the product's purchase price, so the balance has an average
 * cost from the start (PH-ADJ: an approver sees it as the default price).
 */

async function ensureOpeningStock(input: {
	scopeOrganizationId: string | null;
	warehouseId: string;
	sku: string;
	quantity: string;
	productOrganizationId: string | null;
}): Promise<void> {
	const { scopeOrganizationId, warehouseId, sku, quantity, productOrganizationId } = input;

	const product = (await catalogItemsBySku(sku)).find((row) => row.organizationId === productOrganizationId);
	if (!product || product.kind !== 'material') return;

	const [existing] = await drizzleDB
		.select({ id: movements.id })
		.from(movements)
		.where(
			and(
				scopeOrganizationId === null
					? isNull(movements.organizationId)
					: eq(movements.organizationId, scopeOrganizationId),
				eq(movements.warehouseId, warehouseId),
				eq(movements.productId, product.id),
				eq(movements.referenceType, 'seed'),
				eq(movements.referenceId, sku),
			),
		)
		.limit(1);
	if (existing) return;

	const now = new Date();
	const unitCost = product.purchasePrice;
	const totalValue = Math.round(Number(quantity) * unitCost);
	await drizzleDB.transaction(async (tx) => {
		await tx.insert(movements).values({
			organizationId: scopeOrganizationId,
			code: `MV-SEED-${warehouseId.slice(0, 8)}-${sku}`.slice(0, 32),
			unitCost,
			movementType: 'receipt',
			productId: product.id,
			catalogItemType: product.kind,
			catalogItemId: product.id,
			warehouseId,
			quantity,
			referenceType: 'seed',
			referenceId: sku,
			status: 'posted',
			occurredAt: now,
			notes: 'Opening stock seeded by database/seeders',
			createdAt: now,
		});

		await tx
			.insert(stocks)
			.values({
				organizationId: scopeOrganizationId,
				materialId: product.id,
				warehouseId,
				binId: null,
				quantityOnHand: quantity,
				quantityReserved: '0',
				quantityAvailable: quantity,
				averageCost: unitCost,
				totalValue,
				createdAt: now,
				updatedAt: now,
			})
			.onConflictDoUpdate({
				// The partial unique index is the conflict target (scope, warehouse,
				// product, bin); the scope predicate is part of it.
				target: [stocks.warehouseId, stocks.materialId, stocks.binId],
				targetWhere: sql`organization_id IS NULL`,
				set: {
					quantityOnHand: quantity,
					quantityAvailable: quantity,
					averageCost: unitCost,
					totalValue,
					updatedAt: now,
				},
			});
	});

	logger.info({ sku, warehouseId, quantity }, 'Seeded opening stock');
}

/* ------------------------------------------------------------------------ *
 * ERP-0290 (ADR-0036, DB-8-1/8-2/8-3): component and material catalogs
 * ------------------------------------------------------------------------ */

/** Component categories (DB-8-3), idempotent on the live name. */
const SEED_COMPONENT_CATEGORIES = [
	{ name: 'Power modules', shortName: 'Power' },
	{ name: 'Controller boards', shortName: 'Controllers' },
	{ name: 'Detectors and sensors', shortName: 'Sensors' },
] as const;

/** Material categories (DB-8-3), idempotent on the live name. */
const SEED_MATERIAL_CATEGORIES = [
	{ name: 'Cabling', shortName: 'Cabling' },
	{ name: 'Connectors', shortName: 'Connectors' },
	{ name: 'Mounting hardware', shortName: 'Mounting' },
] as const;

/**
 * The seeded component models and materials (ADR-0036), keyed on SKU. Fixed
 * values, not faker: the composition, stock and unit seeds read them.
 */
const SEED_COMPONENT_MODELS = [
	{
		code: 'CMP-00002',
		sku: 'CMP-PSU-12V',
		name: '12V power supply module',
		categoryName: 'Power modules',
		unitLabel: 'pcs',
		sellingPrice: rupiah(250_000),
		purchasePrice: rupiah(150_000),
	},
] as const;
const SEED_MATERIALS = [
	{
		code: 'MAT-00003',
		sku: 'MAT-CABLE-CAT6',
		name: 'CAT6 cable',
		categoryName: 'Cabling',
		unitLabel: 'm',
		minStockQty: '100.000',
		sellingPrice: rupiah(12_000),
		purchasePrice: rupiah(7_500),
		openingQuantity: '500.000',
	},
] as const;

/**
 * Real components of the seeded PSU model (DB-8-1, DB-9-1). `PSU12-2026-0001`
 * is installed in a product unit (no warehouse), `-0002` came out of one as a
 * replaced part and is kept damaged in the warehouse, the rest are in stock.
 */
export const SEED_COMPONENT_UNITS = [
	{ serialNumber: 'PSU12-2026-0001', status: 'installed' },
	{ serialNumber: 'PSU12-2026-0002', status: 'damaged' },
	{ serialNumber: 'PSU12-2026-0003', status: 'in_stock' },
	{ serialNumber: 'PSU12-2026-0004', status: 'in_stock' },
] as const satisfies readonly { serialNumber: string; status: ComponentUnitStatus }[];

/** Inserts the named categories that have no live row with the same name yet. */
async function ensureNamedCategories(
	table: typeof componentCategories | typeof materialCategories,
	wanted: readonly { name: string; shortName: string }[],
): Promise<number> {
	const existing = await drizzleDB
		.select({ name: table.name })
		.from(table)
		.where(and(isNull(table.deletedAt), inArray(table.name, wanted.map((row) => row.name))));
	const have = new Set(existing.map((row) => row.name));
	const missing = wanted.filter((row) => !have.has(row.name));
	if (missing.length === 0) return 0;
	const now = new Date();
	await drizzleDB.insert(table).values(
		missing.map((row) => ({
			name: row.name,
			shortName: row.shortName,
			sortOrder: (wanted.indexOf(row) + 1) * 10,
			createdAt: now,
			updatedAt: now,
		})),
	);
	return missing.length;
}

/** Live category ids by name. */
async function categoryIdsByName(
	table: typeof componentCategories | typeof materialCategories,
): Promise<Map<string, string>> {
	const rows = await drizzleDB.select({ id: table.id, name: table.name }).from(table).where(isNull(table.deletedAt));
	return new Map(rows.map((row) => [row.name, row.id]));
}

/** Live catalog rows (any kind) carrying a SKU, for the stock seeds. */
async function catalogItemsBySku(sku: string) {
	const [components, mats, models] = await Promise.all([
		drizzleDB
			.select({ id: componentModels.id, organizationId: componentModels.organizationId, purchasePrice: componentModels.purchasePrice })
			.from(componentModels)
			.where(and(eq(componentModels.sku, sku), isNull(componentModels.deletedAt))),
		drizzleDB
			.select({ id: materials.id, organizationId: materials.organizationId, purchasePrice: materials.purchasePrice })
			.from(materials)
			.where(and(eq(materials.sku, sku), isNull(materials.deletedAt))),
		drizzleDB
			.select({ id: productModels.id, organizationId: productModels.organizationId, purchasePrice: productModels.purchasePrice })
			.from(productModels)
			.where(and(eq(productModels.sku, sku), isNull(productModels.deletedAt))),
	]);
	return [
		...components.map((row) => ({ ...row, kind: 'component' as const })),
		...mats.map((row) => ({ ...row, kind: 'material' as const })),
		...models.map((row) => ({ ...row, kind: 'product' as const })),
	];
}

/**
 * Seeds the component and material catalogs: categories, the mirrored models
 * and materials, the component units and the material link of the stock rows.
 *
 * @remarks
 * Idempotent: categories on their live name, catalog rows on their id or SKU,
 * units on their serial number, the stock link only where it is still empty.
 */
async function seedInventoryCatalogs(input: { globalWarehouse: string }): Promise<void> {
	const insertedComponentCategories = await ensureNamedCategories(componentCategories, SEED_COMPONENT_CATEGORIES);
	const insertedMaterialCategories = await ensureNamedCategories(materialCategories, SEED_MATERIAL_CATEGORIES);
	const componentCategoryIds = await categoryIdsByName(componentCategories);
	const materialCategoryIds = await categoryIdsByName(materialCategories);

	let insertedModels = 0;
	let componentModelId: string | null = null;
	let componentUnitCost = 0;
	for (const seed of SEED_COMPONENT_MODELS) {
		componentUnitCost = seed.purchasePrice;
		const [existing] = await drizzleDB
			.select({ id: componentModels.id })
			.from(componentModels)
			.where(and(isNull(componentModels.organizationId), eq(componentModels.sku, seed.sku), isNull(componentModels.deletedAt)))
			.limit(1);
		if (existing) {
			componentModelId = existing.id;
			continue;
		}
		const now = new Date();
		const [created] = await drizzleDB
			.insert(componentModels)
			.values({
				organizationId: null,
				code: seed.code,
				sku: seed.sku,
				name: seed.name,
				categoryId: componentCategoryIds.get(seed.categoryName) ?? null,
				unitLabel: seed.unitLabel,
				sellingPrice: seed.sellingPrice,
				purchasePrice: seed.purchasePrice,
				currencyCode: 'IDR',
				createdAt: now,
				updatedAt: now,
			})
			.returning({ id: componentModels.id });
		componentModelId = created!.id;
		insertedModels += 1;
	}

	let insertedMaterials = 0;
	for (const seed of SEED_MATERIALS) {
		const [existing] = await drizzleDB
			.select({ id: materials.id })
			.from(materials)
			.where(and(isNull(materials.organizationId), eq(materials.sku, seed.sku), isNull(materials.deletedAt)))
			.limit(1);
		if (!existing) {
			const now = new Date();
			await drizzleDB.insert(materials).values({
				organizationId: null,
				code: seed.code,
				sku: seed.sku,
				name: seed.name,
				categoryId: materialCategoryIds.get(seed.categoryName) ?? null,
				unitLabel: seed.unitLabel,
				minStockQty: seed.minStockQty,
				sellingPrice: seed.sellingPrice,
				purchasePrice: seed.purchasePrice,
				currencyCode: 'IDR',
				// DB-8-2: null = the material may be stocked in every warehouse.
				storageWarehouseId: null,
				createdAt: now,
				updatedAt: now,
			});
			insertedMaterials += 1;
		}
		// DB-8-1: material stock is a quantity; opening balance in the global warehouse.
		await ensureOpeningStock({
			scopeOrganizationId: null,
			warehouseId: input.globalWarehouse,
			sku: seed.sku,
			quantity: seed.openingQuantity,
			productOrganizationId: null,
		});
	}

	let insertedUnits = 0;
	if (componentModelId) {
		const existingUnits = await drizzleDB
			.select({ serialNumber: componentUnits.serialNumber })
			.from(componentUnits)
			.where(
				and(
					isNull(componentUnits.deletedAt),
					inArray(
						componentUnits.serialNumber,
						SEED_COMPONENT_UNITS.map((unit) => unit.serialNumber),
					),
				),
			);
		const have = new Set(existingUnits.map((row) => row.serialNumber));
		const missing = SEED_COMPONENT_UNITS.filter((unit) => !have.has(unit.serialNumber));
		if (missing.length > 0) {
			const now = new Date();
			await drizzleDB.insert(componentUnits).values(
				missing.map((unit) => ({
					componentModelId: componentModelId!,
					serialNumber: unit.serialNumber,
					status: unit.status,
					// Installed units are inside a product unit, not in a warehouse.
					storageWarehouseId: unit.status === 'installed' ? null : input.globalWarehouse,
					acquiredOn: '2026-01-15',
					supplierWarrantyExpiresOn: '2027-01-15',
					unitCost: componentUnitCost,
					createdAt: now,
					updatedAt: now,
				})),
			);
			insertedUnits = missing.length;
		}
	}

	logger.info(
		{
			componentCategories: insertedComponentCategories,
			materialCategories: insertedMaterialCategories,
			componentModels: insertedModels,
			materials: insertedMaterials,
			componentUnits: insertedUnits,
		},
		'Inventory catalogs seeded (ERP-0290)',
	);
}

/**
 * ERP-0295 (BE-9-1 "opening value"): every seeded unit on hand (`in_stock` or
 * `damaged`, in a warehouse) enters the ledger the way `StockService.postUnitOpening`
 * books an Add-unit: a one-piece `receipt` at the unit's own cost, reference
 * `unit_opening` + unit id, with its `movement_units` row.
 *
 * @remarks
 * Units seeded as `installed`/`sold` have no warehouse and are left out:
 * their opening and outflow would need the document that moved them. Idempotent
 * on `(reference_type, reference_id)`. Runs after `seedProductUnits`.
 */
export async function seedUnitOpenings(): Promise<void> {
	const onHand = ['in_stock', 'damaged'] as const;
	const [products, components] = await Promise.all([
		drizzleDB
			.select({ id: productUnits.id, modelId: productUnits.productModelId, warehouseId: productUnits.storageWarehouseId, binId: productUnits.binId, unitCost: productUnits.unitCost })
			.from(productUnits)
			.where(and(isNull(productUnits.deletedAt), inArray(productUnits.status, [...onHand]))),
		drizzleDB
			.select({ id: componentUnits.id, modelId: componentUnits.componentModelId, warehouseId: componentUnits.storageWarehouseId, binId: componentUnits.binId, unitCost: componentUnits.unitCost })
			.from(componentUnits)
			.where(and(isNull(componentUnits.deletedAt), inArray(componentUnits.status, [...onHand]))),
	]);
	const units = [
		...products.map((row) => ({ ...row, itemType: 'product' as const })),
		...components.map((row) => ({ ...row, itemType: 'component' as const })),
	].filter((row) => row.warehouseId !== null);
	if (units.length === 0) return;

	const booked = await drizzleDB
		.select({ referenceId: movements.referenceId })
		.from(movements)
		.where(and(eq(movements.referenceType, 'unit_opening'), inArray(movements.referenceId, units.map((row) => row.id))));
	const have = new Set(booked.map((row) => row.referenceId));
	const missing = units.filter((row) => !have.has(row.id));
	if (missing.length === 0) return;

	const now = new Date();
	await drizzleDB.transaction(async (tx) => {
		for (const unit of missing) {
			const unitCost = unit.unitCost ?? 0;
			const [movement] = await tx
				.insert(movements)
				.values({
					organizationId: null,
					// The random tail of the uuidv7 keeps the code unique within 32 characters.
					code: `MV-U-${unit.id.replace(/-/g, '').slice(-27)}`,
					movementType: 'receipt',
					productId: unit.modelId,
					catalogItemType: unit.itemType,
					catalogItemId: unit.modelId,
					warehouseId: unit.warehouseId,
					binId: unit.binId,
					quantity: '1.000',
					unitCost,
					referenceType: 'unit_opening',
					referenceId: unit.id,
					status: 'posted',
					occurredAt: now,
					notes: 'Stok awal unit (seed)',
					createdAt: now,
				})
				.returning({ id: movements.id });
			await tx.insert(movementUnits).values({
				movementId: movement!.id,
				productUnitId: unit.itemType === 'product' ? unit.id : null,
				componentUnitId: unit.itemType === 'component' ? unit.id : null,
				createdAt: now,
			});
		}
	});
	logger.info({ openings: missing.length }, 'seeded unit opening movements (ERP-0295)');
}
