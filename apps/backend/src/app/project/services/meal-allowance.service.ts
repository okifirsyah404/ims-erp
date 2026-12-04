import type { MealZone, TSiteAttendanceSelect } from '@drizzle/schemas/project.schema';
import { EXPORTED_FINANCE_SERVICE_TOKEN } from '@app/finance/constants/di';
import type { ExportedFinanceService } from '@app/finance/services/exported-finance.service';
import { EXPORTED_HUMAN_RESOURCE_SERVICE_TOKEN } from '@app/human-resource/constants/di';
import type { ExportedEmployeeService } from '@app/human-resource/services/exported-employee.service';
import { times } from '@ims-erp/common/money';
import { inject, injectable } from 'tsyringe';
import { SITE_ATTENDANCE_REPOSITORY_TOKEN } from '../constants/di';
import type { ISiteAttendanceRepository } from '../contracts/site-attendance.repository.interface';
import { ProjectNotFoundError } from '../errors/project.errors';

type TPersonRef = { id: string; code: string; name: string };

/** One verified visit as the meal allowance counts it. */
export type TMealDay = { id: string; employeeId: string; businessDate: string; mealZone: MealZone | null };

/** Settings -> Travel daily rates (IDR minor units); `null` = not set. */
export type TMealRates = { inTown: number | null; outOfTown: number | null };

/** B-48 (BP-2): the daily meal allowance of one project (display only). */
export type TMealAllowance = {
	rates: TMealRates;
	total: number;
	byPerson: { employee: TPersonRef; inTownDays: number; outOfTownDays: number; unmarkedDays: number; amount: number }[];
	days: { attendanceId: string; employee: TPersonRef; businessDate: string; mealZone: MealZone | null }[];
};

/**
 * Pure rule of BP-2: every verified visit is one field day on that project
 * (two projects on the same day are two allowances, owner decision
 * 2026-12-03); a marked day earns the rate of its zone, an unmarked day earns
 * nothing until it is marked, and an unset rate counts as 0.
 */
export function computeMealAllowance(
	days: readonly TMealDay[],
	rates: TMealRates,
	names: ReadonlyMap<string, { code: string; name: string }>,
): TMealAllowance {
	const personOf = (employeeId: string): TPersonRef => {
		const found = names.get(employeeId);
		return { id: employeeId, code: found?.code ?? '', name: found?.name ?? '' };
	};
	const people = new Map<string, { inTownDays: number; outOfTownDays: number; unmarkedDays: number }>();
	for (const day of days) {
		const person = people.get(day.employeeId) ?? { inTownDays: 0, outOfTownDays: 0, unmarkedDays: 0 };
		if (day.mealZone === 'in_town') person.inTownDays += 1;
		else if (day.mealZone === 'out_of_town') person.outOfTownDays += 1;
		else person.unmarkedDays += 1;
		people.set(day.employeeId, person);
	}
	const byPerson = [...people.entries()]
		.map(([employeeId, count]) => ({
			employee: personOf(employeeId),
			...count,
			amount: times(rates.inTown ?? 0, count.inTownDays) + times(rates.outOfTown ?? 0, count.outOfTownDays),
		}))
		.sort((a, b) => b.amount - a.amount || a.employee.name.localeCompare(b.employee.name));
	return {
		rates,
		total: byPerson.reduce((sum, person) => sum + person.amount, 0),
		byPerson,
		days: days.map((day) => ({
			attendanceId: day.id,
			employee: personOf(day.employeeId),
			businessDate: day.businessDate,
			mealZone: day.mealZone,
		})),
	};
}

/**
 * B-48 step 3 (BP-2): the fixed daily meal allowance of a project, computed
 * on read from its verified site visits and the rates in Settings -> Travel
 * (M09-19, read through the finance module's repository-only facade).
 *
 * @remarks
 * Display only (owner decision 2026-12-03): nothing is posted and the amount
 * is not part of the project cost total; paying it stays with finance
 * (advances, payroll). The zone of a day is picked by the employee at
 * check-in; {@link setZone} is the correction by a caller holding
 * `project:assign` (owner, project manager).
 */
@injectable()
export class MealAllowanceService {
	constructor(
		@inject(SITE_ATTENDANCE_REPOSITORY_TOKEN)
		private readonly visits: Pick<ISiteAttendanceRepository, 'mealDays' | 'findById' | 'setMealZone'>,
		@inject(EXPORTED_FINANCE_SERVICE_TOKEN)
		private readonly finance: Pick<ExportedFinanceService, 'travelMealAllowance'>,
		@inject(EXPORTED_HUMAN_RESOURCE_SERVICE_TOKEN)
		private readonly employees?: Pick<ExportedEmployeeService, 'names'>,
	) {}

	async forProject(organizationId: string, projectId: string): Promise<TMealAllowance> {
		const [days, rates] = await Promise.all([
			this.visits.mealDays(projectId),
			this.finance.travelMealAllowance(organizationId),
		]);
		const ids = [...new Set(days.map((day) => day.employeeId))];
		const names = ids.length > 0 && this.employees ? await this.employees.names(ids) : new Map<string, { code: string; name: string }>();
		return computeMealAllowance(days, rates, names);
	}

	/**
	 * Corrects the zone of one verified visit of the project. A visit of
	 * another project, an `out_of_range` row or a removed one answers 404.
	 */
	async setZone(projectId: string, attendanceId: string, mealZone: MealZone): Promise<TSiteAttendanceSelect> {
		const row = await this.visits.findById(attendanceId);
		if (!row || row.projectId !== projectId || row.status !== 'verified') throw new ProjectNotFoundError();
		const updated = await this.visits.setMealZone(attendanceId, mealZone);
		if (!updated) throw new ProjectNotFoundError();
		return updated;
	}
}
