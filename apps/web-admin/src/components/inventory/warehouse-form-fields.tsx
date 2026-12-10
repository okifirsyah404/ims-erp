import { useTranslation } from 'react-i18next';

import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { Field, FieldError, FieldGroup } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { AddressLocationField } from '@/components/form/address-location-field';
import { FieldLabel } from '@/components/form/field-label';
import { ImageGalleryField } from '@/components/image-gallery-field';
import type { TWarehouseDataErrors, TWarehouseFormValues } from '@/lib/warehouse-form';
import { LocationCascade } from './location-cascade';

/**
 * Photo, code, name and the "default" (and, on edit, "active") switches.
 *
 * @remarks
 * Code is read-only on edit: the backend rejects it on update. The "active"
 * switch is edit-only; a new warehouse is always active (WA-7-1).
 */
export function WarehouseDataFields({
	values,
	onChange,
	errors = {},
	warehouseId,
	isEdit = false,
	disabled = false,
}: {
	values: TWarehouseFormValues;
	onChange: (patch: Partial<TWarehouseFormValues>) => void;
	errors?: TWarehouseDataErrors;
	/** Saved warehouse id, for the gallery of an existing warehouse. */
	warehouseId?: string;
	isEdit?: boolean;
	disabled?: boolean;
}) {
	const { t } = useTranslation(['warehouse']);
	return (
		<div className='flex flex-col gap-4'>
			<ImageGalleryField
				label={t('warehouse:warehouseForm.photo')}
				entityPath={warehouseId ? `/warehouses/${warehouseId}` : undefined}
				queue={values.imageFiles}
				onQueueChange={(imageFiles) => onChange({ imageFiles })}
				disabled={disabled}
			/>
			<FieldGroup className='grid gap-4 sm:grid-cols-2'>
				<Field data-invalid={errors.code ? true : undefined}>
					<FieldLabel htmlFor='warehouse-code' required={!isEdit}>
						{t('warehouse:warehouseForm.code')}
					</FieldLabel>
					<Input
						id='warehouse-code'
						value={values.code}
						onChange={(event) => onChange({ code: event.target.value })}
						readOnly={isEdit}
						disabled={disabled}
						maxLength={32}
						aria-invalid={errors.code ? true : undefined}
					/>
					{errors.code ? <FieldError>{errors.code}</FieldError> : null}
				</Field>
				<Field data-invalid={errors.name ? true : undefined}>
					<FieldLabel htmlFor='warehouse-name' required>
						{t('warehouse:warehouseForm.name')}
					</FieldLabel>
					<Input
						id='warehouse-name'
						value={values.name}
						onChange={(event) => onChange({ name: event.target.value })}
						disabled={disabled}
						aria-invalid={errors.name ? true : undefined}
					/>
					{errors.name ? <FieldError>{errors.name}</FieldError> : null}
				</Field>
			</FieldGroup>
			<div className='flex flex-col gap-3'>
				<Field orientation='horizontal'>
					<Checkbox
						id='warehouse-is-default'
						checked={values.isDefault}
						disabled={disabled}
						onCheckedChange={(checked) => onChange({ isDefault: checked === true })}
					/>
					<FieldLabel htmlFor='warehouse-is-default'>
						{t('warehouse:warehouseForm.isDefault')}
					</FieldLabel>
				</Field>
				<p className='text-xs text-muted-foreground'>
					{t('warehouse:warehouseForm.isDefaultHint')}
				</p>
				{isEdit ? (
					<Field orientation='horizontal'>
						<Checkbox
							id='warehouse-is-active'
							checked={values.isActive}
							disabled={disabled}
							onCheckedChange={(checked) => onChange({ isActive: checked === true })}
						/>
						<FieldLabel htmlFor='warehouse-is-active'>
							{t('warehouse:warehouseForm.isActive')}
						</FieldLabel>
					</Field>
				) : null}
			</div>
		</div>
	);
}

/**
 * Address label, RT, RW, postal code, then the shared picker (street,
 * region combobox, optional map point).
 */
export function WarehouseAddressFields({
	values,
	onChange,
	initialVillageId,
	disabled = false,
}: {
	values: TWarehouseFormValues;
	onChange: (patch: Partial<TWarehouseFormValues>) => void;
	/** Stored village id of an existing address, to rebuild the combobox. */
	initialVillageId?: string | null;
	disabled?: boolean;
}) {
	const { t } = useTranslation(['warehouse']);
	return (
		<div className='flex flex-col gap-4'>
			<FieldGroup className='grid gap-4 sm:grid-cols-4'>
				<Field>
					<FieldLabel htmlFor='warehouse-address-label' optional>
						{t('warehouse:address.label')}
					</FieldLabel>
					<Input
						id='warehouse-address-label'
						value={values.label}
						disabled={disabled}
						onChange={(event) => onChange({ label: event.target.value })}
					/>
				</Field>
				<Field>
					<FieldLabel htmlFor='warehouse-address-rt' optional>
						{t('warehouse:address.rt')}
					</FieldLabel>
					<Input
						id='warehouse-address-rt'
						value={values.rt}
						disabled={disabled}
						maxLength={8}
						onChange={(event) => onChange({ rt: event.target.value })}
					/>
				</Field>
				<Field>
					<FieldLabel htmlFor='warehouse-address-rw' optional>
						{t('warehouse:address.rw')}
					</FieldLabel>
					<Input
						id='warehouse-address-rw'
						value={values.rw}
						disabled={disabled}
						maxLength={8}
						onChange={(event) => onChange({ rw: event.target.value })}
					/>
				</Field>
				<Field>
					<FieldLabel htmlFor='warehouse-address-postal' optional>
						{t('warehouse:address.postalCode')}
					</FieldLabel>
					<Input
						id='warehouse-address-postal'
						value={values.postalCode}
						disabled={disabled}
						maxLength={10}
						onChange={(event) => onChange({ postalCode: event.target.value })}
					/>
				</Field>
			</FieldGroup>
			<AddressLocationField
				value={values.address}
				disabled={disabled}
				onChange={(address) => onChange({ address })}
			>
				<LocationCascade
					value={values.location}
					initialVillageId={initialVillageId}
					disabled={disabled}
					onChange={(location) =>
						onChange({
							location,
							address: { ...values.address, villageId: location.villageId },
						})
					}
				/>
			</AddressLocationField>
		</div>
	);
}
