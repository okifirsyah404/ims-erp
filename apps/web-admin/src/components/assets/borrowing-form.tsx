import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import {
	Card,
	CardContent,
	CardFooter,
	CardDescription,
	CardHeader,
	CardTitle,
} from '@ims-erp/ui/components/card';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Field, FieldDescription, FieldGroup } from '@ims-erp/ui/components/field';
import { FieldLabel } from '@/components/form/field-label';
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
 */
export function BorrowingForm({ onCreated }: { onCreated?: () => void } = {}) {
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
		onError: (error) => toast.error(error.message),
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

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const borrower = buildBorrower();
		if (!borrower || !dueAt || units.length === 0) return;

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

	const canSubmit =
		!creation.isPending && dueAt !== '' && units.length > 0 && buildBorrower() !== null;

	return (
		<form onSubmit={handleSubmit}>
			<Card>
				<CardHeader>
					<CardTitle>
						{t('assets:borrowingForm.new')}
					</CardTitle>
					<CardDescription>
						{t('assets:borrowingForm.newDescription')}
					</CardDescription>
				</CardHeader>
				<CardContent>
					<FieldGroup>
						<Field>
							<FieldLabel htmlFor='borrowerType'>
								{t('assets:borrowingForm.borrowerType')}
							</FieldLabel>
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
						</Field>

						{borrowerType === 'user' ? (
							<Field>
								<FieldLabel htmlFor='borrowerUserId'>
									{t('assets:borrowingForm.userId')}
								</FieldLabel>
								<BorrowerCombobox
									id='borrowerUserId'
									type='user'
									value={borrowerUser}
									onChange={setBorrowerUser}
								/>
								<FieldDescription>{t('assets:borrowingForm.userHint')}</FieldDescription>
							</Field>
						) : null}

						{borrowerType === 'customer' ? (
							<Field>
								<FieldLabel htmlFor='borrowerCustomerId'>
									{t('assets:borrowingForm.customerId')}
								</FieldLabel>
								<BorrowerCombobox
									id='borrowerCustomerId'
									type='customer'
									value={borrowerCustomer}
									onChange={setBorrowerCustomer}
								/>
							</Field>
						) : null}

						{borrowerType === 'guest' ? (
							<>
								<Field>
									<FieldLabel htmlFor='guestName'>
										{t('assets:borrowingForm.guestName')}
									</FieldLabel>
									<Input
										id='guestName'
										value={guestName}
										onChange={(event) => setGuestName(event.target.value)}
									/>
								</Field>
								<Field>
									<FieldLabel htmlFor='guestPhone'>
										{t('assets:borrowingForm.guestPhone')}
									</FieldLabel>
									<CountryPhoneField id='guestPhone' onChange={setGuestPhone} />
								</Field>
								<Field>
									<FieldLabel htmlFor='guestIdType'>
										{t('assets:borrowingForm.guestIdType')}
									</FieldLabel>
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
								</Field>
								<Field>
									<FieldLabel htmlFor='guestIdNumber'>
										{t('assets:borrowingForm.guestIdNumber')}
									</FieldLabel>
									<Input
										id='guestIdNumber'
										value={guestIdNumber}
										onChange={(event) => setGuestIdNumber(event.target.value)}
									/>
								</Field>
								<Field>
									<FieldLabel htmlFor='guestAddress'>
										{t('assets:borrowingForm.guestAddress')}
									</FieldLabel>
									<Input
										id='guestAddress'
										value={guestAddressText}
										onChange={(event) =>
											setGuestAddressText(event.target.value)
										}
									/>
								</Field>
								<Field>
									<FieldLabel htmlFor='guestIdDocumentRef'>
										{t('assets:borrowingForm.guestDocumentRef')}
									</FieldLabel>
									<Input
										id='guestIdDocumentRef'
										value={guestIdDocumentRef}
										onChange={(event) =>
											setGuestIdDocumentRef(event.target.value)
										}
									/>
								</Field>
								<p className='text-xs text-muted-foreground'>
									{t('assets:borrowingForm.identityHint')}
								</p>
							</>
						) : null}

						<Field>
							<FieldLabel htmlFor='purpose'>
								{t('assets:borrowingForm.purpose')}
							</FieldLabel>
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
						</Field>

						<Field>
							<FieldLabel htmlFor='dueAt'>
								{t('assets:borrowingForm.dueAt')}
							</FieldLabel>
							<DatePicker
								id='dueAt'
								value={dueAt}
								onChange={setDueAt}
							/>
						</Field>

						<Field>
							<FieldLabel htmlFor='notes' optional>
								{t('assets:borrowingForm.notes')}
							</FieldLabel>
							<Input
								id='notes'
								value={notes}
								onChange={(event) => setNotes(event.target.value)}
							/>
						</Field>

						<Field>
							<FieldLabel htmlFor='unitInput'>
								{t('assets:borrowingForm.units')}
							</FieldLabel>
							<FieldDescription>
								{t('assets:borrowingForm.unitsDescription')}
							</FieldDescription>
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
						</Field>
					</FieldGroup>
				</CardContent>
				<CardFooter className='justify-end gap-2'>
					<Button type='submit' disabled={!canSubmit}>
						{creation.isPending
							? t('assets:borrowingForm.creating')
							: t('assets:borrowingForm.create')}
					</Button>
				</CardFooter>
			</Card>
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
			<BorrowingForm onCreated={() => onOpenChange(false)} />
		</FormDialog>
	);
}
