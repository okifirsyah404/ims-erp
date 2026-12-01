import { z } from 'zod';
import { fileOf, xlsxResponse } from '@shared/import';
import type { FinanceOpeningImportService } from '../services/opening-import.service';
import type { OpeningSubledgerService } from '../services/opening-subledger.service';
import { container } from 'tsyringe';
import { ErpAuthError, type ErpContext } from '@authorization/elysia-auth';
import {
	type IPermissionResolver,
	PERMISSION_RESOLVER_TOKEN,
} from '@authorization/permission-resolver';
import { parseRoleList } from '@ims-erp/common';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import {
	accountCreateSchema,
	accountListQuerySchema,
	accountUpdateSchema,
	cashBankAccountCreateSchema,
	cashBankAccountUpdateSchema,
	cashBankMovementListQuerySchema,
	cashBankSummaryQuerySchema,
	cashBankMovementSchema,
	cashBankTransferSchema,
	cashBankReversalSchema,
	journalEntryCreateSchema,
	journalEntryListQuerySchema,
	journalReversalCreateSchema,
	journalRejectSchema,
	ledgerIdParamSchema,
	openingBalanceRowSchema,
	openingBalanceUpdateSchema,
	periodCreateSchema,
	periodListQuerySchema,
	periodTransitionSchema,
} from '../contracts/ledger.contract';
import {
	ACCOUNT_SERVICE_TOKEN,
	CASH_BANK_SERVICE_TOKEN,
	OPENING_BALANCE_SERVICE_TOKEN,
	OPENING_SUBLEDGER_SERVICE_TOKEN,
	FINANCE_OPENING_IMPORT_SERVICE_TOKEN,
	PERIOD_SERVICE_TOKEN,
	POSTING_SERVICE_TOKEN,
	MANUAL_JOURNAL_SERVICE_TOKEN,
} from '../constants/di';
import type { ManualJournalService } from '../services/manual-journal.service';
import type { AccountService } from '../services/account.service';
import type { PeriodService } from '../services/period.service';
import type { PostingService } from '../services/posting.service';
import type { OpeningBalanceService } from '../services/opening-balance.service';
import type { CashBankService } from '../services/cash-bank.service';

/**
 * REST controller for the ledger slice (M09 F2).
 *
 * @remarks
 * Permissions come from the existing resources in `erp-permissions.ts`:
 * `chart_of_account` (finance), `accounting_period` (finance with `close`;
 * `reopen` is owner-only), `journal` (finance, with `post`/`reverse`). The
 * posting service itself is a service-layer contract for other modules, not
 * an HTTP surface; the `/journal` routes below are for manual finance
 * entries. Controllers only parse, call the service, and envelope.
 */
export class LedgerController {
	/** Builds the Elysia plugin mounting `/accounts`, `/periods`, `/journal`. */
	static plugin() {
		const accounts = container.resolve<AccountService>(ACCOUNT_SERVICE_TOKEN);
		const periods = container.resolve<PeriodService>(PERIOD_SERVICE_TOKEN);
		const posting = container.resolve<PostingService>(POSTING_SERVICE_TOKEN);
		const subledger = container.resolve<OpeningSubledgerService>(OPENING_SUBLEDGER_SERVICE_TOKEN);
		const openingImport = container.resolve<FinanceOpeningImportService>(FINANCE_OPENING_IMPORT_SERVICE_TOKEN);
		const asOfSchema = z.object({ asOfDate: z.iso.date() });
		const subledgerLedgerSchema = z.object({ ledger: z.enum(['ar', 'ap']) });
		const subledgerImportSchema = subledgerLedgerSchema.extend({ asOfDate: z.iso.date() });
		const openingBalances = container.resolve<OpeningBalanceService>(
			OPENING_BALANCE_SERVICE_TOKEN,
		);
		const cashBank =
			container.resolve<CashBankService>(CASH_BANK_SERVICE_TOKEN);
		const manualJournals = container.resolve<ManualJournalService>(MANUAL_JOURNAL_SERVICE_TOKEN);
		const permissions = container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN);

		const ctxOf = (erp: ErpContext) => ({
			organizationId: erp.organizationId,
			actorUserId: erp.session.user.id,
		});

		return domainPlugin({
			name: 'ledger',
			prefix: '/finance',
			tags: ['Accounting'],
			guards: 'erp',
		})
			/* ---------------- chart of accounts ---------------- */
			.get(
				'/ledger/accounts',
				async ({ query, erp }) =>
					okPaginated(
						await accounts.listAccounts({
							organizationId: erp.organizationId,
							...accountListQuerySchema.parse(query),
						}),
					),
				{
					erp: { permission: ['chart_of_account:read'] },
					detail: { description: 'Paginated chart of accounts' },
				},
			)
			.get(
				'/ledger/accounts/:id',
				async ({ params, erp }) =>
					ok(
						await accounts.getAccount(
							erp.organizationId,
							ledgerIdParamSchema.parse(params).id,
						),
					),
				{
					erp: { permission: ['chart_of_account:read'] },
					detail: { description: 'One chart-of-accounts row' },
				},
			)
			.post(
				'/ledger/accounts',
				async ({ body, erp, status }) =>
					status(
						201,
						created(
							await accounts.createAccount(
								erp.organizationId,
								accountCreateSchema.parse(body),
								erp.session.user.id,
							),
						),
					),
				{
					erp: { permission: ['chart_of_account:create'] },
					detail: { description: 'Creates a chart-of-accounts row' },
				},
			)
			.patch(
				'/ledger/accounts/:id',
				async ({ params, body, erp }) =>
					ok(
						await accounts.updateAccount(
							erp.organizationId,
							ledgerIdParamSchema.parse(params).id,
							accountUpdateSchema.parse(body),
							erp.session.user.id,
						),
					),
				{
					erp: { permission: ['chart_of_account:update'] },
					detail: { description: 'Edits a chart-of-accounts row' },
				},
			)
			.delete(
				'/ledger/accounts/:id',
				async ({ params, erp }) =>
					ok(
						await accounts.archiveAccount(
							erp.organizationId,
							ledgerIdParamSchema.parse(params).id,
							erp.session.user.id,
						),
					),
				{
					erp: { permission: ['chart_of_account:archive'] },
					detail: {
						description:
							'Deactivates an account with a zero balance and no active posting rule',
					},
				},
			)
			/* ---------------- accounting periods ---------------- */
			.get(
				'/periods',
				async ({ query, erp }) =>
					okPaginated(
						await periods.listPeriods({
							organizationId: erp.organizationId,
							...periodListQuerySchema.parse(query),
						}),
					),
				{
					erp: { permission: ['accounting_period:read'] },
					detail: { description: 'Paginated accounting periods' },
				},
			)
			.post(
				'/periods',
				async ({ body, erp, status }) =>
					status(
						201,
						created(
							await periods.ensurePeriod(
								erp.organizationId,
								periodCreateSchema.parse(body).periodYear,
								periodCreateSchema.parse(body).periodMonth,
							),
						),
					),
				{
					erp: { permission: ['accounting_period:create'] },
					detail: { description: 'Ensures the period for a month exists' },
				},
			)
			.post(
				'/periods/:id/transition',
				async ({ params, body, erp }) => {
					const input = periodTransitionSchema.parse(body);
					return ok(
						await periods.transition(
							erp.organizationId,
							ledgerIdParamSchema.parse(params).id,
							input.to,
							{ ...ctxOf(erp), reason: input.reason },
						),
					);
				},
				{
					erp: {
						permission: ['accounting_period:close'],
						// RO4 (P7-4): moving a period back to `open` (from `closed`
						// or `locked`) needs `accounting_period:reopen`, which only
						// the owner holds. Checked before the handler runs.
						policy: async ({ body, erp }: { body: unknown; erp: ErpContext }) => {
							const target = (body as { to?: unknown } | null)?.to;
							if (target !== 'open') return;
							const canReopen = await permissions.hasPermission(
								erp.organizationId,
								parseRoleList(erp.member.role),
								{ accounting_period: ['reopen'] },
							);
							if (!canReopen) {
								throw new ErpAuthError(403, 'Insufficient permissions');
							}
						},
					},
					detail: {
						description:
							'Moves a period through open/closed/locked (reopen audited)',
					},
				},
			)
			/* ---------------- journal entries (manual, accountant) ---------------- */
			.get(
				'/ledger/journal',
				async ({ query, erp }) =>
					okPaginated(
						await posting.listEntries({
							organizationId: erp.organizationId,
							...journalEntryListQuerySchema.parse(query),
						}),
					),
				{
					erp: { permission: ['journal:read'] },
					detail: { description: 'Paginated journal entries' },
				},
			)
			.get(
				'/ledger/journal/:id',
				async ({ params, erp }) =>
					ok(
						await posting.getEntry(
							erp.organizationId,
							ledgerIdParamSchema.parse(params).id,
						),
					),
				{
					erp: { permission: ['journal:read'] },
					detail: { description: 'One journal entry with its lines' },
				},
			)
			.post(
				'/ledger/journal',
				async ({ body, erp, status }) => {
					const input = journalEntryCreateSchema.parse(body);
					return status(201, created(await manualJournals.createDraft(ctxOf(erp), input)));
				},
				{
					erp: { permission: ['journal:create'] },
					detail: { description: 'Creates a draft manual journal entry (maker)' },
				},
			)
			.patch(
				'/ledger/journal/:id',
				async ({ params, body, erp }) =>
					ok(
						await manualJournals.updateDraft(
							ctxOf(erp),
							ledgerIdParamSchema.parse(params).id,
							journalEntryCreateSchema.parse(body),
						),
					),
				{
					erp: { permission: ['journal:update'] },
					detail: { description: 'Rewrites a draft manual journal entry' },
				},
			)
			.post(
				'/ledger/journal/:id/submit',
				async ({ params, erp }) =>
					ok(await manualJournals.submit(ctxOf(erp), ledgerIdParamSchema.parse(params).id)),
				{
					erp: { permission: ['journal:submit'] },
					detail: { description: 'Submits a draft journal entry for approval' },
				},
			)
			.post(
				'/ledger/journal/:id/approve',
				async ({ params, erp }) =>
					ok(await manualJournals.approve(ctxOf(erp), ledgerIdParamSchema.parse(params).id)),
				{
					erp: { permission: ['journal:approve'] },
					detail: {
						description: 'Approves and posts a submitted entry; the preparer cannot approve (maker-checker)',
					},
				},
			)
			.post(
				'/ledger/journal/:id/reject',
				async ({ params, body, erp }) =>
					ok(
						await manualJournals.reject(
							ctxOf(erp),
							ledgerIdParamSchema.parse(params).id,
							journalRejectSchema.parse(body).reason,
						),
					),
				{
					erp: { permission: ['journal:approve'] },
					detail: { description: 'Returns a submitted entry to draft with a reason' },
				},
			)
			.post(
				'/ledger/journal/:id/void',
				async ({ params, erp }) =>
					ok(await manualJournals.void(ctxOf(erp), ledgerIdParamSchema.parse(params).id)),
				{
					erp: { permission: ['journal:update'] },
					detail: { description: 'Discards a draft or submitted entry' },
				},
			)
			.post(
				'/ledger/journal/:id/reverse',
				async ({ params, body, erp }) =>
					ok(
						await manualJournals.reverse(
							ctxOf(erp),
							ledgerIdParamSchema.parse(params).id,
							journalReversalCreateSchema.parse(body),
						),
					),
				{
					erp: { permission: ['journal:reverse'] },
					detail: {
						description:
							'Reverses a posted entry with a mirrored, append-only entry (reason required; lands in the next open period when the original period is closed)',
					},
				},
			)
			/* ---------------- opening balances (F3) ---------------- */
			.get(
				'/ledger/opening-balances',
				async ({ erp }) =>
					ok(await openingBalances.list(erp.organizationId)),
				{
					erp: { permission: ['journal:read'] },
					detail: { description: 'Lists the opening-balance draft/posted rows' },
				},
			)
			.post(
				'/ledger/opening-balances',
				async ({ body, erp, status }) =>
					status(
						201,
						created(
							await openingBalances.addRow(
								ctxOf(erp),
								openingBalanceRowSchema.parse(body),
							),
						),
					),
				{
					erp: { permission: ['journal:create'] },
					detail: {
						description:
							'Adds (or merges into) a draft opening-balance row for (account, as-of date)',
					},
				},
			)
			.patch(
				'/ledger/opening-balances/:id',
				async ({ params, body, erp }) =>
					ok(
						await openingBalances.updateRow(
							ctxOf(erp),
							ledgerIdParamSchema.parse(params).id,
							openingBalanceUpdateSchema.parse(body),
						),
					),
				{
					erp: { permission: ['journal:update'] },
					detail: { description: 'Edits a draft opening-balance row' },
				},
			)
			.delete(
				'/ledger/opening-balances/:id',
				async ({ params, erp }) =>
					ok(
						await openingBalances.removeRow(
							ctxOf(erp),
							ledgerIdParamSchema.parse(params).id,
						),
					),
				{
					erp: { permission: ['journal:update'] },
					detail: { description: 'Removes a draft opening-balance row' },
				},
			)
			.post(
				'/ledger/opening-balances/post',
				async ({ erp }) =>
					ok(await openingBalances.post(ctxOf(erp))),
				{
					erp: { permission: ['journal:post'] },
					detail: {
						description:
							'Posts the draft batch as ONE journal entry (must balance; once only)',
					},
				},
			)

			/* ---------------- sub-ledger opening balances (ERP-0142) ---------------- */
			.get('/ledger/opening-balances/subledger', async ({ erp }) => ok(await subledger.summary(erp.organizationId)), {
				erp: { permission: ['journal:read'] },
				detail: { description: 'AR/AP opening detail and its tie to the control accounts' },
			})
			.get(
				'/ledger/opening-balances/subledger/template',
				async ({ query }) => {
					const { ledger } = subledgerLedgerSchema.parse(query);
					return xlsxResponse(await subledger.template(ledger), ledger === 'ar' ? 'template-piutang-awal.xlsx' : 'template-utang-awal.xlsx');
				},
				{ erp: { permission: ['journal:read'] }, detail: { description: 'Excel template of an AR or AP opening import (PH-IMPOR)' } },
			)
			// PH-IMPOR (NM-1, NM-2): chart of accounts and opening balances, all rows or none.
			.get('/ledger/accounts/import/template', async () => xlsxResponse(await openingImport.accountTemplate(), 'template-akun.xlsx'), {
				erp: { permission: ['chart_of_account:create'] },
				detail: { description: 'Excel template of a chart-of-accounts import' },
			})
			.post(
				'/ledger/accounts/import',
				async ({ body, erp }) => ok(await openingImport.importAccounts(ctxOf(erp), fileOf(body))),
				{
					erp: { permission: ['chart_of_account:create'] },
					detail: { description: 'Adds accounts from the template; an existing code is a row error (all rows or none)' },
				},
			)
			.get(
				'/ledger/opening-balances/import/template',
				async () => xlsxResponse(await openingImport.openingBalanceTemplate(), 'template-saldo-awal.xlsx'),
				{ erp: { permission: ['journal:read'] }, detail: { description: 'Excel template of an opening-balance import' } },
			)
			.post(
				'/ledger/opening-balances/import',
				async ({ query, body, erp }) =>
					ok(await openingImport.importOpeningBalances(ctxOf(erp), asOfSchema.parse(query).asOfDate, fileOf(body))),
				{
					erp: { permission: ['journal:create'] },
					detail: { description: 'Replaces the unposted opening-balance drafts with the template rows (all rows or none)' },
				},
			)
			.post(
				'/ledger/opening-balances/subledger/import',
				async ({ query, body, erp }) => {
					const { ledger, asOfDate } = subledgerImportSchema.parse(query);
					const file = body && typeof body === 'object' && 'file' in body ? (body as { file: unknown }).file : undefined;
					return ok(await subledger.import(ctxOf(erp), ledger, asOfDate, file));
				},
				{
					erp: { permission: ['journal:create'] },
					detail: { description: 'Imports open AR invoices or AP bills at cutover (CSV, all or nothing, replaces unposted rows)' },
				},
			)
			.post(
				'/ledger/opening-balances/subledger/discard',
				async ({ query, erp }) => ok(await subledger.discard(erp.organizationId, subledgerLedgerSchema.parse(query).ledger)),
				{ erp: { permission: ['journal:update'] }, detail: { description: 'Discards the unposted opening detail of a ledger' } },
			)			/* ---------------- cash/bank (F3) ---------------- */
			.get(
				'/cash-banks/accounts',
				async ({ erp }) =>
					ok(await cashBank.listAccounts(erp.organizationId)),
				{
					erp: { permission: ['cash_bank:read'] },
					detail: { description: 'Lists cash/bank accounts with balances' },
				},
			)
			.get(
				'/cash-banks/accounts/:id',
				async ({ params, erp }) =>
					ok(
						await cashBank.getAccount(
							erp.organizationId,
							ledgerIdParamSchema.parse(params).id,
						),
					),
				{
					erp: { permission: ['cash_bank:read'] },
					detail: { description: 'One cash/bank account' },
				},
			)
			.post(
				'/cash-banks/accounts',
				async ({ body, erp, status }) =>
					status(
						201,
						created(
							await cashBank.createAccount(
								ctxOf(erp),
								cashBankAccountCreateSchema.parse(body),
							),
						),
					),
				{
					erp: { permission: ['cash_bank:create'] },
					detail: { description: 'Creates a cash/bank account (link optional)' },
				},
			)
			.patch(
				'/cash-banks/accounts/:id',
				async ({ params, body, erp }) =>
					ok(
						await cashBank.updateAccount(
							ctxOf(erp),
							ledgerIdParamSchema.parse(params).id,
							cashBankAccountUpdateSchema.parse(body),
						),
					),
				{
					erp: { permission: ['cash_bank:update'] },
					detail: { description: 'Edits a cash/bank account (incl. GL link)' },
				},
			)
			.post(
				'/cash-banks/transactions',
				async ({ body, erp, status }) =>
					status(
						201,
						created(
							await cashBank.postMovement(
								ctxOf(erp),
								cashBankMovementSchema.parse(body),
							),
						),
					),
				{
					erp: { permission: ['cash_bank:create'] },
					detail: {
						description:
							'Posts a manual cash movement with its auto-journal (GL link required)',
					},
				},
			)
			.post(
				'/cash-banks/transfers',
				async ({ body, erp, status }) =>
					status(
						201,
						created(
							await cashBank.transfer(
								ctxOf(erp),
								cashBankTransferSchema.parse(body),
							),
						),
					),
				{
					erp: { permission: ['cash_bank:create'] },
					detail: {
						description:
							'Moves funds between two cash/bank accounts: one journal, an out movement on the source and an in movement on the destination (M09-15)',
					},
				},
			)
			.get(
				'/cash-banks/transactions/summary',
				async ({ query, erp }) =>
					ok(
						await cashBank.summary(
							erp.organizationId,
							cashBankSummaryQuerySchema.parse(query),
						),
					),
				{
					erp: { permission: ['cash_bank:read'] },
					detail: {
						description:
							'Posted cash in/out per period for a window, opening balances excluded (M01 dashboard)',
					},
				},
			)
			.get(
				'/cash-banks/transactions',
				async ({ query, erp }) =>
					okPaginated(
						await cashBank.listMovements({
							organizationId: erp.organizationId,
							...cashBankMovementListQuerySchema.parse(query),
						}),
					),
				{
					erp: { permission: ['cash_bank:read'] },
					detail: { description: 'Paginated cash/bank movement ledger' },
				},
			)
			.post(
				'/cash-banks/transactions/:id/reverse',
				async ({ params, body, erp }) =>
					ok(
						await cashBank.reverse(
							ctxOf(erp),
							ledgerIdParamSchema.parse(params).id,
							cashBankReversalSchema.parse(body),
						),
					),
				{
					erp: { permission: ['cash_bank:reverse'] },
					detail: {
						description:
							'Cancels a wrong manual movement with a reason (10-500 characters): mirrored journal, balance restored, audited. Movements of other documents are cancelled there (M09-16)',
					},
				},
			);
	}
}
