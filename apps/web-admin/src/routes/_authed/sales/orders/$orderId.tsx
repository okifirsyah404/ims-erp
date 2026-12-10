import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { DataTable } from '@/components/data-table/data-table';
import { ErrorState } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { BillingCard } from '@/components/finance/billing-card';
import { DeliveryCard } from '@/components/sales/delivery-card';
import { ProjectBadge, ProjectKindBadge } from '@/components/projects/project-kind';
import { RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { toast } from '@/components/toast';
import { focusControl } from '@/lib/form-validation';
import { formatBusinessDate, formatDateTime, formatIdr, formatNumber } from '@/lib/format';
import {
	cancelSalesOrder,
	SALES_ORDER_STATUS_VARIANT,
	salesOrderQueryOptions,
	type TSalesOrderItem,
} from '@/lib/sales-order-api';
import { usePermission } from '@/lib/use-permission';

/** `/sales/orders/$orderId` — one sales order: lines, amounts, history. */
export const Route = createFileRoute('/_authed/sales/orders/$orderId')({
	component: SalesOrderDetailPage,
});

function Detail({ label, value }: { label: string; value: string | null | undefined }) {
	return (
		<div>
			<div className='text-muted-foreground'>{label}</div>
			<div className='whitespace-pre-line'>{value || '—'}</div>
		</div>
	);
}

/** The order's lines; its own component so the column hooks run before the page's early returns. */
function OrderItemsTable({ items, language }: { items: TSalesOrderItem[]; language: string }) {
	const { t } = useTranslation(['sales', 'common']);
	const columns = useMemo<ColumnDef<DataTableFeatures, TSalesOrderItem, CellData>[]>(
		() => [
			{
				id: 'name',
				header: t('sales:line.name'),
				cell: ({ row }) => (
					<>
						{row.original.sectionTitle && (
							<div className='text-xs font-medium uppercase text-muted-foreground'>{row.original.sectionTitle}</div>
						)}
						<div className='font-medium'>{row.original.name}</div>
						{row.original.specification && (
							<div className='whitespace-pre-line text-xs text-muted-foreground'>{row.original.specification}</div>
						)}
						{row.original.note && (
							<div className='text-xs'>
								<span className='text-muted-foreground'>{t('sales:line.note')}:</span> {row.original.note}
							</div>
						)}
					</>
				),
			},
			{
				id: 'quantity',
				header: t('sales:line.quantity'),
				meta: { align: 'right' },
				cell: ({ row }) => `${formatNumber(row.original.quantity, language)} ${row.original.unit}`,
			},
			{
				id: 'quantityDelivered',
				header: t('sales:order.delivered'),
				meta: { align: 'right' },
				cell: ({ row }) => formatNumber(row.original.quantityDelivered, language),
			},
			{
				id: 'unitPrice',
				header: t('sales:line.unitPrice'),
				meta: { align: 'right' },
				cell: ({ row }) => formatIdr(row.original.unitPrice),
			},
			{
				id: 'lineTotal',
				header: t('sales:line.total'),
				meta: { align: 'right' },
				cell: ({ row }) => formatIdr(row.original.lineTotal),
			},
		],
		[t, language],
	);

	return <DataTable columns={columns} data={items} getRowId={(row) => row.id} />;
}

function SalesOrderDetailPage() {
	const { t, i18n } = useTranslation(['sales', 'common']);
	const { orderId } = Route.useParams();
	const queryClient = useQueryClient();
	const canCancel = usePermission('sales_order.cancel');
	const [cancelling, setCancelling] = useState(false);
	const [reason, setReason] = useState('');
	const [reasonError, setReasonError] = useState<string | null>(null);
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const { data, isPending, isError, error } = useQuery(salesOrderQueryOptions(orderId));

	if (isPending) return <PageSkeleton />;
	if (isError) {
		return (
			<div className='flex flex-col gap-6'>
				<ErrorState error={error} bordered />
				<Link to='/sales/orders' className='text-sm hover:underline'>
					{t('sales:orders.back')}
				</Link>
			</div>
		);
	}

	const customer = data.customerSnapshot;
	const language = i18n.language === 'en' ? 'en-GB' : 'id-ID';

	return (
		<div className='flex flex-col gap-6'>
			<Link to='/sales/orders' className='text-sm text-muted-foreground hover:underline'>
				{t('sales:orders.back')}
			</Link>
			<div className='flex flex-wrap items-start justify-between gap-4'>
				<div>
					<h1 className='text-2xl font-bold'>{data.code}</h1>
					<p className='text-sm text-muted-foreground'>{data.title}</p>
					<div className='mt-2 flex flex-wrap gap-1'>
						<Badge variant={SALES_ORDER_STATUS_VARIANT[data.status]}>{t(`sales:orderStatus.${data.status}`)}</Badge>
						<ProjectKindBadge kind={data.projectKind} />
						{data.project && <ProjectBadge project={data.project} />}
					</div>
				</div>
				<div className='flex flex-wrap gap-2'>
					{/* B-37: printable sales order; a cancelled one prints stamped. */}
					<Button variant='outline' render={<Link to='/sales/orders/$orderId/print' params={{ orderId: data.id }} />} nativeButton={false}>
						{t('common:printDoc.print')}
					</Button>
					{data.status === 'confirmed' && canCancel && (
						<Button variant='outline' onClick={() => setCancelling(true)}>
							{t('sales:orders.cancel')}
						</Button>
					)}
				</div>
			</div>
			{data.status === 'cancelled' && data.cancellationReason && (
				<p className='text-sm text-muted-foreground'>
					{t('sales:order.cancellationReason')}: {data.cancellationReason}
				</p>
			)}

			<div className='grid gap-6 lg:grid-cols-2'>
				<Card>
					<CardHeader>
						<CardTitle>{t('sales:form.customer')}</CardTitle>
					</CardHeader>
					<CardContent className='grid gap-3 text-sm sm:grid-cols-2'>
						<Detail label={t('sales:quotation.customer')} value={`${customer.code} — ${customer.name}`} />
						<Detail label={t('sales:quotation.attention')} value={data.attention} />
						<Detail label={t('sales:detail.phone')} value={customer.phone ?? customer.whatsapp} />
						<Detail label={t('sales:order.customerPo')} value={data.customerPoNumber} />
					</CardContent>
				</Card>
				<Card>
					<CardHeader>
						<CardTitle>{t('sales:form.document')}</CardTitle>
					</CardHeader>
					<CardContent className='grid gap-3 text-sm sm:grid-cols-2'>
						<Detail label={t('sales:order.date')} value={formatBusinessDate(data.orderDate, i18n.language)} />
						<Detail label={t('sales:order.deliveryDate')} value={formatBusinessDate(data.deliveryDate, i18n.language)} />
						<div>
							<div className='text-muted-foreground'>{t('sales:order.quotation')}</div>
							<Link
								to='/sales/quotes/$quotationId'
								params={{ quotationId: data.quotationId }}
								className='hover:underline'
							>
								{data.quotationCode}
							</Link>
						</div>
						<Detail label={t('sales:order.salesPerson')} value={data.salesPerson?.name ?? null} />
						<Detail label={t('sales:quotation.paymentTerms')} value={data.paymentTerms} />
						<Detail label={t('sales:quotation.guarantee')} value={data.guarantee} />
					</CardContent>
				</Card>
			</div>

			<Card className='gap-0 py-0'>
				<CardContent className='p-0'>
					<OrderItemsTable items={data.items} language={language} />
					<dl className='ml-auto flex max-w-sm flex-col gap-1 p-4 text-sm'>
						<div className='flex justify-between'>
							<dt>{t('sales:quotation.subtotal')}</dt>
							<dd>{formatIdr(data.subtotal)}</dd>
						</div>
						<div className='flex justify-between'>
							<dt>{t('sales:quotation.discount')}</dt>
							<dd>− {formatIdr(data.discountTotal)}</dd>
						</div>
						<div className='flex justify-between'>
							<dt>
								{data.vatEnabled ? t('sales:detail.vatAt', { percent: data.vatRateBps / 100 }) : t('sales:detail.noVat')}
							</dt>
							<dd>{formatIdr(data.taxTotal)}</dd>
						</div>
						<div className='flex justify-between border-t pt-1 text-base font-bold'>
							<dt>{t('sales:quotation.grandTotal')}</dt>
							<dd>{formatIdr(data.grandTotal)}</dd>
						</div>
					</dl>
				</CardContent>
			</Card>

			<BillingCard orderId={orderId} active={data.status !== 'cancelled'} />

			<DeliveryCard orderId={orderId} deliverable={data.status === 'confirmed' || data.status === 'in_progress'} />

			<div className='grid gap-6 lg:grid-cols-2'>
				{data.paymentSchedule && (
					<Card>
						<CardHeader>
							<CardTitle>{t('sales:quotation.schedule')}</CardTitle>
						</CardHeader>
						<CardContent>
							<ul className='flex flex-col gap-1 text-sm'>
								{data.paymentSchedule.map((term) => (
									<li key={term.label} className='flex justify-between'>
										<span>{term.label}</span>
										<span>{term.percentBps / 100}%</span>
									</li>
								))}
							</ul>
						</CardContent>
					</Card>
				)}
				<Card>
					<CardHeader>
						<CardTitle>{t('sales:detail.history')}</CardTitle>
					</CardHeader>
					<CardContent>
						<ol className='flex flex-col gap-2 text-sm'>
							{data.history.map((entry) => (
								<li key={entry.id}>
									<div>
										{t(`sales:orderStatus.${entry.toStatus}`)}
										{entry.by ? ` · ${entry.by.name}` : ''}
									</div>
									<div className='text-xs text-muted-foreground'>
										{formatDateTime(entry.changedAt, i18n.language)}
										{entry.note ? ` — ${entry.note}` : ''}
									</div>
								</li>
							))}
						</ol>
					</CardContent>
				</Card>
			</div>

			{cancelling && (
				<FormDialog open onOpenChange={setCancelling} title={t('sales:orders.cancel')} className='sm:max-w-lg'>
					<form
						noValidate
						className='flex flex-col gap-4 pt-2'
						onSubmit={async (event) => {
							event.preventDefault();
							setFormMessage(null);
							if (reason.trim() === '') {
								setReasonError(t('common:formError.required', { label: t('sales:order.cancellationReason') }));
								return focusControl('order-cancel-reason');
							}
							setReasonError(null);
							setBusy(true);
							try {
								await cancelSalesOrder(orderId, reason.trim());
								await queryClient.invalidateQueries({ queryKey: ['sales'] });
								toast.success(t('sales:orders.cancelled'));
								setCancelling(false);
							} catch (cause) {
								setFormMessage(cause instanceof Error ? cause.message : t('common:error.failed'));
							} finally {
								setBusy(false);
							}
						}}
					>
						<p className='text-sm text-muted-foreground'>{t('sales:orders.cancelHint')}</p>
						<RequiredLegend />
						<FormErrorSummary items={[]} formMessage={formMessage} />
						<FormField id='order-cancel-reason' label={t('sales:order.cancellationReason')} required error={reasonError}>
							<Textarea
								id='order-cancel-reason'
								maxLength={1000}
								aria-invalid={Boolean(reasonError)}
								value={reason}
								onChange={(e) => setReason(e.target.value)}
							/>
						</FormField>
						<DialogFooter>
							<Button type='button' variant='outline' onClick={() => setCancelling(false)}>
								{t('common:action.cancel')}
							</Button>
							<Button type='submit' variant='destructive' disabled={busy}>
								{busy ? t('common:action.saving') : t('sales:orders.cancel')}
							</Button>
						</DialogFooter>
					</form>
				</FormDialog>
			)}
		</div>
	);
}
