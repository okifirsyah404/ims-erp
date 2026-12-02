import { cn } from 'cn';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent } from '@ims-erp/ui/components/card';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { CountryPhoneField } from '@/components/form/country-phone-field';
import LanguageSwitcher from '@/components/language-switcher';
import { PasswordInput } from '@/components/password-input';
import { claimFormProblem, USERNAME_RE } from '@/lib/claim';
import { claimInvestorInvitation, isUsernameAvailable, type TClaimTarget } from '@/lib/portal-api';
import { toE164 } from '@/lib/phone';
import { parsePhoneNumberFromString } from 'libphonenumber-js/min';

/** A stored phone as E.164, or `''` when it does not parse (the field then starts empty-valued). */
function initialPhone(value: string | null | undefined): string {
	if (!value) return '';
	const parsed = parsePhoneNumberFromString(value, 'ID');
	return parsed ? toE164(parsed.countryCallingCode, parsed.nationalNumber) : '';
}

/**
 * Investor claim form (decision 12): username (with the live availability
 * check web-admin uses), password and phone, the phone prefilled from the
 * investor row. No personal-data block: that belongs to the employee claim.
 * A successful claim signs the user in through the response's set-cookie.
 */
export function ClaimInvestorForm({
	className,
	token,
	target,
	onSuccess,
	...props
}: React.ComponentProps<'div'> & {
	token: string;
	target: TClaimTarget;
	onSuccess?: () => void;
}) {
	const { t } = useTranslation(['claim', 'investor', 'common']);
	const [username, setUsername] = useState('');
	const [password, setPassword] = useState('');
	const [phone, setPhone] = useState(() => initialPhone(target.phone));
	const [error, setError] = useState<string | null>(null);
	const [pending, setPending] = useState(false);
	// The answer is kept with the username it was for, so a stale answer is never shown.
	const [availability, setAvailability] = useState<{ username: string; available: boolean | null } | null>(null);

	useEffect(() => {
		if (!USERNAME_RE.test(username)) return;
		let cancelled = false;
		// Availability is an async external fact; the debounced effect is the sync.
		const timer = setTimeout(async () => {
			const result = await isUsernameAvailable(username);
			if (!cancelled) setAvailability({ username, available: result });
		}, 400);
		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	}, [username]);

	async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setError(null);
		const problem = claimFormProblem({ username, password, phone });
		if (problem === 'username') return setError(t('form.usernameInvalid'));
		if (problem === 'password') return setError(t('form.passwordShort'));
		if (problem === 'phone') return setError(t('form.phoneInvalid'));
		setPending(true);
		try {
			await claimInvestorInvitation(token, { username, password, phone });
			onSuccess?.();
		} catch (claimError) {
			setError(claimError instanceof Error ? claimError.message : t('common:error.failed'));
		} finally {
			setPending(false);
		}
	}

	const known = availability?.username === username && USERNAME_RE.test(username) ? availability.available : null;
	const availabilityMessage =
		known === null ? null : known ? t('form.usernameAvailable') : t('form.usernameTaken');

	return (
		<div className={cn('flex flex-col gap-6', className)} {...props}>
			<Card className='overflow-hidden p-0'>
				<CardContent className='p-6 md:p-8'>
					<FieldGroup>
						<div className='flex flex-col items-center gap-2 text-center'>
							<LanguageSwitcher />
							<h1 className='text-2xl font-bold'>{t('investor:claim.title')}</h1>
							<p className='text-balance text-muted-foreground'>
								{t('investor:claim.description', { name: target.name ?? target.email, email: target.email })}
							</p>
						</div>
						<form onSubmit={handleSubmit} noValidate>
							<FieldGroup>
								<Field>
									<FieldLabel htmlFor='claim-username'>{t('form.username')}</FieldLabel>
									<Input
										id='claim-username'
										value={username}
										required
										minLength={3}
										maxLength={30}
										autoComplete='username'
										onChange={(event) => setUsername(event.target.value)}
									/>
									<FieldDescription>{availabilityMessage}</FieldDescription>
								</Field>
								<Field>
									<FieldLabel htmlFor='claim-password'>{t('form.password')}</FieldLabel>
									<PasswordInput
										id='claim-password'
										value={password}
										required
										minLength={8}
										autoComplete='new-password'
										onChange={(event) => setPassword(event.target.value)}
									/>
								</Field>
								<Field>
									<FieldLabel htmlFor='claim-phone'>{t('form.phone')}</FieldLabel>
									<CountryPhoneField id='claim-phone' defaultValue={target.phone ?? null} onChange={setPhone} />
								</Field>
								{error && (
									<p className='text-sm text-destructive' role='alert'>
										{error}
									</p>
								)}
								<Button type='submit' className='w-full' disabled={pending}>
									{pending ? t('form.claiming') : t('form.submit')}
								</Button>
							</FieldGroup>
						</form>
					</FieldGroup>
				</CardContent>
			</Card>
		</div>
	);
}
