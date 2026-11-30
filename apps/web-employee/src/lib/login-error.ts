/** `auth` keys a refused sign-in can show; none takes interpolation. */
export type TLoginErrorKey =
	| 'login.accountDeactivated'
	| 'login.invitationPending'
	| 'login.noAccess'
	| 'login.banned';

/**
 * Maps an `error` code on `/login?error=…` to an `auth` namespace message
 * key.
 *
 * @remarks
 * Google sign-in is gone from this app (PH-MASUK, K13), so the codes left are
 * the backend login gate's (`ACCOUNT_DEACTIVATED`, `INVITATION_PENDING`,
 * `WEB_ADMIN_ACCESS_DENIED`) and the admin plugin's `BANNED_USER`. A
 * password sign-in shows the backend's own (already translated) message
 * instead. Unknown codes show nothing.
 *
 * @returns The message key, or `null` when there is no known error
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
