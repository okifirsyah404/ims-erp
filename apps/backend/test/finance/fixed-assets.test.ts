/**
 * Fixed assets in the GL (ERP-0145): depreciation arithmetic, fiscal groups,
 * capitalization, the monthly run and the disposal journal. M06-14: the run is
 * the only depreciation path, so every entry it writes carries a journal.
 * ERP-0241: a disposed book stays in the list as history and in the fiscal
 * report up to its disposal year, although inventory archived the item.
 */
import 'reflect-metadata';
import { describe, expect, test } from 'bun:test';
import { FixedAssetService, type TDepreciationRunSkip } from '../../src/app/finance/services/fixed-asset.service';
import { FixedAssetBookExistsError, FixedAssetItemError } from '../../src/app/finance/errors/fixed-asset.errors';
import { ItemNotFoundError } from '../../src/app/inventory/errors/item.errors';
import { fiscalDepreciation, monthlyDepreciation } from '../../src/app/finance/utils/depreciation';

const rp = (rupiah: number) => rupiah * 100;

describe('commercial depreciation', () => {
	const base = { cost: rp(12_000_000), salvage: 0, bookValue: rp(12_000_000), usefulLifeMonths: 12, monthsElapsed: 0 };
	test('straight line, double declining, salvage floor, last month takes the rest', () => {
		expect(monthlyDepreciation({ ...base, method: 'straight_line' })).toBe(rp(1_000_000));
		expect(monthlyDepreciation({ ...base, method: 'declining_balance' })).toBe(rp(2_000_000));
		expect(monthlyDepreciation({ ...base, method: 'straight_line', bookValue: rp(1_300_000), monthsElapsed: 11 })).toBe(rp(1_300_000));
		expect(monthlyDepreciation({ ...base, method: 'straight_line', salvage: rp(11_500_000) })).toBe(rp(41_666));
		expect(monthlyDepreciation({ ...base, method: 'none' })).toBe(0);
	});
});

describe('fiscal depreciation (UU PPh Pasal 11)', () => {
	const cost = rp(100_000_000);
	test('kelompok 2 from April: first year pro-rated by months', () => {
		expect(fiscalDepreciation({ cost, capitalizedOn: '2026-04-15', group: 'kelompok_2', method: 'straight_line', year: 2026 })).toEqual({
			method: 'straight_line',
			accumulatedBefore: 0,
			yearAmount: rp(9_375_000),
		});
		expect(fiscalDepreciation({ cost, capitalizedOn: '2026-04-15', group: 'kelompok_2', method: 'declining_balance', year: 2027 })).toEqual({
			method: 'declining_balance',
			accumulatedBefore: rp(18_750_000),
			yearAmount: rp(20_312_500),
		});
	});

	test('the last year of the useful life takes the remaining book value', () => {
		expect(fiscalDepreciation({ cost, capitalizedOn: '2026-01-10', group: 'kelompok_1', method: 'declining_balance', year: 2029 }).yearAmount).toBe(rp(12_500_000));
		expect(fiscalDepreciation({ cost, capitalizedOn: '2026-07-01', group: 'kelompok_1', method: 'straight_line', year: 2030 })).toEqual({
			method: 'straight_line',
			accumulatedBefore: rp(87_500_000),
			yearAmount: rp(12_500_000),
		});
		expect(fiscalDepreciation({ cost, capitalizedOn: '2026-07-01', group: 'kelompok_1', method: 'straight_line', year: 2031 }).yearAmount).toBe(0);
	});

	test('buildings are straight line even when declining balance is asked', () => {
		expect(fiscalDepreciation({ cost, capitalizedOn: '2026-01-01', group: 'bangunan_permanen', method: 'declining_balance', year: 2026 })).toEqual({
			method: 'straight_line',
			accumulatedBefore: 0,
			yearAmount: rp(5_000_000),
		});
	});
});

describe('FixedAssetService', () => {
	const asset = (patch: Record<string, any>): Record<string, any> => ({
		organizationId: 'org-1',
		itemKind: 'equipment',
		status: 'ready',
		salvageValue: 0,
		accumulatedDepreciation: 0,
		usefulLifeMonths: null,
		depreciationMethod: 'straight_line',
		depreciationStartedOn: null,
		acquisitionDate: null,
		categoryDefaultUsefulLifeMonths: null,
		categoryDefaultDepreciationMethod: null,
		...patch,
	});
	function harness(extra: Array<Record<string, any>> = []) {
		const items = new Map<string, Record<string, any>>(
			[
				asset({ id: 'item-1', code: 'AST-1', name: 'Mobil operasional', itemKind: 'vehicle', acquisitionCost: rp(120_000_000), bookValue: rp(120_000_000), usefulLifeMonths: 96 }),
				asset({ id: 'item-2', code: 'AST-2', name: 'Tanpa harga', acquisitionCost: 0, bookValue: 0 }),
				...extra,
			].map((item) => [item.id, item]),
		);
		const books: Array<Record<string, any>> = [];
		const entries: Array<Record<string, any>> = [];
		const applied: string[] = [];
		const posted: Array<{ lines: Array<Record<string, any>>; idempotencyKey: string; sourceModule: string; sourceType: string; entryDate: string }> = [];
		const service = new FixedAssetService(
			{
				list: async () => books as never,
				findByItem: async (_o: string, itemId: string) => (books.find((b) => b.itemId === itemId) ?? null) as never,
				insert: async (row: Record<string, unknown>) => {
					const created = { ...row, id: `book-${books.length + 1}` };
					books.push(created);
					return created as never;
				},
				update: async (_o: string, id: string, patch: Record<string, unknown>) => Object.assign(books.find((b) => b.id === id)!, patch) as never,
			},
			{
				findPeriod: async (itemId: string, y: number, m: number) => (entries.find((e) => e.itemId === itemId && e.periodYear === y && e.periodMonth === m) ?? null) as never,
				create: async (row: Record<string, unknown>) => {
					entries.push({ ...row, id: `dep-${entries.length + 1}` });
					return row as never;
				},
				listForItem: async (itemId: string) => entries.filter((e) => e.itemId === itemId) as never,
				setJournalEntry: async (id: string, journalEntryId: string) => {
					const entry = entries.find((e) => e.id === id)!;
					entry.journalEntryId ??= journalEntryId;
				},
			},
			{
				// ItemService.getItem refuses an archived item; the history read does not.
				getItem: async (id: string) => {
					const item = items.get(id);
					if (!item || item.deletedAt) throw new ItemNotFoundError();
					return item as never;
				},
				getItemIncludingArchived: async (id: string) => items.get(id) as never,
				// The repository filter: cost above zero, not disposed or lost, by code.
				listDepreciable: async () =>
					[...items.values()]
						.filter((item) => item.acquisitionCost > 0 && !['disposed', 'lost'].includes(item.status))
						.sort((a, b) => a.code.localeCompare(b.code)) as never,
				applyDepreciation: async (id: string, _o: string, amount: number) => {
					const item = items.get(id)!;
					item.bookValue -= amount;
					item.accumulatedDepreciation += amount;
					applied.push(id);
					return item as never;
				},
			},
			{ findAccountById: async (_o: string, id: string) => ({ id, isPostable: true, isActive: true }) as never },
			{
				resolveAccountId: async (_o: string, lookup: { role: string; discriminatorValue?: string | null }) =>
					`acc-${lookup.role}${lookup.discriminatorValue ? `-${lookup.discriminatorValue}` : ''}`,
			},
			{
				post: async (_tx: unknown, input: never) => {
					posted.push(input);
					return { entry: { id: `je-${posted.length}` } } as never;
				},
			} as never,
			{ run: <T>(work: (tx: never) => Promise<T>) => work({} as never) } as never,
			{
				findEntryById: async (_o: string, id: string) => {
					const index = Number(id.replace('je-', '')) - 1;
					return (posted[index] ? { id, entryDate: posted[index]!.entryDate } : null) as never;
				},
			},
		);
		return { service, items, books, entries, posted, applied };
	}
	const ctx = { organizationId: 'org-1', actorUserId: 'acc' };

	test('capitalization posts Dr fixed asset by item kind / Cr counterpart, once', async () => {
		const h = harness();
		const view = await h.service.capitalize(ctx, 'item-1', { capitalizedOn: '2026-10-01', counterpartAccountId: 'acc-grir', fiscalGroup: 'kelompok_2' });
		expect(view).toMatchObject({ itemCode: 'AST-1', capitalizedAmount: rp(120_000_000), capitalizationEntryId: 'je-1', status: 'active' });
		expect(h.posted[0]!.lines).toEqual([
			{ accountId: 'acc-fixed_asset-vehicle', debit: rp(120_000_000), credit: 0 },
			{ accountId: 'acc-grir', debit: 0, credit: rp(120_000_000) },
		]);
		await expect(h.service.capitalize(ctx, 'item-1', { capitalizedOn: '2026-10-01', counterpartAccountId: 'x', fiscalGroup: null })).rejects.toThrow(FixedAssetBookExistsError);
		await expect(h.service.capitalize(ctx, 'item-2', { capitalizedOn: '2026-10-01', counterpartAccountId: 'x', fiscalGroup: null })).rejects.toThrow(FixedAssetItemError);
	});

	test('monthly run: one journal, entries stamped, rerun posts nothing', async () => {
		const h = harness();
		await h.service.capitalize(ctx, 'item-1', { capitalizedOn: '2026-10-01', counterpartAccountId: 'acc-grir', fiscalGroup: 'kelompok_2' });
		expect(await h.service.runMonth(ctx, 2026, 9)).toEqual({
			depreciated: 0,
			capitalized: 0,
			adopted: 0,
			skipped: [{ itemId: 'item-1', itemCode: 'AST-1', itemName: 'Mobil operasional', reason: 'acquired_after_period' }],
			total: 0,
			journalEntryId: null,
		});
		const run = await h.service.runMonth(ctx, 2026, 10);
		expect(run).toEqual({ depreciated: 1, capitalized: 0, adopted: 0, skipped: [], total: rp(1_250_000), journalEntryId: 'je-2' });
		expect(h.posted[1]!.lines).toEqual([
			{ accountId: 'acc-depreciation_expense', debit: rp(1_250_000), credit: 0 },
			{ accountId: 'acc-accumulated_depreciation-vehicle', debit: 0, credit: rp(1_250_000) },
		]);
		expect(h.entries[0]).toMatchObject({ periodYear: 2026, periodMonth: 10, depreciationAmount: rp(1_250_000), journalEntryId: 'je-2', closingBookValue: rp(118_750_000) });
		expect((await h.service.runMonth(ctx, 2026, 10)).depreciated).toBe(0);
		const report = await h.service.fiscalReport('org-1', 2026);
		expect(report.rows[0]).toMatchObject({ fiscalDepreciation: rp(3_750_000), commercialDepreciation: rp(1_250_000), difference: rp(2_500_000) });
	});

	test('one path (M06-14): the run capitalizes register items without a book, depreciates them, and names what it skips', async () => {
		const h = harness([
			asset({ id: 'item-3', code: 'AST-3', name: 'Site projector', acquisitionCost: rp(12_000_000), bookValue: rp(12_000_000), acquisitionDate: '2026-03-15', categoryDefaultUsefulLifeMonths: 60 }),
			asset({ id: 'item-4', code: 'AST-4', name: 'Tanpa umur', acquisitionCost: rp(1_000_000), bookValue: rp(1_000_000) }),
			asset({ id: 'item-5', code: 'AST-5', name: 'Tidak disusutkan', acquisitionCost: rp(1_000_000), bookValue: rp(1_000_000), usefulLifeMonths: 12, depreciationMethod: 'none' }),
			asset({ id: 'item-6', code: 'AST-6', name: 'Hilang', status: 'lost', acquisitionCost: rp(1_000_000), bookValue: rp(1_000_000), usefulLifeMonths: 12 }),
		]);
		const skipped: TDepreciationRunSkip[] = [
			{ itemId: 'item-4', itemCode: 'AST-4', itemName: 'Tanpa umur', reason: 'no_useful_life' },
			{ itemId: 'item-5', itemCode: 'AST-5', itemName: 'Tidak disusutkan', reason: 'method_none' },
		];
		const run = await h.service.runMonth(ctx, 2026, 11);
		expect(run).toEqual({ depreciated: 2, capitalized: 2, adopted: 0, skipped, total: rp(1_450_000), journalEntryId: 'je-3' });
		// Capitalization first, one journal per item, dated the end of the run month.
		expect(h.posted.map((p) => [p.sourceType, p.entryDate, p.idempotencyKey])).toEqual([
			['fixed_asset_capitalization', '2026-11-30', 'fixed_asset_capitalization:item-1'],
			['fixed_asset_capitalization', '2026-11-30', 'fixed_asset_capitalization:item-3'],
			['depreciation_run', '2026-11-30', 'depreciation:2026-11:item-1'],
		]);
		expect(h.posted[1]!.lines).toEqual([
			{ accountId: 'acc-fixed_asset-equipment', debit: rp(12_000_000), credit: 0 },
			{ accountId: 'acc-capitalization_counterpart-equipment', debit: 0, credit: rp(12_000_000) },
		]);
		expect(h.posted[2]!.lines).toEqual([
			{ accountId: 'acc-depreciation_expense', debit: rp(1_450_000), credit: 0 },
			{ accountId: 'acc-accumulated_depreciation-vehicle', debit: 0, credit: rp(1_250_000) },
			{ accountId: 'acc-accumulated_depreciation-equipment', debit: 0, credit: rp(200_000) },
		]);
		// The book keeps the acquisition date; without one, the end of the run month.
		expect(h.books.map((b) => [b.itemId, b.capitalizedOn, b.capitalizationEntryId, b.counterpartAccountId])).toEqual([
			['item-1', '2026-11-30', 'je-1', 'acc-capitalization_counterpart-vehicle'],
			['item-3', '2026-03-15', 'je-2', 'acc-capitalization_counterpart-equipment'],
		]);
		// Every entry the run writes carries its journal: no entry without one.
		expect(h.entries.every((e) => e.journalEntryId === 'je-3')).toBe(true);
		expect(h.items.get('item-6')!.bookValue).toBe(rp(1_000_000));
		// A rerun of the same month posts nothing and capitalizes nothing.
		expect(await h.service.runMonth(ctx, 2026, 11)).toEqual({ depreciated: 0, capitalized: 0, adopted: 0, skipped, total: 0, journalEntryId: null });
		expect(h.posted).toHaveLength(3);
	});

	test('an entry of the month without a journal is adopted into the run journal, not depreciated twice', async () => {
		const h = harness();
		await h.service.capitalize(ctx, 'item-1', { capitalizedOn: '2026-10-01', counterpartAccountId: 'acc-grir', fiscalGroup: null });
		// A legacy manual entry: the book value moved, no journal was posted.
		h.items.get('item-1')!.bookValue -= rp(500_000);
		h.entries.push({ id: 'dep-legacy', itemId: 'item-1', periodYear: 2026, periodMonth: 11, depreciationAmount: rp(500_000), journalEntryId: null });
		const run = await h.service.runMonth(ctx, 2026, 11);
		expect(run).toEqual({ depreciated: 0, capitalized: 0, adopted: 1, skipped: [], total: rp(500_000), journalEntryId: 'je-2' });
		expect(h.applied).toEqual([]);
		expect(h.posted[1]!.lines).toEqual([
			{ accountId: 'acc-depreciation_expense', debit: rp(500_000), credit: 0 },
			{ accountId: 'acc-accumulated_depreciation-vehicle', debit: 0, credit: rp(500_000) },
		]);
		expect(h.entries[0]).toMatchObject({ id: 'dep-legacy', journalEntryId: 'je-2' });
		expect(h.items.get('item-1')!.bookValue).toBe(rp(119_500_000));
		expect(await h.service.runMonth(ctx, 2026, 11)).toMatchObject({ adopted: 0, journalEntryId: null });
		expect(h.posted).toHaveLength(2);
	});

	test('disposal: accumulated and cost out, loss or gain balances, book closed', async () => {
		const h = harness();
		await h.service.capitalize(ctx, 'item-1', { capitalizedOn: '2026-10-01', counterpartAccountId: 'acc-grir', fiscalGroup: null });
		const disposal = { organizationId: 'org-1', actorUserId: 'acc', itemId: 'item-1', itemCode: 'AST-1', itemKind: 'vehicle', disposalId: 'dsp-1', disposalDate: '2026-12-01' };
		await h.service.postDisposal({} as never, { ...disposal, acquisitionCost: rp(120_000_000), accumulatedDepreciation: rp(20_000_000), proceeds: rp(90_000_000) });
		expect(h.posted[1]!.lines).toEqual([
			{ accountId: 'acc-accumulated_depreciation-vehicle', debit: rp(20_000_000), credit: 0 },
			{ accountId: 'acc-disposal_receivable', debit: rp(90_000_000), credit: 0 },
			{ accountId: 'acc-asset_disposal_loss', debit: rp(10_000_000), credit: 0 },
			{ accountId: 'acc-fixed_asset-vehicle', debit: 0, credit: rp(120_000_000) },
		]);
		expect(h.posted[1]!.sourceModule).toBe('inventory');
		expect(h.books[0]).toMatchObject({ status: 'disposed', disposalEntryId: 'je-2' });
		expect(await h.service.postDisposal({} as never, { ...disposal, disposalId: 'dsp-2', acquisitionCost: 1, accumulatedDepreciation: 0, proceeds: 0 })).toBeNull();
	});

	test('ERP-0241: a disposed book is history - the list and fiscal report load after inventory archives the item', async () => {
		const h = harness();
		await h.service.capitalize(ctx, 'item-1', { capitalizedOn: '2026-10-01', counterpartAccountId: 'acc-grir', fiscalGroup: 'kelompok_2' });
		await h.service.runMonth(ctx, 2026, 10);
		const item = h.items.get('item-1')!;
		const disposal = { organizationId: 'org-1', actorUserId: 'acc', itemId: 'item-1', itemCode: 'AST-1', itemKind: 'vehicle', disposalId: 'dsp-1', disposalDate: '2026-12-01' };
		await h.service.postDisposal({} as never, { ...disposal, acquisitionCost: item.acquisitionCost, accumulatedDepreciation: item.accumulatedDepreciation, proceeds: 0 });
		// Inventory's execute: status disposed, then the item is archived (soft delete).
		Object.assign(item, { status: 'disposed', deletedAt: new Date('2026-12-01T03:00:00Z') });

		const list = await h.service.list('org-1');
		expect(list).toHaveLength(1);
		expect(list[0]).toMatchObject({ itemCode: 'AST-1', status: 'disposed', disposalEntryId: 'je-3', bookValue: rp(118_750_000), accumulatedDepreciation: rp(1_250_000) });

		const year2026 = await h.service.fiscalReport('org-1', 2026);
		expect(year2026.rows).toHaveLength(1);
		expect(year2026.rows[0]).toMatchObject({ itemCode: 'AST-1', commercialDepreciation: rp(1_250_000), fiscalDepreciation: rp(3_750_000) });
		expect((await h.service.fiscalReport('org-1', 2027)).rows).toEqual([]);
	});
});
