import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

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
import { Field, FieldDescription } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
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
	isTaxTypeFormValid,
	taxTypeLockedFields,
	type TTaxTypeFormValues,
} from './tax-type-form';

/**
 * Creates or edits a tax rate row (M10-1). The kind comes from the server
 * vocabulary. On edit, code, kind and start date are fixed; rate, base and
 * inclusive flag are fixed too once the row is in force or in use
 * (`inUse`), and the server enforces the same rule.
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
	const set = (patch: Partial<TTaxTypeFormValues>) =>
		setValues((current) => ({ ...current, ...patch }));

	const save = useMutation({
		mutationFn: async () => {
			if (!taxType) return createTaxType(buildTaxTypeCreate(values));
			const patch = buildTaxTypePatch(taxType, values);
			return Object.keys(patch).length > 0 ? updateTaxType(taxType.id, patch) : taxType;
		},
		onSuccess: () => {
			toast.success(editing ? t('tax:types.updated') : t('tax:types.created'));
			void queryClient.invalidateQueries({ queryKey: ['tax-types'] });
			onClose();
		},
		onError: (error: Error) => toast.error(error.message),
	});

	const valid = isTaxTypeFormValid(values);

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-lg'>
				<form
					className='flex flex-col gap-4'
					onSubmit={(event) => {
						event.preventDefault();
						if (valid) save.mutate();
					}}
				>
					<DialogHeader>
						<DialogTitle>{editing ? t('tax:types.edit') : t('tax:types.create')}</DialogTitle>
						<DialogDescription>{t('tax:types.description')}</DialogDescription>
					</DialogHeader>
					<RequiredLegend />
					{locked.rate ? (
						<p className='rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200'>
							{t('tax:types.rateLocked')}
						</p>
					) : null}
					<div className='grid gap-3 sm:grid-cols-2'>
						<Field>
							<FieldLabel htmlFor='tax-type-code' required>
								{t('tax:types.code')}
							</FieldLabel>
							<Input
								id='tax-type-code'
								className='font-mono uppercase'
								maxLength={32}
								value={values.code}
								disabled={locked.identity}
								onChange={(event) => set({ code: event.target.value })}
							/>
							<FieldDescription>{t('tax:types.codeHint')}</FieldDescription>
						</Field>
						<Field>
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
								<SelectTrigger id='tax-type-kind' className='w-full'>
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
							<FieldDescription>{t('tax:types.kindHint')}</FieldDescription>
						</Field>
					</div>
					<Field>
						<FieldLabel htmlFor='tax-type-name' required>
							{t('tax:types.name')}
						</FieldLabel>
						<Input
							id='tax-type-name'
							value={values.name}
							onChange={(event) => set({ name: event.target.value })}
						/>
						<FieldDescription>{t('tax:types.nameHint')}</FieldDescription>
					</Field>
					<div className='grid gap-3 sm:grid-cols-2'>
						<Field>
							<FieldLabel htmlFor='tax-type-rate' required>
								{t('tax:types.rate')}
							</FieldLabel>
							<Input
								id='tax-type-rate'
								inputMode='decimal'
								className='font-mono'
								value={values.rate}
								disabled={locked.rate}
								onChange={(event) => set({ rate: event.target.value.replace(',', '.') })}
							/>
							<FieldDescription>{t('tax:types.rateHint')}</FieldDescription>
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
						<Field>
							<FieldLabel htmlFor='tax-type-from' required>
								{t('tax:types.effectiveFrom')}
							</FieldLabel>
							<DatePicker
								id='tax-type-from'
								value={values.effectiveFrom}
								disabled={locked.identity}
								onChange={(effectiveFrom) => set({ effectiveFrom })}
							/>
							<FieldDescription>{t('tax:types.effectiveFromHint')}</FieldDescription>
						</Field>
						<Field>
							<FieldLabel htmlFor='tax-type-to' optional>
								{t('tax:types.effectiveTo')}
							</FieldLabel>
							<DatePicker
								id='tax-type-to'
								value={values.effectiveTo}
								onChange={(effectiveTo) => set({ effectiveTo })}
							/>
							<FieldDescription>{t('tax:types.effectiveToHint')}</FieldDescription>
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
						<Button type='submit' disabled={!valid || save.isPending}>
							{save.isPending ? t('common:action.saving') : t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
