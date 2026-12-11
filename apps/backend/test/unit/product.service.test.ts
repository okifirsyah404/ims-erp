/**
 * Product model service tests (ADR-0036: `product.product_models`, BE-9-1).
 *
 * @remarks
 * Covers what `ProductService` owns: SKU uniqueness (through the module's
 * export facade), category assignment, code allocation, create with a first
 * unit, and the archive guard (live units through `ProductUnitService`).
 */
import { describe, expect, test } from 'bun:test';
import { ProductService } from '../../src/app/product/services/product.service';
import { ExportedProductService } from '../../src/app/product/services/exported-product.service';
import type { ProductUnitService, TNewUnitInput } from '../../src/app/product/services/product-unit.service';
import type { TProductInventoryPort } from '../../src/app/product/contracts/product-counts.port';
import { AuditWriterDouble } from '../helpers/audit-writer-double';
import {
	ProductCategoryUnavailableError,
	ProductHasSerialsError,
	ProductNotFoundError,
	ProductRuleViolationError,
	ProductSerialTakenError,
	ProductSkuTakenError,
} from '../../src/app/product/errors/product.errors';
import type {
	IProductRepository,
	TProductCreateData,
} from '../../src/app/product/contracts/product.repository.interface';
import type {
	TProductCategorySelect,
	TProductModelSelect,
	TProductUnitSelect,
} from '@drizzle/schemas/product.schema';

const WAREHOUSE = '01920000-0000-7000-8000-0000000000aa';

function makeItem(overrides: Partial<TProductModelSelect> = {}): TProductModelSelect {
	return {
		id: '01920000-0000-7000-8000-000000000001',
		organizationId: 'org-a',
		code: 'PRD-00001',
		sku: 'CTRL-01',
		name: 'Door controller',
		description: null,
		productCategoryId: null,
		brand: null,
		specification: null,
		isActive: true,
		warrantyMonths: null,
		createdBy: null,
		unitLabel: 'pcs',
		barcode: null,
		sellingPrice: 0,
		purchasePrice: 0,
		currencyCode: 'IDR',
		imageObjectKey: null,
		slug: null,
		isPublished: false,
		publishedAt: null,
		listingSpecs: null,
		priceMode: 'list',
		priceCaption: null,
		outOfStockMode: 'request',
		leadTimeLabel: null,
		applications: [],
		popularity: 0,
		createdAt: new Date(0),
		updatedAt: null,
		deletedAt: null,
		...overrides,
	} as TProductModelSelect;
}

type Harness = {
	service: ProductService;
	items: TProductModelSelect[];
	/** First units the service asked the unit service to create. */
	createdUnits: TNewUnitInput[];
};

/** Categories known to the fake category repository (ADR-0011). */
const ACTIVE_CATEGORY = '01920000-0000-7000-8000-00000000c001';
const INACTIVE_CATEGORY = '01920000-0000-7000-8000-00000000c002';

function makeCategory(id: string, isActive: boolean): TProductCategorySelect {
	return {
		id,
		slug: id,
		name: id,
		shortName: null,
		description: null,
		icon: null,
		imageObjectKey: null,
		sortOrder: 0,
		isActive,
		createdAt: new Date(0),
		updatedAt: new Date(0),
		deletedAt: null,
	};
}

const categories = new Map<string, TProductCategorySelect>([
	[ACTIVE_CATEGORY, makeCategory(ACTIVE_CATEGORY, true)],
	[INACTIVE_CATEGORY, makeCategory(INACTIVE_CATEGORY, false)],
]);

/**
 * Builds a {@link ProductService} over simple in-memory arrays.
 *
 * @remarks
 * The service reads the shared checks (SKU free, category usable) from its
 * own module's export facade, so the harness wires the real facade over the
 * same fake repositories. Units are a fake `ProductUnitService`: live counts
 * per model, taken serial numbers, and the units it was asked to create.
 */
function makeService(seed?: {
	items?: TProductModelSelect[];
	unitCounts?: Record<string, number>;
	takenSerials?: string[];
}): Harness {
	const items = [...(seed?.items ?? [])];
	const unitCounts = new Map(Object.entries(seed?.unitCounts ?? {}));
	const taken = new Set(seed?.takenSerials ?? []);
	const createdUnits: TNewUnitInput[] = [];

	const productRepository: IProductRepository = {
		ranges: async () => ({ maxSellingPrice: 0, maxStock: 0 }),
		paginate: async (request) => ({
			meta: { page: request.page, limit: request.limit, total: items.length, totalPages: 1 },
			data: items.map((item) => ({ ...item, categoryName: null, unitsInStock: 0 })),
		}),
		findById: async (id) => items.find((item) => item.id === id && item.deletedAt === null) ?? null,
		findActiveByIds: async (ids) => items.filter((item) => ids.includes(item.id) && item.isActive),
		findBySku: async (org, sku) =>
			items.find((item) => item.organizationId === org && item.sku === sku && item.deletedAt === null) ?? null,
		create: async (data, code) => {
			const row = makeItem({ ...data, code, id: crypto.randomUUID() } as never);
			items.push(row);
			return row;
		},
		update: async (id, data) => {
			const row = items.find((item) => item.id === id);
			if (!row) return null;
			Object.assign(row, data);
			return row;
		},
		archive: async (id) => {
			const row = items.find((item) => item.id === id);
			if (!row) return null;
			row.deletedAt = new Date();
			return row;
		},
		findByIds: async (ids) => items.filter((item) => ids.includes(item.id)),
		searchByNameOrSku: async () => [],
		listListed: async () => [],
		listPublished: async () => [],
		findBySlug: async () => null,
		findPublishedBySlug: async () => null,
	};

	const categoryRepository = {
		list: async () => [...categories.values()],
		findById: async (id: string) => categories.get(id) ?? null,
		findBySlug: async (slug: string) => [...categories.values()].find((row) => row.slug === slug) ?? null,
		create: async () => {
			throw new Error('not used here');
		},
		update: async () => null,
		archive: async () => null,
		countLiveProducts: async () => 0,
	};

	const inventory = { catalogItemsByIds: async () => [] } as unknown as TProductInventoryPort;
	const exported = new ExportedProductService(productRepository, categoryRepository, inventory);

	const units: Pick<ProductUnitService, 'assertNewUnit' | 'createUnit' | 'countLive'> = {
		async assertNewUnit(input) {
			if (taken.has(input.serialNumber)) throw new ProductSerialTakenError();
		},
		async createUnit(model, input) {
			createdUnits.push(input);
			return {
				id: crypto.randomUUID(),
				productModelId: model.id,
				serialNumber: input.serialNumber,
				status: 'in_stock',
				storageWarehouseId: input.storageWarehouseId,
				binId: input.binId ?? null,
			} as TProductUnitSelect;
		},
		countLive: async (productModelId) => unitCounts.get(productModelId) ?? 0,
	};

	return {
		service: new ProductService(
			productRepository,
			exported,
			new AuditWriterDouble(),
			{ next: async (codeType) => `${codeType}-code` },
			units,
		),
		items,
		createdUnits,
	};
}

const input = (overrides: Partial<TProductCreateData> = {}) =>
	({ organizationId: 'org-a', sku: 'CTRL-01', name: 'Door controller', ...overrides }) as TProductCreateData;

describe('ProductService — create (BE-9-1)', () => {
	test('creates a product model with a PRD code and no unit', async () => {
		const { service, items, createdUnits } = makeService();
		const created = await service.createProduct(input());

		expect(created.sku).toBe('CTRL-01');
		// ERP-0043: the code comes from the numbering authority (`item_product`).
		expect(created.code).toBe('item_product-code');
		expect(created.firstUnit).toBeNull();
		expect(items).toHaveLength(1);
		expect(createdUnits).toHaveLength(0);
	});

	test('creates the first unit in the storage warehouse with the model', async () => {
		const { service, createdUnits } = makeService();
		const created = await service.createProduct({ ...input(), serialNumber: 'SN-1', storageWarehouseId: WAREHOUSE });

		expect(createdUnits).toEqual([{ serialNumber: 'SN-1', storageWarehouseId: WAREHOUSE, binId: null }]);
		expect(created.firstUnit).toMatchObject({ serialNumber: 'SN-1', status: 'in_stock', storageWarehouseId: WAREHOUSE });
	});

	test('a serial number without a storage warehouse is refused, and so is a warehouse without a serial', async () => {
		const { service, items } = makeService();
		await expect(service.createProduct({ ...input(), serialNumber: 'SN-1' })).rejects.toBeInstanceOf(ProductRuleViolationError);
		await expect(service.createProduct({ ...input(), storageWarehouseId: WAREHOUSE })).rejects.toBeInstanceOf(ProductRuleViolationError);
		expect(items).toHaveLength(0);
	});

	test('a serial number already used by a live unit is refused before anything is written', async () => {
		const { service, items } = makeService({ takenSerials: ['SN-1'] });
		await expect(
			service.createProduct({ ...input(), serialNumber: 'SN-1', storageWarehouseId: WAREHOUSE }),
		).rejects.toBeInstanceOf(ProductSerialTakenError);
		expect(items).toHaveLength(0);
	});

	test('rejects a duplicate SKU in the same tenant', async () => {
		const { service } = makeService({ items: [makeItem()] });
		await expect(service.createProduct(input())).rejects.toBeInstanceOf(ProductSkuTakenError);
	});

	test('allows the same SKU in a different tenant', async () => {
		const { service } = makeService({ items: [makeItem()] });
		const created = await service.createProduct(input({ organizationId: 'org-b' }));
		expect(created.organizationId).toBe('org-b');
	});

	test('allows the same SKU for a global product and an org product', async () => {
		// The partial-unique pair makes these distinct keys; `null` is not
		// "equal to" any organization string.
		const { service } = makeService({ items: [makeItem({ organizationId: null })] });
		const created = await service.createProduct(input());
		expect(created.organizationId).toBe('org-a');
	});

	test('rejects a second global product with the same SKU', async () => {
		const { service } = makeService({ items: [makeItem({ organizationId: null })] });
		await expect(service.createProduct(input({ organizationId: null }))).rejects.toBeInstanceOf(ProductSkuTakenError);
	});
});

describe('ProductService — reads', () => {
	test('getProduct returns the row and throws not-found when absent', async () => {
		const { service, items } = makeService({ items: [makeItem()] });
		expect((await service.getProduct(items[0]!.id)).id).toBe(items[0]!.id);
		await expect(service.getProduct('01920000-0000-7000-8000-00000000ffff')).rejects.toBeInstanceOf(ProductNotFoundError);
	});

	test('getActiveProducts skips archived and inactive rows and de-duplicates ids', async () => {
		const active = makeItem();
		const inactive = makeItem({ id: '01920000-0000-7000-8000-000000000002', sku: 'OFF', isActive: false });
		const { service } = makeService({ items: [active, inactive] });
		const rows = await service.getActiveProducts([active.id, active.id, inactive.id]);
		expect(rows.map((row) => row.id)).toEqual([active.id]);
	});
});

describe('ProductService — archive', () => {
	test('archives a product with no units', async () => {
		const { service, items } = makeService({ items: [makeItem()] });
		await service.archiveProduct(items[0]!.id);
		expect(items[0]!.deletedAt).not.toBeNull();
	});

	test('refuses to archive a product that still has live units', async () => {
		const seeded = makeItem();
		const { service, items } = makeService({ items: [seeded], unitCounts: { [seeded.id]: 2 } });
		await expect(service.archiveProduct(items[0]!.id)).rejects.toBeInstanceOf(ProductHasSerialsError);
	});

	test('throws not-found for an absent product', async () => {
		const { service } = makeService();
		await expect(service.archiveProduct('01920000-0000-7000-8000-00000000ffff')).rejects.toBeInstanceOf(ProductNotFoundError);
	});
});

describe('ProductService — categories (ADR-0011)', () => {
	const base = {
		organizationId: 'org-a',
		name: 'Controller',
		sellingPrice: 0,
		purchasePrice: 0,
		currencyCode: 'IDR',
		unitLabel: 'pcs',
	} as const;

	test('an active category is accepted; inactive or unknown ones are refused', async () => {
		const { service } = makeService();
		const created = await service.createProduct({
			...base,
			sku: 'CAT-1',
			productCategoryId: ACTIVE_CATEGORY,
		});
		expect(created.productCategoryId).toBe(ACTIVE_CATEGORY);
		// The facade reports a missing category as ProductNotFoundError; the
		// service does not translate another module's vocabulary, so both a
		// missing and an inactive category surface as that 404.
		await expect(
			service.createProduct({
				...base,
				sku: 'CAT-2',
				productCategoryId: INACTIVE_CATEGORY,
			}),
		).rejects.toBeInstanceOf(ProductNotFoundError);
		await expect(
			service.createProduct({
				...base,
				sku: 'CAT-3',
				productCategoryId: '01920000-0000-7000-8000-00000000c0ff',
			}),
		).rejects.toBeInstanceOf(ProductNotFoundError);
	});

	test('a product keeps a category that became inactive, but cannot move into one', async () => {
		const keeper = makeItem({ productCategoryId: INACTIVE_CATEGORY });
		const mover = makeItem({
			id: '01920000-0000-7000-8000-0000000000aa',
			sku: 'MOVE',
			productCategoryId: null,
		});
		const { service } = makeService({ items: [keeper, mover] });
		const renamed = await service.updateProduct(keeper.id, {
			name: 'Renamed',
			productCategoryId: INACTIVE_CATEGORY,
		});
		expect(renamed.name).toBe('Renamed');
		await expect(
			service.updateProduct(mover.id, { productCategoryId: INACTIVE_CATEGORY }),
		).rejects.toBeInstanceOf(ProductNotFoundError);
	});

	test('an active category is assignable on update', async () => {
		const row = makeItem({ productCategoryId: null });
		const { service } = makeService({ items: [row] });
		const updated = await service.updateProduct(row.id, {
			productCategoryId: ACTIVE_CATEGORY,
		});
		expect(updated.productCategoryId).toBe(ACTIVE_CATEGORY);
	});

	test('ProductCategoryUnavailableError stays exported for presentational mapping', () => {
		// The error class is still part of the module's vocabulary (the i18n key
		// `product.categoryUnavailable` exists); nothing in the service throws it
		// any more because the facade owns the rule.
		expect(new ProductCategoryUnavailableError().status).toBe(422);
	});
});
