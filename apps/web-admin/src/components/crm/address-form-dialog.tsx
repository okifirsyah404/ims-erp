import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { Field, FieldError, FieldGroup } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import {
	EMPTY_LOCATION_SELECTION,
	LocationCascade,
	type TLocationSelection,
} from '@/components/inventory/location-cascade';
import { focusControl } from '@/lib/form-validation';

export type TAddressFormValues = {
	tags: string[];
	label: string | null;
	addressLine: string;
	villageId: string | null;
	postalCode: string | null;
	isDefault: boolean;
};

type TAddressErrors = Partial<Record<'address-line' | 'address-postal', string>>;

/**
 * Add-address dialog shared by companies and people. Writes the shared
 * `location.addresses` shape: canonical tags plus a `default` tag instead of
 * a legacy kind/primary pair. Only the village is stored; the server derives
 * the rest of the location chain.
 *
 * @remarks
 * P7-6 form pattern (U-7a, F5): the street address comes before the region
 * and is required; an empty save shows the message under the field.
 */
export function AddressFormDialog({
	tags: tagChoices,
	submitting,
	onClose,
	onSave,
}: {
	tags: readonly string[];
	submitting: boolean;
	onClose: () => void;
	onSave: (values: TAddressFormValues) => void;
}) {
	const { t } = useTranslation(['crm', 'common']);
	const [kind, setKind] = useState(tagChoices[0] ?? 'other');
	const [label, setLabel] = useState('');
	const [addressLine, setAddressLine] = useState('');
	const [postalCode, setPostalCode] = useState('');
	const [isDefault, setIsDefault] = useState(false);
	const [location, setLocation] = useState<TLocationSelection>(EMPTY_LOCATION_SELECTION);
	const [errors, setErrors] = useState<TAddressErrors>({});

	function validate(): TAddressErrors {
		const next: TAddressErrors = {};
		if (!addressLine.trim()) next['address-line'] = t('common:formError.required', { label: t('crm:customer.address') });
		if (postalCode.trim() && !/^[0-9]+$/.test(postalCode.trim())) {
			next['address-postal'] = t('common:formError.invalidFormat', { label: t('crm:customer.postalCode') });
		}
		return next;
	}

	const summary: TSummaryItem[] = Object.entries(errors).flatMap(([id, text]) => (text ? [{ id, text }] : []));

	return (
		<FormDialog open onOpenChange={(open) => !open && onClose()} title={t('crm:address.add')} className='sm:max-w-xl'>
			<form
				noValidate
				onSubmit={(event) => {
					event.preventDefault();
					const found = validate();
					setErrors(found);
					const first = Object.keys(found)[0];
					if (first) return focusControl(first);
					onSave({
						tags: isDefault ? [...new Set([kind, 'default'])] : [kind],
						label: label.trim() || null,
						addressLine: addressLine.trim(),
						villageId: location.villageId,
						postalCode: postalCode.trim() || null,
						isDefault,
					});
				}}
			>
				<FieldGroup className='py-2'>
					<RequiredLegend />
					<FormErrorSummary items={summary} />
					<div className='grid gap-4 sm:grid-cols-2'>
						<Field>
							<FieldLabel htmlFor='address-kind' required>
								{t('crm:address.kindLabel')}
							</FieldLabel>
							<Select value={kind} onValueChange={(value: string | null) => setKind(value ?? tagChoices[0] ?? 'other')}>
								<SelectTrigger id='address-kind' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{tagChoices.map((value) => (
										<SelectItem key={value} value={value}>
											{t(`crm:address.kind.${value}` as 'address.kind.other')}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>
						<Field>
							<FieldLabel htmlFor='address-label' optional>
								{t('crm:address.label')}
							</FieldLabel>
							<Input id='address-label' maxLength={100} value={label} onChange={(event) => setLabel(event.target.value)} />
						</Field>
					</div>
					<Field data-invalid={errors['address-line'] ? true : undefined}>
						<FieldLabel htmlFor='address-line' required>
							{t('crm:customer.address')}
						</FieldLabel>
						<Textarea
							id='address-line'
							rows={2}
							maxLength={500}
							aria-invalid={errors['address-line'] ? true : undefined}
							value={addressLine}
							onChange={(event) => setAddressLine(event.target.value)}
						/>
						{errors['address-line'] && <FieldError>{errors['address-line']}</FieldError>}
					</Field>
					<LocationCascade value={location} initialVillageId={null} onChange={setLocation} />
					<Field className='sm:max-w-48' data-invalid={errors['address-postal'] ? true : undefined}>
						<FieldLabel htmlFor='address-postal' optional>
							{t('crm:customer.postalCode')}
						</FieldLabel>
						<Input
							id='address-postal'
							inputMode='numeric'
							maxLength={10}
							aria-invalid={errors['address-postal'] ? true : undefined}
							value={postalCode}
							onChange={(event) => setPostalCode(event.target.value)}
						/>
						{errors['address-postal'] && <FieldError>{errors['address-postal']}</FieldError>}
					</Field>
					<Field orientation='horizontal'>
						<Checkbox id='address-primary' checked={isDefault} onCheckedChange={(checked) => setIsDefault(checked === true)} />
						<FieldLabel htmlFor='address-primary'>{t('crm:address.primary')}</FieldLabel>
					</Field>
				</FieldGroup>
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
