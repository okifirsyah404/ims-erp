import { cn } from 'cn';

import LanguageSwitcher from '@/components/language-switcher';
import { PasswordInput } from '@/components/password-input';
import { authClient } from '@/lib/auth-client';
import { companyBrandingQueryOptions } from '@/lib/company-api';
import { useQuery } from '@tanstack/react-query';
import { AuthBrandPanel, AuthOtherApps } from '@ims-erp/ui/components/auth-brand-panel';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent } from '@ims-erp/ui/components/card';
import { Field, FieldGroup, FieldLabel } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Addresses of the other two apps for the "wrong app?" links. Optional:
 * without `VITE_ADMIN_URL` / `VITE_INVESTOR_PORTAL_URL` the app is named as
 * plain text, never a guessed link that could break.
 */
const ADMIN_URL: string | undefined = import.meta.env.VITE_ADMIN_URL || undefined;
const INVESTOR_PORTAL_URL: string | undefined =
	import.meta.env.VITE_INVESTOR_PORTAL_URL || undefined;

/**
 * Login wired to Better Auth. Credentials go through `signIn.email` when the
 * identifier contains `@`, otherwise `signIn.username`. There is no Google
 * button: internal staff sign in with a password only (PH-MASUK, K13).
 *
 * @remarks
 * U-11: two panels on desktop, stacked on mobile. The brand panel carries the
 * app identity (name, audience, green accent, inline illustration) and
 * replaces the old `/hero.png`, which did not exist (finding E2), so the
 * portal no longer looks exactly like web-admin. The form panel ends with
 * links to the other two apps.
 */
export function LoginForm({
	className,
	onSuccess,
	initialError,
	...props
}: React.ComponentProps<'div'> & {
	onSuccess?: () => void;
	/** Message for a refusal passed on `/login?error=…`. */
	initialError?: string | null;
}) {
	const [identifier, setIdentifier] = useState('');
	const [password, setPassword] = useState('');
	const [error, setError] = useState<string | null>(initialError ?? null);
	const [pending, setPending] = useState(false);
	const { t } = useTranslation(['auth', 'common']);
	// Public endpoint (no session): the company display name.
	const { data: branding } = useQuery(companyBrandingQueryOptions());
	const companyName = branding?.name ?? 'Entragate';

	async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setError(null);
		setPending(true);
		try {
			/**
			 * An email goes to `signIn.email`. Routing it through
			 * `/sign-in/username` fails for accounts created by sign-up, which
			 * have no `username` (the `email-identifier` hook falls back to the
			 * raw email and the username plugin rejects it with 422). Unknown
			 * emails and wrong passwords return the same generic error.
			 */
			const value = identifier.trim();
			const isEmail = value.includes('@');
			const { error: signInError } = isEmail
				? await authClient.signIn.email({ email: value, password })
				: await authClient.signIn.username({ username: value, password });
			if (signInError?.status === 429) {
				// Better Auth's rate limiter (P7-7) answers without an error code,
				// so its message is not localized: ours replaces it.
				setError(t('login.tooManyAttempts'));
				return;
			}
			if (signInError) {
				// Better Auth's message comes back already localized (the backend
				// runs the i18n plugin with header detection); the fallback is ours.
				setError(signInError.message ?? t('login.invalidCredentials'));
				return;
			}
			onSuccess?.();
		} catch {
			setError(t('common:error.network'));
		} finally {
			setPending(false);
		}
	}

	return (
		<div className={cn('flex flex-col gap-6', className)} {...props}>
			<Card className='overflow-hidden p-0'>
				<CardContent className='grid p-0 md:grid-cols-2'>
					<AuthBrandPanel
						variant='employee'
						eyebrow={companyName}
						imageUrl={branding?.onboardingUrl}
						appName={t('brand.employee.name')}
						audience={t('brand.employee.audience')}
					/>
					<form className='p-6 md:p-8' onSubmit={handleSubmit}>
						<FieldGroup>
							<div className='flex flex-col gap-1'>
								<h1 className='text-2xl font-bold'>{t('login.title')}</h1>
								<p className='text-balance text-muted-foreground'>
									{t('login.subtitle', { app: t('brand.employee.name') })}
								</p>
							</div>
							<Field>
								<FieldLabel htmlFor='identifier'>
									{t('login.identifier')}
								</FieldLabel>
								<Input
									id='identifier'
									name='username'
									type='text'
									placeholder={t('login.identifierPlaceholder')}
									required
									value={identifier}
									onChange={(e) => setIdentifier(e.target.value)}
									autoComplete='username'
									autoCapitalize='none'
									spellCheck={false}
									aria-invalid={error ? true : undefined}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor='password'>
									{t('login.password')}
								</FieldLabel>
								<PasswordInput
									id='password'
									name='password'
									required
									placeholder={t('login.passwordPlaceholder')}
									value={password}
									onChange={(e) => setPassword(e.target.value)}
									autoComplete='current-password'
									aria-invalid={error ? true : undefined}
								/>
								<div className='flex justify-end'>
									<a
										href='/forgot-password'
										className='hover:text-foreground ml-auto text-sm underline-offset-4 hover:underline'
									>
										{t('login.forgotPassword')}
									</a>
								</div>
							</Field>
							{error && (
								<p
									className='rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive'
									role='alert'
								>
									{error}
								</p>
							)}
							<Field>
								<Button type='submit' className='w-full' disabled={pending}>
									{pending ? t('login.submitting') : t('login.submit')}
								</Button>
							</Field>
							<AuthOtherApps
								label={t('login.otherApps')}
								apps={[
									{ name: t('brand.admin.name'), url: ADMIN_URL },
									{ name: t('brand.investor.name'), url: INVESTOR_PORTAL_URL },
								]}
							/>
						</FieldGroup>
					</form>
				</CardContent>
			</Card>
			{/* Logged-out users never see the sidebar switcher, so the auth
			    screens carry their own. */}
			<LanguageSwitcher className='mx-auto flex justify-center gap-1' />
		</div>
	);
}
