import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Mail, MailX, Pencil, Power, PowerOff, UserRound } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@ims-erp/ui/components/tabs';
import { useConfirm } from '@/components/confirm-dialog';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { ReasonDialog } from '@/components/finance/reason-dialog';
import { PageSkeleton, SectionSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';
import { formatBusinessDate, formatDateTime, formatIdr } from '@/lib/format';
import {
	activateInvestor,
	cancelInvestorInvitation,
	deactivateInvestor,
	INVESTOR_KEY,
	investorQueryOptions,
	profitShareLinesQueryOptions,
	sendInvestorInvitation,
	type TInvestorDetail,
	updateInvestor,
} from '@/lib/investor-api';
import { usePermission } from '@/lib/use-permission';

import { InvestorAgreementsTab, InvestorInstallmentsTab } from './investor-agreements';
import { investorNextStepKey } from './investor-form';
import { InvestorFormDialog } from './investor-form-dialog';
import { InvestorFundsTab } from './investor-funds';
import { Fact, StatusBadge, useActionError, useInvestorLabels } from './investor-shared';

const TABS = ['profile', 'agreements', 'funds', 'installments', 'profit', 'portal'] as const;
type TTab = (typeof TABS)[number];

/**
 * One investor (`/finance/investors/registry/$investorId`): profile, fund
 * totals, agreements, fund history, installments, profit sharing and the
 * portal account. Owner-only actions are hidden from finance (read + pay).
 */
export function InvestorDetailPage({ investorId }: { investorId: string }) {
	const { t } = useTranslation(['finance', 'common']);
	const labels = useInvestorLabels();
	const confirm = useConfirm();
	const actionError = useActionError();
	const queryClient = useQueryClient();
	const canRead = usePermission('investor.read');
	const canUpdate = usePermission('investor.update');
	const canArchive = usePermission('investor.archive');
	const [editing, setEditing] = useState(false);
	const [deactivating, setDeactivating] = useState(false);
	const query = useQuery({ ...investorQueryOptions(investorId), enabled: canRead });
	const invalidate = () => void queryClient.invalidateQueries({ queryKey: INVESTOR_KEY });

	const deactivate = useMutation({
		mutationFn: (reason: string) => deactivateInvestor(investorId, reason),
		onSuccess: () => {
			toast.success(t('finance:investor.detail.deactivated'));
			setDeactivating(false);
			invalidate();
		},
		onError: (cause) => toast.error(actionError(cause)),
	});
	const activate = useMutation({
		mutationFn: () => activateInvestor(investorId),
		onSuccess: () => {
			toast.success(t('finance:investor.detail.activated'));
			invalidate();
		},
		onError: (cause) => toast.error(actionError(cause)),
	});

	if (!canRead) return <EmptyState icon={UserRound} title={t('finance:investor.registry.title')} bordered />;
	if (query.isPending) return <PageSkeleton />;
	if (query.isError) return <ErrorState error={query.error} bordered />;
	const investor = query.data;
	const active = investor.status === 'active';
	const nextStepKey = investorNextStepKey(investor);
	const tabLabel: Record<TTab, string> = {
		profile: t('finance:investor.detail.tabProfile'),
		agreements: t('finance:investor.detail.tabAgreements'),
		funds: t('finance:investor.detail.tabFunds'),
		installments: t('finance:investor.detail.tabInstallments'),
		profit: t('finance:investor.detail.tabProfit'),
		portal: t('finance:investor.detail.tabPortal'),
	};

	return (
		<div className='space-y-4'>
			<Link to='/finance/investors/registry' className='inline-flex items-center gap-1 text-muted-foreground text-sm hover:text-foreground'>
				<ArrowLeft className='size-4' />
				{t('finance:investor.detail.back')}
			</Link>
			<div className='flex flex-wrap items-start justify-between gap-4'>
				<div className='space-y-1'>
					<h1 className='text-xl font-semibold'>
						{investor.name} <span className='font-mono text-muted-foreground text-sm'>{investor.code}</span>
					</h1>
					<p className='flex flex-wrap items-center gap-2 text-sm'>
						<StatusBadge value={investor.status} label={labels.investorStatus(investor.status)} />
						{nextStepKey ? <span className='text-muted-foreground'>{t(`finance:${nextStepKey}`)}</span> : null}
					</p>
				</div>
				<div className='flex flex-wrap gap-2'>
					{canUpdate ? (
						<Button size='sm' variant='outline' onClick={() => setEditing(true)}>
							<Pencil className='size-4' data-icon='inline-start' />
							{t('common:action.edit')}
						</Button>
					) : null}
					{canArchive && active ? (
						<Button size='sm' variant='outline' onClick={() => setDeactivating(true)}>
							<PowerOff className='size-4' data-icon='inline-start' />
							{t('finance:investor.detail.deactivate')}
						</Button>
					) : null}
					{canArchive && !active ? (
						<Button
							size='sm'
							variant='outline'
							disabled={activate.isPending}
							onClick={async () => {
								if (await confirm({ title: t('finance:investor.detail.activateConfirm'), description: t('finance:investor.detail.activateEffect') })) {
									activate.mutate();
								}
							}}
						>
							<Power className='size-4' data-icon='inline-start' />
							{t('finance:investor.detail.activate')}
						</Button>
					) : null}
				</div>
			</div>

			<div className='grid gap-3 sm:grid-cols-3'>
				<FigureCard label={t('finance:investor.registry.capital')} hint={t('finance:investor.registry.capitalHint')} value={formatIdr(investor.capitalBalance)} />
				<FigureCard label={t('finance:investor.registry.loan')} hint={t('finance:investor.registry.loanHint')} value={formatIdr(investor.loanOutstanding)} />
				<FigureCard
					label={t('finance:investor.registry.projectFund')}
					hint={t('finance:investor.registry.projectFundHint')}
					value={formatIdr(investor.projectFundActive)}
				/>
			</div>

			<Tabs defaultValue='profile'>
				<TabsList className='flex-wrap'>
					{TABS.map((tab) => (
						<TabsTrigger key={tab} value={tab}>
							{tabLabel[tab]}
						</TabsTrigger>
					))}
				</TabsList>
				<TabsContent value='profile' className='pt-3'>
					<ProfileTab investor={investor} />
				</TabsContent>
				<TabsContent value='agreements' className='pt-3'>
					<InvestorAgreementsTab investorId={investor.id} investorActive={active} />
				</TabsContent>
				<TabsContent value='funds' className='pt-3'>
					<InvestorFundsTab investorId={investor.id} investorActive={active} />
				</TabsContent>
				<TabsContent value='installments' className='pt-3'>
					<InvestorInstallmentsTab investorId={investor.id} />
				</TabsContent>
				<TabsContent value='profit' className='pt-3'>
					<InvestorProfitTab investorId={investor.id} />
				</TabsContent>
				<TabsContent value='portal' className='pt-3'>
					<PortalTab investor={investor} />
				</TabsContent>
			</Tabs>

			{editing ? (
				<InvestorFormDialog
					investor={investor}
					onClose={() => setEditing(false)}
					onUpdate={async (input) => {
						await updateInvestor(investor.id, input);
						toast.success(t('finance:investor.form.updated', { code: investor.code }));
						invalidate();
						setEditing(false);
					}}
				/>
			) : null}
			{deactivating ? (
				<ReasonDialog
					title={t('finance:investor.detail.deactivateTitle', { name: investor.name })}
					description={t('finance:investor.detail.deactivateEffect')}
					confirmLabel={t('finance:investor.detail.deactivate')}
					hint={t('finance:investor.common.reasonHint')}
					minLength={3}
					submitting={deactivate.isPending}
					onConfirm={(reason) => deactivate.mutate(reason)}
					onClose={() => setDeactivating(false)}
				/>
			) : null}
		</div>
	);
}

function FigureCard({ label, hint, value }: { label: string; hint: string; value: string }) {
	return (
		<Card size='sm'>
			<CardHeader>
				<CardDescription title={hint}>{label}</CardDescription>
				<CardTitle className='tabular-nums'>{value}</CardTitle>
			</CardHeader>
		</Card>
	);
}

function ProfileTab({ investor }: { investor: TInvestorDetail }) {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const none = t('finance:common.none');
	return (
		<Card>
			<CardContent className='grid gap-4 sm:grid-cols-2 lg:grid-cols-3'>
				<Fact label={t('finance:investor.form.email')} value={investor.email} />
				<Fact label={t('finance:investor.form.phone')} value={investor.phone ?? none} />
				<Fact label={t('finance:investor.form.taxId')} value={investor.taxId ?? none} />
				<Fact label={t('finance:investor.form.address')} value={investor.address ?? none} />
				<Fact label={t('finance:investor.form.bankName')} value={investor.bankName ?? none} />
				<Fact label={t('finance:investor.form.bankAccountNumber')} value={investor.bankAccountNumber ?? none} />
				<Fact label={t('finance:investor.form.bankAccountHolder')} value={investor.bankAccountHolder ?? none} />
				<Fact label={t('finance:investor.form.notes')} value={investor.notes ?? none} />
				<Fact label={t('finance:investor.detail.createdAt')} value={formatDateTime(investor.createdAt, i18n.language)} />
			</CardContent>
		</Card>
	);
}

/** The investor's lines in every approved or paid period (newest first, `GET /investors/profit-sharing/lines`). */
function InvestorProfitTab({ investorId }: { investorId: string }) {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const labels = useInvestorLabels();
	const canRead = usePermission('profit_distribution.read');
	const query = useQuery({ ...profitShareLinesQueryOptions({ investorId, page: 1, limit: 100 }), enabled: canRead });

	if (query.isError) return <ErrorState error={query.error} />;
	const lines = (query.data?.data ?? [])
		.filter((line) => line.periodStatus === 'approved' || line.periodStatus === 'paid')
		.map((line) => ({ period: { id: line.periodId, code: line.periodCode, periodStart: line.periodStart, periodEnd: line.periodEnd }, line }));
	const loading = canRead && query.isPending;
	if (loading) return <SectionSkeleton lines={5} />;
	if (!loading && lines.length === 0) {
		return <EmptyState size='sm' title={t('finance:investor.profitTab.empty')} description={t('finance:investor.profitTab.emptyHint')} />;
	}
	const columns: ColumnDef<DataTableFeatures, (typeof lines)[number], CellData>[] = [
		{
			id: 'period',
			header: t('finance:investor.periods.period'),
			cell: ({ row }) => (
				<>
					<Link to='/finance/investors/profit-sharing/$periodId' params={{ periodId: row.original.period.id }} className='hover:underline'>
						{row.original.period.code}
					</Link>
					<span className='block text-muted-foreground text-xs'>
						{formatBusinessDate(row.original.period.periodStart, i18n.language)} –{' '}
						{formatBusinessDate(row.original.period.periodEnd, i18n.language)}
					</span>
				</>
			),
		},
		{
			id: 'averageCapital',
			header: t('finance:investor.period.averageCapital'),
			meta: { align: 'right', cellClassName: 'tabular-nums' },
			cell: ({ row }) => formatIdr(row.original.line.averageCapital),
		},
		{
			id: 'share',
			header: t('finance:investor.period.share'),
			meta: { align: 'right', cellClassName: 'tabular-nums' },
			cell: ({ row }) => formatIdr(row.original.line.shareAmount),
		},
		{
			id: 'deferredIn',
			header: t('finance:investor.period.deferredIn'),
			meta: { align: 'right', cellClassName: 'tabular-nums' },
			cell: ({ row }) => formatIdr(row.original.line.deferredIn),
		},
		{
			id: 'deferredOut',
			header: t('finance:investor.period.deferredOut'),
			meta: { align: 'right', cellClassName: 'tabular-nums' },
			cell: ({ row }) => formatIdr(row.original.line.deferredOut),
		},
		{
			id: 'payable',
			header: t('finance:investor.period.payable'),
			meta: { align: 'right', cellClassName: 'tabular-nums' },
			cell: ({ row }) => formatIdr(row.original.line.payableAmount),
		},
		{
			id: 'status',
			header: t('finance:common.status'),
			cell: ({ row }) => <StatusBadge value={row.original.line.status} label={labels.lineStatus(row.original.line.status)} />,
		},
	];
	return <DataTable columns={columns} data={lines} getRowId={(row) => row.line.id} />;
}

/** Portal account: invitation status, send/resend, cancel (IV-11, G19). */
function PortalTab({ investor }: { investor: TInvestorDetail }) {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const labels = useInvestorLabels();
	const confirm = useConfirm();
	const actionError = useActionError();
	const queryClient = useQueryClient();
	const canUpdate = usePermission('investor.update');
	const invitation = investor.invitation;
	const pending = invitation?.status === 'pending';
	const send = useMutation({
		mutationFn: () => sendInvestorInvitation(investor.id),
		onSuccess: () => {
			toast.success(t('finance:investor.portalTab.sent', { email: investor.email }));
			void queryClient.invalidateQueries({ queryKey: INVESTOR_KEY });
		},
		onError: (cause) => toast.error(actionError(cause)),
	});
	const cancel = useMutation({
		mutationFn: () => cancelInvestorInvitation(investor.id),
		onSuccess: () => {
			toast.success(t('finance:investor.portalTab.cancelled'));
			void queryClient.invalidateQueries({ queryKey: INVESTOR_KEY });
		},
		onError: (cause) => toast.error(actionError(cause)),
	});

	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('finance:investor.portalTab.title')}</CardTitle>
				<CardDescription>{t('finance:investor.portalTab.description')}</CardDescription>
			</CardHeader>
			<CardContent className='space-y-4'>
				<div className='grid gap-4 sm:grid-cols-3'>
					<Fact
						label={t('finance:investor.registry.portal')}
						value={<StatusBadge value={investor.portalStatus} label={labels.portal(investor.portalStatus)} hint={labels.portalHint(investor.portalStatus)} />}
					/>
					<Fact
						label={t('finance:investor.portalTab.invitation')}
						value={
							invitation
								? labels.invitationStatus(invitation.status)
								: // A login linked without an open invitation row (seeded, or claimed
									// long ago) is not "not sent" (ERP-0256).
									investor.portalStatus === 'active'
									? t('finance:investor.portalTab.noInvitationNeeded')
									: t('finance:investor.portalTab.noInvitation')
						}
					/>
					<Fact
						label={t('finance:investor.portalTab.expiresAt')}
						value={invitation ? formatDateTime(invitation.expiresAt, i18n.language) : t('finance:common.none')}
					/>
				</div>
				{invitation?.deliveryFailed ? <p className='text-destructive text-sm'>{t('finance:investor.portalTab.deliveryFailed')}</p> : null}
				{investor.portalStatus === 'active' ? (
					<p className='text-muted-foreground text-sm'>{t('finance:investor.portalTab.activeHint')}</p>
				) : canUpdate && investor.status === 'active' ? (
					<div className='flex flex-wrap gap-2'>
						<Button
							size='sm'
							disabled={send.isPending}
							onClick={async () => {
								if (
									await confirm({
										title: pending ? t('finance:investor.portalTab.resendConfirm') : t('finance:investor.portalTab.sendConfirm'),
										description: t('finance:investor.portalTab.sendEffect', { email: investor.email }),
									})
								) {
									send.mutate();
								}
							}}
						>
							<Mail className='size-4' data-icon='inline-start' />
							{pending ? t('finance:investor.portalTab.resend') : t('finance:investor.portalTab.send')}
						</Button>
						{pending ? (
							<Button
								size='sm'
								variant='outline'
								disabled={cancel.isPending}
								onClick={async () => {
									if (await confirm({ title: t('finance:investor.portalTab.cancelConfirm'), description: t('finance:investor.portalTab.cancelEffect'), destructive: true })) {
										cancel.mutate();
									}
								}}
							>
								<MailX className='size-4' data-icon='inline-start' />
								{t('finance:investor.portalTab.cancel')}
							</Button>
						) : null}
					</div>
				) : null}
			</CardContent>
		</Card>
	);
}
