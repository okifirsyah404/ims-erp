import { useQuery } from '@tanstack/react-query';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Link } from '@tanstack/react-router';
import { Banknote } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';
import { formatBusinessDate, formatIdr } from '@/lib/format';
import { payablesQueryOptions } from '@/lib/investor-api';
import { usePermission } from '@/lib/use-permission';

import { InvestorPayDialog, type TPayTarget } from './investor-pay-dialog';
import { InvestorPageHeader } from './investor-shared';

/** One payable row as the section tables show it. */
type TRow = { target: TPayTarget; investorId: string; when: string | null; detail: ReactNode; overdue?: boolean };

/**
 * Investor payments (`/finance/investors/payables`): what finance pays out —
 * approved withdrawals, installments due or overdue, pending profit-share
 * lines and approved project-fund settlements — each with "Pay".
 */
export function InvestorPayablesPage() {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const canRead = usePermission('capital_deposit.read');
	const canPayFunds = usePermission('capital_deposit.post');
	const canPayProfit = usePermission('profit_distribution.pay');
	const [paying, setPaying] = useState<TPayTarget | null>(null);
	const query = useQuery({ ...payablesQueryOptions(), enabled: canRead });

	if (!canRead) return <EmptyState icon={Banknote} title={t('finance:investor.payables.title')} bordered />;
	if (query.isPending) return <PageSkeleton />;
	if (query.isError) return <ErrorState error={query.error} bordered />;
	const data = query.data;
	const date = (value: string | null) => formatBusinessDate(value, i18n.language);

	const withdrawals: TRow[] = data.withdrawals.map((row) => ({
		target: { kind: 'withdrawal', id: row.id, code: row.code, investorName: row.investorName, amount: row.amount },
		investorId: row.investorId,
		when: row.decidedAt ? row.decidedAt.slice(0, 10) : row.createdAt.slice(0, 10),
		detail: row.note ?? '—',
	}));
	const installments: TRow[] = data.installments.map((row) => ({
		target: {
			kind: 'installment',
			id: row.id,
			code: t('finance:investor.payables.installmentCode', { code: row.agreementCode, sequence: row.sequence }),
			investorName: row.investorName,
			amount: row.totalAmount,
		},
		investorId: row.investorId,
		when: row.dueDate,
		overdue: row.overdue,
		detail: t('finance:investor.payables.installmentDetail', {
			principal: formatIdr(row.principalAmount),
			ret: formatIdr(row.returnAmount),
		}),
	}));
	const profitShares: TRow[] = data.profitShares.map((row) => ({
		target: { kind: 'profit_share', id: row.id, code: row.periodCode, investorName: row.investorName, amount: row.payableAmount },
		investorId: row.investorId,
		when: row.periodEnd,
		detail: (
			<Link to='/finance/investors/profit-sharing/$periodId' params={{ periodId: row.periodId }} className='underline'>
				{t('finance:investor.payables.periodRange', { from: date(row.periodStart), to: date(row.periodEnd) })}
			</Link>
		),
	}));
	const settlements: TRow[] = data.settlements.map((row) => ({
		target: { kind: 'settlement', id: row.id, code: row.code, investorName: row.investorName, amount: row.totalAmount },
		investorId: row.investorId,
		when: row.approvedAt ? row.approvedAt.slice(0, 10) : null,
		detail: t('finance:investor.payables.settlementDetail', {
			project: row.projectCode ?? '—',
			principal: formatIdr(row.principalAmount),
			share: formatIdr(row.shareAmount),
		}),
	}));
	const nothing = withdrawals.length + installments.length + profitShares.length + settlements.length === 0;

	return (
		<div className='space-y-4'>
			<InvestorPageHeader title={t('finance:investor.payables.title')} description={t('finance:investor.payables.description')} />
			{nothing ? (
				<EmptyState icon={Banknote} bordered title={t('finance:investor.payables.empty')} description={t('finance:investor.payables.emptyHint')} />
			) : null}
			<PayableSection
				title={t('finance:investor.payables.withdrawals')}
				description={t('finance:investor.payables.withdrawalsHint')}
				whenLabel={t('finance:investor.payables.approvedOn')}
				rows={withdrawals}
				canPay={canPayFunds}
				onPay={setPaying}
			/>
			<PayableSection
				title={t('finance:investor.payables.installments')}
				description={t('finance:investor.payables.installmentsHint')}
				whenLabel={t('finance:investor.installments.dueDate')}
				rows={installments}
				canPay={canPayFunds}
				onPay={setPaying}
			/>
			<PayableSection
				title={t('finance:investor.payables.profitShares')}
				description={t('finance:investor.payables.profitSharesHint')}
				whenLabel={t('finance:investor.payables.periodEnd')}
				rows={profitShares}
				canPay={canPayProfit}
				onPay={setPaying}
			/>
			<PayableSection
				title={t('finance:investor.payables.settlements')}
				description={t('finance:investor.payables.settlementsHint')}
				whenLabel={t('finance:investor.payables.approvedOn')}
				rows={settlements}
				canPay={canPayProfit}
				onPay={setPaying}
			/>
			{paying ? <InvestorPayDialog target={paying} onClose={() => setPaying(null)} /> : null}
		</div>
	);
}

function PayableSection({
	title,
	description,
	whenLabel,
	rows,
	canPay,
	onPay,
}: {
	title: string;
	description: string;
	whenLabel: string;
	rows: TRow[];
	canPay: boolean;
	onPay: (target: TPayTarget) => void;
}) {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const total = rows.reduce((sum, row) => sum + row.target.amount, 0);
	const columns: ColumnDef<DataTableFeatures, TRow, CellData>[] = [
		{ id: 'code', header: t('finance:common.code'), meta: { cellClassName: 'font-mono text-xs' }, cell: ({ row }) => row.original.target.code },
		{
			id: 'investor',
			header: t('finance:investor.common.investor'),
			cell: ({ row }) => (
				<Link to='/finance/investors/registry/$investorId' params={{ investorId: row.original.investorId }} className='hover:underline'>
					{row.original.target.investorName}
				</Link>
			),
		},
		{
			id: 'when',
			header: whenLabel,
			cell: ({ row }) => (
				<span className='inline-flex items-center gap-2'>
					{formatBusinessDate(row.original.when, i18n.language)}
					{row.original.overdue ? <Badge variant='destructive'>{t('finance:investor.installments.overdue')}</Badge> : null}
				</span>
			),
		},
		{
			id: 'detail',
			header: t('finance:investor.payables.detail'),
			meta: { cellClassName: 'max-w-72 whitespace-normal text-xs' },
			cell: ({ row }) => row.original.detail,
		},
		{
			id: 'amount',
			header: t('finance:common.amount'),
			meta: { align: 'right', cellClassName: 'tabular-nums' },
			cell: ({ row }) => formatIdr(row.original.target.amount),
		},
		{
			id: 'actions',
			header: t('finance:common.actions'),
			meta: { align: 'right' },
			cell: ({ row }) => (
				<RowActions
					label={t('finance:common.actions')}
					actions={[
						{
							key: 'pay',
							label: t('finance:investor.pay.button'),
							icon: Banknote,
							hidden: !canPay,
							onSelect: () => onPay(row.original.target),
						},
					]}
				/>
			),
		},
	];
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					{title} <span className='text-muted-foreground text-sm font-normal'>({rows.length})</span>
				</CardTitle>
				<CardDescription>{description}</CardDescription>
			</CardHeader>
			<CardContent>
				{rows.length === 0 ? (
					<EmptyState size='sm' title={t('finance:investor.payables.sectionEmpty')} />
				) : (
					<>
						<DataTable columns={columns} data={rows} getRowId={(row) => row.target.id} />
						<p className='mt-2 text-right text-sm font-medium tabular-nums'>
							{t('finance:investor.installments.sum')}: {formatIdr(total)}
						</p>
					</>
				)}
			</CardContent>
		</Card>
	);
}
