import { MoneyInput } from '@/components/money-input';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import {
	Card,
	CardAction,
	CardContent,
	CardHeader,
	CardTitle,
} from '@ims-erp/ui/components/card';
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
import { toast } from '@/components/toast';
import { formatIdr, rupiahToMinor } from '@/lib/format';
import {
	billingSummaryQueryOptions,
	createInvoice,
	INVOICE_STATUS_VARIANT,
	type TBillingSummary,
	type TTermInput,
} from '@/lib/invoice-api';
import { usePermission } from '@/lib/use-permission';

/** Billing of one sales order: what is invoiced, paid and left, and its invoices. */
export function BillingCard({ orderId, active }: { orderId: string; active: boolean }) {
	const { t } = useTranslation(['finance', 'common']);
	const canRead = usePermission('invoice.read');
	const canCreate = usePermission('invoice.create');
	const [creating, setCreating] = useState(false);
	const { data } = useQuery(billingSummaryQueryOptions(orderId, canRead));
	if (!canRead || !data) return null;

	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('finance:billing.title')}</CardTitle>
				{active && canCreate && data.remainingToInvoice > 0 && (
					<CardAction>
						<Button size='sm' onClick={() => setCreating(true)}>
							{t('finance:billing.newInvoice')}
						</Button>
					</CardAction>
				)}
			</CardHeader>
			<CardContent className='flex flex-col gap-4 text-sm'>
				<dl className='grid gap-2 sm:grid-cols-4'>
					{(
						[
							['finance:billing.invoiced', data.invoiced],
							['finance:billing.paid', data.paid],
							['finance:billing.outstanding', data.outstanding],
							['finance:billing.remaining', data.remainingToInvoice],
						] as const
					).map(([key, value]) => (
						<div key={key}>
							<dt className='text-muted-foreground'>{t(key)}</dt>
							<dd className='font-medium'>{formatIdr(value)}</dd>
						</div>
					))}
				</dl>
				{data.invoices.length > 0 && (
					<ul className='flex flex-col gap-2'>
						{data.invoices.map((invoice) => (
							<li key={invoice.id} className='flex flex-wrap items-center justify-between gap-2'>
								<Link to='/sales/invoices/$invoiceId' params={{ invoiceId: invoice.id }} className='hover:underline'>
									{invoice.code ?? t('finance:invoice.draftNumber')} · {invoice.description}
								</Link>
								<span className='flex items-center gap-2'>
									<Badge variant={INVOICE_STATUS_VARIANT[invoice.status]}>{t(`finance:status.${invoice.status}`)}</Badge>
									{formatIdr(invoice.grandTotal)}
								</span>
							</li>
						))}
					</ul>
				)}
			</CardContent>
			{creating && <CreateInvoiceDialog summary={data} onClose={() => setCreating(false)} />}
		</Card>
	);
}

type TMode = 'next' | 'percentage' | 'amount' | 'remaining';

/**
 * Drafts the invoice of one billing term (free terms; the server computes the
 * amounts). P7-6 form pattern (U-7a F9): the percentage or amount of the
 * chosen mode is checked here on save; the server repeats every check.
 */
function CreateInvoiceDialog({ summary, onClose }: { summary: TBillingSummary; onClose: () => void }) {
	const { t } = useTranslation(['finance', 'common']);
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const [mode, setMode] = useState<TMode>(summary.nextTerm ? 'next' : 'remaining');
	const [percent, setPercent] = useState('');
	const [amount, setAmount] = useState('');
	const [description, setDescription] = useState('');
	const [dueDate, setDueDate] = useState('');
	const [errors, setErrors] = useState<Partial<Record<'invoice-percent' | 'invoice-amount', string>>>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	const term = (): TTermInput =>
		mode === 'percentage'
			? { mode, bps: Math.round(Number(percent) * 100) }
			: mode === 'amount'
				? { mode, total: rupiahToMinor(amount) }
				: { mode };

	function validate() {
		const next: typeof errors = {};
		if (mode === 'percentage') {
			const label = t('finance:billing.percent');
			const value = Number(percent);
			if (percent.trim() === '') next['invoice-percent'] = t('common:formError.required', { label });
			else if (!Number.isFinite(value) || value <= 0) next['invoice-percent'] = t('common:formError.min', { label, min: '0,01' });
			else if (value > 100) next['invoice-percent'] = t('common:formError.max', { label, max: '100' });
		}
		if (mode === 'amount') {
			const label = t('finance:billing.amount');
			if (amount.trim() === '') next['invoice-amount'] = t('common:formError.required', { label });
			else if (rupiahToMinor(amount) <= 0) next['invoice-amount'] = t('common:formError.min', { label, min: formatIdr(1) });
		}
		return next;
	}

	const summaryItems: TSummaryItem[] = Object.entries(errors).flatMap(([id, text]) => (text ? [{ id, text }] : []));

	return (
		<FormDialog open onOpenChange={(open) => !open && onClose()} title={t('finance:billing.newInvoice')} className='sm:max-w-lg'>
			<form
				noValidate
				className='flex flex-col gap-4 pt-2'
				onSubmit={async (event) => {
					event.preventDefault();
					setFormMessage(null);
					const found = validate();
					setErrors(found);
					const first = Object.keys(found)[0];
					if (first) return focusControl(first);
					setBusy(true);
					try {
						const invoice = await createInvoice({
							orderId: summary.orderId,
							term: term(),
							description: description.trim() || null,
							dueDate: dueDate || null,
							notes: null,
						});
						await queryClient.invalidateQueries({ queryKey: ['finance'] });
						toast.success(t('finance:billing.created'));
						void navigate({ to: '/sales/invoices/$invoiceId', params: { invoiceId: invoice.id } });
					} catch (cause) {
						setFormMessage(cause instanceof Error ? cause.message : t('common:error.failed'));
					} finally {
						setBusy(false);
					}
				}}
			>
				<p className='text-sm text-muted-foreground'>
					{t('finance:billing.remainingHint', { amount: formatIdr(summary.remainingToInvoice) })}
				</p>
				<RequiredLegend />
				<FormErrorSummary items={summaryItems} formMessage={formMessage} />
				<FieldGroup>
					<Field>
						<FieldLabel htmlFor='invoice-term' required>
							{t('finance:billing.term')}
						</FieldLabel>
						<Select
							value={mode}
							onValueChange={(value: string | null) => {
								setMode(value as TMode);
								setErrors({});
							}}
						>
							<SelectTrigger id='invoice-term' className='w-full'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{summary.nextTerm && (
									<SelectItem value='next'>{t('finance:billing.mode.next', { term: summary.nextTerm.description })}</SelectItem>
								)}
								<SelectItem value='percentage'>{t('finance:billing.mode.percentage')}</SelectItem>
								<SelectItem value='amount'>{t('finance:billing.mode.amount')}</SelectItem>
								<SelectItem value='remaining'>{t('finance:billing.mode.remaining')}</SelectItem>
							</SelectContent>
						</Select>
					</Field>
					{mode === 'percentage' && (
						<Field data-invalid={errors['invoice-percent'] ? true : undefined}>
							<FieldLabel htmlFor='invoice-percent' required>
								{t('finance:billing.percent')}
							</FieldLabel>
							<Input
								id='invoice-percent'
								type='number'
								min='0.01'
								max='100'
								step='0.01'
								inputMode='decimal'
								aria-invalid={Boolean(errors['invoice-percent'])}
								value={percent}
								onChange={(e) => setPercent(e.target.value)}
							/>
							{errors['invoice-percent'] && <FieldError>{errors['invoice-percent']}</FieldError>}
						</Field>
					)}
					{mode === 'amount' && (
						<Field data-invalid={errors['invoice-amount'] ? true : undefined}>
							<FieldLabel htmlFor='invoice-amount' required>
								{t('finance:billing.amount')}
							</FieldLabel>
							<MoneyInput id='invoice-amount' aria-invalid={Boolean(errors['invoice-amount'])} value={amount} onValueChange={setAmount} />
							{errors['invoice-amount'] ? (
								<FieldError>{errors['invoice-amount']}</FieldError>
							) : (
								<FieldDescription>{t('finance:billing.amountHint')}</FieldDescription>
							)}
						</Field>
					)}
					<Field>
						<FieldLabel htmlFor='invoice-description' optional>
							{t('finance:invoice.description')}
						</FieldLabel>
						<Input
							id='invoice-description'
							maxLength={200}
							value={description}
							placeholder={mode === 'next' ? summary.nextTerm?.description : undefined}
							onChange={(e) => setDescription(e.target.value)}
						/>
						<FieldDescription>{t('finance:billing.descriptionHint')}</FieldDescription>
					</Field>
					<Field>
						<FieldLabel htmlFor='invoice-due' optional>
							{t('finance:invoice.dueDate')}
						</FieldLabel>
						<DatePicker id='invoice-due' value={dueDate} onChange={setDueDate} placeholder={t('finance:billing.dueDatePlaceholder')} />
					</Field>
				</FieldGroup>
				<DialogFooter>
					<Button type='button' variant='outline' onClick={onClose}>
						{t('common:action.cancel')}
					</Button>
					<Button type='submit' disabled={busy}>
						{busy ? t('common:action.saving') : t('finance:billing.createDraft')}
					</Button>
				</DialogFooter>
			</form>
		</FormDialog>
	);
}
