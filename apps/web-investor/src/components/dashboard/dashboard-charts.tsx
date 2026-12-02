import { useTranslation } from 'react-i18next';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import {
	ChartContainer,
	ChartLegend,
	ChartLegendContent,
	ChartTooltip,
	ChartTooltipContent,
	type ChartConfig,
} from '@ims-erp/ui/components/chart';
import { EmptyState } from '@/components/empty-state';
import { formatAmount, formatBusinessDate, rupiahToMinor, toRupiahNumber } from '@/lib/format';
import type { TPortalDashboard } from '@/lib/portal-api';

/**
 * Tooltip row: the chart carries whole rupiah numbers (axis friendly); the
 * label goes back through the money module so the text is the usual "Rp …".
 */
function MoneyTooltipRow({ label, value }: { label: React.ReactNode; value: unknown }) {
	return (
		<span className='flex w-full justify-between gap-4'>
			<span className='text-muted-foreground'>{label}</span>
			<span className='font-medium tabular-nums'>{formatAmount(rupiahToMinor(String(value)))}</span>
		</span>
	);
}

function ChartCard({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
	return (
		<Card className='min-w-0'>
			<CardHeader>
				<CardTitle>{title}</CardTitle>
				<CardDescription>{description}</CardDescription>
			</CardHeader>
			<CardContent>{children}</CardContent>
		</Card>
	);
}

/** Deposits and withdrawals per year against what came back (profit share, loan return, project share). */
function YearlyChart({ yearly }: { yearly: TPortalDashboard['yearly'] }) {
	const { t } = useTranslation('investor');
	const config = {
		deposits: { label: t('charts.deposits'), color: 'var(--chart-1)' },
		withdrawals: { label: t('charts.withdrawals'), color: 'var(--chart-2)' },
		profitShare: { label: t('charts.profitShare'), color: 'var(--chart-3)' },
		loanReturn: { label: t('charts.loanReturn'), color: 'var(--chart-4)' },
		projectShare: { label: t('charts.projectShare'), color: 'var(--chart-5)' },
	} satisfies ChartConfig;
	const data = yearly.map((row) => ({
		year: String(row.year),
		deposits: toRupiahNumber(row.deposits),
		withdrawals: toRupiahNumber(row.withdrawals),
		profitShare: toRupiahNumber(row.profitShare),
		loanReturn: toRupiahNumber(row.loanReturn),
		projectShare: toRupiahNumber(row.projectShare),
	}));

	return (
		<ChartCard title={t('charts.yearlyTitle')} description={t('charts.yearlyDescription')}>
			{data.length === 0 ? (
				<EmptyState size='sm' title={t('charts.empty')} />
			) : (
				<ChartContainer config={config} className='h-64 w-full'>
					<BarChart data={data} margin={{ left: 4, right: 4 }}>
						<CartesianGrid vertical={false} />
						<XAxis dataKey='year' tickLine={false} axisLine={false} tickMargin={8} />
						<ChartTooltip
							content={
								<ChartTooltipContent
									formatter={(value, name) => (
										<MoneyTooltipRow label={config[name as keyof typeof config]?.label ?? name} value={value} />
									)}
								/>
							}
						/>
						<ChartLegend content={<ChartLegendContent />} />
						<Bar dataKey='deposits' fill='var(--color-deposits)' radius={4} />
						<Bar dataKey='withdrawals' fill='var(--color-withdrawals)' radius={4} />
						<Bar dataKey='profitShare' stackId='return' fill='var(--color-profitShare)' />
						<Bar dataKey='loanReturn' stackId='return' fill='var(--color-loanReturn)' />
						<Bar dataKey='projectShare' stackId='return' fill='var(--color-projectShare)' radius={[4, 4, 0, 0]} />
					</BarChart>
				</ChartContainer>
			)}
		</ChartCard>
	);
}

function CumulativeChart({ cumulative }: { cumulative: TPortalDashboard['cumulative'] }) {
	const { t, i18n } = useTranslation('investor');
	const config = {
		cumulativeReturn: { label: t('charts.cumulativeReturn'), color: 'var(--chart-3)' },
	} satisfies ChartConfig;
	const data = cumulative.map((row) => ({
		label: formatBusinessDate(row.periodEnd, i18n.language),
		cumulativeReturn: toRupiahNumber(row.cumulativeReturn),
	}));

	return (
		<ChartCard title={t('charts.cumulativeTitle')} description={t('charts.cumulativeDescription')}>
			{data.length === 0 ? (
				<EmptyState size='sm' title={t('charts.empty')} />
			) : (
				<ChartContainer config={config} className='h-64 w-full'>
					<AreaChart data={data} margin={{ left: 12, right: 12 }}>
						<CartesianGrid vertical={false} />
						<XAxis dataKey='label' tickLine={false} axisLine={false} tickMargin={8} interval='preserveStartEnd' />
						<ChartTooltip
							content={
								<ChartTooltipContent
									formatter={(value) => <MoneyTooltipRow label={t('charts.cumulativeReturn')} value={value} />}
								/>
							}
						/>
						<Area
							dataKey='cumulativeReturn'
							type='monotone'
							stroke='var(--color-cumulativeReturn)'
							fill='var(--color-cumulativeReturn)'
							fillOpacity={0.2}
							strokeWidth={2}
							dot={data.length <= 1}
						/>
					</AreaChart>
				</ChartContainer>
			)}
		</ChartCard>
	);
}

function CompositionChart({ composition }: { composition: TPortalDashboard['composition'] }) {
	const { t } = useTranslation('investor');
	const config = {
		capital: { label: t('charts.capital'), color: 'var(--chart-1)' },
		loan: { label: t('charts.loan'), color: 'var(--chart-2)' },
		projectFund: { label: t('charts.projectFund'), color: 'var(--chart-4)' },
	} satisfies ChartConfig;
	const data = (['capital', 'loan', 'projectFund'] as const)
		.map((key) => ({ key, value: toRupiahNumber(composition[key]), fill: `var(--color-${key})` }))
		.filter((slice) => slice.value > 0);

	return (
		<ChartCard title={t('charts.compositionTitle')} description={t('charts.compositionDescription')}>
			{data.length === 0 ? (
				<EmptyState size='sm' title={t('charts.empty')} />
			) : (
				<ChartContainer config={config} className='mx-auto aspect-square h-64'>
					<PieChart>
						<ChartTooltip
							content={
								<ChartTooltipContent
									nameKey='key'
									formatter={(value, _name, item) => (
										<MoneyTooltipRow
											label={config[(item.payload as { key: keyof typeof config }).key].label}
											value={value}
										/>
									)}
								/>
							}
						/>
						<Pie data={data} dataKey='value' nameKey='key' innerRadius={56} strokeWidth={4}>
							{data.map((slice) => (
								<Cell key={slice.key} fill={slice.fill} />
							))}
						</Pie>
						<ChartLegend content={<ChartLegendContent nameKey='key' />} />
					</PieChart>
				</ChartContainer>
			)}
		</ChartCard>
	);
}

/** The three dashboard charts, built on the shared `@ims-erp/ui` chart component. */
export function DashboardCharts({ dashboard }: { dashboard: TPortalDashboard }) {
	return (
		<div className='grid gap-4 lg:grid-cols-2 xl:grid-cols-3'>
			<YearlyChart yearly={dashboard.yearly} />
			<CumulativeChart cumulative={dashboard.cumulative} />
			<CompositionChart composition={dashboard.composition} />
		</div>
	);
}
