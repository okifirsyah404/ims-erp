import { EXPORTED_WAREHOUSE_SERVICE_TOKEN } from '@app/warehouse/constants/di';
import type { ExportedWarehouseService } from '@app/warehouse/services/exported-warehouse.service';
import type { TComponentModelSelect, TComponentUnitSelect } from '@drizzle/schemas/inventory.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { inTransaction, type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { documentImageUrl } from '@providers/s3/document-image';
import { type IObjectStorage, OBJECT_STORAGE_TOKEN } from '@providers/s3/object-storage';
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
import { type IGalleryImageRepository, ImageGallery, type TGalleryImage } from '@shared/media';
import { inject, injectable } from 'tsyringe';
import {
	COMPONENT_MODEL_IMAGE_REPOSITORY_TOKEN,
	COMPONENT_MODEL_REPOSITORY_TOKEN,
	COMPONENT_UNIT_SERVICE_TOKEN,
	INVENTORY_NUMBERING_SERVICE_TOKEN,
} from '../constants/di';
import { createComponentModelSchema, type TCatalogListQuery } from '../contracts/catalog.contract';
import type {
	IComponentModelRepository,
	TCatalogRanges,
	TComponentModelCreateData,
	TComponentModelListRow,
	TComponentModelUpdateData,
} from '../contracts/catalog.repository.interface';
import { CatalogHasUnitsError, CatalogSkuTakenError, ComponentModelNotFoundError } from '../errors/catalog.errors';
import { InventoryRuleViolationError, SerialNumberTakenError } from '../errors/inventory.errors';
import type { ComponentUnitService, TNewComponentUnitInput } from './component-unit.service';
import type { InventoryNumberingService } from './inventory-numbering.service';

const COMPONENT_CODE_TYPE = 'item_component' as const;

/** BE-9-1 component import: one row per unit (same layout as the product import). */
export const COMPONENT_IMPORT_COLUMNS = ['sku', 'nama', 'satuan', 'merek', 'harga_jual', 'harga_beli', 'garansi_bulan', 'deskripsi', 'nomor_seri', 'gudang'] as const;

export type TComponentModelWithImage = TComponentModelSelect & { imageUrl: string | null };
export type TComponentModelDetail = TComponentModelWithImage & { images: TGalleryImage[]; categoryName: string | null; unitsInStock: number };

/** Create input: the model columns plus an optional first unit. */
export type TComponentModelCreateInput = TComponentModelCreateData & {
	serialNumber?: string;
	storageWarehouseId?: string;
	binId?: string | null;
};

/**
 * Component models (`inventory.component_models`, ADR-0036, BE-9-1).
 *
 * @remarks
 * The component catalog: `CMP-` code, gallery, create with a first unit,
 * archive guard on live units, and the per-catalog import (one row per unit).
 */
@injectable()
export class ComponentModelService {
	private readonly gallery: ImageGallery;

	constructor(
		@inject(COMPONENT_MODEL_REPOSITORY_TOKEN)
		private readonly models: IComponentModelRepository,
		@inject(COMPONENT_UNIT_SERVICE_TOKEN)
		private readonly units: Pick<ComponentUnitService, 'assertNewUnit' | 'createUnit' | 'countLive' | 'countInStock'>,
		@inject(INVENTORY_NUMBERING_SERVICE_TOKEN)
		private readonly numbering: Pick<InventoryNumberingService, 'next'>,
		@inject(COMPONENT_MODEL_IMAGE_REPOSITORY_TOKEN)
		images: IGalleryImageRepository,
		@inject(OBJECT_STORAGE_TOKEN)
		private readonly storage: IObjectStorage,
		private readonly audit: AuditWriter,
		@inject(EXPORTED_WAREHOUSE_SERVICE_TOKEN)
		private readonly warehouses?: Pick<ExportedWarehouseService, 'warehousesByCode'>,
		@inject(TRANSACTION_RUNNER_TOKEN)
		private readonly transactions?: ITransactionRunner,
	) {
		this.gallery = new ImageGallery(images, storage, 'inventory/components', async (id, key) => {
			await this.models.update(id, { imageObjectKey: key });
		});
	}

	urlFor(objectKey: string | null): string | null {
		return documentImageUrl(this.storage, objectKey);
	}

	async paginate(query: TCatalogListQuery): Promise<TPaginationResult<TComponentModelListRow>> {
		const page = await this.models.paginate(query);
		return { ...page, data: page.data.map((row) => ({ ...row, imageUrl: this.urlFor(row.imageObjectKey) })) };
	}

	ranges(): Promise<TCatalogRanges> {
		return this.models.ranges();
	}

	/** @throws {ComponentModelNotFoundError} When absent or archived */
	async getModel(id: string): Promise<TComponentModelSelect> {
		const model = await this.models.findById(id);
		if (!model) throw new ComponentModelNotFoundError();
		return model;
	}

	/** One model with cover, gallery, category name and units in stock. */
	async getDetail(id: string): Promise<TComponentModelDetail> {
		const model = await this.getModel(id);
		const [images, categories, unitsInStock] = await Promise.all([
			this.gallery.list(id),
			this.models.categoryNames(model.categoryId ? [model.categoryId] : []),
			this.units.countInStock(id),
		]);
		return {
			...model,
			imageUrl: this.urlFor(model.imageObjectKey),
			images,
			categoryName: model.categoryId ? (categories.get(model.categoryId) ?? null) : null,
			unitsInStock,
		};
	}

	private async assertCategory(categoryId: string | null | undefined): Promise<void> {
		if (categoryId && !(await this.models.categoryUsable(categoryId))) {
			throw new InventoryRuleViolationError('The component category does not exist or is inactive');
		}
	}

	/**
	 * Creates a component model, and its first unit when `serialNumber` is sent.
	 *
	 * @throws {CatalogSkuTakenError} When the SKU is used in this catalog and scope
	 * @throws {InventoryRuleViolationError} When the category, warehouse or bin is unusable
	 * @throws {SerialNumberTakenError} When a live component unit uses the serial number
	 */
	async create(
		input: TComponentModelCreateInput,
		actor: TAuditActor = SYSTEM_AUDIT_ACTOR,
	): Promise<TComponentModelSelect & { firstUnit: TComponentUnitSelect | null }> {
		const { serialNumber, storageWarehouseId, binId, ...data } = input;
		await this.assertCategory(data.categoryId);
		if (await this.models.findBySku(data.organizationId ?? null, data.sku)) throw new CatalogSkuTakenError();
		let firstUnit: TNewComponentUnitInput | null = null;
		if (serialNumber) {
			if (!storageWarehouseId) throw new InventoryRuleViolationError('The first unit needs a storage warehouse');
			firstUnit = { serialNumber, storageWarehouseId, binId: binId ?? null };
			await this.units.assertNewUnit(firstUnit);
		} else if (storageWarehouseId || binId) {
			throw new InventoryRuleViolationError('A storage warehouse is only sent with the serial number of a first unit');
		}
		const { model, unit } = await inTransaction(this.transactions, async (tx) => {
			const model = await this.models.create(data, await this.numbering.next(COMPONENT_CODE_TYPE, tx, new Date(), data.organizationId), tx);
			const unit = firstUnit ? await this.units.createUnit(model, firstUnit, tx) : null;
			return { model, unit };
		});
		await this.audit.record({
			actor,
			action: 'item.created',
			targetType: 'item',
			targetId: model.id,
			organizationId: model.organizationId,
			meta: { code: model.code, sku: model.sku, name: model.name, firstUnitId: unit?.id ?? null },
		});
		return { ...model, firstUnit: unit };
	}

	async update(id: string, data: TComponentModelUpdateData, actor: TAuditActor = SYSTEM_AUDIT_ACTOR): Promise<TComponentModelSelect> {
		const current = await this.getModel(id);
		if (data.categoryId && data.categoryId !== current.categoryId) await this.assertCategory(data.categoryId);
		const updated = await this.models.update(id, data);
		if (!updated) throw new ComponentModelNotFoundError();
		await this.audit.record({
			actor,
			action: 'item.updated',
			targetType: 'item',
			targetId: id,
			organizationId: updated.organizationId,
			meta: AuditWriter.snapshot(
				{ name: current.name, purchasePrice: current.purchasePrice, sellingPrice: current.sellingPrice },
				{ name: updated.name, purchasePrice: updated.purchasePrice, sellingPrice: updated.sellingPrice },
			),
		});
		return updated;
	}

	/** @throws {CatalogHasUnitsError} While live units reference the model */
	async archive(id: string, actor: TAuditActor = SYSTEM_AUDIT_ACTOR): Promise<TComponentModelSelect> {
		await this.getModel(id);
		const units = await this.units.countLive(id);
		if (units > 0) throw new CatalogHasUnitsError(units);
		const archived = await this.models.archive(id);
		if (!archived) throw new ComponentModelNotFoundError();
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

	// --- gallery -----------------------------------------------------------

	async listImages(id: string): Promise<TGalleryImage[]> {
		await this.getModel(id);
		return this.gallery.list(id);
	}

	async addImage(id: string, file: File, caption: string | null): Promise<TGalleryImage> {
		await this.getModel(id);
		return this.gallery.add(id, file, caption);
	}

	async updateImageCaption(id: string, imageId: string, caption: string | null): Promise<TGalleryImage> {
		await this.getModel(id);
		return this.gallery.updateCaption(id, imageId, caption);
	}

	async removeImage(id: string, imageId: string): Promise<void> {
		await this.getModel(id);
		await this.gallery.remove(id, imageId);
	}

	async reorderImages(id: string, imageIds: string[]): Promise<TGalleryImage[]> {
		await this.getModel(id);
		return this.gallery.reorder(id, imageIds);
	}

	// --- import ------------------------------------------------------------

	componentTemplate(): Promise<Uint8Array> {
		return templateWorkbook('Komponen', [...COMPONENT_IMPORT_COLUMNS], [
			['PSU-12V', 'Power Supply 12V 5A', 'pcs', 'Entragate', '350000', '250000', '12', '', 'PSU-0001', 'GDG-UTAMA'],
			['PSU-12V', '', '', '', '', '', '', '', 'PSU-0002', 'GDG-UTAMA'],
		]);
	}

	/**
	 * Imports component models and their opening units (BE-9-1): all rows or none, one row per unit.
	 */
	async importComponents(organizationId: string | null, actor: TAuditActor, file: unknown): Promise<TImportResult> {
		const rows = await readRows(assertImportFile(file));
		if (rows.length === 0) throw new ImportFileError('empty');
		if (rows.length > MAX_IMPORT_ROWS) throw new ImportFileError('tooMany');
		const errors: TRowError[] = [];
		const models = new Map<string, { row: number; data: TComponentModelCreateData; units: TNewComponentUnitInput[] }>();
		const serials = new Set<string>();
		const warehouses = this.warehouses
			? await this.warehouses.warehousesByCode()
			: new Map<string, { id: string; isActive: boolean }>();
		for (const { row, cells: raw } of rows) {
			const cells = cellsOf(COMPONENT_IMPORT_COLUMNS, raw);
			const before = errors.length;
			const sku = cells.sku.trim();
			let model = models.get(sku.toLowerCase());
			if (!model) {
				const sellingPrice = rupiahMinor(cells.harga_jual);
				const purchasePrice = rupiahMinor(cells.harga_beli);
				if (sellingPrice === null) errors.push({ row, code: 'amountInvalid', value: cells.harga_jual });
				if (purchasePrice === null) errors.push({ row, code: 'amountInvalid', value: cells.harga_beli });
				const parsed = createComponentModelSchema.safeParse({
					sku,
					name: cells.nama,
					unitLabel: cells.satuan === '' ? undefined : cells.satuan.toLowerCase(),
					brand: cells.merek || null,
					sellingPrice: sellingPrice ?? 0,
					purchasePrice: purchasePrice ?? 0,
					warrantyMonths: cells.garansi_bulan === '' ? null : cells.garansi_bulan,
					description: cells.deskripsi || null,
				});
				if (!parsed.success) {
					errors.push(
						...rowIssues(
							row,
							parsed.error,
							{ sku: cells.sku, name: cells.nama, unitLabel: cells.satuan, warrantyMonths: cells.garansi_bulan },
							{ sku: 'skuInvalid', name: 'nameInvalid', unitLabel: 'unitInvalid', warrantyMonths: 'warrantyInvalid' },
						),
					);
					continue;
				}
				if (errors.length > before) continue;
				const { serialNumber: _s, storageWarehouseId: _w, binId: _b, ...data } = parsed.data;
				model = { row, data: { ...data, organizationId } as TComponentModelCreateData, units: [] };
				models.set(sku.toLowerCase(), model);
			}
			const serial = cells.nomor_seri.trim();
			if (serial === '') continue;
			const warehouse = warehouses.get(cells.gudang.trim().toUpperCase());
			if (!warehouse || !warehouse.isActive) errors.push({ row, code: 'warehouseUnknown', value: cells.gudang });
			else if (serials.has(serial.toLowerCase())) errors.push({ row, code: 'duplicate', value: serial });
			else {
				serials.add(serial.toLowerCase());
				model.units.push({ serialNumber: serial, storageWarehouseId: warehouse.id });
			}
		}
		for (const { row, data, units } of models.values()) {
			if (await this.models.findBySku(organizationId, data.sku)) errors.push({ row, code: 'skuTaken', value: data.sku });
			for (const unit of units) {
				try {
					await this.units.assertNewUnit(unit);
				} catch (error) {
					if (!(error instanceof SerialNumberTakenError)) throw error;
					errors.push({ row, code: 'serialTaken', value: unit.serialNumber });
				}
			}
		}
		if (errors.length > 0) return { imported: 0, errors: errors.sort((a, b) => a.row - b.row) };
		const created = await inTransaction(this.transactions, async (tx) => {
			const out: TComponentModelSelect[] = [];
			for (const { data, units } of models.values()) {
				const model = await this.models.create(data, await this.numbering.next(COMPONENT_CODE_TYPE, tx, new Date(), organizationId), tx);
				for (const unit of units) await this.units.createUnit(model, unit, tx);
				out.push(model);
			}
			return out;
		});
		for (const model of created) {
			await this.audit.record({
				actor,
				action: 'item.created',
				targetType: 'item',
				targetId: model.id,
				organizationId: model.organizationId,
				meta: { code: model.code, sku: model.sku, name: model.name, source: 'import' },
			});
		}
		return { imported: created.length, errors: [] };
	}
}
