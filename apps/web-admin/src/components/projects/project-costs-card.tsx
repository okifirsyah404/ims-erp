import { MoneyInput } from '@/components/money-input';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { OptionCombobox } from '@/components/form/option-combobox';
import { acceptOrFocus, causeMessage, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';
import { Input } from '@ims-erp/ui/components/input';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Ban, ExternalLink } from 'lucide-react';
import { useMemo } from 'react';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { EmptyState } from '@/components/empty-state';
import { toast } from '@/components/toast';
import {
	formatBusinessDate,
	formatIdr,
	rupiahToMinor,
	todayBusinessDate,
} from '@/lib/format';
import {
	addCost,
	COST_CATEGORIES,
	COST_PAYMENT_SOURCES,
	projectStaffQueryOptions,
	TRANSPORT_KINDS,
	type TCostPaymentSource,
	type TCostCategory,
	type TTransportKind,
	type TProjectCost,
	type TProjectDetail,
	voidCost,
} from '@/lib/project-api';
import { usePermission } from '@/lib/use-permission';

/**
 * Direct costs (only rendered when the server returned them, i.e. with
 * `project:read_cost`), the material value shipped by the order's delivery
 * notes, and the total against the contract value.
 */
export function ProjectCostsCard({ project }: { project: TProjectDetail & { costs: NonNullable<TProjectDetail['costs']> } }) {
	const { t, i18n } = useTranslation(['projects', 'common']);
	const queryClient = useQueryClient();
	const canRecord = usePermission('project.update');
	const active = project.status === 'active';
	const costs = project.costs;
	const receiptRef = useRef<HTMLInputElement>(null);
	const [category, setCategory] = useState<TCostCategory>('transport');
	// B-48 (BP-5): transport detail and the person the cost belongs to.
	const [transportKind, setTransportKind] = useState<TTransportKind | ''>('');
	const [employeeId, setEmployeeId] = useState('');
	const staff = useQuery({ ...projectStaffQueryOptions(), enabled: active && canRecord });
	const people = (staff.data?.workers ?? []).filter((worker) => worker.employeeId);
	const NONE = 'none';
	const [costDate, setCostDate] = useState(todayBusinessDate());
	const [amount, setAmount] = useState('');
	const [description, setDescription] = useState('');
	const [receipt, setReceipt] = useState<File | null>(null);
	const [paymentSource, setPaymentSource] = useState<TCostPaymentSource>('employee_claim');
	const [reference, setReference] = useState('');
	// ERP-0141: a reference already used by a live cost of this project is probably a double entry.
	const duplicateReference =
		reference.trim() !== '' &&
		costs.entries.some((cost) => !cost.voidedAt && cost.reference?.trim().toLowerCase() === reference.trim().toLowerCase());
	const [busy, setBusy] = useState(false);
	const [errors, setErrors] = useState<TFormErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	function validate(): TFormErrors {
		const required = (label: string) => t('common:formError.required', { label });
		return {
			'cost-date': costDate ? undefined : required(t('projects:costs.date')),
			'cost-amount': !amount
				? required(t('projects:costs.amountRp'))
				: rupiahToMinor(amount) <= 0
					? t('common:formError.min', { label: t('projects:costs.amountRp'), min: 1 })
					: undefined,
			'cost-description': description.trim() ? undefined : required(t('projects:costs.description')),
		};
	}

	const run = async (work: () => Promise<unknown>, done: string) => {
		setBusy(true);
		try {
			await work();
			await queryClient.invalidateQueries({ queryKey: ['projects'] });
			toast.success(done);
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
		} finally {
			setBusy(false);
		}
	};
	const margin = costs.contractValue - costs.total;

	const columns = useMemo<ColumnDef<DataTableFeatures, TProjectCost, CellData>[]>(
		() => [
			{
				id: 'date',
				accessorFn: (cost) => cost.costDate,
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title={t('projects:costs.date')} />
				),
				cell: ({ row }) => formatBusinessDate(row.original.costDate, i18n.language),
			},
			{
				id: 'category',
				accessorFn: (cost) => t(`projects:costCategory.${cost.category}`),
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title={t('projects:costs.category')} />
				),
				cell: ({ row }) => (
					<>
						{t(`projects:costCategory.${row.original.category}`)}
						{row.original.transportKind && (
							<div className='text-xs text-muted-foreground'>{t(`projects:transportKind.${row.original.transportKind}`)}</div>
						)}
					</>
				),
			},
			{
				id: 'person',
				accessorFn: (cost) => cost.employee?.name ?? '',
				header: ({ column }) => <DataTableColumnHeader column={column} title={t('projects:costs.person')} />,
				cell: ({ row }) => row.original.employee?.name || t('projects:costs.projectWide'),
			},
			{
				id: 'description',
				accessorFn: (cost) => cost.description,
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title={t('projects:costs.description')} />
				),
				cell: ({ row }) => (
					<>
						{row.original.description}
						{/* M09-19: a cost written by an approved travel settlement or claim names its document. */}
						{row.original.sourceType && (
							<div className='text-xs text-muted-foreground' title={t('projects:costs.sourceLocked')}>
								{t(`projects:costs.source.${row.original.sourceType}`, { reference: row.original.reference ?? '' })}
								{' · '}
								{t(`projects:costs.paymentSource.${row.original.paymentSource}`)}
							</div>
						)}
						{row.original.voidReason && (
							<div className='text-xs no-underline'>{row.original.voidReason}</div>
						)}
					</>
				),
			},
			{
				id: 'amount',
				accessorFn: (cost) => cost.amount,
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title={t('projects:costs.amount')} />
				),
				meta: { align: 'right' },
				cell: ({ row }) => formatIdr(row.original.amount),
			},
			{
				id: 'actions',
				header: () => <span className='sr-only'>{t('common:action.actions')}</span>,
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RowActions
						label={t('common:action.actions')}
						disabled={busy}
						actions={[
							{
								key: 'view',
								label: t('projects:costs.view'),
								icon: ExternalLink,
								hidden: !row.original.receiptUrl,
								onSelect: () =>
									window.open(row.original.receiptUrl!, '_blank', 'noopener,noreferrer'),
							},
							{
								key: 'void',
								label: t('projects:costs.void'),
								icon: Ban,
								destructive: true,
								// M09-18: a labor cost is voided with its freelance wage, not here;
								// M09-19: a cost written by a travel settlement/claim approval is refused by the server.
								hidden: !(
									active &&
									canRecord &&
									!row.original.voidedAt &&
									row.original.category !== 'labor' &&
									!row.original.sourceType
								),
								onSelect: () => {
									const reason = window.prompt(t('projects:costs.voidReason'));
									if (reason?.trim()) {
										void run(
											() => voidCost(project.id, row.original.id, reason.trim()),
											t('projects:costs.voided'),
										);
									}
								},
							},
						]}
					/>
				),
			},
		],
		[active, busy, canRecord, i18n.language, project.id, run, t],
	);

	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('projects:costs.title')}</CardTitle>
			</CardHeader>
			<CardContent className='flex flex-col gap-4'>
				<dl className='grid gap-3 text-sm sm:grid-cols-5'>
					{[
						[t('projects:costs.contract'), costs.contractValue],
						[t('projects:costs.direct'), costs.directTotal],
						[t('projects:costs.materials'), costs.materialTotal],
						[t('projects:costs.total'), costs.total],
						[t('projects:costs.margin'), margin],
					].map(([label, value]) => (
						<div key={label as string}>
							<dt className='text-muted-foreground'>{label}</dt>
							<dd className='font-semibold'>{formatIdr(value as number)}</dd>
						</div>
					))}
				</dl>
				{/* B-48 (BP view): valid direct costs per category and per person. */}
				{costs.byCategory.length > 0 && (
					<div className='grid gap-4 sm:grid-cols-2'>
						<div>
							<p className='mb-1 text-sm font-medium'>{t('projects:costs.byCategory')}</p>
							<table className='w-full text-sm'>
								<tbody>
									{costs.byCategory.map((row) => (
										<tr key={row.category} className='border-b last:border-0'>
											<td className='py-1'>{t(`projects:costCategory.${row.category}`)}</td>
											<td className='py-1 text-right tabular-nums'>{formatIdr(row.total)}</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
						<div>
							<p className='mb-1 text-sm font-medium'>{t('projects:costs.byPerson')}</p>
							<table className='w-full text-sm'>
								<tbody>
									{costs.byPerson.map((row) => (
										<tr key={row.employee?.id ?? NONE} className='border-b last:border-0'>
											<td className='py-1'>{row.employee?.name || t('projects:costs.projectWide')}</td>
											<td className='py-1 text-right tabular-nums'>{formatIdr(row.total)}</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</div>
				)}
				{costs.materials.length > 0 && (
					<p className='text-xs text-muted-foreground'>
						{t('projects:costs.materialNote', { notes: costs.materials.map((note) => note.code).join(', ') })}
					</p>
				)}
				{costs.entries.length === 0 ? (
					<EmptyState title={t('projects:costs.empty')} size='sm' />
				) : (
					<DataTable
						columns={columns}
						data={costs.entries}
						getRowId={(cost) => cost.id}
						bordered
						rowClassName={(cost) =>
							cost.voidedAt ? 'text-muted-foreground line-through' : undefined
						}
					/>
				)}
				{active && canRecord && (
					<form
						noValidate
						className='grid gap-3 rounded-md border p-3 sm:grid-cols-3'
						onSubmit={async (event) => {
							event.preventDefault();
							setFormMessage(null);
							if (!acceptOrFocus(validate(), setErrors)) return;
							setBusy(true);
							try {
								await addCost(project.id, {
									category,
									transportKind: category === 'transport' && transportKind ? transportKind : null,
									employeeId: employeeId || null,
									costDate,
									// Rupiah as typed → IDR minor units (ADR-0002).
									amount: rupiahToMinor(amount),
									description: description.trim(),
									receipt,
									paymentSource,
									reference: reference.trim() || null,
								});
								setReference('');
								setAmount('');
								setDescription('');
								setReceipt(null);
								if (receiptRef.current) receiptRef.current.value = '';
								await queryClient.invalidateQueries({ queryKey: ['projects'] });
								toast.success(t('projects:costs.added'));
							} catch (cause) {
								setFormMessage(causeMessage(cause, t('common:error.failed')));
							} finally {
								setBusy(false);
							}
						}}
					>
						<div className='flex flex-col gap-3 sm:col-span-3'>
							<RequiredLegend />
							<FormErrorSummary items={summaryItems(errors)} formMessage={formMessage} />
						</div>
						<FormField id='cost-category' label={t('projects:costs.category')} required>
							<Select value={category} onValueChange={(value: string | null) => setCategory(value as TCostCategory)}>
								<SelectTrigger id='cost-category' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{COST_CATEGORIES.map((value) => (
										<SelectItem key={value} value={value}>
											{t(`projects:costCategory.${value}`)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</FormField>
						{category === 'transport' && (
							<FormField id='cost-transport-kind' label={t('projects:costs.transportKind')} optional>
								<Select
									value={transportKind || NONE}
									onValueChange={(value: string | null) => setTransportKind(!value || value === NONE ? '' : (value as TTransportKind))}
								>
									<SelectTrigger id='cost-transport-kind' className='w-full'>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value={NONE}>{t('projects:costs.transportKindNone')}</SelectItem>
										{TRANSPORT_KINDS.map((value) => (
											<SelectItem key={value} value={value}>
												{t(`projects:transportKind.${value}`)}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</FormField>
						)}
						<FormField id='cost-person' label={t('projects:costs.person')} optional description={t('projects:costs.personHint')}>
							<OptionCombobox
								id='cost-person'
								placeholder={t('projects:costs.projectWide')}
								options={people.map((worker) => ({ id: worker.employeeId!, label: worker.name }))}
								value={employeeId}
								onChange={setEmployeeId}
							/>
						</FormField>
						<FormField id='cost-date' label={t('projects:costs.date')} required error={errors['cost-date']}>
							<DatePicker id='cost-date' value={costDate} onChange={setCostDate} />
						</FormField>
						<FormField id='cost-amount' label={t('projects:costs.amountRp')} required error={errors['cost-amount']}>
							<MoneyInput id='cost-amount' aria-invalid={Boolean(errors['cost-amount'])} value={amount} onValueChange={setAmount} />
						</FormField>
						<FormField id='cost-description' label={t('projects:costs.description')} required className='sm:col-span-2' error={errors['cost-description']}>
							<Input
								id='cost-description'
								maxLength={300}
								aria-invalid={Boolean(errors['cost-description'])}
								value={description}
								onChange={(event) => setDescription(event.target.value)}
							/>
						</FormField>
						<FormField id='cost-receipt' label={t('projects:costs.receipt')} optional>
							<Input
								ref={receiptRef}
								id='cost-receipt'
								type='file'
								accept='image/jpeg,image/png,image/webp,application/pdf'
								onChange={(event) => setReceipt(event.target.files?.[0] ?? null)}
							/>
						</FormField>
						<FormField id='cost-payment-source' label={t('projects:costs.paymentSource')} required>
							<Select
								value={paymentSource}
								onValueChange={(value: string | null) => value && setPaymentSource(value as TCostPaymentSource)}
							>
								<SelectTrigger id='cost-payment-source' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{COST_PAYMENT_SOURCES.map((value) => (
										<SelectItem key={value} value={value}>
											{t(`projects:costs.paymentSource.${value}`)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</FormField>
						<FormField id='cost-reference' label={t('projects:costs.reference')} optional>
							<Input id='cost-reference' maxLength={100} value={reference} onChange={(event) => setReference(event.target.value)} />
							{duplicateReference ? <p className='text-destructive text-xs'>{t('projects:costs.duplicateReference')}</p> : null}
						</FormField>
						<p className='text-muted-foreground text-xs sm:col-span-3'>{t('projects:costs.ledgerHint')}</p>
						<div className='sm:col-span-3 flex justify-end'>
							<Button type='submit' disabled={busy}>
								{t('projects:costs.add')}
							</Button>
						</div>
					</form>
				)}
			</CardContent>
		</Card>
	);
}
