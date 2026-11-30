import { inject, injectable } from 'tsyringe';
import { EMPLOYEE_REPOSITORY_TOKEN } from '../constants/di';
import type { IEmployeeRepository } from '../contracts/employee.repository.interface';

/**
 * Cross-module export facade for the HR module.
 *
 * @remarks
 * Consumed by other modules (e.g. `WarehouseService` validating the
 * warehouse PIC) through {@link `EXPORTED_HUMAN_RESOURCE_SERVICE_TOKEN`}. It depends
 * only on the module's own repository so cross-module consumers cannot
 * create a service-to-service cycle (elysia-module rule 3.5).
 */
@injectable()
export class ExportedEmployeeService {
	constructor(
		@inject(EMPLOYEE_REPOSITORY_TOKEN)
		private readonly repository: IEmployeeRepository,
	) {}

	/**
	 * Minimal snapshot for access/validity checks, or `null` when absent.
	 * `userId` is the login (null without one); M09-7 uses it to ask Projects
	 * about the employee's tasks (KL-10).
	 */
	async findEmployeeById(
		id: string,
	): Promise<{ id: string; organizationId: string | null; employmentStatus: string; userId: string | null } | null> {
		const row = await this.repository.findById(id);
		if (!row) return null;
		return {
			id: row.id,
			organizationId: row.organizationId,
			employmentStatus: row.employmentStatus,
			userId: row.userId ?? null,
		};
	}

	/**
	 * B-45 (KL-9): active employees with a login, for the project task
	 * assignee picker, with their placement and employment type as labels.
	 */
	async activeWorkers(
		organizationId: string,
	): Promise<{ userId: string; employeeId: string; name: string; placement: string; employmentType: string }[]> {
		const rows = await this.repository.listActiveWithLogin(organizationId);
		return rows.flatMap((row) =>
			row.userId
				? [{ userId: row.userId, employeeId: row.id, name: row.fullName, placement: row.placement, employmentType: row.employmentType }]
				: [],
		);
	}

	/** B-48: code and name of live employees by id, for per-person views of other modules. */
	async names(ids: string[]): Promise<Map<string, { code: string; name: string }>> {
		const rows = await this.repository.listByIds([...new Set(ids)]);
		return new Map(rows.map((row) => [row.id, { code: row.employeeCode, name: row.fullName }]));
	}

	/** Same snapshot by login user id (one alive employee per user). */
	async findEmployeeByUserId(
		userId: string,
	): Promise<{ id: string; organizationId: string | null; employmentStatus: string } | null> {
		const row = await this.repository.findByUserId(userId);
		if (!row) return null;
		return {
			id: row.id,
			organizationId: row.organizationId,
			employmentStatus: row.employmentStatus,
		};
	}
}
