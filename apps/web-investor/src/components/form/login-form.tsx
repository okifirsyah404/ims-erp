import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { cn } from 'cn';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent } from '@ims-erp/ui/components/card';
import { Field, FieldGroup, FieldLabel } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import heroImage from '@/assets/hero.png';
import LanguageSwitcher from '@/components/language-switcher';
import { PasswordInput } from '@/components/password-input';
import { authClient } from '@/lib/auth-client';
import { companyBrandingQueryOptions } from '@/lib/portal-api';

/**
 * Login wired to Better Auth, exactly like web-employee's (decision 13): an
 * identifier with `@` goes to `signIn.email`, anything else to
 * `signIn.username`. No Google button.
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
	const { t } = useTranslation(['auth', 'common', 'investor']);
	const { data: branding } = useQuery(companyBrandingQueryOptions);
	const appName = branding?.name ?? 'Entragate';

	async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setError(null);
		setPending(true);
		try {
			const isEmail = identifier.includes('@');
			const { error: signInError } = isEmail
				? await authClient.signIn.email({ email: identifier, password })
				: await authClient.signIn.username({ username: identifier, password });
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
					<form className='p-6 md:p-8' onSubmit={handleSubmit}>
						<FieldGroup>
							<div className='flex flex-col items-center gap-2 text-center'>
								<span className='text-xs font-medium tracking-wide text-muted-foreground uppercase'>
									{t('investor:app.name')}
								</span>
								<h1 className='text-2xl font-bold'>{t('login.title')}</h1>
								<p className='text-balance text-muted-foreground'>{t('login.subtitle', { app: appName })}</p>
							</div>
							<Field>
								<FieldLabel htmlFor='identifier'>{t('login.identifier')}</FieldLabel>
								<Input
									id='identifier'
									type='text'
									placeholder={t('login.identifierPlaceholder')}
									required
									value={identifier}
									onChange={(e) => setIdentifier(e.target.value)}
									autoComplete='username'
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor='password'>{t('login.password')}</FieldLabel>
								<PasswordInput
									id='password'
									required
									value={password}
									onChange={(e) => setPassword(e.target.value)}
									autoComplete='current-password'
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
								<p className='text-center text-sm text-destructive' role='alert'>
									{error}
								</p>
							)}
							<Field>
								<Button type='submit' className='w-full' disabled={pending}>
									{pending ? t('login.submitting') : t('login.submit')}
								</Button>
							</Field>
						</FieldGroup>
					</form>
					{/* The company's onboarding image, else the bundled hero (the panel
					    was left empty when no onboarding image was set, ERP-0256). */}
					<div className='relative hidden bg-muted md:block'>
						<img
							src={branding?.onboardingUrl ?? heroImage}
							alt={appName}
							className='absolute inset-0 h-full w-full object-cover dark:brightness-[0.2] dark:grayscale'
						/>
					</div>
				</CardContent>
			</Card>
			<LanguageSwitcher className='mx-auto flex justify-center gap-1' />
		</div>
	);
}
