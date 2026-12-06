/**
 * Seeds the product module (ADR-0026).
 *
 * @remarks
 * ADR-0026 split the product master and the warehouse estate out of
 * `inventory`, so their fixtures moved with their tables. Idempotent on
 * natural keys like every other seeder: a second `drizzle:seed` inserts
 * nothing.
 */
import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import { rupiah } from '@ims-erp/common/money';
import pino from 'pino';
import { isProductionEnv } from '../../../config/providers/env';
import { drizzleDB } from '../../../drizzle/db';
import { componentUnits, itemSerials } from '../../../drizzle/schemas/inventory.schema';
import {
	type InstallRemovalReason,
	installedComponents,
	productCategories,
	productComponents,
	productModels,
	products,
	productUnits,
} from '../../../drizzle/schemas/product.schema';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/** Product categories of the website (1:1 by slug with the landing app). */
export const WEBSITE_CATEGORIES = [
	{ slug: 'swing-barrier-gate', name: 'Swing Barrier Gate', shortName: 'Swing Gates' },
	{ slug: 'flap-barrier-gate', name: 'Flap Barrier Gate', shortName: 'Flap Gates' },
	{ slug: 'tripod-turnstile', name: 'Tripod Turnstile', shortName: 'Turnstiles' },
	{ slug: 'parking-barrier', name: 'Automatic Parking Barrier', shortName: 'Parking Barriers' },
	{ slug: 'parking-equipment', name: 'Parking Equipment', shortName: 'Parking Kiosks' },
	{ slug: 'face-recognition', name: 'Face Recognition', shortName: 'Face Recognition' },
	{ slug: 'rfid-qr-scanner', name: 'RFID & QR Scanner', shortName: 'RFID & QR' },
	{ slug: 'access-controllers', name: 'Access Controllers', shortName: 'Controllers' },
	{ slug: 'accessories', name: 'Accessories', shortName: 'Accessories' },
] as const;

/** Internal categories for the dev inventory seed (tools, cable stock). */
export const DEV_INTERNAL_CATEGORIES = [
	{ slug: 'tools', name: 'Tools and instruments', shortName: 'Tools' },
	{ slug: 'cabling', name: 'Cabling and materials', shortName: 'Cabling' },
] as const;

/** One seeded product plus, for serialized ones, the units to register. */
type TSeedProduct = {
	sku: string;
	name: string;
	productKind: 'product' | 'component' | 'material';
	categorySlug: string | null;
	unitLabel: string;
	isSerialized: boolean;
	isStockTracked: boolean;
	minStockQty: string;
	sellingPrice: number;
	purchasePrice: number;
	/** B-30: standard customer warranty in months (sale without a project). */
	warrantyMonths?: number;
	serials?: readonly string[];
};

/**
 * The seeded catalogue.
 *
 * @remarks
 * Fixed values, not faker: the seeder is the fixture every other seed and the
 * demo screens read, so it must be the same on every machine. One row per
 * product kind, plus a serialized product to exercise the unit status matrix.
 */
const SEED_PRODUCTS: readonly TSeedProduct[] = [
	{
		sku: 'CTRL-DOOR-01',
		name: 'Door access controller',
		productKind: 'product',
		categorySlug: 'access-controllers',
		unitLabel: 'pcs',
		isSerialized: true,
		isStockTracked: true,
		minStockQty: '2.000',
		sellingPrice: rupiah(2_500_000),
		purchasePrice: rupiah(1_800_000),
		warrantyMonths: 12,
		serials: ['DC-2026-0001', 'DC-2026-0002'],
	},
	{
		sku: 'CMP-PSU-12V',
		name: '12V power supply module',
		productKind: 'component',
		categorySlug: 'accessories',
		unitLabel: 'pcs',
		isSerialized: false,
		isStockTracked: true,
		minStockQty: '10.000',
		sellingPrice: rupiah(250_000),
		purchasePrice: rupiah(150_000),
	},
	{
		sku: 'MAT-CABLE-CAT6',
		name: 'CAT6 cable',
		productKind: 'material',
		categorySlug: 'cabling',
		unitLabel: 'm',
		isSerialized: false,
		isStockTracked: true,
		minStockQty: '100.000',
		sellingPrice: rupiah(12_000),
		purchasePrice: rupiah(7_500),
	},
] as const;

/**
 * Seeds the product master: the website categories and (dev only) the
 * catalogue with its serialized units.
 *
 * @param warehouseId - Warehouse the seeded units are placed in, if any
 */
export async function seedProduct(warehouseId: string | null = null): Promise<void> {
	await seedProductCategories();
	if (isProductionEnv()) {
		logger.info('Production environment; skipping product sample data');
		return;
	}
	await ensureProducts(null, warehouseId);
	const models = await ensureProductModels(null);
	logger.info({ products: SEED_PRODUCTS.length, productModelsInserted: models }, 'Product seeding complete');
}

/** Inserts the website and (outside production) internal product categories. */
async function seedProductCategories(): Promise<void> {
	const wanted = [
		...WEBSITE_CATEGORIES,
		...(isProductionEnv() ? [] : DEV_INTERNAL_CATEGORIES),
	].map((category, index) => ({ ...category, sortOrder: (index + 1) * 10 }));

	const existing = await drizzleDB
		.select({ slug: productCategories.slug })
		.from(productCategories)
		.where(
			and(
				isNull(productCategories.deletedAt),
				inArray(
					productCategories.slug,
					wanted.map((category) => category.slug),
				),
			),
		);
	const have = new Set(existing.map((row) => row.slug));
	const missing = wanted.filter((category) => !have.has(category.slug));
	if (missing.length > 0) {
		const now = new Date();
		await drizzleDB
			.insert(productCategories)
			.values(missing.map((category) => ({ ...category, createdAt: now, updatedAt: now })));
	}
	logger.info({ inserted: missing.length }, 'Product categories seeded');
}

/** Ensures the product master and, for the serialized ones, the seeded units. */
async function ensureProducts(
	organizationId: string | null,
	warehouseId: string | null,
): Promise<void> {
	const categoryRows = await drizzleDB
		.select({ id: productCategories.id, slug: productCategories.slug })
		.from(productCategories)
		.where(isNull(productCategories.deletedAt));
	const categoryIds = new Map(categoryRows.map((row) => [row.slug, row.id]));

	let index = 0;
	const idsBySku = new Map<string, string>();
	for (const seed of SEED_PRODUCTS) {
		index += 1;
		const productId = await ensureProduct(seed, organizationId, categoryIds, index);
		idsBySku.set(seed.sku, productId);
		for (const serialNumber of seed.serials ?? []) {
			await ensureUnit({ organizationId, productId, serialNumber, warehouseId });
		}
	}
	for (const composition of SEED_COMPOSITIONS) {
		await ensureComposition(composition, idsBySku);
	}
}

/**
 * Composition (bill of materials) of seeded products: parent SKU, then its
 * component/material SKUs with the quantity per unit.
 */
const SEED_COMPOSITIONS = [
	{
		parentSku: 'CTRL-DOOR-01',
		lines: [
			{ sku: 'CMP-PSU-12V', quantity: '1.000' },
			{ sku: 'MAT-CABLE-CAT6', quantity: '3.000' },
		],
	},
] as const;

/** Writes a composition once; a product that already has live lines is left alone. */
async function ensureComposition(
	composition: (typeof SEED_COMPOSITIONS)[number],
	idsBySku: ReadonlyMap<string, string>,
): Promise<void> {
	const productId = idsBySku.get(composition.parentSku);
	if (!productId) return;
	const [existing] = await drizzleDB
		.select({ id: productComponents.id })
		.from(productComponents)
		.where(and(eq(productComponents.productId, productId), isNull(productComponents.deletedAt)))
		.limit(1);
	if (existing) return;

	const now = new Date();
	const rows = composition.lines.flatMap((line, sortOrder) => {
		const componentId = idsBySku.get(line.sku);
		return componentId ? [{ productId, componentId, quantity: line.quantity, sortOrder, createdAt: now }] : [];
	});
	if (rows.length) await drizzleDB.insert(productComponents).values(rows);
}

/** Creates one product when absent, keyed on `(organization_id, sku)`. */
async function ensureProduct(
	seed: TSeedProduct,
	organizationId: string | null,
	categoryIds: ReadonlyMap<string, string>,
	index: number,
): Promise<string> {
	const [existing] = await drizzleDB
		.select({
			id: products.id,
			warrantyMonths: products.warrantyMonths,
			sellingPrice: products.sellingPrice,
			purchasePrice: products.purchasePrice,
		})
		.from(products)
		.where(
			and(
				organizationId === null ? isNull(products.organizationId) : eq(products.organizationId, organizationId),
				eq(products.sku, seed.sku),
				isNull(products.deletedAt),
			),
		)
		.limit(1);
	if (existing) {
		// B-30: a row seeded before the column existed gets its warranty once;
		// a value already set (also by a user) is left alone.
		if (seed.warrantyMonths != null && existing.warrantyMonths === null) {
			await drizzleDB.update(products).set({ warrantyMonths: seed.warrantyMonths }).where(eq(products.id, existing.id));
		}
		// M06-3: rows seeded before the fix hold the rupiah figure as sen (a
		// Rp 2.500.000 controller priced Rp 25.000). The seed price always wins
		// on these dev rows; once correct, nothing is written.
		if (existing.sellingPrice !== seed.sellingPrice || existing.purchasePrice !== seed.purchasePrice) {
			await drizzleDB
				.update(products)
				.set({ sellingPrice: seed.sellingPrice, purchasePrice: seed.purchasePrice, updatedAt: new Date() })
				.where(eq(products.id, existing.id));
			logger.info({ sku: seed.sku }, 'Product seed price corrected');
		}
		return existing.id;
	}

	const prefix = seed.productKind === 'product' ? 'PRD' : seed.productKind === 'component' ? 'CMP' : 'MAT';
	const [created] = await drizzleDB
		.insert(products)
		.values({
			organizationId,
			code: `${prefix}-${String(index).padStart(5, '0')}`,
			sku: seed.sku,
			name: seed.name,
			productKind: seed.productKind,
			productCategoryId: seed.categorySlug ? (categoryIds.get(seed.categorySlug) ?? null) : null,
			unitLabel: seed.unitLabel,
			isSerialized: seed.isSerialized,
			isStockTracked: seed.isStockTracked,
			minStockQty: seed.minStockQty,
			sellingPrice: seed.sellingPrice,
			purchasePrice: seed.purchasePrice,
			warrantyMonths: seed.warrantyMonths ?? null,
			currencyCode: 'IDR',
			createdAt: new Date(),
			updatedAt: new Date(),
		})
		.returning({ id: products.id });
	return created!.id;
}

/** Registers one serialized unit in stock when absent. */

async function ensureUnit(input: {
	organizationId: string | null;
	productId: string;
	serialNumber: string;
	warehouseId: string | null;
}): Promise<void> {
	const { organizationId, productId, serialNumber, warehouseId } = input;
	const [existing] = await drizzleDB
		.select({ id: itemSerials.id })
		.from(itemSerials)
		.where(
			and(
				organizationId === null
					? isNull(itemSerials.organizationId)
					: eq(itemSerials.organizationId, organizationId),
				eq(itemSerials.serialNumber, serialNumber),
			),
		)
		.limit(1);
	if (existing) return;

	const now = new Date();
	await drizzleDB.insert(itemSerials).values({
		organizationId,
		productId,
		serialNumber,
		isProvisionalSerial: false,
		status: 'in_stock',
		warehouseId,
		acquiredOn: '2026-01-15',
		createdAt: now,
		updatedAt: now,
	});
}

/* ------------------------------------------------------------------------ *
 * ERP-0290 (ADR-0036, DB-8-1, DB-9-1): product models, units and installs
 * ------------------------------------------------------------------------ */

/**
 * Mirrors the seeded product-kind rows of `product.products` into
 * `product.product_models` with the same id, as the ERP-0290 migration does for
 * existing rows. Idempotent on the id or the live SKU.
 */
async function ensureProductModels(organizationId: string | null): Promise<number> {
	let inserted = 0;
	for (const seed of SEED_PRODUCTS.filter((row) => row.productKind === 'product')) {
		const [legacy] = await drizzleDB
			.select()
			.from(products)
			.where(
				and(
					organizationId === null ? isNull(products.organizationId) : eq(products.organizationId, organizationId),
					eq(products.sku, seed.sku),
					isNull(products.deletedAt),
				),
			)
			.limit(1);
		if (!legacy) continue;
		const [existing] = await drizzleDB
			.select({ id: productModels.id })
			.from(productModels)
			.where(or(eq(productModels.id, legacy.id), and(eq(productModels.sku, seed.sku), isNull(productModels.deletedAt))))
			.limit(1);
		if (existing) continue;
		await drizzleDB.insert(productModels).values({
			id: legacy.id,
			organizationId: legacy.organizationId,
			code: legacy.code,
			sku: legacy.sku,
			name: legacy.name,
			description: legacy.description,
			productCategoryId: legacy.productCategoryId,
			brand: legacy.brand,
			specification: legacy.specification,
			unitLabel: legacy.unitLabel,
			isActive: legacy.isActive,
			warrantyMonths: legacy.warrantyMonths,
			barcode: legacy.barcode,
			sellingPrice: legacy.sellingPrice,
			purchasePrice: legacy.purchasePrice,
			currencyCode: legacy.currencyCode,
			createdAt: legacy.createdAt,
			updatedAt: new Date(),
		});
		inserted += 1;
	}
	return inserted;
}

/**
 * Installs of the seeded component units in the first seeded product unit
 * (DB-9-1): `PSU12-2026-0002` was installed and then replaced by
 * `PSU12-2026-0001`, which is still in place.
 */
const SEED_INSTALLS = [
	{
		productSerial: 'DC-2026-0001',
		componentSerial: 'PSU12-2026-0002',
		installedAt: '2026-02-01T09:00:00+07:00',
		removedAt: '2026-05-04T14:00:00+07:00',
		removalReason: 'replaced',
	},
	{
		productSerial: 'DC-2026-0001',
		componentSerial: 'PSU12-2026-0001',
		installedAt: '2026-05-04T14:30:00+07:00',
		removedAt: null,
		removalReason: null,
	},
] as const satisfies readonly {
	productSerial: string;
	componentSerial: string;
	installedAt: string;
	removedAt: string | null;
	removalReason: InstallRemovalReason | null;
}[];

/**
 * Seeds the product units and the installed component history (dev only).
 *
 * @remarks
 * Each seeded serialized product unit (`inventory.item_serials`) gets its
 * `product.product_units` row with the same id, in stock in the given
 * warehouse; then {@link SEED_INSTALLS} are written. Runs after
 * `seedInventory`, which creates the component units. Idempotent on the serial
 * number and on `(product unit, component unit, installed_at)`.
 *
 * @param warehouseId - Storage warehouse of the units in stock
 */
export async function seedProductUnits(warehouseId: string): Promise<void> {
	if (isProductionEnv()) return;
	const serials = SEED_PRODUCTS.flatMap((row) => (row.productKind === 'product' ? (row.serials ?? []) : []));
	if (serials.length === 0) return;

	const legacyUnits = await drizzleDB
		.select({
			id: itemSerials.id,
			productId: itemSerials.productId,
			serialNumber: itemSerials.serialNumber,
			acquiredOn: itemSerials.acquiredOn,
		})
		.from(itemSerials)
		.where(and(inArray(itemSerials.serialNumber, serials), isNull(itemSerials.deletedAt)));
	const existing = await drizzleDB
		.select({ id: productUnits.id, serialNumber: productUnits.serialNumber })
		.from(productUnits)
		.where(and(inArray(productUnits.serialNumber, serials), isNull(productUnits.deletedAt)));
	const have = new Set(existing.map((row) => row.serialNumber));
	const modelRows = await drizzleDB.select({ id: productModels.id, purchasePrice: productModels.purchasePrice }).from(productModels);
	const costByModel = new Map(modelRows.map((row) => [row.id, row.purchasePrice]));

	const now = new Date();
	const missing = legacyUnits.filter((row) => !have.has(row.serialNumber) && row.productId && costByModel.has(row.productId));
	if (missing.length > 0) {
		await drizzleDB.insert(productUnits).values(
			missing.map((row) => ({
				id: row.id,
				productModelId: row.productId!,
				serialNumber: row.serialNumber,
				status: 'in_stock',
				storageWarehouseId: warehouseId,
				acquiredOn: row.acquiredOn,
				supplierWarrantyExpiresOn: '2027-01-15',
				unitCost: costByModel.get(row.productId!) ?? null,
				createdAt: now,
				updatedAt: now,
			})),
		);
	}

	const unitRows = await drizzleDB
		.select({ id: productUnits.id, serialNumber: productUnits.serialNumber })
		.from(productUnits)
		.where(isNull(productUnits.deletedAt));
	const productUnitIds = new Map(unitRows.map((row) => [row.serialNumber, row.id]));
	const componentRows = await drizzleDB
		.select({ id: componentUnits.id, serialNumber: componentUnits.serialNumber })
		.from(componentUnits)
		.where(isNull(componentUnits.deletedAt));
	const componentUnitIds = new Map(componentRows.map((row) => [row.serialNumber, row.id]));

	let installs = 0;
	for (const install of SEED_INSTALLS) {
		const productUnitId = productUnitIds.get(install.productSerial);
		const componentUnitId = componentUnitIds.get(install.componentSerial);
		if (!productUnitId || !componentUnitId) continue;
		const installedAt = new Date(install.installedAt);
		const [found] = await drizzleDB
			.select({ id: installedComponents.id })
			.from(installedComponents)
			.where(
				and(
					eq(installedComponents.productUnitId, productUnitId),
					eq(installedComponents.componentUnitId, componentUnitId),
					eq(installedComponents.installedAt, installedAt),
				),
			)
			.limit(1);
		if (found) continue;
		await drizzleDB.insert(installedComponents).values({
			productUnitId,
			componentUnitId,
			installedAt,
			removedAt: install.removedAt ? new Date(install.removedAt) : null,
			removalReason: install.removalReason,
			outOfComposition: false,
			notes: 'Seeded by database/seeders (ERP-0290)',
			createdAt: now,
			updatedAt: now,
		});
		installs += 1;
	}
	logger.info({ productUnits: missing.length, installs }, 'Product units seeded (ERP-0290)');
}
