import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@ims-erp/ui/components/button';
import { Field, FieldGroup, FieldLabel } from '@ims-erp/ui/components/field';
import { SectionCard } from '@/components/dashboard/section-card';
import { PasswordInput } from '@/components/password-input';
import { toast } from '@/components/toast';
import { authClient } from '@/lib/auth-client';
import { PORTAL_QUERY_KEY } from '@/lib/portal-api';

/**
 * Change password through Better Auth's `changePassword`.
 *
 * @remarks
 * Other sessions are revoked, and the backend revokes every trusted device of
 * the investor (decision 14), this one included. After success the cached
 * portal status is dropped and the route guard re-runs, so the investor lands
 * on `/verify-device` instead of hitting a 403 on the next call.
 */
export function ChangePasswordCard() {
	const { t } = useTranslation(['investor', 'common']);
	const router = useRouter();
	const queryClient = useQueryClient();
	const [currentPassword, setCurrentPassword] = useState('');
	const [newPassword, setNewPassword] = useState('');
	const [confirmPassword, setConfirmPassword] = useState('');

	const change = useMutation({
		mutationFn: async () => {
			if (newPassword.length < 8) throw new Error(t('changePassword.hint'));
			if (newPassword !== confirmPassword) throw new Error(t('changePassword.mismatch'));
			const { error } = await authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true });
			if (error) throw new Error(error.message ?? t('common:error.failed'));
		},
		onSuccess: async () => {
			toast.success(t('changePassword.changed'));
			setCurrentPassword('');
			setNewPassword('');
			setConfirmPassword('');
			queryClient.removeQueries({ queryKey: PORTAL_QUERY_KEY });
			await router.invalidate();
		},
		onError: (error) => toast.error(error instanceof Error ? error.message : t('common:error.failed')),
	});

	return (
		<SectionCard title={t('changePassword.title')} description={t('changePassword.description')}>
			<form
				className='flex flex-col gap-4'
				onSubmit={(event) => {
					event.preventDefault();
					change.mutate();
				}}
			>
				<FieldGroup className='grid gap-4 sm:grid-cols-2'>
					<Field className='sm:col-span-2'>
						<FieldLabel htmlFor='current-password'>{t('changePassword.current')}</FieldLabel>
						<PasswordInput
							id='current-password'
							autoComplete='current-password'
							value={currentPassword}
							onChange={(event) => setCurrentPassword(event.target.value)}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor='new-password'>{t('changePassword.new')}</FieldLabel>
						<PasswordInput
							id='new-password'
							autoComplete='new-password'
							value={newPassword}
							onChange={(event) => setNewPassword(event.target.value)}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor='confirm-password'>{t('changePassword.confirm')}</FieldLabel>
						<PasswordInput
							id='confirm-password'
							autoComplete='new-password'
							value={confirmPassword}
							onChange={(event) => setConfirmPassword(event.target.value)}
						/>
					</Field>
				</FieldGroup>
				<p className='text-xs text-muted-foreground'>{t('changePassword.hint')}</p>
				<div>
					<Button type='submit' disabled={change.isPending || !currentPassword || !newPassword}>
						{change.isPending ? t('common:action.saving') : t('changePassword.submit')}
					</Button>
				</div>
			</form>
		</SectionCard>
	);
}
