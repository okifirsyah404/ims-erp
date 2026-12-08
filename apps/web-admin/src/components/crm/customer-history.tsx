import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { type ReactNode, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@ims-erp/ui/components/tabs';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { SectionSkeleton } from '@/components/page-skeleton';
import { formatBusinessDate, formatIdr } from '@/lib/format';
import { customerBalanceQueryOptions, invoicesQueryOptions } from '@/lib/invoice-api';
import { contractsQueryOptions } from '@/lib/license-api';
import { projectsQueryOptions } from '@/lib/project-api';
import { quotationsQueryOptions } from '@/lib/quotation-api';
import { salesOrdersQueryOptions } from '@/lib/sales-order-api';
import { ticketsQueryOptions } from '@/lib/service-ticket-api';
import { usePermission } from '@/lib/use-permission';

/** Rows per history tab: the latest documents; the full list lives on each module page. */
const LIMIT = 20;

/** One normalized history row: every document kind renders the same four columns. */
type THistoryRow = { id: string; link: ReactNode; date: string | null; status: string; amount: number | null };

type TTab = 'quotations' | 'orders' | 'invoices' | 'projects' | 'licenses' | 'tickets';

/**
 * Customer history and balance (B-40, customer page).
 *
 * @remarks
 * - Each tab reads the owning module's list endpoint filtered by `customerId`
 *   and is shown only when the user holds that module's read right (UX only;
 *   every endpoint enforces it again, including the project/ticket
 *   involvement rule).
 * - The balance card sums `outstanding_total` of issued and partly paid
 *   invoices on the server (`GET /sales/invoices/customer-balance`); it and
 *   the Invoices tab need `invoice.read`.
 */
export function CustomerHistory({ customerId }: { customerId: string }) {
	const { t } = useTranslation(['crm']);
	const rights: Record<TTab, boolean> = {
		quotations: usePermission('quotation.read'),
		orders: usePermission('sales_order.read'),
		invoices: usePermission('invoice.read'),
		projects: usePermission('project.read'),
		licenses: usePermission('license.read'),
		tickets: usePermission('service_ticket.read'),
	};
	const tabs = (Object.keys(rights) as TTab[]).filter((tab) => rights[tab]);
	if (tabs.length === 0) return null;
	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('crm:history.title')}</CardTitle>
				<CardDescription>{t('crm:history.description')}</CardDescription>
			</CardHeader>
			<CardContent className='flex flex-col gap-4'>
				{rights.invoices ? <BalanceStrip customerId={customerId} /> : null}
				<Tabs defaultValue={tabs[0]}>
					<TabsList className='flex-wrap'>
						{tabs.map((tab) => (
							<TabsTrigger key={tab} value={tab}>
								{t(`crm:history.tab.${tab}`)}
							</TabsTrigger>
						))}
					</TabsList>
					{tabs.map((tab) => (
						<TabsContent key={tab} value={tab} className='pt-2'>
							<HistoryTab tab={tab} customerId={customerId} />
						</TabsContent>
					))}
				</Tabs>
			</CardContent>
		</Card>
	);
}

/** Outstanding, overdue and open invoice count of one customer. */
function BalanceStrip({ customerId }: { customerId: string }) {
	const { t } = useTranslation(['crm']);
	const balance = useQuery(customerBalanceQueryOptions(customerId, true));
	if (balance.isPending) return <SectionSkeleton lines={1} />;
	if (balance.isError) return <ErrorState error={balance.error} size='sm' />;
	const { outstanding, overdue, openInvoices } = balance.data;
	return (
		<div className='flex flex-col gap-2'>
			<dl className='grid gap-3 sm:grid-cols-3'>
				<div className='rounded-md border p-3'>
					<dt className='text-muted-foreground text-xs'>{t('crm:history.balance.outstanding')}</dt>
					<dd className='text-lg font-semibold tabular-nums'>{formatIdr(outstanding)}</dd>
				</div>
				<div className='rounded-md border p-3'>
					<dt className='text-muted-foreground text-xs'>{t('crm:history.balance.overdue')}</dt>
					<dd className={`text-lg font-semibold tabular-nums ${overdue > 0 ? 'text-destructive' : ''}`}>{formatIdr(overdue)}</dd>
				</div>
				<div className='rounded-md border p-3'>
					<dt className='text-muted-foreground text-xs'>{t('crm:history.balance.openInvoices')}</dt>
					<dd className='text-lg font-semibold tabular-nums'>{openInvoices}</dd>
				</div>
			</dl>
			<p className='text-muted-foreground text-xs'>{t('crm:history.balance.hint')}</p>
		</div>
	);
}

function HistoryTab({ tab, customerId }: { tab: TTab; customerId: string }) {
	switch (tab) {
		case 'quotations':
			return <QuotationRows customerId={customerId} />;
		case 'orders':
			return <OrderRows customerId={customerId} />;
		case 'invoices':
			return <InvoiceRows customerId={customerId} />;
		case 'projects':
			return <ProjectRows customerId={customerId} />;
		case 'licenses':
			return <LicenseRows customerId={customerId} />;
		case 'tickets':
			return <TicketRows customerId={customerId} />;
	}
}

const linkClass = 'font-medium underline-offset-4 hover:underline';

function QuotationRows({ customerId }: { customerId: string }) {
	const { t } = useTranslation(['crm', 'sales']);
	return (
		<RowsTable
			query={quotationsQueryOptions({ customerId, limit: LIMIT })}
			toRows={(data) =>
				data.data.map((row) => ({
					id: row.id,
					link: (
						<Link to='/sales/quotes/$quotationId' params={{ quotationId: row.id }} className={linkClass}>
							{row.code}
						</Link>
					),
					date: row.quotationDate,
					status: t(`sales:status.${row.status}`),
					amount: row.grandTotal,
				}))
			}
		/>
	);
}

function OrderRows({ customerId }: { customerId: string }) {
	const { t } = useTranslation(['crm', 'sales']);
	return (
		<RowsTable
			query={salesOrdersQueryOptions({ customerId, limit: LIMIT })}
			toRows={(data) =>
				data.data.map((row) => ({
					id: row.id,
					link: (
						<Link to='/sales/orders/$orderId' params={{ orderId: row.id }} className={linkClass}>
							{row.code}
						</Link>
					),
					date: row.orderDate,
					status: t(`sales:orderStatus.${row.status}`),
					amount: row.grandTotal,
				}))
			}
		/>
	);
}

function InvoiceRows({ customerId }: { customerId: string }) {
	const { t } = useTranslation(['crm', 'finance']);
	return (
		<RowsTable
			query={invoicesQueryOptions({ customerId, limit: LIMIT })}
			amountKey='crm:history.column.outstanding'
			toRows={(data) =>
				data.data.map((row) => ({
					id: row.id,
					link: (
						<Link to='/sales/invoices/$invoiceId' params={{ invoiceId: row.id }} className={linkClass}>
							{row.code ?? t('crm:history.draft')}
						</Link>
					),
					date: row.issueDate,
					status: t(`finance:status.${row.status}`),
					amount: row.outstandingTotal,
				}))
			}
		/>
	);
}

function ProjectRows({ customerId }: { customerId: string }) {
	const { t } = useTranslation(['crm', 'projects']);
	return (
		<RowsTable
			query={projectsQueryOptions({ customerId, limit: LIMIT })}
			dateKey='crm:history.column.startDate'
			amountKey='crm:history.column.contractValue'
			toRows={(data) =>
				data.data.map((row) => ({
					id: row.id,
					link: (
						<Link to='/projects/$projectId' params={{ projectId: row.id }} className={linkClass}>
							{row.code} · {row.title}
						</Link>
					),
					date: row.targetStartDate,
					status: t(`projects:status.${row.status}`),
					amount: row.contractValue,
				}))
			}
		/>
	);
}

function LicenseRows({ customerId }: { customerId: string }) {
	const { t } = useTranslation(['crm', 'licensing']);
	return (
		<RowsTable
			query={contractsQueryOptions({ customerId, limit: LIMIT })}
			dateKey='crm:history.column.endDate'
			amountKey='crm:history.column.contractValue'
			toRows={(data) =>
				data.data.map((row) => ({
					id: row.id,
					// WA-3-1: the contract detail lives under its project; an old row without one is plain text.
					link: row.projectId ? (
						<Link
							to='/projects/$projectId/licenses/$contractId'
							params={{ projectId: row.projectId, contractId: row.id }}
							className={linkClass}
						>
							{row.code} · {row.applicationName}
						</Link>
					) : (
						<span>
							{row.code} · {row.applicationName}
						</span>
					),
					date: row.endDate,
					status: t(`licensing:status.${row.status}`),
					amount: row.contractValue,
				}))
			}
		/>
	);
}

function TicketRows({ customerId }: { customerId: string }) {
	const { t } = useTranslation(['crm', 'projects']);
	return (
		<RowsTable
			query={ticketsQueryOptions({ customerId, limit: LIMIT })}
			amountKey='crm:history.column.serviceCost'
			toRows={(data) =>
				data.data.map((row) => ({
					id: row.id,
					link: (
						<Link to='/tickets/$ticketId' params={{ ticketId: row.id }} className={linkClass}>
							{row.code}
						</Link>
					),
					date: jakartaDateOf(row.reportedAt),
					status: t(`projects:ticketStatus.${row.status}`),
					amount: row.serviceCost > 0 ? row.serviceCost : null,
				}))
			}
		/>
	);
}

type TRowsKey = 'crm:history.column.date' | 'crm:history.column.startDate' | 'crm:history.column.endDate';
type TAmountKey =
	| 'crm:history.column.amount'
	| 'crm:history.column.outstanding'
	| 'crm:history.column.contractValue'
	| 'crm:history.column.serviceCost';

/** The shared table of one history tab: loading, error, empty and rows. */
function RowsTable<TData>({
	query,
	toRows,
	dateKey = 'crm:history.column.date',
	amountKey = 'crm:history.column.amount',
}: {
	// Each module's query key has its own literal tuple type.
	// eslint-disable-next-line typescript/no-explicit-any
	query: UseQueryOptions<TData, Error, TData, any>;
	toRows: (data: TData) => THistoryRow[];
	dateKey?: TRowsKey;
	amountKey?: TAmountKey;
}) {
	const { t, i18n } = useTranslation(['crm']);
	const result = useQuery(query);
	const columns = useMemo<ColumnDef<DataTableFeatures, THistoryRow, CellData>[]>(
		() => [
			{ id: 'document', header: t('crm:history.column.document'), cell: ({ row }) => row.original.link },
			{
				id: 'date',
				header: t(dateKey),
				cell: ({ row }) => (row.original.date ? formatBusinessDate(row.original.date, i18n.language) : '—'),
			},
			{ id: 'status', header: t('crm:history.column.status'), cell: ({ row }) => row.original.status },
			{
				id: 'amount',
				header: t(amountKey),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => (row.original.amount === null ? '—' : formatIdr(row.original.amount)),
			},
		],
		[amountKey, dateKey, i18n.language, t],
	);
	if (result.isPending) return <SectionSkeleton lines={3} />;
	if (result.isError) return <ErrorState error={result.error} size='sm' />;
	const rows = toRows(result.data);
	if (rows.length === 0) return <EmptyState size='sm' title={t('crm:history.empty')} />;
	return (
		<div className='flex flex-col gap-2'>
			<DataTable columns={columns} data={rows} getRowId={(row) => row.id} />
			{rows.length >= LIMIT ? <p className='text-muted-foreground text-xs'>{t('crm:history.latestOnly', { count: LIMIT })}</p> : null}
		</div>
	);
}

/** The Asia/Jakarta calendar day of an operational UTC timestamp (a ticket's report time). */
function jakartaDateOf(at: string): string {
	return new Date(new Date(at).getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
}
