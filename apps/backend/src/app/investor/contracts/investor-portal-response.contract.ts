import {
	AGREEMENT_KINDS,
	AGREEMENT_STATUSES,
	FUND_DIRECTIONS,
	FUND_SOURCES,
	FUND_TRANSACTION_STATUSES,
	LOAN_INSTALLMENT_STATUSES,
	LOAN_RETURN_TYPES,
	PROFIT_SHARING_LINE_STATUSES,
	PROFIT_SHARING_PERIOD_STATUSES,
	PROJECT_FUND_SETTLEMENT_STATUSES,
} from '@drizzle/schemas/investor.schema';
import { docDate, docId, docMoney, docTimestamp } from '@http/openapi-fields';
import { z } from 'zod';

/**
 * Response schemas of the investor portal (`/investors/portal/v1`), published
 * in `/docs`. They describe the views of `portal.contract.ts` exactly (the
 * controller carries the drift guard). Money is IDR minor units, business
 * dates Jakarta `YYYY-MM-DD`, `*Pct` plain percent numbers, `*Bps` basis points.
 */

const bps = (description: string) => z.number().int().describe(description);
const pct = (description: string) => z.number().nullable().describe(description);

/** `GET /me/status`. */
export const portalStatusSchema = z.object({
	investor: z.object({
		id: docId('Investor id'),
		code: z.string().describe('Investor code'),
		name: z.string().describe('Investor name'),
	}),
});

/** `GET /me/account` and the photo routes: the caller own login. */
export const portalAccountSchema = z
	.object({
		name: z.string().describe('Display name of the login (empty when the login row cannot be read)'),
		username: z.string().nullable().describe('Display username, or the username, or null'),
		email: z.string().describe('Login email (empty when the login row cannot be read)'),
		emailVerified: z.boolean().describe('Whether the email is verified'),
		image: z
			.string()
			.nullable()
			.describe('Presigned, time-limited URL of the profile photo (not the storage key), or null without a photo'),
	})
	.meta({ id: 'InvestorPortalAccount' });

/** Headline figures of `/me` and `/me/dashboard`. */
export const portalCardsSchema = z
	.object({
		totalInvested: docMoney('Total capital, loans and project funds put in'),
		capitalBalance: docMoney('Capital balance'),
		loanOutstanding: docMoney('Loan principal still outstanding'),
		projectFundActive: docMoney('Active project funds'),
		profitShareThisYear: docMoney('Profit share of the requested year (published periods only)'),
		profitShareTotal: docMoney('Profit share of all published periods'),
		returnPct: pct('Returns (profit share, loan returns, project shares) ÷ total invested, in percent; null without a base'),
		changeVsLastYearPct: pct('Returns of the year against the year before, in percent; null without a base'),
	})
	.meta({ id: 'InvestorPortalCards' });

/** `GET /me`. */
export const portalMeSchema = z
	.object({
		id: docId('Investor id'),
		code: z.string(),
		name: z.string(),
		email: z.string(),
		phone: z.string().nullable(),
		address: z.string().nullable(),
		taxId: z.string().nullable(),
		bankName: z.string().nullable(),
		bankAccountNumber: z.string().nullable(),
		bankAccountHolder: z.string().nullable(),
		cards: portalCardsSchema,
		withdrawable: docMoney('Capital balance minus pending withdrawals, never below zero'),
	})
	.meta({ id: 'InvestorPortalProfile' });

/** One fund movement. */
export const portalFundSchema = z
	.object({
		id: docId(),
		code: z.string().describe('Fund transaction code'),
		direction: z.enum(FUND_DIRECTIONS).describe('`in` = deposit, `out` = withdrawal'),
		source: z.enum(FUND_SOURCES).describe('`initial`, `portal_request` (asked in the portal) or `owner_entry`'),
		agreementKind: z.enum(AGREEMENT_KINDS).describe('Kind of the agreement the movement belongs to'),
		amount: docMoney(),
		status: z
			.enum(FUND_TRANSACTION_STATUSES)
			.describe('Deposit: submitted → received | rejected | cancelled. Withdrawal: submitted → approved → paid | rejected | cancelled'),
		transferDate: docDate('Date the investor says the transfer was made (deposits), or null').nullable(),
		effectiveDate: docDate('Date the money arrived or left, or null while undecided').nullable(),
		note: z.string().nullable(),
		rejectionReason: z.string().nullable(),
		proofDocumentId: docId('Document id of the transfer proof, or null').nullable(),
		createdAt: docTimestamp(),
		decidedAt: docTimestamp('When the owner decided, or null').nullable(),
		cancelledAt: docTimestamp('When the investor cancelled, or null').nullable(),
	})
	.meta({ id: 'InvestorPortalFund' });

/** A report the owner published. */
export const portalReportSchema = z
	.object({
		id: docId(),
		code: z.string(),
		title: z.string(),
		periodYear: z.number().int(),
		revenue: docMoney(),
		profitAfterTax: docMoney(),
		profitShared: docMoney(),
		summary: z.string().nullable(),
		publishedAt: docTimestamp('When the report was published'),
	})
	.meta({ id: 'InvestorPortalReport' });

const periodBreakdownSchema = z.object({
	profitBeforeTax: docMoney(),
	incomeTax: docMoney(),
	profitAfterTax: docMoney(),
	lossCarriedIn: docMoney(),
	projectFundShare: docMoney(),
	reserveBps: bps('Reserve share in basis points'),
	reserveAmount: docMoney(),
	distributableAmount: docMoney(),
	investorShareBps: bps('Share of the investor pool in basis points'),
	investorPoolAmount: docMoney(),
	totalAverageCapital: docMoney(),
	cashBalance: docMoney(),
	minCashBalance: docMoney(),
	deferredCarriedIn: docMoney(),
	cashCapAmount: docMoney(),
	payableAmount: docMoney(),
	lossCarriedOut: docMoney(),
});

const periodLineSchema = z.object({
	averageCapital: docMoney(),
	shareAmount: docMoney(),
	deferredIn: docMoney(),
	deferredOut: docMoney(),
	payableAmount: docMoney(),
	status: z.enum(PROFIT_SHARING_LINE_STATUSES),
	paidOn: docDate('Date the share was paid, or null').nullable(),
});

/** One published profit-sharing period with the caller own line. */
export const portalProfitSharingEntrySchema = z
	.object({
		periodId: docId(),
		code: z.string(),
		periodStart: docDate(),
		periodEnd: docDate(),
		status: z.enum(PROFIT_SHARING_PERIOD_STATUSES),
		breakdown: periodBreakdownSchema,
		line: periodLineSchema.nullable().describe('The caller line of the period, or null when it has none'),
	})
	.meta({ id: 'InvestorPortalProfitSharingEntry' });

const installmentSchema = z.object({
	sequence: z.number().int(),
	dueDate: docDate(),
	principalAmount: docMoney(),
	returnAmount: docMoney(),
	totalAmount: docMoney(),
	status: z.enum(LOAN_INSTALLMENT_STATUSES),
	paidOn: docDate('Date paid, or null').nullable(),
	overdue: z.boolean().describe('Scheduled and past its due date'),
});

const loanSchema = z.object({
	id: docId(),
	code: z.string(),
	status: z.enum(AGREEMENT_STATUSES),
	signedOn: docDate().nullable(),
	startsOn: docDate(),
	principalAmount: docMoney(),
	returnType: z.enum(LOAN_RETURN_TYPES),
	returnRateBps: bps('Yearly return rate in basis points (percent_per_year loans)').nullable(),
	returnAmount: docMoney('Fixed return (fixed_amount loans)').nullable(),
	installmentCount: z.number().int(),
	firstDueDate: docDate().nullable(),
	outstanding: docMoney('Principal still outstanding'),
});

/** A loan with its installments. */
export const portalLoanEntrySchema = z
	.object({ agreement: loanSchema, installments: z.array(installmentSchema) })
	.meta({ id: 'InvestorPortalLoanEntry' });

const settlementSchema = z.object({
	id: docId(),
	code: z.string(),
	contractValue: docMoney(),
	projectCost: docMoney(),
	margin: docMoney(),
	marginShareBps: bps('Share of the margin in basis points'),
	shareAmount: docMoney(),
	principalAmount: docMoney(),
	totalAmount: docMoney(),
	status: z.enum(PROJECT_FUND_SETTLEMENT_STATUSES),
	paidOn: docDate().nullable(),
});

/** A project fund with the project and its settlement. */
export const portalProjectEntrySchema = z
	.object({
		agreementId: docId(),
		agreementCode: z.string(),
		agreementStatus: z.enum(AGREEMENT_STATUSES),
		projectCode: z.string().nullable(),
		projectTitle: z.string().nullable(),
		committedAmount: docMoney(),
		marginShareBps: bps('Share of the margin in basis points'),
		projectStatus: z.string().nullable().describe('Status of the project in the project module, or null'),
		settlement: settlementSchema.nullable().describe('The approved or paid settlement, or null'),
	})
	.meta({ id: 'InvestorPortalProjectEntry' });

/** `GET /me/dashboard`. */
export const portalDashboardSchema = z
	.object({
		year: z.number().int(),
		cards: portalCardsSchema,
		yearly: z.array(
			z.object({
				year: z.number().int(),
				deposits: docMoney(),
				withdrawals: docMoney(),
				profitShare: docMoney(),
				loanReturn: docMoney(),
				projectShare: docMoney(),
			}),
		),
		cumulative: z.array(z.object({ periodEnd: docDate(), cumulativeReturn: docMoney() })),
		composition: z.object({ capital: docMoney(), loan: docMoney(), projectFund: docMoney() }),
		profitSharing: z.array(portalProfitSharingEntrySchema).describe('Published periods only'),
		loans: z.array(portalLoanEntrySchema),
		projects: z.array(portalProjectEntrySchema),
		reports: z.array(portalReportSchema).describe('Reports of the year'),
		history: z.array(portalFundSchema).describe('Fund movements of the year, newest first'),
	})
	.meta({ id: 'InvestorPortalDashboard' });
