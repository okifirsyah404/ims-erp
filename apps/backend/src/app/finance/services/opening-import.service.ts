import type { TChartOfAccountSelect } from '@drizzle/schemas/finance.schema';
import { type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import type { AuditWriter } from '@shared/audit';
import { assertImportFile, cellsOf, readRows, type TImportResult, type TRowError, templateWorkbook } from '@shared/import';
import { inject, injectable } from 'tsyringe';
import { CHART_OF_ACCOUNT_REPOSITORY_TOKEN, FINANCE_AUDIT_WRITER_TOKEN, OPENING_BALANCE_REPOSITORY_TOKEN } from '../constants/di';
import type { IChartOfAccountRepository } from '../contracts/chart-of-account.repository.interface';
import type { IOpeningBalanceRepository } from '../contracts/opening-balance.repository.interface';
import { OpeningBalanceAlreadyPostedError } from '../errors/ledger.errors';

const ACCOUNT_COLUMNS = ['code', 'name', 'type', 'parentCode', 'postable', 'cashFlow', 'description'] as const;
const OPENING_COLUMNS = ['accountCode', 'debit', 'credit', 'description'] as const;

/** Account type codes, with the Indonesian words a bookkeeper may type. */
const ACCOUNT_TYPE_WORDS: Record<string, string> = {
	asset: 'asset',
	aset: 'asset',
	harta: 'asset',
	liability: 'liability',
	liabilitas: 'liability',
	kewajiban: 'liability',
	utang: 'liability',
	equity: 'equity',
	ekuitas: 'equity',
	modal: 'equity',
	revenue: 'revenue',
	pendapatan: 'revenue',
	expense: 'expense',
	beban: 'expense',
	biaya: 'expense',
};
const CASH_FLOW_WORDS: Record<string, string> = {
	operating: 'operating',
	operasi: 'operating',
	investing: 'investing',
	investasi: 'investing',
	financing: 'financing',
	pendanaan: 'financing',
};
const YES = new Set(['', 'ya', 'y', 'yes', 'true', '1']);
const NO = new Set(['tidak', 't', 'no', 'n', 'false', '0']);
const CODE = /^[0-9A-Za-z][0-9A-Za-z.\-]{0,31}$/;

/** Debit-normal types; the rest are credit-normal. */
const DEBIT_NORMAL = new Set(['asset', 'expense']);

/** `1.500.000` / `1500000,50` / `Rp 1.500.000` / empty (0) → sen. */
function rupiahOrZero(value: string): number | null {
	if (value.trim() === '') return 0;
	const normalized = value.replace(/rp/gi, '').replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
	if (!/^\d{1,13}(\.\d{1,2})?$/.test(normalized)) return null;
	return Math.round(Number(normalized) * 100);
}

export type TOpeningBalanceImportResult = TImportResult & { totalDebit: number; totalCredit: number };

/**
 * Opening data imports of the finance module (PH-IMPOR, NM-1, NM-2): the
 * chart of accounts and the opening balance per account, from an `.xlsx` or
 * `.csv` template, every row checked and all rows or none.
 *
 * @remarks
 * Decisions (Dafrin 2026-12-01): an account code already in the chart is a
 * row error, so a core account the posting rules use is never overwritten;
 * importing opening balances replaces the draft rows that are not posted yet
 * (refused once an opening batch is posted, like the AR/AP import). The
 * opening batch is still posted from the Opening balances page, which checks
 * that it balances.
 */
@injectable()
export class FinanceOpeningImportService {
	constructor(
		@inject(CHART_OF_ACCOUNT_REPOSITORY_TOKEN)
		private readonly accounts: Pick<IChartOfAccountRepository, 'listAccountsMap' | 'insertAccount'>,
		@inject(OPENING_BALANCE_REPOSITORY_TOKEN)
		private readonly balances: Pick<IOpeningBalanceRepository, 'listOpeningBalances' | 'deleteOpeningBalance' | 'upsertOpeningBalanceDraft'>,
		@inject(TRANSACTION_RUNNER_TOKEN) private readonly transactions: ITransactionRunner,
		@inject(FINANCE_AUDIT_WRITER_TOKEN) private readonly audit?: Pick<AuditWriter, 'record'>,
	) {}

	accountTemplate(): Promise<Uint8Array> {
		return templateWorkbook(
			'Akun',
			['kode', 'nama', 'jenis', 'kode_induk', 'dapat_diposting', 'arus_kas', 'keterangan'],
			[
				['1-1150', 'Kas Kecil Proyek', 'aset', '', 'ya', 'operasi', 'Kas tunai di lokasi proyek'],
				['6-2100', 'Beban Perjalanan Dinas', 'beban', '', 'ya', '', ''],
			],
		);
	}

	openingBalanceTemplate(): Promise<Uint8Array> {
		return templateWorkbook(
			'Saldo awal',
			['kode_akun', 'debit', 'kredit', 'keterangan'],
			[
				['1-1100', '25.000.000', '', 'Kas per tanggal mulai'],
				['3-1000', '', '25.000.000', 'Modal disetor'],
			],
		);
	}

	private async codes(organizationId: string): Promise<Map<string, TChartOfAccountSelect>> {
		const byId = await this.accounts.listAccountsMap(organizationId);
		return new Map([...byId.values()].map((account) => [account.code.toUpperCase(), account]));
	}

	/**
	 * Adds accounts from the template. A parent is an existing account or a
	 * row above it in the same file.
	 */
	async importAccounts(ctx: { organizationId: string; actorUserId: string }, file: unknown): Promise<TImportResult> {
		const rows = await readRows(assertImportFile(file));
		const existing = await this.codes(ctx.organizationId);
		const inFile = new Map<string, { type: string }>();
		const errors: TRowError[] = [];
		const parsed: Array<{
			code: string;
			name: string;
			type: string;
			parentCode: string | null;
			postable: boolean;
			cashFlow: string | null;
			description: string | null;
		}> = [];
		for (const { row, cells: raw } of rows) {
			const cells = cellsOf(ACCOUNT_COLUMNS, raw);
			const code = cells.code;
			const key = code.toUpperCase();
			const type = ACCOUNT_TYPE_WORDS[cells.type.toLowerCase()];
			const parentKey = cells.parentCode.toUpperCase();
			const postableWord = cells.postable.toLowerCase();
			const cashFlow = cells.cashFlow === '' ? null : (CASH_FLOW_WORDS[cells.cashFlow.toLowerCase()] ?? undefined);
			const before = errors.length;
			if (!CODE.test(code)) errors.push({ row, code: 'codeInvalid', value: code });
			else if (existing.has(key) || inFile.has(key)) errors.push({ row, code: 'codeTaken', value: code });
			if (cells.name === '' || cells.name.length > 200) errors.push({ row, code: 'nameInvalid', value: cells.name });
			if (!type) errors.push({ row, code: 'typeInvalid', value: cells.type });
			if (parentKey !== '' && !existing.has(parentKey) && !inFile.has(parentKey)) {
				errors.push({ row, code: 'parentUnknown', value: cells.parentCode });
			}
			if (!YES.has(postableWord) && !NO.has(postableWord)) errors.push({ row, code: 'yesNoInvalid', value: cells.postable });
			if (cashFlow === undefined) errors.push({ row, code: 'cashFlowInvalid', value: cells.cashFlow });
			if (CODE.test(code)) inFile.set(key, { type: type ?? '' });
			if (errors.length > before || !type) continue;
			parsed.push({
				code,
				name: cells.name,
				type,
				parentCode: parentKey === '' ? null : parentKey,
				postable: YES.has(postableWord),
				cashFlow: cashFlow ?? null,
				description: cells.description === '' ? null : cells.description,
			});
		}
		if (rows.length === 0) errors.push({ row: 1, code: 'valueInvalid', value: '' });
		if (errors.length > 0) return { imported: 0, errors };

		const created = await this.transactions.run(async (tx) => {
			const known = new Map(existing);
			const inserted: TChartOfAccountSelect[] = [];
			for (const row of parsed) {
				const parent = row.parentCode ? known.get(row.parentCode) : undefined;
				const account = await this.accounts.insertAccount(
					{
						organizationId: ctx.organizationId,
						code: row.code,
						name: row.name,
						accountType: row.type,
						normalBalance: DEBIT_NORMAL.has(row.type) ? 'debit' : 'credit',
						parentAccountId: parent?.id ?? null,
						level: parent ? parent.level + 1 : 1,
						isPostable: row.postable,
						isSystem: false,
						isActive: true,
						cashFlowCategory: row.cashFlow,
						description: row.description,
					},
					tx,
				);
				known.set(row.code.toUpperCase(), account);
				inserted.push(account);
			}
			return inserted;
		});
		// Same audit trail as an account added by hand (fire-and-forget).
		for (const account of created) {
			await this.audit?.record({
				actor: { userId: ctx.actorUserId, email: null },
				action: 'chart_of_account.created',
				targetType: 'chart_of_account',
				targetId: account.id,
				organizationId: ctx.organizationId,
				meta: { code: account.code, accountType: account.accountType, source: 'import' },
			});
		}
		return { imported: created.length, errors: [] };
	}

	/**
	 * Replaces the unposted opening-balance drafts with the file, all dated
	 * `asOfDate`. Each row names a postable, active account and either a debit
	 * or a credit.
	 */
	async importOpeningBalances(
		ctx: { organizationId: string; actorUserId: string },
		asOfDate: string,
		file: unknown,
	): Promise<TOpeningBalanceImportResult> {
		const current = await this.balances.listOpeningBalances(ctx.organizationId);
		if (current.some((row) => row.postedAt)) throw new OpeningBalanceAlreadyPostedError();
		const rows = await readRows(assertImportFile(file));
		const accounts = await this.codes(ctx.organizationId);
		const seen = new Set<string>();
		const errors: TRowError[] = [];
		const parsed: Array<{ accountId: string; debit: number; credit: number; description: string | null }> = [];
		for (const { row, cells: raw } of rows) {
			const cells = cellsOf(OPENING_COLUMNS, raw);
			const key = cells.accountCode.toUpperCase();
			const account = accounts.get(key);
			const debit = rupiahOrZero(cells.debit);
			const credit = rupiahOrZero(cells.credit);
			const before = errors.length;
			if (!account) errors.push({ row, code: 'accountUnknown', value: cells.accountCode });
			else if (!account.isPostable || !account.isActive) errors.push({ row, code: 'accountNotPostable', value: cells.accountCode });
			if (seen.has(key)) errors.push({ row, code: 'duplicate', value: cells.accountCode });
			seen.add(key);
			if (debit === null || credit === null || (debit > 0) === (credit > 0)) {
				errors.push({ row, code: 'amountInvalid', value: `${cells.debit} / ${cells.credit}` });
			}
			if (errors.length > before || !account || debit === null || credit === null) continue;
			parsed.push({ accountId: account.id, debit, credit, description: cells.description === '' ? null : cells.description });
		}
		if (rows.length === 0) errors.push({ row: 1, code: 'valueInvalid', value: '' });
		const totalDebit = parsed.reduce((sum, row) => sum + row.debit, 0);
		const totalCredit = parsed.reduce((sum, row) => sum + row.credit, 0);
		if (errors.length > 0) return { imported: 0, errors, totalDebit, totalCredit };

		await this.transactions.run(async (tx) => {
			// Drafts the file no longer names go; the rest are written over (the
			// unique (account, date) index also holds soft-deleted rows).
			const kept = new Set(parsed.map((row) => row.accountId));
			for (const draft of current) {
				if (draft.asOfDate !== asOfDate || !kept.has(draft.accountId)) {
					await this.balances.deleteOpeningBalance(ctx.organizationId, draft.id, tx);
				}
			}
			for (const row of parsed) {
				await this.balances.upsertOpeningBalanceDraft(
					{
						organizationId: ctx.organizationId,
						accountId: row.accountId,
						asOfDate,
						debitBalance: row.debit,
						creditBalance: row.credit,
						currencyCode: 'IDR',
						description: row.description,
					},
					tx,
				);
			}
		});
		return { imported: parsed.length, errors: [], totalDebit, totalCredit };
	}
}
