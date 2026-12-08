import type { ErpContext } from '@authorization/elysia-auth';
import type { IPermissionResolver } from '@authorization/permission-resolver';
import type { ErpPermissionRequest } from '@ims-erp/common';
import type { TTaskContext } from '../contracts/task.contract';

/**
 * Builds the server-derived caller of the admin task routes. The project
 * visibility rule is the project module's (whoever holds `project:assign`,
 * `project:read_cost`, `project:export` or `service_ticket:assign` sees every
 * project); `task:assign` lets the caller change any task.
 */
export async function taskContextFor(permissions: Pick<IPermissionResolver, 'hasPermission'>, erp: ErpContext): Promise<TTaskContext> {
	const roles = erp.member.role.split(',').map((role) => role.trim());
	const can = (request: ErpPermissionRequest) => permissions.hasPermission(erp.organizationId, roles, request);
	const [assign, readCost, exportAll, ticketAssign, taskAssign] = await Promise.all([
		can({ project: ['assign'] }),
		can({ project: ['read_cost'] }),
		can({ project: ['export'] }),
		can({ service_ticket: ['assign'] }),
		can({ task: ['assign'] }),
	]);
	return {
		organizationId: erp.organizationId,
		actorUserId: erp.session.user.id,
		canViewAllProjects: assign || readCost || exportAll || ticketAssign,
		canAssign: taskAssign,
	};
}
