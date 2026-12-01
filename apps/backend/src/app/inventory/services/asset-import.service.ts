import { ITEM_CONDITIONS, ITEM_KINDS } from '@drizzle/schemas/inventory.schema';
import { type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { AuditWriter } from '@shared/audit';
import { assertImportFile, cellsOf, readRows, type TImportResult, type TRowError, templateWorkbook } from '@shared/import';
import { inject, injectable } from 'tsyringe';
import { INVENTORY_NUMBERING_SERVICE_TOKEN, ITEM_CATEGORY_REPOSITORY_TOKEN, ITEM_REPOSITORY_TOKEN } from '../constants/di';
import type { IItemCategoryRepository } from '../contracts/item-category.repository.interface';
import type { IItemRepository } from '../contracts/item.repository.interface';
import type { InventoryNumberingService } from './inventory-numbering.service';
import type { TItemActor } from './item.service';

const COLUMNS = [
	'name',
	'categoryCode',
	'kind',
	'serialNumber',
	'acquisitionDate',
	'acquisitionCost',
	'salvageValue',
	'usefulLifeMonths',
	'condition',
	'location',
	'description',
] as const;

/** Kind codes, with the Indonesian words people type. */
const KIND_WORDS: Record<string, string> = {
	equipment: 'equipment',
	peralatan: 'equipment',
	vehicle: 'vehicle',
	kendaraan: 'vehicle',
	tool: 'tool',
	alat: 'tool',
	furniture: 'furniture',
	perabot: 'furniture',
	it: 'it',
	komputer: 'it',
	intangible: 'intangible',
	'tak berwujud': 'intangible',
};
const CONDITION_WORDS: Record<string, string> = {
	new: 'new',
	baru: 'new',
	good: 'good',
	baik: 'good',
	fair: 'fair',
	cukup: 'fair',
	poor: 'poor',
	kurang: 'poor',
	damaged: 'damaged',
	rusak: 'damaged',
};

const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

/** `25.000.000` / `25000000,50` / `Rp 25.000.000` / empty (0) → sen. */
function rupiahOrZero(value: string): number | null {
	if (value.trim() === '') return 0;
	const normalized = value.replace(/rp/gi, '').replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
	if (!/^\d{1,13}(\.\d{1,2})?$/.test(normalized)) return null;
	return Math.round(Number(normalized) * 100);
}

/**
 * The asset register from an `.xlsx`/`.csv` template (PH-IMPOR, NM-2), all
 * rows or none, every row checked.
 *
 * @remarks
 * Only the register is written (Dafrin 2026-12-01): an asset with an
 * acquisition cost is capitalized by the monthly depreciation run (M06-14),
 * so the import posts no journal. Codes come from the `AST-` numbering like
 * an asset registered by hand, and each asset is audited `asset.created`.
 */
@injectable()
export class AssetImportService {
	constructor(
		@inject(ITEM_REPOSITORY_TOKEN) private readonly items: Pick<IItemRepository, 'serialsTaken' | 'create'>,
		@inject(ITEM_CATEGORY_REPOSITORY_TOKEN) private readonly categories: Pick<IItemCategoryRepository, 'findByCode'>,
		@inject(INVENTORY_NUMBERING_SERVICE_TOKEN) private readonly numbering: Pick<InventoryNumberingService, 'next'>,
		@inject(TRANSACTION_RUNNER_TOKEN) private readonly transactions: ITransactionRunner,
		private readonly audit: AuditWriter,
	) {}

	template(): Promise<Uint8Array> {
		return templateWorkbook(
			'Aset',
			[
				'nama',
				'kode_kategori',
				'jenis',
				'nomor_seri',
				'tanggal_perolehan',
				'harga_perolehan',
				'nilai_sisa',
				'umur_manfaat_bulan',
				'kondisi',
				'lokasi',
				'keterangan',
			],
			[['Laptop teknisi', 'IT', 'komputer', 'SN-LTP-0001', '2026-01-15', '15.000.000', '1.000.000', '48', 'baik', 'Kantor pusat', '']],
		);
	}

	async import(ctx: { organizationId: string; actor: TItemActor }, file: unknown): Promise<TImportResult> {
		const rows = await readRows(assertImportFile(file));
		const serialCells = rows.map(({ cells }) => cellsOf(COLUMNS, cells).serialNumber).filter((serial) => serial !== '');
		const taken = new Set((await this.items.serialsTaken(ctx.organizationId, serialCells)).map((serial) => serial.toUpperCase()));
		const categoryIds = new Map<string, string | null>();
		const seenSerials = new Set<string>();
		const errors: TRowError[] = [];
		const parsed: Array<Record<string, unknown>> = [];
		for (const { row, cells: raw } of rows) {
			const cells = cellsOf(COLUMNS, raw);
			const before = errors.length;
			const kind = cells.kind === '' ? 'equipment' : KIND_WORDS[cells.kind.toLowerCase()];
			const condition = cells.condition === '' ? 'good' : CONDITION_WORDS[cells.condition.toLowerCase()];
			const cost = rupiahOrZero(cells.acquisitionCost);
			const salvage = rupiahOrZero(cells.salvageValue);
			const life = cells.usefulLifeMonths === '' ? null : Number(cells.usefulLifeMonths);
			let categoryId: string | null = null;
			if (cells.categoryCode !== '') {
				const key = cells.categoryCode.toUpperCase();
				if (!categoryIds.has(key)) {
					categoryIds.set(key, (await this.categories.findByCode(ctx.organizationId, cells.categoryCode))?.id ?? null);
				}
				categoryId = categoryIds.get(key) ?? null;
				if (!categoryId) errors.push({ row, code: 'categoryUnknown', value: cells.categoryCode });
			}
			if (cells.name === '' || cells.name.length > 200) errors.push({ row, code: 'nameInvalid', value: cells.name });
			if (!kind || !(ITEM_KINDS as readonly string[]).includes(kind)) errors.push({ row, code: 'kindInvalid', value: cells.kind });
			const serialKey = cells.serialNumber.toUpperCase();
			if (serialKey !== '' && (taken.has(serialKey) || seenSerials.has(serialKey))) {
				errors.push({ row, code: 'serialTaken', value: cells.serialNumber });
			}
			if (serialKey !== '') seenSerials.add(serialKey);
			if (cells.acquisitionDate !== '' && !isDate(cells.acquisitionDate)) {
				errors.push({ row, code: 'dateInvalid', value: cells.acquisitionDate });
			}
			if (cost === null || salvage === null || (cost !== null && salvage !== null && salvage > cost)) {
				errors.push({ row, code: 'amountInvalid', value: `${cells.acquisitionCost} / ${cells.salvageValue}` });
			}
			if (life !== null && (!Number.isInteger(life) || life <= 0 || life > 600)) {
				errors.push({ row, code: 'usefulLifeInvalid', value: cells.usefulLifeMonths });
			}
			if (!condition || !(ITEM_CONDITIONS as readonly string[]).includes(condition)) {
				errors.push({ row, code: 'conditionInvalid', value: cells.condition });
			}
			if (errors.length > before) continue;
			parsed.push({
				organizationId: ctx.organizationId,
				name: cells.name,
				description: cells.description === '' ? null : cells.description,
				itemCategoryId: categoryId,
				itemKind: kind,
				serialNumber: cells.serialNumber === '' ? null : cells.serialNumber,
				acquisitionDate: cells.acquisitionDate === '' ? null : cells.acquisitionDate,
				acquisitionCost: cost ?? 0,
				salvageValue: salvage ?? 0,
				currencyCode: 'IDR',
				usefulLifeMonths: life,
				depreciationMethod: 'straight_line',
				condition,
				locationDescription: cells.location === '' ? null : cells.location,
			});
		}
		if (rows.length === 0) errors.push({ row: 1, code: 'valueInvalid', value: '' });
		if (errors.length > 0) return { imported: 0, errors };

		const created = await this.transactions.run(async (tx) => {
			const out = [];
			for (const row of parsed) {
				const code = await this.numbering.next('asset', tx);
				out.push(
					await this.items.create(
						{
							...row,
							code,
							createdAt: new Date(),
							status: 'ready',
							accumulatedDepreciation: 0,
							bookValue: (row.acquisitionCost as number) ?? 0,
						} as never,
						tx,
					),
				);
			}
			return out;
		});
		// Same trail as an asset registered by hand (fire-and-forget).
		for (const asset of created) {
			await this.audit.record({
				actor: ctx.actor,
				action: 'asset.created',
				targetType: 'asset',
				targetId: asset.id,
				organizationId: ctx.organizationId,
				meta: { code: asset.code, name: asset.name, itemKind: asset.itemKind, acquisitionCost: asset.acquisitionCost, source: 'import' },
			});
		}
		return { imported: created.length, errors: [] };
	}
}
