import { createFileRoute, isRedirect, redirect, useNavigate, useRouter } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { LoginForm } from '@/components/form/login-form';
import { i18nInstance } from '@/i18n';
import { getSession } from '@/lib/auth-client';
import { loginErrorKey } from '@/lib/login-error';

/**
 * `redirect` carries the path the user originally asked for (set by the
 * `_authed` guard). `error` is a Better Auth / login-gate code, or
 * `portal-denied` after the guard revoked a session that is not an active
 * investor (decision 13).
 */
const loginSearchSchema = z.object({
	redirect: z.string().optional(),
	error: z.string().optional().catch(undefined),
});

export const Route = createFileRoute('/login/')({
	validateSearch: loginSearchSchema,
	// A signed-in user has no business here; `_authed` re-checks investor access.
	beforeLoad: async ({ search }) => {
		try {
			const { data } = await getSession();
			if (data) throw redirect({ href: search.redirect ?? '/' });
		} catch (error) {
			if (isRedirect(error)) throw error;
		}
	},
	component: LoginPage,
});

function LoginPage() {
	const router = useRouter();
	const navigate = useNavigate({ from: Route.fullPath });
	const search = Route.useSearch();
	const { t } = useTranslation('auth');
	// The refusal on `?error=` is kept in state, then cleared from the URL so a
	// reload does not repeat it. It is captured on every change of the param,
	// not only on mount: a sign-in refused by the `_authed` guard redirects to
	// `/login?error=portal-denied` while this page is still mounted, and a
	// mount-only read left that refusal without any message (ERP-0256).
	const [refusal, setRefusal] = useState(() => ({ code: search.error, seq: 0 }));
	// Adjust state while rendering when the param changes (React's "previous
	// render" pattern), so the effect below only syncs the URL.
	const [seenError, setSeenError] = useState(search.error);
	if (search.error !== seenError) {
		const code = search.error;
		setSeenError(code);
		if (code) setRefusal((current) => ({ code, seq: current.seq + 1 }));
	}

	useEffect(() => {
		if (!search.error) return;
		void navigate({ search: { redirect: search.redirect }, replace: true });
	}, [search.error, search.redirect, navigate]);

	const initialErrorKey = loginErrorKey(refusal.code);
	const portalDenial =
		refusal.code === 'portal-denied'
			? {
					title: i18nInstance.t('access.deniedTitle', { ns: 'investor' }),
					message: i18nInstance.t('access.denied', { ns: 'investor' }),
				}
			: null;

	return (
		<div className='flex min-h-svh flex-col items-center justify-center bg-muted p-6 md:p-10'>
			<div className='w-full max-w-sm space-y-4 md:max-w-4xl'>
				{portalDenial ? (
					<div role='alert' className='rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm'>
						<p className='font-medium'>{portalDenial.title}</p>
						<p className='mt-1 text-muted-foreground'>{portalDenial.message}</p>
					</div>
				) : null}
				<LoginForm
					// A new refusal remounts the form so its own message state starts from it.
					key={refusal.seq}
					initialError={initialErrorKey ? t(initialErrorKey) : null}
					onSuccess={() => router.history.push(search.redirect ?? '/')}
				/>
			</div>
		</div>
	);
}
