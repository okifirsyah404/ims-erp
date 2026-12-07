import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError, FieldGroup } from '@ims-erp/ui/components/field';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { focusControl } from '@/lib/form-validation';
import { MoneyInput } from '@/components/money-input';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { formatIdr, minorToRupiah, rupiahToMinor } from '@/lib/format';
import type { TStockAdjustmentItem } from '@/lib/adjustment-api';

/** A line that adds stock, with what the approval form needs. */
export type TCostLine = {
	line: TStockAdjustmentItem;
	label: string;
	/** Average cost of the line's balance (IDR minor units); null = none yet. */
	average: number | null;
};

/**
 * Approve with prices (PH-ADJ, FU8): every line that adds stock shows a unit
 * cost filled with the stored cost or the average; the owner may change it.
 * A line with neither must be filled before approving.
 */
export function AdjustmentApproveDialog({
	code,
	lines,
	submitting,
	onConfirm,
	onClose,
}: {
	code: string;
	lines: TCostLine[];
	submitting: boolean;
	/** Unit costs in IDR minor units by line id. */
	onConfirm: (costs: Record<string, number>) => void;
	onClose: () => void;
}) {
	const { t } = useTranslation(['inventory', 'common']);
	const [values, setValues] = useState<Record<string, string>>(() =>
		Object.fromEntries(
			lines.map(({ line, average }) => {
				const cost = line.unitCost ?? average;
				return [line.id, cost === null ? '' : minorToRupiah(cost)];
			}),
		),
	);
	const [errors, setErrors] = useState<Record<string, string>>({});

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-lg'>
				<form
					noValidate
					className='flex flex-col gap-4'
					onSubmit={(event) => {
						event.preventDefault();
						const found: Record<string, string> = {};
						for (const { line, label } of lines) {
							if (rupiahToMinor(values[line.id] ?? '') <= 0) {
								found[`approve-cost-${line.id}`] = t('common:formError.required', { label: `${label} · ${t('inventory:adjustmentForm.unitCost')}` });
							}
						}
						setErrors(found);
						const first = Object.keys(found)[0];
						if (first) return focusControl(first);
						onConfirm(Object.fromEntries(lines.map(({ line }) => [line.id, rupiahToMinor(values[line.id] ?? '')])));
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('inventory:adjustmentApprove.title', { code })}</DialogTitle>
						<DialogDescription>{t('inventory:adjustmentApprove.description')}</DialogDescription>
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={Object.entries(errors).map(([id, text]) => ({ id, text }))} />
					<FieldGroup>
						{lines.map(({ line, label, average }) => (
							<Field key={line.id} data-invalid={errors[`approve-cost-${line.id}`] ? true : undefined}>
								<FieldLabel htmlFor={`approve-cost-${line.id}`} required>
									{label} · {t('inventory:adjustmentForm.unitCost')}
								</FieldLabel>
								<MoneyInput
									id={`approve-cost-${line.id}`}
									value={values[line.id] ?? ''}
									onValueChange={(value) => setValues((current) => ({ ...current, [line.id]: value }))}
								/>
								{errors[`approve-cost-${line.id}`] ? (
									<FieldError>{errors[`approve-cost-${line.id}`]}</FieldError>
								) : (
									<FieldDescription>
										{average === null
											? t('inventory:adjustmentApprove.noAverage')
											: t('inventory:adjustmentApprove.average', { value: formatIdr(average) })}
									</FieldDescription>
								)}
							</Field>
						))}
					</FieldGroup>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={submitting}>
							{t('inventory:adjustmentActions.approve')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}

/** Reject with a required reason (PH-ADJ, FU8); the requester sees it on the document. */
export function AdjustmentRejectDialog({
	code,
	submitting,
	onConfirm,
	onClose,
}: {
	code: string;
	submitting: boolean;
	onConfirm: (reason: string) => void;
	onClose: () => void;
}) {
	const { t } = useTranslation(['inventory', 'common']);
	const [reason, setReason] = useState('');
	const trimmed = reason.trim();
	const [error, setError] = useState<string | null>(null);

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-lg'>
				<form
					noValidate
					className='flex flex-col gap-4'
					onSubmit={(event) => {
						event.preventDefault();
						if (!trimmed) {
							setError(t('common:formError.required', { label: t('inventory:adjustmentReject.reason') }));
							return focusControl('adjustment-reject-reason');
						}
						onConfirm(trimmed);
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('inventory:adjustmentReject.title', { code })}</DialogTitle>
					</DialogHeader>
					<RequiredLegend />
					<Field data-invalid={error ? true : undefined}>
						<FieldLabel htmlFor='adjustment-reject-reason' required>
							{t('inventory:adjustmentReject.reason')}
						</FieldLabel>
						<Textarea
							id='adjustment-reject-reason'
							aria-invalid={error ? true : undefined}
							maxLength={1000}
							value={reason}
							onChange={(event) => setReason(event.target.value)}
						/>
						{error ? <FieldError>{error}</FieldError> : <FieldDescription>{t('inventory:adjustmentReject.reasonHint')}</FieldDescription>}
					</Field>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' variant='destructive' disabled={submitting}>
							{t('inventory:adjustmentActions.reject')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
