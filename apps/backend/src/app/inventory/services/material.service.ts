import type { TMaterialSelect } from '@drizzle/schemas/inventory.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { inTransaction, type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { AuditWriter, SYSTEM_AUDIT_ACTOR, type TAuditActor } from '@shared/audit';
import {
	assertImportFile,
	cellsOf,
	ImportFileError,
	MAX_IMPORT_ROWS,
	readRows,
	rowIssues,
	rupiahMinor,
	templateWorkbook,
	type TImportResult,
	type TRowError,
} from '@shared/import';
import { inject, injectable } from 'tsyringe';
import { EXPORTED_WAREHOUSE_SERVICE_TOKEN } from '@app/warehouse/constants/di';
import type { ExportedWarehouseService } from '@app/warehouse/services/exported-warehouse.service';
import { INVENTORY_NUMBERING_SERVICE_TOKEN, MATERIAL_REPOSITORY_TOKEN, STOCK_SERVICE_TOKEN } from '../constants/di';
import { createMaterialSchema, type TCatalogListQuery } from '../contracts/catalog.contract';
import type {
	IMaterialRepository,
	TCatalogRanges,
	TMaterialCreateData,
	TMaterialListRow,
	TMaterialUpdateData,
} from '../contracts/catalog.repository.interface';
import {
	CatalogCategoryNotFoundError,
	CatalogSkuTakenError,
	MaterialNotFoundError,
	MaterialStockElsewhereError,
	StorageWarehouseMismatchError,
} from '../errors/catalog.errors';
import { InventoryRuleViolationError } from '../errors/inventory.errors';
import type { InventoryNumberingService } from './inventory-numbering.service';
import type { StockService } from './stock.service';

const MATERIAL_CODE_TYPE = 'item_material' as const;

/** BE-9-1 material catalog import: one row per material (opening quantities are the stock adjustment import). */
export const MATERIAL_IMPORT_COLUMNS = ['sku', 'nama', 'satuan', 'merek', 'harga_jual', 'harga_beli', 'stok_minimum', 'deskripsi'] as const;

/** A material with its quantity on hand over every warehouse. */
export type TMaterialDetail = TMaterialSelect & { quantityTotal: string; categoryName: string | null };

/** Create input: the material columns plus an optional opening quantity. */
export type TMaterialCreateInput = TMaterialCreateData & {
	openingQuantity?: number;
	openingWarehouseId?: string;
};

/**
 * Materials (`inventory.materials`, ADR-0036, BE-9-1): quantities only, never units.
 *
 * @remarks
 * `MAT-` code; an optional opening quantity is posted as a receipt movement at
 * the purchase price in the same transaction.
 *
 * BE-9-2: `storage_warehouse_id` limits a material to one live warehouse
 * (`null` = every warehouse). The opening quantity must go there; changing it
 * is refused while another warehouse still holds stock. Every other stock
 * write is guarded by {@link StockService.assertMaterialStorableIn}.
 */
@injectable()
export class MaterialService {
	constructor(
		@inject(MATERIAL_REPOSITORY_TOKEN)
		private readonly materials: IMaterialRepository,
		@inject(INVENTORY_NUMBERING_SERVICE_TOKEN)
		private readonly numbering: Pick<InventoryNumberingService, 'next'>,
		@inject(STOCK_SERVICE_TOKEN)
		private readonly stock: Pick<StockService, 'postMovement' | 'assertWarehouseLive'>,
		private readonly audit: AuditWriter,
		@inject(TRANSACTION_RUNNER_TOKEN)
		private readonly transactions?: ITransactionRunner,
		/** Warehouse names for the BE-9-2 errors; optional for older tests. */
		@inject(EXPORTED_WAREHOUSE_SERVICE_TOKEN)
		private readonly warehouses?: Pick<ExportedWarehouseService, 'getNameMap'>,
	) {}

	private async warehouseName(id: string): Promise<string> {
		return (await this.warehouses?.getNameMap([id]))?.get(id) ?? id;
	}

	/** `storableIn` (BE-9-2) narrows to materials with no storage warehouse or that one. */
	paginate(query: TCatalogListQuery): Promise<TPaginationResult<TMaterialListRow>> {
		return this.materials.paginate(query);
	}

	ranges(): Promise<TCatalogRanges> {
		return this.materials.ranges();
	}

	/** @throws {MaterialNotFoundError} When absent or archived */
	async getMaterial(id: string): Promise<TMaterialSelect> {
		const material = await this.materials.findById(id);
		if (!material) throw new MaterialNotFoundError();
		return material;
	}

	async getDetail(id: string): Promise<TMaterialDetail> {
		const material = await this.getMaterial(id);
		const [totals, categories] = await Promise.all([
			this.materials.quantityTotals([id]),
			this.materials.categoryNames(material.categoryId ? [material.categoryId] : []),
		]);
		return {
			...material,
			quantityTotal: totals.get(id) ?? '0.000',
			categoryName: material.categoryId ? (categories.get(material.categoryId) ?? null) : null,
		};
	}

	private async assertCategory(categoryId: string | null | undefined): Promise<void> {
		if (categoryId && !(await this.materials.categoryUsable(categoryId))) throw new CatalogCategoryNotFoundError(422);
	}

	/**
	 * Creates a material, optionally with an opening quantity.
	 *
	 * @param actorOrganizationId - Organization posting the opening movement
	 * @throws {CatalogSkuTakenError} When the SKU is used in this catalog and scope
	 * @throws {InventoryRuleViolationError} When the opening quantity has no warehouse (or the reverse) or the category is unusable
	 */
	async create(
		input: TMaterialCreateInput,
		actorOrganizationId: string,
		actor: TAuditActor = SYSTEM_AUDIT_ACTOR,
	): Promise<TMaterialSelect> {
		const { openingQuantity, openingWarehouseId, ...data } = input;
		await this.assertCategory(data.categoryId);
		if (await this.materials.findBySku(data.organizationId ?? null, data.sku)) throw new CatalogSkuTakenError();
		if ((openingQuantity === undefined) !== (openingWarehouseId === undefined)) {
			throw new InventoryRuleViolationError('An opening quantity needs its warehouse, and a warehouse needs a quantity');
		}
		if (data.storageWarehouseId) await this.stock.assertWarehouseLive(data.storageWarehouseId);
		if (openingWarehouseId) await this.stock.assertWarehouseLive(openingWarehouseId);
		if (data.storageWarehouseId && openingWarehouseId && openingWarehouseId !== data.storageWarehouseId) {
			throw new StorageWarehouseMismatchError(await this.warehouseName(data.storageWarehouseId));
		}
		const material = await inTransaction(this.transactions, async (tx) => {
			const material = await this.materials.create(
				data,
				await this.numbering.next(MATERIAL_CODE_TYPE, tx, new Date(), data.organizationId),
				tx,
			);
			if (openingQuantity !== undefined && openingWarehouseId) {
				await this.stock.postMovement(
					{
						actorOrganizationId,
						warehouseId: openingWarehouseId,
						productId: material.id,
						itemType: 'material',
						movementType: 'receipt',
						quantity: openingQuantity.toFixed(3),
						unitCost: material.purchasePrice,
						referenceType: 'opening_stock',
						createdBy: actor.userId === SYSTEM_AUDIT_ACTOR.userId ? null : actor.userId,
						notes: 'Stok awal material',
					},
					tx,
				);
			}
			return material;
		});
		await this.audit.record({
			actor,
			action: 'item.created',
			targetType: 'item',
			targetId: material.id,
			organizationId: material.organizationId,
			meta: {
				code: material.code,
				sku: material.sku,
				name: material.name,
				openingQuantity: openingQuantity ?? null,
				storageWarehouseId: material.storageWarehouseId,
			},
		});
		return material;
	}

	async update(id: string, data: TMaterialUpdateData, actor: TAuditActor = SYSTEM_AUDIT_ACTOR): Promise<TMaterialSelect> {
		const current = await this.getMaterial(id);
		if (data.categoryId && data.categoryId !== current.categoryId) await this.assertCategory(data.categoryId);
		const nextStorage = data.storageWarehouseId;
		if (nextStorage !== undefined && nextStorage !== current.storageWarehouseId && nextStorage !== null) {
			await this.stock.assertWarehouseLive(nextStorage);
			const elsewhere = (await this.materials.warehousesHolding(id)).find((warehouseId) => warehouseId !== nextStorage);
			if (elsewhere) throw new MaterialStockElsewhereError(await this.warehouseName(elsewhere));
		}
		const updated = await this.materials.update(id, data);
		if (!updated) throw new MaterialNotFoundError();
		await this.audit.record({
			actor,
			action: 'item.updated',
			targetType: 'item',
			targetId: id,
			organizationId: updated.organizationId,
			meta: AuditWriter.snapshot(
				{
					name: current.name,
					purchasePrice: current.purchasePrice,
					sellingPrice: current.sellingPrice,
					storageWarehouseId: current.storageWarehouseId,
				},
				{
					name: updated.name,
					purchasePrice: updated.purchasePrice,
					sellingPrice: updated.sellingPrice,
					storageWarehouseId: updated.storageWarehouseId,
				},
			),
		});
		return updated;
	}

	/** Soft-deletes a material (the stock balances stay for history). */
	async archive(id: string, actor: TAuditActor = SYSTEM_AUDIT_ACTOR): Promise<TMaterialSelect> {
		await this.getMaterial(id);
		const archived = await this.materials.archive(id);
		if (!archived) throw new MaterialNotFoundError();
		await this.audit.record({
			actor,
			action: 'item.archived',
			targetType: 'item',
			targetId: id,
			organizationId: archived.organizationId,
			meta: { sku: archived.sku },
		});
		return archived;
	}

	materialTemplate(): Promise<Uint8Array> {
		return templateWorkbook('Material', [...MATERIAL_IMPORT_COLUMNS], [
			['KBL-UTP', 'Kabel UTP Cat6', 'm', 'Belden', '12000', '8000', '100', ''],
		]);
	}

	/**
	 * Imports materials (BE-9-1): all rows or none, one row per material. Opening
	 * quantities go through the opening stock adjustment import, which now takes
	 * materials only (products and components are rows per unit).
	 */
	async importMaterials(organizationId: string | null, actor: TAuditActor, file: unknown): Promise<TImportResult> {
		const rows = await readRows(assertImportFile(file));
		if (rows.length === 0) throw new ImportFileError('empty');
		if (rows.length > MAX_IMPORT_ROWS) throw new ImportFileError('tooMany');
		const errors: TRowError[] = [];
		const valid: { row: number; data: TMaterialCreateData }[] = [];
		const seen = new Set<string>();
		for (const { row, cells: raw } of rows) {
			const cells = cellsOf(MATERIAL_IMPORT_COLUMNS, raw);
			const before = errors.length;
			const sellingPrice = rupiahMinor(cells.harga_jual);
			const purchasePrice = rupiahMinor(cells.harga_beli);
			if (sellingPrice === null) errors.push({ row, code: 'amountInvalid', value: cells.harga_jual });
			if (purchasePrice === null) errors.push({ row, code: 'amountInvalid', value: cells.harga_beli });
			const parsed = createMaterialSchema.safeParse({
				sku: cells.sku.trim(),
				name: cells.nama,
				unitLabel: cells.satuan === '' ? undefined : cells.satuan.toLowerCase(),
				brand: cells.merek || null,
				sellingPrice: sellingPrice ?? 0,
				purchasePrice: purchasePrice ?? 0,
				minStockQty: cells.stok_minimum === '' ? 0 : cells.stok_minimum.replace(',', '.'),
				description: cells.deskripsi || null,
			});
			if (!parsed.success) {
				errors.push(
					...rowIssues(
						row,
						parsed.error,
						{ sku: cells.sku, name: cells.nama, unitLabel: cells.satuan, minStockQty: cells.stok_minimum },
						{ sku: 'skuInvalid', name: 'nameInvalid', unitLabel: 'unitInvalid', minStockQty: 'quantityInvalid' },
					),
				);
				continue;
			}
			if (errors.length > before) continue;
			const { openingQuantity: _q, openingWarehouseId: _w, ...data } = parsed.data;
			if (seen.has(data.sku.toLowerCase())) {
				errors.push({ row, code: 'duplicate', value: data.sku });
				continue;
			}
			seen.add(data.sku.toLowerCase());
			valid.push({ row, data: { ...data, organizationId } as TMaterialCreateData });
		}
		for (const { row, data } of valid) {
			if (await this.materials.findBySku(organizationId, data.sku)) errors.push({ row, code: 'skuTaken', value: data.sku });
		}
		if (errors.length > 0) return { imported: 0, errors: errors.sort((a, b) => a.row - b.row) };
		const created = await inTransaction(this.transactions, async (tx) => {
			const out: TMaterialSelect[] = [];
			for (const { data } of valid) {
				out.push(await this.materials.create(data, await this.numbering.next(MATERIAL_CODE_TYPE, tx, new Date(), organizationId), tx));
			}
			return out;
		});
		for (const material of created) {
			await this.audit.record({
				actor,
				action: 'item.created',
				targetType: 'item',
				targetId: material.id,
				organizationId: material.organizationId,
				meta: { code: material.code, sku: material.sku, name: material.name, source: 'import' },
			});
		}
		return { imported: created.length, errors: [] };
	}
}
