import { MoneyInput } from '@/components/money-input';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import {
	Dialog,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import { Field, FieldError } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Plus, Trash2 } from 'lucide-react';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { OptionCombobox } from '@/components/form/option-combobox';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
import {
	costCentersQueryOptions,
	createJournalDraft,
	toMinor,
} from '@/lib/finance-api';
import { focusControl } from '@/lib/form-validation';
import { formatAmount } from '@/lib/format';
import { usePermission } from '@/lib/use-permission';
import { AccountCombobox } from './account-combobox';
import { POSTABLE_ACCOUNT_FILTER } from './account-picker';

type TDraftLine = {
	accountId: string;
	costCenterId: string;
	debit: string;
	credit: string;
};

const emptyLine = (): TDraftLine => ({
	accountId: '',
	costCenterId: '',
	debit: '',
	credit: '',
});

/** Control ids of one line's inputs. */
const lineId = (index: number, part: 'account' | 'cost-center' | 'debit' | 'credit') => `journal-line-${index}-${part}`;

/** Error keys about the lines as a whole, not one input. */
const LINES_ERROR = 'journal-lines';
const BALANCE_ERROR = 'journal-balance';

/**
 * Manual journal draft dialog (ERP-0129).
 *
 * @remarks
 * Only drafts are created here; submit/approve happen from the row actions, so
 * maker-checker stays a server-enforced fact. A line carries a debit or a
 * credit, never both, and the draft can only be saved when the two sides tie.
 * P7-6 form pattern (U-7f, F29): the line columns have visible headers and
 * every input its own accessible label ("Debit, line 2"); the balance check
 * appears once an amount is typed or Save is pressed; Save is disabled only
 * while saving and names each problem on its line; a refusal stays on the
 * dialog.
 */
export function JournalEntryDialog({ onClose }: { onClose: () => void }) {
	const { t } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const canReadCostCenters = usePermission('cost_center.read');

	const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
	const [description, setDescription] = useState('');
	const [isAdjusting, setIsAdjusting] = useState(false);
	const [lines, setLines] = useState<TDraftLine[]>([emptyLine(), emptyLine()]);
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [submitted, setSubmitted] = useState(false);
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const { data: costCenters } = useQuery({
		...costCentersQueryOptions({ page: 1, limit: 100, isActive: true }),
		enabled: canReadCostCenters,
	});
	const costCenterOptions = useMemo(
		() => (costCenters?.data ?? []).map((center) => ({ id: center.id, label: center.name, hint: center.code })),
		[costCenters],
	);

	const saveDraft = useMutation({
		mutationFn: () =>
			createJournalDraft({
				entryDate,
				description: description || null,
				isAdjusting,
				lines: lines
					.filter((line) => line.accountId)
					.map((line) => ({
						accountId: line.accountId,
						costCenterId: line.costCenterId || null,
						debit: toMinor(line.debit),
						credit: toMinor(line.credit),
					})),
			}),
		onSuccess: () => {
			toast.success(t('finance:journal.drafted'));
			void queryClient.invalidateQueries({ queryKey: ['journal'] });
			onClose();
		},
		onError: (error: Error) => setFormMessage(error.message),
	});

	const setLine = (index: number, patch: Partial<TDraftLine>) =>
		setLines((previous) =>
			previous.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)),
		);

	const totalDebit = lines.reduce((sum, line) => sum + toMinor(line.debit), 0);
	const totalCredit = lines.reduce((sum, line) => sum + toMinor(line.credit), 0);
	const balanced = totalDebit === totalCredit && totalDebit > 0;
	// The balance verdict waits for an amount or a save attempt (F29).
	const showBalance = submitted || totalDebit + totalCredit > 0;
	const lineLabel = (label: string, index: number) => t('finance:journal.lineLabel', { label, n: index + 1 });

	function validate(): Record<string, string> {
		const next: Record<string, string> = {};
		if (!entryDate) next['journal-date'] = t('common:formError.required', { label: t('finance:journal.entryDate') });
		let complete = 0;
		lines.forEach((line, index) => {
			const amount = toMinor(line.debit) + toMinor(line.credit);
			if (!line.accountId && amount > 0) {
				next[lineId(index, 'account')] = t('common:formError.required', { label: lineLabel(t('finance:journal.line.account'), index) });
			}
			if (line.accountId && amount <= 0) next[lineId(index, 'debit')] = t('finance:journal.lineAmountRequired', { n: index + 1 });
			if (line.accountId && amount > 0) complete += 1;
		});
		if (complete < 2) next[LINES_ERROR] = t('finance:journal.minLines');
		else if (!balanced) next[BALANCE_ERROR] = t('finance:journal.mustBalance');
		return next;
	}

	/** The control a whole-table error moves the cursor to. */
	const controlOf = (id: string) => (id === LINES_ERROR ? lineId(0, 'account') : id === BALANCE_ERROR ? lineId(0, 'debit') : id);
	const summary: TSummaryItem[] = Object.entries(errors).map(([id, text]) => ({ id: controlOf(id), text }));
	const rowErrors = (index: number) =>
		(['account', 'debit'] as const).flatMap((part) => {
			const text = errors[lineId(index, part)];
			return text ? [text] : [];
		});
	const columns = canReadCostCenters
		? 'grid-cols-[minmax(0,1fr)_11rem_9rem_9rem_2.5rem]'
		: 'grid-cols-[minmax(0,1fr)_9rem_9rem_2.5rem]';

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-4xl'>
				<form
					noValidate
					className='flex flex-col gap-4'
					onSubmit={(event) => {
						event.preventDefault();
						setFormMessage(null);
						setSubmitted(true);
						const found = validate();
						setErrors(found);
						const first = Object.keys(found)[0];
						if (first) return focusControl(controlOf(first));
						saveDraft.mutate();
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('finance:journal.newEntry')}</DialogTitle>
						<DialogDescription>{t('finance:journal.makerChecker')}</DialogDescription>
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={summary} formMessage={formMessage} />

					<div className='flex flex-wrap items-start gap-3'>
						<Field className='w-auto' data-invalid={errors['journal-date'] ? true : undefined}>
							<FieldLabel htmlFor='journal-date' required>
								{t('finance:journal.entryDate')}
							</FieldLabel>
							<DatePicker id='journal-date' className='w-44' value={entryDate} onChange={setEntryDate} />
							{errors['journal-date'] && <FieldError>{errors['journal-date']}</FieldError>}
						</Field>
						<Field className='min-w-64 flex-1'>
							<FieldLabel htmlFor='journal-description' optional>
								{t('finance:common.description')}
							</FieldLabel>
							<Input
								id='journal-description'
								value={description}
								onChange={(event) => setDescription(event.target.value)}
							/>
						</Field>
						<div className='flex items-center gap-2 pt-8'>
							<Checkbox
								id='journal-adjusting'
								checked={isAdjusting}
								onCheckedChange={(checked) => setIsAdjusting(checked === true)}
							/>
							<FieldLabel htmlFor='journal-adjusting'>{t('finance:journal.adjusting')}</FieldLabel>
						</div>
					</div>
					{isAdjusting ? (
						<p className='text-muted-foreground text-xs'>{t('finance:journal.adjustingHint')}</p>
					) : null}

					<fieldset className='space-y-2'>
						<legend className='text-sm font-medium'>
							{t('finance:journal.lines')}
							<span className='text-destructive' aria-hidden>
								{' '}
								*
							</span>
						</legend>
						<p className='text-muted-foreground text-xs'>
							{t('finance:journal.line.oneSideOnly')} {t('finance:accountPicker.hintPostable')}
						</p>
						<div className={`grid items-center gap-2 text-xs font-medium text-muted-foreground ${columns}`} aria-hidden>
							<span>{t('finance:journal.line.account')}</span>
							{canReadCostCenters ? (
								<span>
									{t('finance:journal.line.costCenter')} ({t('common:form.optional')})
								</span>
							) : null}
							<span>{t('finance:journal.debit')}</span>
							<span>{t('finance:journal.credit')}</span>
							<span />
						</div>
						{lines.map((line, index) => {
							const messages = rowErrors(index);
							return (
								<div key={index} className='space-y-1'>
									<div className={`grid items-center gap-2 ${columns}`}>
										<AccountCombobox
											id={lineId(index, 'account')}
											value={line.accountId === '' ? null : line.accountId}
											filter={POSTABLE_ACCOUNT_FILTER}
											ariaLabel={lineLabel(t('finance:journal.line.account'), index)}
											onChange={(account) => setLine(index, { accountId: account?.id ?? '' })}
										/>
										{canReadCostCenters ? (
											<div>
												<label htmlFor={lineId(index, 'cost-center')} className='sr-only'>
													{lineLabel(t('finance:journal.line.costCenter'), index)}
												</label>
												<OptionCombobox
													id={lineId(index, 'cost-center')}
													options={costCenterOptions}
													value={line.costCenterId}
													onChange={(costCenterId) => setLine(index, { costCenterId })}
													placeholder={t('finance:journal.line.costCenterNone')}
												/>
											</div>
										) : null}
										<MoneyInput
											id={lineId(index, 'debit')}
											aria-label={lineLabel(t('finance:journal.debit'), index)}
											aria-invalid={Boolean(errors[lineId(index, 'debit')])}
											value={line.debit}
											onValueChange={(value) => setLine(index, { debit: value, credit: '' })}
										/>
										<MoneyInput
											id={lineId(index, 'credit')}
											aria-label={lineLabel(t('finance:journal.credit'), index)}
											value={line.credit}
											onValueChange={(value) => setLine(index, { credit: value, debit: '' })}
										/>
										<Button
											type='button'
											variant='ghost'
											size='sm'
											disabled={lines.length <= 2}
											aria-label={lineLabel(t('finance:journal.line.remove'), index)}
											onClick={() =>
												setLines((previous) =>
													previous.filter((_, rowIndex) => rowIndex !== index),
												)
											}
										>
											<Trash2 className='size-4' />
										</Button>
									</div>
									{messages.map((text) => (
										<FieldError key={text}>{text}</FieldError>
									))}
								</div>
							);
						})}
						{errors[LINES_ERROR] && <FieldError>{errors[LINES_ERROR]}</FieldError>}
						{errors[BALANCE_ERROR] && <FieldError>{errors[BALANCE_ERROR]}</FieldError>}
					</fieldset>

					<div className='flex flex-wrap items-center gap-3 text-sm'>
						<Button
							type='button'
							variant='outline'
							size='sm'
							onClick={() => setLines((previous) => [...previous, emptyLine()])}
						>
							<Plus className='size-4' data-icon='inline-start' />
							{t('finance:journal.line.add')}
						</Button>
						<span>
							{t('finance:journal.totalDebit')}: {formatAmount(totalDebit)}
						</span>
						<span>
							{t('finance:journal.totalCredit')}: {formatAmount(totalCredit)}
						</span>
						{showBalance ? (
							<Badge variant={balanced ? 'secondary' : 'destructive'}>
								{balanced ? t('finance:journal.balance') : t('finance:journal.mustBalance')}
							</Badge>
						) : null}
					</div>

					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={saveDraft.isPending}>
							{saveDraft.isPending
								? t('finance:journal.saving')
								: t('finance:journal.saveDraft')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
