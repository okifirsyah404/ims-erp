import { LoginForm } from '@/components/form/login-form';
import { loginErrorKey } from '@/lib/login-error';
import { z } from 'zod';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
	createFileRoute,
	isRedirect,
	redirect,
	useNavigate,
} from '@tanstack/react-router';
import { getSession } from '@/lib/auth-client';
import { resetAndNavigate, safeRedirectPath } from '@/lib/account-switch';

/**
 * `redirect` carries the path the user originally requested (set by the
 * `_authed` guard); after sign-in they are sent straight back to it.
 * `error` carries a login-gate refusal code (`ACCOUNT_DEACTIVATED`,
 * `INVITATION_PENDING`, `WEB_ADMIN_ACCESS_DENIED`, `BANNED_USER`); Google
 * sign-in was removed in PH-MASUK.
 */
const loginSearchSchema = z.object({
	redirect: z.string().optional(),
	error: z.string().optional().catch(undefined),
});

export const Route = createFileRoute('/login/')({
	validateSearch: loginSearchSchema,
	// Inverse of the `_authed` guard: a user who already has a session has
	// no business on the login page. Honors the `redirect` param set by the
	// guard, otherwise goes to the app root.
	beforeLoad: async ({ search }) => {
		try {
			const { data } = await getSession();
			if (data) throw redirect({ href: safeRedirectPath(search.redirect) });
		} catch (error) {
			// A failed session check (e.g. network) must not block the login
			// form — only real redirects are re-thrown.
			if (isRedirect(error)) throw error;
		}
	},
	component: LoginPage,
});

function LoginPage() {
	const navigate = useNavigate({ from: Route.fullPath });
	const search = Route.useSearch();
	const { t } = useTranslation('auth');
	// Read the refusal once; it is cleared from the URL so a reload or a
	// shared link does not repeat it.
	const [initialErrorKey] = useState(() => loginErrorKey(search.error));

	useEffect(() => {
		if (!search.error) return;
		void navigate({
			search: { redirect: search.redirect },
			replace: true,
		});
	}, [search.error, search.redirect, navigate]);

	return (
		<div className='flex min-h-svh flex-col items-center justify-center bg-muted p-6 md:p-10'>
			<div className='w-full max-w-sm md:max-w-4xl'>
				<LoginForm
					initialError={initialErrorKey ? t(initialErrorKey) : null}
					onSuccess={() =>
						// Full page load with an empty cache, so the new account
						// never sees the previous one's cached data or buttons.
						// The path is kept verbatim (same-origin paths only).
						resetAndNavigate(search.redirect ?? '/')
					}
				/>
			</div>
		</div>
	);
}
