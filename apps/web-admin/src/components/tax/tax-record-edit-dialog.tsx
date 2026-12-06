import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError } from '@ims-erp/ui/components/field';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { MoneyInput } from '@/components/money-input';
import { toast } from '@/components/toast';
import { formatAmount, minorToRupiah, rupiahToMinor } from '@/lib/format';
import { focusControl } from '@/lib/form-validation';
import { previewTax, updateTaxRecord, type TTaxRecord } from '@/lib/tax-api';

/**
 * Edit dialog for a draft tax record's taxable base.
 *
 * @remarks
 * Only the taxable base is editable here. The server recomputes the tax as
 * base × the rate effective on the first day of the period (OC2, M10-2); the
 * dialog shows that result read-only through the preview endpoint while the
 * user types, and never sends a tax amount. A failed preview does not block
 * saving: the server decides. The backend rejects edits once the record
 * leaves `draft`; the parent only offers the button on draft rows, and a late
 * rejection stays on the dialog (U-7f, P7-6). The recap is a derived read, so
 * it is invalidated alongside the list.
 */
export function TaxRecordEditDialog({
	record,
	open,
	onOpenChange,
}: {
	record: TTaxRecord | null;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { t } = useTranslation(['tax', 'common']);
	const queryClient = useQueryClient();

	const [taxableBase, setTaxableBase] = useState(() => minorToRupiah(record?.taxableBase ?? 0));
	const [error, setError] = useState<string | null>(null);
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const submit = useMutation({
		mutationFn: () => updateTaxRecord(record!.id, { taxableBase: rupiahToMinor(taxableBase) }),
		onSuccess: async () => {
			toast.success(t('tax:records.updated'));
			onOpenChange(false);
			await queryClient.invalidateQueries({ queryKey: ['tax-records'] });
			await queryClient.invalidateQueries({ queryKey: ['tax-recap'] });
		},
		onError: (mutationError: Error) => setFormMessage(mutationError.message),
	});

	const value = Number(taxableBase);
	const baseValid = taxableBase !== '' && Number.isFinite(value) && value >= 0;

	const baseMinor = baseValid ? rupiahToMinor(taxableBase) : 0;
	const periodStart = record ? `${record.periodYear}-${String(record.periodMonth).padStart(2, '0')}-01` : '';
	const preview = useQuery({
		queryKey: ['tax-record-preview', record?.taxTypeId, baseMinor, periodStart],
		queryFn: () =>
			previewTax({
				taxTypeId: record!.taxTypeId,
				taxableBase: baseMinor,
				date: periodStart,
			}),
		enabled: open && record !== null && baseValid,
		placeholderData: keepPreviousData,
		retry: false,
	});

	return (
		<FormDialog
			open={open}
			onOpenChange={onOpenChange}
			title={t('tax:records.editTitle')}
			description={
				<>
					<span className='font-mono'>{record?.code}</span>
					{record ? ` — ${record.periodYear}-${String(record.periodMonth).padStart(2, '0')}` : null}
				</>
			}
			className='sm:max-w-lg'
		>
			<form
				noValidate
				className='flex flex-col gap-4 pt-2'
				onSubmit={(event) => {
					event.preventDefault();
					setFormMessage(null);
					if (taxableBase === '') {
						setError(t('common:formError.required', { label: t('tax:records.taxableBase') }));
						return focusControl('tax-record-edit-base');
					}
					setError(null);
					submit.mutate();
				}}
			>
				<RequiredLegend />
				<FormErrorSummary items={[]} formMessage={formMessage} />
				<Field data-invalid={error ? true : undefined}>
					<FieldLabel htmlFor='tax-record-edit-base' required>
						{t('tax:records.taxableBase')}
					</FieldLabel>
					<MoneyInput
						id='tax-record-edit-base'
						value={taxableBase}
						aria-invalid={Boolean(error)}
						onValueChange={setTaxableBase}
					/>
					{error ? <FieldError>{error}</FieldError> : <FieldDescription>{t('tax:records.taxableBaseHint')}</FieldDescription>}
				</Field>
				<Field>
					<FieldLabel>{t('tax:records.computedTax')}</FieldLabel>
					<p className='text-sm font-medium tabular-nums' aria-live='polite'>
						{!baseValid
							? '—'
							: preview.isError
								? preview.error.message
								: preview.data
									? t('tax:records.previewResult', {
											amount: formatAmount(preview.data.taxAmount),
											rate: preview.data.rate,
											date: preview.data.effectiveFrom,
										})
									: '…'}
					</p>
					<FieldDescription>{t('tax:records.computedTaxHint')}</FieldDescription>
				</Field>
				<DialogFooter>
					<Button type='button' variant='outline' onClick={() => onOpenChange(false)}>
						{t('common:action.cancel')}
					</Button>
					<Button type='submit' disabled={submit.isPending}>
						{submit.isPending ? t('common:action.saving') : t('common:action.save')}
					</Button>
				</DialogFooter>
			</form>
		</FormDialog>
	);
}
