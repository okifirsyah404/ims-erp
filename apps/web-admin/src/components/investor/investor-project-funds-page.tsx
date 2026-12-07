import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Link } from '@tanstack/react-router';
import { Ban, CircleCheck, FolderKanban } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { useConfirm } from '@/components/confirm-dialog';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { ReasonDialog } from '@/components/finance/reason-dialog';
import { SectionSkeleton } from '@/components/page-skeleton';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { toast } from '@/components/toast';
import { formatIdr } from '@/lib/format';
import {
	agreementsQueryOptions,
	approveSettlement,
	cancelSettlement,
	createSettlement,
	formatBps,
	INVESTOR_KEY,
	readySettlementsQueryOptions,
	settlementsQueryOptions,
	type TAgreement,
	type TProjectSettlement,
	type TReadySettlement,
} from '@/lib/investor-api';
import { usePermission } from '@/lib/use-permission';

import { HintHeader, InvestorPageHeader, StatusBadge, useActionError, useInvestorLabels } from './investor-shared';

const PAGE_SIZE = 20;

/**
 * Project funds (`/finance/investors/project-funds`): every project-fund
 * agreement, the funds ready to settle (project closed, decision 9) and the
 * settlements (draft → approved → paid through "Investor payments").
 */
export function InvestorProjectFundsPage() {
	const { t } = useTranslation(['finance', 'common']);
	const canReadAgreements = usePermission('capital_commitment.read');
	const canReadSettlements = usePermission('fund_allocation.read');
	if (!canReadAgreements && !canReadSettlements) {
		return <EmptyState icon={FolderKanban} title={t('finance:investor.projectFunds.title')} bordered />;
	}
	return (
		<div className='space-y-4'>
			<InvestorPageHeader title={t('finance:investor.projectFunds.title')} description={t('finance:investor.projectFunds.description')} />
			{canReadSettlements ? <ReadyCard /> : null}
			{canReadAgreements ? <FundsCard /> : null}
			{canReadSettlements ? <SettlementsCard /> : null}
		</div>
	);
}

function FundsCard() {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const labels = useInvestorLabels();
	const [page, setPage] = useState(1);
	const query = useQuery({
		...agreementsQueryOptions({ page, limit: PAGE_SIZE, kind: 'project_fund' }),
		placeholderData: (previous) => previous,
	});
	const rows = query.data?.data ?? [];
	const columns = useMemo<ColumnDef<DataTableFeatures, TAgreement, CellData>[]>(
		() => [
			{ accessorKey: 'code', header: t('finance:common.code'), meta: { cellClassName: 'font-mono text-xs' } },
			{
				id: 'investor',
				header: t('finance:investor.common.investor'),
				cell: ({ row }) => (
					<Link to='/finance/investors/registry/$investorId' params={{ investorId: row.original.investorId }} className='hover:underline'>
						{row.original.investorName}
					</Link>
				),
			},
			{
				id: 'project',
				header: t('finance:investor.projectFund.project'),
				cell: ({ row }) =>
					row.original.projectCode ? `${row.original.projectCode} — ${row.original.projectTitle ?? ''}` : '—',
			},
			{
				id: 'committed',
				header: t('finance:investor.projectFund.amount'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => formatIdr(row.original.committedAmount ?? 0),
			},
			{
				id: 'received',
				header: t('finance:investor.agreements.received'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => formatIdr(row.original.receivedAmount),
			},
			{
				id: 'share',
				header: t('finance:investor.projectFund.share'),
				meta: { align: 'right' },
				cell: ({ row }) => formatBps(row.original.marginShareBps, i18n.language),
			},
			{
				id: 'status',
				header: t('finance:common.status'),
				cell: ({ row }) => (
					<StatusBadge value={row.original.status} label={labels.agreementStatus(row.original.status)} hint={labels.agreementStatusHint(row.original.status)} />
				),
			},
		],
		[i18n.language, labels, t],
	);
	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('finance:investor.projectFunds.funds')}</CardTitle>
				<CardDescription>{t('finance:investor.projectFunds.fundsHint')}</CardDescription>
			</CardHeader>
			<CardContent>
				{query.isError ? (
					<ErrorState error={query.error} size='sm' />
				) : query.isPending ? (
					<SectionSkeleton />
				) : rows.length === 0 ? (
					<EmptyState size='sm' title={t('finance:investor.projectFunds.fundsEmpty')} />
				) : (
					<DataTable columns={columns} data={rows} getRowId={(row) => row.id} />
				)}
				<PaginationControls meta={query.data?.meta} onPageChange={setPage} />
			</CardContent>
		</Card>
	);
}

/** Funds whose project is closed and that have no live settlement yet. */
function ReadyCard() {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const confirm = useConfirm();
	const actionError = useActionError();
	const queryClient = useQueryClient();
	const canCreate = usePermission('fund_allocation.create');
	const query = useQuery(readySettlementsQueryOptions());
	const create = useMutation({
		mutationFn: (agreementId: string) => createSettlement(agreementId),
		onSuccess: (settlement) => {
			toast.success(t('finance:investor.projectFunds.draftCreated', { code: settlement.code }));
			void queryClient.invalidateQueries({ queryKey: INVESTOR_KEY });
		},
		onError: (cause) => toast.error(actionError(cause)),
	});
	const rows = query.data ?? [];
	const columns = useMemo<ColumnDef<DataTableFeatures, TReadySettlement, CellData>[]>(
		() => [
			{
				id: 'project',
				header: t('finance:investor.projectFund.project'),
				cell: ({ row }) => (
					<>
						{row.original.projectCode} — {row.original.projectTitle}
						<span className='block font-mono text-muted-foreground text-xs'>{row.original.agreementCode}</span>
					</>
				),
			},
			{ accessorKey: 'investorName', header: t('finance:investor.common.investor') },
			{
				id: 'margin',
				header: () => (
					<HintHeader label={t('finance:investor.projectFunds.margin')} hint={t('finance:investor.projectFunds.marginHint')} />
				),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => formatIdr(row.original.margin),
			},
			{
				id: 'share',
				header: t('finance:investor.projectFund.share'),
				meta: { align: 'right' },
				cell: ({ row }) => formatBps(row.original.marginShareBps, i18n.language),
			},
			{
				id: 'shareAmount',
				header: t('finance:investor.projectFunds.shareAmount'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => formatIdr(row.original.shareAmount),
			},
			{
				id: 'principal',
				header: t('finance:investor.projectFunds.principal'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => formatIdr(row.original.principalAmount),
			},
			{
				id: 'total',
				header: t('finance:investor.installments.total'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => formatIdr(row.original.totalAmount),
			},
			{
				id: 'actions',
				header: t('finance:common.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RowActions
						label={t('finance:common.actions')}
						disabled={create.isPending}
						actions={[
							{
								key: 'create',
								label: t('finance:investor.projectFunds.create'),
								icon: CircleCheck,
								hidden: !canCreate,
								onSelect: async () => {
									if (
										await confirm({
											title: t('finance:investor.projectFunds.createConfirm', { project: row.original.projectCode }),
											description: t('finance:investor.projectFunds.createEffect'),
											confirmLabel: t('finance:investor.projectFunds.create'),
										})
									) {
										create.mutate(row.original.agreementId);
									}
								},
							},
						]}
					/>
				),
			},
		],
		[canCreate, confirm, create, i18n.language, t],
	);
	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('finance:investor.projectFunds.ready')}</CardTitle>
				<CardDescription>{t('finance:investor.projectFunds.readyHint')}</CardDescription>
			</CardHeader>
			<CardContent>
				{query.isError ? (
					<ErrorState error={query.error} size='sm' />
				) : query.isPending ? (
					<SectionSkeleton />
				) : rows.length === 0 ? (
					<EmptyState size='sm' title={t('finance:investor.projectFunds.readyEmpty')} />
				) : (
					<DataTable columns={columns} data={rows} getRowId={(row) => row.agreementId} />
				)}
			</CardContent>
		</Card>
	);
}

function SettlementsCard() {
	const { t } = useTranslation(['finance', 'common']);
	const labels = useInvestorLabels();
	const confirm = useConfirm();
	const actionError = useActionError();
	const queryClient = useQueryClient();
	const canApprove = usePermission('fund_allocation.approve');
	const [page, setPage] = useState(1);
	const [cancelling, setCancelling] = useState<TProjectSettlement | null>(null);
	const query = useQuery({ ...settlementsQueryOptions({ page, limit: PAGE_SIZE }), placeholderData: (previous) => previous });
	const invalidate = () => void queryClient.invalidateQueries({ queryKey: INVESTOR_KEY });	const approve = useMutation({
		mutationFn: (id: string) => approveSettlement(id),
		onSuccess: (settlement) => {
			toast.success(t('finance:investor.projectFunds.approved', { code: settlement.code }));
			invalidate();
		},
		onError: (cause) => toast.error(actionError(cause)),
	});
	const cancel = useMutation({
		mutationFn: ({ id, reason }: { id: string; reason: string }) => cancelSettlement(id, reason),
		onSuccess: (settlement) => {
			toast.success(t('finance:investor.projectFunds.cancelled', { code: settlement.code }));
			setCancelling(null);
			invalidate();
		},
		onError: (cause) => toast.error(actionError(cause)),
	});
	const rows = query.data?.data ?? [];
	const columns = useMemo<ColumnDef<DataTableFeatures, TProjectSettlement, CellData>[]>(
		() => [
			{ accessorKey: 'code', header: t('finance:common.code'), meta: { cellClassName: 'font-mono text-xs' } },
			{
				id: 'project',
				header: t('finance:investor.projectFund.project'),
				cell: ({ row }) =>
					row.original.projectCode ? `${row.original.projectCode} — ${row.original.projectTitle ?? ''}` : '—',
			},
			{ accessorKey: 'investorName', header: t('finance:investor.common.investor') },
			{
				id: 'margin',
				header: t('finance:investor.projectFunds.margin'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => formatIdr(row.original.margin),
			},
			{
				id: 'shareAmount',
				header: t('finance:investor.projectFunds.shareAmount'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => formatIdr(row.original.shareAmount),
			},
			{
				id: 'total',
				header: t('finance:investor.installments.total'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => formatIdr(row.original.totalAmount),
			},
			{
				id: 'status',
				header: t('finance:common.status'),
				cell: ({ row }) => (
					<StatusBadge
						value={row.original.status}
						label={labels.settlementStatus(row.original.status)}
						hint={row.original.cancelReason ?? labels.settlementStatusHint(row.original.status)}
					/>
				),
			},
			{
				id: 'actions',
				header: t('finance:common.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RowActions
						label={t('finance:common.actions')}
						disabled={approve.isPending}
						actions={[
							{
								key: 'approve',
								label: t('finance:investor.projectFunds.approve'),
								icon: CircleCheck,
								hidden: !canApprove || row.original.status !== 'draft',
								onSelect: async () => {
									if (
										await confirm({
											title: t('finance:investor.projectFunds.approveConfirm', { code: row.original.code }),
											description: t('finance:investor.projectFunds.approveEffect', { amount: formatIdr(row.original.totalAmount) }),
											confirmLabel: t('finance:investor.projectFunds.approve'),
										})
									) {
										approve.mutate(row.original.id);
									}
								},
							},
							{
								key: 'cancel',
								label: t('finance:investor.projectFunds.cancel'),
								icon: Ban,
								destructive: true,
								hidden: !canApprove || row.original.status !== 'draft',
								onSelect: () => setCancelling(row.original),
							},
						]}
					/>
				),
			},
		],
		[approve, canApprove, confirm, labels, t],
	);
	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('finance:investor.projectFunds.settlements')}</CardTitle>
				<CardDescription>{t('finance:investor.projectFunds.settlementsHint')}</CardDescription>
			</CardHeader>
			<CardContent>
				{query.isError ? (
					<ErrorState error={query.error} size='sm' />
				) : query.isPending ? (
					<SectionSkeleton />
				) : rows.length === 0 ? (
					<EmptyState size='sm' title={t('finance:investor.projectFunds.settlementsEmpty')} />
				) : (
					<DataTable columns={columns} data={rows} getRowId={(row) => row.id} />
				)}
				<PaginationControls meta={query.data?.meta} onPageChange={setPage} />
			</CardContent>
			{cancelling ? (
				<ReasonDialog
					title={t('finance:investor.projectFunds.cancelTitle', { code: cancelling.code })}
					confirmLabel={t('finance:investor.projectFunds.cancel')}
					hint={t('finance:investor.common.reasonHint')}
					minLength={3}
					submitting={cancel.isPending}
					onConfirm={(reason) => cancel.mutate({ id: cancelling.id, reason })}
					onClose={() => setCancelling(null)}
				/>
			) : null}
		</Card>
	);
}
