/**
 * PH-UNDANG-F3 (ERP-0212): deactivating or removing a user revokes the
 * user's sessions through Better Auth's internal adapter. The admin-plugin
 * endpoint `revokeUserSessions` needs an admin session in the headers; the
 * gateway called it without one, so the request failed with 500 after the
 * status had been written.
 */
import { describe, expect, mock, test } from 'bun:test';

const deleteUserSessions = mock(async (_userId: string) => undefined);
const revokeUserSessions = mock(async () => {
	throw new Error('UNAUTHORIZED');
});

mock.module('@providers/better-auth/auth', () => ({
	auth: {
		$context: Promise.resolve({ internalAdapter: { deleteUserSessions } }),
		api: { revokeUserSessions },
	},
}));

const { BetterAuthUserManagementGateway } = await import(
	'../../src/app/user/adapters/better-auth-user-management'
);

describe('BetterAuthUserManagementGateway.revokeSessions', () => {
	test('deletes the sessions through the internal adapter, without the admin endpoint', async () => {
		await new BetterAuthUserManagementGateway().revokeSessions('user-1');
		expect(deleteUserSessions).toHaveBeenCalledWith('user-1');
		expect(revokeUserSessions).not.toHaveBeenCalled();
	});
});
