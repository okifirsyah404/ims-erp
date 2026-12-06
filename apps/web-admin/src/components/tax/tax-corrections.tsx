import { MoneyInput } from '@/components/money-input';
import {
	useMutation,
	useQuery,
	useQueryClient,
} from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Field, FieldDescription, FieldError } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { PenLine } from 'lucide-react';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { toast } from '@/components/toast';
import { focusControl } from '@/lib/form-validation';
import { formatAmount, rupiahToMinor } from '@/lib/format';
import {
	addCorrection,
	correctionsQueryOptions,
	taxRecordsQueryOptions,
	type TTaxCorrection,
} from '@/lib/tax-api';
import { usePermission } from '@/lib/use-permission';

/** The route API for `/finance/tax/corrections` (validated search params). */

/**
 * Corrections & evidence (ERP-0016, D15): signed amounts against a verified
 * or filed record. The recorded `taxAmount` is never edited; the recap reads
 * record + Σ corrections.
 *
 * @remarks
 * U-7f (P7-6): the add form has a visible label per field; Add is disabled
 * only while saving, an empty or zero field is worded under the field and
 * summed up, a server refusal stays above the form.
 */
export function TaxCorrections() {
	const { t } = useTranslation(['tax', 'common']);
	const queryClient = useQueryClient();
	const canUpdate = usePermission('tax.update');

	const [recordId, setRecordId] = useState('');
	const [amount, setAmount] = useState('');
	const [reason, setReason] = useState('');
	const [evidence, setEvidence] = useState('');
	const [errors, setErrors] = useState<Partial<Record<'correction-amount' | 'correction-reason', string>>>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const records = useQuery(
		taxRecordsQueryOptions({ page: 1, limit: 100 }),
	);
	const corrections = useQuery({
		...correctionsQueryOptions(recordId),
		// The query is meaningless without a record selected.
		enabled: recordId !== '',
	});

	const add = useMutation({
		mutationFn: () =>
			addCorrection(recordId, {
				amount: rupiahToMinor(amount),
				reason,
				evidenceDocumentId: evidence || null,
			}),
		onSuccess: async () => {
			toast.success(t('tax:corrections.added'));
			setAmount('');
			setReason('');
			setEvidence('');
			setErrors({});
			setFormMessage(null);
			await queryClient.invalidateQueries({
				queryKey: ['tax-corrections', recordId],
			});
			await queryClient.invalidateQueries({ queryKey: ['tax-recap'] });
		},
		onError: (mutationError: Error) => setFormMessage(mutationError.message),
	});

	function validate() {
		const next: Partial<Record<'correction-amount' | 'correction-reason', string>> = {};
		if (amount === '' || amount === '-') {
			next['correction-amount'] = t('common:formError.required', { label: t('tax:corrections.amount') });
		} else if (Number(amount) === 0) {
			next['correction-amount'] = t('tax:corrections.amountZero');
		}
		if (!reason.trim()) next['correction-reason'] = t('common:formError.required', { label: t('tax:corrections.reason') });
		return next;
	}
	const summary: TSummaryItem[] = Object.entries(errors).flatMap(([id, text]) => (text ? [{ id, text }] : []));

	const columns = useMemo<
		ColumnDef<DataTableFeatures, TTaxCorrection, CellData>[]
	>(
		() => [
			{
				id: 'amount',
				header: t('tax:corrections.amount'),
				meta: { align: 'right', cellClassName: 'font-mono text-xs' },
				cell: ({ row }) => (
					<span
						className={row.original.amount < 0 ? 'text-red-600' : 'text-green-700'}
					>
						{formatAmount(row.original.amount)}
					</span>
				),
			},
			{ accessorKey: 'reason', header: t('tax:corrections.reason') },
			{
				id: 'evidence',
				header: t('tax:corrections.evidence'),
				meta: { cellClassName: 'font-mono text-xs' },
				cell: ({ row }) => row.original.evidenceDocumentId ?? '—',
			},
			{
				accessorKey: 'createdBy',
				header: t('tax:corrections.createdBy'),
				meta: { cellClassName: 'font-mono text-xs' },
			},
		],
		[t],
	);

	if (records.isError) {
		return <ErrorState error={records.error} bordered />;
	}

	return (
		<div className='space-y-4'>
			<div>
				<h1 className='text-xl font-semibold'>{t('tax:corrections.title')}</h1>
				<p className='text-sm text-muted-foreground'>
					{t('tax:corrections.description')}
				</p>
			</div>

			<Field className='max-w-md'>
				<FieldLabel htmlFor='correction-record'>{t('tax:corrections.record')}</FieldLabel>
				<Select
					value={recordId === '' ? 'none' : recordId}
					onValueChange={(value: string | null) =>
						setRecordId(value == null || value === 'none' ? '' : value)
					}
				>
					<SelectTrigger id='correction-record' className='w-full'>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value='none'>{t('tax:corrections.recordPlaceholder')}</SelectItem>
						{(records.data?.data ?? []).map((row) => (
							<SelectItem key={row.id} value={row.id}>
								{row.code} — {row.periodYear}-
								{String(row.periodMonth).padStart(2, '0')} ({row.filingStatus})
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</Field>

			<DataTableCard>
				{recordId === '' ? (
					<EmptyState
						icon={PenLine}
						title={t('tax:corrections.title')}
						description={t('tax:records.empty')}
					/>
				) : (
					<>
						{canUpdate ? (
							<form
								noValidate
								className='flex flex-col gap-3 border-b p-4'
								onSubmit={(event) => {
									event.preventDefault();
									setFormMessage(null);
									const found = validate();
									setErrors(found);
									const first = Object.keys(found)[0];
									if (first) return focusControl(first);
									add.mutate();
								}}
							>
								<RequiredLegend />
								<FormErrorSummary items={summary} formMessage={formMessage} />
								<div className='grid gap-3 md:grid-cols-[12rem_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-start'>
									<Field data-invalid={errors['correction-amount'] ? true : undefined}>
										<FieldLabel htmlFor='correction-amount' required>
											{t('tax:corrections.amount')}
										</FieldLabel>
										<MoneyInput
											id='correction-amount'
											allowNegative
											aria-invalid={Boolean(errors['correction-amount'])}
											value={amount}
											onValueChange={setAmount}
										/>
										{errors['correction-amount'] ? (
											<FieldError>{errors['correction-amount']}</FieldError>
										) : (
											<FieldDescription>{t('tax:corrections.amountHint')}</FieldDescription>
										)}
									</Field>
									<Field data-invalid={errors['correction-reason'] ? true : undefined}>
										<FieldLabel htmlFor='correction-reason' required>
											{t('tax:corrections.reason')}
										</FieldLabel>
										<Input
											id='correction-reason'
											aria-invalid={Boolean(errors['correction-reason'])}
											value={reason}
											onChange={(event) => setReason(event.target.value)}
										/>
										{errors['correction-reason'] && <FieldError>{errors['correction-reason']}</FieldError>}
									</Field>
									<Field>
										<FieldLabel htmlFor='correction-evidence' optional>
											{t('tax:corrections.evidence')}
										</FieldLabel>
										<Input id='correction-evidence' value={evidence} onChange={(event) => setEvidence(event.target.value)} />
									</Field>
									<Button type='submit' className='md:mt-6' disabled={add.isPending}>
										{add.isPending ? t('tax:corrections.adding') : t('tax:corrections.add')}
									</Button>
								</div>
							</form>
						) : null}

						{!corrections.isPending &&
						(!corrections.data || corrections.data.length === 0) ? (
							<EmptyState
								icon={PenLine}
								title={t('tax:corrections.title')}
								description={t('tax:corrections.empty')}
							/>
						) : (
							<DataTable
								columns={columns}
								data={corrections.data ?? []}
								loading={corrections.isPending}
								getRowId={(row) => row.id}
								sortable
							/>
						)}
					</>
				)}
			</DataTableCard>
		</div>
	);
}
