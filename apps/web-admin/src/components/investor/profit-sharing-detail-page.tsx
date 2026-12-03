import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Ban, CircleCheck, Megaphone, PieChart, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@ims-erp/ui/components/table';
import { useConfirm } from '@/components/confirm-dialog';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { ReasonDialog } from '@/components/finance/reason-dialog';
import { PageSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';
import { formatBusinessDate, formatDateTime, formatIdr } from '@/lib/format';
import {
	approvePeriod,
	cancelPeriod,
	formatBps,
	INVESTOR_KEY,
	periodQueryOptions,
	publishPeriod,
	recalculatePeriod,
	type TProfitSharingPeriodDetail,
} from '@/lib/investor-api';
import { usePermission } from '@/lib/use-permission';

import { InvestorPayDialog, type TPayTarget } from './investor-pay-dialog';
import { HintHeader, StatusBadge, useActionError, useInvestorLabels } from './investor-shared';

/** One line of the breakdown: label, sign, amount and what it means. */
type TStep = { key: string; label: string; hint: string; amount: number; sign?: '+' | '−'; total?: boolean; info?: boolean };

/**
 * The calculation steps of a period in order (G6–G12), as the breakdown
 * table shows them. Pure, for the test and for the page.
 */
export function breakdownSteps(
	period: TProfitSharingPeriodDetail,
	t: (key: string, options?: Record<string, string>) => string,
	language: string,
): TStep[] {
	// Q29: the project-fund share is already inside the profit after tax (its
	// 5-1600 accrual), so it is shown for information and never subtracted.
	const base = period.profitAfterTax - period.lossCarriedIn;
	return [
		{ key: 'pbt', label: t('finance:investor.period.profitBeforeTax'), hint: t('finance:investor.period.profitBeforeTaxHint'), amount: period.profitBeforeTax },
		{ key: 'tax', label: t('finance:investor.period.incomeTax'), hint: t('finance:investor.period.incomeTaxHint'), amount: period.incomeTax, sign: '−' },
		{ key: 'pat', label: t('finance:investor.period.profitAfterTax'), hint: t('finance:investor.period.profitAfterTaxHint'), amount: period.profitAfterTax, total: true },
		{ key: 'project', label: t('finance:investor.period.projectShare'), hint: t('finance:investor.period.projectShareHint'), amount: period.projectFundShare, info: true },
		{ key: 'lossIn', label: t('finance:investor.period.lossIn'), hint: t('finance:investor.period.lossInHint'), amount: period.lossCarriedIn, sign: '−' },
		{ key: 'base', label: t('finance:investor.period.base'), hint: t('finance:investor.period.baseHint'), amount: base, total: true },
		{
			key: 'reserve',
			label: t('finance:investor.period.reserve', { rate: formatBps(period.reserveBps, language) }),
			hint: t('finance:investor.period.reserveHint'),
			amount: period.reserveAmount,
			sign: '−',
		},
		{ key: 'distributable', label: t('finance:investor.period.distributable'), hint: t('finance:investor.period.distributableHint'), amount: period.distributableAmount, total: true },
		{
			key: 'pool',
			label: t('finance:investor.period.poolRate', { rate: formatBps(period.investorShareBps, language) }),
			hint: t('finance:investor.period.poolHint'),
			amount: period.investorPoolAmount,
			total: true,
		},
		{ key: 'deferredIn', label: t('finance:investor.period.deferredIn'), hint: t('finance:investor.period.deferredInHint'), amount: period.deferredCarriedIn, sign: '+' },
		{ key: 'cash', label: t('finance:investor.period.cashBalance'), hint: t('finance:investor.period.cashBalanceHint'), amount: period.cashBalance, info: true },
		{ key: 'minCash', label: t('finance:investor.period.minCash'), hint: t('finance:investor.period.minCashHint'), amount: period.minCashBalance, info: true },
		{ key: 'cashCap', label: t('finance:investor.period.cashCap'), hint: t('finance:investor.period.cashCapHint'), amount: period.cashCapAmount, sign: '−' },
		{ key: 'payable', label: t('finance:investor.period.payable'), hint: t('finance:investor.period.payableHint'), amount: period.payableAmount, total: true },
		{ key: 'lossOut', label: t('finance:investor.period.lossOut'), hint: t('finance:investor.period.lossOutHint'), amount: period.lossCarriedOut, info: true },
	];
}

/** One profit-sharing period (`/finance/investors/profit-sharing/$periodId`). */
export function ProfitSharingDetailPage({ periodId }: { periodId: string }) {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const labels = useInvestorLabels();
	const confirm = useConfirm();
	const actionError = useActionError();
	const queryClient = useQueryClient();
	const canRead = usePermission('profit_distribution.read');
	const canCalculate = usePermission('profit_distribution.calculate');
	const canApprove = usePermission('profit_distribution.approve');
	const canPay = usePermission('profit_distribution.pay');
	const [cancelling, setCancelling] = useState(false);
	const [paying, setPaying] = useState<TPayTarget | null>(null);
	const query = useQuery({ ...periodQueryOptions(periodId), enabled: canRead });
	const invalidate = () => void queryClient.invalidateQueries({ queryKey: INVESTOR_KEY });
	const action = (run: () => Promise<unknown>, done: string) =>
		({
			mutationFn: run,
			onSuccess: () => {
				toast.success(done);
				invalidate();
			},
			onError: (cause: unknown) => toast.error(actionError(cause)),
		}) as const;
	const code = query.data?.code ?? '';
	const recalculate = useMutation(action(() => recalculatePeriod(periodId), t('finance:investor.period.recalculated', { code })));
	const approve = useMutation(action(() => approvePeriod(periodId), t('finance:investor.period.approved', { code })));
	const publish = useMutation(action(() => publishPeriod(periodId), t('finance:investor.period.publishedToast', { code })));
	const cancel = useMutation({
		mutationFn: (reason: string) => cancelPeriod(periodId, reason),
		onSuccess: () => {
			toast.success(t('finance:investor.period.cancelled', { code }));
			setCancelling(false);
			invalidate();
		},
		onError: (cause) => toast.error(actionError(cause)),
	});

	if (!canRead) return <EmptyState icon={PieChart} title={t('finance:investor.periods.title')} bordered />;
	if (query.isPending) return <PageSkeleton />;
	if (query.isError) return <ErrorState error={query.error} bordered />;
	const period = query.data;
	const language = i18n.language;
	const busy = recalculate.isPending || approve.isPending || publish.isPending;
	const anyPaid = period.lines.some((line) => line.status === 'paid');
	const steps = breakdownSteps(period, t as unknown as (key: string, options?: Record<string, string>) => string, language);
	const sum = (key: 'averageCapital' | 'shareAmount' | 'deferredIn' | 'deferredOut' | 'payableAmount') =>
		period.lines.reduce((total, line) => total + line[key], 0);

	return (
		<div className='space-y-4'>
			<Link to='/finance/investors/profit-sharing' className='inline-flex items-center gap-1 text-muted-foreground text-sm hover:text-foreground'>
				<ArrowLeft className='size-4' />
				{t('finance:investor.period.back')}
			</Link>
			<div className='flex flex-wrap items-start justify-between gap-4'>
				<div className='space-y-1'>
					<h1 className='text-xl font-semibold'>
						{t('finance:investor.period.title', {
							from: formatBusinessDate(period.periodStart, language),
							to: formatBusinessDate(period.periodEnd, language),
						})}{' '}
						<span className='font-mono text-muted-foreground text-sm'>{period.code}</span>
					</h1>
					<p className='flex flex-wrap items-center gap-2 text-sm'>
						<StatusBadge value={period.status} label={labels.periodStatus(period.status)} hint={labels.periodStatusHint(period.status)} />
						{period.publishedAt ? <StatusBadge value='published' label={t('finance:investor.period.published')} /> : null}
						<span className='text-muted-foreground'>{period.status === 'approved' && period.publishedAt ? t('finance:investor.period.approvedPublishedHint') : labels.periodStatusHint(period.status)}</span>
					</p>
					{period.cancelReason ? <p className='text-destructive text-sm'>{t('finance:investor.period.cancelReason', { reason: period.cancelReason })}</p> : null}
				</div>
				<div className='flex flex-wrap gap-2'>
					{canCalculate && period.status === 'draft' ? (
						<Button size='sm' variant='outline' disabled={busy} onClick={() => recalculate.mutate()}>
							<RefreshCw className='size-4' data-icon='inline-start' />
							{t('finance:investor.period.recalculate')}
						</Button>
					) : null}
					{canApprove && period.status === 'draft' ? (
						<Button
							size='sm'
							disabled={busy}
							onClick={async () => {
								if (
									await confirm({
										title: t('finance:investor.period.approveConfirm', { code: period.code }),
										description: t('finance:investor.period.approveEffect', { amount: formatIdr(period.payableAmount) }),
									})
								) {
									approve.mutate();
								}
							}}
						>
							<CircleCheck className='size-4' data-icon='inline-start' />
							{t('finance:investor.period.approve')}
						</Button>
					) : null}
					{canApprove && (period.status === 'approved' || period.status === 'paid') && !period.publishedAt ? (
						<Button
							size='sm'
							disabled={busy}
							onClick={async () => {
								if (await confirm({ title: t('finance:investor.period.publishConfirm', { code: period.code }), description: t('finance:investor.period.publishEffect') })) {
									publish.mutate();
								}
							}}
						>
							<Megaphone className='size-4' data-icon='inline-start' />
							{t('finance:investor.period.publish')}
						</Button>
					) : null}
					{canApprove && (period.status === 'draft' || (period.status === 'approved' && !anyPaid)) ? (
						<Button size='sm' variant='outline' disabled={busy} onClick={() => setCancelling(true)}>
							<Ban className='size-4' data-icon='inline-start' />
							{t('finance:investor.period.cancel')}
						</Button>
					) : null}
				</div>
			</div>

			<Card>
				<CardHeader>
					<CardTitle>{t('finance:investor.period.breakdown')}</CardTitle>
					<CardDescription>
						{t('finance:investor.period.breakdownHint', {
							frequency: labels.frequency(period.frequency),
							date: period.calculatedAt ? formatDateTime(period.calculatedAt, language) : '—',
						})}
					</CardDescription>
				</CardHeader>
				<CardContent>
					<Table>
						<TableBody>
							{steps.map((step) => (
								<TableRow key={step.key} className={step.total ? 'font-medium' : step.info ? 'text-muted-foreground' : undefined}>
									<TableCell>
										<HintHeader label={step.label} hint={step.hint} />
									</TableCell>
									<TableCell className='w-8 text-center'>{step.sign ?? ''}</TableCell>
									<TableCell className='text-right tabular-nums'>{formatIdr(step.amount)}</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle>{t('finance:investor.period.lines')}</CardTitle>
					<CardDescription>{t('finance:investor.period.linesHint', { total: formatIdr(period.totalAverageCapital) })}</CardDescription>
				</CardHeader>
				<CardContent>
					{period.lines.length === 0 ? (
						<EmptyState size='sm' title={t('finance:investor.period.linesEmpty')} />
					) : (
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>{t('finance:investor.common.investor')}</TableHead>
									<TableHead className='text-right'>
										<HintHeader label={t('finance:investor.period.averageCapital')} hint={t('finance:investor.period.averageCapitalHint')} />
									</TableHead>
									<TableHead className='text-right'>{t('finance:investor.period.share')}</TableHead>
									<TableHead className='text-right'>{t('finance:investor.period.deferredIn')}</TableHead>
									<TableHead className='text-right'>
										<HintHeader label={t('finance:investor.period.deferredOut')} hint={t('finance:investor.period.deferredOutHint')} />
									</TableHead>
									<TableHead className='text-right'>{t('finance:investor.period.payable')}</TableHead>
									<TableHead>{t('finance:common.status')}</TableHead>
									<TableHead className='sr-only'>{t('finance:common.actions')}</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{period.lines.map((line) => (
									<TableRow key={line.id}>
										<TableCell>
											<Link to='/finance/investors/registry/$investorId' params={{ investorId: line.investorId }} className='hover:underline'>
												{line.investorCode} · {line.investorName}
											</Link>
										</TableCell>
										<TableCell className='text-right tabular-nums'>{formatIdr(line.averageCapital)}</TableCell>
										<TableCell className='text-right tabular-nums'>{formatIdr(line.shareAmount)}</TableCell>
										<TableCell className='text-right tabular-nums'>{formatIdr(line.deferredIn)}</TableCell>
										<TableCell className='text-right tabular-nums'>{formatIdr(line.deferredOut)}</TableCell>
										<TableCell className='text-right tabular-nums'>{formatIdr(line.payableAmount)}</TableCell>
										<TableCell>
											<StatusBadge
												value={line.status}
												label={labels.lineStatus(line.status)}
												hint={line.paidOn ? t('finance:investor.installments.paidOn', { date: formatBusinessDate(line.paidOn, language) }) : undefined}
											/>
										</TableCell>
										<TableCell className='text-right'>
											{canPay && period.status !== 'draft' && period.status !== 'cancelled' && line.status === 'pending' ? (
												<Button
													size='sm'
													onClick={() =>
														setPaying({
															kind: 'profit_share',
															id: line.id,
															code: period.code,
															investorName: line.investorName,
															amount: line.payableAmount,
														})
													}
												>
													{t('finance:investor.pay.button')}
												</Button>
											) : null}
										</TableCell>
									</TableRow>
								))}
							</TableBody>
							<TableFooter>
								<TableRow>
									<TableCell>{t('finance:investor.installments.sum')}</TableCell>
									<TableCell className='text-right tabular-nums'>{formatIdr(sum('averageCapital'))}</TableCell>
									<TableCell className='text-right tabular-nums'>{formatIdr(sum('shareAmount'))}</TableCell>
									<TableCell className='text-right tabular-nums'>{formatIdr(sum('deferredIn'))}</TableCell>
									<TableCell className='text-right tabular-nums'>{formatIdr(sum('deferredOut'))}</TableCell>
									<TableCell className='text-right tabular-nums'>{formatIdr(sum('payableAmount'))}</TableCell>
									<TableCell colSpan={2} />
								</TableRow>
							</TableFooter>
						</Table>
					)}
				</CardContent>
			</Card>

			{period.settlements.length > 0 ? (
				<Card>
					<CardHeader>
						<CardTitle>{t('finance:investor.period.settlements')}</CardTitle>
						<CardDescription>{t('finance:investor.period.settlementsHint')}</CardDescription>
					</CardHeader>
					<CardContent>
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>{t('finance:common.code')}</TableHead>
									<TableHead>{t('finance:investor.projectFund.project')}</TableHead>
									<TableHead>{t('finance:investor.common.investor')}</TableHead>
									<TableHead className='text-right'>{t('finance:investor.projectFunds.shareAmount')}</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{period.settlements.map((settlement) => (
									<TableRow key={settlement.id}>
										<TableCell className='font-mono text-xs'>{settlement.code}</TableCell>
										<TableCell>{settlement.projectCode ? `${settlement.projectCode} — ${settlement.projectTitle ?? ''}` : '—'}</TableCell>
										<TableCell>{settlement.investorName}</TableCell>
										<TableCell className='text-right tabular-nums'>{formatIdr(settlement.shareAmount)}</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					</CardContent>
				</Card>
			) : null}

			{cancelling ? (
				<ReasonDialog
					title={t('finance:investor.period.cancelTitle', { code: period.code })}
					description={period.status === 'approved' ? t('finance:investor.period.cancelApprovedEffect') : undefined}
					confirmLabel={t('finance:investor.period.cancel')}
					hint={t('finance:investor.common.reasonHint')}
					minLength={3}
					submitting={cancel.isPending}
					onConfirm={(reason) => cancel.mutate(reason)}
					onClose={() => setCancelling(false)}
				/>
			) : null}
			{paying ? <InvestorPayDialog target={paying} onClose={() => setPaying(null)} /> : null}
		</div>
	);
}
