import type { ErpPermissionRequest } from '@ims-erp/common';
import { authorizeErpPermissions } from '@providers/better-auth/ac/organization-ac';
import { loadApiKeyActor, loadStaffMemberRoles } from '@providers/better-auth/options/session.auth';

/**
 * Whether a user holds a permission right now (ADR-0034, BE-5-2).
 *
 * @remarks
 * Read live, the same way a personal API key is: the user must still pass the
 * web-admin gate (active, not banned, an internal organization role) and one
 * of their memberships must grant the permission. Used before every webhook
 * delivery, so a webhook stops when its creator leaves or is demoted.
 *
 * @param permission - `resource:action`, e.g. `quotation:read`
 */
export async function userHoldsPermission(userId: string, permission: string): Promise<boolean> {
	const actor = await loadApiKeyActor(userId);
	if (!actor) return false;
	const [resource, action] = permission.split(':') as [string, string];
	const request = { [resource]: [action] } as ErpPermissionRequest;
	return actor.memberships.some((membership) =>
		authorizeErpPermissions(
			membership.role.split(',').map((role) => role.trim()),
			request,
		),
	);
}

/**
 * Every active staff member holding a permission now (ADR-0034, BE-6-1),
 * e.g. the holders of `quotation:approve` told about a submitted quotation.
 */
export async function usersHoldingPermission(permission: string): Promise<string[]> {
	const [resource, action] = permission.split(':') as [string, string];
	const request = { [resource]: [action] } as ErpPermissionRequest;
	const holders = new Set<string>();
	for (const membership of await loadStaffMemberRoles()) {
		if (authorizeErpPermissions(membership.role.split(',').map((role) => role.trim()), request)) holders.add(membership.userId);
	}
	return [...holders];
}
