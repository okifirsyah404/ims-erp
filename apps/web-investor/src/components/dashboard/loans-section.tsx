import { useTranslation } from 'react-i18next';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@ims-erp/ui/components/table';
import { EmptyState } from '@/components/empty-state';
import { StatusBadge } from '@/components/status-badge';
import type { TStatusTone } from '@/lib/status-tone';
import { formatAmount, formatBps, formatBusinessDate } from '@/lib/format';
import { installmentBadge, type TInstallmentBadge } from '@/lib/dashboard';
import type { TLoanEntry } from '@/lib/portal-api';
import { SectionCard } from './section-card';

const BADGE_TONE: Record<TInstallmentBadge, TStatusTone> = {
	paid: 'success',
	due: 'warning',
	overdue: 'danger',
	cancelled: 'muted',
};

function LoanCard({ entry }: { entry: TLoanEntry }) {
	const { t, i18n } = useTranslation(['investor', 'common']);
	const { agreement, installments } = entry;
	const returnLabel =
		agreement.returnType === 'percent_per_year'
			? t('loans.returnRate', { percent: formatBps(agreement.returnRateBps, i18n.language) })
			: t('loans.returnFixed', { amount: formatAmount(agreement.returnAmount) });

	return (
		<div className='flex flex-col gap-3 rounded-lg border p-3'>
			<div className='flex flex-wrap items-start justify-between gap-2'>
				<div>
					<p className='font-medium'>{agreement.code}</p>
					<p className='text-xs text-muted-foreground'>
						{returnLabel} · {t('loans.installmentCount', { count: agreement.installmentCount })}
					</p>
				</div>
				<StatusBadge tone={agreement.status === 'active' ? 'info' : 'muted'}>
					{t(`investor:agreementStatus.${agreement.status}`)}
				</StatusBadge>
			</div>
			<dl className='grid grid-cols-2 gap-2 text-sm'>
				<div>
					<dt className='text-xs text-muted-foreground'>{t('loans.principal')}</dt>
					<dd className='font-semibold tabular-nums'>{formatAmount(agreement.principalAmount)}</dd>
				</div>
				<div>
					<dt className='text-xs text-muted-foreground'>{t('loans.outstanding')}</dt>
					<dd className='font-semibold tabular-nums'>{formatAmount(agreement.outstanding)}</dd>
				</div>
			</dl>
			<div className='overflow-x-auto'>
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead className='w-12'>{t('loans.sequence')}</TableHead>
							<TableHead>{t('loans.dueDate')}</TableHead>
							<TableHead className='text-right'>{t('loans.principal')}</TableHead>
							<TableHead className='text-right'>{t('loans.return')}</TableHead>
							<TableHead className='text-right'>{t('loans.total')}</TableHead>
							<TableHead>{t('fund.state')}</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{installments.map((installment) => {
							const badge = installmentBadge(installment);
							return (
								<TableRow key={installment.sequence}>
									<TableCell>{installment.sequence}</TableCell>
									<TableCell>{formatBusinessDate(installment.dueDate, i18n.language)}</TableCell>
									<TableCell className='text-right tabular-nums'>{formatAmount(installment.principalAmount)}</TableCell>
									<TableCell className='text-right tabular-nums'>{formatAmount(installment.returnAmount)}</TableCell>
									<TableCell className='text-right font-medium tabular-nums'>{formatAmount(installment.totalAmount)}</TableCell>
									<TableCell>
										<StatusBadge tone={BADGE_TONE[badge]}>{t(`investor:installment.${badge}`)}</StatusBadge>
										{installment.paidOn ? (
											<span className='ml-2 text-xs text-muted-foreground'>
												{formatBusinessDate(installment.paidOn, i18n.language)}
											</span>
										) : null}
									</TableCell>
								</TableRow>
							);
						})}
					</TableBody>
				</Table>
			</div>
		</div>
	);
}

/** Loans with their installment schedules (paid / due / overdue). */
export function LoansSection({ loans }: { loans: TLoanEntry[] }) {
	const { t } = useTranslation(['investor', 'common']);
	return (
		<SectionCard title={t('loans.title')} description={t('loans.description')}>
			{loans.length === 0 ? (
				<EmptyState size='sm' title={t('loans.empty')} />
			) : (
				<div className='flex flex-col gap-3'>
					{loans.map((entry) => (
						<LoanCard key={entry.agreement.id} entry={entry} />
					))}
				</div>
			)}
		</SectionCard>
	);
}
