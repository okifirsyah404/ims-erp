import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import {
	Dialog,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription } from '@ims-erp/ui/components/field';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
import { transitionPeriod, type TPeriod } from '@/lib/finance-api';

/** Mirrors the backend rule (`REOPEN_REASON_MIN_LENGTH`, schema max 500). */
const REASON_MIN = 5;
const REASON_MAX = 500;

/**
 * Owner-only reopen of a closed or locked period with a mandatory reason
 * (M09-4, RO4).
 *
 * @remarks
 * The button that opens this dialog is shown only with
 * `accounting_period:reopen`; the route guard enforces it again, and the
 * backend writes the reopen and its audit row in one transaction.
 */
export function PeriodReopenDialog({
	period,
	onClose,
}: {
	period: TPeriod;
	onClose: () => void;
}) {
	const { t } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const [reason, setReason] = useState('');

	const reopen = useMutation({
		mutationFn: () => transitionPeriod(period.id, 'open', reason.trim()),
		onSuccess: () => {
			toast.success(t('finance:periods.transitioned'));
			void queryClient.invalidateQueries({ queryKey: ['periods'] });
			void queryClient.invalidateQueries({ queryKey: ['close-checklist'] });
			onClose();
		},
		onError: (error: Error) => toast.error(error.message),
	});

	const length = reason.trim().length;
	const valid = length >= REASON_MIN && length <= REASON_MAX;

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-md'>
				<form
					className='flex flex-col gap-4'
					onSubmit={(event) => {
						event.preventDefault();
						if (valid) reopen.mutate();
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('finance:periods.reopen.title', { code: period.code })}</DialogTitle>
						<DialogDescription>{t('finance:periods.reopen.description')}</DialogDescription>
					</DialogHeader>
					<RequiredLegend />
					<Field>
						<FieldLabel htmlFor='period-reopen-reason' required>
							{t('finance:periods.reopen.reason')}
						</FieldLabel>
						<Textarea
							id='period-reopen-reason'
							value={reason}
							maxLength={REASON_MAX}
							aria-invalid={length > 0 && !valid}
							onChange={(event) => setReason(event.target.value)}
						/>
						<FieldDescription className='flex justify-between gap-2'>
							<span>
								{t('finance:periods.reopen.reasonHint', { min: REASON_MIN, max: REASON_MAX })}
							</span>
							<span className='font-mono tabular-nums'>
								{length}/{REASON_MAX}
							</span>
						</FieldDescription>
					</Field>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' variant='destructive' disabled={!valid || reopen.isPending}>
							{reopen.isPending
								? t('finance:periods.reopen.pending')
								: t('finance:periods.reopen.submit')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
