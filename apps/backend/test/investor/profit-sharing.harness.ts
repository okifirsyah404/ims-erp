/**
 * In-memory harness of investor profit sharing (ERP-0254, part B2), on top of
 * the core harness: the real B2 services, the real finance ledger/posting and
 * the real payment service, with in-memory B2 repositories and doubles for
 * finance's closed-month profit, the cash position and the project lookup.
 */
import type {
	TInvestorReportSelect,
	TProfitSharingLineSelect,
	TProfitSharingPeriodSelect,
	TProfitSharingSettingsSelect,
	TProjectFundSettlementSelect,
} from '@drizzle/schemas/investor.schema';
import type {
	IInvestorReportRepository,
	IProfitSharingPeriodRepository,
	IProfitSharingSettingsRepository,
	IProjectFundSettlementRepository,
	TSettlementRow,
} from '../../src/app/investor/contracts/profit-sharing.repository.interface';
import type { TProfitShareLineRow, TProfitSharingLineView } from '../../src/app/investor/contracts/profit-sharing.contract';
import { InvestorReportService } from '../../src/app/investor/services/investor-report.service';
import { ProfitSharingSettingsService } from '../../src/app/investor/services/profit-sharing-settings.service';
import { ProfitSharingService } from '../../src/app/investor/services/profit-sharing.service';
import { ProjectFundSettlementService } from '../../src/app/investor/services/project-fund-settlement.service';
import { ProfitSharingPayablesService } from '../../src/app/investor/services/profit-sharing-payables.service';
import { makeInvestorHarness } from './investor.harness';

/** Profit of one month as finance's closed-period contract returns it. */
export type TMonthProfit = { revenue: number; profitBeforeTax: number; incomeTaxExpense: number; profitAfterTax: number };

/** A project as the project lookup double answers it. */
export type TProjectDouble = {
	projectId: string;
	code: string;
	title: string;
	status: 'active' | 'closed' | 'cancelled';
	contractValue: number;
	projectCost: number;
	margin: number;
};

export function makeProfitSharingHarness() {
	let seq = 0;
	const id = () => `0190a1b2-0000-7000-9000-${String(++seq).padStart(12, '0')}`;
	const stamp = () => ({ createdAt: new Date(), updatedAt: new Date(), deletedAt: null });

	const settings = new Map<string, TProfitSharingSettingsSelect>();
	const periods = new Map<string, TProfitSharingPeriodSelect>();
	const lines = new Map<string, TProfitSharingLineSelect>();
	const settlements = new Map<string, TProjectFundSettlementSelect>();
	const reports = new Map<string, TInvestorReportSelect>();
	const live = <T extends { deletedAt: Date | null }>(rows: Iterable<T>) => [...rows].filter((row) => !row.deletedAt);
	const page = <T>(rows: T[], request: { page: number; limit: number }) => ({
		meta: { page: request.page, limit: request.limit, total: rows.length, totalPages: Math.ceil(rows.length / request.limit) },
		data: rows.slice((request.page - 1) * request.limit, request.page * request.limit),
	});
	// The core harness is built after the repositories it reads (closures).
	let core: ReturnType<typeof makeInvestorHarness>;

	const settingsRepo = {
		listAll: async () => live(settings.values()).sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1)),
		insert: async (row: Partial<TProfitSharingSettingsSelect>) => {
			const created = { id: id(), note: null, createdBy: null, ...stamp(), ...row } as TProfitSharingSettingsSelect;
			settings.set(created.id, created);
			return created;
		},
		update: async (rowId: string, patch: Partial<TProfitSharingSettingsSelect>) => {
			const row = settings.get(rowId);
			return row ? Object.assign(row, patch) : null;
		},
		softDelete: async (rowId: string) => {
			const row = settings.get(rowId);
			if (row) row.deletedAt = new Date();
		},
		isUsed: async (rowId: string) => live(periods.values()).some((period) => period.settingsId === rowId),
	} satisfies IProfitSharingSettingsRepository;

	const livePeriods = () => live(periods.values()).filter((period) => period.status !== 'cancelled');
	const lineView = (line: TProfitSharingLineSelect): TProfitSharingLineView => {
		const investor = core.investors.get(line.investorId)!;
		return { ...line, investorName: investor.name, investorCode: investor.code };
	};
	const lineRow = (line: TProfitSharingLineSelect): TProfitShareLineRow => {
		const period = periods.get(line.periodId)!;
		return {
			...lineView(line),
			periodCode: period.code,
			periodStart: period.periodStart,
			periodEnd: period.periodEnd,
			periodStatus: period.status,
			publishedAt: period.publishedAt,
		};
	};
	const liveLines = (periodId: string) => live(lines.values()).filter((line) => line.periodId === periodId);

	const periodRepo = {
		insert: async (row: Partial<TProfitSharingPeriodSelect>) => {
			const created = {
				id: id(),
				approvedBy: null,
				approvedAt: null,
				journalEntryId: null,
				publishedAt: null,
				paidAt: null,
				cancelledAt: null,
				cancelReason: null,
				calculatedAt: null,
				createdBy: null,
				...stamp(),
				...row,
			} as TProfitSharingPeriodSelect;
			periods.set(created.id, created);
			return created;
		},
		findById: async (rowId: string) => periods.get(rowId) ?? null,
		lockById: async (rowId: string) => periods.get(rowId) ?? null,
		update: async (rowId: string, patch: Partial<TProfitSharingPeriodSelect>) => {
			const row = periods.get(rowId);
			return row ? Object.assign(row, patch) : null;
		},
		paginate: async (request: { page: number; limit: number; status?: string }) =>
			page(
				live(periods.values()).filter((period) => !request.status || period.status === request.status),
				request,
			),
		findLatestLive: async () => livePeriods().sort((a, b) => (a.periodStart < b.periodStart ? 1 : -1))[0] ?? null,
		findPreviousLive: async (start: string) =>
			livePeriods()
				.filter((period) => period.periodEnd < start)
				.sort((a, b) => (a.periodEnd < b.periodEnd ? 1 : -1))[0] ?? null,
		hasLiveAfter: async (end: string) => livePeriods().some((period) => period.periodStart > end),
		sumSharedInYear: async (year: number) =>
			livePeriods()
				.filter((period) => (period.status === 'approved' || period.status === 'paid') && period.periodStart.startsWith(`${year}-`))
				.reduce((sum, period) => sum + period.payableAmount, 0),
		insertLines: async (rows: Array<Partial<TProfitSharingLineSelect>>) => {
			for (const row of rows) {
				const created = { id: id(), paidOn: null, paymentId: null, journalEntryId: null, ...stamp(), ...row } as TProfitSharingLineSelect;
				lines.set(created.id, created);
			}
		},
		softDeleteLines: async (periodId: string) => {
			for (const line of liveLines(periodId)) line.deletedAt = new Date();
		},
		listLines: async (periodId: string) => liveLines(periodId).map(lineView),
		findLineById: async (rowId: string) => {
			const line = lines.get(rowId);
			return line && !line.deletedAt ? line : null;
		},
		lockLineById: async (rowId: string) => {
			const line = lines.get(rowId);
			return line && !line.deletedAt ? line : null;
		},
		updateLine: async (rowId: string, patch: Partial<TProfitSharingLineSelect>) => {
			const row = lines.get(rowId);
			return row ? Object.assign(row, patch) : null;
		},
		settleLineStatuses: async (periodId: string) => {
			for (const line of liveLines(periodId)) line.status = line.payableAmount > 0 ? 'pending' : 'skipped';
		},
		countPendingLines: async (periodId: string) => liveLines(periodId).filter((line) => line.status === 'pending').length,
		hasPaidLine: async (periodId: string) => liveLines(periodId).some((line) => line.status === 'paid'),
		paginateLines: async (request: { page: number; limit: number; investorId?: string; status?: string }) =>
			page(
				live(lines.values())
					.filter((line) => periods.get(line.periodId)!.status !== 'cancelled')
					.filter((line) => (!request.investorId || line.investorId === request.investorId) && (!request.status || line.status === request.status))
					.map(lineRow),
				request,
			),
		listPayableLines: async () =>
			live(lines.values())
				.filter((line) => line.status === 'pending' && periods.get(line.periodId)!.status === 'approved')
				.map(lineRow),
		capitalMovements: async (until: string) =>
			[...core.funds.values()]
				.filter((fund) => core.agreements.get(fund.agreementId)!.kind === 'capital' && fund.effectiveDate !== null && fund.effectiveDate <= until)
				.filter((fund) => (fund.direction === 'in' && fund.status === 'received') || (fund.direction === 'out' && fund.status === 'paid'))
				.map((fund) => ({
					investorId: fund.investorId,
					agreementId: fund.agreementId,
					date: fund.effectiveDate!,
					delta: fund.direction === 'in' ? fund.amount : -fund.amount,
				})),
	} satisfies IProfitSharingPeriodRepository;

	const settlementRow = (row: TProjectFundSettlementSelect): TSettlementRow => {
		const investor = core.investors.get(row.investorId)!;
		return { ...row, agreementCode: core.agreements.get(row.agreementId)!.code, investorName: investor.name, investorCode: investor.code };
	};
	const settlementRepo = {
		insert: async (row: Partial<TProjectFundSettlementSelect>) => {
			const created = {
				id: id(),
				periodId: null,
				approvedBy: null,
				approvedAt: null,
				journalEntryId: null,
				paymentId: null,
				paidOn: null,
				cancelledAt: null,
				cancelReason: null,
				createdBy: null,
				...stamp(),
				...row,
			} as TProjectFundSettlementSelect;
			settlements.set(created.id, created);
			return created;
		},
		findById: async (rowId: string) => settlements.get(rowId) ?? null,
		lockById: async (rowId: string) => settlements.get(rowId) ?? null,
		update: async (rowId: string, patch: Partial<TProjectFundSettlementSelect>) => {
			const row = settlements.get(rowId);
			return row ? Object.assign(row, patch) : null;
		},
		findRow: async (rowId: string) => {
			const row = settlements.get(rowId);
			return row ? settlementRow(row) : null;
		},
		paginate: async (request: { page: number; limit: number; status?: string; investorId?: string }) =>
			page(
				live(settlements.values())
					.filter((row) => (!request.status || row.status === request.status) && (!request.investorId || row.investorId === request.investorId))
					.map(settlementRow),
				request,
			),
		findLiveByAgreement: async (agreementId: string) =>
			live(settlements.values()).find((row) => row.agreementId === agreementId && row.status !== 'cancelled') ?? null,
		listOpenProjectFunds: async () =>
			[...core.agreements.values()]
				.filter((row) => row.kind === 'project_fund' && row.status === 'active')
				.filter((row) => !live(settlements.values()).some((settlement) => settlement.agreementId === row.id && settlement.status !== 'cancelled'))
				.map((row) => ({ ...row, investorName: core.investors.get(row.investorId)!.name, investorCode: core.investors.get(row.investorId)!.code })),
		listAttachable: async (periodId: string | null, approvedBefore: Date) =>
			live(settlements.values())
				.filter((row) => row.status === 'approved' || row.status === 'paid')
				.filter((row) => (periodId && row.periodId === periodId) || (row.periodId === null && row.approvedAt !== null && row.approvedAt < approvedBefore))
				.map(settlementRow),
		attachToPeriod: async (ids: string[], periodId: string) => {
			for (const rowId of ids) settlements.get(rowId)!.periodId = periodId;
		},
		detachFromPeriod: async (periodId: string) => {
			for (const row of settlements.values()) if (row.periodId === periodId) row.periodId = null;
		},
		listByPeriod: async (periodId: string) => live(settlements.values()).filter((row) => row.periodId === periodId).map(settlementRow),
		listApproved: async () => live(settlements.values()).filter((row) => row.status === 'approved').map(settlementRow),
	} satisfies IProjectFundSettlementRepository;

	const reportRepo = {
		insert: async (row: Partial<TInvestorReportSelect>) => {
			const created = { id: id(), publishedBy: null, publishedAt: null, createdBy: null, ...stamp(), ...row } as TInvestorReportSelect;
			reports.set(created.id, created);
			return created;
		},
		findById: async (rowId: string) => reports.get(rowId) ?? null,
		lockById: async (rowId: string) => reports.get(rowId) ?? null,
		update: async (rowId: string, patch: Partial<TInvestorReportSelect>) => {
			const row = reports.get(rowId);
			return row ? Object.assign(row, patch) : null;
		},
		paginate: async (request: { page: number; limit: number }) => page(live(reports.values()), request),
	} satisfies IInvestorReportRepository;

	core = makeInvestorHarness({ periods: periodRepo, settlements: settlementRepo });

	/* ------------------------------------------------------------- doubles */
	const monthProfits = new Map<string, TMonthProfit>();
	const lockedMonths = new Set<string>();
	const key = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`;
	const profit = {
		monthLockState: async (_org: string, year: number, month: number) => (lockedMonths.has(key(year, month)) ? ('locked' as const) : ('open' as const)),
		closedPeriodProfit: async (organizationId: string, year: number, month: number) => {
			if (!lockedMonths.has(key(year, month))) throw new Error(`month ${key(year, month)} is not locked`);
			const figures = monthProfits.get(key(year, month)) ?? { revenue: 0, profitBeforeTax: 0, incomeTaxExpense: 0, profitAfterTax: 0 };
			return {
				organizationId,
				periodYear: year,
				periodMonth: month,
				periodCode: key(year, month),
				startDate: `${key(year, month)}-01`,
				endDate: `${key(year, month)}-28`,
				expenses: 0,
				incomeTaxAccountConfigured: true,
				...figures,
			};
		},
	};
	const cash = { balance: 0, cashBankLedgerBalanceAt: async () => cash.balance };
	const projectDoubles = new Map<string, TProjectDouble>();
	const projects = {
		getProject: async (projectId: string) => {
			const project = projectDoubles.get(projectId);
			return project ? ({ id: project.projectId, code: project.code, title: project.title } as never) : null;
		},
		projectMargin: async (projectId: string) => projectDoubles.get(projectId) ?? null,
	};

	const settingsService = new ProfitSharingSettingsService(settingsRepo, core.audit as never, core.transactions);
	const profitSharing = new ProfitSharingService(
		settingsRepo,
		periodRepo,
		settlementRepo,
		core.numbering,
		profit,
		cash,
		core.ledger,
		core.paymentService,
		projects,
		core.audit as never,
		core.transactions,
	);
	const settlementService = new ProjectFundSettlementService(
		settlementRepo,
		core.agreementRepo,
		core.numbering,
		core.ledger,
		projects,
		core.paymentService,
		core.audit as never,
		core.transactions,
	);
	const reportService = new InvestorReportService(reportRepo, periodRepo, profit, core.numbering, core.audit as never, core.transactions);
	const payables = new ProfitSharingPayablesService(periodRepo, settlementRepo, projects);

	return {
		core,
		settings,
		periods,
		lines,
		settlements,
		reports,
		settingsRepo,
		monthProfits,
		lockedMonths,
		cash,
		projectDoubles,
		settingsService,
		profitSharing,
		settlementService,
		reportService,
		payables,
		liveLines,
	};
}
