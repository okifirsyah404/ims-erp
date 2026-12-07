import { MoneyInput } from '@/components/money-input';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Printer, Undo2, Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ErrorState } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError, FieldGroup } from '@ims-erp/ui/components/field';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { focusControl } from '@/lib/form-validation';
import { Input } from '@ims-erp/ui/components/input';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { EmptyState } from '@/components/empty-state';
import { GatewayPaymentsCard } from '@/components/finance/gateway-payments-card';
import { SendDocumentCard } from '@/components/sales/send-document-card';
import { ProjectBadge } from '@/components/projects/project-kind';
import { toast } from '@/components/toast';
import { formatBusinessDate, formatIdr, minorToRupiah, rupiahToMinor, todayBusinessDate } from '@/lib/format';
import {
	addReceipt,
	INVOICE_STATUS_VARIANT,
	invoiceQueryOptions,
	invoiceShareLink,
	isOverdue,
	issueInvoice,
	RECEIPT_METHODS,
	reverseReceipt,
	type TReceipt,
	type TReceiptMethod,
	voidInvoice,
} from '@/lib/invoice-api';
import { usePermission } from '@/lib/use-permission';
import { ReceivableAdjustmentsCard } from '@/components/finance/receivable-adjustments-card';

/** `/sales/invoices/$invoiceId` — one invoice: issue, void, receipts, print. */
export const Route = createFileRoute('/_authed/sales/invoices/$invoiceId/')({
	component: InvoiceDetailPage,
});

function Detail({ label, value }: { label: string; value: string | null | undefined }) {
	return (
		<div>
			<div className='text-muted-foreground'>{label}</div>
			<div className='whitespace-pre-line'>{value || '—'}</div>
		</div>
	);
}

type TDialog = 'issue' | 'void' | 'receipt' | { reverse: string } | null;

function InvoiceDetailPage() {
	const { t, i18n } = useTranslation(['finance', 'sales', 'common']);
	const { invoiceId } = Route.useParams();
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	const canIssue = usePermission('invoice.issue');
	const canVoid = usePermission('invoice.void');
	const canReceive = usePermission('receipt.create');
	const canReverse = usePermission('receipt.reverse');
	const [dialog, setDialog] = useState<TDialog>(null);
	const [busy, setBusy] = useState(false);
	const [issueDate, setIssueDate] = useState(todayBusinessDate());
	const [dueDate, setDueDate] = useState('');
	const [reason, setReason] = useState('');
	const [amount, setAmount] = useState('');
	const [receivedDate, setReceivedDate] = useState(todayBusinessDate());
	const [method, setMethod] = useState<TReceiptMethod>('bank_transfer');
	const [reference, setReference] = useState('');
	const [withholding, setWithholding] = useState('');
	const [slipNumber, setSlipNumber] = useState('');
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const { data, isPending, isError, error } = useQuery(invoiceQueryOptions(invoiceId));

	async function run(action: () => Promise<unknown>, message: string) {
		setBusy(true);
		try {
			await action();
			await queryClient.invalidateQueries({ queryKey: ['finance'] });
			toast.success(message);
			setDialog(null);
			setReason('');
		} catch (cause) {
			// The refusal stays on the dialog's form (P7-6).
			setFormMessage(cause instanceof Error ? cause.message : t('common:error.failed'));
		} finally {
			setBusy(false);
		}
	}

	if (isPending) return <PageSkeleton />;
	if (isError) {
		return (
			<div className='flex flex-col gap-6'>
				<ErrorState error={error} bordered />
				<Link to='/sales/invoices' className='text-sm hover:underline'>
					{t('finance:invoices.back')}
				</Link>
			</div>
		);
	}

	const payable = data.status === 'issued' || data.status === 'partially_paid';
	const voidable = (data.status === 'draft' || data.status === 'issued') && data.paidTotal === 0;
	const open = (next: TDialog) => {
		if (next === 'receipt') {
			setAmount(minorToRupiah(data.outstandingTotal));
			setWithholding('');
			setSlipNumber('');
		}
		if (next === 'issue') setDueDate(data.dueDate ?? '');
		setErrors({});
		setFormMessage(null);
		setDialog(next);
	};
	const dialogTitle =
		dialog === 'issue'
			? t('finance:invoice.issue')
			: dialog === 'void'
				? t('finance:invoice.void')
				: dialog === 'receipt'
					? t('finance:receipt.add')
					: t('finance:receipt.reverse');
	/** U-7a F16: the dialog's fields checked on save, keyed by control id in form order. */
	const validate = (): Record<string, string> => {
		const next: Record<string, string> = {};
		const required = (id: string, label: string) => {
			next[id] = t('common:formError.required', { label });
		};
		if (dialog === 'issue') {
			if (!issueDate) required('issue-date', t('finance:invoice.issueDate'));
			else if (dueDate && dueDate < issueDate) {
				next['issue-due'] = t('common:formError.dateOrder', { label: t('finance:invoice.dueDate'), other: t('finance:invoice.issueDate') });
			}
		} else if (dialog === 'receipt') {
			if (!amount.trim()) required('receipt-amount', t('finance:receipt.amountRp'));
			else if (rupiahToMinor(amount) <= 0) next['receipt-amount'] = t('common:formError.min', { label: t('finance:receipt.amountRp'), min: formatIdr(1) });
			if (!receivedDate) required('receipt-date', t('finance:receipt.date'));
		} else if (dialog !== null && !reason.trim()) {
			required('finance-reason', t('finance:reason'));
		}
		return next;
	};
	const summary: TSummaryItem[] = Object.entries(errors).map(([id, text]) => ({ id, text }));
	const errorOf = (id: string) => errors[id];

	const receiptColumns: ColumnDef<DataTableFeatures, TReceipt, CellData>[] = [
		{ accessorKey: 'code', header: t('finance:receipt.code') },
		{
			id: 'date',
			header: t('finance:receipt.date'),
			cell: ({ row }) => formatBusinessDate(row.original.receivedDate, i18n.language),
		},
		{
			id: 'method',
			header: t('finance:receipt.method'),
			cell: ({ row }) => t(`finance:method.${row.original.method}`),
		},
		{
			id: 'reference',
			header: t('finance:receipt.reference'),
			cell: ({ row }) => row.original.reference ?? '—',
		},
		{
			accessorKey: 'amount',
			header: t('finance:receipt.amount'),
			meta: { align: 'right' },
			cell: ({ row }) => formatIdr(row.original.amount),
		},
		{
			id: 'withholding',
			header: t('finance:receipt.withholding'),
			meta: { align: 'right' },
			cell: ({ row }) =>
				row.original.withholdingAmount > 0 ? (
					<div className='flex flex-col items-end'>
						<span>{formatIdr(row.original.withholdingAmount)}</span>
						{row.original.withholdingSlipNumber && (
							<span className='text-muted-foreground text-xs'>
								{t('finance:receipt.slipShort', { number: row.original.withholdingSlipNumber })}
							</span>
						)}
					</div>
				) : (
					'—'
				),
		},
		{
			id: 'actions',
			header: t('common:action.actions'),
			meta: { align: 'right' },
			cell: ({ row }) => (
				<RowActions
					label={t('common:action.actions')}
					actions={[
						{
							key: 'print',
							label: t('common:printDoc.print'),
							icon: Printer,
							onSelect: () =>
								void navigate({
									to: '/sales/invoices/$invoiceId/receipts/$receiptId/print',
									params: { invoiceId, receiptId: row.original.id },
								}),
						},
						{
							key: 'reverse',
							label: t('finance:receipt.reverse'),
							icon: Undo2,
							destructive: true,
							hidden: !(row.original.status === 'posted' && canReverse),
							onSelect: () => open({ reverse: row.original.id }),
						},
					]}
				/>
			),
		},
	];

	return (
		<div className='flex flex-col gap-6'>
			<Link to='/sales/invoices' className='text-sm text-muted-foreground hover:underline'>
				{t('finance:invoices.back')}
			</Link>
			<div className='flex flex-wrap items-start justify-between gap-4'>
				<div>
					<h1 className='text-2xl font-bold'>{data.code ?? t('finance:invoice.draftNumber')}</h1>
					<p className='text-sm text-muted-foreground'>
						{[data.description, data.title].filter(Boolean).join(' · ')}
					</p>
					<div className='mt-2 flex flex-wrap gap-1'>
						<Badge variant={INVOICE_STATUS_VARIANT[data.status]}>{t(`finance:status.${data.status}`)}</Badge>
						{data.termKind && <Badge variant='outline'>{t(`finance:termKind.${data.termKind}`)}</Badge>}
						{isOverdue(data, todayBusinessDate()) && <Badge variant='destructive'>{t('finance:invoice.overdue')}</Badge>}
						{data.project && <ProjectBadge project={data.project} />}
					</div>
				</div>
				<div className='flex flex-wrap gap-2'>
					{data.status !== 'draft' && data.status !== 'void' && (
						<Button
							variant='outline'
							render={<Link to='/sales/invoices/$invoiceId/print' params={{ invoiceId }} />}
							nativeButton={false}
						>
							{t('finance:invoice.print')}
						</Button>
					)}
					{data.status === 'draft' && canIssue && (
						<Button disabled={busy} onClick={() => open('issue')}>
							{t('finance:invoice.issue')}
						</Button>
					)}
					{payable && canReceive && (
						<Button disabled={busy} onClick={() => open('receipt')}>
							<Plus data-icon='inline-start' />
							{t('finance:receipt.add')}
						</Button>
					)}
					{voidable && canVoid && (
						<Button variant='outline' disabled={busy} onClick={() => open('void')}>
							{t('finance:invoice.void')}
						</Button>
					)}
				</div>
			</div>
			{data.status === 'void' && data.voidReason && (
				<p className='text-sm text-muted-foreground'>
					{t('finance:invoice.voidReason')}: {data.voidReason}
				</p>
			)}

			{data.status !== 'draft' && data.status !== 'void' && data.status !== 'cancelled' && (
				<ReceivableAdjustmentsCard invoiceId={invoiceId} outstandingTotal={data.outstandingTotal} open={payable} />
			)}

			{/* B-41: download the invoice PDF or send its link by WhatsApp or email, without n8n. */}
			{canIssue && data.code && ['issued', 'partially_paid', 'paid'].includes(data.status) && (
				<SendDocumentCard
					kind='invoice'
					code={data.code}
					customer={{
						name: data.customerSnapshot?.name ?? '-',
						phone: data.customerSnapshot?.whatsapp ?? data.customerSnapshot?.phone ?? null,
						email: data.customerSnapshot?.email ?? null,
					}}
					shareable
					fetchLink={() => invoiceShareLink(data.id)}
				/>
			)}

			<div className='grid gap-6 lg:grid-cols-2'>
				<Card>
					<CardHeader>
						<CardTitle>{t('finance:invoice.billTo')}</CardTitle>
					</CardHeader>
					<CardContent className='grid gap-3 text-sm sm:grid-cols-2'>
						<Detail label={t('finance:invoice.customer')} value={data.customerSnapshot?.name ?? null} />
						<Detail label={t('sales:quotation.attention')} value={data.order?.attention} />
						<div>
							<div className='text-muted-foreground'>{t('finance:invoice.salesOrder')}</div>
							{data.orderId ? (
								<Link to='/sales/orders/$orderId' params={{ orderId: data.orderId }} className='hover:underline'>
									{data.orderCode}
								</Link>
							) : (
								'-'
							)}
						</div>
						<Detail label={t('finance:invoice.reference')} value={data.quotationCode} />
					</CardContent>
				</Card>
				<Card>
					<CardHeader>
						<CardTitle>{t('finance:invoice.amounts')}</CardTitle>
					</CardHeader>
					<CardContent className='grid gap-3 text-sm sm:grid-cols-2'>
						<Detail label={t('finance:invoice.issueDate')} value={formatBusinessDate(data.issueDate, i18n.language)} />
						<Detail label={t('finance:invoice.dueDate')} value={formatBusinessDate(data.dueDate, i18n.language)} />
						<Detail label={t('finance:invoice.taxBase')} value={formatIdr(data.subtotal)} />
						<Detail
							label={data.vatEnabled ? t('sales:detail.vatAt', { percent: data.vatRateBps / 100 }) : t('sales:detail.noVat')}
							value={formatIdr(data.taxTotal)}
						/>
						<Detail label={t('finance:invoice.grandTotal')} value={formatIdr(data.grandTotal)} />
						<Detail label={t('finance:invoice.outstanding')} value={formatIdr(data.outstandingTotal)} />
					</CardContent>
				</Card>
			</div>

			<GatewayPaymentsCard invoiceId={invoiceId} payable={payable} />

			<Card>
				<CardHeader>
					<CardTitle>{t('finance:receipt.title')}</CardTitle>
					<CardDescription>{t('finance:receipt.help')}</CardDescription>
				</CardHeader>
				<CardContent className='p-0'>
					{data.receipts.length === 0 ? (
						<EmptyState title={t('finance:receipt.empty')} size='sm' />
					) : (
						<DataTable
							columns={receiptColumns}
							data={data.receipts}
							getRowId={(receipt) => receipt.id}
							rowClassName={(receipt) => (receipt.status === 'reversed' ? 'text-muted-foreground line-through' : undefined)}
						/>
					)}
				</CardContent>
			</Card>

			{dialog !== null && (
				<FormDialog
					open
					onOpenChange={(value) => !value && setDialog(null)}
					title={dialogTitle}
					description={dialog === 'receipt' ? t('finance:receipt.addHelp') : undefined}
					className='sm:max-w-lg'
				>
					<form
						noValidate
						className='flex flex-col gap-4 pt-2'
						onSubmit={(event) => {
							event.preventDefault();
							setFormMessage(null);
							const found = validate();
							setErrors(found);
							const first = Object.keys(found)[0];
							if (first) return focusControl(first);
							if (dialog === 'issue') {
								void run(() => issueInvoice(invoiceId, { issueDate, dueDate: dueDate || null }), t('finance:invoice.issued'));
							} else if (dialog === 'void') {
								void run(() => voidInvoice(invoiceId, reason.trim()), t('finance:invoice.voided'));
							} else if (dialog === 'receipt') {
								void run(
									() =>
										addReceipt(invoiceId, {
											amount: rupiahToMinor(amount),
											withholdingAmount: withholding ? rupiahToMinor(withholding) : 0,
											withholdingSlipNumber: withholding ? slipNumber.trim() || null : null,
											receivedDate,
											method,
											reference: reference.trim() || null,
											notes: null,
										}),
									t('finance:receipt.added'),
								);
							} else if (dialog) {
								void run(() => reverseReceipt(dialog.reverse, reason.trim()), t('finance:receipt.reversed'));
							}
						}}
					>
						{dialog === 'void' && <p className='text-sm text-muted-foreground'>{t('finance:invoice.voidHint')}</p>}
						<RequiredLegend />
						<FormErrorSummary items={summary} formMessage={formMessage} />
						<FieldGroup>
							{dialog === 'issue' && (
								<div className='grid gap-4 sm:grid-cols-2'>
									<Field data-invalid={errorOf('issue-date') ? true : undefined}>
										<FieldLabel htmlFor='issue-date' required>
											{t('finance:invoice.issueDate')}
										</FieldLabel>
										<DatePicker id='issue-date' required value={issueDate} onChange={setIssueDate} />
										{errorOf('issue-date') && <FieldError>{errorOf('issue-date')}</FieldError>}
									</Field>
									<Field data-invalid={errorOf('issue-due') ? true : undefined}>
										<FieldLabel htmlFor='issue-due' optional>
											{t('finance:invoice.dueDate')}
										</FieldLabel>
										<DatePicker
											id='issue-due'
											min={issueDate}
											value={dueDate}
											onChange={setDueDate}
											placeholder={t('finance:billing.dueDatePlaceholder')}
										/>
										{errorOf('issue-due') && <FieldError>{errorOf('issue-due')}</FieldError>}
									</Field>
								</div>
							)}
							{dialog === 'receipt' && (
								<>
									<div className='grid gap-4 sm:grid-cols-2'>
										<Field data-invalid={errorOf('receipt-amount') ? true : undefined}>
											<FieldLabel htmlFor='receipt-amount' required>
												{t('finance:receipt.amountRp')}
											</FieldLabel>
											<MoneyInput
												id='receipt-amount'
												aria-invalid={Boolean(errorOf('receipt-amount'))}
												value={amount}
												onValueChange={setAmount}
											/>
											{errorOf('receipt-amount') && <FieldError>{errorOf('receipt-amount')}</FieldError>}
										</Field>
										<Field data-invalid={errorOf('receipt-date') ? true : undefined}>
											<FieldLabel htmlFor='receipt-date' required>
												{t('finance:receipt.date')}
											</FieldLabel>
											<DatePicker id='receipt-date' required value={receivedDate} onChange={setReceivedDate} />
											{errorOf('receipt-date') && <FieldError>{errorOf('receipt-date')}</FieldError>}
										</Field>
									</div>
									<div className='grid gap-4 sm:grid-cols-2'>
										<Field>
											<FieldLabel htmlFor='receipt-method' required>
												{t('finance:receipt.method')}
											</FieldLabel>
											<Select value={method} onValueChange={(value: string | null) => setMethod(value as TReceiptMethod)}>
												<SelectTrigger id='receipt-method' className='w-full'>
													<SelectValue />
												</SelectTrigger>
												<SelectContent>
													{RECEIPT_METHODS.map((value) => (
														<SelectItem key={value} value={value}>
															{t(`finance:method.${value}`)}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										</Field>
										<Field>
											<FieldLabel htmlFor='receipt-reference' optional>{t('finance:receipt.reference')}</FieldLabel>
											<Input
												id='receipt-reference'
												maxLength={100}
												value={reference}
												onChange={(e) => setReference(e.target.value)}
											/>
										</Field>
									</div>
									<div className='grid gap-4 sm:grid-cols-2'>
										<Field>
											<FieldLabel htmlFor='receipt-withholding' optional>
												{t('finance:receipt.withholdingRp')}
											</FieldLabel>
											<MoneyInput id='receipt-withholding' value={withholding} onValueChange={setWithholding} />
											<FieldDescription>{t('finance:receipt.withholdingHint')}</FieldDescription>
										</Field>
										<Field>
											<FieldLabel htmlFor='receipt-slip' optional>
												{t('finance:receipt.slipNumber')}
											</FieldLabel>
											<Input
												id='receipt-slip'
												maxLength={40}
												disabled={!withholding || rupiahToMinor(withholding) === 0}
												value={slipNumber}
												onChange={(e) => setSlipNumber(e.target.value)}
											/>
										</Field>
									</div>
									<p className='text-muted-foreground text-sm'>
										{t('finance:receipt.settles', {
											total: formatIdr((amount ? rupiahToMinor(amount) : 0) + (withholding ? rupiahToMinor(withholding) : 0)),
											outstanding: formatIdr(data.outstandingTotal),
										})}
									</p>
								</>
							)}
							{(dialog === 'void' || (typeof dialog === 'object' && dialog !== null)) && (
								<Field data-invalid={errorOf('finance-reason') ? true : undefined}>
									<FieldLabel htmlFor='finance-reason' required>
										{t('finance:reason')}
									</FieldLabel>
									<Textarea
										id='finance-reason'
										maxLength={1000}
										aria-invalid={Boolean(errorOf('finance-reason'))}
										value={reason}
										onChange={(e) => setReason(e.target.value)}
									/>
									{errorOf('finance-reason') && <FieldError>{errorOf('finance-reason')}</FieldError>}
								</Field>
							)}
						</FieldGroup>
						<DialogFooter>
							<Button type='button' variant='outline' onClick={() => setDialog(null)}>
								{t('common:action.cancel')}
							</Button>
							<Button type='submit' variant={dialog === 'void' || typeof dialog === 'object' ? 'destructive' : 'default'} disabled={busy}>
								{busy ? t('common:action.saving') : dialog === 'receipt' ? t('common:action.save') : dialogTitle}
							</Button>
						</DialogFooter>
					</form>
				</FormDialog>
			)}
		</div>
	);
}
