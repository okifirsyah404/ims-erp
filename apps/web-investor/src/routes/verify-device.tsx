import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, isRedirect, redirect, useRouter } from '@tanstack/react-router';
import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent } from '@ims-erp/ui/components/card';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@ims-erp/ui/components/input-otp';
import { FieldLabel as OptionalLabel } from '@/components/form/field-label';
import LanguageSwitcher from '@/components/language-switcher';
import { currentLanguage } from '@/i18n';
import { getSession } from '@/lib/auth-client';
import { formatDateTime } from '@/lib/format';
import { portalStatusQueryOptions, requestDeviceChallenge, verifyDevice } from '@/lib/portal-api';
import { canEnterPortal, revokeSession } from '@/lib/portal-guard';
import { queryClient as appQueryClient } from '@/lib/query-client';

/** Length of the emailed device code (decision 14). */
export const DEVICE_CODE_LENGTH = 8;

const searchSchema = z.object({ redirect: z.string().optional() });

/**
 * IV-9 device verification.
 *
 * @remarks
 * Reached from `_authed` when `GET /me/status` reports `deviceVerified: false`.
 * "Send code" emails an 8-digit code (`POST /device/challenge`); the code
 * goes to `POST /device/verify`, which sets the signed device cookie. The page
 * then returns to the URL the investor originally asked for.
 */
export const Route = createFileRoute('/verify-device')({
	validateSearch: searchSchema,
	beforeLoad: async ({ search }) => {
		try {
			const { data } = await getSession();
			if (!data) throw redirect({ to: '/login', search: { redirect: search.redirect, error: undefined } });
			const entry = await canEnterPortal(appQueryClient);
			if (entry.kind === 'denied') {
				throw redirect({ to: '/login', search: { error: 'portal-denied', redirect: undefined } });
			}
			if (entry.kind === 'ok') throw redirect({ href: search.redirect ?? '/' });
		} catch (error) {
			if (isRedirect(error)) throw error;
			throw redirect({ to: '/login', search: { redirect: search.redirect, error: undefined } });
		}
	},
	component: VerifyDevicePage,
});

function VerifyDevicePage() {
	const { t } = useTranslation(['investor', 'common']);
	const router = useRouter();
	const queryClient = useQueryClient();
	const search = Route.useSearch();
	const [code, setCode] = useState('');
	const [label, setLabel] = useState('');
	const [sentUntil, setSentUntil] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	const challenge = useMutation({
		mutationFn: requestDeviceChallenge,
		onMutate: () => setError(null),
		onSuccess: (result) => setSentUntil(formatDateTime(result?.expiresAt ?? null, currentLanguage())),
		onError: (cause) => setError(cause instanceof Error ? cause.message : t('common:error.failed')),
	});

	const verify = useMutation({
		mutationFn: () => verifyDevice({ code, label: label.trim() || undefined }),
		onMutate: () => setError(null),
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: portalStatusQueryOptions.queryKey });
			router.history.push(search.redirect ?? '/');
		},
		onError: (cause) => setError(cause instanceof Error ? cause.message : t('common:error.failed')),
	});

	async function handleSignOut() {
		await revokeSession(queryClient);
		await router.navigate({ to: '/login', search: { redirect: undefined, error: undefined } });
	}

	return (
		<div className='flex min-h-svh flex-col items-center justify-center bg-muted p-6 md:p-10'>
			<div className='flex w-full max-w-sm flex-col gap-6'>
				<Card>
					<CardContent className='p-6 md:p-8'>
						<FieldGroup>
							<div className='flex flex-col items-center gap-2 text-center'>
								<span className='flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary'>
									<ShieldCheck className='size-5' />
								</span>
								<h1 className='text-2xl font-bold'>{t('device.title')}</h1>
								<p className='text-balance text-sm text-muted-foreground'>{t('device.subtitle')}</p>
							</div>
							<Button
								type='button'
								variant={sentUntil ? 'outline' : 'default'}
								disabled={challenge.isPending}
								onClick={() => challenge.mutate()}
							>
								{challenge.isPending ? t('device.sending') : sentUntil ? t('device.resend') : t('device.send')}
							</Button>
							{sentUntil ? (
								<p className='text-center text-sm text-muted-foreground' role='status'>
									{t('device.sent', { time: sentUntil })}
								</p>
							) : null}
							<form
								onSubmit={(event) => {
									event.preventDefault();
									if (code.length !== DEVICE_CODE_LENGTH) {
										setError(t('device.codeIncomplete'));
										return;
									}
									verify.mutate();
								}}
							>
								<FieldGroup>
									<Field>
										<FieldLabel htmlFor='device-code'>{t('device.code')}</FieldLabel>
										<InputOTP
											id='device-code'
											maxLength={DEVICE_CODE_LENGTH}
											pattern='^\d*$'
											inputMode='numeric'
											autoComplete='one-time-code'
											value={code}
											onChange={setCode}
											containerClassName='justify-center'
										>
											<InputOTPGroup>
												{Array.from({ length: DEVICE_CODE_LENGTH }, (_, index) => (
													<InputOTPSlot key={index} index={index} />
												))}
											</InputOTPGroup>
										</InputOTP>
									</Field>
									<Field>
										<OptionalLabel htmlFor='device-label' optional>
											{t('device.label')}
										</OptionalLabel>
										<Input
											id='device-label'
											maxLength={200}
											value={label}
											placeholder={t('device.labelPlaceholder')}
											onChange={(event) => setLabel(event.target.value)}
										/>
										<FieldDescription>{t('device.trustNote')}</FieldDescription>
									</Field>
									{error && (
										<p className='text-center text-sm text-destructive' role='alert'>
											{error}
										</p>
									)}
									<Button type='submit' disabled={verify.isPending}>
										{verify.isPending ? t('device.verifying') : t('device.verify')}
									</Button>
								</FieldGroup>
							</form>
							<Button type='button' variant='ghost' onClick={() => void handleSignOut()}>
								{t('device.signOut')}
							</Button>
						</FieldGroup>
					</CardContent>
				</Card>
				<LanguageSwitcher className='mx-auto flex justify-center gap-1' />
			</div>
		</div>
	);
}
