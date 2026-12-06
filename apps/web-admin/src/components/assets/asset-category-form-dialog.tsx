import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import {
	Dialog,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import { FieldDescription } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { acceptOrFocus, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import {
	DEPRECIATION_METHODS,
	ITEM_KINDS,
	type TAssetCategory,
	type TDepreciationMethod,
	type TItemKind,
} from '@/lib/asset-api';

/** Values the create/edit dialog hands to the caller. */
export type TAssetCategoryFormValues = {
	code: string;
	name: string;
	itemKind: TItemKind;
	defaultUsefulLifeMonths: number | null;
	defaultDepreciationMethod: TDepreciationMethod;
};

/**
 * Create/edit dialog for an asset category (Phase A-4).
 *
 * @remarks
 * `code` is create-only: the backend's update contract has no `code` field,
 * and it is the key printed on asset labels. Editing shows it disabled with a
 * hint rather than pretending it is editable. P7-6 pattern (U-7e, F69):
 * required fields carry `*` and are checked on submit (Save is never
 * disabled for empty fields); `formMessage` keeps a refused save on the
 * dialog.
 */
export function AssetCategoryFormDialog({
	category,
	submitting,
	formMessage,
	onClose,
	onSave,
}: {
	category: TAssetCategory | null;
	submitting: boolean;
	/** The last refused save, shown at the top of the dialog. */
	formMessage?: string | null;
	onClose: () => void;
	onSave: (values: TAssetCategoryFormValues) => void;
}) {
	const { t } = useTranslation(['assets', 'common']);
	const editing = category !== null;

	const [code, setCode] = useState(category?.code ?? '');
	const [name, setName] = useState(category?.name ?? '');
	const [itemKind, setItemKind] = useState<TItemKind>(
		category?.itemKind ?? 'equipment',
	);
	const [method, setMethod] = useState<TDepreciationMethod>(
		(category?.defaultDepreciationMethod as TDepreciationMethod) ??
			'straight_line',
	);
	const [lifeMonths, setLifeMonths] = useState(
		category?.defaultUsefulLifeMonths != null
			? String(category.defaultUsefulLifeMonths)
			: '',
	);

	const life = lifeMonths.trim() === '' ? null : Number(lifeMonths);
	const lifeInvalid = life !== null && (!Number.isInteger(life) || life <= 0);
	const [errors, setErrors] = useState<TFormErrors>({});

	function validate(): TFormErrors {
		const required = (label: string) => t('common:formError.required', { label });
		return {
			'category-name': name.trim() ? undefined : required(t('assets:categories.name')),
			'category-code': code.trim() ? undefined : required(t('assets:categories.code')),
			'category-life': lifeInvalid ? t('assets:categories.lifeMonthsInvalid') : undefined,
		};
	}

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-lg'>
				<form
					noValidate
					className='flex flex-col gap-5'
					onSubmit={(event) => {
						event.preventDefault();
						if (!acceptOrFocus(validate(), setErrors)) return;
						onSave({
							code: code.trim().toUpperCase(),
							name: name.trim(),
							itemKind,
							defaultUsefulLifeMonths: life,
							defaultDepreciationMethod: method,
						});
					}}
				>
					<DialogHeader>
						<DialogTitle>
							{editing
								? t('assets:categories.edit')
								: t('assets:categories.new')}
						</DialogTitle>
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={summaryItems(errors)} formMessage={formMessage} />

					<div className='grid gap-4 sm:grid-cols-2'>
						<FormField id='category-name' label={t('assets:categories.name')} required error={errors['category-name']}>
							<Input
								id='category-name'
								maxLength={200}
								aria-invalid={Boolean(errors['category-name'])}
								value={name}
								onChange={(event) => setName(event.target.value)}
							/>
						</FormField>
						<FormField id='category-code' label={t('assets:categories.code')} required error={errors['category-code']}>
							<Input
								id='category-code'
								maxLength={32}
								aria-invalid={Boolean(errors['category-code'])}
								className='font-mono uppercase'
								value={code}
								disabled={editing}
								onChange={(event) => setCode(event.target.value)}
							/>
							{editing ? (
								<FieldDescription>
									{t('assets:categories.immutableHint')}
								</FieldDescription>
							) : null}
						</FormField>
						<FormField id='category-kind' label={t('assets:categories.itemKind')} required>
							<Select
								value={itemKind}
								onValueChange={(value: string | null) =>
									setItemKind((value ?? 'equipment') as TItemKind)
								}
							>
								<SelectTrigger id='category-kind' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{ITEM_KINDS.map((value) => (
										<SelectItem key={value} value={value}>
											{t(`assets:itemKind.${value}`)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</FormField>
						<FormField id='category-method' label={t('assets:categories.depMethod')} required>
							<Select
								value={method}
								onValueChange={(value: string | null) =>
									setMethod((value ?? 'straight_line') as TDepreciationMethod)
								}
							>
								<SelectTrigger id='category-method' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{DEPRECIATION_METHODS.map((value) => (
										<SelectItem key={value} value={value}>
											{t(`assets:depreciationMethod.${value}`)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</FormField>
						<FormField id='category-life' label={t('assets:categories.lifeMonths')} optional className='sm:col-span-2' error={errors['category-life']}>
							<Input
								id='category-life'
								type='number'
								min={1}
								step={1}
								inputMode='numeric'
								aria-invalid={Boolean(errors['category-life'])}
								value={lifeMonths}
								onChange={(event) => setLifeMonths(event.target.value)}
							/>
						</FormField>
					</div>

					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={submitting}>
							{submitting ? t('common:action.saving') : t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
