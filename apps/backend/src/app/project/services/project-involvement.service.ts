import { EXPORTED_HUMAN_RESOURCE_SERVICE_TOKEN } from '@app/human-resource/constants/di';
import type { ExportedEmployeeService } from '@app/human-resource/services/exported-employee.service';
import { EXPORTED_TASK_SERVICE_TOKEN } from '@app/task/constants/di';
import type { ExportedTaskService } from '@app/task/services/exported-task.service';
import { inject, injectable } from 'tsyringe';
import type { TProjectInvolvement } from '../contracts/project.repository.interface';

/**
 * Who is involved in which project (ADR-0035): the PIC (`pic_user_id`) or an
 * employee holding a live task in it. Tasks live in the task module and are
 * assigned to employees, so the caller's login is resolved to their employee
 * through the HR contract and their task projects read through the task
 * module's repository-only facade.
 */
@injectable()
export class ProjectInvolvementService {
	constructor(
		@inject(EXPORTED_HUMAN_RESOURCE_SERVICE_TOKEN)
		private readonly employees: Pick<ExportedEmployeeService, 'findEmployeeByUserId'>,
		@inject(EXPORTED_TASK_SERVICE_TOKEN)
		private readonly tasks: Pick<ExportedTaskService, 'taskProjectIds'>,
	) {}

	/** The visibility filter of the project lists for this user. */
	async of(userId: string): Promise<TProjectInvolvement> {
		const employee = await this.employees.findEmployeeByUserId(userId);
		return { userId, projectIds: employee ? await this.tasks.taskProjectIds(employee.id) : [] };
	}

	/** Whether the user leads the project or their employee holds a live task in it. */
	async isInvolved(project: { id: string; picUserId: string | null }, userId: string): Promise<boolean> {
		if (project.picUserId === userId) return true;
		return (await this.of(userId)).projectIds.includes(project.id);
	}
}
