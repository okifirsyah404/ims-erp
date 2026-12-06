import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { Field, FieldError } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Trash2 } from 'lucide-react';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { OptionCombobox } from '@/components/form/option-combobox';
import { EmployeeCombobox } from '@/components/hr/employee-combobox';
import { MoneyInput } from '@/components/money-input';
import { acceptOrFocus, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';
import { toast } from '@/components/toast';
import {
	accountsQueryOptions,
	createExpenseClaim,
	toMinor,
	updateExpenseClaim,
	type TExpenseClaimDetail,
} from '@/lib/finance-api';
import { formatAmount, minorToRupiah } from '@/lib/format';
import { projectsQueryOptions } from '@/lib/project-api';
import { AccountCombobox } from './account-combobox';
import { EXPENSE_ACCOUNT_FILTER } from './account-picker';

const today = () => new Date().toISOString().slice(0, 10);

type TLineDraft = {
	key: number;
	expenseDate: string;
	categoryCode: string;
	description: string;
	amount: string;
	taxAmount: string;
};

let lineSeq = 0;
const newLine = (): TLineDraft => ({
	key: ++lineSeq,
	expenseDate: today(),
	categoryCode: '',
	description: '',
	amount: '',
	taxAmount: '',
});

const money = (minor: number) => formatAmount(minor);

/** A line counts when it names an expense account and an amount above 0. */
const isComplete = (line: TLineDraft) => Boolean(line.categoryCode) && toMinor(line.amount) > 0;

/**
 * Create/edit dialog for an expense claim, with its line editor (ERP-0013).
 *
 * @remarks
 * P7-6 form pattern (F38): the employee and the project are labelled
 * searchable pickers, every line field has a visible label, Save is never
 * disabled for empty fields, errors are worded under each field and summed up
 * at the top, and a server refusal stays on the dialog. Mounted only while
 * open, so every opening starts from `claim` or empty.
 */
export function ExpenseFormDialog(props: { open: boolean; onOpenChange: (open: boolean) => void; claim?: TExpenseClaimDetail }) {
	return props.open ? <ExpenseFormBody {...props} /> : null;
}

function ExpenseFormBody(props: { open: boolean; onOpenChange: (open: boolean) => void; claim?: TExpenseClaimDetail }) {
	const { t } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const claim = props.claim;

	const [employeeId, setEmployeeId] = useState(claim?.employeeId ?? '');
	const [claimDate, setClaimDate] = useState(claim?.claimDate ?? today());
	const [projectId, setProjectId] = useState<string | null>(claim?.projectId ?? null);
	const [notes, setNotes] = useState(claim?.notes ?? '');
	const [lines, setLines] = useState<TLineDraft[]>(() =>
		claim && claim.items.length > 0
			? claim.items.map((item) => ({
					key: ++lineSeq,
					expenseDate: item.expenseDate ?? today(),
					categoryCode: item.categoryCode ?? '',
					description: item.description ?? '',
					amount: minorToRupiah(item.amount),
					taxAmount: item.taxAmount ? minorToRupiah(item.taxAmount) : '',
				}))
			: [newLine()],
	);
	const [errors, setErrors] = useState<TFormErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	// One row is enough to know whether any expense account exists at all.
	const accounts = useQuery(accountsQueryOptions({ page: 1, limit: 1, ...EXPENSE_ACCOUNT_FILTER }));
	const projects = useQuery(projectsQueryOptions({ page: 1, limit: 100, status: 'active' }));
	const projectOptions = useMemo(
		() => (projects.data?.data ?? []).map((project) => ({ id: project.id, label: `${project.code} — ${project.title}` })),
		[projects.data],
	);

	const total = lines.reduce((sum, line) => sum + toMinor(line.amount) + toMinor(line.taxAmount), 0);

	const patchLine = (key: number, patch: Partial<TLineDraft>) =>
		setLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...patch } : line)));

	const save = useMutation({
		mutationFn: () => {
			const items = lines.filter(isComplete).map((line) => ({
				expenseDate: line.expenseDate || null,
				categoryCode: line.categoryCode,
				description: line.description || null,
				amount: toMinor(line.amount),
				taxAmount: toMinor(line.taxAmount),
			}));
			const payload = {
				employeeId,
				projectId,
				claimDate,
				notes: notes.trim() === '' ? null : notes.trim(),
				items,
			};
			return claim ? updateExpenseClaim(claim.id, payload) : createExpenseClaim(payload);
		},
		onSuccess: async () => {
			toast.success(claim ? t('finance:expenses.updated') : t('finance:expenses.created'));
			await queryClient.invalidateQueries({ queryKey: ['expense-claims'] });
			props.onOpenChange(false);
		},
		onError: (error: Error) => setFormMessage(error.message),
	});

	function validate(): TFormErrors {
		const next: TFormErrors = {};
		if (!employeeId) next['expense-employee'] = t('common:formError.required', { label: t('finance:expenses.employee') });
		if (!claimDate) next['expense-date'] = t('common:formError.required', { label: t('finance:expenses.claimDate') });
		const first = lines[0];
		if (!lines.some(isComplete) && first) {
			if (!first.categoryCode) next[`expense-line-${first.key}-category`] = t('common:formError.required', { label: t('finance:expenses.category') });
			if (!(toMinor(first.amount) > 0)) next[`expense-line-${first.key}-amount`] = t('common:formError.required', { label: t('finance:expenses.amount') });
		}
		return next;
	}

	return (
		<FormDialog
			open
			onOpenChange={props.onOpenChange}
			title={claim ? t('finance:expenses.edit') : t('finance:expenses.new')}
			description={t('finance:expenses.description')}
			className='sm:max-w-3xl'
		>
			<form
				noValidate
				className='flex flex-col gap-4 pt-2'
				onSubmit={(event) => {
					event.preventDefault();
					setFormMessage(null);
					if (acceptOrFocus(validate(), setErrors)) save.mutate();
				}}
			>
				<RequiredLegend />
				<FormErrorSummary items={summaryItems(errors)} formMessage={formMessage} />

				<div className='grid gap-3 sm:grid-cols-2'>
					<Field data-invalid={errors['expense-employee'] ? true : undefined}>
						<FieldLabel htmlFor='expense-employee' required>
							{t('finance:expenses.employee')}
						</FieldLabel>
						<EmployeeCombobox id='expense-employee' required invalid={Boolean(errors['expense-employee'])} value={employeeId} onChange={setEmployeeId} />
						{errors['expense-employee'] && <FieldError>{errors['expense-employee']}</FieldError>}
					</Field>
					<Field data-invalid={errors['expense-date'] ? true : undefined}>
						<FieldLabel htmlFor='expense-date' required>
							{t('finance:expenses.claimDate')}
						</FieldLabel>
						<DatePicker id='expense-date' required value={claimDate} onChange={setClaimDate} />
						{errors['expense-date'] && <FieldError>{errors['expense-date']}</FieldError>}
					</Field>
					<Field>
						<FieldLabel htmlFor='expense-project' optional>
							{t('finance:freelanceWage.project')}
						</FieldLabel>
						<OptionCombobox
							id='expense-project'
							options={projectOptions}
							value={projectId ?? ''}
							placeholder={t('finance:investor.projectFund.projectPlaceholder')}
							emptyLabel={t('finance:investor.projectFund.projectEmpty')}
							onChange={(next) => setProjectId(next || null)}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor='expense-notes' optional>
							{t('finance:expenses.notes')}
						</FieldLabel>
						<Input id='expense-notes' value={notes} onChange={(event) => setNotes(event.target.value)} />
					</Field>
				</div>

				<section className='flex flex-col gap-2 border-t pt-4'>
					<div className='flex items-center justify-between'>
						<h3 className='text-sm font-medium'>{t('finance:expenses.lines')}</h3>
						<Button type='button' size='sm' variant='outline' onClick={() => setLines((prev) => [...prev, newLine()])}>
							{t('finance:expenses.addLine')}
						</Button>
					</div>
					{accounts.data && accounts.data.data.length === 0 ? (
						<p className='text-destructive text-sm'>{t('finance:expenses.noAccounts')}</p>
					) : (
						<p className='text-muted-foreground text-xs'>{t('finance:accountPicker.hintExpense')}</p>
					)}

					{lines.map((line) => {
						const id = (part: string) => `expense-line-${line.key}-${part}`;
						return (
							<div key={line.key} className='grid items-start gap-2 rounded-md border p-2 sm:grid-cols-[9rem_minmax(0,1fr)_minmax(0,1fr)_8rem_7rem_auto]'>
								<Field>
									<FieldLabel htmlFor={id('date')}>{t('finance:expenses.expenseDate')}</FieldLabel>
									<DatePicker id={id('date')} value={line.expenseDate} onChange={(value) => patchLine(line.key, { expenseDate: value })} />
								</Field>
								<Field data-invalid={errors[id('category')] ? true : undefined}>
									<FieldLabel htmlFor={id('category')} required>
										{t('finance:expenses.category')}
									</FieldLabel>
									<AccountCombobox
										id={id('category')}
										value={line.categoryCode || null}
										valueKey='code'
										filter={EXPENSE_ACCOUNT_FILTER}
										placeholder={t('finance:expenses.selectCategory')}
										onChange={(account) => patchLine(line.key, { categoryCode: account?.code ?? '' })}
									/>
									{errors[id('category')] && <FieldError>{errors[id('category')]}</FieldError>}
								</Field>
								<Field>
									<FieldLabel htmlFor={id('description')} optional>
										{t('finance:expenses.lineDescription')}
									</FieldLabel>
									<Input id={id('description')} value={line.description} onChange={(event) => patchLine(line.key, { description: event.target.value })} />
								</Field>
								<Field data-invalid={errors[id('amount')] ? true : undefined}>
									<FieldLabel htmlFor={id('amount')} required>
										{t('finance:expenses.amount')}
									</FieldLabel>
									<MoneyInput
										id={id('amount')}
										aria-invalid={Boolean(errors[id('amount')])}
										value={line.amount}
										onValueChange={(value) => patchLine(line.key, { amount: value })}
									/>
									{errors[id('amount')] && <FieldError>{errors[id('amount')]}</FieldError>}
								</Field>
								<Field>
									<FieldLabel htmlFor={id('tax')} optional>
										{t('finance:expenses.tax')}
									</FieldLabel>
									<MoneyInput id={id('tax')} value={line.taxAmount} onValueChange={(value) => patchLine(line.key, { taxAmount: value })} />
								</Field>
								<Button
									type='button'
									size='icon'
									variant='ghost'
									className='self-end'
									aria-label={t('finance:expenses.removeLine')}
									disabled={lines.length === 1}
									onClick={() => setLines((prev) => prev.filter((row) => row.key !== line.key))}
								>
									<Trash2 className='size-4' />
								</Button>
							</div>
						);
					})}
				</section>

				<div className='flex items-center justify-between text-sm'>
					<span className='text-muted-foreground'>{t('finance:expenses.totalHint')}</span>
					<span className='font-medium'>
						{t('finance:expenses.total')}: {money(total)}
					</span>
				</div>

				<DialogFooter>
					<Button type='button' variant='outline' onClick={() => props.onOpenChange(false)}>
						{t('common:action.cancel')}
					</Button>
					<Button type='submit' disabled={save.isPending}>
						{save.isPending ? t('finance:expenses.saving') : t('finance:expenses.save')}
					</Button>
				</DialogFooter>
			</form>
		</FormDialog>
	);
}
