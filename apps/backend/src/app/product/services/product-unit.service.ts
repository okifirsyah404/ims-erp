import type { IUnitOpeningPort } from '@shared/units/unit-move';
import { inTransaction, TRANSACTION_RUNNER_TOKEN, type ITransactionRunner } from '@providers/database/transaction-runner';
import { UNIT_OPENING_PORT_TOKEN } from '../constants/di';
import { EXPORTED_WAREHOUSE_SERVICE_TOKEN } from '@app/warehouse/constants/di';
import type { ExportedWarehouseService } from '@app/warehouse/services/exported-warehouse.service';
import type { TProductModelSelect, TProductUnitSelect } from '@drizzle/schemas/product.schema';
import { PRODUCT_UNIT_STATUSES } from '@drizzle/schemas/product.schema';
import type { TTx } from '@drizzle/types';
import type { TPaginationResult } from '@ims-erp/common';
import { AuditWriter, SYSTEM_AUDIT_ACTOR, type TAuditActor } from '@shared/audit';
import type { TAddUnitInput, TUnitListQuery, TUpdateProductUnitInput } from '@shared/units/unit.contract';
import { PRODUCT_UNIT_TRANSITIONS, unitWriteViolation } from '@shared/units/unit-status';
import { businessDateOf } from '@utils/business-date.util';
import { inject, injectable } from 'tsyringe';
import { type IObjectStorage, OBJECT_STORAGE_TOKEN } from '@providers/s3/object-storage';
import type { TStockUnitFilter, TStockUnitView } from '@shared/units/stock-unit.contract';
import { presentStockUnits } from '@shared/units/stock-unit.presenter';
import { PRODUCT_REPOSITORY_TOKEN, PRODUCT_UNIT_REPOSITORY_TOKEN } from '../constants/di';
import type { IProductRepository } from '../contracts/product.repository.interface';
import type { IProductUnitRepository } from '../contracts/product-unit.repository.interface';
import {
	ProductNotFoundError,
	ProductRuleViolationError,
	ProductSerialTakenError,
	ProductUnitNotFoundError,
} from '../errors/product.errors';

/** A product unit as the list returns it (BE-9-1 unit list fields). */
export type TProductUnitView = Omit<TProductUnitSelect, 'deletedAt' | 'companyId'> & {
	storageWarehouseName: string | null;
	binName: string | null;
};

/** A product unit as the detail returns it: the list fields plus the model. */
export type TProductUnitDetail = TProductUnitView & {
	model: { id: string; code: string; sku: string; name: string };
};

/** The storage of a new unit (Add unit, create with a first unit, import). */
export type TNewUnitInput = Pick<TAddUnitInput, 'serialNumber' | 'storageWarehouseId'> &
	Partial<Pick<TAddUnitInput, 'binId' | 'acquiredOn' | 'supplierWarrantyExpiresOn' | 'unitCost' | 'notes'>>;

/**
 * Units of a product model (`product.product_units`, ADR-0036, BE-9-1).
 *
 * @remarks
 * The product module owns the unit rows. This service adds a unit `in_stock`
 * (Add unit, create with a first unit, opening import) and edits the few
 * fields a person may change (bin, notes, installation period). Status,
 * storage warehouse, serial and customer move only through receipts,
 * deliveries, movements and returns (phase I6).
 */
@injectable()
export class ProductUnitService {
	constructor(
		@inject(PRODUCT_REPOSITORY_TOKEN)
		private readonly products: Pick<IProductRepository, 'findById'>,
		@inject(PRODUCT_UNIT_REPOSITORY_TOKEN)
		private readonly units: IProductUnitRepository,
		@inject(EXPORTED_WAREHOUSE_SERVICE_TOKEN)
		private readonly warehouses: Pick<
			ExportedWarehouseService,
			'warehouseIsActive' | 'storageInWarehouse' | 'getNameMap' | 'getStorageNameMap'
		>,
		private readonly audit: AuditWriter,

		/** ERP-0295: opening movement of a new unit; optional for unit tests built by hand. */
		@inject(UNIT_OPENING_PORT_TOKEN)
		private readonly opening?: IUnitOpeningPort,
		@inject(TRANSACTION_RUNNER_TOKEN)
		private readonly transactions?: ITransactionRunner,
		/** ERP-0297: model cover URLs on the cross-model unit list; optional for unit tests built by hand. */
		@inject(OBJECT_STORAGE_TOKEN)
		private readonly storage?: Pick<IObjectStorage, 'presignGet'>,
	) {}

	/** @throws {ProductNotFoundError} When the model is absent or archived */
	private async model(productModelId: string): Promise<TProductModelSelect> {
		const model = await this.products.findById(productModelId);
		if (!model) throw new ProductNotFoundError();
		return model;
	}

	/** @throws {ProductUnitNotFoundError} When the unit is absent or belongs to another model */
	private async unitOf(productModelId: string, unitId: string): Promise<TProductUnitSelect> {
		const unit = await this.units.findById(unitId);
		if (!unit || unit.productModelId !== productModelId) throw new ProductUnitNotFoundError();
		return unit;
	}

	/** One page of the units of a model. */
	async list(productModelId: string, query: TUnitListQuery, canSeeCost: boolean): Promise<TPaginationResult<TProductUnitView>> {
		await this.model(productModelId);
		if (query.status && !(PRODUCT_UNIT_STATUSES as readonly string[]).includes(query.status)) {
			throw new ProductRuleViolationError('Unknown product unit status');
		}
		const page = await this.units.paginate(productModelId, query);
		return { ...page, data: await this.present(page.data, canSeeCost) };
	}

	/**
	 * ERP-0297 (BE-8-2): one page of product units across models for the Stock
	 * page and the warehouse detail; the controller passes the caller's
	 * warehouse scope in `filter.warehouseIds`.
	 *
	 * @throws {ProductRuleViolationError} When `status` is not a product unit status
	 */
	async listStock(filter: TStockUnitFilter, canSeeCost: boolean): Promise<TPaginationResult<TStockUnitView>> {
		if (!(PRODUCT_UNIT_STATUSES as readonly string[]).includes(filter.status)) {
			throw new ProductRuleViolationError('Unknown product unit status');
		}
		const page = await this.units.paginateStock(filter);
		return { ...page, data: await presentStockUnits(page.data, canSeeCost, this.warehouses, this.storage) };
	}

	/** One unit with its model (404 when it is not a unit of this model). */
	async get(productModelId: string, unitId: string, canSeeCost: boolean): Promise<TProductUnitDetail> {
		const model = await this.model(productModelId);
		const [view] = await this.present([await this.unitOf(productModelId, unitId)], canSeeCost);
		return { ...view, model: { id: model.id, code: model.code, sku: model.sku, name: model.name } };
	}

	/**
	 * Checks a new unit before it is written: storage rule, warehouse, bin, serial.
	 *
	 * @throws {ProductRuleViolationError} When the warehouse or bin is unusable or a date is before `acquiredOn`
	 * @throws {ProductSerialTakenError} When a live unit uses the serial number
	 */
	async assertNewUnit(input: TNewUnitInput): Promise<void> {
		const violation = unitWriteViolation(PRODUCT_UNIT_TRANSITIONS, null, 'in_stock', {
			storageWarehouseId: input.storageWarehouseId ?? null,
			binId: input.binId ?? null,
		});
		if (violation) throw new ProductRuleViolationError(`Unit storage: ${violation}`);
		if (!(await this.warehouses.warehouseIsActive(input.storageWarehouseId))) {
			throw new ProductRuleViolationError('The storage warehouse does not exist or is inactive');
		}
		if (input.binId && !(await this.warehouses.storageInWarehouse(input.binId, input.storageWarehouseId))) {
			throw new ProductRuleViolationError('The bin does not belong to the storage warehouse');
		}
		if (input.acquiredOn && input.supplierWarrantyExpiresOn && input.supplierWarrantyExpiresOn < input.acquiredOn) {
			throw new ProductRuleViolationError('The supplier warranty cannot end before the procurement date');
		}
		if (await this.units.serialExists(input.serialNumber.trim())) throw new ProductSerialTakenError();
	}

	/**
	 * Writes a checked unit `in_stock` and posts its opening movement
	 * (ERP-0295) in the caller's transaction.
	 */
	async createUnit(
		model: TProductModelSelect,
		input: TNewUnitInput,
		tx?: TTx,
		createdBy: string | null = null,
	): Promise<TProductUnitSelect> {
		const unit = await this.units.create(
			{
				productModelId: model.id,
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
					itemType: 'product',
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

	/**
	 * Add unit (`POST /products/:id/units`): a unit enters `in_stock`.
	 *
	 * @remarks
	 * The cost is the typed `unitCost` for `product:read_cost` holders, else the
	 * model's purchase price (BE-9-1 "opening value").
	 */
	async add(
		productModelId: string,
		input: TAddUnitInput,
		canSeeCost: boolean,
		actor: TAuditActor = SYSTEM_AUDIT_ACTOR,
	): Promise<TProductUnitDetail> {
		const model = await this.model(productModelId);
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
			meta: { productModelId, serialNumber: unit.serialNumber, storageWarehouseId: unit.storageWarehouseId },
		});
		return this.get(productModelId, unit.id, canSeeCost);
	}

	/**
	 * Unit update (`PATCH /products/:id/units/:unitId`): bin, notes, installation period.
	 *
	 * @throws {ProductRuleViolationError} When a bin is set while the unit is outside a warehouse, the bin is
	 * not in its storage warehouse, or the installation ends before it starts
	 */
	async update(
		productModelId: string,
		unitId: string,
		input: TUpdateProductUnitInput,
		canSeeCost: boolean,
		actor: TAuditActor = SYSTEM_AUDIT_ACTOR,
	): Promise<TProductUnitDetail> {
		const model = await this.model(productModelId);
		const unit = await this.unitOf(productModelId, unitId);
		if (input.binId) {
			if (!unit.storageWarehouseId) throw new ProductRuleViolationError('A unit outside a warehouse has no bin');
			if (!(await this.warehouses.storageInWarehouse(input.binId, unit.storageWarehouseId))) {
				throw new ProductRuleViolationError('The bin does not belong to the storage warehouse');
			}
		}
		const started = input.installationStartedAt === undefined ? unit.installationStartedAt : input.installationStartedAt;
		const finished = input.installationFinishedAt === undefined ? unit.installationFinishedAt : input.installationFinishedAt;
		if (started && finished && finished.getTime() < started.getTime()) {
			throw new ProductRuleViolationError('The installation cannot finish before it starts');
		}
		const data = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
		await this.units.update(unitId, data);
		await this.audit.record({
			actor,
			action: 'item_unit.updated',
			targetType: 'item_unit',
			targetId: unitId,
			organizationId: model.organizationId,
			meta: { productModelId, fields: Object.keys(data) },
		});
		return this.get(productModelId, unitId, canSeeCost);
	}

	/** Live units of a model in any status (archive guard). */
	countLive(productModelId: string): Promise<number> {
		return this.units.countLive(productModelId);
	}

	private async present(rows: TProductUnitSelect[], canSeeCost: boolean): Promise<TProductUnitView[]> {
		const warehouseIds = [...new Set(rows.map((row) => row.storageWarehouseId).filter((id): id is string => !!id))];
		const binIds = [...new Set(rows.map((row) => row.binId).filter((id): id is string => !!id))];
		const [warehouseNames, binNames] = await Promise.all([
			warehouseIds.length ? this.warehouses.getNameMap(warehouseIds) : new Map<string, string>(),
			binIds.length ? this.warehouses.getStorageNameMap(binIds) : new Map<string, string>(),
		]);
		return rows.map(({ deletedAt: _deleted, companyId: _company, ...row }) => ({
			...row,
			unitCost: canSeeCost ? row.unitCost : null,
			storageWarehouseName: row.storageWarehouseId ? (warehouseNames.get(row.storageWarehouseId) ?? null) : null,
			binName: row.binId ? (binNames.get(row.binId) ?? null) : null,
		}));
	}
}
