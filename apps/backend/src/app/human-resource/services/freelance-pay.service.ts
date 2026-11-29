import { PROJECT_LOOKUP_SERVICE_TOKEN } from '@app/project/constants/di';
import type { ProjectLookupService } from '@app/project/services/project-lookup.service';
import { inject, injectable } from 'tsyringe';
import { EMPLOYEE_REPOSITORY_TOKEN, WORK_REPORT_REPOSITORY_TOKEN } from '../constants/di';
import type { IEmployeeRepository } from '../contracts/employee.repository.interface';
import type { IWorkReportRepository } from '../contracts/work-report.contract';
import type { THrScope } from '../contracts/hr-records.contract';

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
	/** The check-in days with the project codes and whether that day has a daily report. */
	days: { date: string; projects: string[]; reported: boolean }[];
};

export type TFreelancePaySummary = {
	from: string;
	to: string;
	/** Whether a day also needs the daily report (KL-4): true since B-44. */
	reportsRequired: boolean;
	rows: TFreelancePayRow[];
	totalAmount: number;
};

/**
 * Freelance pay recap (B-45, KL-4): per freelance employee, the valid working
 * days in a period and, for a daily freelancer, the amount due. Finance pays
 * it (the pay button is Oki's M09-18); nothing is posted here.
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
	) {}

	async summary(scope: THrScope, from: string, to: string): Promise<TFreelancePaySummary> {
		const people = await this.employees.listFreelance(scope.organizationId);
		const ids = people.map((person) => person.id);
		const [visits, reports] = await Promise.all([this.projects.verifiedSiteDays(ids, from, to), this.reports.listBetween(ids, from, to)]);
		const reported = new Set(reports.map((report) => `${report.employeeId}|${report.reportDate}`));
		const byEmployee = new Map<string, Map<string, Set<string>>>();
		for (const visit of visits) {
			const days = byEmployee.get(visit.employeeId) ?? new Map<string, Set<string>>();
			const projects = days.get(visit.businessDate) ?? new Set<string>();
			projects.add(visit.projectCode);
			days.set(visit.businessDate, projects);
			byEmployee.set(visit.employeeId, days);
		}
		const rows = people.map((person): TFreelancePayRow => {
			const days = [...(byEmployee.get(person.id) ?? new Map<string, Set<string>>()).entries()]
				.sort(([a], [b]) => a.localeCompare(b))
				.map(([date, projects]) => ({ date, projects: [...projects].sort(), reported: reported.has(`${person.id}|${date}`) }));
			const validDays = days.filter((day) => day.reported).length;
			const daily = person.freelanceRateType === 'daily' && person.freelanceDailyRate !== null;
			return {
				employeeId: person.id,
				employeeCode: person.employeeCode,
				name: person.fullName,
				employmentStatus: person.employmentStatus,
				rateType: person.freelanceRateType ?? null,
				dailyRate: person.freelanceDailyRate ?? null,
				checkInDays: days.length,
				validDays,
				amount: daily ? validDays * (person.freelanceDailyRate ?? 0) : null,
				days,
			};
		});
		return {
			from,
			to,
			reportsRequired: true,
			rows,
			totalAmount: rows.reduce((sum, row) => sum + (row.amount ?? 0), 0),
		};
	}
}
