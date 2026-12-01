import { PROJECT_LOOKUP_SERVICE_TOKEN } from '@app/project/constants/di';
import type { ProjectLookupService } from '@app/project/services/project-lookup.service';
import type { TFreelanceWageSelect } from '@drizzle/schemas/human-resource.schema';
import { times } from '@ims-erp/common/money';
import { inject, injectable } from 'tsyringe';
import { EMPLOYEE_REPOSITORY_TOKEN, FREELANCE_WAGE_REPOSITORY_TOKEN, WORK_REPORT_REPOSITORY_TOKEN } from '../constants/di';
import type { IEmployeeRepository } from '../contracts/employee.repository.interface';
import type { IFreelanceWageRepository } from '../contracts/freelance-wage.contract';
import type { IWorkReportRepository } from '../contracts/work-report.contract';
import type { THrScope } from '../contracts/hr-records.contract';

/** One checked-in day of a freelancer (B-45), with its pay state (M09-18). */
export type TFreelancePayDay = {
	date: string;
	/** Project codes checked in that day, sorted. */
	projects: string[];
	/** Project ids in the same order as `projects` (M09-18: the cost split). */
	projectIds: string[];
	reported: boolean;
	/** M09-18: a live wage already paid this day. */
	paid: boolean;
};

/** A wage of the period as the recap lists it (M09-18). */
export type TFreelanceWageBrief = Pick<
	TFreelanceWageSelect,
	'id' | 'rateType' | 'status' | 'amount' | 'validDays' | 'periodFrom' | 'periodTo' | 'projectId' | 'description' | 'paymentId' | 'paidAt' | 'voidReason'
>;

/** One freelance employee's working days in a period (B-45, KL-4). */
export type TFreelancePayRow = {
	employeeId: string;
	employeeCode: string;
	name: string;
	employmentStatus: string;
	rateType: 'daily' | 'lump_sum' | null;
	/** IDR minor units per valid day (daily freelancers only). */
	dailyRate: number | null;
	/** Distinct days with an accepted site check-in (inside the radius). */
	checkInDays: number;
	/** Days with a daily report too (B-44): the days that count for pay. */
	validDays: number;
	/** validDays × dailyRate for a daily freelancer; null for lump sum (paid per job, M09-18). */
	amount: number | null;
	/** M09-18: valid days a live wage already paid. */
	paidDays: number;
	/** M09-18: valid days still to pay. */
	unpaidDays: number;
	/** M09-18: unpaidDays × dailyRate (daily only). */
	unpaidAmount: number | null;
	/** The check-in days with the project codes and whether that day has a daily report. */
	days: TFreelancePayDay[];
	/** M09-18: wages of this period (voided ones included), newest first. */
	wages: TFreelanceWageBrief[];
};

export type TFreelancePaySummary = {
	from: string;
	to: string;
	/** Whether a day also needs the daily report (KL-4): true since B-44. */
	reportsRequired: boolean;
	rows: TFreelancePayRow[];
	totalAmount: number;
	/** M09-18: what is still to pay for the daily freelancers. */
	totalUnpaid: number;
};

/**
 * Freelance pay recap (B-45, KL-4): per freelance employee, the valid working
 * days in a period and, for a daily freelancer, the amount due. Paying is
 * `FreelanceWageService` (M09-18); this recap marks the days already paid.
 *
 * @remarks
 * A valid day is a day with an accepted site check-in (status `verified`,
 * read through the project module's repository-only lookup) **and** that
 * day's daily work report (B-44, KL-4).
 */
@injectable()
export class FreelancePayService {
	constructor(
		@inject(EMPLOYEE_REPOSITORY_TOKEN) private readonly employees: Pick<IEmployeeRepository, 'listFreelance'>,
		@inject(PROJECT_LOOKUP_SERVICE_TOKEN) private readonly projects: Pick<ProjectLookupService, 'verifiedSiteDays'>,
		/** B-44: the daily reports that make a check-in day valid. */
		@inject(WORK_REPORT_REPOSITORY_TOKEN) private readonly reports: Pick<IWorkReportRepository, 'listBetween'>,
		/** M09-18: paid days and wages; optional for the B-45 tests. */
		@inject(FREELANCE_WAGE_REPOSITORY_TOKEN) private readonly wages?: Pick<IFreelanceWageRepository, 'paidDays' | 'listForPeriod'>,
	) {}

	async summary(scope: THrScope, from: string, to: string): Promise<TFreelancePaySummary> {
		const people = await this.employees.listFreelance(scope.organizationId);
		const ids = people.map((person) => person.id);
		const [visits, reports, paidDays, wages] = await Promise.all([
			this.projects.verifiedSiteDays(ids, from, to),
			this.reports.listBetween(ids, from, to),
			this.wages ? this.wages.paidDays(ids, from, to) : Promise.resolve([]),
			this.wages ? this.wages.listForPeriod(ids, from, to) : Promise.resolve([]),
		]);
		const reported = new Set(reports.map((report) => `${report.employeeId}|${report.reportDate}`));
		const paid = new Set(paidDays.map((day) => `${day.employeeId}|${day.workDate}`));
		const byEmployee = new Map<string, Map<string, Map<string, string>>>();
		for (const visit of visits) {
			const days = byEmployee.get(visit.employeeId) ?? new Map<string, Map<string, string>>();
			const projects = days.get(visit.businessDate) ?? new Map<string, string>();
			projects.set(visit.projectCode, visit.projectId);
			days.set(visit.businessDate, projects);
			byEmployee.set(visit.employeeId, days);
		}
		const rows = people.map((person): TFreelancePayRow => {
			const days = [...(byEmployee.get(person.id) ?? new Map<string, Map<string, string>>()).entries()]
				.sort(([a], [b]) => a.localeCompare(b))
				.map(([date, projects]): TFreelancePayDay => {
					const sorted = [...projects.entries()].sort(([a], [b]) => a.localeCompare(b));
					return {
						date,
						projects: sorted.map(([code]) => code),
						projectIds: sorted.map(([, id]) => id),
						reported: reported.has(`${person.id}|${date}`),
						paid: paid.has(`${person.id}|${date}`),
					};
				});
			const validDays = days.filter((day) => day.reported).length;
			const unpaidDays = days.filter((day) => day.reported && !day.paid).length;
			const rate = person.freelanceRateType === 'daily' ? person.freelanceDailyRate : null;
			return {
				employeeId: person.id,
				employeeCode: person.employeeCode,
				name: person.fullName,
				employmentStatus: person.employmentStatus,
				rateType: person.freelanceRateType ?? null,
				dailyRate: person.freelanceDailyRate ?? null,
				checkInDays: days.length,
				validDays,
				amount: rate !== null && rate !== undefined ? times(rate, validDays) : null,
				paidDays: validDays - unpaidDays,
				unpaidDays,
				unpaidAmount: rate !== null && rate !== undefined ? times(rate, unpaidDays) : null,
				days,
				wages: wages
					.filter((wage) => wage.employeeId === person.id)
					.map((wage) => ({
						id: wage.id,
						rateType: wage.rateType,
						status: wage.status,
						amount: wage.amount,
						validDays: wage.validDays,
						periodFrom: wage.periodFrom,
						periodTo: wage.periodTo,
						projectId: wage.projectId,
						description: wage.description,
						paymentId: wage.paymentId,
						paidAt: wage.paidAt,
						voidReason: wage.voidReason,
					})),
			};
		});
		return {
			from,
			to,
			reportsRequired: true,
			rows,
			totalAmount: rows.reduce((sum, row) => sum + (row.amount ?? 0), 0),
			totalUnpaid: rows.reduce((sum, row) => sum + (row.unpaidAmount ?? 0), 0),
		};
	}
}
