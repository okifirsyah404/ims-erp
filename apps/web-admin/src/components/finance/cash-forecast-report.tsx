import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2 } from 'lucide-react';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { MoneyInput } from '@/components/money-input';
import { SectionSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';
import { useConfirm } from '@/components/confirm-dialog';
import { addForecastLine, cashForecastQueryOptions, forecastLinesQueryOptions, removeForecastLine, toMinor, type TCashForecast } from '@/lib/finance-api';
import { formatAmount, formatBusinessDate } from '@/lib/format';
import { usePermission } from '@/lib/use-permission';

const money = (minor: number) => formatAmount(minor);

/** 13-week cash forecast with manual lines and the licence renewals due (ERP-0149). */
export function CashForecastReport() {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const canEdit = usePermission('cash_bank.create');
	const forecast = useQuery(cashForecastQueryOptions());
	const lines = useQuery(forecastLinesQueryOptions());
	const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
	const [direction, setDirection] = useState<'in' | 'out'>('in');
	const [amount, setAmount] = useState('');
	const [description, setDescription] = useState('');
	const refresh = () => queryClient.invalidateQueries({ queryKey: ['finance', 'forecast'] });
	const add = useMutation({
		mutationFn: () => addForecastLine({ expectedDate: date, direction, amount: toMinor(amount), description: description.trim() }),
		onSuccess: () => {
			setAmount('');
			setDescription('');
			void refresh();
		},
		onError: (error: Error) => toast.error(error.message),
	});
	const confirm = useConfirm();
	const remove = useMutation({ mutationFn: removeForecastLine, onSuccess: () => void refresh(), onError: (error: Error) => toast.error(error.message) });
	if (forecast.isPending) return <SectionSkeleton lines={6} />;
	if (!forecast.data) return null;
	const data = forecast.data;
	const columns: ColumnDef<DataTableFeatures, TCashForecast['weeks'][number], CellData>[] = [
		{
			id: 'week',
			header: t('finance:forecast.week'),
			cell: ({ row }) => (
				<span className='whitespace-nowrap'>
					{row.original.week}. {row.original.start} – {row.original.end}
				</span>
			),
		},
		{
			id: 'receivables',
			header: t('finance:forecast.receivables'),
			meta: { align: 'right', cellClassName: 'tabular-nums' },
			cell: ({ row }) => money(row.original.receivables),
		},
		{
			id: 'manualIn',
			header: t('finance:forecast.manualIn'),
			meta: { align: 'right', cellClassName: 'tabular-nums' },
			cell: ({ row }) => money(row.original.manualIn),
		},
		{
			id: 'payables',
			header: t('finance:forecast.payables'),
			meta: { align: 'right', cellClassName: 'tabular-nums' },
			cell: ({ row }) => money(row.original.payables),
		},
		{
			id: 'payroll',
			header: t('finance:forecast.payroll'),
			meta: { align: 'right', cellClassName: 'tabular-nums' },
			cell: ({ row }) => money(row.original.payroll),
		},
		{
			id: 'statutory',
			header: t('finance:forecast.statutory'),
			meta: { align: 'right', cellClassName: 'tabular-nums' },
			cell: ({ row }) => money(row.original.statutory),
		},
		{
			id: 'manualOut',
			header: t('finance:forecast.manualOut'),
			meta: { align: 'right', cellClassName: 'tabular-nums' },
			cell: ({ row }) => money(row.original.manualOut),
		},
		{
			id: 'closing',
			header: t('finance:forecast.closing'),
			meta: { align: 'right', cellClassName: 'font-medium tabular-nums' },
			cell: ({ row }) => (
				<span className={row.original.closing < 0 ? 'text-destructive' : undefined}>{money(row.original.closing)}</span>
			),
		},
	];
	return (
		<div className='space-y-4'>
			<p className='text-muted-foreground text-sm'>
				{t('finance:forecast.hint', { cash: money(data.openingCash) })}
				{data.payrollBasis ? ` ${t('finance:forecast.payrollBasis', { period: data.payrollBasis.period })}` : ` ${t('finance:forecast.noPayroll')}`}
			</p>
			<div className='overflow-x-auto'>
				<DataTable
					columns={columns}
					data={data.weeks}
					getRowId={(row) => String(row.week)}
					rowClassName={(row) => (row.week === data.lowestWeek.week ? 'bg-muted/50' : undefined)}
				/>
			</div>

			<Card>
				<CardHeader>
					<CardTitle>{t('finance:forecast.manualTitle')}</CardTitle>
				</CardHeader>
				<CardContent className='space-y-2'>
					{canEdit ? (
					<div className='flex flex-wrap items-center gap-2'>
						<DatePicker className='w-40' value={date} onChange={setDate} />
						<Select value={direction} onValueChange={(value: string | null) => value && setDirection(value as 'in' | 'out')}>
							<SelectTrigger className='w-36'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value='in'>{t('finance:forecast.directionIn')}</SelectItem>
								<SelectItem value='out'>{t('finance:forecast.directionOut')}</SelectItem>
							</SelectContent>
						</Select>
						<MoneyInput className='w-40' value={amount} onValueChange={setAmount} />
						<Input className='w-72' placeholder={t('finance:forecast.description')} value={description} onChange={(event) => setDescription(event.target.value)} />
						<Button size='sm' disabled={add.isPending || toMinor(amount) <= 0 || description.trim() === ''} onClick={() => add.mutate()}>
							{t('common:action.save')}
						</Button>
					</div>
				) : null}
					{(lines.data ?? []).map((line) => (
						<div key={line.id} className='flex items-center justify-between text-sm'>
							<span>
								{formatBusinessDate(line.expectedDate, i18n.language)} · {line.direction === 'in' ? '+' : '−'}
								{money(line.amount)} · {line.description}
							</span>
							{canEdit ? (
								<Button size='icon' variant='ghost' aria-label={t('finance:forecast.remove')} onClick={async () => {
									// U-13: ask before deleting a forecast line.
									if (await confirm({ title: t('finance:forecast.removeConfirm'), destructive: true })) remove.mutate(line.id);
								}}>
									<Trash2 className='size-4' />
								</Button>
							) : null}
						</div>
					))}
				</CardContent>
			</Card>

			{data.renewalsDue.length > 0 ? (
				<Card>
					<CardHeader>
						<CardTitle>{t('finance:forecast.renewalsTitle')}</CardTitle>
					</CardHeader>
					<CardContent className='space-y-1 text-sm'>
						<p className='text-muted-foreground text-xs'>{t('finance:forecast.renewalsHint')}</p>
						{data.renewalsDue.map((contract) => (
							<p key={contract.id}>
								<span className='font-mono text-xs'>{contract.code}</span> {contract.customerName} · {formatBusinessDate(contract.endDate, i18n.language)}
							</p>
						))}
					</CardContent>
				</Card>
			) : null}
		</div>
	);
}
