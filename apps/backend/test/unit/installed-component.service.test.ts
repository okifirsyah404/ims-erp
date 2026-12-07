import { describe, expect, test } from 'bun:test';
import type { TInstalledComponentSelect } from '@drizzle/schemas/product.schema';
import {
	installedComponentListQuerySchema,
	removeComponentSchema,
	type TInstallComponentInput,
} from '../../src/app/product/contracts/installed-component.contract';
import type { TComponentUnitRelease, TPortComponentUnit } from '../../src/app/product/contracts/product-counts.port';
import {
	ComponentAlreadyInstalledError,
	ComponentNotInCompositionError,
	ComponentUnitUnavailableError,
	InstallAlreadyRemovedError,
	InstallComponentUnitNotFoundError,
	InstallNotFoundError,
	ProductRuleViolationError,
	ProductUnitNotFoundError,
} from '../../src/app/product/errors/product.errors';
import { InstalledComponentService } from '../../src/app/product/services/installed-component.service';

const MODEL = 'model-1';
const UNIT = 'unit-1';
const ACTOR = { userId: 'user-1' };
const WAREHOUSE = 'wh-1';

/**
 * In-memory install table, component units and composition (BE-10-1).
 * `in-comp` is a component model of the composition; `out-comp` is not.
 */
function setup() {
	const componentUnits = new Map<string, TPortComponentUnit>([
		['cu-1', { id: 'cu-1', componentModelId: 'in-comp', serialNumber: 'PSU-1', status: 'in_stock', storageWarehouseId: WAREHOUSE, warrantyExpiresOn: null }],
		['cu-2', { id: 'cu-2', componentModelId: 'out-comp', serialNumber: 'PSU-2', status: 'in_stock', storageWarehouseId: WAREHOUSE, warrantyExpiresOn: null }],
		['cu-3', { id: 'cu-3', componentModelId: 'in-comp', serialNumber: 'PSU-3', status: 'damaged', storageWarehouseId: WAREHOUSE, warrantyExpiresOn: null }],
	]);
	let installs: TInstalledComponentSelect[] = [];
	const releases: Array<{ unitId: string; release: TComponentUnitRelease }> = [];
	const audits: string[] = [];
	const service = new InstalledComponentService(
		{ findById: async (id: string) => (id === MODEL ? ({ id, organizationId: 'org-1' } as never) : null) },
		{ findById: async (id: string) => (id === UNIT ? ({ id, productModelId: MODEL } as never) : null) },
		{
			paginate: async (productUnitId, query) => {
				const data = installs.filter((row) => row.productUnitId === productUnitId && (query.includeRemoved || !row.removedAt));
				return { data, meta: { page: 1, limit: 20, total: data.length, totalPages: 1 } } as never;
			},
			findById: async (id) => installs.find((row) => row.id === id) ?? null,
			currentOfComponentUnits: async (ids) => installs.filter((row) => ids.includes(row.componentUnitId ?? '') && !row.removedAt),
			listOfComponentUnit: async () => [],
			create: async (data) => {
				const row = { ...data, id: `inst-${installs.length + 1}`, installedAt: new Date(1), removedAt: null, removalReason: null, removedByUserId: null } as TInstalledComponentSelect;
				installs.push(row);
				return row;
			},
			markRemoved: async (id, data) => {
				const row = installs.find((entry) => entry.id === id && !entry.removedAt);
				if (!row) return null;
				Object.assign(row, { removedAt: new Date(2), removalReason: data.removalReason, removedByUserId: data.removedByUserId });
				return row;
			},
		},
		{ list: async () => [{ itemType: 'component', itemId: 'in-comp' }] as never },
		{
			componentUnitsByIds: async (ids) => ids.flatMap((id) => (componentUnits.has(id) ? [componentUnits.get(id) as TPortComponentUnit] : [])),
			searchComponentUnitIds: async (search) => [...componentUnits.values()].filter((unit) => unit.serialNumber.includes(search)).map((unit) => unit.id),
			catalogItemsByIds: async (ids) => ids.map((id) => ({ id, name: `Model ${id}`, imageObjectKey: null }) as never),
			installComponentUnit: async (unitId) => {
				const unit = componentUnits.get(unitId);
				if (!unit || unit.status !== 'in_stock') return false;
				componentUnits.set(unitId, { ...unit, status: 'installed', storageWarehouseId: null });
				return true;
			},
			releaseComponentUnit: async (unitId, release) => {
				const unit = componentUnits.get(unitId);
				if (!unit || unit.status !== 'installed') return false;
				releases.push({ unitId, release });
				componentUnits.set(unitId, { ...unit, status: release.status, storageWarehouseId: release.storageWarehouseId });
				return true;
			},
		},
		{
			warehouseIsActive: async (id: string) => id === WAREHOUSE,
			storageInWarehouse: async (binId: string, warehouseId: string) => binId === 'bin-1' && warehouseId === WAREHOUSE,
		},
		{ summaries: async (ids: string[]) => new Map(ids.map((id) => [id, { name: `Name ${id}` }])) as never },
		{ urlFor: () => null },
		{ record: async (entry: { action: string }) => void audits.push(entry.action) } as never,
	);
	return { service, componentUnits, releases, audits, installs: () => installs };
}

const install = (componentUnitId: string, extra: { acknowledgeIncompatible?: boolean } = {}): TInstallComponentInput => ({
	componentUnitId,
	...extra,
});

describe('install a component unit (BE-10-1)', () => {
	test('an in-stock component of the composition is installed and leaves its warehouse', async () => {
		const { service, componentUnits, audits } = setup();
		const view = await service.install(MODEL, UNIT, install('cu-1'), ACTOR);
		expect(view).toMatchObject({ componentUnitId: 'cu-1', serialNumber: 'PSU-1', outOfComposition: false, installedBy: 'Name user-1', removedAt: null });
		expect(view.componentModel).toMatchObject({ id: 'in-comp', name: 'Model in-comp' });
		expect(componentUnits.get('cu-1')).toMatchObject({ status: 'installed', storageWarehouseId: null });
		expect(audits).toEqual(['product.componentInstalled']);
	});

	test('a component outside the composition needs the acknowledgement, then is flagged', async () => {
		const { service, componentUnits } = setup();
		await expect(service.install(MODEL, UNIT, install('cu-2'), ACTOR)).rejects.toBeInstanceOf(ComponentNotInCompositionError);
		expect(componentUnits.get('cu-2')?.status).toBe('in_stock');
		const view = await service.install(MODEL, UNIT, install('cu-2', { acknowledgeIncompatible: true }), ACTOR);
		expect(view.outOfComposition).toBe(true);
	});

	test('a component installed already, not in stock, or unknown is refused', async () => {
		const { service } = setup();
		await service.install(MODEL, UNIT, install('cu-1'), ACTOR);
		await expect(service.install(MODEL, UNIT, install('cu-1'), ACTOR)).rejects.toBeInstanceOf(ComponentAlreadyInstalledError);
		await expect(service.install(MODEL, UNIT, install('cu-3'), ACTOR)).rejects.toBeInstanceOf(ComponentUnitUnavailableError);
		await expect(service.install(MODEL, UNIT, install('cu-9'), ACTOR)).rejects.toBeInstanceOf(InstallComponentUnitNotFoundError);
	});

	test('a unit of another model is a 404', async () => {
		const { service } = setup();
		await expect(service.install('model-2', UNIT, install('cu-1'), ACTOR)).rejects.toBeTruthy();
		await expect(service.install(MODEL, 'unit-2', install('cu-1'), ACTOR)).rejects.toBeInstanceOf(ProductUnitNotFoundError);
	});
});

describe('remove a component unit (BE-10-1)', () => {
	test('back in stock in the chosen warehouse; the row stays as history', async () => {
		const { service, componentUnits, releases, audits } = setup();
		const installed = await service.install(MODEL, UNIT, install('cu-1'), ACTOR);
		const view = await service.remove(MODEL, UNIT, installed.id, { reason: 'replaced', storageWarehouseId: WAREHOUSE, binId: 'bin-1' }, ACTOR);
		expect(view).toMatchObject({ removalReason: 'replaced', removedBy: 'Name user-1' });
		expect(releases[0]).toEqual({ unitId: 'cu-1', release: { status: 'in_stock', storageWarehouseId: WAREHOUSE, binId: 'bin-1' } });
		expect(componentUnits.get('cu-1')?.status).toBe('in_stock');
		expect(audits).toEqual(['product.componentInstalled', 'product.componentRemoved']);
		const current = await service.list(MODEL, UNIT, installedComponentListQuerySchema.parse({}));
		expect(current.data).toHaveLength(0);
		const history = await service.list(MODEL, UNIT, installedComponentListQuerySchema.parse({ includeRemoved: 'true' }));
		expect(history.data).toHaveLength(1);
	});

	test('a damaged part needs no warehouse and becomes damaged', async () => {
		const { service, componentUnits } = setup();
		const installed = await service.install(MODEL, UNIT, install('cu-1'), ACTOR);
		await service.remove(MODEL, UNIT, installed.id, { reason: 'damaged' }, ACTOR);
		expect(componentUnits.get('cu-1')).toMatchObject({ status: 'damaged', storageWarehouseId: null });
	});

	test('a removed, foreign or unknown install, or an unusable warehouse, is refused', async () => {
		const { service } = setup();
		const installed = await service.install(MODEL, UNIT, install('cu-1'), ACTOR);
		await expect(
			service.remove(MODEL, UNIT, installed.id, { reason: 'repair', storageWarehouseId: 'wh-off' }, ACTOR),
		).rejects.toBeInstanceOf(ProductRuleViolationError);
		await expect(
			service.remove(MODEL, UNIT, installed.id, { reason: 'repair', storageWarehouseId: WAREHOUSE, binId: 'bin-other' }, ACTOR),
		).rejects.toBeInstanceOf(ProductRuleViolationError);
		await expect(service.remove(MODEL, UNIT, 'inst-9', { reason: 'damaged' }, ACTOR)).rejects.toBeInstanceOf(InstallNotFoundError);
		await service.remove(MODEL, UNIT, installed.id, { reason: 'damaged' }, ACTOR);
		await expect(service.remove(MODEL, UNIT, installed.id, { reason: 'damaged' }, ACTOR)).rejects.toBeInstanceOf(
			InstallAlreadyRemovedError,
		);
	});

	test('the body needs a warehouse unless the reason is damaged', () => {
		expect(removeComponentSchema.safeParse({ reason: 'replaced' }).success).toBe(false);
		expect(removeComponentSchema.safeParse({ reason: 'damaged' }).success).toBe(true);
		expect(removeComponentSchema.safeParse({ reason: 'lost' }).success).toBe(false);
	});
});
