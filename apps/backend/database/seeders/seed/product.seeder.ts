/**
 * Seeds the product module (ADR-0026).
 *
 * @remarks
 * ADR-0026 split the product master and the warehouse estate out of
 * `inventory`, so their fixtures moved with their tables. Idempotent on
 * natural keys like every other seeder: a second `drizzle:seed` inserts
 * nothing.
 */
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { rupiah } from '@ims-erp/common/money';
import pino from 'pino';
import { isProductionEnv } from '../../../config/providers/env';
import { drizzleDB } from '../../../drizzle/db';
import { componentModels, componentUnits, itemSerials, materials } from '../../../drizzle/schemas/inventory.schema';
import {
	type InstallRemovalReason,
	installedComponents,
	productCategories,
	productComponents,
	productModels,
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

/** One seeded product model plus the units to register (ADR-0036: products are always units). */
type TSeedProduct = {
	code: string;
	sku: string;
	name: string;
	categorySlug: string | null;
	unitLabel: string;
	sellingPrice: number;
	purchasePrice: number;
	/** B-30: standard customer warranty in months (sale without a project). */
	warrantyMonths?: number;
	serials?: readonly string[];
};

/**
 * The seeded product catalogue.
 *
 * @remarks
 * Fixed values, not faker: the seeder is the fixture every other seed and the
 * demo screens read, so it must be the same on every machine. The component
 * and material of the composition are seeded by `seedInventory` (ERP-0292).
 */
const SEED_PRODUCTS: readonly TSeedProduct[] = [
	{
		code: 'PRD-00001',
		sku: 'CTRL-DOOR-01',
		name: 'Door access controller',
		categorySlug: 'access-controllers',
		unitLabel: 'pcs',
		sellingPrice: rupiah(2_500_000),
		purchasePrice: rupiah(1_800_000),
		warrantyMonths: 12,
		serials: ['DC-2026-0001', 'DC-2026-0002'],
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
	logger.info({ products: SEED_PRODUCTS.length }, 'Product seeding complete');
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

	for (const seed of SEED_PRODUCTS) {
		const productId = await ensureProduct(seed, organizationId, categoryIds);
		for (const serialNumber of seed.serials ?? []) {
			await ensureUnit({ organizationId, productId, serialNumber, warehouseId });
		}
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

/**
 * Writes a composition once; a product that already has live lines is left
 * alone. The lines name component models and materials by SKU (ERP-0292).
 */
async function ensureComposition(composition: (typeof SEED_COMPOSITIONS)[number]): Promise<void> {
	const [model] = await drizzleDB
		.select({ id: productModels.id })
		.from(productModels)
		.where(and(eq(productModels.sku, composition.parentSku), isNull(productModels.deletedAt)))
		.limit(1);
	if (!model) return;
	const [existing] = await drizzleDB
		.select({ id: productComponents.id })
		.from(productComponents)
		.where(and(eq(productComponents.productModelId, model.id), isNull(productComponents.deletedAt)))
		.limit(1);
	if (existing) return;

	const skus = composition.lines.map((line) => line.sku);
	const [components, mats] = await Promise.all([
		drizzleDB
			.select({ id: componentModels.id, sku: componentModels.sku })
			.from(componentModels)
			.where(and(inArray(componentModels.sku, skus), isNull(componentModels.deletedAt))),
		drizzleDB
			.select({ id: materials.id, sku: materials.sku })
			.from(materials)
			.where(and(inArray(materials.sku, skus), isNull(materials.deletedAt))),
	]);
	const items = new Map<string, { itemType: 'component' | 'material'; itemId: string }>([
		...components.map((row) => [row.sku, { itemType: 'component' as const, itemId: row.id }] as const),
		...mats.map((row) => [row.sku, { itemType: 'material' as const, itemId: row.id }] as const),
	]);
	const now = new Date();
	const rows = composition.lines.flatMap((line, sortOrder) => {
		const item = items.get(line.sku);
		return item ? [{ productModelId: model.id, ...item, quantity: line.quantity, sortOrder, createdAt: now }] : [];
	});
	if (rows.length) await drizzleDB.insert(productComponents).values(rows);
}

/** Creates one product when absent, keyed on `(organization_id, sku)`. */
async function ensureProduct(
	seed: TSeedProduct,
	organizationId: string | null,
	categoryIds: ReadonlyMap<string, string>,
): Promise<string> {
	const [existing] = await drizzleDB
		.select({
			id: productModels.id,
			warrantyMonths: productModels.warrantyMonths,
			sellingPrice: productModels.sellingPrice,
			purchasePrice: productModels.purchasePrice,
		})
		.from(productModels)
		.where(
			and(
				organizationId === null ? isNull(productModels.organizationId) : eq(productModels.organizationId, organizationId),
				eq(productModels.sku, seed.sku),
				isNull(productModels.deletedAt),
			),
		)
		.limit(1);
	if (existing) {
		// B-30: a row seeded before the column existed gets its warranty once;
		// a value already set (also by a user) is left alone.
		if (seed.warrantyMonths != null && existing.warrantyMonths === null) {
			await drizzleDB.update(productModels).set({ warrantyMonths: seed.warrantyMonths }).where(eq(productModels.id, existing.id));
		}
		// M06-3: rows seeded before the fix hold the rupiah figure as sen (a
		// Rp 2.500.000 controller priced Rp 25.000). The seed price always wins
		// on these dev rows; once correct, nothing is written.
		if (existing.sellingPrice !== seed.sellingPrice || existing.purchasePrice !== seed.purchasePrice) {
			await drizzleDB
				.update(productModels)
				.set({ sellingPrice: seed.sellingPrice, purchasePrice: seed.purchasePrice, updatedAt: new Date() })
				.where(eq(productModels.id, existing.id));
			logger.info({ sku: seed.sku }, 'Product seed price corrected');
		}
		return existing.id;
	}

	const [created] = await drizzleDB
		.insert(productModels)
		.values({
			organizationId,
			code: seed.code,
			sku: seed.sku,
			name: seed.name,
			productCategoryId: seed.categorySlug ? (categoryIds.get(seed.categorySlug) ?? null) : null,
			unitLabel: seed.unitLabel,
			sellingPrice: seed.sellingPrice,
			purchasePrice: seed.purchasePrice,
			warrantyMonths: seed.warrantyMonths ?? null,
			currencyCode: 'IDR',
			createdAt: new Date(),
			updatedAt: new Date(),
		})
		.returning({ id: productModels.id });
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
	// ERP-0292: the composition names component models and materials, seeded by `seedInventory`.
	for (const composition of SEED_COMPOSITIONS) await ensureComposition(composition);
	const serials = SEED_PRODUCTS.flatMap((row) => row.serials ?? []);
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
