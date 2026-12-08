import type { TProjectSelect } from '@drizzle/schemas/project.schema';
import { EXPORTED_TASK_SERVICE_TOKEN } from '@app/task/constants/di';
import type { ExportedTaskService } from '@app/task/services/exported-task.service';
import type { TPaginationResult } from '@ims-erp/common';
import { inject, injectable } from 'tsyringe';
import { PROJECT_INVOLVEMENT_SERVICE_TOKEN, PROJECT_REPOSITORY_TOKEN, PROJECT_SERVICE_TOKEN } from '../constants/di';
import type { ProjectInvolvementService } from './project-involvement.service';
import type { IProjectRepository, TProjectPaginationRequest } from '../contracts/project.repository.interface';
import type { TEvidenceUploadRequest } from '../contracts/project.contract';
import type { TPortalActor } from './site-attendance.service';
import type { ProjectService, TProjectContext, TProjectDetail } from './project.service';
import { ProjectForbiddenError, ProjectNotFoundError } from '../errors/project.errors';

/**
 * The employee portal's view of projects (Phase B).
 *
 * @remarks
 * Deliberately thin: the rules already live in {@link ProjectService}
 * (visibility, evidence sniffing, presigned URLs). Task writes moved to the
 * task module (`/tasks/me`, ADR-0035).
 * This class only builds the caller's {@link TProjectContext} from the two
 * facts the portal has - the employee and the project's `pic_user_id` - and
 * narrows reads to "assigned to me".
 *
 * PIC rights come from `project.projects.pic_user_id = caller`, which is the
 * same fact the admin screen shows. No organization permission is consulted:
 * a technician holds `project:read` but no write grant, and the portal exists
 * to let exactly that person run the site.
 */
@injectable()
export class PortalProjectService {
	constructor(
		@inject(PROJECT_REPOSITORY_TOKEN) private readonly repository: IProjectRepository,
		@inject(PROJECT_SERVICE_TOKEN) private readonly service: ProjectService,
		/** ADR-0035: PIC or a live task in the task module. */
		@inject(PROJECT_INVOLVEMENT_SERVICE_TOKEN)
		private readonly involvement: Pick<ProjectInvolvementService, 'of' | 'isInvolved'>,
		/** ADR-0035: a non-PIC attaches evidence only to a task assigned to them. */
		@inject(EXPORTED_TASK_SERVICE_TOKEN)
		private readonly tasks: Pick<ExportedTaskService, 'findTask'>,
	) {}

	/** Projects the caller is involved in (PIC or has a live task). */
	async list(actor: TPortalActor, query: TProjectPaginationRequest): Promise<TPaginationResult<TProjectSelect & { isPic: boolean }>> {
		const result = await this.repository.paginate({ ...query, involved: await this.involvement.of(actor.userId) });
		return {
			meta: result.meta,
			data: result.data.map((project) => ({ ...project, isPic: project.picUserId === actor.userId })),
		};
	}

	private async isPic(actor: TPortalActor, projectId: string): Promise<boolean> {
		const project = await this.repository.findById(projectId);
		if (!project) throw new ProjectNotFoundError();
		if (!(await this.involvement.isInvolved(project, actor.userId))) throw new ProjectNotFoundError();
		return project.picUserId === actor.userId;
	}

	private context(actor: TPortalActor, pic: boolean): TProjectContext {
		return {
			organizationId: actor.organizationId,
			actorUserId: actor.userId,
			// The portal never shows another project's costs, and a PIC manages
			// tasks but not money (grill decision).
			canViewAll: false,
			canSeeCost: false,
			canAssignTasks: pic,
			canManage: pic,
		};
	}

	/** Members who may be assigned a task (same list the admin screen shows). */
	staff(actor: TPortalActor): Promise<{ pics: { userId: string; name: string }[]; workers: { userId: string; name: string }[] }> {
		return this.service.staff(this.context(actor, false));
	}

	async get(actor: TPortalActor, projectId: string): Promise<TProjectDetail & { isPic: boolean }> {
		const pic = await this.isPic(actor, projectId);
		const detail = await this.service.get(this.context(actor, pic), projectId);
		return { ...detail, costs: null, isPic: pic };
	}

	async addEvidence(actor: TPortalActor, projectId: string, body: TEvidenceUploadRequest) {
		const pic = await this.isPic(actor, projectId);
		if (!pic) {
			// A non-PIC may only attach evidence to their own task.
			if (!body.taskId) throw new ProjectForbiddenError('evidence');
			const task = await this.tasks.findTask(body.taskId);
			if (!task || task.projectId !== projectId || task.assigneeEmployeeId !== actor.employeeId) throw new ProjectForbiddenError('evidence');
		}
		return this.service.addEvidence(this.context(actor, pic), projectId, body);
	}

	async removeEvidence(actor: TPortalActor, projectId: string, evidenceId: string) {
		const pic = await this.isPic(actor, projectId);
		return this.service.removeEvidence(this.context(actor, pic), projectId, evidenceId);
	}
}


