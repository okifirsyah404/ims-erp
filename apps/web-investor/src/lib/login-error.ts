/** `auth` keys a refused sign-in can show; none takes interpolation. */
export type TLoginErrorKey = 'login.accountDeactivated' | 'login.invitationPending' | 'login.noAccess' | 'login.banned';

/**
 * Maps an `error` code on `/login?error=…` to an `auth` namespace message key
 * (same codes as web-employee: the backend login gate and the admin plugin).
 * `portal-denied` is handled by the login page itself. Unknown codes show nothing.
 */
export function loginErrorKey(code: string | undefined): TLoginErrorKey | null {
	switch (code) {
		case 'ACCOUNT_DEACTIVATED':
			return 'login.accountDeactivated';
		case 'INVITATION_PENDING':
			return 'login.invitationPending';
		case 'WEB_ADMIN_ACCESS_DENIED':
			return 'login.noAccess';
		case 'BANNED_USER':
			return 'login.banned';
		default:
			return null;
	}
}
