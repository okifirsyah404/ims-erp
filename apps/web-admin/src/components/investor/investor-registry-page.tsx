import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { HandCoins, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { toast } from '@/components/toast';
import { formatIdr } from '@/lib/format';
import {
	createInvestor,
	INVESTOR_KEY,
	INVESTOR_STATUSES,
	investorsQueryOptions,
	type TInvestorListItem,
	type TInvestorStatus,
} from '@/lib/investor-api';
import { usePermission } from '@/lib/use-permission';

import { InvestorFormDialog } from './investor-form-dialog';
import { HintHeader, InvestorPageHeader, StatusBadge, useInvestorLabels } from './investor-shared';

const PAGE_SIZE = 20;
const ALL = 'all';

/**
 * Investor directory (`/finance/investors/registry`): every investor with its
 * status, portal account and fund totals; the owner adds investors here.
 */
export function InvestorRegistryPage() {
	const { t } = useTranslation(['finance', 'common']);
	const labels = useInvestorLabels();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const canRead = usePermission('investor.read');
	const canCreate = usePermission('investor.create');
	const [term, setTerm] = useState('');
	const [search, setSearch] = useState<string | undefined>(undefined);
	const [status, setStatus] = useState<TInvestorStatus | typeof ALL>(ALL);
	const [page, setPage] = useState(1);
	const [adding, setAdding] = useState(false);
	const { data, isPending, isError, error } = useQuery({
		...investorsQueryOptions({ page, limit: PAGE_SIZE, search, status: status === ALL ? undefined : status }),
		placeholderData: (previous) => previous,
		enabled: canRead,
	});

	const columns = useMemo<ColumnDef<DataTableFeatures, TInvestorListItem, CellData>[]>(
		() => [
			{
				accessorKey: 'code',
				header: t('finance:common.code'),
				meta: { cellClassName: 'font-mono text-xs' },
				cell: ({ row }) => (
					<Link
						to='/finance/investors/registry/$investorId'
						params={{ investorId: row.original.id }}
						className='hover:underline'
					>
						{row.original.code}
					</Link>
				),
			},
			{
				id: 'name',
				header: t('finance:common.name'),
				cell: ({ row }) => (
					<div className='flex flex-col'>
						<span>{row.original.name}</span>
						<span className='text-muted-foreground text-xs'>{row.original.email}</span>
					</div>
				),
			},
			{
				id: 'status',
				header: t('finance:common.status'),
				cell: ({ row }) => <StatusBadge value={row.original.status} label={labels.investorStatus(row.original.status)} />,
			},
			{
				id: 'portal',
				header: () => <HintHeader label={t('finance:investor.registry.portal')} hint={t('finance:investor.registry.portalHint')} />,
				cell: ({ row }) => (
					<StatusBadge
						value={row.original.portalStatus}
						label={labels.portal(row.original.portalStatus)}
						hint={labels.portalHint(row.original.portalStatus)}
					/>
				),
			},
			{
				id: 'capital',
				header: () => <HintHeader label={t('finance:investor.registry.capital')} hint={t('finance:investor.registry.capitalHint')} />,
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => formatIdr(row.original.capitalBalance),
			},
			{
				id: 'loan',
				header: () => <HintHeader label={t('finance:investor.registry.loan')} hint={t('finance:investor.registry.loanHint')} />,
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => formatIdr(row.original.loanOutstanding),
			},
			{
				id: 'projectFund',
				header: () => (
					<HintHeader label={t('finance:investor.registry.projectFund')} hint={t('finance:investor.registry.projectFundHint')} />
				),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => formatIdr(row.original.projectFundActive),
			},
		],
		[labels, t],
	);

	if (!canRead) {
		return <EmptyState icon={HandCoins} title={t('finance:investor.registry.title')} bordered />;
	}

	const empty = !isPending && (data?.rows.length ?? 0) === 0;
	const filtered = Boolean(search) || status !== ALL;

	return (
		<div className='space-y-4'>
			<InvestorPageHeader
				title={t('finance:investor.registry.title')}
				description={t('finance:investor.registry.description')}
				actions={
					canCreate ? (
						<Button size='sm' onClick={() => setAdding(true)}>
							<Plus className='size-4' data-icon='inline-start' />
							{t('finance:investor.registry.add')}
						</Button>
					) : null
				}
			/>
			<form
				className='flex flex-wrap gap-2'
				onSubmit={(event) => {
					event.preventDefault();
					setSearch(term.trim() || undefined);
					setPage(1);
				}}
			>
				<Input
					className='w-72'
					aria-label={t('finance:investor.registry.search')}
					placeholder={t('finance:investor.registry.search')}
					value={term}
					onChange={(event) => setTerm(event.target.value)}
				/>
				<Select
					value={status}
					onValueChange={(next: string | null) => {
						setStatus((next ?? ALL) as TInvestorStatus | typeof ALL);
						setPage(1);
					}}
				>
					<SelectTrigger className='w-44' aria-label={t('finance:common.status')}>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value={ALL}>{t('finance:investor.common.allStatuses')}</SelectItem>
						{INVESTOR_STATUSES.map((value) => (
							<SelectItem key={value} value={value}>
								{labels.investorStatus(value)}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</form>
			<DataTableCard>
				{isError ? (
					<ErrorState error={error} />
				) : empty ? (
					<EmptyState
						icon={HandCoins}
						title={filtered ? t('finance:investor.registry.noResults') : t('finance:investor.registry.empty')}
						description={filtered ? undefined : t('finance:investor.registry.emptyHint')}
						action={
							canCreate && !filtered ? (
								<Button size='sm' onClick={() => setAdding(true)}>
									{t('finance:investor.registry.add')}
								</Button>
							) : undefined
						}
					/>
				) : (
					<DataTable columns={columns} data={data?.rows ?? []} loading={isPending} getRowId={(row) => row.id} />
				)}
				<PaginationControls page={page} totalPages={data?.pagination.totalPages ?? 1} onPageChange={setPage} />
			</DataTableCard>
			{adding ? (
				<InvestorFormDialog
					investor={null}
					onClose={() => setAdding(false)}
					onCreate={async (input) => {
						const created = await createInvestor(input);
						toast.success(t('finance:investor.form.created', { code: created.code, name: created.name }));
						void queryClient.invalidateQueries({ queryKey: INVESTOR_KEY });
						setAdding(false);
						void navigate({ to: '/finance/investors/registry/$investorId', params: { investorId: created.id } });
					}}
				/>
			) : null}
		</div>
	);
}
