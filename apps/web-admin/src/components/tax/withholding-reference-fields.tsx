import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Field } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { FieldLabel } from '@/components/form/field-label';
import { REFERENCE_DOCUMENT_TYPES, type TReferenceDocumentType, type TWithholdingRecord } from '@/lib/tax-api';

/** Form state of the reference document of a bukti potong (M10-9). */
export type TReferenceValue = {
	type: TReferenceDocumentType | '';
	number: string;
	date: string;
};

export const EMPTY_REFERENCE: TReferenceValue = { type: '', number: '', date: '' };

export const referenceOf = (record: TWithholdingRecord | null): TReferenceValue => ({
	type: record?.referenceDocumentType ?? '',
	number: record?.referenceDocumentNumber ?? '',
	date: record?.referenceDocumentDate ?? '',
});

/** The API fields of the form state: empty parts are sent as null. */
export const referencePayload = (value: TReferenceValue) => ({
	referenceDocumentType: value.type === '' ? null : value.type,
	referenceDocumentNumber: value.number.trim() === '' ? null : value.number.trim(),
	referenceDocumentDate: value.date === '' ? null : value.date,
});

/**
 * Kind, number and date of the reference document of a withholding (M10-9),
 * each with its visible label (U-7f).
 *
 * @remarks
 * All three are optional: the Coretax export uses PaymentProof, the record
 * code and the transaction date for what is left empty. A supplier payment
 * fills them from the bill (CommercialInvoice). The date picker cannot be
 * emptied on its own, so a clear button resets all three (M10-9-F4).
 */
export function WithholdingReferenceFields({
	value,
	onChange,
	idPrefix,
}: {
	value: TReferenceValue;
	onChange: (value: TReferenceValue) => void;
	idPrefix: string;
}) {
	const { t } = useTranslation(['tax']);
	return (
		<div className='flex flex-col gap-2'>
			<div className='grid gap-3 sm:grid-cols-3'>
				<Field>
					<FieldLabel htmlFor={`${idPrefix}-type`} optional>
						{t('tax:withholding.referenceType')}
					</FieldLabel>
					<Select
						value={value.type === '' ? 'none' : value.type}
						onValueChange={(next: string | null) =>
							onChange({ ...value, type: next == null || next === 'none' ? '' : (next as TReferenceDocumentType) })
						}
					>
						<SelectTrigger id={`${idPrefix}-type`} className='w-full'>
							<SelectValue>
								{value.type === '' ? t('tax:withholding.referenceTypeNone') : t(`tax:withholding.referenceTypeValue.${value.type}`)}
							</SelectValue>
						</SelectTrigger>
						<SelectContent>
							<SelectItem value='none'>{t('tax:withholding.referenceTypeNone')}</SelectItem>
							{REFERENCE_DOCUMENT_TYPES.map((type) => (
								<SelectItem key={type} value={type}>
									{t(`tax:withholding.referenceTypeValue.${type}`)}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</Field>
				<Field>
					<FieldLabel htmlFor={`${idPrefix}-number`} optional>
						{t('tax:withholding.referenceNumber')}
					</FieldLabel>
					<Input
						id={`${idPrefix}-number`}
						maxLength={100}
						value={value.number}
						onChange={(event) => onChange({ ...value, number: event.target.value })}
					/>
				</Field>
				<Field>
					<FieldLabel htmlFor={`${idPrefix}-date`} optional>
						{t('tax:withholding.referenceDate')}
					</FieldLabel>
					<DatePicker id={`${idPrefix}-date`} value={value.date} onChange={(next) => onChange({ ...value, date: next })} />
				</Field>
			</div>
			{value.type !== '' || value.number !== '' || value.date !== '' ? (
				<Button type='button' size='sm' variant='ghost' className='self-start' onClick={() => onChange(EMPTY_REFERENCE)}>
					{t('tax:withholding.referenceClear')}
				</Button>
			) : null}
		</div>
	);
}
