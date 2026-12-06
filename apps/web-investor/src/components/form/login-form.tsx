import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { cn } from 'cn';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AuthBrandPanel, AuthOtherApps } from '@ims-erp/ui/components/auth-brand-panel';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent } from '@ims-erp/ui/components/card';
import { Field, FieldGroup, FieldLabel } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import LanguageSwitcher from '@/components/language-switcher';
import { PasswordInput } from '@/components/password-input';
import { authClient } from '@/lib/auth-client';
import { companyBrandingQueryOptions } from '@/lib/portal-api';

/**
 * Addresses of the other two apps for the "wrong app?" links. Optional:
 * without `VITE_ADMIN_URL` / `VITE_EMPLOYEE_PORTAL_URL` the app is named as
 * plain text, never a guessed link that could break.
 */
const ADMIN_URL: string | undefined = import.meta.env.VITE_ADMIN_URL || undefined;
const EMPLOYEE_PORTAL_URL: string | undefined = import.meta.env.VITE_EMPLOYEE_PORTAL_URL || undefined;

/**
 * Login wired to Better Auth, exactly like web-employee's (decision 13): an
 * identifier with `@` goes to `signIn.email`, anything else to
 * `signIn.username`. No Google button.
 *
 * @remarks
 * U-11: two panels on desktop, stacked on mobile. The brand panel (violet
 * accent, inline illustration) replaces the bundled hero image; the form
 * panel ends with links to the other two apps.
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
	const { data: branding } = useQuery(companyBrandingQueryOptions);
	const companyName = branding?.name ?? 'Entragate';

	async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setError(null);
		setPending(true);
		try {
			const value = identifier.trim();
			const isEmail = value.includes('@');
			const { error: signInError } = isEmail
				? await authClient.signIn.email({ email: value, password })
				: await authClient.signIn.username({ username: value, password });
			if (signInError?.status === 429) {
				setError(t('login.tooManyAttempts'));
				return;
			}
			if (signInError) {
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
						variant='investor'
						eyebrow={companyName}
						imageUrl={branding?.onboardingUrl}
						appName={t('brand.investor.name')}
						audience={t('brand.investor.audience')}
					/>
					<form className='p-6 md:p-8' onSubmit={handleSubmit}>
						<FieldGroup>
							<div className='flex flex-col gap-1'>
								<h1 className='text-2xl font-bold'>{t('login.title')}</h1>
								<p className='text-balance text-muted-foreground'>
									{t('login.subtitle', { app: t('brand.investor.name') })}
								</p>
							</div>
							<Field>
								<FieldLabel htmlFor='identifier'>{t('login.identifier')}</FieldLabel>
								<Input
									id='identifier'
									name='username'
									type='text'
									placeholder={t('login.identifierPlaceholderInvestor')}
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
								<FieldLabel htmlFor='password'>{t('login.password')}</FieldLabel>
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
									<Link
										to='/forgot-password'
										className='ml-auto text-sm underline-offset-4 hover:text-foreground hover:underline'
									>
										{t('login.forgotPassword')}
									</Link>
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
									{ name: t('brand.employee.name'), url: EMPLOYEE_PORTAL_URL },
								]}
							/>
						</FieldGroup>
					</form>
				</CardContent>
			</Card>
			<LanguageSwitcher className='mx-auto flex justify-center gap-1' />
		</div>
	);
}
