/**
 * Password-change port of the auth provider (ERP-0254, IV-9, decision 14).
 *
 * @remarks
 * Better Auth changes and resets passwords inside its own endpoints, outside
 * the DI container. A module that must react (the investor module revokes
 * every trusted device of the user) registers an {@link IPasswordChangeListener}
 * under {@link PASSWORD_CHANGE_LISTENER_TOKEN}; the Better Auth hooks call
 * {@link notifyPasswordChanged}, which resolves every registered listener. The
 * provider never imports a module and no module reaches into another's
 * repository. A failing listener is logged, never thrown into the password
 * flow: the password is already changed by then.
 */
import { pinoLogger } from '@providers/logger/logger';
import { container, type DependencyContainer, type InjectionToken } from 'tsyringe';

export interface IPasswordChangeListener {
	/** The user's password was changed (by the user, a reset link, or an administrator). */
	passwordChanged(userId: string): Promise<void>;
}

export const PASSWORD_CHANGE_LISTENER_TOKEN: InjectionToken<IPasswordChangeListener> = Symbol(
	'PASSWORD_CHANGE_LISTENER',
);

/** Tells every registered listener that a user's password changed. */
export async function notifyPasswordChanged(
	userId: string,
	scope: Pick<DependencyContainer, 'isRegistered' | 'resolveAll'> = container,
): Promise<void> {
	if (!userId || !scope.isRegistered(PASSWORD_CHANGE_LISTENER_TOKEN, true)) return;
	for (const listener of scope.resolveAll(PASSWORD_CHANGE_LISTENER_TOKEN)) {
		try {
			await listener.passwordChanged(userId);
		} catch (error) {
			pinoLogger.error({ err: error, userId }, '[auth] password-change listener failed');
		}
	}
}
