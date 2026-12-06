import { useForm, useStore } from '@tanstack/react-form';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { FieldGroup } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { useIssueText } from '@/components/form/use-issue-text';
import { MoneyInput } from '@/components/money-input';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { ApiError } from '@/lib/api-error';
import { todayBusinessDate } from '@/lib/format';
import { focusControl, schemaIssues, serverIssues, type TFieldIssues, visibleIssues } from '@/lib/form-validation';
import type { TInvestorCreateInput, TInvestorDetail, TInvestorUpdateInput } from '@/lib/investor-api';

import {
	emptyInvestorForm,
	INVESTOR_CONTROL_IDS,
	INVESTOR_FIELD_ORDER,
	INVESTOR_VALUE_OF,
	investorCreateSchema,
	investorFormFrom,
	investorProfileSchema,
	type TInvestorFieldName,
	type TInvestorFormValues,
	toCreateInput,
	toProfileInput,
	toUpdateInput,
} from './investor-form';
import { CashBankSelect } from './investor-shared';

/**
 * Add investor (with the initial capital and the portal invitation, IV-11)
 * or edit an investor's profile.
 *
 * @remarks
 * TanStack Form holds the values and {@link investorCreateSchema} the rules.
 * Errors show under their field once it was left or a save was tried (RF-14),
 * the summary lists them and the cursor moves to the first (RF-16); a failed
 * save keeps every typed value and maps server field errors (RF-17, RF-19,
 * RF-27). `onSave` rejects with an `ApiError` when the request fails.
 */
export function InvestorFormDialog({
	investor,
	onClose,
	onCreate,
	onUpdate,
}: {
	/** `null` adds a new investor. */
	investor: TInvestorDetail | null;
	onClose: () => void;
	onCreate?: (input: TInvestorCreateInput) => Promise<unknown>;
	onUpdate?: (input: TInvestorUpdateInput) => Promise<unknown>;
}) {
	const { t } = useTranslation(['finance', 'common']);
	const issueText = useIssueText();
	const today = todayBusinessDate();
	const [server, setServer] = useState<TFieldIssues>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const creating = investor === null;
	const emailLocked = Boolean(investor?.userId);

	const validate = (values: TInvestorFormValues): TFieldIssues =>
		creating
			? schemaIssues(investorCreateSchema(today), toCreateInput(values))
			: schemaIssues(investorProfileSchema, toProfileInput(values));

	const firstIssueId = (issues: TFieldIssues) => {
		const field = INVESTOR_FIELD_ORDER.find((name) => issues[name]);
		return field ? INVESTOR_CONTROL_IDS[field] : null;
	};

	const form = useForm({
		defaultValues: investor ? investorFormFrom(investor, today) : emptyInvestorForm(today),
		onSubmit: async ({ value }) => {
			setFormMessage(null);
			setServer({});
			const first = firstIssueId(validate(value));
			if (first) {
				focusControl(first);
				return;
			}
			try {
				if (creating) await onCreate?.(toCreateInput(value));
				else if (investor) await onUpdate?.(toUpdateInput(value, investor));
			} catch (cause) {
				const error = cause instanceof ApiError ? cause : null;
				const fieldIssues = error ? serverIssues(error) : {};
				setServer(fieldIssues);
				if (error?.isNetworkError) setFormMessage(t('common:form.networkError'));
				else if (error?.ref) setFormMessage(t('common:form.serverError', { ref: error.ref }));
				else if (error && error.formErrors.length > 0) setFormMessage(error.formErrors.join(' '));
				else if (!error || Object.keys(fieldIssues).length === 0) {
					setFormMessage(cause instanceof Error ? cause.message : t('common:error.failed'));
				}
				const serverFirst = firstIssueId(fieldIssues);
				if (serverFirst) focusControl(serverFirst);
			}
		},
	});

	const values = useStore(form.store, (state) => state.values);
	const submitted = useStore(form.store, (state) => state.submissionAttempts > 0);
	const isSubmitting = useStore(form.store, (state) => state.isSubmitting);
	const fieldMeta = useStore(form.store, (state) => state.fieldMeta);
	const left = (field: string) =>
		submitted || Boolean(fieldMeta[INVESTOR_VALUE_OF[field as TInvestorFieldName]]?.isBlurred);

	const shown = visibleIssues(INVESTOR_FIELD_ORDER, validate(values), server, left);
	const shownMap = Object.fromEntries(shown) as TFieldIssues;
	const labels: Record<TInvestorFieldName, string> = {
		name: t('finance:investor.form.name'),
		email: t('finance:investor.form.email'),
		phone: t('finance:investor.form.phone'),
		taxId: t('finance:investor.form.taxId'),
		address: t('finance:investor.form.address'),
		bankName: t('finance:investor.form.bankName'),
		bankAccountNumber: t('finance:investor.form.bankAccountNumber'),
		bankAccountHolder: t('finance:investor.form.bankAccountHolder'),
		notes: t('finance:investor.form.notes'),
		'initialCapital.amount': t('finance:investor.form.capitalAmount'),
		'initialCapital.effectiveDate': t('finance:investor.form.capitalDate'),
		'initialCapital.cashBankAccountId': t('finance:investor.form.cashBank'),
		'initialCapital.note': t('finance:investor.form.capitalNote'),
	};
	const examples: Partial<Record<TInvestorFieldName, string>> = {
		email: t('finance:investor.form.emailExample'),
		phone: t('finance:investor.form.phoneExample'),
		bankAccountNumber: t('finance:investor.form.bankAccountExample'),
	};
	const errorOf = (field: TInvestorFieldName) => issueText(shownMap[field], labels[field], examples[field]);
	const summary = shown.map(([field, issue]) => ({
		id: INVESTOR_CONTROL_IDS[field as TInvestorFieldName] ?? field,
		text: issueText(issue, labels[field as TInvestorFieldName] ?? field, examples[field as TInvestorFieldName]) ?? '',
	}));

	/** Clears the server's verdict on a field once the user changes it. */
	const touched = (field: TInvestorFieldName) => {
		setFormMessage(null);
		setServer((current) => {
			if (!current[field]) return current;
			const next = { ...current };
			delete next[field];
			return next;
		});
	};

	/** A text control bound to one form value. */
	const textField = (
		field: TInvestorFieldName,
		options: { required?: boolean; type?: string; maxLength: number; help?: string; placeholder?: string; disabled?: boolean; multiline?: boolean },
	) => {
		const name = INVESTOR_VALUE_OF[field] as Exclude<keyof TInvestorFormValues, 'sendInvitation'>;
		const id = INVESTOR_CONTROL_IDS[field];
		return (
			<form.Field name={name}>
				{(api) => (
					<FormField
						id={id}
						label={labels[field]}
						required={options.required}
						optional={!options.required}
						description={options.help}
						error={errorOf(field)}
						onBlur={api.handleBlur}
					>
						{options.multiline ? (
							<Textarea
								id={id}
								rows={2}
								maxLength={options.maxLength}
								aria-invalid={Boolean(errorOf(field)) || undefined}
								value={String(api.state.value)}
								onChange={(event) => {
									api.handleChange(event.target.value);
									touched(field);
								}}
							/>
						) : (
							<Input
								id={id}
								type={options.type ?? 'text'}
								maxLength={options.maxLength}
								placeholder={options.placeholder}
								disabled={options.disabled}
								aria-invalid={Boolean(errorOf(field)) || undefined}
								value={String(api.state.value)}
								onChange={(event) => {
									api.handleChange(event.target.value);
									touched(field);
								}}
							/>
						)}
					</FormField>
				)}
			</form.Field>
		);
	};

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-2xl'>
				<form
					noValidate
					onSubmit={(event) => {
						event.preventDefault();
						void form.handleSubmit();
					}}
				>
					<DialogHeader>
						<DialogTitle>
							{creating ? t('finance:investor.form.createTitle') : t('finance:investor.form.editTitle', { code: investor.code })}
						</DialogTitle>
						<DialogDescription>
							{creating ? t('finance:investor.form.createDescription') : t('finance:investor.form.editDescription')}
						</DialogDescription>
						<RequiredLegend />
					</DialogHeader>
					<FieldGroup className='py-4'>
						<FormErrorSummary items={summary} formMessage={formMessage} />

						<h3 className='text-sm font-semibold'>{t('finance:investor.form.sectionProfile')}</h3>
						{textField('name', { required: true, maxLength: 200, help: t('finance:investor.form.nameHelp') })}
						<div className='grid gap-4 sm:grid-cols-2'>
							{textField('email', {
								required: true,
								type: 'email',
								maxLength: 254,
								placeholder: t('finance:investor.form.emailExample'),
								help: emailLocked ? t('finance:investor.form.emailLocked') : t('finance:investor.form.emailHelp'),
								disabled: emailLocked,
							})}
							{textField('phone', { type: 'tel', maxLength: 32, placeholder: t('finance:investor.form.phoneExample') })}
						</div>
						<div className='grid gap-4 sm:grid-cols-2'>
							{textField('taxId', { maxLength: 32, help: t('finance:investor.form.taxIdHelp') })}
						</div>
						{textField('address', { maxLength: 1000, multiline: true })}

						<h3 className='border-t pt-4 text-sm font-semibold'>{t('finance:investor.form.sectionBank')}</h3>
						<div className='grid gap-4 sm:grid-cols-3'>
							{textField('bankName', { maxLength: 100 })}
							{textField('bankAccountNumber', { maxLength: 64, placeholder: t('finance:investor.form.bankAccountExample') })}
							{textField('bankAccountHolder', { maxLength: 200 })}
						</div>
						{textField('notes', { maxLength: 2000, multiline: true })}

						{creating ? (
							<>
								<h3 className='border-t pt-4 text-sm font-semibold'>{t('finance:investor.form.sectionCapital')}</h3>
								<p className='text-muted-foreground text-xs'>{t('finance:investor.form.capitalHelp')}</p>
								<div className='grid gap-4 sm:grid-cols-2'>
									<form.Field name='capitalAmount'>
										{(api) => (
											<FormField
												id={INVESTOR_CONTROL_IDS['initialCapital.amount']}
												label={labels['initialCapital.amount']}
												required
												error={errorOf('initialCapital.amount')}
												onBlur={api.handleBlur}
											>
												<MoneyInput
													id={INVESTOR_CONTROL_IDS['initialCapital.amount']}
													value={api.state.value}
													aria-invalid={Boolean(errorOf('initialCapital.amount')) || undefined}
													onValueChange={(next) => {
														api.handleChange(next);
														touched('initialCapital.amount');
													}}
												/>
											</FormField>
										)}
									</form.Field>
									<form.Field name='capitalDate'>
										{(api) => (
											<FormField
												id={INVESTOR_CONTROL_IDS['initialCapital.effectiveDate']}
												label={labels['initialCapital.effectiveDate']}
												required
												description={t('finance:investor.form.capitalDateHelp')}
												error={errorOf('initialCapital.effectiveDate')}
												onBlur={api.handleBlur}
											>
												<DatePicker
													id={INVESTOR_CONTROL_IDS['initialCapital.effectiveDate']}
													value={api.state.value}
													max={today}
													onChange={(next) => {
														api.handleChange(next);
														touched('initialCapital.effectiveDate');
													}}
												/>
											</FormField>
										)}
									</form.Field>
								</div>
								<form.Field name='cashBankAccountId'>
									{(api) => (
										<FormField
											id={INVESTOR_CONTROL_IDS['initialCapital.cashBankAccountId']}
											label={labels['initialCapital.cashBankAccountId']}
											required
											description={t('finance:investor.form.cashBankHelp')}
											error={errorOf('initialCapital.cashBankAccountId')}
											onBlur={api.handleBlur}
										>
											<CashBankSelect
												id={INVESTOR_CONTROL_IDS['initialCapital.cashBankAccountId']}
												value={api.state.value}
												invalid={Boolean(errorOf('initialCapital.cashBankAccountId'))}
												onChange={(next) => {
													api.handleChange(next);
													touched('initialCapital.cashBankAccountId');
												}}
											/>
										</FormField>
									)}
								</form.Field>
								{textField('initialCapital.note', { maxLength: 500 })}
								<form.Field name='sendInvitation'>
									{(api) => (
										<label className='flex items-start gap-2 text-sm' htmlFor='investor-send-invitation'>
											<Checkbox
												id='investor-send-invitation'
												checked={api.state.value}
												onCheckedChange={(checked: boolean) => api.handleChange(checked)}
											/>
											<span className='flex flex-col gap-0.5'>
												<span>{t('finance:investor.form.sendInvitation')}</span>
												<span className='text-muted-foreground text-xs'>{t('finance:investor.form.sendInvitationHelp')}</span>
											</span>
										</label>
									)}
								</form.Field>
								<p className='text-muted-foreground text-xs'>{t('finance:investor.form.effect')}</p>
							</>
						) : null}
					</FieldGroup>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={isSubmitting}>
							{isSubmitting ? t('common:action.saving') : t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
