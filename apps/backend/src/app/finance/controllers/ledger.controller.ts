import { z } from 'zod';
import { fileOf, xlsxResponse } from '@shared/import';
import type { FinanceOpeningImportService, TOpeningBalanceImportResult } from '../services/opening-import.service';
import type { OpeningSubledgerService } from '../services/opening-subledger.service';
import { container } from 'tsyringe';
import { ErpAuthError, type ErpContext } from '@authorization/elysia-auth';
import {
	type IPermissionResolver,
	PERMISSION_RESOLVER_TOKEN,
} from '@authorization/permission-resolver';
import { parseRoleList } from '@ims-erp/common';
import type {
	TAccountingPeriodSelect,
	TCashBankAccountSelect,
	TCashBankTransactionSelect,
	TChartOfAccountSelect,
	TJournalEntrySelect,
	TJournalLineSelect,
	TOpeningBalanceSelect,
	TOpeningSubledgerItemSelect,
} from '@drizzle/schemas/finance.schema';
import { type AssertDoc, type DocFits, routeDoc, type TRawSuccess } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import type { TImportResult } from '@shared/import';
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
import type { TCashBankAccountWithLink, TCashFlowSummary } from '../contracts/cash-bank.repository.interface';
import type { TOpeningSubledgerImportResult } from '../contracts/opening-subledger.contract';
import {
	accountImportResultSchema,
	cashAccountSchema,
	cashAccountWithLinkSchema,
	cashMovementSchema,
	cashSummarySchema,
	cashTransferResultSchema,
	journalEntryDetailSchema,
	journalEntrySchema,
	journalPostingResultSchema,
	ledgerAccountSchema,
	ledgerOpeningBalanceSchema,
	ledgerOpeningSubledgerItemSchema,
	openingBalanceImportResultSchema,
	openingBalancePostResultSchema,
	openingSubledgerDiscardResultSchema,
	openingSubledgerImportResultSchema,
	openingSubledgerSummarySchema,
	periodRecordSchema,
} from '../contracts/ledger-response.contract';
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
import type { PostingService, TPostingResult } from '../services/posting.service';
import type { OpeningBalanceService } from '../services/opening-balance.service';
import type { CashBankService, TCashBankTransferResult } from '../services/cash-bank.service';

/** `/docs` must match what the ledger services return. */
export type TLedgerDocs = [
	AssertDoc<DocFits<TChartOfAccountSelect, typeof ledgerAccountSchema>>,
	AssertDoc<DocFits<TAccountingPeriodSelect, typeof periodRecordSchema>>,
	AssertDoc<DocFits<TJournalEntrySelect, typeof journalEntrySchema>>,
	AssertDoc<DocFits<TJournalEntrySelect & { lines: TJournalLineSelect[] }, typeof journalEntryDetailSchema>>,
	AssertDoc<DocFits<TPostingResult, typeof journalPostingResultSchema>>,
	AssertDoc<DocFits<TOpeningBalanceSelect, typeof ledgerOpeningBalanceSchema>>,
	AssertDoc<DocFits<{ entryId: string; rows: number }, typeof openingBalancePostResultSchema>>,
	AssertDoc<DocFits<TImportResult, typeof accountImportResultSchema>>,
	AssertDoc<DocFits<TOpeningBalanceImportResult, typeof openingBalanceImportResultSchema>>,
	AssertDoc<DocFits<TOpeningSubledgerItemSelect, typeof ledgerOpeningSubledgerItemSchema>>,
	AssertDoc<
		DocFits<Awaited<ReturnType<OpeningSubledgerService['summary']>>, typeof openingSubledgerSummarySchema>
	>,
	AssertDoc<DocFits<TOpeningSubledgerImportResult, typeof openingSubledgerImportResultSchema>>,
	AssertDoc<DocFits<{ removed: number }, typeof openingSubledgerDiscardResultSchema>>,
	AssertDoc<DocFits<TCashBankAccountSelect, typeof cashAccountSchema>>,
	AssertDoc<DocFits<TCashBankAccountWithLink, typeof cashAccountWithLinkSchema>>,
	AssertDoc<DocFits<TCashBankTransactionSelect, typeof cashMovementSchema>>,
	AssertDoc<DocFits<TCashBankTransferResult, typeof cashTransferResultSchema>>,
	AssertDoc<DocFits<TCashFlowSummary, typeof cashSummarySchema>>,
];

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const xlsxTemplate = (description: string): TRawSuccess => ({ raw: { status: 200, description, contentType: XLSX } });

/** Query of the as-of date every opening-balance import takes. */
const asOfSchema = z.object({ asOfDate: z.iso.date().describe('Cutover date (`YYYY-MM-DD`) the imported balances are dated') });
/** Query naming which sub-ledger an opening import or template is for. */
const subledgerLedgerSchema = z.object({ ledger: z.enum(['ar', 'ap']).describe('`ar` open customer invoices, `ap` open supplier bills') });
const subledgerImportSchema = subledgerLedgerSchema.extend({
	asOfDate: z.iso.date().describe('Cutover date (`YYYY-MM-DD`); document dates may not be after it'),
});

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

		/** Errors every route that posts a draft manual entry can answer. */
		const draftEntryErrors = {
			404: 'No accounting period exists for the entry date (`accounting.periodNotFound`), a line account does not exist (`accounting.accountNotFound`), or a cost centre does not exist (`accounting.costCenterNotFound`)',
			409: 'The period of the entry date is closed and the entry is not an adjusting one, or the period is locked (`accounting.periodLocked`)',
			422: 'The entry is not balanced or has fewer than two lines (`accounting.journalUnbalanced`); a line carries both or neither of debit and credit (`accounting.journalLineSide`); a line account is inactive or not postable (`accounting.accountInactive`, `accounting.accountNotPostable`); or a cost centre is inactive (`accounting.costCenterInactive`)',
		};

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
					detail: routeDoc({
						summary: 'List chart of accounts',
						description:
							'One page of the organization chart of accounts. Filter by account type, active and postable flags, a text search on code or name, or a comma-separated list of account ids (up to 100, for label lookups).',
						permission: ['chart_of_account:read'],
						query: accountListQuerySchema,
						response: ledgerAccountSchema,
						paginated: true,
					}),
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
					detail: routeDoc({
						summary: 'Get an account',
						description: 'One chart-of-accounts row.',
						permission: ['chart_of_account:read'],
						params: ledgerIdParamSchema,
						response: ledgerAccountSchema,
						errors: { 404: 'Account not found (`accounting.accountNotFound`)' },
					}),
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
					detail: routeDoc({
						summary: 'Create an account',
						description:
							'Adds an account to the chart. The code is unique per organization and cannot change afterwards; the level is derived from the parent account. The account is created active and is never a system account. Audited as `chart_of_account.created`.',
						permission: ['chart_of_account:create'],
						body: accountCreateSchema,
						status: 201,
						response: ledgerAccountSchema,
						successDescription: 'The new account',
						errors: {
							404: 'The parent account does not exist (`accounting.accountNotFound`)',
							409: 'The account code is already used (`accounting.accountCodeTaken`)',
						},
					}),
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
					detail: routeDoc({
						summary: 'Edit an account',
						description:
							'Changes the name, description, cash flow category, postable flag or active flag of an account (code, type and normal balance are fixed). At least one field is required. Once the account has journal lines its postable flag is frozen; deactivating needs a zero balance and no active posting rule pointing at the account, and a system account is never deactivated. Audited as `chart_of_account.updated`.',
						permission: ['chart_of_account:update'],
						params: ledgerIdParamSchema,
						body: accountUpdateSchema,
						response: ledgerAccountSchema,
						errors: {
							404: 'Account not found (`accounting.accountNotFound`)',
							409: 'The postable flag cannot change because the account has postings (`accounting.accountLocked`); the account cannot be deactivated because it is a system account or an active posting rule uses it (`accounting.accountInUse`) or its balance is not zero (`accounting.accountBalanceNotZero`)',
						},
					}),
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
					detail: routeDoc({
						summary: 'Deactivate an account',
						description:
							'Soft-deactivates an account: nothing is deleted. Allowed only for a non-system account with a zero balance and no active posting rule on it. An account with postings keeps its postable flag (frozen); an unused one is also made non-postable. Returns the deactivated account. Audited as `chart_of_account.archived`.',
						permission: ['chart_of_account:archive'],
						params: ledgerIdParamSchema,
						response: ledgerAccountSchema,
						errors: {
							404: 'Account not found (`accounting.accountNotFound`)',
							409: 'The account is a system account or an active posting rule uses it (`accounting.accountInUse`), or its balance is not zero (`accounting.accountBalanceNotZero`)',
						},
					}),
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
					detail: routeDoc({
						summary: 'List accounting periods',
						description: 'One page of the accounting periods (one per calendar month) of the organization.',
						permission: ['accounting_period:read'],
						query: periodListQuerySchema,
						response: periodRecordSchema,
						paginated: true,
					}),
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
					detail: routeDoc({
						summary: 'Ensure an accounting period exists',
						description:
							'Creates the open period of a month, or returns the existing one unchanged: it never fails because the month already exists, and answers 201 either way. A period is also created implicitly when needed.',
						permission: ['accounting_period:create'],
						body: periodCreateSchema,
						status: 201,
						response: periodRecordSchema,
						successDescription: 'The period of the month (new, or the existing one)',
					}),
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
					detail: routeDoc({
						summary: 'Close, lock or reopen an accounting period',
						description:
							'Moves a period along `open → closed → locked`, and back to `open` from `closed` or `locked`. Closing writes the per-account balance snapshot first. Locking is refused while manual journals are still draft, submitted or approved, or while deferred revenue is not amortised through the period. Reopening (`to: open`) needs the extra permission `accounting_period:reopen` (owner only), a `reason` of at least 5 characters, and writes its audit row in the same transaction. Every change is audited.',
						permission: ['accounting_period:close'],
						params: ledgerIdParamSchema,
						body: periodTransitionSchema,
						response: periodRecordSchema,
						successDescription: 'The period in its new status',
						errors: {
							403: 'Reopening (`to: open`) without the permission `accounting_period:reopen`',
							404: 'Period not found (`accounting.periodNotFound`)',
							409: 'The status change is not allowed from the current status (`accounting.periodTransition`); locking is blocked by unposted journal entries (`accounting.periodLockBlocked`) or by deferred revenue not yet amortised (`accounting.deferredRevenuePending`)',
							422: 'Reopening without a reason of at least 5 characters (`accounting.periodReopenReasonRequired`)',
						},
					}),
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
					detail: routeDoc({
						summary: 'List journal entries',
						description:
							'One page of journal entries, newest first, without their lines. Filter by period (`year`, `month`) or status. Entries posted by other modules appear here too (see `sourceModule`).',
						permission: ['journal:read'],
						query: journalEntryListQuerySchema,
						response: journalEntrySchema,
						paginated: true,
					}),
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
					detail: routeDoc({
						summary: 'Get a journal entry',
						description: 'One journal entry with its lines.',
						permission: ['journal:read'],
						params: ledgerIdParamSchema,
						response: journalEntryDetailSchema,
						errors: {
							409: 'Entry not found: this route answers an unknown id with the transition error (`accounting.journalTransition`), not a 404',
						},
					}),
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
					detail: routeDoc({
						summary: 'Create a draft manual journal entry',
						description:
							'The maker enters a manual entry as a `draft` (no number yet, nothing reaches the ledger). The lines must balance, each carry exactly one of debit or credit, and post to active, postable accounts; the period of the entry date must accept the entry (an `open` period accepts it, a `closed` one only an adjusting entry). Audited as `journal.drafted`. Next: submit it for approval.',
						permission: ['journal:create'],
						body: journalEntryCreateSchema,
						status: 201,
						response: journalEntryDetailSchema,
						successDescription: 'The draft entry with its lines',
						errors: draftEntryErrors,
					}),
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
					detail: routeDoc({
						summary: 'Rewrite a draft journal entry',
						description:
							'Replaces the date, description, adjusting flag and all lines of an entry that is still `draft`. The body is the same as when creating it and is validated the same way. Audited as `journal.updated`.',
						permission: ['journal:update'],
						params: ledgerIdParamSchema,
						body: journalEntryCreateSchema,
						response: journalEntryDetailSchema,
						successDescription: 'The rewritten draft with its lines',
						errors: {
							...draftEntryErrors,
							404: `Entry not found (\`accounting.journalEntryNotFound\`); or, for the new content: ${draftEntryErrors[404]}`,
							409: `The entry is not a draft (\`accounting.journalTransition\`); or, for the new date: ${draftEntryErrors[409]}`,
						},
					}),
				},
			)
			.post(
				'/ledger/journal/:id/submit',
				async ({ params, erp }) =>
					ok(await manualJournals.submit(ctxOf(erp), ledgerIdParamSchema.parse(params).id)),
				{
					erp: { permission: ['journal:submit'] },
					detail: routeDoc({
						summary: 'Submit a journal entry for approval',
						description: 'Moves a `draft` entry to `submitted`, waiting for a checker. Audited as `journal.submitted`.',
						permission: ['journal:submit'],
						params: ledgerIdParamSchema,
						response: journalEntrySchema,
						errors: {
							404: 'Entry not found (`accounting.journalEntryNotFound`)',
							409: 'The entry is not a draft (`accounting.journalTransition`)',
						},
					}),
				},
			)
			.post(
				'/ledger/journal/:id/approve',
				async ({ params, erp }) =>
					ok(await manualJournals.approve(ctxOf(erp), ledgerIdParamSchema.parse(params).id)),
				{
					erp: { permission: ['journal:approve'] },
					detail: routeDoc({
						summary: 'Approve and post a journal entry',
						description:
							'Maker-checker: approves a `submitted` entry and posts it in the same transaction. The lines and the period are validated again, the journal number is assigned, and approver and poster are stamped. The preparer of the entry cannot approve it. Audited as `journal.approved`.',
						permission: ['journal:approve'],
						params: ledgerIdParamSchema,
						response: journalEntrySchema,
						successDescription: 'The posted entry',
						errors: {
							403: 'The caller prepared this entry and cannot approve it (`accounting.journalSelfApproval`)',
							404: 'Entry not found (`accounting.journalEntryNotFound`); or, on posting, the period of the entry date does not exist (`accounting.periodNotFound`)',
							409: 'The entry is not submitted (`accounting.journalTransition`), or its period is closed or locked (`accounting.periodLocked`)',
							422: 'On posting, the lines no longer pass validation: unbalanced, or an account became inactive or not postable (`accounting.journalUnbalanced`, `accounting.accountInactive`, `accounting.accountNotPostable`)',
						},
					}),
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
					detail: routeDoc({
						summary: 'Reject a submitted journal entry',
						description:
							'The checker sends a `submitted` entry back to `draft` with a reason (kept in the audit log as `journal.rejected`). The maker can then edit and resubmit it.',
						permission: ['journal:approve'],
						params: ledgerIdParamSchema,
						body: journalRejectSchema,
						response: journalEntrySchema,
						successDescription: 'The entry, back in `draft`',
						errors: {
							404: 'Entry not found (`accounting.journalEntryNotFound`)',
							409: 'The entry is not submitted (`accounting.journalTransition`)',
						},
					}),
				},
			)
			.post(
				'/ledger/journal/:id/void',
				async ({ params, erp }) =>
					ok(await manualJournals.void(ctxOf(erp), ledgerIdParamSchema.parse(params).id)),
				{
					erp: { permission: ['journal:update'] },
					detail: routeDoc({
						summary: 'Void a draft or submitted journal entry',
						description:
							'Discards an entry that was never posted: status `void`, no number, nothing in the ledger. A posted entry cannot be voided: reverse it instead. Audited as `journal.voided`.',
						permission: ['journal:update'],
						params: ledgerIdParamSchema,
						response: journalEntrySchema,
						errors: {
							404: 'Entry not found (`accounting.journalEntryNotFound`)',
							409: 'The entry is neither draft nor submitted (`accounting.journalTransition`)',
						},
					}),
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
					detail: routeDoc({
						summary: 'Reverse a posted journal entry',
						description:
							'Posts a mirrored entry (debit and credit swapped) and marks the original `reversed`: append-only, nothing is edited. The reason is required and becomes the description of the reversal. While the original period is open the reversal takes the original date, or a later `entryDate` you give; when that period is closed or locked it lands on the first day of the next open period (or on your date). A reversal happens once per entry. Entries posted by a cash/bank movement or fund transfer cannot be reversed here: cancel the movement instead. Audited as `journal.reversed`.',
						permission: ['journal:reverse'],
						params: ledgerIdParamSchema,
						body: journalReversalCreateSchema,
						response: journalPostingResultSchema,
						successDescription: 'The mirror entry and its lines',
						errors: {
							404: 'Entry not found (`accounting.journalEntryNotFound`), or the period of the reversal date does not exist (`accounting.periodNotFound`)',
							409: 'The entry was already reversed (`accounting.journalAlreadyReversed`); it is not posted (`accounting.journalTransition`); the requested date is before the original date (`accounting.reversalPeriodLocked`); the reversal period is closed or locked (`accounting.periodLocked`); no open period exists to carry it (`accounting.noOpenPeriodForReversal`); or the entry belongs to a cash/bank movement (`accounting.journalReverseViaCashBank`)',
						},
					}),
				},
			)
			/* ---------------- opening balances (F3) ---------------- */
			.get(
				'/ledger/opening-balances',
				async ({ erp }) =>
					ok(await openingBalances.list(erp.organizationId)),
				{
					erp: { permission: ['journal:read'] },
					detail: routeDoc({
						summary: 'List opening-balance rows',
						description: 'Every opening-balance row of the organization, draft and posted. Rows are drafts (`postedAt` null) until the whole batch is posted.',
						permission: ['journal:read'],
						response: ledgerOpeningBalanceSchema.array(),
					}),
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
					detail: routeDoc({
						summary: 'Add an opening-balance row',
						description:
							'Adds a draft row for an (account, as-of date). When a draft row already exists for that pair it is overwritten with the new amounts (and the description is kept when none is sent), and answered 201 as well. Nothing reaches the ledger until the batch is posted.',
						permission: ['journal:create'],
						body: openingBalanceRowSchema,
						status: 201,
						response: ledgerOpeningBalanceSchema,
						successDescription: 'The draft row',
						errors: {
							404: 'The account does not exist (`accounting.accountNotFound`)',
							409: 'The row for this account and date was already posted (`accounting.openingBalanceAlreadyPosted`)',
						},
					}),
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
					detail: routeDoc({
						summary: 'Edit a draft opening-balance row',
						description: 'Changes the amounts or description of a draft row; at least one field is required. Posted rows are immutable: correct them with a journal reversal.',
						permission: ['journal:update'],
						params: ledgerIdParamSchema,
						body: openingBalanceUpdateSchema,
						response: ledgerOpeningBalanceSchema,
						errors: {
							404: 'Row not found or not editable (`accounting.openingBalanceLocked`)',
							409: 'The row was already posted (`accounting.openingBalanceAlreadyPosted`)',
						},
					}),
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
					detail: routeDoc({
						summary: 'Remove a draft opening-balance row',
						description: 'Removes a draft row. Posted rows cannot be removed. The success answer carries no `data`.',
						permission: ['journal:update'],
						params: ledgerIdParamSchema,
						response: z.null().describe('No payload'),
						errors: {
							404: 'Row not found or not editable (`accounting.openingBalanceLocked`)',
							409: 'The row was already posted (`accounting.openingBalanceAlreadyPosted`)',
						},
					}),
				},
			)
			.post(
				'/ledger/opening-balances/post',
				async ({ erp }) =>
					ok(await openingBalances.post(ctxOf(erp))),
				{
					erp: { permission: ['journal:post'] },
					detail: routeDoc({
						summary: 'Post the opening-balance batch',
						description:
							'Posts every draft row as ONE journal entry dated the batch as-of date, stamps the rows as posted, and turns the AR/AP opening detail into open items and supplier bills, all in one transaction. Once only: afterwards the rows are immutable. Rules: at least one draft row, all rows share one as-of date, debits equal credits, the AR/AP opening detail ties to its control accounts (when the detail exists), and the period of the as-of date must exist and be open.',
						permission: ['journal:post'],
						response: openingBalancePostResultSchema,
						successDescription: 'The posted journal entry and how many rows it covered',
						errors: {
							404: 'There is no draft row, or the draft rows do not share one as-of date (`accounting.openingBalanceLocked`); or the period of the as-of date does not exist (`accounting.periodNotFound`)',
							409: 'The period of the as-of date is closed or locked (`accounting.periodLocked`)',
							422: 'Debits and credits differ (`accounting.journalUnbalanced`); the AR/AP opening detail does not tie to its control account (`accounting.openingSubledgerMismatch`) or carries another as-of date (`accounting.openingSubledgerDate`)',
						},
					}),
				},
			)

			/* ---------------- sub-ledger opening balances (ERP-0142) ---------------- */
			.get('/ledger/opening-balances/subledger', async ({ erp }) => ok(await subledger.summary(erp.organizationId)), {
				erp: { permission: ['journal:read'] },
				detail: routeDoc({
					summary: 'Get the AR/AP opening detail and its tie-out',
					description:
						'The imported AR and AP opening rows plus, per ledger, whether their draft total equals the draft opening amount of the control account (found through the `receivable` / `payable` posting rule). The opening batch cannot post while a ledger is untied.',
					permission: ['journal:read'],
					response: openingSubledgerSummarySchema,
				}),
			})
			.get(
				'/ledger/opening-balances/subledger/template',
				async ({ query }) => {
					const { ledger } = subledgerLedgerSchema.parse(query);
					return xlsxResponse(await subledger.template(ledger), ledger === 'ar' ? 'template-piutang-awal.xlsx' : 'template-utang-awal.xlsx');
				},
				{
					erp: { permission: ['journal:read'] },
					detail: routeDoc({
						summary: 'Download the AR or AP opening import template',
						description: 'An Excel template (`.xlsx`) with the columns of the AR (`ledger=ar`) or AP (`ledger=ap`) opening import and one example row.',
						permission: ['journal:read'],
						query: subledgerLedgerSchema,
						response: xlsxTemplate('The template workbook'),
					}),
				},
			)
			// PH-IMPOR (NM-1, NM-2): chart of accounts and opening balances, all rows or none.
			.get('/ledger/accounts/import/template', async () => xlsxResponse(await openingImport.accountTemplate(), 'template-akun.xlsx'), {
				erp: { permission: ['chart_of_account:create'] },
				detail: routeDoc({
					summary: 'Download the chart-of-accounts import template',
					description: 'An Excel template (`.xlsx`) with the columns of the chart-of-accounts import and two example rows.',
					permission: ['chart_of_account:create'],
					response: xlsxTemplate('The template workbook'),
				}),
			})
			.post(
				'/ledger/accounts/import',
				async ({ body, erp }) => ok(await openingImport.importAccounts(ctxOf(erp), fileOf(body))),
				{
					erp: { permission: ['chart_of_account:create'] },
					detail: routeDoc({
						summary: 'Import accounts from a spreadsheet',
						description:
							'Adds accounts from the template (`.xlsx` or `.csv`, up to 2 MB and 2000 rows). All rows or none: when any row has an error nothing is imported and the errors are returned with a 200. An account code that already exists is a row error, so a core account is never overwritten; a parent is an existing account or a row above it in the same file.',
						permission: ['chart_of_account:create'],
						upload: { field: 'file', description: 'The filled-in template (`.xlsx` or `.csv`)' },
						response: accountImportResultSchema,
						successDescription: '`imported` accounts created, or `errors` per row (then nothing was imported)',
						errors: {
							422: 'The file is not `.xlsx` or `.csv`, is larger than 2 MB, is empty, or has more than 2000 rows (`import.type`, `import.size`, `import.empty`, `import.tooMany`)',
						},
					}),
				},
			)
			.get(
				'/ledger/opening-balances/import/template',
				async () => xlsxResponse(await openingImport.openingBalanceTemplate(), 'template-saldo-awal.xlsx'),
				{
					erp: { permission: ['journal:read'] },
					detail: routeDoc({
						summary: 'Download the opening-balance import template',
						description: 'An Excel template (`.xlsx`) with the columns of the opening-balance import (account code, debit, credit, description) and two example rows.',
						permission: ['journal:read'],
						response: xlsxTemplate('The template workbook'),
					}),
				},
			)
			.post(
				'/ledger/opening-balances/import',
				async ({ query, body, erp }) =>
					ok(await openingImport.importOpeningBalances(ctxOf(erp), asOfSchema.parse(query).asOfDate, fileOf(body))),
				{
					erp: { permission: ['journal:create'] },
					detail: routeDoc({
						summary: 'Import opening balances from a spreadsheet',
						description:
							'Replaces the unposted opening-balance drafts with the rows of the template (`.xlsx` or `.csv`, up to 2 MB and 2000 rows), all dated `asOfDate`. Each row names an active, postable account and either a debit or a credit. All rows or none: when any row has an error nothing changes and the errors are returned with a 200. Refused once an opening batch is posted. The batch is still posted from its own route, which checks that it balances.',
						permission: ['journal:create'],
						query: asOfSchema,
						upload: { field: 'file', description: 'The filled-in template (`.xlsx` or `.csv`)' },
						response: openingBalanceImportResultSchema,
						successDescription: '`imported` draft rows written, or `errors` per row (then nothing changed)',
						errors: {
							409: 'An opening batch was already posted (`accounting.openingBalanceAlreadyPosted`)',
							422: 'The file is not `.xlsx` or `.csv`, is larger than 2 MB, is empty, or has more than 2000 rows (`import.type`, `import.size`, `import.empty`, `import.tooMany`)',
						},
					}),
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
					detail: routeDoc({
						summary: 'Import the open AR invoices or AP bills at cutover',
						description:
							'Imports the open customer invoices (`ledger=ar`) or supplier bills (`ledger=ap`) as draft opening detail from the template (`.xlsx` or `.csv`, up to 2 MB and 5000 rows), replacing the ledger unposted drafts. All rows or none: when any row has an error nothing changes and the errors are returned with a 200. The detail is turned into open items when the opening batch is posted and must tie to the control account then. Refused once the ledger has posted opening detail.',
						permission: ['journal:create'],
						query: subledgerImportSchema,
						upload: { field: 'file', description: 'The filled-in template (`.xlsx` or `.csv`)' },
						response: openingSubledgerImportResultSchema,
						successDescription: '`imported` rows written, or `errors` per row (then nothing changed)',
						errors: {
							409: 'This ledger already has posted opening detail (`accounting.openingSubledgerPosted`)',
							422: 'The file is not `.csv` or `.xlsx`, is empty, is larger than 2 MB, or has more than 5000 rows (`accounting.openingSubledgerFile.type`, `.empty`, `.size`, `.tooMany`)',
						},
					}),
				},
			)
			.post(
				'/ledger/opening-balances/subledger/discard',
				async ({ query, erp }) => ok(await subledger.discard(erp.organizationId, subledgerLedgerSchema.parse(query).ledger)),
				{
					erp: { permission: ['journal:update'] },
					detail: routeDoc({
						summary: 'Discard the unposted AR/AP opening detail',
						description: 'Soft-deletes the draft opening rows of one ledger (`ledger=ar` or `ap`). Posted rows are untouched. Returns how many rows were discarded.',
						permission: ['journal:update'],
						query: subledgerLedgerSchema,
						response: openingSubledgerDiscardResultSchema,
					}),
				},
			)			/* ---------------- cash/bank (F3) ---------------- */
			.get(
				'/cash-banks/accounts',
				async ({ erp }) =>
					ok(await cashBank.listAccounts(erp.organizationId)),
				{
					erp: { permission: ['cash_bank:read'] },
					detail: routeDoc({
						summary: 'List cash and bank accounts',
						description: 'Every cash/bank account of the organization with its balance and the general-ledger account it posts to (`glAccountId`, null when never linked). Not paginated.',
						permission: ['cash_bank:read'],
						response: cashAccountWithLinkSchema.array(),
					}),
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
					detail: routeDoc({
						summary: 'Get a cash or bank account',
						description: 'One cash/bank account. Unlike the list it does not carry the general-ledger link.',
						permission: ['cash_bank:read'],
						params: ledgerIdParamSchema,
						response: cashAccountSchema,
						errors: { 404: 'Account not found (`accounting.cashBankAccountNotFound`)' },
					}),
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
					detail: routeDoc({
						summary: 'Create a cash or bank account',
						description:
							'Creates an account that money moves through. The general-ledger link (`glAccountId`) is optional here but required before the first movement. `openingBalance` is informational: the ledger stays the source of truth through the opening-balance journal. A new primary account displaces the previous primary of the same invoice usage.',
						permission: ['cash_bank:create'],
						body: cashBankAccountCreateSchema,
						status: 201,
						response: cashAccountSchema,
						successDescription: 'The new account',
						errors: { 409: 'The account code is already used (`accounting.cashBankAccountCodeTaken`)' },
					}),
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
					detail: routeDoc({
						summary: 'Edit a cash or bank account',
						description:
							'Changes the descriptive fields, primary flag, active flag or the general-ledger link of an account; at least one field is required. `glAccountId: null` removes the link. Promoting an account to primary demotes the other primary of the same invoice usage. The answer is the account row without the link.',
						permission: ['cash_bank:update'],
						params: ledgerIdParamSchema,
						body: cashBankAccountUpdateSchema,
						response: cashAccountSchema,
						errors: { 404: 'Account not found (`accounting.cashBankAccountNotFound`)' },
					}),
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
					detail: routeDoc({
						summary: 'Post a manual cash movement',
						description:
							'Records money in or out of an account and posts its journal in the same transaction: money in debits the cash GL account and credits `counterpartAccountId`, money out does the reverse. The balance is updated and the movement is numbered. The account must be active and linked to a GL account, and an outgoing movement may not take the balance below zero.',
						permission: ['cash_bank:create'],
						body: cashBankMovementSchema,
						status: 201,
						response: cashMovementSchema,
						successDescription: 'The posted movement',
						errors: {
							404: 'The cash/bank account does not exist (`accounting.cashBankAccountNotFound`); or the journal cannot be posted: no period for the date (`accounting.periodNotFound`) or the counterpart account does not exist (`accounting.accountNotFound`)',
							409: 'The period of the date is closed or locked (`accounting.periodLocked`)',
							422: 'The account is inactive (`accounting.cashBankAccountInactive`) or has no general-ledger link (`accounting.cashBankLinkRequired`); an outgoing movement exceeds the balance (`accounting.cashBankInsufficientFunds`); or the counterpart account is inactive or not postable (`accounting.accountInactive`, `accounting.accountNotPostable`)',
						},
					}),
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
					detail: routeDoc({
						summary: 'Transfer funds between two cash/bank accounts',
						description:
							'Moves money from one account to another in one transaction: one journal, an `out` movement on the source and an `in` movement on the destination. Both accounts must be active and linked to different general-ledger accounts, and the source balance may not go below zero.',
						permission: ['cash_bank:create'],
						body: cashBankTransferSchema,
						status: 201,
						response: cashTransferResultSchema,
						successDescription: 'Both movements and the transfer id',
						errors: {
							404: 'A cash/bank account does not exist (`accounting.cashBankAccountNotFound`); or the journal cannot be posted: no period for the date (`accounting.periodNotFound`)',
							409: 'The period of the date is closed or locked (`accounting.periodLocked`)',
							422: 'Source and destination are the same account (`accounting.cashBankTransferSameAccount`) or post to the same general-ledger account (`accounting.cashBankTransferSameLedger`); an account is inactive (`accounting.cashBankAccountInactive`) or has no link (`accounting.cashBankLinkRequired`); or the source balance is too low (`accounting.cashBankInsufficientFunds`)',
						},
					}),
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
					detail: routeDoc({
						summary: 'Summarise cash in and out',
						description:
							'Posted cash in and out per month or day over a window (`from`..`to`, inclusive, business dates), zero-filled, with totals and the net. Opening balances never count. Feeds the dashboard.',
						permission: ['cash_bank:read'],
						query: cashBankSummaryQuerySchema,
						response: cashSummarySchema,
					}),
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
					detail: routeDoc({
						summary: 'List cash and bank movements',
						description: 'One page of the movement ledger, optionally of one account (`cashBankAccountId`).',
						permission: ['cash_bank:read'],
						query: cashBankMovementListQuerySchema,
						response: cashMovementSchema,
						paginated: true,
					}),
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
					detail: routeDoc({
						summary: 'Cancel a manual cash movement',
						description:
							'Cancels a wrong manual movement with a reason of 10 to 500 characters: posts the mirrored journal, restores the account balance and marks the movement `reversed`, audited, in one transaction. A fund transfer is cancelled as a whole (both movements). Movements produced by another document (payment, receipt, gateway settlement, bank reconciliation, tax or payroll payment) are cancelled from that document. Returns the cancelled movement.',
						permission: ['cash_bank:reverse'],
						params: ledgerIdParamSchema,
						body: cashBankReversalSchema,
						response: cashMovementSchema,
						successDescription: 'The movement, now `reversed`',
						errors: {
							404: 'Movement not found (`accounting.cashBankTransactionNotFound`), or its account or journal cannot be found (`accounting.cashBankAccountNotFound`, `accounting.journalEntryNotFound`)',
							409: 'The movement was already cancelled (`accounting.cashBankTransactionAlreadyReversed`), is not posted (`accounting.cashBankTransactionNotPosted`), was created by another document (`accounting.cashBankReverseFromSource`), or is matched in a bank reconciliation (`accounting.cashBankTransactionReconciled`)',
							422: 'The reason is not 10 to 500 characters (`accounting.cashBankReversalReasonRequired`); the account is inactive (`accounting.cashBankAccountInactive`); or cancelling would take the balance below zero (`accounting.cashBankInsufficientFunds`)',
						},
					}),
				},
			);
	}
}
