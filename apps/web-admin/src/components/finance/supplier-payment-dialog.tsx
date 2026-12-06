import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { FieldLabel } from '@/components/form/field-label';
import { MoneyInput } from '@/components/money-input';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
import {
	billsQueryOptions,
	cashBankAccountsQueryOptions,
	createPayment,
	type TSupplierBill,
	toMajorInput,
	toMinor,
} from '@/lib/finance-api';
import { formatAmount, formatBusinessDate } from '@/lib/format';
import { supplierCompaniesQueryOptions } from '@/lib/supplier-api';
import { taxTypesQueryOptions } from '@/lib/tax-api';

const NONE = 'none';

const formatMoney = (minor: number) => formatAmount(minor);

/** Bill statuses a payment may settle (the backend refuses the others). */
const PAYABLE_BILL_STATUSES = ['approved', 'partially_paid'] as const;

/**
 * Suggested PPh (M09-3): `rate × DPP allocated`, where the DPP share of each
 * allocation is `amount × subtotal / grandTotal` (VAT is not a PPh base).
 * Rounded to whole minor units.
 */
export function suggestWithholding(
	rate: number,
	lines: Array<{ amount: number; subtotal: number; grandTotal: number }>,
): number {
	if (!(rate > 0)) return 0;
	const base = lines.reduce(
		(sum, line) => sum + (line.grandTotal > 0 ? (line.amount * line.subtotal) / line.grandTotal : line.amount),
		0,
	);
	return Math.round((base * rate) / 100);
}

/**
 * Drafts a supplier payment from Payables (M09-3, OB3): one supplier, the
 * open bills it settles with the amount per bill, the cash/bank account and
 * the PPh withheld (ERP-0140). The draft is then submitted, approved and
 * executed in the supplier payments table; one person may do every step and
 * each step is audited (OB7).
 */
export function SupplierPaymentDialog({ onClose }: { onClose: () => void }) {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const [supplierId, setSupplierId] = useState(NONE);
	const [accountId, setAccountId] = useState(NONE);
	const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
	const [method, setMethod] = useState<'bank_transfer' | 'cash'>('bank_transfer');
	const [reference, setReference] = useState('');
	/** Selected bill id -> amount typed (major-unit string). */
	const [selected, setSelected] = useState<Record<string, string>>({});
	const [taxId, setTaxId] = useState(NONE);
	/** null = follow the suggestion; a string = typed by the user. */
	const [whtTyped, setWhtTyped] = useState<string | null>(null);
	const [taxObjectCode, setTaxObjectCode] = useState('');

	const suppliers = useQuery(supplierCompaniesQueryOptions({ status: 'active', limit: 100 }));
	const accounts = useQuery(cashBankAccountsQueryOptions());
	const taxes = useQuery(taxTypesQueryOptions({ page: 1, limit: 100 }));
	const billQueries = useQueries({
		queries: PAYABLE_BILL_STATUSES.map((status) => ({
			...billsQueryOptions({ page: 1, limit: 100, status, supplierCompanyId: supplierId }),
			enabled: supplierId !== NONE,
		})),
	});
	const approvedRows = billQueries[0]?.data?.data;
	const partialRows = billQueries[1]?.data?.data;
	const openBills = useMemo<TSupplierBill[]>(
		() =>
			[...(approvedRows ?? []), ...(partialRows ?? [])]
				.filter((bill) => bill.outstandingTotal > 0)
				.sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999')),
		[approvedRows, partialRows],
	);
	const billsLoading = supplierId !== NONE && billQueries.some((query) => query.isPending);
	const pphTaxes = (taxes.data?.data ?? []).filter((tax) => tax.taxType === 'pph' && tax.isActive);
	const tax = pphTaxes.find((row) => row.id === taxId);

	const lines = openBills
		.filter((bill) => bill.id in selected)
		.map((bill) => ({ bill, amount: toMinor(selected[bill.id] ?? '') }));
	const gross = lines.reduce((sum, line) => sum + line.amount, 0);
	const suggested = tax
		? suggestWithholding(
				Number.parseFloat(tax.rate),
				lines.map((line) => ({ amount: line.amount, subtotal: line.bill.subtotal, grandTotal: line.bill.grandTotal })),
			)
		: 0;
	const withheld = tax ? (whtTyped === null ? suggested : toMinor(whtTyped)) : 0;
	const net = gross - withheld;

	const lineErrors = lines.filter((line) => line.amount <= 0 || line.amount > line.bill.outstandingTotal);
	const whtInvalid = tax != null && (withheld <= 0 || withheld >= gross);
	const valid =
		supplierId !== NONE &&
		accountId !== NONE &&
		lines.length > 0 &&
		lineErrors.length === 0 &&
		gross > 0 &&
		!whtInvalid;

	const save = useMutation({
		mutationFn: () =>
			createPayment({
				paymentType: 'disbursement',
				counterpartyType: 'supplier',
				counterpartyId: supplierId,
				amount: gross,
				paymentMethod: method,
				paymentDate: date,
				cashBankAccountId: accountId,
				referenceNumber: reference.trim() || null,
				allocations: lines.map((line) => ({ payableType: 'supplier_bill', payableId: line.bill.id, amount: line.amount })),
				withholding: tax ? { taxId: tax.id, amount: withheld, taxObjectCode: taxObjectCode.trim() || null } : null,
			}),
		onSuccess: () => {
			toast.success(t('finance:supplierPayment.drafted'));
			void queryClient.invalidateQueries({ queryKey: ['payments'] });
			onClose();
		},
		onError: (error: Error) => toast.error(error.message),
	});

	const toggleBill = (bill: TSupplierBill, checked: boolean) => {
		setSelected((current) => {
			const next = { ...current };
			if (checked) next[bill.id] = toMajorInput(bill.outstandingTotal);
			else delete next[bill.id];
			return next;
		});
	};

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-2xl'>
				<form
					className='flex flex-col gap-4'
					onSubmit={(event) => {
						event.preventDefault();
						if (valid) save.mutate();
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('finance:supplierPayment.title')}</DialogTitle>
						<DialogDescription>{t('finance:supplierPayment.hint')}</DialogDescription>
					</DialogHeader>

					<Field>
						<FieldLabel htmlFor='sup-pay-supplier' required>
							{t('finance:aging.party.supplier')}
						</FieldLabel>
						<Select
							value={supplierId}
							onValueChange={(next: string | null) => {
								setSupplierId(next ?? NONE);
								setSelected({});
								setWhtTyped(null);
							}}
						>
							<SelectTrigger id='sup-pay-supplier'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value={NONE}>{t('finance:supplierPayment.pickSupplier')}</SelectItem>
								{suppliers.data?.data.map((row) => (
									<SelectItem key={row.id} value={row.id}>
										{row.code} — {row.name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						<FieldDescription>{t('finance:supplierPayment.supplierHint')}</FieldDescription>
					</Field>

					<div className='space-y-2'>
						<p className='text-sm font-medium'>{t('finance:supplierPayment.bills')}</p>
						<p className='text-muted-foreground text-xs'>{t('finance:supplierPayment.billsHint')}</p>
						{supplierId === NONE ? null : billsLoading ? (
							<p className='text-muted-foreground text-sm'>{t('common:state.loading')}</p>
						) : openBills.length === 0 ? (
							<p className='text-muted-foreground text-sm'>{t('finance:supplierPayment.noOpenBills')}</p>
						) : (
							<table className='w-full text-sm'>
								<thead>
									<tr className='text-muted-foreground text-left text-xs'>
										<th className='w-8 py-1' />
										<th className='py-1'>{t('finance:common.code')}</th>
										<th className='py-1'>{t('finance:bills.dueDate')}</th>
										<th className='py-1 text-right'>{t('finance:bills.outstanding')}</th>
										<th className='py-1 text-right' title={t('finance:supplierPayment.payAmountHint')}>
											{t('finance:supplierPayment.payAmount')}
										</th>
									</tr>
								</thead>
								<tbody>
									{openBills.map((bill) => {
										const checked = bill.id in selected;
										const amount = toMinor(selected[bill.id] ?? '');
										const tooMuch = checked && (amount <= 0 || amount > bill.outstandingTotal);
										return (
											<tr key={bill.id} className='border-t'>
												<td className='py-1'>
													<Checkbox
														aria-label={bill.code}
														checked={checked}
														onCheckedChange={(next: boolean) => toggleBill(bill, next)}
													/>
												</td>
												<td className='py-1 font-mono text-xs'>{bill.code}</td>
												<td className='py-1'>{formatBusinessDate(bill.dueDate, i18n.language)}</td>
												<td className='py-1 text-right'>{formatMoney(bill.outstandingTotal)}</td>
												<td className='py-1'>
													<MoneyInput
														aria-label={t('finance:supplierPayment.payAmount')}
														aria-invalid={tooMuch || undefined}
														disabled={!checked}
														value={checked ? (selected[bill.id] ?? '') : ''}
														onValueChange={(value) => {
															setSelected((current) => ({ ...current, [bill.id]: value }));
															setWhtTyped(null);
														}}
													/>
													{tooMuch ? (
														<p className='text-destructive mt-1 text-xs'>{t('finance:supplierPayment.amountRule')}</p>
													) : null}
												</td>
											</tr>
										);
									})}
								</tbody>
							</table>
						)}
					</div>

					<div className='grid gap-3 sm:grid-cols-2'>
						<Field>
							<FieldLabel htmlFor='sup-pay-account' required>
								{t('finance:payments.cashAccount')}
							</FieldLabel>
							<Select value={accountId} onValueChange={(next: string | null) => setAccountId(next ?? NONE)}>
								<SelectTrigger id='sup-pay-account'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value={NONE}>{t('finance:common.none')}</SelectItem>
									{(accounts.data ?? [])
										.filter((account) => account.isActive)
										.map((account) => (
											<SelectItem key={account.id} value={account.id}>
												{account.code} — {account.name}
											</SelectItem>
										))}
								</SelectContent>
							</Select>
							<FieldDescription>{t('finance:supplierPayment.accountHint')}</FieldDescription>
						</Field>
						<Field>
							<FieldLabel htmlFor='sup-pay-method'>{t('finance:payments.method')}</FieldLabel>
							<Select
								value={method}
								onValueChange={(next: string | null) => setMethod(next === 'cash' ? 'cash' : 'bank_transfer')}
							>
								<SelectTrigger id='sup-pay-method'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value='bank_transfer'>{t('finance:payments.method.bank_transfer')}</SelectItem>
									<SelectItem value='cash'>{t('finance:payments.method.cash')}</SelectItem>
								</SelectContent>
							</Select>
						</Field>
						<Field>
							<FieldLabel htmlFor='sup-pay-date' required>
								{t('finance:common.date')}
							</FieldLabel>
							<DatePicker value={date} onChange={setDate} />
							<FieldDescription>{t('finance:supplierPayment.dateHint')}</FieldDescription>
						</Field>
						<Field>
							<FieldLabel htmlFor='sup-pay-ref'>{t('finance:employeePayment.reference')}</FieldLabel>
							<Input id='sup-pay-ref' value={reference} onChange={(event) => setReference(event.target.value)} />
						</Field>
					</div>

					<div className='grid gap-3 sm:grid-cols-3'>
						<Field>
							<FieldLabel htmlFor='sup-pay-tax'>{t('finance:supplierPayment.withholdingTax')}</FieldLabel>
							<Select
								value={taxId}
								onValueChange={(next: string | null) => {
									setTaxId(next ?? NONE);
									setWhtTyped(null);
								}}
							>
								<SelectTrigger id='sup-pay-tax'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value={NONE}>{t('finance:supplierPayment.noWithholding')}</SelectItem>
									{pphTaxes.map((row) => (
										<SelectItem key={row.id} value={row.id}>
											{row.code} — {row.name}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							<FieldDescription>{t('finance:supplierPayment.withholdingTaxHint')}</FieldDescription>
						</Field>
						<Field>
							<FieldLabel htmlFor='sup-pay-wht'>{t('finance:supplierPayment.withholdingAmount')}</FieldLabel>
							<MoneyInput
								id='sup-pay-wht'
								disabled={!tax}
								aria-invalid={whtInvalid || undefined}
								value={tax ? (whtTyped ?? toMajorInput(suggested)) : ''}
								onValueChange={setWhtTyped}
							/>
							<FieldDescription className={whtInvalid ? 'text-destructive' : undefined}>
								{t('finance:supplierPayment.withholdingAmountHint')}
							</FieldDescription>
						</Field>
						<Field>
							<FieldLabel htmlFor='sup-pay-object'>{t('finance:supplierPayment.taxObjectCode')}</FieldLabel>
							<Input
								id='sup-pay-object'
								disabled={!tax}
								maxLength={20}
								placeholder='24-104-14'
								value={taxObjectCode}
								onChange={(event) => setTaxObjectCode(event.target.value)}
							/>
							<FieldDescription>{t('finance:supplierPayment.taxObjectCodeHint')}</FieldDescription>
						</Field>
					</div>

					<dl className='bg-muted/40 grid grid-cols-3 gap-2 rounded-md p-3 text-sm'>
						<div>
							<dt className='text-muted-foreground text-xs'>{t('finance:supplierPayment.gross')}</dt>
							<dd className='font-medium'>{formatMoney(gross)}</dd>
						</div>
						<div>
							<dt className='text-muted-foreground text-xs'>{t('finance:supplierPayment.withheld')}</dt>
							<dd className='font-medium'>{formatMoney(withheld)}</dd>
						</div>
						<div>
							<dt className='text-muted-foreground text-xs'>{t('finance:supplierPayment.net')}</dt>
							<dd className='font-medium'>{formatMoney(net)}</dd>
						</div>
					</dl>

					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={!valid || save.isPending}>
							{t('finance:supplierPayment.create')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
