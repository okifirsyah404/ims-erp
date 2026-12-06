import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { Separator } from '@ims-erp/ui/components/separator';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { MoneyInput } from '@/components/money-input';
import {
	toMinor,
	type TCashBankAccount,
} from '@/lib/finance-api';
import { focusControl } from '@/lib/form-validation';
import { minorToRupiah } from '@/lib/format';
import { AccountCombobox } from './account-combobox';
import { POSTABLE_ACCOUNT_FILTER } from './account-picker';

/** Values the create/edit dialog hands to the caller (money already in minor units). */
export type TCashBankFormValues = {
	code: string;
	name: string;
	accountType: string;
	bankName: string | null;
	accountNumber: string | null;
	accountHolder: string | null;
	invoiceUsage: 'vat' | 'non_vat' | null;
	isPrimary: boolean;
	openingBalance: number;
	glAccountId: string | null;
};

const NONE = 'none';

const ACCOUNT_TYPE_VALUES = ['bank', 'cash', 'ewallet', 'clearing'] as const;

/** Field errors of the dialog, by control id. */
type TCashBankErrors = Partial<Record<'cash-bank-code' | 'cash-bank-name', string>>;

function FormSection({
	title,
	description,
	children,
}: {
	title: string;
	description: string;
	children: React.ReactNode;
}) {
	return (
		<section className='flex flex-col gap-3'>
			<div>
				<h3 className='text-sm font-medium'>{title}</h3>
				<p className='text-xs text-muted-foreground'>{description}</p>
			</div>
			<div className='grid gap-4 sm:grid-cols-2'>{children}</div>
		</section>
	);
}

/** Whether an edit changes anything the update endpoint stores (F18). */
function changedFrom(account: TCashBankAccount, values: TCashBankFormValues): boolean {
	return (
		values.name !== account.name ||
		values.bankName !== (account.bankName ?? null) ||
		values.accountNumber !== (account.accountNumber ?? null) ||
		values.accountHolder !== (account.accountHolder ?? null) ||
		values.invoiceUsage !== (account.invoiceUsage ?? null) ||
		values.isPrimary !== account.isPrimary ||
		values.glAccountId !== (account.glAccountId ?? null)
	);
}

/**
 * Create/edit dialog for a treasury cash/bank account (M09 F3).
 *
 * @remarks
 * The invoice fields (`accountNumber`, `accountHolder`, `invoiceUsage`,
 * `isPrimary`) are what the invoice print reads to pick a bank block
 * (`invoice-document.tsx`), so they live in the form rather than only in the
 * seeder. `code` is immutable after create. Opening balance is create-only and
 * informational (the GL stays the source of truth). P7-6 form pattern (U-7f,
 * F17/F18): `*` on required fields, Save disabled only while saving, errors
 * under each field and summed up at the top, a server refusal (`formMessage`)
 * kept on the form; an edit that changes nothing says so instead of sending.
 */
export function CashBankFormDialog({
	account,
	submitting,
	formMessage = null,
	onClose,
	onSave,
}: {
	account: TCashBankAccount | null;
	submitting: boolean;
	/** The last server refusal, shown at the top of the form. */
	formMessage?: string | null;
	onClose: () => void;
	onSave: (values: TCashBankFormValues) => void;
}) {
	const { t } = useTranslation(['finance', 'common']);
	const editing = account !== null;

	const [code, setCode] = useState(account?.code ?? '');
	const [name, setName] = useState(account?.name ?? '');
	const [accountType, setAccountType] = useState(account?.accountType ?? 'bank');
	const [bankName, setBankName] = useState(account?.bankName ?? '');
	const [accountNumber, setAccountNumber] = useState(account?.accountNumber ?? '');
	const [accountHolder, setAccountHolder] = useState(account?.accountHolder ?? '');
	const [invoiceUsage, setInvoiceUsage] = useState(account?.invoiceUsage ?? NONE);
	const [isPrimary, setIsPrimary] = useState(account?.isPrimary ?? false);
	const [openingBalance, setOpeningBalance] = useState(
		account ? minorToRupiah(account.openingBalance) : '',
	);
	const [glAccountId, setGlAccountId] = useState(account?.glAccountId ?? NONE);
	const [errors, setErrors] = useState<TCashBankErrors>({});
	const [localMessage, setLocalMessage] = useState<string | null>(null);

	function validate(): TCashBankErrors {
		const next: TCashBankErrors = {};
		if (!code.trim()) next['cash-bank-code'] = t('common:formError.required', { label: t('finance:common.code') });
		if (!name.trim()) next['cash-bank-name'] = t('common:formError.required', { label: t('finance:common.name') });
		return next;
	}

	const summary: TSummaryItem[] = Object.entries(errors).flatMap(([id, text]) => (text ? [{ id, text }] : []));

	return (
		<FormDialog
			open
			onOpenChange={(open) => !open && onClose()}
			title={editing ? t('finance:cashBank.edit') : t('finance:cashBank.create')}
			className='sm:max-w-2xl'
		>
			<form
				noValidate
				className='flex flex-col gap-5 pt-2'
				onSubmit={(event) => {
					event.preventDefault();
					setLocalMessage(null);
					const found = validate();
					setErrors(found);
					const first = Object.keys(found)[0];
					if (first) return focusControl(first);
					const text = (value: string) => value.trim() || null;
					const values: TCashBankFormValues = {
						code: code.trim().toUpperCase(),
						name: name.trim(),
						accountType,
						bankName: text(bankName),
						accountNumber: text(accountNumber),
						accountHolder: text(accountHolder),
						invoiceUsage:
							invoiceUsage === NONE
								? null
								: (invoiceUsage as 'vat' | 'non_vat'),
						isPrimary,
						openingBalance: toMinor(openingBalance),
						glAccountId: glAccountId === NONE ? null : glAccountId,
					};
					if (account && !changedFrom(account, values)) {
						setLocalMessage(t('finance:form.noChanges'));
						return;
					}
					onSave(values);
				}}
			>
				<RequiredLegend />
				<FormErrorSummary items={summary} formMessage={localMessage ?? formMessage} />

				<FormSection
					title={t('finance:cashBank.identity')}
					description={t('finance:cashBank.identityDescription')}
				>
					<Field data-invalid={errors['cash-bank-code'] ? true : undefined}>
						<FieldLabel htmlFor='cash-bank-code' required={!editing}>
							{t('finance:common.code')}
						</FieldLabel>
						<Input
							id='cash-bank-code'
							maxLength={32}
							className='font-mono uppercase'
							aria-invalid={Boolean(errors['cash-bank-code'])}
							value={code}
							disabled={editing}
							onChange={(event) => setCode(event.target.value)}
						/>
						{editing ? (
							<FieldDescription>
								{t('finance:cashBank.codeImmutable')}
							</FieldDescription>
						) : null}
						{errors['cash-bank-code'] && <FieldError>{errors['cash-bank-code']}</FieldError>}
					</Field>
					<Field data-invalid={errors['cash-bank-name'] ? true : undefined}>
						<FieldLabel htmlFor='cash-bank-name' required>
							{t('finance:common.name')}
						</FieldLabel>
						<Input
							id='cash-bank-name'
							maxLength={200}
							aria-invalid={Boolean(errors['cash-bank-name'])}
							value={name}
							onChange={(event) => setName(event.target.value)}
						/>
						{errors['cash-bank-name'] && <FieldError>{errors['cash-bank-name']}</FieldError>}
					</Field>
					<Field>
						<FieldLabel htmlFor='cash-bank-type' required>
							{t('finance:cashBank.accountType')}
						</FieldLabel>
						<Select
							disabled={Boolean(account)}
							value={accountType}
							onValueChange={(value: string | null) =>
								setAccountType(value ?? 'bank')
							}
						>
							<SelectTrigger id='cash-bank-type' className='w-full'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{ACCOUNT_TYPE_VALUES.map((value) => (
									<SelectItem key={value} value={value}>
										{t(`finance:accountType.${value}`)}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</Field>
					<Field>
						<FieldLabel htmlFor='cash-bank-gl' optional>
							{t('finance:cashBank.glLink')}
						</FieldLabel>
						<AccountCombobox
							id='cash-bank-gl'
							value={glAccountId === NONE ? null : glAccountId}
							filter={POSTABLE_ACCOUNT_FILTER}
							clearable
							onChange={(gl) => setGlAccountId(gl?.id ?? NONE)}
						/>
						<FieldDescription>
							{t('finance:cashBank.glLinkRequired')}{' '}
							{t('finance:accountPicker.hintPostable')}
						</FieldDescription>
					</Field>
					{editing ? null : (
						<Field>
							<FieldLabel htmlFor='cash-bank-opening' optional>
								{t('finance:cashBank.openingBalance')}
							</FieldLabel>
							<MoneyInput
								id='cash-bank-opening'
								value={openingBalance}
								onValueChange={setOpeningBalance}
							/>
							<FieldDescription>{t('finance:cashBank.openingBalanceHint')}</FieldDescription>
						</Field>
					)}
				</FormSection>

				<Separator />

				<FormSection
					title={t('finance:cashBank.bankDetails')}
					description={t('finance:cashBank.bankDetailsDescription')}
				>
					<Field>
						<FieldLabel htmlFor='cash-bank-bank-name' optional>
							{t('finance:cashBank.bankName')}
						</FieldLabel>
						<Input
							id='cash-bank-bank-name'
							maxLength={200}
							value={bankName}
							onChange={(event) => setBankName(event.target.value)}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor='cash-bank-number' optional>
							{t('finance:cashBank.accountNumber')}
						</FieldLabel>
						<Input
							id='cash-bank-number'
							inputMode='numeric'
							maxLength={100}
							value={accountNumber}
							onChange={(event) => setAccountNumber(event.target.value)}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor='cash-bank-holder' optional>
							{t('finance:cashBank.accountHolder')}
						</FieldLabel>
						<Input
							id='cash-bank-holder'
							maxLength={200}
							value={accountHolder}
							onChange={(event) => setAccountHolder(event.target.value)}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor='cash-bank-usage' optional>
							{t('finance:cashBank.invoiceUsage')}
						</FieldLabel>
						<Select
							value={invoiceUsage}
							onValueChange={(value: string | null) =>
								setInvoiceUsage(value ?? NONE)
							}
						>
							<SelectTrigger id='cash-bank-usage' className='w-full'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value={NONE}>{t('finance:common.none')}</SelectItem>
								<SelectItem value='vat'>
									{t('finance:cashBank.invoiceUsage.vat')}
								</SelectItem>
								<SelectItem value='non_vat'>
									{t('finance:cashBank.invoiceUsage.nonVat')}
								</SelectItem>
							</SelectContent>
						</Select>
					</Field>
					<Field orientation='horizontal' className='sm:col-span-2'>
						<Checkbox
							id='cash-bank-primary'
							checked={isPrimary}
							disabled={invoiceUsage === NONE}
							onCheckedChange={(checked) => setIsPrimary(checked === true)}
						/>
						<div className='flex flex-col gap-1'>
							<FieldLabel htmlFor='cash-bank-primary'>
								{t('finance:cashBank.isPrimary')}
							</FieldLabel>
							<FieldDescription>
								{t('finance:cashBank.isPrimaryHint')}
							</FieldDescription>
						</div>
					</Field>
				</FormSection>

				<DialogFooter>
					<Button type='button' variant='outline' onClick={onClose}>
						{t('common:action.cancel')}
					</Button>
					<Button type='submit' disabled={submitting}>
						{submitting ? t('common:action.saving') : t('common:action.save')}
					</Button>
				</DialogFooter>
			</form>
		</FormDialog>
	);
}
