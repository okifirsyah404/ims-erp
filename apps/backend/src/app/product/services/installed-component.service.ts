import { EXPORTED_USER_SERVICE_TOKEN } from '@app/user/constants/di';
import type { ExportedUserService } from '@app/user/services/exported-user.service';
import { EXPORTED_WAREHOUSE_SERVICE_TOKEN } from '@app/warehouse/constants/di';
import type { ExportedWarehouseService } from '@app/warehouse/services/exported-warehouse.service';
import type {
	InstallRemovalReason,
	TInstalledComponentSelect,
	TProductModelSelect,
	TProductUnitSelect,
} from '@drizzle/schemas/product.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { type ITransactionRunner, inTransaction, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { AuditWriter, type TAuditActor } from '@shared/audit';
import { inject, injectable } from 'tsyringe';
import {
	INSTALLED_COMPONENT_REPOSITORY_TOKEN,
	PRODUCT_COMPONENT_REPOSITORY_TOKEN,
	PRODUCT_IMAGE_SERVICE_TOKEN,
	PRODUCT_INVENTORY_PORT_TOKEN,
	PRODUCT_REPOSITORY_TOKEN,
	PRODUCT_UNIT_REPOSITORY_TOKEN,
} from '../constants/di';
import type {
	TInstallComponentInput,
	TInstalledComponentListQuery,
	TRemoveComponentInput,
} from '../contracts/installed-component.contract';
import type { IInstalledComponentRepository } from '../contracts/installed-component.repository.interface';
import type { IProductRepository } from '../contracts/product.repository.interface';
import type { TProductInventoryPort } from '../contracts/product-counts.port';
import type { IProductComponentRepository } from '../contracts/product-component.repository.interface';
import type { IProductUnitRepository } from '../contracts/product-unit.repository.interface';
import {
	ComponentAlreadyInstalledError,
	ComponentNotInCompositionError,
	ComponentUnitUnavailableError,
	InstallAlreadyRemovedError,
	InstallComponentUnitNotFoundError,
	InstallNotFoundError,
	ProductNotFoundError,
	ProductRuleViolationError,
	ProductUnitNotFoundError,
} from '../errors/product.errors';
import type { ProductImageService } from './product-image.service';

/** One install row as `GET /products/:id/units/:unitId/installed-components` returns it. */
export type TInstalledComponentView = {
	id: string;
	productUnitId: string;
	componentUnitId: string;
	serialNumber: string | null;
	componentModel: { id: string; name: string; imageUrl: string | null } | null;
	installedAt: Date;
	installedBy: string | null;
	removedAt: Date | null;
	removedBy: string | null;
	removalReason: InstallRemovalReason | null;
	outOfComposition: boolean;
	notes: string | null;
};

/**
 * Component units installed in a product unit (`product.installed_components`, BE-10-1).
 *
 * @remarks
 * The product module owns the install rows; the component unit status
 * (`in_stock` → `installed` → `in_stock`/`damaged`) belongs to the inventory
 * module and is written only through {@link TProductInventoryPort}, in the
 * same transaction as the install row. A component outside the product
 * composition is a warning: the install needs `acknowledgeIncompatible` and is
 * flagged `out_of_composition` (owner decision 2026-12-05). No stock movement
 * is posted: component stock is the count of `in_stock` units.
 */
@injectable()
export class InstalledComponentService {
	constructor(
		@inject(PRODUCT_REPOSITORY_TOKEN)
		private readonly products: Pick<IProductRepository, 'findById'>,
		@inject(PRODUCT_UNIT_REPOSITORY_TOKEN)
		private readonly units: Pick<IProductUnitRepository, 'findById'>,
		@inject(INSTALLED_COMPONENT_REPOSITORY_TOKEN)
		private readonly installs: IInstalledComponentRepository,
		@inject(PRODUCT_COMPONENT_REPOSITORY_TOKEN)
		private readonly composition: Pick<IProductComponentRepository, 'list'>,
		@inject(PRODUCT_INVENTORY_PORT_TOKEN)
		private readonly inventory: Pick<
			TProductInventoryPort,
			'componentUnitsByIds' | 'searchComponentUnitIds' | 'catalogItemsByIds' | 'installComponentUnit' | 'releaseComponentUnit'
		>,
		@inject(EXPORTED_WAREHOUSE_SERVICE_TOKEN)
		private readonly warehouses: Pick<ExportedWarehouseService, 'warehouseIsActive' | 'storageInWarehouse'>,
		@inject(EXPORTED_USER_SERVICE_TOKEN)
		private readonly users: Pick<ExportedUserService, 'summaries'>,
		@inject(PRODUCT_IMAGE_SERVICE_TOKEN)
		private readonly images: Pick<ProductImageService, 'urlFor'>,
		private readonly audit: AuditWriter,
		@inject(TRANSACTION_RUNNER_TOKEN)
		private readonly transactions?: ITransactionRunner,
	) {}

	/** @throws {ProductNotFoundError} / {ProductUnitNotFoundError} */
	private async unitOf(productModelId: string, unitId: string): Promise<{ model: TProductModelSelect; unit: TProductUnitSelect }> {
		const model = await this.products.findById(productModelId);
		if (!model) throw new ProductNotFoundError();
		const unit = await this.units.findById(unitId);
		if (!unit || unit.productModelId !== productModelId) throw new ProductUnitNotFoundError();
		return { model, unit };
	}

	/** One page of the installs of a product unit (current only unless `includeRemoved`). */
	async list(
		productModelId: string,
		unitId: string,
		query: TInstalledComponentListQuery,
	): Promise<TPaginationResult<TInstalledComponentView>> {
		await this.unitOf(productModelId, unitId);
		const componentUnitIds = query.search ? await this.inventory.searchComponentUnitIds(query.search) : undefined;
		const page = await this.installs.paginate(unitId, query, componentUnitIds);
		return { ...page, data: await this.present(page.data) };
	}

	/**
	 * Installs an `in_stock` component unit in the product unit.
	 *
	 * @throws {InstallComponentUnitNotFoundError} When the component unit does not exist
	 * @throws {ComponentUnitUnavailableError} When it is not `in_stock`
	 * @throws {ComponentAlreadyInstalledError} When it is installed in a product unit
	 * @throws {ComponentNotInCompositionError} When its model is outside the composition and not acknowledged
	 */
	async install(
		productModelId: string,
		unitId: string,
		input: TInstallComponentInput,
		actor: TAuditActor,
	): Promise<TInstalledComponentView> {
		const { model } = await this.unitOf(productModelId, unitId);
		const [component] = await this.inventory.componentUnitsByIds([input.componentUnitId]);
		if (!component) throw new InstallComponentUnitNotFoundError();
		const [current] = await this.installs.currentOfComponentUnits([component.id]);
		if (current) throw new ComponentAlreadyInstalledError(component.serialNumber);
		if (component.status !== 'in_stock') throw new ComponentUnitUnavailableError(component.status);
		const inComposition = (await this.composition.list(productModelId)).some(
			(line) => line.itemType === 'component' && line.itemId === component.componentModelId,
		);
		if (!inComposition && !input.acknowledgeIncompatible) throw new ComponentNotInCompositionError();

		const row = await inTransaction(this.transactions, async (tx) => {
			if (!(await this.inventory.installComponentUnit(component.id, tx))) {
				throw new ComponentUnitUnavailableError(component.status);
			}
			return this.installs.create(
				{
					productUnitId: unitId,
					componentUnitId: component.id,
					outOfComposition: !inComposition,
					notes: input.notes ?? null,
					installedByUserId: actor.userId,
				},
				tx,
			);
		});
		await this.audit.record({
			actor,
			action: 'product.componentInstalled',
			targetType: 'item_unit',
			targetId: unitId,
			organizationId: model.organizationId,
			meta: {
				productModelId,
				installId: row.id,
				componentUnitId: component.id,
				serialNumber: component.serialNumber,
				outOfComposition: !inComposition,
			},
		});
		const [view] = await this.present([row]);
		return view;
	}

	/**
	 * Removes an installed component unit: back `in_stock` in the chosen
	 * warehouse, or `damaged` (warehouse optional).
	 *
	 * @throws {InstallNotFoundError} When the install is not one of this product unit
	 * @throws {InstallAlreadyRemovedError} When it was removed already
	 * @throws {ProductRuleViolationError} When the warehouse or bin is unusable
	 */
	async remove(
		productModelId: string,
		unitId: string,
		installId: string,
		input: TRemoveComponentInput,
		actor: TAuditActor,
	): Promise<TInstalledComponentView> {
		const { model } = await this.unitOf(productModelId, unitId);
		const install = await this.installs.findById(installId);
		if (!install || install.productUnitId !== unitId || !install.componentUnitId) throw new InstallNotFoundError();
		if (install.removedAt) throw new InstallAlreadyRemovedError();
		const componentUnitId = install.componentUnitId;
		const storageWarehouseId = input.storageWarehouseId ?? null;
		const binId = input.binId ?? null;
		if (binId && !storageWarehouseId) throw new ProductRuleViolationError('A bin needs a storage warehouse');
		if (storageWarehouseId && !(await this.warehouses.warehouseIsActive(storageWarehouseId))) {
			throw new ProductRuleViolationError('The storage warehouse does not exist or is inactive');
		}
		if (binId && storageWarehouseId && !(await this.warehouses.storageInWarehouse(binId, storageWarehouseId))) {
			throw new ProductRuleViolationError('The bin does not belong to the storage warehouse');
		}
		const status = input.reason === 'damaged' ? 'damaged' : 'in_stock';

		const row = await inTransaction(this.transactions, async (tx) => {
			const removed = await this.installs.markRemoved(
				installId,
				{ removalReason: input.reason, removedByUserId: actor.userId, notes: input.notes ?? null },
				tx,
			);
			if (!removed) throw new InstallAlreadyRemovedError();
			if (!(await this.inventory.releaseComponentUnit(componentUnitId, { status, storageWarehouseId, binId }, tx))) {
				throw new ComponentUnitUnavailableError('not installed');
			}
			return removed;
		});
		await this.audit.record({
			actor,
			action: 'product.componentRemoved',
			targetType: 'item_unit',
			targetId: unitId,
			organizationId: model.organizationId,
			meta: { productModelId, installId, componentUnitId, reason: input.reason, status, storageWarehouseId },
		});
		const [view] = await this.present([row]);
		return view;
	}

	private async present(rows: TInstalledComponentSelect[]): Promise<TInstalledComponentView[]> {
		if (rows.length === 0) return [];
		const componentUnits = new Map(
			(await this.inventory.componentUnitsByIds(rows.flatMap((row) => (row.componentUnitId ? [row.componentUnitId] : [])))).map(
				(unit) => [unit.id, unit],
			),
		);
		const models = new Map(
			(await this.inventory.catalogItemsByIds([...new Set([...componentUnits.values()].map((unit) => unit.componentModelId))])).map(
				(item) => [item.id, item],
			),
		);
		const userIds = [
			...new Set(rows.flatMap((row) => [row.installedByUserId, row.removedByUserId].filter((id): id is string => !!id))),
		];
		const names = userIds.length > 0 ? await this.users.summaries(userIds) : new Map();
		return rows.map((row) => {
			const unit = row.componentUnitId ? componentUnits.get(row.componentUnitId) : undefined;
			const item = unit ? models.get(unit.componentModelId) : undefined;
			return {
				id: row.id,
				productUnitId: row.productUnitId,
				componentUnitId: row.componentUnitId ?? '',
				serialNumber: unit?.serialNumber ?? null,
				componentModel: item ? { id: item.id, name: item.name, imageUrl: this.images.urlFor(item.imageObjectKey) } : null,
				installedAt: row.installedAt,
				installedBy: row.installedByUserId ? (names.get(row.installedByUserId)?.name ?? null) : null,
				removedAt: row.removedAt,
				removedBy: row.removedByUserId ? (names.get(row.removedByUserId)?.name ?? null) : null,
				removalReason: (row.removalReason as InstallRemovalReason | null) ?? null,
				outOfComposition: row.outOfComposition,
				notes: row.notes,
			};
		});
	}
}
