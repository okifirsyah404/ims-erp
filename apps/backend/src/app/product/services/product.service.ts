import { assertImportFile, cellsOf, ImportFileError, MAX_IMPORT_ROWS, readRows, rowIssues, rupiahMinor, templateWorkbook, type TImportResult, type TRowError } from '@shared/import';
import { EXPORTED_WAREHOUSE_SERVICE_TOKEN } from '@app/warehouse/constants/di';
import type { ExportedWarehouseService } from '@app/warehouse/services/exported-warehouse.service';
import { createProductSchema } from '../contracts/product.contract';
import { inject, injectable } from 'tsyringe';
import { inTransaction, type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { AuditWriter, SYSTEM_AUDIT_ACTOR, type TAuditActor } from '@shared/audit';
import type { ProductNumberingService } from './product-numbering.service';
import type { TPaginationResult } from '@ims-erp/common';
import type { TProductModelSelect, TProductUnitSelect } from '@drizzle/schemas/product.schema';
import type {
	IProductRepository,
	TProductCreateData,
	TProductListRow,
	TProductPaginationRequest,
	TProductRanges,
	TProductUpdateData,
} from '../contracts/product.repository.interface';
import {
	EXPORTED_PRODUCT_SERVICE_TOKEN,
	PRODUCT_NUMBERING_SERVICE_TOKEN,
	PRODUCT_REPOSITORY_TOKEN,
	PRODUCT_UNIT_SERVICE_TOKEN,
} from '../constants/di';
import type { ExportedProductService } from './exported-product.service';
import type { ProductUnitService, TNewUnitInput } from './product-unit.service';
import {
	ProductHasSerialsError,
	ProductNotFoundError,
	ProductRuleViolationError,
	ProductSerialTakenError,
} from '../errors/product.errors';

/** The code series of a product model (ADR-0036: components and materials number in `inventory`). */
const PRODUCT_CODE_TYPE = 'item_product' as const;

/**
 * L-12-D / BE-9-1: columns of the product import template, in order. One row
 * per unit: rows sharing a SKU are one model (the first row's catalog cells
 * win) and each `nomor_seri` + `gudang` becomes a unit `in_stock`; a row
 * without a serial number creates only the model.
 */
export const PRODUCT_IMPORT_COLUMNS = ['sku', 'nama', 'satuan', 'merek', 'harga_jual', 'harga_beli', 'garansi_bulan', 'deskripsi', 'nomor_seri', 'gudang'] as const;

/** Create input: the model columns plus an optional first unit. */
export type TProductCreateInput = TProductCreateData & {
	serialNumber?: string;
	storageWarehouseId?: string;
	binId?: string | null;
};

/**
 * Application service for product models (`product.product_models`, ADR-0036).
 *
 * @remarks
 * Mints the `PRD-` code, applies the cross-field rules and creates a first
 * unit with the model when the client sends a serial number (BE-9-1). Units
 * themselves are {@link ProductUnitService}.
 */
@injectable()
export class ProductService {
	constructor(
		@inject(PRODUCT_REPOSITORY_TOKEN)
		private readonly products: IProductRepository,
		/** The module's export facade: shared checks. */
		@inject(EXPORTED_PRODUCT_SERVICE_TOKEN)
		private readonly exported: Pick<ExportedProductService, 'assertSkuFree' | 'assertCategoryUsable'>,
		/** Fire-and-forget audit writer (hardening plan D3). */
		private readonly audit: AuditWriter,
		/** ERP-0043: product codes are allocated, never typed. */
		@inject(PRODUCT_NUMBERING_SERVICE_TOKEN)
		private readonly numbering: Pick<ProductNumberingService, 'next'>,
		@inject(PRODUCT_UNIT_SERVICE_TOKEN)
		private readonly units: Pick<ProductUnitService, 'assertNewUnit' | 'createUnit' | 'countLive'>,
		@inject(EXPORTED_WAREHOUSE_SERVICE_TOKEN)
		private readonly warehouses?: Pick<ExportedWarehouseService, 'warehousesByCode'>,
		/** P7-5: number + write in one transaction; optional for unit tests built by hand. */
		@inject(TRANSACTION_RUNNER_TOKEN)
		private readonly transactions?: ITransactionRunner,
	) {}

	/** Fetches one filtered page of product models with `unitsInStock`. */
	paginate(request: TProductPaginationRequest): Promise<TPaginationResult<TProductListRow>> {
		return this.products.paginate(request);
	}

	/** Slider bounds (highest price, highest units in stock) for the list filters. */
	ranges(): Promise<TProductRanges> {
		return this.products.ranges();
	}

	/**
	 * Fetches one product model.
	 *
	 * @throws {ProductNotFoundError} When the model is absent or archived
	 */
	async getProduct(id: string): Promise<TProductModelSelect> {
		const product = await this.products.findById(id);
		if (!product) throw new ProductNotFoundError();
		return product;
	}

	/** Active product models among `ids`; missing, archived and inactive ones are skipped. */
	getActiveProducts(ids: string[]): Promise<TProductModelSelect[]> {
		return this.products.findActiveByIds([...new Set(ids)]);
	}

	/**
	 * Creates a product model, and its first unit when `serialNumber` is sent.
	 *
	 * @remarks
	 * BE-9-1 "create with a first unit": with a serial number the storage
	 * warehouse is required; the model, its `PRD-` code and the unit
	 * (`in_stock`, valued at `purchasePrice`) commit in one transaction. The
	 * opening receipt movement of that unit is posted once movements name units
	 * (phase I6).
	 *
	 * @throws {ProductRuleViolationError} When a serial number comes without a storage warehouse, or the warehouse/bin is unusable
	 * @throws {ProductSerialTakenError} When a live unit already uses the serial number
	 * @throws {ProductSkuTakenError} When the SKU is already used for this tenant
	 */
	async createProduct(
		input: TProductCreateInput,
		actor: TAuditActor = SYSTEM_AUDIT_ACTOR,
	): Promise<TProductModelSelect & { firstUnit: TProductUnitSelect | null }> {
		const { serialNumber, storageWarehouseId, binId, ...data } = input;
		if (data.productCategoryId) await this.exported.assertCategoryUsable(data.productCategoryId);
		await this.exported.assertSkuFree(data.organizationId ?? null, data.sku);
		const firstUnit = await this.firstUnitInput(serialNumber, storageWarehouseId, binId);

		// P7-5 (T-1): the number is taken in the insert's transaction (no gap).
		const { product, unit } = await inTransaction(this.transactions, async (tx) => {
			const product = await this.products.create(data, await this.numbering.next(PRODUCT_CODE_TYPE, tx), tx);
			const unit = firstUnit ? await this.units.createUnit(product, firstUnit, tx) : null;
			return { product, unit };
		});
		await this.audit.record({
			actor,
			action: 'item.created',
			targetType: 'item',
			targetId: product.id,
			organizationId: product.organizationId,
			meta: { code: product.code, sku: product.sku, name: product.name, productKind: 'product', firstUnitId: unit?.id ?? null },
		});
		return { ...product, firstUnit: unit };
	}

	/** Checks the optional first unit of a create; `null` when none was sent. */
	private async firstUnitInput(
		serialNumber: string | undefined,
		storageWarehouseId: string | undefined,
		binId: string | null | undefined,
	): Promise<TNewUnitInput | null> {
		if (!serialNumber) {
			if (storageWarehouseId || binId) {
				throw new ProductRuleViolationError('A storage warehouse is only sent with the serial number of a first unit');
			}
			return null;
		}
		if (!storageWarehouseId) throw new ProductRuleViolationError('The first unit needs a storage warehouse');
		const unit: TNewUnitInput = { serialNumber, storageWarehouseId, binId: binId ?? null };
		await this.units.assertNewUnit(unit);
		return unit;
	}

	/**
	 * Updates a product model.
	 *
	 * @throws {ProductNotFoundError} When the model is absent or archived
	 */
	async updateProduct(
		id: string,
		data: TProductUpdateData,
		actor: TAuditActor = SYSTEM_AUDIT_ACTOR,
	): Promise<TProductModelSelect> {
		const current = await this.getProduct(id);
		// A newly chosen category must exist and be active; a model may keep the (now inactive) one it has.
		if (data.productCategoryId && data.productCategoryId !== current.productCategoryId) {
			await this.exported.assertCategoryUsable(data.productCategoryId);
		}
		const updated = await this.products.update(id, data);
		if (!updated) throw new ProductNotFoundError();
		await this.audit.record({
			actor,
			action: 'item.updated',
			targetType: 'item',
			targetId: id,
			organizationId: updated.organizationId,
			meta: AuditWriter.snapshot(
				{ name: current.name, purchasePrice: current.purchasePrice, sellingPrice: current.sellingPrice, description: current.description },
				{ name: updated.name, purchasePrice: updated.purchasePrice, sellingPrice: updated.sellingPrice, description: updated.description },
			),
		});
		return updated;
	}

	/**
	 * Archives a product model.
	 *
	 * @throws {ProductNotFoundError} When the model is absent or archived
	 * @throws {ProductHasSerialsError} When live units still reference it
	 */
	async archiveProduct(id: string, actor: TAuditActor = SYSTEM_AUDIT_ACTOR): Promise<TProductModelSelect> {
		await this.getProduct(id);
		const units = await this.units.countLive(id);
		if (units > 0) throw new ProductHasSerialsError(units);
		const archived = await this.products.archive(id);
		if (!archived) throw new ProductNotFoundError();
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

	/** The product import template (L-12-D, BE-9-1): headers and two example rows (one model, two units). */
	productTemplate(): Promise<Uint8Array> {
		return templateWorkbook('Produk', [...PRODUCT_IMPORT_COLUMNS], [
			['KTR-001', 'Kontroler Akses Pintu', 'unit', 'Entragate', '2500000', '1800000', '12', '', 'SN-KTR-0001', 'GDG-UTAMA'],
			['KTR-001', '', '', '', '', '', '', '', 'SN-KTR-0002', 'GDG-UTAMA'],
		]);
	}

	/**
	 * Imports product models and their opening units (L-12-D, BE-9-1): all rows or none.
	 *
	 * @remarks
	 * One row per unit. The first row of a SKU carries the catalog cells; every
	 * row with `nomor_seri` adds a unit `in_stock` in the warehouse of `gudang`
	 * (by code), valued at the purchase price. Codes come from the `PRD-` series.
	 */
	async importProducts(organizationId: string | null, actor: TAuditActor, file: unknown): Promise<TImportResult> {
		const rows = await readRows(assertImportFile(file));
		if (rows.length === 0) throw new ImportFileError('empty');
		if (rows.length > MAX_IMPORT_ROWS) throw new ImportFileError('tooMany');
		const errors: TRowError[] = [];
		const models = new Map<string, { row: number; data: TProductCreateData; units: TNewUnitInput[] }>();
		const serials = new Set<string>();
		const warehouses = this.warehouses
			? await this.warehouses.warehousesByCode()
			: new Map<string, { id: string; isActive: boolean }>();
		for (const { row, cells: raw } of rows) {
			const cells = cellsOf(PRODUCT_IMPORT_COLUMNS, raw);
			const before = errors.length;
			const sku = cells.sku.trim();
			let model = models.get(sku.toLowerCase());
			if (!model) {
				const sellingPrice = rupiahMinor(cells.harga_jual);
				const purchasePrice = rupiahMinor(cells.harga_beli);
				if (sellingPrice === null) errors.push({ row, code: 'amountInvalid', value: cells.harga_jual });
				if (purchasePrice === null) errors.push({ row, code: 'amountInvalid', value: cells.harga_beli });
				const parsed = createProductSchema.safeParse({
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
				model = { row, data: { ...data, organizationId } as TProductCreateData, units: [] };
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
			if (await this.products.findBySku(organizationId, data.sku)) errors.push({ row, code: 'skuTaken', value: data.sku });
			for (const unit of units) {
				try {
					await this.units.assertNewUnit(unit);
				} catch (error) {
					if (!(error instanceof ProductSerialTakenError)) throw error;
					errors.push({ row, code: 'serialTaken', value: unit.serialNumber });
				}
			}
		}
		if (errors.length > 0) return { imported: 0, errors: errors.sort((a, b) => a.row - b.row) };
		const created = await inTransaction(this.transactions, async (tx) => {
			const rowsCreated: TProductModelSelect[] = [];
			for (const { data, units } of models.values()) {
				const product = await this.products.create(data, await this.numbering.next(PRODUCT_CODE_TYPE, tx), tx);
				for (const unit of units) await this.units.createUnit(product, unit, tx);
				rowsCreated.push(product);
			}
			return rowsCreated;
		});
		for (const product of created) {
			await this.audit.record({
				actor,
				action: 'item.created',
				targetType: 'item',
				targetId: product.id,
				organizationId: product.organizationId,
				meta: { code: product.code, sku: product.sku, name: product.name, productKind: 'product', source: 'import' },
			});
		}
		return { imported: created.length, errors: [] };
	}
}
