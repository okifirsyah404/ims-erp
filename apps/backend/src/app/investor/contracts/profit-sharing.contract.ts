import {
	INVESTOR_REPORT_STATUSES,
	PROFIT_SHARING_FREQUENCIES,
	PROFIT_SHARING_LINE_STATUSES,
	PROFIT_SHARING_PERIOD_STATUSES,
	PROJECT_FUND_SETTLEMENT_STATUSES,
	type ProfitSharingFrequency,
	type ProfitSharingLineStatus,
	type ProfitSharingPeriodStatus,
	type TInvestorReportSelect,
	type TProfitSharingLineSelect,
	type TProfitSharingPeriodSelect,
	type TProfitSharingSettingsSelect,
	type TProjectFundSettlementSelect,
} from '@drizzle/schemas/investor.schema';
import { z } from 'zod';

/**
 * HTTP contracts and views of investor profit sharing, project-fund
 * settlements and yearly reports (ERP-0254, part B2).
 *
 * @remarks
 * Money is IDR minor units (integers), business dates Jakarta `YYYY-MM-DD`,
 * percentages basis points. Shapes mirror `apps/web-admin/src/lib/investor-api.ts`.
 */

const page = {
	page: z.coerce.number().int().min(1).default(1),
	limit: z.coerce.number().int().min(1).max(100).default(20),
};
const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => value || null);
const bps = z.number().int().min(0).max(10_000);

/* ----------------------------------------------------------------- settings */

export const profitSharingSettingsCreateSchema = z.object({
	frequency: z.enum(PROFIT_SHARING_FREQUENCIES),
	investorShareBps: bps,
	reserveBps: bps,
	minCashBalance: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
	note: optionalText(1000),
});
export type TProfitSharingSettingsCreateBody = z.output<typeof profitSharingSettingsCreateSchema>;

/** `GET /investors/profit-sharing/settings`. */
export type TProfitSharingSettingsState = {
	/** Newest effective date first. */
	versions: TProfitSharingSettingsSelect[];
	/** The version in effect today, or `null` before the first one. */
	current: TProfitSharingSettingsSelect | null;
	/** Effective date a new version of each frequency would get. */
	nextEffectiveFrom: Record<ProfitSharingFrequency, string>;
};

/* ------------------------------------------------------------------ periods */

export const periodListQuerySchema = z.object({ status: z.enum(PROFIT_SHARING_PERIOD_STATUSES).optional(), ...page });
export type TPeriodListQuery = z.output<typeof periodListQuerySchema>;

export const periodCreateSchema = z.object({ periodStart: z.iso.date() });

/** `GET /investors/profit-sharing/periods/available` entry. */
export type TAvailablePeriod = {
	periodStart: string;
	periodEnd: string;
	frequency: ProfitSharingFrequency;
	/** Every month of the period with its closing lock (`YYYY-MM`). */
	months: Array<{ month: string; locked: boolean }>;
	/** The next period to calculate, and every month of it is locked. */
	computable: boolean;
};

/** One investor's part of a period, with the investor labels. */
export type TProfitSharingLineView = TProfitSharingLineSelect & { investorName: string; investorCode: string };

export type TProfitSharingPeriodDetail = TProfitSharingPeriodSelect & {
	lines: TProfitSharingLineView[];
	/** Project-fund settlements attached to this period (information only: already in profit after tax). */
	settlements: TProjectSettlementView[];
};

export const lineListQuerySchema = z.object({
	investorId: z.uuid().optional(),
	status: z.enum(PROFIT_SHARING_LINE_STATUSES).optional(),
	...page,
});
export type TLineListQuery = z.output<typeof lineListQuerySchema>;

/** A line with its period (`GET /investors/profit-sharing/lines`, the payables list). */
export type TProfitShareLineRow = TProfitSharingLineView & {
	periodCode: string;
	periodStart: string;
	periodEnd: string;
	periodStatus: ProfitSharingPeriodStatus;
	publishedAt: Date | null;
};

export type TLineStatus = ProfitSharingLineStatus;

/* -------------------------------------------------------------- settlements */

export const settlementListQuerySchema = z.object({
	status: z.enum(PROJECT_FUND_SETTLEMENT_STATUSES).optional(),
	investorId: z.uuid().optional(),
	...page,
});
export type TSettlementListQuery = z.output<typeof settlementListQuerySchema>;

export const settlementCreateSchema = z.object({ agreementId: z.uuid() });

export type TProjectSettlementView = TProjectFundSettlementSelect & {
	agreementCode: string;
	investorName: string;
	investorCode: string;
	projectCode: string | null;
	projectTitle: string | null;
};

/** `GET /investors/project-settlements/ready`: an active project fund whose project is closed. */
export type TReadySettlement = {
	agreementId: string;
	agreementCode: string;
	investorId: string;
	investorName: string;
	projectId: string;
	projectCode: string;
	projectTitle: string;
	committedAmount: number;
	receivedAmount: number;
	marginShareBps: number;
	contractValue: number;
	projectCost: number;
	margin: number;
	shareAmount: number;
	principalAmount: number;
	totalAmount: number;
};

/* ------------------------------------------------------------------ reports */

export const reportListQuerySchema = z.object({ status: z.enum(INVESTOR_REPORT_STATUSES).optional(), ...page });
export type TReportListQuery = z.output<typeof reportListQuerySchema>;

export const reportCreateSchema = z.object({
	periodYear: z.number().int().min(2000).max(2999),
	title: z.string().trim().min(1).max(200),
	summary: optionalText(10_000),
});
export type TReportCreateBody = z.output<typeof reportCreateSchema>;

export const reportPatchSchema = z
	.object({
		title: z.string().trim().min(1).max(200).optional(),
		/** `null` or blank clears it; omitted leaves it. */
		summary: z.string().trim().max(10_000).nullable().optional(),
		refresh: z.boolean().optional(),
	})
	.refine((value) => value.title !== undefined || value.summary !== undefined || value.refresh === true, {
		message: 'Nothing to update',
	});
export type TReportPatchBody = z.output<typeof reportPatchSchema>;

/** A report; `missingMonths` (not locked yet, left out) comes with create and refresh. */
export type TInvestorReportView = TInvestorReportSelect & { missingMonths?: string[] };
