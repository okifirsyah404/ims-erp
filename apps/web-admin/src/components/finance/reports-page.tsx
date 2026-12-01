import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import {
	Card,
	CardAction,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from '@ims-erp/ui/components/card';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Field } from '@ims-erp/ui/components/field';
import { FileSpreadsheet, FileText, Download } from 'lucide-react';
import { useState } from 'react';
import { FieldLabel } from '@/components/form/field-label';
import { EmptyState } from '@/components/empty-state';
import {
	balanceSheetQueryOptions,
	cashFlowQueryOptions,
	profitAndLossQueryOptions,
} from '@/lib/finance-api';
import { toast } from '@/components/toast';
import { formatAmount } from '@/lib/format';
import { downloadFile } from '@/lib/download';
import { usePermission } from '@/lib/use-permission';
import { CashForecastReport } from './cash-forecast-report';
import { CostCenterPlReport, ProjectCostingReport } from './cost-reports';
import { GeneralLedgerReport, TrialBalanceReport } from './ledger-reports';
import { ManagementPackReport } from './management-pack-report';
import { ProfitabilityReport } from './profitability-report';
import { RatiosReport } from './ratios-report';
import { StatementsReport } from './statements-report';

const formatMoney = (minor: number) => formatAmount(minor);

const today = () => new Date().toISOString().slice(0, 10);
const startOfMonth = () => `${today().slice(0, 7)}-01`;

/**
 * Financial reports, one section per statement (F6, ADR-0030).
 *
 * @remarks
 * One filter card drives every report: a period (from/to) for the statements
 * that measure a range, and a single "as of" date for the balance sheet. Each
 * statement card carries its own CSV and PDF export (M12-16: the PDF has the
 * company letterhead), so a button never downloads a different statement than
 * the card it sits on.
 */
export function ReportsPage() {
	const { t } = useTranslation(['finance', 'common']);
	const canRead = usePermission('financial_report.read');

	const [startDate, setStartDate] = useState(startOfMonth());
	const [endDate, setEndDate] = useState(today());
	const [asOfDate, setAsOfDate] = useState(today());

	const [applied, setApplied] = useState({
		startDate: startOfMonth(),
		endDate: today(),
		asOfDate: today(),
	});

	const run = () => setApplied({ startDate, endDate, asOfDate });

	const rangeReady = applied.startDate !== '' && applied.startDate <= applied.endDate;

	const { data: pl } = useQuery({
		...profitAndLossQueryOptions(applied.startDate, applied.endDate),
		enabled: canRead && rangeReady,
	});

	const { data: bs } = useQuery({
		...balanceSheetQueryOptions(applied.asOfDate),
		enabled: canRead && applied.asOfDate !== '',
	});

	const { data: cf } = useQuery({
		...cashFlowQueryOptions(applied.startDate, applied.endDate),
		enabled: canRead && rangeReady,
	});

	if (!canRead) {
		return (
			<EmptyState icon={FileSpreadsheet} title={t('finance:reports.title')} bordered />
		);
	}

	return (
		<div className='space-y-8'>
			<div>
				<h1 className='text-xl font-semibold'>{t('finance:reports.title')}</h1>
				<p className='text-muted-foreground text-sm'>
					{t('finance:reports.description')}
				</p>
			</div>

			<Card>
				<CardHeader>
					<CardTitle>{t('finance:reports.filter.title')}</CardTitle>
					<CardDescription>{t('finance:reports.filter.hint')}</CardDescription>
				</CardHeader>
				<CardContent className='flex flex-wrap items-end gap-3'>
					<Field className='w-auto'>
						<FieldLabel htmlFor='reports-from'>{t('finance:reports.filter.from')}</FieldLabel>
						<DatePicker className='w-40' value={startDate} onChange={setStartDate} />
					</Field>
					<Field className='w-auto'>
						<FieldLabel htmlFor='reports-to'>{t('finance:reports.filter.to')}</FieldLabel>
						<DatePicker className='w-40' value={endDate} onChange={setEndDate} />
					</Field>
					<Field className='w-auto'>
						<FieldLabel htmlFor='reports-as-of'>{t('finance:reports.filter.asOf')}</FieldLabel>
						<DatePicker className='w-40' value={asOfDate} onChange={setAsOfDate} />
					</Field>
					<Button size='sm' onClick={run}>
						{t('finance:reports.filter.apply')}
					</Button>
				</CardContent>
			</Card>

			<section className='space-y-3'>
				<h2 className='text-lg font-semibold'>{t('finance:reports.group.financial')}</h2>

				<ReportCard
					title={t('finance:reports.tab.pl')}
					action={
						<ExportButtons
							csvLabel={t('finance:reports.export.pl')}
							pdfLabel={t('finance:reports.export.plPdf')}
							disabled={!rangeReady}
							path='/finance/reports/profit-and-loss'
							query={`startDate=${applied.startDate}&endDate=${applied.endDate}`}
							filename={`profit-and-loss-${applied.startDate}_${applied.endDate}`}
						/>
					}
				>
					{pl ? (
						<div className='space-y-4'>
							<ReportLines
								title={t('finance:reports.pl.revenue')}
								rows={pl.revenue}
								total={pl.totalRevenue}
							/>
							<ReportLines
								title={t('finance:reports.pl.expenses')}
								rows={pl.expenses}
								total={pl.totalExpenses}
							/>
							<div className='flex justify-between border-t pt-2 text-base font-semibold'>
								<span>{t('finance:reports.pl.netIncome')}</span>
								<span>{formatMoney(pl.netIncome)}</span>
							</div>
						</div>
					) : (
						<EmptyState icon={FileSpreadsheet} title={t('finance:reports.run')} />
					)}
				</ReportCard>

				<ReportCard
					title={t('finance:reports.tab.balanceSheet')}
					action={
						<ExportButtons
							csvLabel={t('finance:reports.export.bs')}
							pdfLabel={t('finance:reports.export.bsPdf')}
							disabled={applied.asOfDate === ''}
							path='/finance/reports/balance-sheet'
							query={`asOfDate=${applied.asOfDate}`}
							filename={`balance-sheet-${applied.asOfDate}`}
						/>
					}
				>
					{bs ? (
						<div className='space-y-4'>
							<ReportLines
								title={t('finance:reports.bs.assets')}
								rows={bs.assets}
								total={bs.totalAssets}
							/>
							<ReportLines
								title={t('finance:reports.bs.liabilities')}
								rows={bs.liabilities}
								total={bs.totalLiabilities}
							/>
							<ReportLines
								title={t('finance:reports.bs.equity')}
								rows={bs.equity}
								total={bs.totalEquity}
							/>
							{bs.unexplained !== 0 ? (
								<div className='flex justify-between border-t pt-2 text-sm font-medium text-destructive'>
									<span>{t('finance:reports.bs.unexplained')}</span>
									<span>{formatMoney(bs.unexplained)}</span>
								</div>
							) : null}
						</div>
					) : (
						<EmptyState icon={FileSpreadsheet} title={t('finance:reports.run')} />
					)}
				</ReportCard>

				<ReportCard
					title={t('finance:reports.tab.cashFlow')}
					action={
						<ExportButtons
							csvLabel={t('finance:reports.export.cf')}
							pdfLabel={t('finance:reports.export.cfPdf')}
							disabled={!rangeReady}
							path='/finance/reports/cash-flow'
							query={`startDate=${applied.startDate}&endDate=${applied.endDate}`}
							filename={`cash-flow-${applied.startDate}_${applied.endDate}`}
						/>
					}
				>
					{cf ? (
						<div className='space-y-4'>
							<ReportLines
								title={t('finance:reports.cf.operating')}
								rows={cf.operating}
								total={cf.netOperating}
							/>
							<ReportLines
								title={t('finance:reports.cf.investing')}
								rows={cf.investing}
								total={cf.netInvesting}
							/>
							<ReportLines
								title={t('finance:reports.cf.financing')}
								rows={cf.financing}
								total={cf.netFinancing}
							/>
							<div className='flex justify-between border-t pt-2 text-base font-semibold'>
								<span>{t('finance:reports.cf.netChange')}</span>
								<span>{formatMoney(cf.netChangeInCash)}</span>
							</div>
						</div>
					) : (
						<EmptyState icon={FileSpreadsheet} title={t('finance:reports.run')} />
					)}
				</ReportCard>
			</section>

			<section className='space-y-3'>
				<h2 className='text-lg font-semibold'>{t('finance:reports.group.ledger')}</h2>
				<TrialBalanceReport startDate={applied.startDate} endDate={applied.endDate} />
				<GeneralLedgerReport startDate={applied.startDate} endDate={applied.endDate} />
			</section>

			<section className='space-y-3'>
				<h2 className='text-lg font-semibold'>{t('finance:reports.group.management')}</h2>

				<ReportCard title={t('finance:reports.tab.pack')}>
					<ManagementPackReport />
				</ReportCard>

				<ReportCard title={t('finance:reports.tab.forecast')}>
					<CashForecastReport />
				</ReportCard>

				<ReportCard title={t('finance:reports.tab.statements')}>
					<StatementsReport startDate={applied.startDate} endDate={applied.endDate} />
				</ReportCard>

				<ReportCard title={t('finance:reports.tab.ratios')}>
					<RatiosReport startDate={applied.startDate} endDate={applied.endDate} />
				</ReportCard>

				<ReportCard title={t('finance:reports.tab.profitability')}>
					<ProfitabilityReport startDate={applied.startDate} endDate={applied.endDate} />
				</ReportCard>

				<ReportCard title={t('finance:reports.tab.projectCosting')}>
					<ProjectCostingReport startDate={applied.startDate} endDate={applied.endDate} />
				</ReportCard>

				<ReportCard title={t('finance:reports.tab.costCenters')}>
					<CostCenterPlReport startDate={applied.startDate} endDate={applied.endDate} />
				</ReportCard>
			</section>
		</div>
	);
}

/** One report section: a titled card, with an optional header action. */
function ReportCard({
	title,
	action,
	children,
}: {
	title: string;
	action?: React.ReactNode;
	children: React.ReactNode;
}) {
	return (
		<Card>
			<CardHeader>
				<CardTitle>{title}</CardTitle>
				{action ? <CardAction>{action}</CardAction> : null}
			</CardHeader>
			<CardContent>{children}</CardContent>
		</Card>
	);
}

/** A subtotal block inside a statement card (revenue, expenses, ...). */
function ReportLines({
	title,
	rows,
	total,
}: {
	title: string;
	rows: Array<{ code: string; name: string; amount: number }>;
	total: number;
}) {
	return (
		<div className='space-y-1'>
			<h3 className='text-sm font-medium'>{title}</h3>
			{rows.length === 0 ? (
				<p className='text-muted-foreground text-sm'>—</p>
			) : (
				<div className='space-y-1'>
					{rows.map((row) => (
						<div key={row.code} className='flex justify-between text-sm'>
							<span className='font-mono text-xs'>
								{row.code} — {row.name}
							</span>
							<span className='tabular-nums'>{formatMoney(row.amount)}</span>
						</div>
					))}
					<div className='flex justify-between border-t pt-1 text-sm font-medium'>
						<span>{title}</span>
						<span className='tabular-nums'>{formatMoney(total)}</span>
					</div>
				</div>
			)}
		</div>
	);
}

/**
 * CSV and PDF export of one statement; hidden without the export permission.
 *
 * @remarks
 * Both files come from `/finance/reports/<statement>.<csv|pdf>` (M12-16: the
 * old `/reports/*.csv` path without `/finance` never existed). A failed
 * download shows the server's message (e.g. PDF printing not set up) instead
 * of failing silently.
 */
function ExportButtons({
	csvLabel,
	pdfLabel,
	disabled,
	path,
	query,
	filename,
}: {
	csvLabel: string;
	pdfLabel: string;
	disabled: boolean;
	path: string;
	query: string;
	filename: string;
}) {
	const { t } = useTranslation('common');
	const canExport = usePermission('financial_report.export');
	const [busy, setBusy] = useState<'csv' | 'pdf' | null>(null);
	if (!canExport) return null;

	async function download(format: 'csv' | 'pdf') {
		setBusy(format);
		try {
			await downloadFile(`${path}.${format}?${query}`, `${filename}.${format}`);
			toast.success(t('export.done'));
		} catch (error) {
			toast.error((error as Error).message || t('export.failed'));
		} finally {
			setBusy(null);
		}
	}

	return (
		<div className='flex flex-wrap gap-2'>
			<Button size='sm' variant='outline' disabled={disabled || busy !== null} onClick={() => void download('csv')}>
				<Download className='size-4' data-icon='inline-start' />
				{busy === 'csv' ? t('export.running') : csvLabel}
			</Button>
			<Button size='sm' variant='outline' disabled={disabled || busy !== null} onClick={() => void download('pdf')}>
				<FileText className='size-4' data-icon='inline-start' />
				{busy === 'pdf' ? t('export.running') : pdfLabel}
			</Button>
		</div>
	);
}
