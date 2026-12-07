import { userHoldsPermission } from '@authorization/user-permission';
import type { IPermissionCheck } from '../contracts/webhook.contract';

/** {@link IPermissionCheck} over the authorization layer: roles read live. */
export class LivePermissionCheck implements IPermissionCheck {
	holds(userId: string, permission: string): Promise<boolean> {
		return userHoldsPermission(userId, permission);
	}
}
