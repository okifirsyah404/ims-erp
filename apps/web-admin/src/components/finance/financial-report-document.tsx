import { useTranslation } from 'react-i18next';

import { Letterhead } from '@/components/sales/quotation-document';
import type {
	TBalanceSheet,
	TCashFlowStatement,
	TFinancialReportRender,
	TProfitAndLoss,
} from '@/lib/finance-api';
import { formatBusinessDateLong, formatIdr } from '@/lib/format';

/**
 * Rupiah from IDR minor units through the shared money module (ADR-0032), as
 * on the company's documents: "Rp 1.250.000", a negative amount in brackets.
 */
function rupiah(minor: number): string {
	const value = formatIdr(Math.abs(minor), { fraction: 'auto', prefix: 'space' });
	return minor < 0 ? `(${value})` : value;
}

type TLine = { code: string; name: string; amount: number };

/** One section: heading, a row per account, and its total. */
function Section({ title, totalLabel, rows, total }: { title: string; totalLabel: string; rows: TLine[]; total: number }) {
	return (
		<table className='mb-4 w-full border-collapse text-[10pt]'>
			<thead>
				<tr>
					<th colSpan={2} className='border-b border-black pb-1 text-left text-[11pt] font-bold'>
						{title}
					</th>
				</tr>
			</thead>
			<tbody>
				{rows.length === 0 ? (
					<tr>
						<td colSpan={2} className='py-0.5 text-gray-500'>
							—
						</td>
					</tr>
				) : (
					rows.map((row) => (
						<tr key={row.code}>
							<td className='py-0.5 pr-4'>
								<span className='font-mono'>{row.code}</span> {row.name}
							</td>
							<td className='py-0.5 text-right tabular-nums whitespace-nowrap'>{rupiah(row.amount)}</td>
						</tr>
					))
				)}
				<tr>
					<td className='border-t border-black pt-1 font-semibold'>{totalLabel}</td>
					<td className='border-t border-black pt-1 text-right font-semibold tabular-nums whitespace-nowrap'>
						{rupiah(total)}
					</td>
				</tr>
			</tbody>
		</table>
	);
}

/** The bottom line of a statement (net income, net change in cash). */
function Bottom({ label, amount }: { label: string; amount: number }) {
	return (
		<div className='mt-2 flex justify-between border-y-2 border-double border-black py-1 text-[11pt] font-bold'>
			<span>{label}</span>
			<span className='tabular-nums'>{rupiah(amount)}</span>
		</div>
	);
}

/**
 * A financial statement printed with the company letterhead (M12-16, KF-R6):
 * profit and loss, balance sheet or cash flow, for the backend's PDF renderer.
 *
 * @remarks
 * The company's documents are Indonesian whatever the UI language, so the
 * labels come from the `id` bundle (`getFixedT`), like the SPH print. The
 * figures are the same statement the Financial Reports page shows.
 */
export function FinancialReportDocument({ data }: { data: TFinancialReportRender }) {
	const { i18n } = useTranslation();
	const t = i18n.getFixedT('id', 'finance');
	const { kind, params, profile } = data;
	const title =
		kind === 'profit-and-loss'
			? t('reports.tab.pl')
			: kind === 'balance-sheet'
				? t('reports.tab.balanceSheet')
				: t('reports.tab.cashFlow');
	const subtitle = params.asOfDate
		? t('reports.print.asOf', { date: formatBusinessDateLong(params.asOfDate, 'id') })
		: t('reports.print.period', {
				start: formatBusinessDateLong(params.startDate ?? '', 'id'),
				end: formatBusinessDateLong(params.endDate ?? '', 'id'),
			});

	let body: React.ReactNode = null;
	if (kind === 'profit-and-loss') {
		const pl = data.report as TProfitAndLoss;
		body = (
			<>
				<Section title={t('reports.pl.revenue')} totalLabel={t('reports.print.total', { section: t('reports.pl.revenue') })} rows={pl.revenue} total={pl.totalRevenue} />
				<Section title={t('reports.pl.expenses')} totalLabel={t('reports.print.total', { section: t('reports.pl.expenses') })} rows={pl.expenses} total={pl.totalExpenses} />
				<Bottom label={t('reports.pl.netIncome')} amount={pl.netIncome} />
			</>
		);
	} else if (kind === 'balance-sheet') {
		const bs = data.report as TBalanceSheet;
		body = (
			<>
				<Section title={t('reports.bs.assets')} totalLabel={t('reports.print.total', { section: t('reports.bs.assets') })} rows={bs.assets} total={bs.totalAssets} />
				<Section title={t('reports.bs.liabilities')} totalLabel={t('reports.print.total', { section: t('reports.bs.liabilities') })} rows={bs.liabilities} total={bs.totalLiabilities} />
				<Section title={t('reports.bs.equity')} totalLabel={t('reports.print.total', { section: t('reports.bs.equity') })} rows={bs.equity} total={bs.totalEquity} />
				{bs.unexplained !== 0 && <Bottom label={t('reports.bs.unexplained')} amount={bs.unexplained} />}
			</>
		);
	} else {
		const cf = data.report as TCashFlowStatement;
		body = (
			<>
				<Section title={t('reports.cf.operating')} totalLabel={t('reports.print.total', { section: t('reports.cf.operating') })} rows={cf.operating} total={cf.netOperating} />
				<Section title={t('reports.cf.investing')} totalLabel={t('reports.print.total', { section: t('reports.cf.investing') })} rows={cf.investing} total={cf.netInvesting} />
				<Section title={t('reports.cf.financing')} totalLabel={t('reports.print.total', { section: t('reports.cf.financing') })} rows={cf.financing} total={cf.netFinancing} />
				<Bottom label={t('reports.cf.netChange')} amount={cf.netChangeInCash} />
			</>
		);
	}

	const printed = new Intl.DateTimeFormat('id-ID', {
		timeZone: 'Asia/Jakarta',
		dateStyle: 'long',
		timeStyle: 'short',
	}).format(new Date(data.printedAt));

	return (
		<div className='mx-auto w-[190mm] bg-white p-[10mm] text-black'>
			<Letterhead profile={profile} />
			<div className='mb-4 mt-3 text-center'>
				<div className='text-[14pt] font-bold uppercase'>{title}</div>
				<div className='text-[10pt]'>{subtitle}</div>
			</div>
			{body}
			<div className='mt-6 text-right text-[8pt] text-gray-600'>{t('reports.print.printedAt', { date: printed })}</div>
		</div>
	);
}
