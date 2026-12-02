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
	// Read the refusal once, then clear it from the URL so a reload does not repeat it.
	const [initialErrorKey] = useState(() => loginErrorKey(search.error));
	const [portalDenial] = useState(() =>
		search.error === 'portal-denied'
			? {
					title: i18nInstance.t('access.deniedTitle', { ns: 'investor' }),
					message: i18nInstance.t('access.denied', { ns: 'investor' }),
				}
			: null,
	);

	useEffect(() => {
		if (!search.error) return;
		void navigate({ search: { redirect: search.redirect }, replace: true });
	}, [search.error, search.redirect, navigate]);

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
					initialError={initialErrorKey ? t(initialErrorKey) : null}
					onSuccess={() => router.history.push(search.redirect ?? '/')}
				/>
			</div>
		</div>
	);
}
