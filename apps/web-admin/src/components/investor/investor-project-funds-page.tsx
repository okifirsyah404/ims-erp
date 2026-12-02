import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Ban, CircleCheck, FolderKanban } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@ims-erp/ui/components/table';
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
	type TProjectSettlement,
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
	const rows = query.data?.rows ?? [];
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
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>{t('finance:common.code')}</TableHead>
								<TableHead>{t('finance:investor.common.investor')}</TableHead>
								<TableHead>{t('finance:investor.projectFund.project')}</TableHead>
								<TableHead className='text-right'>{t('finance:investor.projectFund.amount')}</TableHead>
								<TableHead className='text-right'>{t('finance:investor.agreements.received')}</TableHead>
								<TableHead className='text-right'>{t('finance:investor.projectFund.share')}</TableHead>
								<TableHead>{t('finance:common.status')}</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{rows.map((row) => (
								<TableRow key={row.id}>
									<TableCell className='font-mono text-xs'>{row.code}</TableCell>
									<TableCell>
										<Link to='/finance/investors/registry/$investorId' params={{ investorId: row.investorId }} className='hover:underline'>
											{row.investorName}
										</Link>
									</TableCell>
									<TableCell>{row.projectCode ? `${row.projectCode} — ${row.projectTitle ?? ''}` : '—'}</TableCell>
									<TableCell className='text-right tabular-nums'>{formatIdr(row.committedAmount ?? 0)}</TableCell>
									<TableCell className='text-right tabular-nums'>{formatIdr(row.receivedAmount)}</TableCell>
									<TableCell className='text-right'>{formatBps(row.marginShareBps, i18n.language)}</TableCell>
									<TableCell>
										<StatusBadge value={row.status} label={labels.agreementStatus(row.status)} hint={labels.agreementStatusHint(row.status)} />
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				)}
				<PaginationControls page={page} totalPages={query.data?.pagination.totalPages ?? 1} onPageChange={setPage} />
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
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>{t('finance:investor.projectFund.project')}</TableHead>
								<TableHead>{t('finance:investor.common.investor')}</TableHead>
								<TableHead className='text-right'>
									<HintHeader label={t('finance:investor.projectFunds.margin')} hint={t('finance:investor.projectFunds.marginHint')} />
								</TableHead>
								<TableHead className='text-right'>{t('finance:investor.projectFund.share')}</TableHead>
								<TableHead className='text-right'>{t('finance:investor.projectFunds.shareAmount')}</TableHead>
								<TableHead className='text-right'>{t('finance:investor.projectFunds.principal')}</TableHead>
								<TableHead className='text-right'>{t('finance:investor.installments.total')}</TableHead>
								<TableHead className='sr-only'>{t('finance:common.actions')}</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{rows.map((row) => (
								<TableRow key={row.agreementId}>
									<TableCell>
										{row.projectCode} — {row.projectTitle}
										<span className='block font-mono text-muted-foreground text-xs'>{row.agreementCode}</span>
									</TableCell>
									<TableCell>{row.investorName}</TableCell>
									<TableCell className='text-right tabular-nums'>{formatIdr(row.margin)}</TableCell>
									<TableCell className='text-right'>{formatBps(row.marginShareBps, i18n.language)}</TableCell>
									<TableCell className='text-right tabular-nums'>{formatIdr(row.shareAmount)}</TableCell>
									<TableCell className='text-right tabular-nums'>{formatIdr(row.principalAmount)}</TableCell>
									<TableCell className='text-right tabular-nums'>{formatIdr(row.totalAmount)}</TableCell>
									<TableCell className='text-right'>
										{canCreate ? (
											<Button
												size='sm'
												disabled={create.isPending}
												onClick={async () => {
													if (
														await confirm({
															title: t('finance:investor.projectFunds.createConfirm', { project: row.projectCode }),
															description: t('finance:investor.projectFunds.createEffect'),
														})
													) {
														create.mutate(row.agreementId);
													}
												}}
											>
												{t('finance:investor.projectFunds.create')}
											</Button>
										) : null}
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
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
	const invalidate = () => void queryClient.invalidateQueries({ queryKey: INVESTOR_KEY });
	const approve = useMutation({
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
	const rows = query.data?.rows ?? [];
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
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>{t('finance:common.code')}</TableHead>
								<TableHead>{t('finance:investor.projectFund.project')}</TableHead>
								<TableHead>{t('finance:investor.common.investor')}</TableHead>
								<TableHead className='text-right'>{t('finance:investor.projectFunds.margin')}</TableHead>
								<TableHead className='text-right'>{t('finance:investor.projectFunds.shareAmount')}</TableHead>
								<TableHead className='text-right'>{t('finance:investor.installments.total')}</TableHead>
								<TableHead>{t('finance:common.status')}</TableHead>
								<TableHead className='sr-only'>{t('finance:common.actions')}</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{rows.map((row) => (
								<TableRow key={row.id}>
									<TableCell className='font-mono text-xs'>{row.code}</TableCell>
									<TableCell>{row.projectCode ? `${row.projectCode} — ${row.projectTitle ?? ''}` : '—'}</TableCell>
									<TableCell>{row.investorName}</TableCell>
									<TableCell className='text-right tabular-nums'>{formatIdr(row.margin)}</TableCell>
									<TableCell className='text-right tabular-nums'>{formatIdr(row.shareAmount)}</TableCell>
									<TableCell className='text-right tabular-nums'>{formatIdr(row.totalAmount)}</TableCell>
									<TableCell>
										<StatusBadge
											value={row.status}
											label={labels.settlementStatus(row.status)}
											hint={row.cancelReason ?? labels.settlementStatusHint(row.status)}
										/>
									</TableCell>
									<TableCell className='text-right'>
										<RowActions
											label={t('finance:common.actions')}
											disabled={approve.isPending}
											actions={[
												{
													key: 'approve',
													label: t('finance:investor.projectFunds.approve'),
													icon: CircleCheck,
													hidden: !canApprove || row.status !== 'draft',
													onSelect: async () => {
														if (
															await confirm({
																title: t('finance:investor.projectFunds.approveConfirm', { code: row.code }),
																description: t('finance:investor.projectFunds.approveEffect', { amount: formatIdr(row.totalAmount) }),
															})
														) {
															approve.mutate(row.id);
														}
													},
												},
												{
													key: 'cancel',
													label: t('finance:investor.projectFunds.cancel'),
													icon: Ban,
													destructive: true,
													hidden: !canApprove || row.status !== 'draft',
													onSelect: () => setCancelling(row),
												},
											]}
										/>
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				)}
				<PaginationControls page={page} totalPages={query.data?.pagination.totalPages ?? 1} onPageChange={setPage} />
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
