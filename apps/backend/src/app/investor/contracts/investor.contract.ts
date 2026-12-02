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
const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => value || null);
const page = {
	page: z.coerce.number().int().min(1).default(1),
	limit: z.coerce.number().int().min(1).max(100).default(20),
};

/** `:id` path parameter. */
export const investorIdParamSchema = z.object({ id: z.uuid() });

/** A reason for a refusal, cancellation or deactivation (≥ 3 characters). */
export const investorReasonSchema = z.object({ reason: z.string().trim().min(3).max(500) });

/* ---------------------------------------------------------------- investors */

export const investorListQuerySchema = z.object({
	search: z.string().trim().max(100).optional(),
	status: z.enum(INVESTOR_STATUSES).optional(),
	...page,
});
export type TInvestorListQuery = z.output<typeof investorListQuerySchema>;

/** Profile fields the owner edits. */
const profile = {
	name: z.string().trim().min(1).max(200),
	email: z.email().trim().max(254).transform((value) => value.toLowerCase()),
	phone: optionalText(32),
	taxId: optionalText(32),
	address: optionalText(1000),
	bankName: optionalText(100),
	bankAccountNumber: optionalText(64),
	bankAccountHolder: optionalText(200),
	notes: optionalText(2000),
};

/** How received money is recorded: date, the cash/bank account it landed in, an optional proof. */
const receipt = {
	effectiveDate: z.iso.date(),
	cashBankAccountId: z.uuid(),
	proofDocumentId: z.uuid().nullish().transform((value) => value ?? null),
};

export const investorCreateSchema = z.object({
	...profile,
	initialCapital: z.object({ amount: money, ...receipt, note: optionalText(500) }),
	sendInvitation: z.boolean().default(false),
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
	investorId: z.uuid().optional(),
	kind: z.enum(AGREEMENT_KINDS).optional(),
	status: z.enum(AGREEMENT_STATUSES).optional(),
	...page,
});
export type TAgreementListQuery = z.output<typeof agreementListQuerySchema>;

/** Flat loan terms (G14); one of rate or amount, by return type. */
const loanTerms = z.object({
	principalAmount: money,
	returnType: z.enum(LOAN_RETURN_TYPES),
	returnRateBps: z.number().int().min(0).max(100_000).nullish(),
	returnAmount: nonNegativeMoney.nullish(),
	installmentCount: z.number().int().min(1).max(360),
	firstDueDate: z.iso.date(),
});
export const loanSchedulePreviewSchema = loanTerms.refine(
	(value) => (value.returnType === 'percent_per_year' ? value.returnRateBps != null : value.returnAmount != null),
	{ message: 'Enter the yearly rate or the fixed return of the loan', path: ['returnType'] },
);
export type TLoanTermsBody = z.output<typeof loanSchedulePreviewSchema>;

const loanAgreementSchema = loanTerms.extend({
	kind: z.literal('loan'),
	investorId: z.uuid(),
	signedOn: z.iso.date(),
	notes: optionalText(2000),
});

const projectFundAgreementSchema = z.object({
	kind: z.literal('project_fund'),
	investorId: z.uuid(),
	signedOn: z.iso.date(),
	projectId: z.uuid(),
	committedAmount: money,
	marginShareBps: z.number().int().min(1).max(10_000),
	notes: optionalText(2000),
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
	investorId: z.uuid().optional(),
	status: z.enum(FUND_TRANSACTION_STATUSES).optional(),
	direction: z.enum(FUND_DIRECTIONS).optional(),
	source: z.enum(FUND_SOURCES).optional(),
	...page,
});
export type TFundListQuery = z.output<typeof fundListQuerySchema>;

/** Owner entry: a capital deposit (received at once) or a withdrawal (approved at once). */
export const fundCreateSchema = z.discriminatedUnion('direction', [
	z.object({ direction: z.literal('in'), investorId: z.uuid(), amount: money, ...receipt, note: optionalText(500) }),
	z.object({ direction: z.literal('out'), investorId: z.uuid(), amount: money, note: optionalText(500) }),
]);
export type TFundCreateBody = z.output<typeof fundCreateSchema>;

/** Deposit approval needs where/when the money arrived; a withdrawal approval sends `{}`. */
export const fundApproveSchema = z.object({
	effectiveDate: z.iso.date().optional(),
	cashBankAccountId: z.uuid().optional(),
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
	paymentDate: z.iso.date(),
	cashBankAccountId: z.uuid(),
	paymentMethod: z.enum(['bank_transfer', 'cash', 'e_wallet', 'cheque']).default('bank_transfer'),
	referenceNumber: optionalText(100),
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
