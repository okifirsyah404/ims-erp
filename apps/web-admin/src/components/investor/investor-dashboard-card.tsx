import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { QueryBody, Widget } from '@/components/dashboard/dashboard-shared';
import { formatIdr } from '@/lib/format';
import { investorSummaryQueryOptions } from '@/lib/investor-api';
import { usePermission } from '@/lib/use-permission';

/** One figure with its definition (i) and, when it has one, a link to the list behind it (RF-33). */
function Line({ label, hint, value, to, alert }: { label: string; hint: string; value: string; to?: string; alert?: boolean }) {
	return (
		<div className='flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5'>
			<span className='inline-flex min-w-0 items-center gap-1 text-sm text-muted-foreground' title={hint}>
				{label}
				<Info className='size-3.5' aria-label={hint} />
			</span>
			{to ? (
				<Link to={to} className='ml-auto text-sm font-medium tabular-nums hover:underline'>
					{alert ? <Badge variant='destructive'>{value}</Badge> : value}
				</Link>
			) : (
				<span className='ml-auto text-sm font-medium tabular-nums'>{value}</span>
			)}
		</div>
	);
}

/**
 * Owner dashboard card (decision 17, RD): money per fund kind, requests
 * waiting for a decision and installments due, from `GET /investors/summary`.
 * Rendered only for callers holding `investor.read`.
 */
export function InvestorDashboardCard({ organizationId }: { organizationId: string }) {
	const { t } = useTranslation(['finance']);
	const query = useQuery({ ...investorSummaryQueryOptions(), enabled: organizationId !== '' });
	// M11-5-F4: finance sees the count but cannot open the owner's request queue.
	const canDecideRequests = usePermission('capital_deposit.verify');
	const data = query.data;
	return (
		<Widget
			title={t('finance:investor.card.title')}
			description={t('finance:investor.card.description')}
			to='/finance/investors/registry'
			titleKeyLink='nav:item.investorList'
		>
			<QueryBody isPending={query.isPending} isError={query.isError} onRetry={() => void query.refetch()}>
				<Line label={t('finance:investor.card.capital')} hint={t('finance:investor.registry.capitalHint')} value={formatIdr(data?.capitalTotal ?? 0)} />
				<Line label={t('finance:investor.card.loan')} hint={t('finance:investor.registry.loanHint')} value={formatIdr(data?.loanOutstanding ?? 0)} />
				<Line
					label={t('finance:investor.card.projectFund')}
					hint={t('finance:investor.registry.projectFundHint')}
					value={formatIdr(data?.projectFundActive ?? 0)}
					to='/finance/investors/project-funds'
				/>
				<Line
					label={t('finance:investor.card.pendingRequests')}
					hint={t('finance:investor.card.pendingRequestsHint')}
					value={String(data?.pendingRequests ?? 0)}
					to={canDecideRequests ? '/finance/investors/requests' : undefined}
					alert={(data?.pendingRequests ?? 0) > 0}
				/>
				<Line
					label={t('finance:investor.card.installmentsDue')}
					hint={t('finance:investor.card.installmentsDueHint')}
					value={String(data?.installmentsDue7d ?? 0)}
					to='/finance/investors/payables'
				/>
				<Line
					label={t('finance:investor.card.installmentsOverdue')}
					hint={t('finance:investor.card.installmentsOverdueHint')}
					value={String(data?.installmentsOverdue ?? 0)}
					to='/finance/investors/payables'
					alert={(data?.installmentsOverdue ?? 0) > 0}
				/>
			</QueryBody>
		</Widget>
	);
}
