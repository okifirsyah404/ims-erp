import { useCallback, useState } from 'react';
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
import { Textarea } from '@ims-erp/ui/components/textarea';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import {
	ACCOUNT_TYPES,
	CASH_FLOW_CATEGORIES,
	type TAccount,
	type TAccountType,
	type TCashFlowCategory,
} from '@/lib/finance-api';
import { focusControl } from '@/lib/form-validation';
import { AccountCombobox } from './account-combobox';

/** Values the create/edit dialog hands to the caller. */
export type TAccountFormValues = {
	code: string;
	name: string;
	accountType: TAccountType;
	normalBalance: 'debit' | 'credit';
	parentAccountId: string | null;
	isPostable: boolean;
	cashFlowCategory: TCashFlowCategory | null;
	description: string | null;
};

const NONE = 'none';

/** Field errors of the dialog, by control id. */
type TAccountErrors = Partial<Record<'account-code' | 'account-name', string>>;

/** Whether an edit changes anything the update endpoint stores (F27). */
function changedFrom(account: TAccount, values: TAccountFormValues): boolean {
	return (
		values.name !== account.name ||
		values.isPostable !== account.isPostable ||
		values.cashFlowCategory !== (account.cashFlowCategory ?? null) ||
		values.description !== (account.description ?? null)
	);
}

/** One titled form section (the supplier form's pattern). */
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

/**
 * Create/edit dialog for a chart-of-accounts row (M09 F2).
 *
 * @remarks
 * `code`, `accountType` and `normalBalance` are immutable after create: the
 * backend's update contract accepts neither, and the code is the stable key
 * the posting service resolves. The dialog shows them disabled with a hint
 * instead of pretending they are editable. P7-6 form pattern (U-7f, F26/F27):
 * `*` on required fields, Save disabled only while saving, errors under each
 * field and summed up at the top, a server refusal (`formMessage`) kept on the
 * form; an edit that changes nothing says so instead of sending.
 */
export function AccountFormDialog({
	account,
	submitting,
	formMessage = null,
	onClose,
	onSave,
}: {
	account: TAccount | null;
	submitting: boolean;
	/** The last server refusal, shown at the top of the form. */
	formMessage?: string | null;
	onClose: () => void;
	onSave: (values: TAccountFormValues) => void;
}) {
	const { t } = useTranslation(['finance', 'common']);
	const editing = account !== null;

	const [code, setCode] = useState(account?.code ?? '');
	const [name, setName] = useState(account?.name ?? '');
	const [accountType, setAccountType] = useState<TAccountType>(
		account?.accountType ?? 'asset',
	);
	const [normalBalance, setNormalBalance] = useState<'debit' | 'credit'>(
		account?.normalBalance ?? 'debit',
	);
	const [parentAccountId, setParentAccountId] = useState(
		account?.parentAccountId ?? NONE,
	);
	const [isPostable, setIsPostable] = useState(account?.isPostable ?? true);
	const [cashFlowCategory, setCashFlowCategory] = useState(
		account?.cashFlowCategory ?? NONE,
	);
	const [description, setDescription] = useState(account?.description ?? '');
	const [errors, setErrors] = useState<TAccountErrors>({});
	const [localMessage, setLocalMessage] = useState<string | null>(null);

	function validate(): TAccountErrors {
		const next: TAccountErrors = {};
		if (!code.trim()) next['account-code'] = t('common:formError.required', { label: t('finance:accounts.code') });
		if (!name.trim()) next['account-name'] = t('common:formError.required', { label: t('finance:common.name') });
		return next;
	}

	const summary: TSummaryItem[] = Object.entries(errors).flatMap(([id, text]) => (text ? [{ id, text }] : []));

	// Parents are searched unfiltered: the table's own filters are not what the
	// hierarchy means. An account is never its own parent.
	const excludeSelf = useCallback((row: TAccount) => row.id === account?.id, [account?.id]);

	return (
		<FormDialog
			open
			onOpenChange={(open) => !open && onClose()}
			title={editing ? t('finance:accounts.edit') : t('finance:accounts.create')}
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
						const values: TAccountFormValues = {
							code: code.trim().toUpperCase(),
							name: name.trim(),
							accountType,
							normalBalance,
							parentAccountId: parentAccountId === NONE ? null : parentAccountId,
							isPostable,
							cashFlowCategory:
								cashFlowCategory === NONE
									? null
									: (cashFlowCategory as TCashFlowCategory),
							description: description.trim() || null,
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
						title={t('finance:accounts.identity')}
						description={t('finance:accounts.identityDescription')}
					>
						<Field data-invalid={errors['account-code'] ? true : undefined}>
							<FieldLabel htmlFor='account-code' required={!editing}>
								{t('finance:accounts.code')}
							</FieldLabel>
							<Input
								id='account-code'
								aria-invalid={Boolean(errors['account-code'])}
								maxLength={32}
								className='font-mono uppercase'
								value={code}
								disabled={editing}
								onChange={(event) => setCode(event.target.value)}
							/>
							<FieldDescription>
								{editing
									? t('finance:accounts.immutableHint')
									: t('finance:accounts.codeHint')}
							</FieldDescription>
							{errors['account-code'] && <FieldError>{errors['account-code']}</FieldError>}
						</Field>
						<Field data-invalid={errors['account-name'] ? true : undefined}>
							<FieldLabel htmlFor='account-name' required>
								{t('finance:common.name')}
							</FieldLabel>
							<Input
								id='account-name'
								aria-invalid={Boolean(errors['account-name'])}
								maxLength={200}
								value={name}
								onChange={(event) => setName(event.target.value)}
							/>
							{errors['account-name'] && <FieldError>{errors['account-name']}</FieldError>}
						</Field>
						<Field className='sm:col-span-2'>
							<FieldLabel htmlFor='account-description' optional>
								{t('finance:common.description')}
							</FieldLabel>
							<Textarea
								id='account-description'
								rows={2}
								maxLength={500}
								value={description}
								onChange={(event) => setDescription(event.target.value)}
							/>
						</Field>
					</FormSection>

					<Separator />

					<FormSection
						title={t('finance:accounts.classification')}
						description={t('finance:accounts.classificationDescription')}
					>
						<Field>
							<FieldLabel htmlFor='account-type' required={!editing}>
								{t('finance:accounts.type')}
							</FieldLabel>
							<Select
								value={accountType}
								disabled={editing}
								onValueChange={(value: string | null) =>
									setAccountType((value ?? 'asset') as TAccountType)
								}
							>
								<SelectTrigger id='account-type' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{ACCOUNT_TYPES.map((value) => (
										<SelectItem key={value} value={value}>
											{t(`finance:accountType.${value}`)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>
						<Field>
							<FieldLabel htmlFor='account-normal-balance' required={!editing}>
								{t('finance:accounts.normalBalance')}
							</FieldLabel>
							<Select
								value={normalBalance}
								disabled={editing}
								onValueChange={(value: string | null) =>
									setNormalBalance(value === 'credit' ? 'credit' : 'debit')
								}
							>
								<SelectTrigger id='account-normal-balance' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value='debit'>
										{t('finance:normalBalance.debit')}
									</SelectItem>
									<SelectItem value='credit'>
										{t('finance:normalBalance.credit')}
									</SelectItem>
								</SelectContent>
							</Select>
						</Field>
						<Field>
							<FieldLabel htmlFor='account-parent' optional>
								{t('finance:accounts.parent')}
							</FieldLabel>
							<AccountCombobox
								id='account-parent'
								value={parentAccountId === NONE ? null : parentAccountId}
								exclude={excludeSelf}
								placeholder={t('finance:accounts.parentNone')}
								disabled={editing}
								clearable
								onChange={(parent) => setParentAccountId(parent?.id ?? NONE)}
							/>
							<FieldDescription>{t('finance:accountPicker.hint')}</FieldDescription>
						</Field>
						<Field>
							<FieldLabel htmlFor='account-cash-flow' optional>
								{t('finance:accounts.cashFlowCategory')}
							</FieldLabel>
							<Select
								value={cashFlowCategory}
								onValueChange={(value: string | null) =>
									setCashFlowCategory(value ?? NONE)
								}
							>
								<SelectTrigger id='account-cash-flow' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value={NONE}>
										{t('finance:common.none')}
									</SelectItem>
									{CASH_FLOW_CATEGORIES.map((value) => (
										<SelectItem key={value} value={value}>
											{t(`finance:cashFlowCategory.${value}`)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>
						<Field orientation='horizontal' className='sm:col-span-2'>
							<Checkbox
								id='account-postable'
								checked={isPostable}
								onCheckedChange={(checked) => setIsPostable(checked === true)}
							/>
							<div className='flex flex-col gap-1'>
								<FieldLabel htmlFor='account-postable'>
									{t('finance:accounts.postable')}
								</FieldLabel>
								<FieldDescription>
									{t('finance:accounts.postableHint')}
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
