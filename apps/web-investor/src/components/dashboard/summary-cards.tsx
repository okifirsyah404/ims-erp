import { cn } from 'cn';
import { Banknote, Briefcase, HandCoins, Landmark, PiggyBank, TrendingUp, Wallet, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardDescription, CardHeader } from '@ims-erp/ui/components/card';
import { formatAmount, formatPercent } from '@/lib/format';
import type { TPortalCards } from '@/lib/portal-api';

function SummaryCard({
	icon: Icon,
	title,
	children,
	footer,
}: {
	icon: LucideIcon;
	title: string;
	children: React.ReactNode;
	footer?: React.ReactNode;
}) {
	return (
		<Card className='h-full gap-3'>
			<CardHeader>
				<CardDescription className='flex items-center gap-2'>
					<span className='flex size-7 items-center justify-center rounded-md bg-muted text-foreground'>
						<Icon className='size-4' aria-hidden='true' />
					</span>
					{title}
				</CardDescription>
			</CardHeader>
			<CardContent className='flex flex-col gap-1'>
				<span className='text-xl font-semibold tracking-tight tabular-nums [overflow-wrap:anywhere]'>{children}</span>
				{footer ? <span className='text-xs text-muted-foreground'>{footer}</span> : null}
			</CardContent>
		</Card>
	);
}

/** The dashboard's headline figures (spec B3 `cards`). */
export function SummaryCards({ cards, year }: { cards: TPortalCards; year: number }) {
	const { t, i18n } = useTranslation('investor');
	const change = cards.changeVsLastYearPct;

	return (
		<div className='grid gap-4 sm:grid-cols-2 xl:grid-cols-4'>
			<SummaryCard icon={PiggyBank} title={t('cards.totalInvested')}>
				{formatAmount(cards.totalInvested)}
			</SummaryCard>
			<SummaryCard icon={Wallet} title={t('cards.capitalBalance')}>
				{formatAmount(cards.capitalBalance)}
			</SummaryCard>
			<SummaryCard icon={Landmark} title={t('cards.loanOutstanding')}>
				{formatAmount(cards.loanOutstanding)}
			</SummaryCard>
			<SummaryCard icon={Briefcase} title={t('cards.projectFundActive')}>
				{formatAmount(cards.projectFundActive)}
			</SummaryCard>
			<SummaryCard icon={HandCoins} title={t('cards.profitShareThisYear', { year })}>
				{formatAmount(cards.profitShareThisYear)}
			</SummaryCard>
			<SummaryCard icon={Banknote} title={t('cards.profitShareTotal')}>
				{formatAmount(cards.profitShareTotal)}
			</SummaryCard>
			<SummaryCard icon={TrendingUp} title={t('cards.returnPct')} footer={t('cards.returnHint')}>
				{formatPercent(cards.returnPct, i18n.language)}
			</SummaryCard>
			<SummaryCard icon={TrendingUp} title={t('cards.changeVsLastYear')}>
				{change === null ? (
					<span className='text-base font-normal text-muted-foreground'>{t('cards.noBase')}</span>
				) : (
					<span
						className={cn(
							change >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-destructive',
						)}
					>
						{formatPercent(change, i18n.language, true)}
					</span>
				)}
			</SummaryCard>
		</div>
	);
}
