import { useSelfApproval } from '@/lib/use-self-approval';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ErrorState } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError, FieldGroup } from '@ims-erp/ui/components/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { toast } from '@/components/toast';
import { focusControl } from '@/lib/form-validation';
import { authClient } from '@/lib/auth-client';
import { formatBusinessDate, formatIdr, formatNumber, todayBusinessDate } from '@/lib/format';
import {
	cancelSalesReturn,
	decideSalesReturn,
	receiveSalesReturn,
	SALES_RETURN_STATUS_VARIANT,
	salesReturnQueryOptions,
	submitSalesReturn,
	type TSalesReturnCondition,
	type TSalesReturnItem,
} from '@/lib/sales-return-api';
import { usePermission } from '@/lib/use-permission';

/** `/sales/returns/$salesReturnId` — one customer return: approval and receiving (ERP-0065). */
export const Route = createFileRoute('/_authed/sales/returns/$salesReturnId/')({
	component: SalesReturnDetailPage,
});

function Detail({ label, value }: { label: string; value: string | null | undefined }) {
	return (
		<div>
			<div className='text-muted-foreground'>{label}</div>
			<div className='whitespace-pre-line'>{value || '—'}</div>
		</div>
	);
}

type TLineChoice = { condition: TSalesReturnCondition; binId: string };

/** The return's line items; its own component so the column hooks run before the page's early returns. */
function ReturnItemsTable({
	items,
	canSeeCost,
	language,
	storages,
}: {
	items: TSalesReturnItem[];
	canSeeCost: boolean;
	language: string;
	storages: { id: string; code: string }[] | undefined;
}) {
	const { t } = useTranslation(['sales', 'common']);
	const columns = useMemo<ColumnDef<DataTableFeatures, TSalesReturnItem, CellData>[]>(() => {
		const binCode = (id: string | null) => storages?.find((storage) => storage.id === id)?.code ?? null;
		const costColumn: ColumnDef<DataTableFeatures, TSalesReturnItem, CellData>[] = canSeeCost
			? [
					{
						id: 'unitCost',
						header: t('sales:return.unitCost'),
						meta: { align: 'right' },
						cell: ({ row }) => formatIdr(row.original.unitCost),
					},
				]
			: [];
		return [
			{
				id: 'item',
				header: t('sales:return.item'),
				cell: ({ row }) => (
					<>
						<div className='font-medium'>{row.original.name}</div>
						<div className='text-xs text-muted-foreground'>{row.original.sku}</div>
					</>
				),
			},
			{
				id: 'quantity',
				header: t('sales:return.quantity'),
				meta: { align: 'right' },
				cell: ({ row }) => `${formatNumber(row.original.quantity, language)} ${row.original.unit}`,
			},
			...costColumn,
			{
				id: 'lineTotal',
				header: t('sales:return.lineTotal'),
				meta: { align: 'right' },
				cell: ({ row }) => formatIdr(row.original.lineTotal),
			},
			{
				id: 'serialNumbers',
				header: t('sales:return.serialNumbers'),
				meta: { cellClassName: 'text-sm' },
				cell: ({ row }) => row.original.serialNumbers?.join(', ') ?? '—',
			},
			{
				id: 'condition',
				header: t('sales:return.condition'),
				meta: { cellClassName: 'text-sm' },
				cell: ({ row }) => (
					<>
						{row.original.condition ? t(`sales:returnCondition.${row.original.condition}`) : '—'}
						{row.original.binId ? ` · ${binCode(row.original.binId) ?? ''}` : ''}
					</>
				),
			},
		];
	}, [t, canSeeCost, language, storages]);

	return <DataTable columns={columns} data={items} getRowId={(row) => row.id} />;
}

function SalesReturnDetailPage() {
	const { t, i18n } = useTranslation(['sales', 'common']);
	const { salesReturnId } = Route.useParams();
	const queryClient = useQueryClient();
	const { data: session } = authClient.useSession();
	const canUpdate = usePermission('sales_return.update');
	const canSubmit = usePermission('sales_return.submit');
	const canApprove = usePermission('sales_return.approve');
	const selfApproval = useSelfApproval();
	const canReceive = usePermission('sales_return.receive');
	const canCancel = usePermission('sales_return.cancel');
	const canSeeCost = usePermission('product.read_cost');
	const [dialog, setDialog] = useState<'reject' | 'cancel' | 'receive' | null>(null);
	const [reason, setReason] = useState('');
	const [receivedDate, setReceivedDate] = useState(todayBusinessDate());
	const [choices, setChoices] = useState<Record<string, TLineChoice>>({});
	const [busy, setBusy] = useState(false);
	const [fieldError, setFieldError] = useState<string | null>(null);
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const { data, isPending, isError, error } = useQuery(salesReturnQueryOptions(salesReturnId));
	const language = i18n.language === 'en' ? 'en-GB' : 'id-ID';

	async function run(action: () => Promise<unknown>, message: string) {
		setBusy(true);
		try {
			await action();
			await queryClient.invalidateQueries({ queryKey: ['sales'] });
			toast.success(message);
			setDialog(null);
			setReason('');
		} catch (cause) {
			const message = cause instanceof Error ? cause.message : t('common:error.failed');
			// In a dialog the refusal stays on the form (P7-6); a page button shows a toast.
			if (dialog) setFormMessage(message);
			else toast.error(message);
		} finally {
			setBusy(false);
		}
	}

	if (isPending) return <PageSkeleton />;
	if (isError) return <ErrorState error={error} bordered />;

	const own = data.createdBy === session?.user.id;
	const cancellable = ['draft', 'submitted', 'approved'].includes(data.status);
	const storages = data.warehouse?.storages ?? [];
	const choice = (id: string): TLineChoice => choices[id] ?? { condition: 'good', binId: '' };
	const setChoice = (id: string, patch: Partial<TLineChoice>) => setChoices((current) => ({ ...current, [id]: { ...choice(id), ...patch } }));
	const openDialog = (next: 'reject' | 'cancel' | 'receive') => {
		setFieldError(null);
		setFormMessage(null);
		setDialog(next);
	};
	const dialogTitle =
		dialog === 'receive' ? t('sales:returns.receive') : dialog === 'reject' ? t('sales:returns.reject') : t('sales:returns.cancel');

	return (
		<div className='flex flex-col gap-6'>
			<Link to='/sales/returns' className='text-sm text-muted-foreground hover:underline'>
				{t('sales:returns.back')}
			</Link>
			<div className='flex flex-wrap items-start justify-between gap-4'>
				<div>
					<h1 className='text-2xl font-bold'>{data.code ?? t('sales:return.noNumber')}</h1>
					<p className='text-sm text-muted-foreground'>{data.reason}</p>
					<Badge className='mt-2' variant={SALES_RETURN_STATUS_VARIANT[data.status]}>
						{t(`sales:returnStatus.${data.status}`)}
					</Badge>
				</div>
				<div className='flex flex-wrap gap-2'>
					{/* B-37: the receipt for the returned goods, once they are received. */}
					{data.status === 'received' && (
						<Button
							variant='outline'
							render={<Link to='/sales/returns/$salesReturnId/print' params={{ salesReturnId }} />}
							nativeButton={false}
						>
							{t('common:printDoc.print')}
						</Button>
					)}
					{data.status === 'draft' && canUpdate && (
						<Button
							variant='outline'
							render={<Link to='/sales/returns/$salesReturnId/edit' params={{ salesReturnId }} />}
							nativeButton={false}
						>
							{t('common:action.edit')}
						</Button>
					)}
					{data.status === 'draft' && canSubmit && (
						<Button disabled={busy} onClick={() => void run(() => submitSalesReturn(salesReturnId), t('sales:returns.submitted'))}>
							{t('sales:returns.submit')}
						</Button>
					)}
					{data.status === 'submitted' && canApprove && !selfApproval.blocked(own) && (
						<>
							<Button
								disabled={busy}
								onClick={() =>
									void (async () => {
										// K1 (P7-3): the owner confirms approving their own return; it is audited.
										if (!(await selfApproval.confirmOwn(own, 'salesReturn'))) return;
										await run(() => decideSalesReturn(salesReturnId, 'approve'), t('sales:returns.approved'));
									})()
								}
							>
								{t('sales:returns.approve')}
							</Button>
							<Button variant='outline' disabled={busy} onClick={() => openDialog('reject')}>
								{t('sales:returns.reject')}
							</Button>
						</>
					)}
					{data.status === 'approved' && canReceive && (
						<Button disabled={busy} onClick={() => openDialog('receive')}>
							{t('sales:returns.receive')}
						</Button>
					)}
					{cancellable && canCancel && (
						<Button variant='outline' disabled={busy} onClick={() => openDialog('cancel')}>
							{t('sales:returns.cancel')}
						</Button>
					)}
				</div>
			</div>
			{data.status === 'submitted' && canApprove && selfApproval.blocked(own) && <p className='text-sm text-muted-foreground'>{t('sales:returns.ownNoApprove')}</p>}
			{data.status === 'draft' && data.rejectionReason && (
				<p className='text-sm text-destructive'>
					{t('sales:return.rejectionReason')}: {data.rejectionReason}
				</p>
			)}
			{data.status === 'cancelled' && data.cancelledReason && (
				<p className='text-sm text-muted-foreground'>
					{t('sales:return.cancelledReason')}: {data.cancelledReason}
				</p>
			)}
			{data.status === 'received' && <p className='text-sm text-muted-foreground'>{t('sales:returns.receivedHint')}</p>}

			<Card>
				<CardHeader>
					<CardTitle>{t('sales:returns.source')}</CardTitle>
				</CardHeader>
				<CardContent className='grid gap-3 text-sm sm:grid-cols-3'>
					<div>
						<div className='text-muted-foreground'>{t('sales:delivery.code')}</div>
						<Link to='/sales/deliveries/$deliveryNoteId' params={{ deliveryNoteId: data.deliveryNoteId }} className='hover:underline'>
							{data.deliveryNoteCode}
						</Link>
					</div>
					<div>
						<div className='text-muted-foreground'>{t('sales:return.order')}</div>
						<Link to='/sales/orders/$orderId' params={{ orderId: data.orderId }} className='hover:underline'>
							{data.orderCode}
						</Link>
					</div>
					<Detail label={t('sales:return.customer')} value={data.customerName} />
					<Detail label={t('sales:return.date')} value={formatBusinessDate(data.returnDate, i18n.language)} />
					<Detail label={t('sales:return.warehouse')} value={data.warehouse ? `${data.warehouse.code} — ${data.warehouse.name}` : null} />
				</CardContent>
			</Card>

			<Card className='gap-0 py-0'>
				<CardContent className='p-0'>
					<ReturnItemsTable items={data.items} canSeeCost={canSeeCost} language={language} storages={data.warehouse?.storages} />
					<dl className='ml-auto flex max-w-sm flex-col gap-1 p-4 text-sm'>
						<div className='flex justify-between border-t pt-1 text-base font-bold'>
							<dt>{t('sales:return.total')}</dt>
							<dd>{formatIdr(data.totalAmount)}</dd>
						</div>
					</dl>
				</CardContent>
			</Card>
			{data.notes && <p className='text-sm text-muted-foreground'>{data.notes}</p>}

			{dialog !== null && (
				<FormDialog
					open
					onOpenChange={(open) => !open && setDialog(null)}
					title={dialogTitle}
					description={dialog === 'receive' ? t('sales:returns.receiveHint') : undefined}
					className={dialog === 'receive' ? 'sm:max-w-2xl' : 'sm:max-w-lg'}
				>
					<form
						noValidate
						className='flex flex-col gap-4 pt-2'
						onSubmit={(event) => {
							event.preventDefault();
							setFormMessage(null);
							const fieldId = dialog === 'receive' ? 'srt-received-date' : 'srt-dialog-reason';
							const missing =
								dialog === 'receive'
									? !receivedDate && t('common:formError.required', { label: t('sales:returns.receivedDate') })
									: !reason.trim() && t('common:formError.required', { label: t('sales:return.decisionReason') });
							setFieldError(missing || null);
							if (missing) return focusControl(fieldId);
							if (dialog === 'receive') {
								void run(
									() =>
										receiveSalesReturn(salesReturnId, {
											receivedDate,
											lines: data.items.map((item) => ({
												salesReturnItemId: item.id,
												condition: choice(item.id).condition,
												binId: choice(item.id).binId || null,
											})),
										}),
									t('sales:returns.received'),
								);
								return;
							}
							void run(
								() =>
									dialog === 'reject'
										? decideSalesReturn(salesReturnId, 'reject', reason.trim())
										: cancelSalesReturn(salesReturnId, reason.trim()),
								dialog === 'reject' ? t('sales:returns.rejected') : t('sales:returns.cancelled'),
							);
						}}
					>
						<RequiredLegend />
						<FormErrorSummary items={[]} formMessage={formMessage} />
						<FieldGroup>
							{dialog === 'receive' ? (
								<>
									<Field data-invalid={fieldError ? true : undefined}>
										<FieldLabel htmlFor='srt-received-date' required>
											{t('sales:returns.receivedDate')}
										</FieldLabel>
										<DatePicker id='srt-received-date' required value={receivedDate} onChange={setReceivedDate} />
										{fieldError && <FieldError>{fieldError}</FieldError>}
									</Field>
									{data.items.map((item) => (
										<div key={item.id} className='grid gap-3 rounded-md border p-3 sm:grid-cols-2'>
											<div className='text-sm sm:col-span-2'>
												<span className='font-medium'>{item.name}</span>
												<span className='text-muted-foreground'>
													{' '}
													· {formatNumber(item.quantity, language)} {item.unit}
													{item.serialNumbers?.length ? ` · ${item.serialNumbers.join(', ')}` : ''}
												</span>
											</div>
											<Field>
												<FieldLabel htmlFor={`srt-condition-${item.id}`} required>
													{t('sales:return.condition')}
												</FieldLabel>
												<Select
													value={choice(item.id).condition}
													onValueChange={(value: string | null) => setChoice(item.id, { condition: value === 'damaged' ? 'damaged' : 'good' })}
												>
													<SelectTrigger id={`srt-condition-${item.id}`} className='w-full'>
														<SelectValue />
													</SelectTrigger>
													<SelectContent>
														<SelectItem value='good'>{t('sales:returnCondition.good')}</SelectItem>
														<SelectItem value='damaged'>{t('sales:returnCondition.damaged')}</SelectItem>
													</SelectContent>
												</Select>
												{choice(item.id).condition === 'damaged' && (
													<FieldDescription>{t('sales:returns.damagedHint')}</FieldDescription>
												)}
											</Field>
											<Field>
												<FieldLabel htmlFor={`srt-bin-${item.id}`} optional>
													{t('sales:return.bin')}
												</FieldLabel>
												<Select
													value={choice(item.id).binId || 'none'}
													onValueChange={(value: string | null) => setChoice(item.id, { binId: value === 'none' || value == null ? '' : value })}
												>
													<SelectTrigger id={`srt-bin-${item.id}`} className='w-full'>
														<SelectValue />
													</SelectTrigger>
													<SelectContent>
														<SelectItem value='none'>{t('sales:returns.noBin')}</SelectItem>
														{storages.map((storage) => (
															<SelectItem key={storage.id} value={storage.id}>
																{storage.code}
																{storage.name ? ` — ${storage.name}` : ''}
															</SelectItem>
														))}
													</SelectContent>
												</Select>
											</Field>
										</div>
									))}
								</>
							) : (
								<FormField id='srt-dialog-reason' label={t('sales:return.decisionReason')} required error={fieldError}>
									<Textarea
										id='srt-dialog-reason'
										maxLength={1000}
										aria-invalid={Boolean(fieldError)}
										value={reason}
										onChange={(event) => setReason(event.target.value)}
									/>
								</FormField>
							)}
						</FieldGroup>
						<DialogFooter>
							<Button type='button' variant='outline' onClick={() => setDialog(null)}>
								{t('common:action.cancel')}
							</Button>
							<Button type='submit' variant={dialog === 'receive' ? 'default' : 'destructive'} disabled={busy}>
								{busy ? t('common:action.saving') : dialogTitle}
							</Button>
						</DialogFooter>
					</form>
				</FormDialog>
			)}
		</div>
	);
}
