import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { CircleCheck, CircleX, Inbox } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { ReasonDialog } from '@/components/finance/reason-dialog';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { toast } from '@/components/toast';
import {
	FUND_DIRECTIONS,
	fundsQueryOptions,
	INVESTOR_KEY,
	rejectFund,
	type TFundDirection,
	type TFundTransaction,
} from '@/lib/investor-api';
import { usePermission } from '@/lib/use-permission';

import { ApproveFundDialog, useFundColumns } from './investor-funds';
import { InvestorPageHeader, useActionError, useInvestorLabels } from './investor-shared';

const PAGE_SIZE = 20;
const ALL = 'all';

/**
 * Incoming portal requests (`/finance/investors/requests`): capital deposits
 * and withdrawals waiting for the owner's decision.
 */
export function InvestorRequestsPage() {
	const { t } = useTranslation(['finance', 'common']);
	const labels = useInvestorLabels();
	const actionError = useActionError();
	const queryClient = useQueryClient();
	const canVerify = usePermission('capital_deposit.verify');
	const [direction, setDirection] = useState<TFundDirection | typeof ALL>(ALL);
	const [page, setPage] = useState(1);
	const [approving, setApproving] = useState<TFundTransaction | null>(null);
	const [rejecting, setRejecting] = useState<TFundTransaction | null>(null);
	const { data, isPending, isError, error } = useQuery({
		...fundsQueryOptions({
			page,
			limit: PAGE_SIZE,
			status: 'submitted',
			direction: direction === ALL ? undefined : direction,
		}),
		placeholderData: (previous) => previous,
		enabled: canVerify,
	});
	const reject = useMutation({
		mutationFn: ({ id, reason }: { id: string; reason: string }) => rejectFund(id, reason),
		onSuccess: (fund) => {
			toast.success(t('finance:investor.requests.rejected', { code: fund.code }));
			void queryClient.invalidateQueries({ queryKey: INVESTOR_KEY });
			setRejecting(null);
		},
		onError: (cause) => toast.error(actionError(cause)),
	});

	const base = useFundColumns({ withInvestor: true });
	const columns = useMemo<ColumnDef<DataTableFeatures, TFundTransaction, CellData>[]>(
		() => [
			...base,
			{
				id: 'note',
				header: t('finance:investor.requests.note'),
				meta: { cellClassName: 'max-w-60 whitespace-normal text-xs' },
				cell: ({ row }) => row.original.note ?? '—',
			},
			{
				id: 'actions',
				header: () => <span className='sr-only'>{t('finance:common.actions')}</span>,
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RowActions
						label={t('finance:common.actions')}
						actions={[
							{ key: 'approve', label: t('finance:investor.requests.approve'), icon: CircleCheck, onSelect: () => setApproving(row.original) },
							{ key: 'reject', label: t('finance:investor.requests.reject'), icon: CircleX, destructive: true, onSelect: () => setRejecting(row.original) },
						]}
					/>
				),
			},
		],
		[base, t],
	);

	if (!canVerify) {
		return <EmptyState icon={Inbox} title={t('finance:investor.requests.title')} bordered />;
	}
	const rows = data?.rows ?? [];

	return (
		<div className='space-y-4'>
			<InvestorPageHeader title={t('finance:investor.requests.title')} description={t('finance:investor.requests.description')} />
			<Select
				value={direction}
				onValueChange={(next: string | null) => {
					setDirection((next ?? ALL) as TFundDirection | typeof ALL);
					setPage(1);
				}}
			>
				<SelectTrigger className='w-52' aria-label={t('finance:investor.funds.direction')}>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value={ALL}>{t('finance:investor.requests.allKinds')}</SelectItem>
					{FUND_DIRECTIONS.map((value) => (
						<SelectItem key={value} value={value}>
							{labels.direction(value)}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			<DataTableCard>
				{isError ? (
					<ErrorState error={error} />
				) : !isPending && rows.length === 0 ? (
					<EmptyState icon={Inbox} title={t('finance:investor.requests.empty')} description={t('finance:investor.requests.emptyHint')} />
				) : (
					<DataTable columns={columns} data={rows} loading={isPending} getRowId={(row) => row.id} />
				)}
				<PaginationControls page={page} totalPages={data?.pagination.totalPages ?? 1} onPageChange={setPage} />
			</DataTableCard>
			{approving ? <ApproveFundDialog fund={approving} onClose={() => setApproving(null)} /> : null}
			{rejecting ? (
				<ReasonDialog
					title={t('finance:investor.requests.rejectTitle', { code: rejecting.code })}
					description={t('finance:investor.requests.rejectDescription', { name: rejecting.investorName })}
					confirmLabel={t('finance:investor.requests.reject')}
					hint={t('finance:investor.common.reasonHint')}
					minLength={3}
					submitting={reject.isPending}
					onConfirm={(reason) => reject.mutate({ id: rejecting.id, reason })}
					onClose={() => setRejecting(null)}
				/>
			) : null}
		</div>
	);
}
