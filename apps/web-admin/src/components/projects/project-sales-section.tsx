import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { FileText, HandCoins, Plus, ReceiptText, Truck, Wallet, Workflow } from 'lucide-react';
import { type ReactNode, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Progress, ProgressLabel, ProgressValue } from '@ims-erp/ui/components/progress';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { SectionSkeleton } from '@/components/page-skeleton';
import { DeliveryNoteCreateDialog } from '@/components/sales/delivery-note-create-dialog';
import { DELIVERY_NOTE_STATUS_VARIANT, type TDeliveryNoteStatus } from '@/lib/delivery-note-api';
import { formatBusinessDate, formatIdr } from '@/lib/format';
import { INVOICE_STATUS_VARIANT, type TInvoiceStatus } from '@/lib/invoice-api';
import { LEAD_STATUS_VARIANT, type TLeadStatus } from '@/lib/lead-api';
import { projectSalesSummaryQueryOptions, type TProjectDetail, type TProjectSalesSummary } from '@/lib/project-api';
import { QUOTATION_STATUS_VARIANT, type TQuotationStatus } from '@/lib/quotation-api';
import { SALES_ORDER_STATUS_VARIANT, type TSalesOrderStatus } from '@/lib/sales-order-api';
import { SALES_RETURN_STATUS_VARIANT, type TSalesReturnStatus } from '@/lib/sales-return-api';
import { usePermission } from '@/lib/use-permission';

type TInvoiceRow = TProjectSalesSummary['invoices'][number];
type TPaymentRow = { id: string; kind: 'downPayment' | 'receipt'; number: string | null; date: string | null; amount: number | null; invoiceId: string };
type TDeliveryRow = TProjectSalesSummary['deliveryNotes'][number];
type TReturnRow = TProjectSalesSummary['returns'][number];

const LINK = 'font-medium hover:underline';

/** Money cell: `null` (no `invoice:read`) never reaches a shown column; a dash guards it anyway. */
const amount = (value: number | null) => (value == null ? '—' : formatIdr(value));

/** A card of the sales section: icon title, then its body. */
function SalesCard({ icon: Icon, title, children, className }: { icon: typeof Wallet; title: string; children: ReactNode; className?: string }) {
	return (
		<Card className={className}>
			<CardHeader>
				<CardTitle className='flex items-center gap-2'>
					<Icon className='size-4 text-muted-foreground' aria-hidden='true' />
					{title}
				</CardTitle>
			</CardHeader>
			<CardContent className='flex flex-col gap-4'>{children}</CardContent>
		</Card>
	);
}

/** Tables scroll sideways on small screens instead of squeezing the columns. */
function Scroll({ children }: { children: ReactNode }) {
	return <div className='overflow-x-auto'>{children}</div>;
}

/**
 * WA-3-2: the sales documents of a project, read from
 * `GET /projects/:id/sales-summary` (never computed in the browser): the
 * document chain (lead, every order with its SPH), the money card (only with
 * `invoice:read`: the server sends `null` money otherwise, which is hidden,
 * never shown as 0), invoices, down payments and receipts, deliveries and
 * returns. Rows are few, so the tables are not paginated.
 */
export function ProjectSalesSection({ project }: { project: TProjectDetail }) {
	const { t, i18n } = useTranslation(['projects', 'sales', 'finance', 'crm', 'common']);
	const summary = useQuery(projectSalesSummaryQueryOptions(project.id));
	const canIssue = usePermission('stock.issue');
	const canBill = usePermission('invoice.create');
	const [deliveryOpen, setDeliveryOpen] = useState(false);
	const data = summary.data;
	const money = data?.totals != null;
	const date = useCallback((value: string | null) => (value ? formatBusinessDate(value, i18n.language) : '—'), [i18n.language]);
	const creatingOrder = data?.orders.find((entry) => entry.isCreatingOrder)?.order ?? data?.orders[0]?.order ?? null;
	const orderOpen = creatingOrder != null && creatingOrder.status !== 'cancelled';
	const active = project.status === 'active';

	const invoiceColumns = useMemo<ColumnDef<DataTableFeatures, TInvoiceRow, CellData>[]>(() => {
		const columns: ColumnDef<DataTableFeatures, TInvoiceRow, CellData>[] = [
			{
				id: 'number',
				header: t('projects:sales.number'),
				cell: ({ row }) => (
					<Link to='/sales/invoices/$invoiceId' params={{ invoiceId: row.original.id }} className={LINK}>
						{row.original.number ?? t('projects:sales.draft')}
					</Link>
				),
			},
			{ id: 'date', header: t('projects:sales.date'), cell: ({ row }) => date(row.original.date) },
			{ id: 'dueDate', header: t('projects:sales.dueDate'), cell: ({ row }) => date(row.original.dueDate) },
		];
		if (money) {
			columns.push(
				{ id: 'total', header: t('projects:sales.total'), meta: { align: 'right' }, cell: ({ row }) => amount(row.original.total) },
				{ id: 'paid', header: t('projects:sales.paid'), meta: { align: 'right' }, cell: ({ row }) => amount(row.original.paid) },
				{ id: 'outstanding', header: t('projects:sales.outstanding'), meta: { align: 'right' }, cell: ({ row }) => amount(row.original.outstanding) },
			);
		}
		columns.push({
			id: 'status',
			header: t('projects:sales.status'),
			cell: ({ row }) => {
				const status = row.original.status as TInvoiceStatus;
				return (
					<div className='flex flex-wrap gap-1'>
						<Badge variant={INVOICE_STATUS_VARIANT[status] ?? 'outline'}>{t(`finance:status.${status}`)}</Badge>
						{row.original.termKind && (
							<Badge variant='outline'>{t(`finance:termKind.${row.original.termKind as 'down_payment' | 'installment' | 'settlement'}`)}</Badge>
						)}
					</div>
				);
			},
		});
		return columns;
	}, [t, date, money]);

	const paymentColumns = useMemo<ColumnDef<DataTableFeatures, TPaymentRow, CellData>[]>(() => {
		const columns: ColumnDef<DataTableFeatures, TPaymentRow, CellData>[] = [
			{
				id: 'number',
				header: t('projects:sales.number'),
				cell: ({ row }) => (
					<Link to='/sales/invoices/$invoiceId' params={{ invoiceId: row.original.invoiceId }} className={LINK}>
						{row.original.number ?? t('projects:sales.draft')}
					</Link>
				),
			},
			{
				id: 'kind',
				header: t('projects:sales.type'),
				cell: ({ row }) => (row.original.kind === 'downPayment' ? t('projects:sales.downPayment') : t('projects:sales.receipt')),
			},
			{ id: 'date', header: t('projects:sales.date'), cell: ({ row }) => date(row.original.date) },
		];
		if (money) {
			columns.push({ id: 'amount', header: t('projects:sales.amount'), meta: { align: 'right' }, cell: ({ row }) => amount(row.original.amount) });
		}
		return columns;
	}, [t, date, money]);

	const deliveryColumns = useMemo<ColumnDef<DataTableFeatures, TDeliveryRow, CellData>[]>(
		() => [
			{
				id: 'number',
				header: t('projects:sales.number'),
				cell: ({ row }) => (
					<Link to='/sales/deliveries/$deliveryNoteId' params={{ deliveryNoteId: row.original.id }} className={LINK}>
						{row.original.number}
					</Link>
				),
			},
			{ id: 'date', header: t('projects:sales.date'), cell: ({ row }) => date(row.original.date) },
			{ id: 'warehouse', header: t('projects:sales.warehouse'), cell: ({ row }) => row.original.warehouseName ?? '—' },
			{
				id: 'status',
				header: t('projects:sales.status'),
				cell: ({ row }) => {
					const status = row.original.status as TDeliveryNoteStatus;
					return <Badge variant={DELIVERY_NOTE_STATUS_VARIANT[status] ?? 'outline'}>{t(`sales:deliveryStatus.${status}`)}</Badge>;
				},
			},
		],
		[t, date],
	);

	const returnColumns = useMemo<ColumnDef<DataTableFeatures, TReturnRow, CellData>[]>(
		() => [
			{
				id: 'number',
				header: t('projects:sales.number'),
				cell: ({ row }) => (
					<Link to='/sales/returns/$salesReturnId' params={{ salesReturnId: row.original.id }} className={LINK}>
						{row.original.number ?? t('projects:sales.draft')}
					</Link>
				),
			},
			{ id: 'date', header: t('projects:sales.date'), cell: ({ row }) => date(row.original.date) },
			{
				id: 'status',
				header: t('projects:sales.status'),
				cell: ({ row }) => {
					const status = row.original.status as TSalesReturnStatus;
					return <Badge variant={SALES_RETURN_STATUS_VARIANT[status] ?? 'outline'}>{t(`sales:returnStatus.${status}`)}</Badge>;
				},
			},
		],
		[t, date],
	);

	if (summary.isError) {
		return (
			<SalesCard icon={Workflow} title={t('projects:sales.title')}>
				<ErrorState error={summary.error} size='sm' />
			</SalesCard>
		);
	}

	const payments: TPaymentRow[] = data
		? [
				...data.downPayments.map((row) => ({ ...row, kind: 'downPayment' as const, invoiceId: row.id })),
				...data.receipts.map((row) => ({ ...row, kind: 'receipt' as const })),
			]
		: [];
	const progress = data?.totals && data.totals.contractValue > 0 ? Math.min(100, Math.round((data.totals.invoiced / data.totals.contractValue) * 100)) : 0;

	return (
		<section aria-labelledby='project-sales-title' className='flex flex-col gap-4'>
			<h2 id='project-sales-title' className='text-lg font-semibold'>
				{t('projects:sales.title')}
			</h2>
			<div className='grid gap-4 lg:grid-cols-2'>
				<SalesCard icon={Workflow} title={t('projects:sales.chain')} className={summary.isPending || money ? undefined : 'lg:col-span-2'}>
					{!data ? (
						<SectionSkeleton lines={4} />
					) : data.orders.length === 0 && !data.lead ? (
						<EmptyState icon={Workflow} title={t('projects:sales.chainEmpty')} size='sm' />
					) : (
						<ol className='flex flex-col gap-3 text-sm'>
							{data.lead && (
								<li className='flex flex-wrap items-center justify-between gap-2 rounded-md border p-3'>
									<div>
										<div className='text-xs text-muted-foreground'>{t('projects:sales.lead')}</div>
										<Link to='/crm/leads/$leadId' params={{ leadId: data.lead.id }} className={LINK}>
											{data.lead.reference ?? t('projects:sales.openLead')}
										</Link>
									</div>
									<Badge variant={LEAD_STATUS_VARIANT[data.lead.status as TLeadStatus] ?? 'outline'}>
										{t(`crm:leadStatus.${data.lead.status as TLeadStatus}`)}
									</Badge>
								</li>
							)}
							{data.orders.map((entry) => (
								<li key={entry.order.id} className='flex flex-col gap-2 rounded-md border p-3'>
									<Badge variant={entry.isCreatingOrder ? 'default' : 'secondary'} className='w-fit'>
										{entry.isCreatingOrder ? t('projects:sales.creatingOrder') : t('projects:sales.joinedOrder')}
									</Badge>
									<div className='grid gap-2 sm:grid-cols-2'>
										<div>
											<div className='text-xs text-muted-foreground'>{t('projects:sales.quotation')}</div>
											{entry.quotation ? (
												<div className='flex flex-wrap items-center gap-2'>
													<Link to='/sales/quotes/$quotationId' params={{ quotationId: entry.quotation.id }} className={LINK}>
														{entry.quotation.code}
													</Link>
													<span className='text-xs text-muted-foreground'>
														{t('projects:sales.revision', { revision: entry.quotation.revision })}
													</span>
													<Badge variant={QUOTATION_STATUS_VARIANT[entry.quotation.status as TQuotationStatus] ?? 'outline'}>
														{t(`sales:status.${entry.quotation.status as TQuotationStatus}`)}
													</Badge>
												</div>
											) : (
												<span className='text-muted-foreground'>—</span>
											)}
										</div>
										<div>
											<div className='text-xs text-muted-foreground'>{t('projects:sales.order')}</div>
											<div className='flex flex-wrap items-center gap-2'>
												<Link to='/sales/orders/$orderId' params={{ orderId: entry.order.id }} className={LINK}>
													{entry.order.code}
												</Link>
												<Badge variant={SALES_ORDER_STATUS_VARIANT[entry.order.status as TSalesOrderStatus] ?? 'outline'}>
													{t(`sales:orderStatus.${entry.order.status as TSalesOrderStatus}`)}
												</Badge>
												{entry.order.total != null && <span className='text-muted-foreground'>{formatIdr(entry.order.total)}</span>}
											</div>
											<div className='text-xs text-muted-foreground'>{date(entry.order.orderDate)}</div>
										</div>
									</div>
								</li>
							))}
						</ol>
					)}
				</SalesCard>

				{(summary.isPending || money) && (
					<SalesCard icon={Wallet} title={t('projects:sales.money')}>
						{!data?.totals ? (
							<SectionSkeleton lines={4} />
						) : (
							<>
								<dl className='grid grid-cols-2 gap-3 text-sm'>
									<div>
										<dt className='text-muted-foreground'>{t('projects:sales.contractValue')}</dt>
										<dd className='font-medium'>{formatIdr(data.totals.contractValue)}</dd>
									</div>
									<div>
										<dt className='text-muted-foreground'>{t('projects:sales.invoiced')}</dt>
										<dd className='font-medium'>{formatIdr(data.totals.invoiced)}</dd>
									</div>
									<div>
										<dt className='text-muted-foreground'>{t('projects:sales.paid')}</dt>
										<dd className='font-medium'>{formatIdr(data.totals.paid)}</dd>
									</div>
									<div>
										<dt className='text-muted-foreground'>{t('projects:sales.outstanding')}</dt>
										<dd className='font-medium'>{formatIdr(data.totals.outstanding)}</dd>
									</div>
								</dl>
								<Progress value={progress}>
									<ProgressLabel>{t('projects:sales.invoicedProgress')}</ProgressLabel>
									<ProgressValue />
								</Progress>
							</>
						)}
					</SalesCard>
				)}
			</div>

			<SalesCard icon={ReceiptText} title={t('projects:sales.invoices')}>
				<Scroll>
					<DataTable
						columns={invoiceColumns}
						data={data?.invoices ?? []}
						getRowId={(row) => row.id}
						loading={summary.isPending}
						skeletonRows={2}
						empty={
							<EmptyState
								icon={ReceiptText}
								title={t('projects:sales.invoicesEmpty')}
								size='sm'
								action={
									canBill && active && orderOpen && creatingOrder ? (
										<Button size='sm' variant='outline' render={<Link to='/sales/orders/$orderId' params={{ orderId: creatingOrder.id }} />} nativeButton={false}>
											<Plus data-icon='inline-start' />
											{t('projects:sales.createInvoice')}
										</Button>
									) : undefined
								}
							/>
						}
					/>
				</Scroll>
				<h3 className='flex items-center gap-2 text-sm font-medium'>
					<HandCoins className='size-4 text-muted-foreground' aria-hidden='true' />
					{t('projects:sales.payments')}
				</h3>
				<Scroll>
					<DataTable
						columns={paymentColumns}
						data={payments}
						getRowId={(row) => `${row.kind}-${row.id}`}
						loading={summary.isPending}
						skeletonRows={2}
						empty={<EmptyState icon={HandCoins} title={t('projects:sales.paymentsEmpty')} size='sm' />}
					/>
				</Scroll>
			</SalesCard>

			<SalesCard icon={Truck} title={t('projects:sales.deliveries')}>
				<Scroll>
					<DataTable
						columns={deliveryColumns}
						data={data?.deliveryNotes ?? []}
						getRowId={(row) => row.id}
						loading={summary.isPending}
						skeletonRows={2}
						empty={
							<EmptyState
								icon={Truck}
								title={t('projects:sales.deliveriesEmpty')}
								size='sm'
								action={
									canIssue && active && orderOpen ? (
										<Button size='sm' variant='outline' onClick={() => setDeliveryOpen(true)}>
											<Plus data-icon='inline-start' />
											{t('projects:sales.createDelivery')}
										</Button>
									) : undefined
								}
							/>
						}
					/>
				</Scroll>
				{data && data.returns.length > 0 && (
					<>
						<h3 className='flex items-center gap-2 text-sm font-medium'>
							<FileText className='size-4 text-muted-foreground' aria-hidden='true' />
							{t('projects:sales.returns')}
						</h3>
						<Scroll>
							<DataTable columns={returnColumns} data={data.returns} getRowId={(row) => row.id} />
						</Scroll>
					</>
				)}
			</SalesCard>

			{deliveryOpen && creatingOrder && (
				<DeliveryNoteCreateDialog open onOpenChange={setDeliveryOpen} salesOrderId={creatingOrder.id} />
			)}
		</section>
	);
}
