import type { IUnitOpeningPort } from '@shared/units/unit-move';
import { inTransaction, TRANSACTION_RUNNER_TOKEN, type ITransactionRunner } from '@providers/database/transaction-runner';
import { UNIT_OPENING_PORT_TOKEN } from '@app/product/constants/di';
import { EXPORTED_PRODUCT_SERVICE_TOKEN } from '@app/product/constants/di';
import type { ExportedProductService, TComponentUnitInstall } from '@app/product/services/exported-product.service';
import { EXPORTED_USER_SERVICE_TOKEN } from '@app/user/constants/di';
import type { ExportedUserService } from '@app/user/services/exported-user.service';
import { EXPORTED_WAREHOUSE_SERVICE_TOKEN } from '@app/warehouse/constants/di';
import type { ExportedWarehouseService } from '@app/warehouse/services/exported-warehouse.service';
import {
	COMPONENT_UNIT_STATUSES,
	type TComponentModelSelect,
	type TComponentUnitSelect,
} from '@drizzle/schemas/inventory.schema';
import type { TTx } from '@drizzle/types';
import type { TPaginationResult } from '@ims-erp/common';
import { AuditWriter, SYSTEM_AUDIT_ACTOR, type TAuditActor } from '@shared/audit';
import type { TAddUnitInput, TUnitListQuery } from '@shared/units/unit.contract';
import { COMPONENT_UNIT_TRANSITIONS, unitWriteViolation } from '@shared/units/unit-status';
import { businessDateOf } from '@utils/business-date.util';
import { inject, injectable } from 'tsyringe';
import { type IObjectStorage, OBJECT_STORAGE_TOKEN } from '@providers/s3/object-storage';
import type { TStockUnitFilter, TStockUnitView } from '@shared/units/stock-unit.contract';
import { presentStockUnits } from '@shared/units/stock-unit.presenter';
import { COMPONENT_MODEL_REPOSITORY_TOKEN, COMPONENT_UNIT_REPOSITORY_TOKEN } from '../constants/di';
import type { IComponentModelRepository, IComponentUnitRepository } from '../contracts/catalog.repository.interface';
import { ComponentModelNotFoundError } from '../errors/catalog.errors';
import { InventoryRuleViolationError, SerialNotFoundError, SerialNumberTakenError } from '../errors/inventory.errors';

/** The product unit a component unit sits in now (BE-10-1). */
export type TComponentUnitInstalledIn = {
	installId: string;
	productUnitId: string;
	serialNumber: string | null;
	productModelId: string | null;
	productModelName: string | null;
	installedAt: Date;
};

/** One install of a component unit (BE-10-1 history). */
export type TComponentUnitInstallHistory = TComponentUnitInstalledIn & {
	installedBy: string | null;
	removedAt: Date | null;
	removedBy: string | null;
	removalReason: TComponentUnitInstall['removalReason'];
};

/** A component unit as the list returns it (BE-9-1 unit list fields, BE-10-1 `installedIn`). */
export type TComponentUnitView = Omit<TComponentUnitSelect, 'deletedAt' | 'companyId'> & {
	storageWarehouseName: string | null;
	binName: string | null;
	installedIn: TComponentUnitInstalledIn | null;
};

/** A component unit with its model and install history (unit detail). */
export type TComponentUnitDetail = TComponentUnitView & {
	model: { id: string; code: string; sku: string; name: string };
	installHistory: TComponentUnitInstallHistory[];
};

/** The storage of a new component unit. */
export type TNewComponentUnitInput = Pick<TAddUnitInput, 'serialNumber' | 'storageWarehouseId'> &
	Partial<Pick<TAddUnitInput, 'binId' | 'acquiredOn' | 'supplierWarrantyExpiresOn' | 'unitCost' | 'notes'>>;

/**
 * Units of a component model (`inventory.component_units`, ADR-0036, BE-9-1).
 *
 * @remarks
 * Mirrors the product unit service: Add unit, first unit, detail and the
 * bin/notes edit. Status, storage, serial and customer change only through
 * receipts, movements, deliveries, returns and installs (I5/I6). The current
 * install of a unit (`installedIn`) and its history come with BE-10-1 (I5).
 */
@injectable()
export class ComponentUnitService {
	constructor(
		@inject(COMPONENT_MODEL_REPOSITORY_TOKEN)
		private readonly models: Pick<IComponentModelRepository, 'findById'>,
		@inject(COMPONENT_UNIT_REPOSITORY_TOKEN)
		private readonly units: IComponentUnitRepository,
		@inject(EXPORTED_WAREHOUSE_SERVICE_TOKEN)
		private readonly warehouses: Pick<
			ExportedWarehouseService,
			'warehouseIsActive' | 'storageInWarehouse' | 'getNameMap' | 'getStorageNameMap'
		>,
		private readonly audit: AuditWriter,
		/** BE-10-1: installs live in the product module; optional for unit tests built by hand. */
		@inject(EXPORTED_PRODUCT_SERVICE_TOKEN)
		private readonly products?: Pick<ExportedProductService, 'currentInstallsOfComponentUnits' | 'listInstallsOfComponentUnit'>,
		@inject(EXPORTED_USER_SERVICE_TOKEN)
		private readonly users?: Pick<ExportedUserService, 'summaries'>,

		/** ERP-0320: opening movement of a new unit; optional for unit tests built by hand. */
		@inject(UNIT_OPENING_PORT_TOKEN)
		private readonly opening?: IUnitOpeningPort,
		@inject(TRANSACTION_RUNNER_TOKEN)
		private readonly transactions?: ITransactionRunner,
		/** ERP-0322: model cover URLs on the cross-model unit list; optional for unit tests built by hand. */
		@inject(OBJECT_STORAGE_TOKEN)
		private readonly storage?: Pick<IObjectStorage, 'presignGet'>,
	) {}

	private async model(componentModelId: string): Promise<TComponentModelSelect> {
		const model = await this.models.findById(componentModelId);
		if (!model) throw new ComponentModelNotFoundError();
		return model;
	}

	private async unitOf(componentModelId: string, unitId: string): Promise<TComponentUnitSelect> {
		const unit = await this.units.findById(unitId);
		if (!unit || unit.componentModelId !== componentModelId) throw new SerialNotFoundError();
		return unit;
	}

	async list(componentModelId: string, query: TUnitListQuery, canSeeCost: boolean): Promise<TPaginationResult<TComponentUnitView>> {
		await this.model(componentModelId);
		if (query.status && !(COMPONENT_UNIT_STATUSES as readonly string[]).includes(query.status)) {
			throw new InventoryRuleViolationError('Unknown component unit status');
		}
		const page = await this.units.paginate(componentModelId, query);
		return { ...page, data: await this.present(page.data, canSeeCost) };
	}

	/**
	 * ERP-0322 (BE-8-2): one page of component units across models for the Stock
	 * page and the warehouse detail; the controller passes the caller's
	 * warehouse scope in `filter.warehouseIds`.
	 *
	 * @throws {InventoryRuleViolationError} When `status` is not a component unit status
	 */
	async listStock(filter: TStockUnitFilter, canSeeCost: boolean): Promise<TPaginationResult<TStockUnitView>> {
		if (!(COMPONENT_UNIT_STATUSES as readonly string[]).includes(filter.status)) {
			throw new InventoryRuleViolationError('Unknown component unit status');
		}
		const page = await this.units.paginateStock(filter);
		return { ...page, data: await presentStockUnits(page.data, canSeeCost, this.warehouses, this.storage) };
	}

	async get(componentModelId: string, unitId: string, canSeeCost: boolean): Promise<TComponentUnitDetail> {
		const model = await this.model(componentModelId);
		const [view] = await this.present([await this.unitOf(componentModelId, unitId)], canSeeCost);
		return {
			...view,
			model: { id: model.id, code: model.code, sku: model.sku, name: model.name },
			installHistory: await this.installHistory(unitId),
		};
	}

	/** Every install of the unit with user names, newest first (BE-10-1). */
	private async installHistory(unitId: string): Promise<TComponentUnitInstallHistory[]> {
		const installs = (await this.products?.listInstallsOfComponentUnit(unitId)) ?? [];
		if (installs.length === 0) return [];
		const userIds = [
			...new Set(installs.flatMap((row) => [row.installedByUserId, row.removedByUserId].filter((id): id is string => !!id))),
		];
		const names = userIds.length > 0 && this.users ? await this.users.summaries(userIds) : new Map<string, { name: string }>();
		return installs.map((row) => ({
			...installedIn(row),
			installedBy: row.installedByUserId ? (names.get(row.installedByUserId)?.name ?? null) : null,
			removedAt: row.removedAt,
			removedBy: row.removedByUserId ? (names.get(row.removedByUserId)?.name ?? null) : null,
			removalReason: row.removalReason,
		}));
	}

	/**
	 * Checks a new unit: storage rule, warehouse, bin, serial.
	 *
	 * @throws {InventoryRuleViolationError} When the warehouse or bin is unusable
	 * @throws {SerialNumberTakenError} When a live component unit uses the serial number
	 */
	async assertNewUnit(input: TNewComponentUnitInput): Promise<void> {
		const violation = unitWriteViolation(COMPONENT_UNIT_TRANSITIONS, null, 'in_stock', {
			storageWarehouseId: input.storageWarehouseId ?? null,
			binId: input.binId ?? null,
		});
		if (violation) throw new InventoryRuleViolationError(`Unit storage: ${violation}`);
		if (!(await this.warehouses.warehouseIsActive(input.storageWarehouseId))) {
			throw new InventoryRuleViolationError('The storage warehouse does not exist or is inactive');
		}
		if (input.binId && !(await this.warehouses.storageInWarehouse(input.binId, input.storageWarehouseId))) {
			throw new InventoryRuleViolationError('The bin does not belong to the storage warehouse');
		}
		if (input.acquiredOn && input.supplierWarrantyExpiresOn && input.supplierWarrantyExpiresOn < input.acquiredOn) {
			throw new InventoryRuleViolationError('The supplier warranty cannot end before the procurement date');
		}
		if (await this.units.serialExists(input.serialNumber.trim())) throw new SerialNumberTakenError();
	}

	/**
	 * Writes a checked unit `in_stock` and posts its opening movement
	 * (ERP-0320) in the caller's transaction.
	 */
	async createUnit(
		model: TComponentModelSelect,
		input: TNewComponentUnitInput,
		tx?: TTx,
		createdBy: string | null = null,
	): Promise<TComponentUnitSelect> {
		const unit = await this.units.create(
			{
				componentModelId: model.id,
				serialNumber: input.serialNumber.trim(),
				status: 'in_stock',
				storageWarehouseId: input.storageWarehouseId,
				binId: input.binId ?? null,
				acquiredOn: input.acquiredOn ?? businessDateOf(),
				supplierWarrantyExpiresOn: input.supplierWarrantyExpiresOn ?? null,
				unitCost: input.unitCost ?? model.purchasePrice,
				notes: input.notes ?? null,
			},
			tx,
		);
		if (this.opening && unit.storageWarehouseId) {
			await this.opening.postUnitOpening(
				{
					itemType: 'component',
					itemId: model.id,
					unitId: unit.id,
					warehouseId: unit.storageWarehouseId,
					binId: unit.binId ?? null,
					unitCost: unit.unitCost ?? null,
					createdBy,
				},
				tx,
			);
		}
		return unit;
	}

	async add(
		componentModelId: string,
		input: TAddUnitInput,
		canSeeCost: boolean,
		actor: TAuditActor = SYSTEM_AUDIT_ACTOR,
	): Promise<TComponentUnitDetail> {
		const model = await this.model(componentModelId);
		const checked = { ...input, unitCost: canSeeCost ? input.unitCost : undefined };
		await this.assertNewUnit(checked);
		const createdBy = actor.userId === SYSTEM_AUDIT_ACTOR.userId ? null : actor.userId;
		const unit = await inTransaction(this.transactions, (tx) => this.createUnit(model, checked, tx, createdBy));
		await this.audit.record({
			actor,
			action: 'item_unit.created',
			targetType: 'item_unit',
			targetId: unit.id,
			organizationId: model.organizationId,
			meta: { componentModelId, serialNumber: unit.serialNumber, storageWarehouseId: unit.storageWarehouseId },
		});
		return this.get(componentModelId, unit.id, canSeeCost);
	}

	/**
	 * Bin and notes of a unit.
	 *
	 * @throws {InventoryRuleViolationError} When a bin is set outside a warehouse or belongs to another warehouse
	 */
	async update(
		componentModelId: string,
		unitId: string,
		input: { binId?: string | null; notes?: string | null },
		canSeeCost: boolean,
		actor: TAuditActor = SYSTEM_AUDIT_ACTOR,
	): Promise<TComponentUnitDetail> {
		const model = await this.model(componentModelId);
		const unit = await this.unitOf(componentModelId, unitId);
		if (input.binId) {
			if (!unit.storageWarehouseId) throw new InventoryRuleViolationError('A unit outside a warehouse has no bin');
			if (!(await this.warehouses.storageInWarehouse(input.binId, unit.storageWarehouseId))) {
				throw new InventoryRuleViolationError('The bin does not belong to the storage warehouse');
			}
		}
		const data = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
		await this.units.update(unitId, data);
		await this.audit.record({
			actor,
			action: 'item_unit.updated',
			targetType: 'item_unit',
			targetId: unitId,
			organizationId: model.organizationId,
			meta: { componentModelId, fields: Object.keys(data) },
		});
		return this.get(componentModelId, unitId, canSeeCost);
	}

	countLive(componentModelId: string): Promise<number> {
		return this.units.countLive(componentModelId);
	}

	/** Units `in_stock` of one model over every warehouse. */
	async countInStock(componentModelId: string): Promise<number> {
		return (await this.units.countInStock([componentModelId])).get(componentModelId) ?? 0;
	}

	private async present(rows: TComponentUnitSelect[], canSeeCost: boolean): Promise<TComponentUnitView[]> {
		const warehouseIds = [...new Set(rows.map((row) => row.storageWarehouseId).filter((id): id is string => !!id))];
		const binIds = [...new Set(rows.map((row) => row.binId).filter((id): id is string => !!id))];
		const installedIds = rows.filter((row) => row.status === 'installed').map((row) => row.id);
		const [warehouseNames, binNames, installs] = await Promise.all([
			warehouseIds.length ? this.warehouses.getNameMap(warehouseIds) : new Map<string, string>(),
			binIds.length ? this.warehouses.getStorageNameMap(binIds) : new Map<string, string>(),
			installedIds.length && this.products
				? this.products.currentInstallsOfComponentUnits(installedIds)
				: new Map<string, TComponentUnitInstall>(),
		]);
		return rows.map(({ deletedAt: _deleted, companyId: _company, ...row }) => ({
			...row,
			unitCost: canSeeCost ? row.unitCost : null,
			storageWarehouseName: row.storageWarehouseId ? (warehouseNames.get(row.storageWarehouseId) ?? null) : null,
			binName: row.binId ? (binNames.get(row.binId) ?? null) : null,
			installedIn: installs.has(row.id) ? installedIn(installs.get(row.id) as TComponentUnitInstall) : null,
		}));
	}
}

function installedIn(row: TComponentUnitInstall): TComponentUnitInstalledIn {
	return {
		installId: row.installId,
		productUnitId: row.productUnitId,
		serialNumber: row.productUnitSerialNumber,
		productModelId: row.productModelId,
		productModelName: row.productModelName,
		installedAt: row.installedAt,
	};
}
