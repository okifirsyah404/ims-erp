import { assertImportFile, cellsOf, ImportFileError, MAX_IMPORT_ROWS, readRows, rowIssues, templateWorkbook, type TImportResult, type TRowError } from '@shared/import';
import { createProductSchema } from '../contracts/product.contract';
import { inject, injectable } from 'tsyringe';
import { inTransaction, type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { AuditWriter, SYSTEM_AUDIT_ACTOR, type TAuditActor } from '@shared/audit';
import type { ProductNumberingService } from './product-numbering.service';
import type { TPaginationResult } from '@ims-erp/common';
import type { ProductKind, TProductSelect } from '@drizzle/schemas/product.schema';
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
} from '../constants/di';
import type { ExportedProductService } from './exported-product.service';
import {
	ProductHasSerialsError,
	ProductNotFoundError,
	ProductRuleViolationError,
} from '../errors/product.errors';

/**
 * Code type each product kind is numbered with (ERP-0043).
 *
 * @remarks
 * One series per kind, so a product can never consume a material number.
 * `productKind` arrives as a plain `text` value from the schema insert type, so
 * {@link productCodeType} narrows it instead of indexing this map directly.
 */
const PRODUCT_CODE_TYPES = {
	product: 'item_product',
	material: 'item_material',
	component: 'item_component',
} as const satisfies Record<ProductKind, string>;

/** Narrows a stored `product_kind` to its code type. */
function productCodeType(kind: string) {
	const codeType = PRODUCT_CODE_TYPES[kind as ProductKind];
	if (!codeType) {
		throw new ProductRuleViolationError(`Unknown product kind: ${kind}`);
	}
	return codeType;
}

/**
 * Application service for the product (SKU) master.
 *
 * @remarks
 * Owns the cross-field rules the schema cannot express and mints the product
 * code. The serial units live in `inventory`'s `SerialUnitService` (ADR-0026),
 * and the shared checks other callers also need (SKU free, category usable,
 * unit count) are read through the module's own export facade, so the rules
 * live in one place and the composition stays a single wiring point.
 */
/** L-12-D: columns of the product import template, in order. */
export const PRODUCT_IMPORT_COLUMNS = ['sku', 'nama', 'jenis', 'satuan', 'merek', 'harga_jual', 'harga_beli', 'stok_dilacak', 'berserial', 'garansi_bulan', 'deskripsi'] as const;

/** The product kind words a sheet may use (Indonesian or the stored value). */
const PRODUCT_KIND_WORDS: Record<string, string> = { '': 'product', barang: 'product', produk: 'product', product: 'product', komponen: 'component', component: 'component', material: 'material', bahan: 'material' };

/** `ya`/`tidak` (or yes/no, 1/0); empty = the default; anything else `null`. */
function yesNo(value: string, fallback: boolean): boolean | null {
	const word = value.trim().toLowerCase();
	if (word === '') return fallback;
	if (['ya', 'y', 'yes', '1', 'true'].includes(word)) return true;
	if (['tidak', 't', 'no', 'n', '0', 'false'].includes(word)) return false;
	return null;
}

/** Whole or decimal rupiah as typed (`1.500.000`, `1500000,50`) → minor units; empty = 0; invalid `null`. */
function rupiahMinor(value: string): number | null {
	if (value.trim() === '') return 0;
	const normalized = value.replace(/[Rp\s]/gi, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
	if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
	return Math.round(Number(normalized) * 100);
}

@injectable()
export class ProductService {
	constructor(
		@inject(PRODUCT_REPOSITORY_TOKEN)
		private readonly products: IProductRepository,
		/** The module's export facade: shared checks + the unit count. */
		@inject(EXPORTED_PRODUCT_SERVICE_TOKEN)
		private readonly exported: Pick<
			ExportedProductService,
			'assertSkuFree' | 'assertCategoryUsable' | 'countUnits'
		>,
		/** Fire-and-forget audit writer (hardening plan D3). */
		private readonly audit: AuditWriter,
		/** ERP-0043: product codes are allocated, never typed. */
		@inject(PRODUCT_NUMBERING_SERVICE_TOKEN)
		private readonly numbering: Pick<ProductNumberingService, 'next'>,
		/** P7-5: document number + write in one transaction; optional for unit tests built by hand. */
		@inject(TRANSACTION_RUNNER_TOKEN)
		private readonly transactions?: ITransactionRunner,
	) {}

	/** Fetches one filtered page of products. */
	paginate(
		request: TProductPaginationRequest,
	): Promise<TPaginationResult<TProductListRow>> {
		return this.products.paginate(request);
	}

	/** Slider bounds (highest price, highest stock) for the list filters of a kind. */
	ranges(productKind?: ProductKind): Promise<TProductRanges> {
		return this.products.ranges(productKind);
	}

	/**
	 * Fetches one product.
	 *
	 * @throws {ProductNotFoundError} When the product is absent or archived
	 */
	async getProduct(id: string): Promise<TProductSelect> {
		const product = await this.products.findById(id);
		if (!product) throw new ProductNotFoundError();
		return product;
	}

	/**
	 * Active products among `ids`, for modules putting products on new
	 * documents (sales quotations). Missing, archived and inactive products are
	 * skipped; the caller reports which ones it did not get back.
	 */
	getActiveProducts(ids: string[]): Promise<TProductSelect[]> {
		return this.products.findActiveByIds([...new Set(ids)]);
	}

	/**
	 * Creates a product.
	 *
	 * @remarks
	 * ERP-0043: the product `code` is allocated by the numbering authority per
	 * kind (`PRD-`/`MAT-`/`CMP-`; ADR-0026 adds the `{COMPANY}` token); the
	 * client never sends it. `sku` and `serialNumber` stay user-typed, and the
	 * code is immutable afterwards.
	 *
	 * @throws {ProductRuleViolationError} When the kind/data combination is
	 * impossible (e.g. a serialized product that is not stock-tracked)
	 * @throws {ProductSkuTakenError} When the SKU is already used for this tenant
	 */
	async createProduct(
		data: TProductCreateData,
		actor: TAuditActor = SYSTEM_AUDIT_ACTOR,
	): Promise<TProductSelect> {
		this.assertProductShape(data);
		if (data.productCategoryId) {
			await this.exported.assertCategoryUsable(data.productCategoryId);
		}
		await this.exported.assertSkuFree(data.organizationId ?? null, data.sku);

		// P7-5 (T-1): the number is taken in the insert's transaction (no gap).
		const product = await inTransaction(this.transactions, async (tx) =>
			this.products.create(data, await this.numbering.next(productCodeType(data.productKind), tx), tx),
		);
		await this.audit.record({
			actor,
			action: 'item.created',
			targetType: 'item',
			targetId: product.id,
			organizationId: product.organizationId,
			meta: {
				code: product.code,
				sku: product.sku,
				name: product.name,
				productKind: product.productKind,
			},
		});
		return product;
	}

	/**
	 * Updates a product.
	 *
	 * @remarks
	 * `sku` and `product_kind` are deliberately not updatable: both are load
	 * bearing for uniqueness and for the unit status matrix, and changing
	 * either would silently invalidate existing units.
	 *
	 * @throws {ProductNotFoundError} When the product is absent or archived
	 * @throws {ProductRuleViolationError} When the result would be impossible
	 */
	async updateProduct(
		id: string,
		data: TProductUpdateData,
		actor: TAuditActor = SYSTEM_AUDIT_ACTOR,
	): Promise<TProductSelect> {
		const current = await this.getProduct(id);
		// A newly chosen category must exist and be active; a product may keep
		// the (now inactive) category it already has.
		if (
			data.productCategoryId &&
			data.productCategoryId !== current.productCategoryId
		) {
			await this.exported.assertCategoryUsable(data.productCategoryId);
		}

		if (Object.keys(data).length > 0) {
			this.assertProductShape({ ...current, ...data } as TProductCreateData);
		}

		// Units only exist for a serialized product; flipping the flag while any
		// are live would leave them orphaned (or leave stock with no units).
		if (data.isSerialized !== undefined && data.isSerialized !== current.isSerialized) {
			const units = await this.exported.countUnits(id);
			if (units > 0) {
				throw new ProductRuleViolationError(
					'Serialization cannot be changed while the product still has units',
				);
			}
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
				{
					name: current.name,
					purchasePrice: current.purchasePrice,
					sellingPrice: current.sellingPrice,
					description: current.description,
				},
				{
					name: updated.name,
					purchasePrice: updated.purchasePrice,
					sellingPrice: updated.sellingPrice,
					description: updated.description,
				},
			),
		});
		return updated;
	}

	/**
	 * Archives a product.
	 *
	 * @throws {ProductNotFoundError} When the product is absent or archived
	 * @throws {ProductHasSerialsError} When live units still reference it
	 */
	async archiveProduct(
		id: string,
		actor: TAuditActor = SYSTEM_AUDIT_ACTOR,
	): Promise<TProductSelect> {
		await this.getProduct(id);

		const units = await this.exported.countUnits(id);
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

	/**
	 * Enforces the product shape rules.
	 *
	 * @throws {ProductRuleViolationError} When the shape is impossible
	 */
	/** The product import template (L-12-D): headers and one example row. */
	productTemplate(): Promise<Uint8Array> {
		return templateWorkbook('Barang', [...PRODUCT_IMPORT_COLUMNS], [
			['KTR-001', 'Kontroler Akses Pintu', 'barang', 'unit', 'Entragate', '2500000', '1800000', 'ya', 'tidak', '12', ''],
		]);
	}

	/**
	 * Imports products from a filled template (L-12-D, NM-1): all rows or
	 * none. Codes come from the numbering authority per kind; prices are typed
	 * in rupiah. Opening stock is imported separately as a draft stock
	 * adjustment (inventory), so it still needs the owner's approval.
	 */
	async importProducts(organizationId: string | null, actor: TAuditActor, file: unknown): Promise<TImportResult> {
		const rows = await readRows(assertImportFile(file));
		if (rows.length === 0) throw new ImportFileError('empty');
		if (rows.length > MAX_IMPORT_ROWS) throw new ImportFileError('tooMany');
		const errors: TRowError[] = [];
		const valid: { row: number; data: TProductCreateData }[] = [];
		const seenSku = new Set<string>();
		for (const { row, cells: raw } of rows) {
			const cells = cellsOf(PRODUCT_IMPORT_COLUMNS, raw);
			const before = errors.length;
			const sellingPrice = rupiahMinor(cells.harga_jual);
			const purchasePrice = rupiahMinor(cells.harga_beli);
			const isStockTracked = yesNo(cells.stok_dilacak, true);
			const isSerialized = yesNo(cells.berserial, false);
			if (sellingPrice === null) errors.push({ row, code: 'amountInvalid', value: cells.harga_jual });
			if (purchasePrice === null) errors.push({ row, code: 'amountInvalid', value: cells.harga_beli });
			if (isStockTracked === null) errors.push({ row, code: 'yesNoInvalid', value: cells.stok_dilacak });
			if (isSerialized === null) errors.push({ row, code: 'yesNoInvalid', value: cells.berserial });
			const parsed = createProductSchema.safeParse({
				sku: cells.sku,
				name: cells.nama,
				productKind: PRODUCT_KIND_WORDS[cells.jenis.toLowerCase()] ?? cells.jenis,
				unitLabel: cells.satuan === '' ? undefined : cells.satuan.toLowerCase(),
				brand: cells.merek || null,
				sellingPrice: sellingPrice ?? 0,
				purchasePrice: purchasePrice ?? 0,
				isStockTracked: isStockTracked ?? true,
				isSerialized: isSerialized ?? false,
				warrantyMonths: cells.garansi_bulan === '' ? null : cells.garansi_bulan,
				description: cells.deskripsi || null,
			});
			if (!parsed.success) {
				errors.push(
					...rowIssues(
						row,
						parsed.error,
						{ sku: cells.sku, name: cells.nama, productKind: cells.jenis, unitLabel: cells.satuan, warrantyMonths: cells.garansi_bulan },
						{ sku: 'skuInvalid', name: 'nameInvalid', productKind: 'kindInvalid', unitLabel: 'unitInvalid', warrantyMonths: 'warrantyInvalid' },
					),
				);
				continue;
			}
			if (errors.length > before) continue;
			const data = { ...parsed.data, organizationId } as TProductCreateData;
			try {
				this.assertProductShape(data);
			} catch (error) {
				if (!(error instanceof ProductRuleViolationError)) throw error;
				errors.push({ row, code: 'serialNeedsStock', value: cells.berserial });
				continue;
			}
			const sku = data.sku.trim();
			if (seenSku.has(sku.toLowerCase())) errors.push({ row, code: 'duplicate', value: sku });
			seenSku.add(sku.toLowerCase());
			valid.push({ row, data: { ...data, sku } });
		}
		for (const { row, data } of valid) {
			if (await this.products.findBySku(organizationId, data.sku)) errors.push({ row, code: 'skuTaken', value: data.sku });
		}
		if (errors.length > 0) return { imported: 0, errors: errors.sort((a, b) => a.row - b.row) };
		const created = await inTransaction(this.transactions, async (tx) => {
			const rowsCreated: TProductSelect[] = [];
			for (const { data } of valid) {
				rowsCreated.push(await this.products.create(data, await this.numbering.next(productCodeType(data.productKind), tx), tx));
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
				meta: { code: product.code, sku: product.sku, name: product.name, productKind: product.productKind, source: 'import' },
			});
		}
		return { imported: created.length, errors: [] };
	}

	private assertProductShape(data: TProductCreateData): void {
		if (data.isSerialized && !data.isStockTracked) {
			throw new ProductRuleViolationError(
				'A serialized product must be stock-tracked',
			);
		}
	}
}
