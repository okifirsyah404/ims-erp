import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { FieldGroup } from '@ims-erp/ui/components/field';
import { RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { acceptOrFocus, phoneInvalid, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';
import { Input } from '@ims-erp/ui/components/input';
import { NativeSelect } from '@ims-erp/ui/components/native-select';
import {
	BORROWING_PURPOSES,
	GUEST_ID_TYPES,
	createBorrowing,
	type TBorrowableUnit,
	type TBorrowerInput,
	type TBorrowerOption,
	type TBorrowingItemInput,
	type TBorrowingPurpose,
	type TGuestIdType,
} from '@/lib/borrowing-api';
import { UnitCombobox, borrowableUnitLabel } from '@/components/assets/unit-combobox';
import { BorrowerCombobox } from '@/components/assets/borrower-combobox';
import { toast } from '@/components/toast';
import { CountryPhoneField } from '@/components/form/country-phone-field';
import { FormDialog } from '@/components/form/form-dialog';

/** One unit the user has added to the request. */
type TUnitDraft = {
	/** React key, so removing a row cannot reuse another row's state. */
	key: number;
	itemId: string;
	label: string;
};

let nextKey = 1;

/**
 * The borrowing create form, with the three borrower paths as tabs.
 *
 * @remarks
 * **Creating a borrowing does not move stock.** The document starts in
 * `requested`; issuing it is a separate action by someone holding
 * `asset_borrowing:issue`. That split is why this form has no "issue" button — a form
 * that could hand out a tool would bypass approval entirely.
 *
 * The three borrower kinds are modelled as a **discriminated union** end to end
 * (here, in `borrowing-api.ts`, and in the backend schema), so switching tabs
 * cannot leave a guest's `borrowerUserId` set alongside `guestName`. On submit
 * only the active branch's fields are sent; the backend rejects a mixed body at
 * the edge rather than trusting this form to be careful.
 *
 * The unit picker ({@link UnitCombobox}, M06-1) lists units ready to borrow
 * from an endpoint guarded by `asset_borrowing:create`, so a technician needs no
 * `asset:read` and never sees asset value. The backend re-checks availability
 * and custody under guard, so the list is a convenience rather than a second
 * source of truth.
 *
 * P7-6 pattern (U-7e, F68): the form sits in three sections (borrower,
 * details, units) inside the dialog, required fields carry a star and are
 * checked on submit (the button is never disabled for missing fields), a
 * refused request stays on the form, and there is always a Cancel.
 */
export function BorrowingForm({ onCreated, onCancel }: { onCreated?: () => void; onCancel?: () => void } = {}) {
	const { t } = useTranslation(['assets', 'common']);
	const queryClient = useQueryClient();

	const [borrowerType, setBorrowerType] = useState<
		'user' | 'customer' | 'guest'
	>('user');
	// ERP-0250 (OD4): picked by name; only the id is sent.
	const [borrowerUser, setBorrowerUser] = useState<TBorrowerOption | null>(null);
	const [borrowerCustomer, setBorrowerCustomer] = useState<TBorrowerOption | null>(null);
	const [guestName, setGuestName] = useState('');
	const [guestPhone, setGuestPhone] = useState('');
	const [guestIdType, setGuestIdType] = useState<TGuestIdType | ''>('');
	const [guestIdNumber, setGuestIdNumber] = useState('');
	const [guestAddressText, setGuestAddressText] = useState('');
	const [guestIdDocumentRef, setGuestIdDocumentRef] = useState('');
	const [purpose, setPurpose] = useState<TBorrowingPurpose>('internal_use');
	const [dueAt, setDueAt] = useState('');
	const [notes, setNotes] = useState('');
	const [units, setUnits] = useState<TUnitDraft[]>([]);
	const [unitPick, setUnitPick] = useState<TBorrowableUnit | null>(null);
	const [errors, setErrors] = useState<TFormErrors>({});

	const creation = useMutation({
		mutationFn: (input: Parameters<typeof createBorrowing>[0]) =>
			createBorrowing(input),
		onSuccess: () => {
			// Also refreshes the unit picker (`['assets', 'borrowings', 'available-units']`).
			void queryClient.invalidateQueries({ queryKey: ['assets'] });
			toast.success(t('assets:borrowingForm.created'));
			setUnits([]);
			setNotes('');
			onCreated?.();
		},
	});

	/** Assembles the borrower branch, or explains what is missing. */
	function buildBorrower(): TBorrowerInput | null {
		if (borrowerType === 'user') {
			if (!borrowerUser) return null;
			return { borrowerType: 'user', borrowerUserId: borrowerUser.id };
		}
		if (borrowerType === 'customer') {
			if (!borrowerCustomer) return null;
			return { borrowerType: 'customer', borrowerCustomerId: borrowerCustomer.id };
		}
		// The backend's schema CHECK requires the name/phone/id triple, so the form
		// refuses to submit without all three rather than earning a 422.
		if (!guestName || !guestPhone || !guestIdNumber) return null;
		return {
			borrowerType: 'guest',
			guestName,
			guestPhone,
			guestIdType: guestIdType === '' ? null : guestIdType,
			guestIdNumber,
			guestAddressText: guestAddressText === '' ? null : guestAddressText,
			guestIdDocumentRef: guestIdDocumentRef === '' ? null : guestIdDocumentRef,
		};
	}

	function addUnit() {
		if (!unitPick) return;
		if (units.some((unit) => unit.itemId === unitPick.id)) return;
		setUnits((current) => [
			...current,
			{
				key: nextKey++,
				itemId: unitPick.id,
				label: borrowableUnitLabel(unitPick),
			},
		]);
		setUnitPick(null);
	}

	function validate(): TFormErrors {
		const required = (label: string) => t('common:formError.required', { label });
		const found: TFormErrors = {};
		if (borrowerType === 'user') {
			found.borrowerUserId = borrowerUser ? undefined : required(t('assets:borrowingForm.userId'));
		} else if (borrowerType === 'customer') {
			found.borrowerCustomerId = borrowerCustomer ? undefined : required(t('assets:borrowingForm.customerId'));
		} else {
			found.guestName = guestName.trim() ? undefined : required(t('assets:borrowingForm.guestName'));
			found.guestPhone = phoneInvalid('guestPhone')
				? t('common:formError.invalidFormat', { label: t('assets:borrowingForm.guestPhone') })
				: guestPhone
					? undefined
					: required(t('assets:borrowingForm.guestPhone'));
			found.guestIdNumber = guestIdNumber.trim() ? undefined : required(t('assets:borrowingForm.guestIdNumber'));
		}
		found.dueAt = dueAt ? undefined : required(t('assets:borrowingForm.dueAt'));
		found.unitInput = units.length > 0 ? undefined : t('common:formError.emptyTable', { label: t('assets:borrowingForm.unit') });
		return found;
	}

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!acceptOrFocus(validate(), setErrors)) return;
		const borrower = buildBorrower();
		if (!borrower) return;

		const items: TBorrowingItemInput[] = units.map((unit) => ({
			itemId: unit.itemId,
		}));

		creation.mutate({
			...borrower,
			purpose,
			dueAt: new Date(dueAt).toISOString(),
			notes: notes === '' ? null : notes,
			items,
		});
	}

	return (
		<form noValidate onSubmit={handleSubmit} className='flex flex-col gap-6'>
			<RequiredLegend />
			<FormErrorSummary items={summaryItems(errors)} formMessage={creation.error?.message} />
			<section className='flex flex-col gap-4'>
				<h3 className='text-sm font-semibold'>{t('assets:borrowingForm.borrowerSection')}</h3>
				<FieldGroup>
					<FormField id='borrowerType' label={t('assets:borrowingForm.borrowerType')} required>
						<NativeSelect
							id='borrowerType'
							value={borrowerType}
							onChange={(event) =>
								setBorrowerType(
									event.target.value as 'user' | 'customer' | 'guest',
								)
							}
						>
							<option value='user'>{t('assets:borrowingForm.user')}</option>
							<option value='customer'>
								{t('assets:borrowingForm.customer')}
							</option>
							<option value='guest'>
								{t('assets:borrowingForm.guest')}
							</option>
						</NativeSelect>
					</FormField>

					{borrowerType === 'user' ? (
						<FormField
							id='borrowerUserId'
							label={t('assets:borrowingForm.userId')}
							required
							description={t('assets:borrowingForm.userHint')}
							error={errors.borrowerUserId}
						>
							<BorrowerCombobox
								id='borrowerUserId'
								type='user'
								value={borrowerUser}
								onChange={setBorrowerUser}
							/>
						</FormField>
					) : null}

					{borrowerType === 'customer' ? (
						<FormField id='borrowerCustomerId' label={t('assets:borrowingForm.customerId')} required error={errors.borrowerCustomerId}>
							<BorrowerCombobox
								id='borrowerCustomerId'
								type='customer'
								value={borrowerCustomer}
								onChange={setBorrowerCustomer}
							/>
						</FormField>
					) : null}

					{borrowerType === 'guest' ? (
						<>
							<FormField id='guestName' label={t('assets:borrowingForm.guestName')} required error={errors.guestName}>
								<Input
									id='guestName'
									maxLength={200}
									aria-invalid={Boolean(errors.guestName)}
									value={guestName}
									onChange={(event) => setGuestName(event.target.value)}
								/>
							</FormField>
							<FormField id='guestPhone' label={t('assets:borrowingForm.guestPhone')} required error={errors.guestPhone}>
								<CountryPhoneField id='guestPhone' onChange={setGuestPhone} />
							</FormField>
							<FormField id='guestIdType' label={t('assets:borrowingForm.guestIdType')} optional>
								<NativeSelect
									id='guestIdType'
									value={guestIdType}
									onChange={(event) =>
										setGuestIdType(event.target.value as TGuestIdType | '')
									}
								>
									<option value=''>—</option>
									{GUEST_ID_TYPES.map((type) => (
										<option key={type} value={type}>
											{t(`assets:guestIdType.${type}` as 'assets:guestIdType.ktp')}
										</option>
									))}
								</NativeSelect>
							</FormField>
							<FormField id='guestIdNumber' label={t('assets:borrowingForm.guestIdNumber')} required error={errors.guestIdNumber}>
								<Input
									id='guestIdNumber'
									maxLength={100}
									aria-invalid={Boolean(errors.guestIdNumber)}
									value={guestIdNumber}
									onChange={(event) => setGuestIdNumber(event.target.value)}
								/>
							</FormField>
							<FormField id='guestAddress' label={t('assets:borrowingForm.guestAddress')} optional>
								<Input
									id='guestAddress'
									value={guestAddressText}
									onChange={(event) =>
										setGuestAddressText(event.target.value)
									}
								/>
							</FormField>
							<FormField id='guestIdDocumentRef' label={t('assets:borrowingForm.guestDocumentRef')} optional>
								<Input
									id='guestIdDocumentRef'
									value={guestIdDocumentRef}
									onChange={(event) =>
										setGuestIdDocumentRef(event.target.value)
									}
								/>
							</FormField>
							<p className='text-xs text-muted-foreground'>
								{t('assets:borrowingForm.identityHint')}
							</p>
						</>
					) : null}
				</FieldGroup>
			</section>

			<section className='flex flex-col gap-4'>
				<h3 className='text-sm font-semibold'>{t('assets:borrowingForm.detailsSection')}</h3>
				<FieldGroup className='grid gap-4 sm:grid-cols-2'>
					<FormField id='purpose' label={t('assets:borrowingForm.purpose')} required>
						<NativeSelect
							id='purpose'
							value={purpose}
							onChange={(event) =>
								setPurpose(event.target.value as TBorrowingPurpose)
							}
						>
							{BORROWING_PURPOSES.map((option) => (
								<option key={option} value={option}>
									{t(
										`assets:borrowingPurpose.${option}` as 'assets:borrowingPurpose.rental',
									)}
								</option>
							))}
						</NativeSelect>
					</FormField>

					<FormField id='dueAt' label={t('assets:borrowingForm.dueAt')} required error={errors.dueAt}>
						<DatePicker
							id='dueAt'
							value={dueAt}
							onChange={setDueAt}
						/>
					</FormField>

					<FormField id='notes' label={t('assets:borrowingForm.notes')} optional className='sm:col-span-2'>
						<Input
							id='notes'
							value={notes}
							onChange={(event) => setNotes(event.target.value)}
						/>
					</FormField>
				</FieldGroup>
			</section>

			<section className='flex flex-col gap-4'>
				<h3 className='text-sm font-semibold'>{t('assets:borrowingForm.units')}</h3>
				<FormField
					id='unitInput'
					label={t('assets:borrowingForm.unit')}
					required
					description={t('assets:borrowingForm.unitsDescription')}
					error={errors.unitInput}
				>
					<div className='flex gap-2'>
						<UnitCombobox
							id='unitInput'
							value={unitPick}
							onChange={setUnitPick}
							excludeIds={units.map((unit) => unit.itemId)}
						/>
						<Button
							type='button'
							variant='secondary'
							onClick={addUnit}
							disabled={!unitPick}
						>
							{t('assets:borrowingForm.addUnit')}
						</Button>
					</div>
				</FormField>
				{units.length === 0 ? (
					<p className='text-xs text-muted-foreground'>
						{t('assets:borrowingForm.emptyLines')}
					</p>
				) : (
					<ol className='space-y-1 text-sm'>
						{units.map((unit) => (
							<li
								key={unit.key}
								className='flex items-center justify-between gap-2'
							>
								<Badge variant='outline' className='font-mono text-xs'>
									{unit.label}
								</Badge>
								<Button
									type='button'
									size='sm'
									variant='ghost'
									onClick={() =>
										setUnits((current) =>
											current.filter((row) => row.key !== unit.key),
										)
									}
								>
									{t('assets:borrowingForm.removeUnit')}
								</Button>
							</li>
						))}
					</ol>
				)}
			</section>

			<div className='flex justify-end gap-2'>
				{onCancel ? (
					<Button type='button' variant='outline' onClick={onCancel}>
						{t('common:action.cancel')}
					</Button>
				) : null}
				<Button type='submit' disabled={creation.isPending}>
					{creation.isPending
						? t('assets:borrowingForm.creating')
						: t('assets:borrowingForm.create')}
				</Button>
			</div>
		</form>
	);
}

/** Create-borrowing dialog; the list/detail page mounts it while open. */
export function BorrowingCreateDialog({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { t } = useTranslation(['assets', 'common']);
	return (
		<FormDialog
			open={open}
			onOpenChange={onOpenChange}
			title={t('assets:borrowingForm.new')}
			description={t('assets:borrowingForm.newDescription')}
		>
			<BorrowingForm onCreated={() => onOpenChange(false)} onCancel={() => onOpenChange(false)} />
		</FormDialog>
	);
}
