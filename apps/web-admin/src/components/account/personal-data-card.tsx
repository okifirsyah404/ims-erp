import { useSuspenseQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { PersonalDataFields, personalDataBody, personalDataOf, type TPersonalData } from '@/components/account/personal-data-fields';
import { toast } from '@/components/toast';
import { invalidateSelfUser, selfUserQueryOptions, updateSelfPersonal } from '@/lib/user-api';

/**
 * Personal data card on `/accounts` (U-14, decision RU-6): the signed-in user
 * edits their own gender, birth place and date and marital status. They live
 * on the login, so HR sees the change on the employee page at once.
 */
export function PersonalDataCard({ id }: { id: string }) {
	const { data: user } = useSuspenseQuery(selfUserQueryOptions);
	const { t } = useTranslation(['account', 'common']);
	const [value, setValue] = useState<TPersonalData>(() => personalDataOf(user));
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setError(null);
		setPending(true);
		try {
			await updateSelfPersonal(personalDataBody(value));
			await invalidateSelfUser();
			toast.success(t('personal.saved'));
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : t('common:error.failed'));
		} finally {
			setPending(false);
		}
	}

	return (
		<form id={id} onSubmit={handleSubmit} className='scroll-mt-4'>
			<Card size='sm'>
				<CardHeader>
					<CardTitle>{t('personal.title')}</CardTitle>
					<CardDescription>{t('personal.description')}</CardDescription>
				</CardHeader>
				<CardContent className='flex flex-col gap-2'>
					<PersonalDataFields idPrefix='account-personal' value={value} onChange={setValue} disabled={pending} />
					{error && (
						<p className='text-sm text-destructive' role='alert'>
							{error}
						</p>
					)}
				</CardContent>
				<CardFooter className='justify-end'>
					<Button type='submit' size='sm' disabled={pending}>
						{pending ? t('form.saving') : t('personal.submit')}
					</Button>
				</CardFooter>
			</Card>
		</form>
	);
}
