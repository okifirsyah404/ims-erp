import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@ims-erp/ui/components/field';
import { PasswordInput } from '@/components/password-input';
import { toast } from '@/components/toast';
import { authClient } from '@/lib/auth-client';

/**
 * Change password through Better Auth's `changePassword`, laid out like
 * web-admin's password card. This session is kept; the other sessions of the
 * investor are signed out.
 */
export function ChangePasswordCard() {
	const { t } = useTranslation(['investor', 'common']);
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
		onSuccess: () => {
			toast.success(t('changePassword.changed'));
			setCurrentPassword('');
			setNewPassword('');
			setConfirmPassword('');
		},
		onError: (error) => toast.error(error instanceof Error ? error.message : t('common:error.failed')),
	});

	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				change.mutate();
			}}
		>
			<Card size='sm'>
				<CardHeader>
					<CardTitle>{t('changePassword.title')}</CardTitle>
					<CardDescription>{t('changePassword.description')}</CardDescription>
				</CardHeader>
				<CardContent>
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
						<FieldDescription className='sm:col-span-2'>{t('changePassword.hint')}</FieldDescription>
					</FieldGroup>
				</CardContent>
				<CardFooter className='justify-end'>
					<Button type='submit' disabled={change.isPending || !currentPassword || !newPassword}>
						{change.isPending ? t('common:action.saving') : t('changePassword.submit')}
					</Button>
				</CardFooter>
			</Card>
		</form>
	);
}
