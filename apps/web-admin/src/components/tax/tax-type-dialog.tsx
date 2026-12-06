import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import {
	InputGroup,
	InputGroupAddon,
	InputGroupInput,
	InputGroupText,
} from '@ims-erp/ui/components/input-group';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { toast } from '@/components/toast';
import { focusControl } from '@/lib/form-validation';
import {
	createTaxType,
	TAX_BASE_TYPES,
	TAX_TYPE_KINDS,
	updateTaxType,
	type TTaxBaseType,
	type TTaxType,
	type TTaxTypeKind,
} from '@/lib/tax-api';
import {
	buildTaxTypeCreate,
	buildTaxTypePatch,
	emptyTaxTypeForm,
	formFromTaxType,
	taxTypeFormIssues,
	taxTypeLockedFields,
	type TTaxTypeField,
	type TTaxTypeFormValues,
} from './tax-type-form';

/** Control id of each checked field, top to bottom (also the focus order). */
const CONTROL_ID: Record<TTaxTypeField, string> = {
	code: 'tax-type-code',
	taxType: 'tax-type-kind',
	name: 'tax-type-name',
	rate: 'tax-type-rate',
	effectiveFrom: 'tax-type-from',
	effectiveTo: 'tax-type-to',
};

type TTaxTypeErrors = Partial<Record<string, string>>;

/**
 * Creates or edits a tax rate row (M10-1). The kind comes from the server
 * vocabulary. On edit, code, kind and start date are fixed; rate, base and
 * inclusive flag are fixed too once the row is in force or in use
 * (`inUse`), and the server enforces the same rule.
 *
 * @remarks
 * U-7f (P7-6): Save is disabled only while saving; an empty or wrong field is
 * worded under the field and summed up at the top, and nothing is sent. A
 * server refusal stays on the dialog. An edit that changes nothing sends
 * nothing and says so instead of showing a success toast (F44).
 */
export function TaxTypeDialog({
	taxType = null,
	onClose,
}: {
	/** The row to edit; omitted for a new row. */
	taxType?: TTaxType | null;
	onClose: () => void;
}) {
	const { t } = useTranslation(['tax', 'common']);
	const queryClient = useQueryClient();
	const editing = taxType !== null;
	const locked = taxTypeLockedFields(taxType);
	const [values, setValues] = useState<TTaxTypeFormValues>(() =>
		taxType ? formFromTaxType(taxType) : emptyTaxTypeForm(),
	);
	const [errors, setErrors] = useState<TTaxTypeErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const set = (patch: Partial<TTaxTypeFormValues>) =>
		setValues((current) => ({ ...current, ...patch }));

	const save = useMutation({
		mutationFn: () =>
			taxType
				? updateTaxType(taxType.id, buildTaxTypePatch(taxType, values))
				: createTaxType(buildTaxTypeCreate(values)),
		onSuccess: () => {
			toast.success(editing ? t('tax:types.updated') : t('tax:types.created'));
			void queryClient.invalidateQueries({ queryKey: ['tax-types'] });
			onClose();
		},
		onError: (error: Error) => setFormMessage(error.message),
	});

	const labelOf: Record<TTaxTypeField, string> = {
		code: t('tax:types.code'),
		taxType: t('tax:types.kind'),
		name: t('tax:types.name'),
		rate: t('tax:types.rate'),
		effectiveFrom: t('tax:types.effectiveFrom'),
		effectiveTo: t('tax:types.effectiveTo'),
	};

	function validate(): TTaxTypeErrors {
		const next: TTaxTypeErrors = {};
		const issues = taxTypeFormIssues(values);
		for (const field of Object.keys(CONTROL_ID) as TTaxTypeField[]) {
			const issue = issues[field];
			if (!issue) continue;
			const label = labelOf[field];
			next[CONTROL_ID[field]] =
				issue === 'invalid'
					? t('common:formError.invalidFormatExample', { label, example: t('tax:types.rateExample') })
					: issue === 'dateOrder'
						? t('common:formError.dateOrder', { label, other: labelOf.effectiveFrom })
						: t('common:formError.required', { label });
		}
		return next;
	}

	const summary: TSummaryItem[] = Object.entries(errors).flatMap(([id, text]) => (text ? [{ id, text }] : []));
	const errorOf = (field: TTaxTypeField) => errors[CONTROL_ID[field]];
	const invalidAttr = (field: TTaxTypeField) => (errorOf(field) ? true : undefined);

	return (
		<FormDialog
			open
			onOpenChange={(open) => !open && onClose()}
			title={editing ? t('tax:types.edit') : t('tax:types.create')}
			description={t('tax:types.formDescription')}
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
					// F44: an untouched edit is not a save; say so and send nothing.
					if (taxType && Object.keys(buildTaxTypePatch(taxType, values)).length === 0) {
						setFormMessage(t('tax:types.noChanges'));
						return;
					}
					save.mutate();
				}}
			>
				<RequiredLegend />
				<FormErrorSummary items={summary} formMessage={formMessage} />
				{locked.rate ? (
					<p className='rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200'>
						{t('tax:types.rateLocked')}
					</p>
				) : null}
				<div className='grid gap-3 sm:grid-cols-2'>
					<Field data-invalid={invalidAttr('code')}>
						<FieldLabel htmlFor='tax-type-code' required>
							{t('tax:types.code')}
						</FieldLabel>
						<Input
							id='tax-type-code'
							className='font-mono uppercase'
							maxLength={32}
							value={values.code}
							disabled={locked.identity}
							aria-invalid={Boolean(errorOf('code'))}
							onChange={(event) => set({ code: event.target.value })}
						/>
						{errorOf('code') ? (
							<FieldError>{errorOf('code')}</FieldError>
						) : (
							<FieldDescription>{t('tax:types.codeHint')}</FieldDescription>
						)}
					</Field>
					<Field data-invalid={invalidAttr('taxType')}>
						<FieldLabel htmlFor='tax-type-kind' required>
							{t('tax:types.kind')}
						</FieldLabel>
						<Select
							value={values.taxType}
							disabled={locked.identity}
							onValueChange={(next: string | null) =>
								set({ taxType: (next ?? '') as TTaxTypeKind | '' })
							}
						>
							<SelectTrigger id='tax-type-kind' className='w-full' aria-invalid={Boolean(errorOf('taxType'))}>
								<SelectValue placeholder={t('tax:types.kindPlaceholder')}>
									{values.taxType ? t(`tax:types.kindValue.${values.taxType}`) : null}
								</SelectValue>
							</SelectTrigger>
							<SelectContent>
								{TAX_TYPE_KINDS.map((kind) => (
									<SelectItem key={kind} value={kind}>
										{t(`tax:types.kindValue.${kind}`)}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						{errorOf('taxType') ? (
							<FieldError>{errorOf('taxType')}</FieldError>
						) : (
							<FieldDescription>{t('tax:types.kindHint')}</FieldDescription>
						)}
					</Field>
				</div>
				<Field data-invalid={invalidAttr('name')}>
					<FieldLabel htmlFor='tax-type-name' required>
						{t('tax:types.name')}
					</FieldLabel>
					<Input
						id='tax-type-name'
						value={values.name}
						aria-invalid={Boolean(errorOf('name'))}
						onChange={(event) => set({ name: event.target.value })}
					/>
					{errorOf('name') ? (
						<FieldError>{errorOf('name')}</FieldError>
					) : (
						<FieldDescription>{t('tax:types.nameHint')}</FieldDescription>
					)}
				</Field>
				<div className='grid gap-3 sm:grid-cols-2'>
					<Field data-invalid={invalidAttr('rate')}>
						<FieldLabel htmlFor='tax-type-rate' required>
							{t('tax:types.rate')}
						</FieldLabel>
						<InputGroup>
							<InputGroupInput
								id='tax-type-rate'
								type='number'
								inputMode='decimal'
								min={0}
								step='any'
								className='font-mono'
								value={values.rate}
								disabled={locked.rate}
								aria-invalid={Boolean(errorOf('rate'))}
								onChange={(event) => set({ rate: event.target.value })}
							/>
							<InputGroupAddon align='inline-end'>
								<InputGroupText>%</InputGroupText>
							</InputGroupAddon>
						</InputGroup>
						{errorOf('rate') ? (
							<FieldError>{errorOf('rate')}</FieldError>
						) : (
							<FieldDescription>{t('tax:types.rateHint')}</FieldDescription>
						)}
					</Field>
					<Field>
						<FieldLabel htmlFor='tax-type-base'>{t('tax:types.baseType')}</FieldLabel>
						<Select
							value={values.baseType}
							disabled={locked.rate}
							onValueChange={(next: string | null) =>
								set({ baseType: (next ?? 'gross') as TTaxBaseType })
							}
						>
							<SelectTrigger id='tax-type-base' className='w-full'>
								<SelectValue>{t(`tax:types.baseValue.${values.baseType}`)}</SelectValue>
							</SelectTrigger>
							<SelectContent>
								{TAX_BASE_TYPES.map((base) => (
									<SelectItem key={base} value={base}>
										{t(`tax:types.baseValue.${base}`)}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						<FieldDescription>{t('tax:types.baseHint')}</FieldDescription>
					</Field>
				</div>
				<Field orientation='horizontal'>
					<Checkbox
						id='tax-type-inclusive'
						checked={values.isInclusive}
						disabled={locked.rate}
						onCheckedChange={(checked) => set({ isInclusive: checked === true })}
					/>
					<div className='flex flex-col gap-1'>
						<FieldLabel htmlFor='tax-type-inclusive'>{t('tax:types.isInclusive')}</FieldLabel>
						<FieldDescription>{t('tax:types.isInclusiveHint')}</FieldDescription>
					</div>
				</Field>
				<div className='grid gap-3 sm:grid-cols-2'>
					<Field data-invalid={invalidAttr('effectiveFrom')}>
						<FieldLabel htmlFor='tax-type-from' required>
							{t('tax:types.effectiveFrom')}
						</FieldLabel>
						<DatePicker
							id='tax-type-from'
							value={values.effectiveFrom}
							disabled={locked.identity}
							aria-invalid={Boolean(errorOf('effectiveFrom'))}
							onChange={(effectiveFrom) => set({ effectiveFrom })}
						/>
						{errorOf('effectiveFrom') ? (
							<FieldError>{errorOf('effectiveFrom')}</FieldError>
						) : (
							<FieldDescription>{t('tax:types.effectiveFromHint')}</FieldDescription>
						)}
					</Field>
					<Field data-invalid={invalidAttr('effectiveTo')}>
						<FieldLabel htmlFor='tax-type-to' optional>
							{t('tax:types.effectiveTo')}
						</FieldLabel>
						<DatePicker
							id='tax-type-to'
							value={values.effectiveTo}
							aria-invalid={Boolean(errorOf('effectiveTo'))}
							onChange={(effectiveTo) => set({ effectiveTo })}
						/>
						{errorOf('effectiveTo') ? (
							<FieldError>{errorOf('effectiveTo')}</FieldError>
						) : (
							<FieldDescription>{t('tax:types.effectiveToHint')}</FieldDescription>
						)}
					</Field>
				</div>
				<Field orientation='horizontal'>
					<Checkbox
						id='tax-type-active'
						checked={values.isActive}
						onCheckedChange={(checked) => set({ isActive: checked === true })}
					/>
					<div className='flex flex-col gap-1'>
						<FieldLabel htmlFor='tax-type-active'>{t('tax:types.active')}</FieldLabel>
						<FieldDescription>{t('tax:types.activeHint')}</FieldDescription>
					</div>
				</Field>
				<DialogFooter>
					<Button type='button' variant='outline' onClick={onClose}>
						{t('common:action.cancel')}
					</Button>
					<Button type='submit' disabled={save.isPending}>
						{save.isPending ? t('common:action.saving') : t('common:action.save')}
					</Button>
				</DialogFooter>
			</form>
		</FormDialog>
	);
}
