import {
	AGREEMENT_KINDS,
	AGREEMENT_STATUSES,
	FUND_DIRECTIONS,
	FUND_SOURCES,
	FUND_TRANSACTION_STATUSES,
	INVESTOR_STATUSES,
	LOAN_RETURN_TYPES,
	type TAgreementSelect,
	type TFundTransactionSelect,
	type TLoanInstallmentSelect,
} from '@drizzle/schemas/investor.schema';
import { z } from 'zod';

/**
 * HTTP contracts and views of the investor core (ERP-0254, part B1).
 *
 * @remarks
 * Money is IDR minor units (integers), business dates Jakarta `YYYY-MM-DD`,
 * percentages basis points. The investor tables are company-wide; the finance
 * and payment calls take the organization of the request (`erp` guard).
 */

/** Positive IDR minor units. */
const money = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const nonNegativeMoney = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const optionalText = (max: number, description?: string) => {
	const schema = z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => value || null);
	return description ? schema.describe(description) : schema;
};
const page = {
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1 to 100'),
};

/** `:id` path parameter. */
export const investorIdParamSchema = z.object({ id: z.uuid().describe('Record id (uuid)') });

/** A reason for a refusal, cancellation or deactivation (≥ 3 characters). */
export const investorReasonSchema = z.object({ reason: z.string().trim().min(3).max(500).describe('Why (3 to 500 characters)') });

/* ---------------------------------------------------------------- investors */

export const investorListQuerySchema = z.object({
	search: z.string().trim().max(100).optional().describe('Case-insensitive part of the name, code or email'),
	status: z.enum(INVESTOR_STATUSES).optional().describe('Only investors in this status'),
	...page,
});
export type TInvestorListQuery = z.output<typeof investorListQuerySchema>;

/** Profile fields the owner edits. */
const profile = {
	name: z.string().trim().min(1).max(200).describe('Investor name'),
	email: z.email().trim().max(254).transform((value) => value.toLowerCase()).describe('Email, stored lower-cased; must not belong to another investor. The portal invitation is sent here'),
	phone: optionalText(32, 'Phone number'),
	taxId: optionalText(32, 'Tax id (NPWP)'),
	address: optionalText(1000, 'Address'),
	bankName: optionalText(100, 'Bank of the investor'),
	bankAccountNumber: optionalText(64, 'Bank account number'),
	bankAccountHolder: optionalText(200, 'Bank account holder'),
	notes: optionalText(2000, 'Internal notes'),
};

/** How received money is recorded: date, the cash/bank account it landed in, an optional proof. */
const receipt = {
	effectiveDate: z.iso.date().describe('Business date `YYYY-MM-DD` the money arrived'),
	cashBankAccountId: z.uuid().describe('Cash/bank account the money landed in'),
	proofDocumentId: z.uuid().nullish().transform((value) => value ?? null).describe('Transfer proof in the document module, optional'),
};

export const investorCreateSchema = z.object({
	...profile,
	initialCapital: z
		.object({ amount: money.describe('Initial capital in IDR minor units'), ...receipt, note: optionalText(500, 'Note of the capital deposit') })
		.describe('The capital the investor starts with: recorded as a received deposit'),
	sendInvitation: z.boolean().default(false).describe('Send the portal invitation right after registering'),
});
export type TInvestorCreateBody = z.output<typeof investorCreateSchema>;

export const investorUpdateSchema = z
	.object(profile)
	.partial()
	.refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update' });
export type TInvestorUpdateBody = z.output<typeof investorUpdateSchema>;

/** Portal state shown in the lists: no login, invitation pending, or a claimed login. */
export type TInvestorPortalStatus = 'none' | 'invited' | 'active';

export type TInvestorListItem = {
	id: string;
	code: string;
	name: string;
	email: string;
	phone: string | null;
	status: (typeof INVESTOR_STATUSES)[number];
	userId: string | null;
	portalStatus: TInvestorPortalStatus;
	capitalBalance: number;
	loanOutstanding: number;
	projectFundActive: number;
	createdAt: Date;
};

export type TInvestorInvitationView = {
	id: string;
	status: string;
	expiresAt: Date;
	deliveryFailed: boolean;
};

export type TInvestorDetail = TInvestorListItem & {
	taxId: string | null;
	address: string | null;
	bankName: string | null;
	bankAccountNumber: string | null;
	bankAccountHolder: string | null;
	notes: string | null;
	capitalAgreementId: string | null;
	/** Capital still free to withdraw: balance − pending withdrawals (decision 3). */
	availableCapital: number;
	pendingWithdrawals: number;
	invitation: TInvestorInvitationView | null;
};

export type TInvestorSummary = {
	capitalTotal: number;
	loanOutstanding: number;
	projectFundActive: number;
	pendingRequests: number;
	installmentsDue7d: number;
	installmentsOverdue: number;
};

/* --------------------------------------------------------------- agreements */

export const agreementListQuerySchema = z.object({
	investorId: z.uuid().optional().describe('Only agreements of this investor'),
	kind: z.enum(AGREEMENT_KINDS).optional().describe('Only this kind of agreement'),
	status: z.enum(AGREEMENT_STATUSES).optional().describe('Only agreements in this status'),
	...page,
});
export type TAgreementListQuery = z.output<typeof agreementListQuerySchema>;

/** Flat loan terms (G14); one of rate or amount, by return type. */
const loanTerms = z.object({
	principalAmount: money.describe('Loan principal in IDR minor units'),
	returnType: z.enum(LOAN_RETURN_TYPES).describe('`percent_per_year` needs `returnRateBps`; `fixed_amount` needs `returnAmount`'),
	returnRateBps: z.number().int().min(0).max(100_000).nullish().describe('Yearly return in basis points (for `percent_per_year`)'),
	returnAmount: nonNegativeMoney.nullish().describe('Whole return over the loan in IDR minor units (for `fixed_amount`)'),
	installmentCount: z.number().int().min(1).max(360).describe('Number of monthly installments, 1 to 360'),
	firstDueDate: z.iso.date().describe('Business date `YYYY-MM-DD` of installment 1; the next ones fall monthly on the same day'),
});
export const loanSchedulePreviewSchema = loanTerms.refine(
	(value) => (value.returnType === 'percent_per_year' ? value.returnRateBps != null : value.returnAmount != null),
	{ message: 'Enter the yearly rate or the fixed return of the loan', path: ['returnType'] },
);
export type TLoanTermsBody = z.output<typeof loanSchedulePreviewSchema>;

const loanAgreementSchema = loanTerms.extend({
	kind: z.literal('loan'),
	investorId: z.uuid().describe('Investor lending the money; must be active'),
	signedOn: z.iso.date().describe('Business date `YYYY-MM-DD` the agreement was signed'),
	notes: optionalText(2000, 'Notes'),
});

const projectFundAgreementSchema = z.object({
	kind: z.literal('project_fund'),
	investorId: z.uuid().describe('Investor funding the project; must be active'),
	signedOn: z.iso.date().describe('Business date `YYYY-MM-DD` the agreement was signed'),
	projectId: z.uuid().describe('Project that is funded; it must exist'),
	committedAmount: money.describe('Amount the investor commits in IDR minor units'),
	marginShareBps: z.number().int().min(1).max(10_000).describe("Investor's share of the project margin in basis points, 1 to 10000"),
	notes: optionalText(2000, 'Notes'),
});

export const agreementCreateSchema = z
	.discriminatedUnion('kind', [loanAgreementSchema, projectFundAgreementSchema])
	.refine(
		(value) =>
			value.kind !== 'loan' ||
			(value.returnType === 'percent_per_year' ? value.returnRateBps != null : value.returnAmount != null),
		{ message: 'Enter the yearly rate or the fixed return of the loan', path: ['returnType'] },
	);
export type TAgreementCreateBody = z.output<typeof agreementCreateSchema>;

export const agreementActivateSchema = z.object(receipt);
export type TAgreementActivateBody = z.output<typeof agreementActivateSchema>;

export type TAgreementView = TAgreementSelect & {
	investorName: string;
	investorCode: string;
	projectCode: string | null;
	projectTitle: string | null;
	/** Σ received deposits of the agreement. */
	receivedAmount: number;
	/** Loans: principal of the installments not paid yet; null otherwise. */
	outstanding: number | null;
};

export type TInstallmentView = TLoanInstallmentSelect & { overdue: boolean };

/* -------------------------------------------------------------------- funds */

export const fundListQuerySchema = z.object({
	investorId: z.uuid().optional().describe('Only transactions of this investor'),
	status: z.enum(FUND_TRANSACTION_STATUSES).optional().describe('Only transactions in this status'),
	direction: z.enum(FUND_DIRECTIONS).optional().describe('`in` (deposit) or `out` (withdrawal)'),
	source: z.enum(FUND_SOURCES).optional().describe('Only transactions from this source'),
	...page,
});
export type TFundListQuery = z.output<typeof fundListQuerySchema>;

/** Owner entry: a capital deposit (received at once) or a withdrawal (approved at once). */
export const fundCreateSchema = z.discriminatedUnion('direction', [
	z.object({
		direction: z.literal('in').describe('A capital deposit received at once'),
		investorId: z.uuid().describe('Active investor with an active capital agreement'),
		amount: money.describe('Amount in IDR minor units'),
		...receipt,
		note: optionalText(500, 'Note'),
	}),
	z.object({
		direction: z.literal('out').describe('A capital withdrawal approved at once; it waits for Finance to pay it'),
		investorId: z.uuid().describe('Active investor with an active capital agreement'),
		amount: money.describe('Amount in IDR minor units; at most the capital still available'),
		note: optionalText(500, 'Note'),
	}),
]);
export type TFundCreateBody = z.output<typeof fundCreateSchema>;

/** Deposit approval needs where/when the money arrived; a withdrawal approval sends `{}`. */
export const fundApproveSchema = z.object({
	effectiveDate: z.iso.date().optional().describe('Deposits only (required): business date the money arrived'),
	cashBankAccountId: z.uuid().optional().describe('Deposits only (required): cash/bank account the money landed in'),
});
export type TFundApproveBody = z.output<typeof fundApproveSchema>;

/**
 * A request made from the investor portal (part B3 calls
 * `InvestorFundService.requestFromPortal`). A deposit needs the stored proof.
 */
export type TPortalFundRequestInput = {
	direction: 'in' | 'out';
	amount: number;
	/** Business date the investor says the transfer was made (deposits). */
	transferDate?: string | null;
	note?: string | null;
	/** `document.documents.id` of the transfer proof; required for a deposit. */
	proofDocumentId?: string | null;
};

export type TFundTransactionView = TFundTransactionSelect & {
	investorName: string;
	investorCode: string;
	agreementKind: (typeof AGREEMENT_KINDS)[number];
	agreementCode: string;
};

/* ------------------------------------------------------------------ payouts */

/** How Finance pays a withdrawal or an installment. */
export const investorPayoutSchema = z.object({
	paymentDate: z.iso.date().describe('Business date `YYYY-MM-DD` of the payment'),
	cashBankAccountId: z.uuid().describe('Cash/bank account the money is paid from'),
	paymentMethod: z.enum(['bank_transfer', 'cash', 'e_wallet', 'cheque']).default('bank_transfer').describe('How it is paid; `bank_transfer` when omitted'),
	referenceNumber: optionalText(100, 'Bank or cheque reference'),
});
export type TInvestorPayoutBody = z.output<typeof investorPayoutSchema>;

/** One installment as the payables list shows it. */
export type TInstallmentPayable = TLoanInstallmentSelect & {
	overdue: boolean;
	investorId: string;
	investorName: string;
	investorCode: string;
	agreementCode: string;
};

/** What Finance has to pay (`GET /investors/payables`). B2 fills the last two lists. */
export type TInvestorPayables = {
	withdrawals: TFundTransactionView[];
	installments: TInstallmentPayable[];
	/** Pending lines of approved profit-sharing periods. */
	profitShares: import('./profit-sharing.contract').TProfitShareLineRow[];
	/** Approved project-fund settlements. */
	settlements: import('./profit-sharing.contract').TProjectSettlementView[];
};
