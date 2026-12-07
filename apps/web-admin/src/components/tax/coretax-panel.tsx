import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download } from 'lucide-react';

import { Button } from '@ims-erp/ui/components/button';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { FieldLabel } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { toast } from '@/components/toast';
import { downloadFile } from '@/lib/download';
import { CORETAX_STATUSES, type TCoretaxStatus, type TWithholdingRecord, updateWithholdingCoretax } from '@/lib/tax-api';
import { usePermission } from '@/lib/use-permission';
import { MonthSelect, YearSelect } from './tax-period-select';

/** Period picker plus the two Coretax XML downloads (ERP-0140). */
export function CoretaxDownloads() {
	const { t } = useTranslation(['tax', 'common']);
	const canExport = usePermission('tax.export');
	const now = new Date();
	const [year, setYear] = useState(String(now.getFullYear()));
	const [month, setMonth] = useState(String(now.getMonth() + 1));
	if (!canExport) return null;
	const period = `year=${Number(year)}&month=${Number(month)}`;
	const name = `${year}-${month.padStart(2, '0')}`;
	const download = (kind: 'faktur' | 'bupot') =>
		void downloadFile(`/taxes/coretax/${kind}.xml?${period}`, `coretax-${kind}-${name}.xml`).catch((e: Error) =>
			toast.error(e.message),
		);
	return (
		<div className='space-y-2 rounded-md border p-3'>
			<div className='flex flex-wrap items-center gap-2'>
				<MonthSelect
					id='coretax-month'
					className='w-40'
					ariaLabel={t('tax:coretax.month')}
					placeholder={t('tax:coretax.month')}
					value={month}
					onChange={(next) => next && setMonth(next)}
				/>
				<YearSelect
					id='coretax-year'
					className='w-28'
					ariaLabel={t('tax:coretax.year')}
					placeholder={t('tax:coretax.year')}
					value={year}
					onChange={(next) => next && setYear(next)}
				/>
				<Button size='sm' variant='outline' onClick={() => download('faktur')}>
					<Download className='size-4' data-icon='inline-start' />
					{t('tax:coretax.faktur')}
				</Button>
				<Button size='sm' variant='outline' onClick={() => download('bupot')}>
					<Download className='size-4' data-icon='inline-start' />
					{t('tax:coretax.bupot')}
				</Button>
			</div>
			<p className='text-muted-foreground text-xs'>{t('tax:coretax.hint')}</p>
		</div>
	);
}

/**
 * Bukti-potong data and Coretax status of one withholding (ERP-0140).
 *
 * @remarks
 * Every field is optional (U-7f): Save is disabled only while saving and a
 * server refusal stays on the dialog.
 */
export function CoretaxDialog({ record, onClose }: { record: TWithholdingRecord; onClose: () => void }) {
	const { t } = useTranslation(['tax', 'common']);
	const queryClient = useQueryClient();
	const [status, setStatus] = useState<TCoretaxStatus>(record.coretaxStatus ?? 'not_exported');
	const [slip, setSlip] = useState(record.withholdingSlipNumber ?? '');
	const [tin, setTin] = useState(record.counterpartyTaxId ?? '');
	const [objectCode, setObjectCode] = useState(record.taxObjectCode ?? '');
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const save = useMutation({
		mutationFn: () =>
			updateWithholdingCoretax(record.id, {
				coretaxStatus: status,
				withholdingSlipNumber: slip.trim() || null,
				counterpartyTaxId: tin.trim() || null,
				taxObjectCode: objectCode.trim() || null,
			}),
		onSuccess: () => {
			toast.success(t('tax:coretax.saved'));
			void queryClient.invalidateQueries({ queryKey: ['tax-withholding'] });
			onClose();
		},
		onError: (e: Error) => setFormMessage(e.message),
	});
	return (
		<FormDialog open onOpenChange={(open) => !open && onClose()} title={t('tax:coretax.dialogTitle')} description={record.code} className='sm:max-w-lg'>
				<form
					noValidate
					className='flex flex-col gap-4 pt-2'
					onSubmit={(event) => {
						event.preventDefault();
						setFormMessage(null);
						save.mutate();
					}}
				>
					<FormErrorSummary items={[]} formMessage={formMessage} />
					<Field>
						<FieldLabel htmlFor='coretax-object' optional>{t('tax:coretax.taxObjectCode')}</FieldLabel>
						<Input id='coretax-object' maxLength={20} value={objectCode} onChange={(event) => setObjectCode(event.target.value)} />
					</Field>
					<Field>
						<FieldLabel htmlFor='coretax-tin' optional>{t('tax:coretax.counterpartyTaxId')}</FieldLabel>
						<Input id='coretax-tin' maxLength={32} value={tin} onChange={(event) => setTin(event.target.value)} />
						<FieldDescription>{t('tax:coretax.counterpartyTaxIdHint')}</FieldDescription>
					</Field>
					<Field>
						<FieldLabel htmlFor='coretax-slip' optional>{t('tax:coretax.slipNumber')}</FieldLabel>
						<Input id='coretax-slip' maxLength={40} value={slip} onChange={(event) => setSlip(event.target.value)} />
					</Field>
					<Field>
						<FieldLabel htmlFor='coretax-status'>{t('tax:coretax.status')}</FieldLabel>
						<Select value={status} onValueChange={(value: string | null) => value && setStatus(value as TCoretaxStatus)}>
							<SelectTrigger id='coretax-status' className='w-full'>
								<SelectValue>{t(`tax:coretax.statusValue.${status}`)}</SelectValue>
							</SelectTrigger>
							<SelectContent>
								{CORETAX_STATUSES.map((value) => (
									<SelectItem key={value} value={value}>
										{t(`tax:coretax.statusValue.${value}`)}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</Field>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={save.isPending}>
							{save.isPending ? t('common:action.saving') : t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
		</FormDialog>
	);
}
