import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Input } from '@ims-erp/ui/components/input';
import { Badge } from '@ims-erp/ui/components/badge';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { Ban, ChevronDown, ChevronRight, Download, Info, Landmark, ReceiptText } from 'lucide-react';
import {
	Table,
	TableBody,
	TableCell,
	TableFooter,
	TableHead,
	TableHeader,
	TableRow,
} from '@ims-erp/ui/components/table';

import { EmptyState, ErrorState } from '@/components/empty-state';
import { DataTableCard } from '@/components/data-table/data-table-card';
import { ReasonDialog } from '@/components/finance/reason-dialog';
import { TaxPaymentDialog } from '@/components/finance/tax-payment-dialog';
import { SectionSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';
import { cashBankAccountsQueryOptions, reverseTaxPayment } from '@/lib/finance-api';
import { formatAmount, formatBusinessDate } from '@/lib/format';
import {
	isRecapLinePayable,
	recapCsvUrl,
	recapQueryOptions,
	recapXlsxUrl,
	type TRecapLine,
	type TRecapPayment,
	type TRecapPaymentStatus,
} from '@/lib/tax-api';
import { usePermission } from '@/lib/use-permission';

/** The route API for `/finance/tax/recap` (validated search params). */

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

/** Default period = current month, computed once at module load. */
const CURRENT_YEAR = new Date().getFullYear();
const CURRENT_MONTH = new Date().getMonth() + 1;

/** Same rule as cancelling a cash/bank movement (M09-16). */
const REVERSAL_REASON_MIN = 10;
const REVERSAL_REASON_MAX = 500;

/** Known filing statuses, mirroring the backend state machine. */
const FILING_STATUSES = ['draft', 'verified', 'filed', 'corrected'] as const;
type TFilingStatus = (typeof FILING_STATUSES)[number];

const asFilingStatus = (status: string): TFilingStatus =>
	(FILING_STATUSES as readonly string[]).includes(status)
		? (status as TFilingStatus)
		: 'draft';

const statusTone = (status: TFilingStatus) =>
	status === 'filed' ? 'default' : status === 'draft' ? 'outline' : 'secondary';

const paymentTone = (status: TRecapPaymentStatus) =>
	status === 'paid' ? 'default' : status === 'partial' ? 'secondary' : 'outline';

/** A column header with an (i) hint read on hover (RF-30). */
function HintedHead({ label, hint, className }: { label: string; hint: string; className?: string }) {
	return (
		<TableHead className={className}>
			<span className='inline-flex items-center gap-1' title={hint}>
				{label}
				<Info className='size-3 text-muted-foreground' aria-hidden />
				<span className='sr-only'>{hint}</span>
			</span>
		</TableHead>
	);
}

/**
 * Period recap (ERP-0016): net payable per tax type, corrections included,
 * with the CSV/XLSX export (column layout is the finance gate D12).
 *
 * @remarks
 * M10-11 (KF-T1): each line also shows what was paid and what remains, with
 * a payment badge. Finance pays a line from here (the Pay tax dialog opens
 * on that period and recap) and opens a line to see its deposits, where a
 * deposit can be cancelled with a reason; the cash movement is reversed with
 * it. Paying needs `cash_bank.create`, cancelling `cash_bank.reverse`.
 */
export function TaxRecap() {
	const { t, i18n } = useTranslation(['tax', 'common', 'finance']);
	const queryClient = useQueryClient();
	const canExport = usePermission('tax.export');
	const canPay = usePermission('cash_bank.create');
	const canReverse = usePermission('cash_bank.reverse');

	const [year, setYear] = useState(CURRENT_YEAR);
	const [month, setMonth] = useState(CURRENT_MONTH);
	const [open, setOpen] = useState<Set<string>>(new Set());
	const [paying, setPaying] = useState<TRecapLine | null>(null);
	const [cancelling, setCancelling] = useState<TRecapPayment | null>(null);

	const { data, isPending, isError, error } = useQuery({
		...recapQueryOptions(year, month),
		placeholderData: (previous) => previous,
	});
	const accounts = useQuery({ ...cashBankAccountsQueryOptions(), enabled: canPay && paying !== null });

	const cancel = useMutation({
		mutationFn: (input: { id: string; reason: string }) => reverseTaxPayment(input.id, input.reason),
		onSuccess: async () => {
			toast.success(t('tax:recap.payment.cancelled'));
			setCancelling(null);
			await Promise.all([
				queryClient.invalidateQueries({ queryKey: ['tax-recap'] }),
				queryClient.invalidateQueries({ queryKey: ['tax-withholding'] }),
				queryClient.invalidateQueries({ queryKey: ['cash-bank-accounts'] }),
				queryClient.invalidateQueries({ queryKey: ['cash-bank-transactions'] }),
			]);
		},
		onError: (mutationError: Error) => toast.error(mutationError.message),
	});

	const toggle = (id: string) =>
		setOpen((current) => {
			const next = new Set(current);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});

	return (
		<div className='space-y-4'>
			<div>
				<h1 className='text-xl font-semibold'>{t('tax:recap.title')}</h1>
				<p className='text-sm text-muted-foreground'>
					{t('tax:recap.description')}
				</p>
				<p className='text-xs text-muted-foreground'>{t('tax:recap.paymentHint')}</p>
			</div>

			<div className='flex flex-wrap items-center gap-2'>
				<Input
					type='number'
					className='w-24'
					value={year}
					min={2000}
					max={2100}
					onChange={(event) => setYear(Number(event.target.value))}
					aria-label={t('tax:recap.year')}
				/>
				<Select
					value={String(month)}
					onValueChange={(value: string | null) => setMonth(Number(value ?? 1))}
				>
					<SelectTrigger aria-label={t('tax:recap.month')}>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{MONTHS.map((value) => (
							<SelectItem key={value} value={String(value)}>
								{value}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				{canExport ? (
					<Button
						variant='outline'
						onClick={() => {
							window.location.href = recapCsvUrl(year, month);
						}}
					>
						<Download className='size-4' data-icon='inline-start' />
						{t('tax:recap.exportCsv')}
					</Button>
				) : null}
				{canExport ? (
					<Button
						variant='outline'
						onClick={() => {
							window.location.href = recapXlsxUrl(year, month);
						}}
					>
						<Download className='size-4' data-icon='inline-start' />
						{t('tax:recap.exportXlsx')}
					</Button>
				) : null}
			</div>

			{isError ? (
				<ErrorState error={error} bordered />
			) : isPending ? (
				<SectionSkeleton lines={6} />
			) : !data ||
				data.lines.length === 0 ? (
				<EmptyState
					icon={ReceiptText}
					title={t('tax:recap.title')}
					description={t('tax:recap.empty')}
					bordered
				/>
			) : (
				<DataTableCard>
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead className='w-8'>
									<span className='sr-only'>{t('tax:recap.payment.toggle')}</span>
								</TableHead>
								<TableHead>{t('tax:recap.column.code')}</TableHead>
								<TableHead className='text-right'>
									{t('tax:recap.column.taxableBase')}
								</TableHead>
								<TableHead className='text-right'>
									{t('tax:recap.column.taxAmount')}
								</TableHead>
								<TableHead className='text-right'>
									{t('tax:recap.column.correctionTotal')}
								</TableHead>
								<HintedHead
									className='text-right'
									label={t('tax:recap.column.owed')}
									hint={t('tax:recap.column.owedHint')}
								/>
								<HintedHead
									className='text-right'
									label={t('tax:recap.column.paid')}
									hint={t('tax:recap.column.paidHint')}
								/>
								<HintedHead
									className='text-right'
									label={t('tax:recap.column.remaining')}
									hint={t('tax:recap.column.remainingHint')}
								/>
								<TableHead>{t('tax:recap.column.filingStatus')}</TableHead>
								<HintedHead
									label={t('tax:recap.column.paymentStatus')}
									hint={t('tax:recap.column.paymentStatusHint')}
								/>
								<TableHead>
									<span className='sr-only'>{t('common:action.actions')}</span>
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{data.lines.map((line) => {
								const expanded = open.has(line.taxRecordId);
								return (
									<Fragment key={line.taxRecordId}>
										<TableRow>
											<TableCell>
												<Button
													size='icon'
													variant='ghost'
													aria-expanded={expanded}
													aria-label={t('tax:recap.payment.toggle')}
													onClick={() => toggle(line.taxRecordId)}
												>
													{expanded ? <ChevronDown className='size-4' /> : <ChevronRight className='size-4' />}
												</Button>
											</TableCell>
											<TableCell className='font-mono text-xs'>
												{line.code}
												{line.taxCode ? <span className='block text-muted-foreground'>{line.taxCode}</span> : null}
											</TableCell>
											<TableCell className='text-right font-mono text-xs'>
												{formatAmount(line.taxableBase)}
											</TableCell>
											<TableCell className='text-right font-mono text-xs'>
												{formatAmount(line.taxAmount)}
											</TableCell>
											<TableCell className='text-right font-mono text-xs'>
												{formatAmount(line.correctionTotal)}
											</TableCell>
											<TableCell className='text-right font-mono text-xs'>
												{formatAmount(line.netPayable)}
											</TableCell>
											<TableCell className='text-right font-mono text-xs'>
												{formatAmount(line.paid)}
											</TableCell>
											<TableCell className='text-right font-mono text-xs'>
												{formatAmount(line.remaining)}
											</TableCell>
											<TableCell>
												<Badge variant={statusTone(asFilingStatus(line.filingStatus))}>
													{t(`tax:status.${asFilingStatus(line.filingStatus)}`)}
												</Badge>
											</TableCell>
											<TableCell>
												<Badge variant={paymentTone(line.paymentStatus)}>
													{t(`tax:recap.paymentStatus.${line.paymentStatus}`)}
												</Badge>
											</TableCell>
											<TableCell className='text-right'>
												{canPay && isRecapLinePayable(line) ? (
													<Button size='sm' variant='outline' onClick={() => setPaying(line)}>
														<Landmark className='size-4' data-icon='inline-start' />
														{t('tax:recap.payment.pay')}
													</Button>
												) : null}
											</TableCell>
										</TableRow>
										{expanded ? (
											<TableRow>
												<TableCell />
												<TableCell colSpan={10}>
													{line.payments.length === 0 ? (
														<p className='text-xs text-muted-foreground'>{t('tax:recap.payment.none')}</p>
													) : (
														<ul className='space-y-1 text-xs'>
															{line.payments.map((payment) => (
																<li key={payment.id} className='flex flex-wrap items-center gap-2'>
																	<span>{formatBusinessDate(payment.paymentDate, i18n.language)}</span>
																	<span className='font-mono'>{payment.reference}</span>
																	<span className='font-mono'>{formatAmount(payment.amount)}</span>
																	<Badge variant={payment.status === 'posted' ? 'secondary' : 'outline'}>
																		{t(`tax:recap.payment.status.${payment.status}`)}
																	</Badge>
																	{payment.reversalReason ? (
																		<span className='text-muted-foreground'>{payment.reversalReason}</span>
																	) : null}
																	{canReverse && payment.status === 'posted' ? (
																		<Button size='sm' variant='ghost' onClick={() => setCancelling(payment)}>
																			<Ban className='size-4' data-icon='inline-start' />
																			{t('tax:recap.payment.cancel')}
																		</Button>
																	) : null}
																</li>
															))}
														</ul>
													)}
												</TableCell>
											</TableRow>
										) : null}
									</Fragment>
								);
							})}
						</TableBody>
						<TableFooter>
							<TableRow className='font-medium'>
								<TableCell />
								<TableCell>{t('tax:recap.totalNetPayable')}</TableCell>
								<TableCell colSpan={3} />
								<TableCell className='text-right font-mono text-xs'>
									{formatAmount(data.totalNetPayable)}
								</TableCell>
								<TableCell className='text-right font-mono text-xs'>
									{formatAmount(data.totalPaid)}
								</TableCell>
								<TableCell className='text-right font-mono text-xs'>
									{formatAmount(data.totalRemaining)}
								</TableCell>
								<TableCell colSpan={3} />
							</TableRow>
						</TableFooter>
					</Table>
				</DataTableCard>
			)}

			{paying ? (
				<TaxPaymentDialog
					accounts={accounts.data ?? []}
					initial={{ year, month, taxRecordId: paying.taxRecordId, remaining: paying.remaining }}
					onClose={() => setPaying(null)}
				/>
			) : null}
			{cancelling ? (
				<ReasonDialog
					title={t('tax:recap.payment.cancelTitle', { reference: cancelling.reference })}
					description={t('tax:recap.payment.cancelDescription')}
					confirmLabel={t('tax:recap.payment.cancel')}
					minLength={REVERSAL_REASON_MIN}
					hint={t('tax:recap.payment.reasonHint', { min: REVERSAL_REASON_MIN, max: REVERSAL_REASON_MAX })}
					submitting={cancel.isPending}
					onConfirm={(reason) => cancel.mutate({ id: cancelling.id, reason })}
					onClose={() => setCancelling(null)}
				/>
			) : null}
		</div>
	);
}
