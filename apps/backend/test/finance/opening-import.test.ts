/**
 * PH-IMPOR (NM-1, NM-2): chart-of-accounts and opening-balance imports, all
 * rows or none, every row checked (Dafrin 2026-12-01: an existing code is a
 * row error; opening drafts are replaced; refused once an opening batch is
 * posted).
 */
import 'reflect-metadata';
import { describe, expect, test } from 'bun:test';
import { FinanceOpeningImportService } from '../../src/app/finance/services/opening-import.service';
import { OpeningBalanceAlreadyPostedError } from '../../src/app/finance/errors/ledger.errors';

const ctx = { organizationId: 'org-1', actorUserId: 'aqim' };
const csv = (lines: string[]) => new File([lines.join('\n')], 'import.csv', { type: 'text/csv' });
const ACCOUNT_HEADER = 'kode,nama,jenis,kode_induk,dapat_diposting,arus_kas,keterangan';
const OPENING_HEADER = 'kode_akun,debit,kredit,keterangan';

type TAccount = { id: string; code: string; level: number; isPostable: boolean; isActive: boolean; accountType: string };
type TDraft = { id: string; accountId: string; asOfDate: string; postedAt: Date | null };

function harness(options: { drafts?: TDraft[] } = {}) {
	const accounts = new Map<string, TAccount>([
		['acc-kas', { id: 'acc-kas', code: '1-1100', level: 2, isPostable: true, isActive: true, accountType: 'asset' }],
		['acc-aset', { id: 'acc-aset', code: '1-0000', level: 1, isPostable: false, isActive: true, accountType: 'asset' }],
		['acc-modal', { id: 'acc-modal', code: '3-1000', level: 2, isPostable: true, isActive: true, accountType: 'equity' }],
	]);
	const inserted: Array<Record<string, unknown>> = [];
	const deleted: string[] = [];
	const upserted: Array<Record<string, unknown>> = [];
	const audited: Array<Record<string, unknown>> = [];
	const drafts = options.drafts ?? [];
	let committed = false;
	const service = new FinanceOpeningImportService(
		{
			listAccountsMap: async () => accounts,
			insertAccount: async (row: Record<string, unknown>) => {
				const created = { ...row, id: `acc-${inserted.length + 1}` } as unknown as TAccount;
				inserted.push(row);
				return created as never;
			},
		} as never,
		{
			listOpeningBalances: async () => drafts as never,
			deleteOpeningBalance: async (_org: string, id: string) => {
				deleted.push(id);
				return true;
			},
			upsertOpeningBalanceDraft: async (row: Record<string, unknown>) => {
				upserted.push(row);
				return row as never;
			},
		} as never,
		{
			run: async <T>(work: (tx: unknown) => Promise<T>) => {
				const result = await work('tx');
				committed = true;
				return result;
			},
		} as never,
		{ record: async (entry: Record<string, unknown>) => void audited.push(entry) } as never,
	);
	return { service, inserted, deleted, upserted, audited, committed: () => committed };
}

describe('chart-of-accounts import (PH-IMPOR)', () => {
	test('one bad row rejects the whole file and names the row', async () => {
		const h = harness();
		const result = await h.service.importAccounts(
			ctx,
			csv([
				ACCOUNT_HEADER,
				'1-1150,Kas Kecil Proyek,aset,1-0000,ya,operasi,',
				'1-1100,Kas lagi,aset,,ya,,', // existing code
				'6-2100,,beban,,ya,,', // no name
				'6-2200,Beban X,bukan_jenis,9-9999,mungkin,lainnya,', // type, parent, yes/no, cash flow
			]),
		);
		expect(result.imported).toBe(0);
		expect(result.errors.map((e) => `${e.row}:${e.code}`)).toEqual([
			'3:codeTaken',
			'4:nameInvalid',
			'5:typeInvalid',
			'5:parentUnknown',
			'5:yesNoInvalid',
			'5:cashFlowInvalid',
		]);
		expect(h.inserted).toHaveLength(0);
		expect(h.committed()).toBe(false);
	});

	test('the fixed file adds every account; a parent from an earlier row sets the level', async () => {
		const h = harness();
		const result = await h.service.importAccounts(
			ctx,
			csv([
				ACCOUNT_HEADER,
				'6-2000,Beban Perjalanan,beban,,tidak,,',
				'6-2100,Beban Hotel,expense,6-2000,ya,,Hotel dinas',
				'2-1500,Utang Lain,kewajiban,,,pendanaan,',
			]),
		);
		expect(result).toEqual({ imported: 3, errors: [] });
		expect(h.inserted.map((row) => [row.code, row.accountType, row.normalBalance, row.isPostable, row.level])).toEqual([
			['6-2000', 'expense', 'debit', false, 1],
			['6-2100', 'expense', 'debit', true, 2],
			['2-1500', 'liability', 'credit', true, 1],
		]);
		expect(h.inserted[1]?.parentAccountId).toBe('acc-1');
		expect(h.inserted[2]?.cashFlowCategory).toBe('financing');
		expect(h.audited.map((entry) => entry.action)).toEqual(['chart_of_account.created', 'chart_of_account.created', 'chart_of_account.created']);
	});

	test('a code repeated inside the file is a row error', async () => {
		const h = harness();
		const result = await h.service.importAccounts(ctx, csv([ACCOUNT_HEADER, '7-1000,A,pendapatan,,,,', '7-1000,B,pendapatan,,,,']));
		expect(result.errors).toEqual([{ row: 3, code: 'codeTaken', value: '7-1000' }]);
	});
});

describe('opening-balance import (PH-IMPOR)', () => {
	test('unknown, non-postable, repeated or two-sided rows reject the file', async () => {
		const h = harness();
		const result = await h.service.importOpeningBalances(
			ctx,
			'2026-11-30',
			csv([
				OPENING_HEADER,
				'1-1100,25.000.000,,Kas',
				'9-9999,100,,', // unknown
				'1-0000,100,,', // header account
				'1-1100,,5,', // repeated
				'3-1000,10,10,', // both sides
			]),
		);
		expect(result.imported).toBe(0);
		expect(result.errors.map((e) => `${e.row}:${e.code}`)).toEqual([
			'3:accountUnknown',
			'4:accountNotPostable',
			'5:duplicate',
			'6:amountInvalid',
		]);
		expect(h.upserted).toHaveLength(0);
	});

	test('the file replaces the unposted drafts and reports the totals', async () => {
		const h = harness({
			drafts: [
				{ id: 'd-kas', accountId: 'acc-kas', asOfDate: '2026-11-30', postedAt: null },
				{ id: 'd-old', accountId: 'acc-modal', asOfDate: '2026-10-31', postedAt: null },
			],
		});
		const result = await h.service.importOpeningBalances(ctx, '2026-11-30', csv([OPENING_HEADER, '1-1100,"25.000.000",,Kas', '3-1000,,25000000,Modal']));
		expect(result).toMatchObject({ imported: 2, errors: [], totalDebit: 2_500_000_000, totalCredit: 2_500_000_000 });
		// The kas draft is written over; the old-date modal draft goes.
		expect(h.deleted).toEqual(['d-old']);
		expect(h.upserted.map((row) => [row.accountId, row.asOfDate, row.debitBalance, row.creditBalance])).toEqual([
			['acc-kas', '2026-11-30', 2_500_000_000, 0],
			['acc-modal', '2026-11-30', 0, 2_500_000_000],
		]);
	});

	test('refused once an opening batch is posted', async () => {
		const h = harness({ drafts: [{ id: 'd-1', accountId: 'acc-kas', asOfDate: '2026-11-30', postedAt: new Date() }] });
		await expect(h.service.importOpeningBalances(ctx, '2026-11-30', csv([OPENING_HEADER, '1-1100,1,,']))).rejects.toThrow(
			OpeningBalanceAlreadyPostedError,
		);
	});
});
