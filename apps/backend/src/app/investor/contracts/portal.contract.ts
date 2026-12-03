import type {
	AgreementKind,
	AgreementStatus,
	FundDirection,
	FundSource,
	FundTransactionStatus,
	LoanInstallmentStatus,
	LoanReturnType,
	ProfitSharingLineStatus,
	ProfitSharingPeriodStatus,
	ProjectFundSettlementStatus,
} from '@drizzle/schemas/investor.schema';
import { z } from 'zod';

/**
 * HTTP contracts and views of the investor portal (ERP-0254, part B3;
 * `/investors/portal/v1`).
 *
 * @remarks
 * The shapes mirror `apps/web-investor/src/lib/portal-api.ts`, the single
 * file the portal app reads the API through. Money is IDR minor units,
 * business dates Jakarta `YYYY-MM-DD`, percentages (`*Pct`) plain percent
 * numbers (12.5 = 12.5 %) or `null` without a base, shares in basis points.
 * No route takes an investor id: the guard resolves it from the session.
 */

const page = {
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1 to 100'),
};

/** `?year=` of the dashboard and the exports; defaults to the current Jakarta year. */
export const portalYearQuerySchema = z.object({
	year: z.coerce.number().int().min(2000).max(2999).optional().describe('Calendar year (2000-2999); defaults to the current Jakarta year'),
});

export const portalFundsQuerySchema = z.object(page);
export type TPortalFundsQuery = z.output<typeof portalFundsQuerySchema>;

/**
 * `POST /me/funds` (multipart). The proof file travels as `proof`; it is
 * required for a deposit (checked by the service, so the error carries the
 * investor fund key).
 */
export const portalFundRequestSchema = z.object({
	direction: z.enum(['in', 'out']).describe('`in` = deposit, `out` = withdrawal'),
	amount: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER).describe('Amount in IDR minor units (rupiah × 100)'),
	transferDate: z.iso
		.date()
		.nullish()
		.transform((value) => value || null)
		.describe('Deposits: date the transfer was made (`YYYY-MM-DD`); defaults to today (Jakarta). Ignored for withdrawals'),
	note: z
		.string()
		.trim()
		.max(500)
		.nullish()
		.transform((value) => value || null)
		.describe('Free note, up to 500 characters'),
	proof: z.instanceof(File).nullish(),
});
export type TPortalFundRequestBody = z.output<typeof portalFundRequestSchema>;

export const portalIdParamSchema = z.object({ id: z.uuid().describe('Fund transaction id (your own request)') });

/* ------------------------------------------------------------------ views */

/** `GET /me/status`: the portal access probe of the route guard. */
export type TPortalStatus = {
	investor: { id: string; code: string; name: string };
};

/** `GET /me/account`: the caller's own login (the profile page header block). */
export type TPortalAccount = {
	name: string;
	username: string | null;
	email: string;
	emailVerified: boolean;
	/** Presigned URL of the profile photo, or null. */
	image: string | null;
};

/** Headline figures of `/me` and `/me/dashboard`. */
export type TPortalCards = {
	totalInvested: number;
	capitalBalance: number;
	loanOutstanding: number;
	projectFundActive: number;
	profitShareThisYear: number;
	profitShareTotal: number;
	/** Σ returns (profit share, loan returns, project shares) ÷ total invested, in percent. */
	returnPct: number | null;
	/** Returns of the year against the year before, in percent. */
	changeVsLastYearPct: number | null;
};

/** `GET /me`: contact data (read only in the portal) plus the cards. */
export type TPortalMe = {
	id: string;
	code: string;
	name: string;
	email: string;
	phone: string | null;
	address: string | null;
	taxId: string | null;
	bankName: string | null;
	bankAccountNumber: string | null;
	bankAccountHolder: string | null;
	cards: TPortalCards;
	/** Capital balance minus pending withdrawals, never below zero (decision 3). */
	withdrawable: number;
};

/** One fund movement as the portal shows it. */
export type TPortalFund = {
	id: string;
	code: string;
	direction: FundDirection;
	source: FundSource;
	agreementKind: AgreementKind;
	amount: number;
	status: FundTransactionStatus;
	transferDate: string | null;
	effectiveDate: string | null;
	note: string | null;
	rejectionReason: string | null;
	proofDocumentId: string | null;
	createdAt: Date;
	decidedAt: Date | null;
	cancelledAt: Date | null;
};

export type TPeriodBreakdown = {
	profitBeforeTax: number;
	incomeTax: number;
	profitAfterTax: number;
	lossCarriedIn: number;
	projectFundShare: number;
	reserveBps: number;
	reserveAmount: number;
	distributableAmount: number;
	investorShareBps: number;
	investorPoolAmount: number;
	totalAverageCapital: number;
	cashBalance: number;
	minCashBalance: number;
	deferredCarriedIn: number;
	cashCapAmount: number;
	payableAmount: number;
	lossCarriedOut: number;
};

export type TPeriodLine = {
	averageCapital: number;
	shareAmount: number;
	deferredIn: number;
	deferredOut: number;
	payableAmount: number;
	status: ProfitSharingLineStatus;
	paidOn: string | null;
};

export type TProfitSharingEntry = {
	periodId: string;
	code: string;
	periodStart: string;
	periodEnd: string;
	status: ProfitSharingPeriodStatus;
	breakdown: TPeriodBreakdown;
	line: TPeriodLine | null;
};

export type TPortalInstallment = {
	sequence: number;
	dueDate: string;
	principalAmount: number;
	returnAmount: number;
	totalAmount: number;
	status: LoanInstallmentStatus;
	paidOn: string | null;
	overdue: boolean;
};

export type TPortalLoan = {
	id: string;
	code: string;
	status: AgreementStatus;
	signedOn: string | null;
	startsOn: string;
	principalAmount: number;
	returnType: LoanReturnType;
	returnRateBps: number | null;
	returnAmount: number | null;
	installmentCount: number;
	firstDueDate: string | null;
	outstanding: number;
};

export type TPortalLoanEntry = { agreement: TPortalLoan; installments: TPortalInstallment[] };

export type TPortalSettlement = {
	id: string;
	code: string;
	contractValue: number;
	projectCost: number;
	margin: number;
	marginShareBps: number;
	shareAmount: number;
	principalAmount: number;
	totalAmount: number;
	status: ProjectFundSettlementStatus;
	paidOn: string | null;
};

export type TPortalProjectEntry = {
	agreementId: string;
	agreementCode: string;
	agreementStatus: AgreementStatus;
	projectCode: string | null;
	projectTitle: string | null;
	committedAmount: number;
	marginShareBps: number;
	projectStatus: string | null;
	settlement: TPortalSettlement | null;
};

export type TPortalReport = {
	id: string;
	code: string;
	title: string;
	periodYear: number;
	revenue: number;
	profitAfterTax: number;
	profitShared: number;
	summary: string | null;
	publishedAt: Date;
};

export type TYearlyPoint = {
	year: number;
	deposits: number;
	withdrawals: number;
	profitShare: number;
	loanReturn: number;
	projectShare: number;
};

/** `GET /me/dashboard?year=`. Only published profit-sharing periods appear. */
export type TPortalDashboard = {
	year: number;
	cards: TPortalCards;
	yearly: TYearlyPoint[];
	cumulative: Array<{ periodEnd: string; cumulativeReturn: number }>;
	composition: { capital: number; loan: number; projectFund: number };
	profitSharing: TProfitSharingEntry[];
	loans: TPortalLoanEntry[];
	projects: TPortalProjectEntry[];
	reports: TPortalReport[];
	history: TPortalFund[];
};
