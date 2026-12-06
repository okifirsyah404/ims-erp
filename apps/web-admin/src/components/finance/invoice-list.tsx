import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { Field, FieldLabel } from '@ims-erp/ui/components/field';
import {
	InputGroup,
	InputGroupAddon,
	InputGroupInput,
} from '@ims-erp/ui/components/input-group';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Search } from 'lucide-react';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { ServerSortHeader, type TServerSort } from '@/components/data-table/server-sort-header';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { ExportListButton } from '@/components/export-list-button';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { formatBusinessDate, formatIdr, todayBusinessDate } from '@/lib/format';
import { usePermission } from '@/lib/use-permission';
import {
	INVOICE_STATUS_VARIANT,
	INVOICE_STATUSES,
	invoicesQueryOptions,
	isOverdue,
	type TInvoice,
	type TInvoiceStatus,
	type TInvoiceTermKind,
} from '@/lib/invoice-api';

const PAGE_SIZE = 20;

/** Server-side sort keys the invoice list whitelists (BE-1). */
type TInvoiceSort = 'code' | 'status' | 'issueDate' | 'dueDate' | 'createdAt';

/** Invoice list with search and filters; `termKind` narrows it (the DP menu). */
export function InvoiceList({
	title,
	description,
	termKind,
	actions,
}: {
	title: string;
	description: string;
	termKind?: TInvoiceTermKind;
	/** Buttons beside the heading (B-42: "New invoice"). */
	actions?: ReactNode;
}) {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const canExport = usePermission('invoice.export');
	const [page, setPage] = useState(1);
	const [sort, setSort] = useState<TServerSort<TInvoiceSort>>({ key: 'createdAt', order: 'desc' });
	const [search, setSearch] = useState('');
	const [status, setStatus] = useState<TInvoiceStatus | ''>('');
	const [overdue, setOverdue] = useState(false);
	const deferredSearch = useDeferredValue(search.trim());
	const filtered = deferredSearch !== '' || status !== '' || overdue;
	const today = todayBusinessDate();
	const onSort = (next: TServerSort<TInvoiceSort>) => {
		setSort(next);
		setPage(1);
	};
	const sortHeader = (title: string, key: TInvoiceSort) => () => (
		<ServerSortHeader title={title} sortKey={key} sort={sort} onSortChange={onSort} />
	);
	const { data, isPending, isError, error } = useQuery(
		invoicesQueryOptions({
			page,
			limit: PAGE_SIZE,
			search: deferredSearch || undefined,
			status: status || undefined,
			termKind,
			overdue,
			sort: sort.key,
			order: sort.order,
		}),
	);

	const columns = useMemo<ColumnDef<DataTableFeatures, TInvoice, CellData>[]>(
		() => [
			{
				id: 'code',
				header: sortHeader(t('finance:invoice.code'), 'code'),
				cell: ({ row }) => (
					<>
						<Link
							to='/sales/invoices/$invoiceId'
							params={{ invoiceId: row.original.id }}
							className='font-medium hover:underline'
						>
							{row.original.code ?? t('finance:invoice.draftNumber')}
						</Link>
						<div className='text-xs text-muted-foreground'>{row.original.orderCode}</div>
					</>
				),
			},
			{
				id: 'customer',
				header: t('finance:invoice.customer'),
				cell: ({ row }) => row.original.customerSnapshot?.name ?? '-',
			},
			{
				// U-10 D8: the billing term is often empty; fall back to the term
				// kind or the title so the column never reads blank.
				id: 'description',
				header: t('finance:invoice.description'),
				meta: { cellClassName: 'max-w-64 whitespace-normal' },
				cell: ({ row }) =>
					row.original.description ||
					(row.original.termKind ? t(`finance:termKind.${row.original.termKind}`) : null) ||
					row.original.title ||
					'—',
			},
			{
				id: 'issueDate',
				header: t('finance:invoice.issueDate'),
				meta: { cellClassName: 'text-muted-foreground' },
				cell: ({ row }) => formatBusinessDate(row.original.issueDate, i18n.language),
			},
			{
				id: 'dueDate',
				header: sortHeader(t('finance:invoice.dueDate'), 'dueDate'),
				meta: { cellClassName: 'text-muted-foreground' },
				cell: ({ row }) => formatBusinessDate(row.original.dueDate, i18n.language),
			},
			{
				id: 'status',
				header: sortHeader(t('finance:invoice.status'), 'status'),
				cell: ({ row }) => (
					<div className='flex flex-wrap gap-1'>
						<Badge variant={INVOICE_STATUS_VARIANT[row.original.status]}>
							{t(`finance:status.${row.original.status}`)}
						</Badge>
						{isOverdue(row.original, today) && (
							<Badge variant='destructive'>{t('finance:invoice.overdue')}</Badge>
						)}
					</div>
				),
			},
			{
				id: 'grandTotal',
				header: t('finance:invoice.grandTotal'),
				meta: { align: 'right' },
				cell: ({ row }) => formatIdr(row.original.grandTotal),
			},
			{
				id: 'outstanding',
				header: t('finance:invoice.outstanding'),
				meta: { align: 'right' },
				cell: ({ row }) => formatIdr(row.original.outstandingTotal),
			},
		],
		[i18n.language, t, today, sort],
	);

	return (
		<div className='flex flex-col gap-6'>
			<div className='flex flex-wrap items-start justify-between gap-3'>
				<div>
					<h1 className='text-2xl font-bold'>{title}</h1>
					<p className='text-sm text-muted-foreground'>{description}</p>
				</div>
				<div className='flex flex-wrap gap-2'>
					{canExport && (
						<ExportListButton
							path='/sales/invoices/export'
							name={termKind === 'down_payment' ? 'down-payments' : 'invoices'}
							params={{
								search: deferredSearch || undefined,
								status: status || undefined,
								termKind,
								overdue: overdue ? 'true' : undefined,
							}}
						/>
					)}
					{actions}
				</div>
			</div>

			<div className='flex flex-wrap items-center gap-2'>
				<InputGroup className='max-w-sm'>
					<InputGroupAddon align='inline-start'>
						<Search aria-hidden='true' />
					</InputGroupAddon>
					<InputGroupInput
						type='search'
						aria-label={t('finance:invoices.search')}
						placeholder={t('finance:invoices.search')}
						value={search}
						onChange={(e) => {
							setSearch(e.target.value);
							setPage(1);
						}}
					/>
				</InputGroup>
				<Select
					value={status === '' ? 'all' : status}
					onValueChange={(value: string | null) => {
						setStatus(value == null || value === 'all' ? '' : (value as TInvoiceStatus));
						setPage(1);
					}}
				>
					<SelectTrigger aria-label={t('finance:invoice.status')}>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value='all'>{t('finance:invoices.allStatuses')}</SelectItem>
						{INVOICE_STATUSES.map((value) => (
							<SelectItem key={value} value={value}>
								{t(`finance:status.${value}`)}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<Field orientation='horizontal' className='w-auto'>
					<Checkbox
						id='invoice-overdue-only'
						checked={overdue}
						onCheckedChange={(checked) => {
							setOverdue(checked === true);
							setPage(1);
						}}
					/>
					<FieldLabel htmlFor='invoice-overdue-only'>
						{t('finance:invoices.overdueOnly')}
					</FieldLabel>
				</Field>
			</div>

			<DataTableCard title={t('finance:invoices.title')}>
				{isError ? (
					<ErrorState error={error} />
				) : !isPending && data.data.length === 0 ? (
					<EmptyState
						title={filtered ? t('finance:invoices.noResults') : t('finance:invoices.empty')}
					/>
				) : (
					<>
						<DataTable
							columns={columns}
							data={data?.data ?? []}
							loading={isPending}
							getRowId={(row) => row.id}
						/>
						{data && data.meta.totalPages > 1 && (
							<PaginationControls
								meta={data.meta}
								onPageChange={setPage}
							/>
						)}
					</>
				)}
			</DataTableCard>
		</div>
	);
}
