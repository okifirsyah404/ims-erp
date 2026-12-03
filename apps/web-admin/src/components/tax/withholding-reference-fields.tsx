import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Input } from '@ims-erp/ui/components/input';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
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
 * Kind, number and date of the reference document of a withholding (M10-9).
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
		<div className='flex flex-wrap gap-2'>
			<Select
				value={value.type === '' ? 'none' : value.type}
				onValueChange={(next: string | null) =>
					onChange({ ...value, type: next == null || next === 'none' ? '' : (next as TReferenceDocumentType) })
				}
			>
				<SelectTrigger id={`${idPrefix}-type`} aria-label={t('tax:withholding.referenceType')} className='w-48'>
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
			<Input
				id={`${idPrefix}-number`}
				aria-label={t('tax:withholding.referenceNumber')}
				className='w-48'
				maxLength={100}
				placeholder={t('tax:withholding.referenceNumber')}
				value={value.number}
				onChange={(event) => onChange({ ...value, number: event.target.value })}
			/>
			<DatePicker
				id={`${idPrefix}-date`}
				aria-label={t('tax:withholding.referenceDate')}
				className='w-40'
				value={value.date}
				onChange={(next) => onChange({ ...value, date: next })}
			/>
			{value.type !== '' || value.number !== '' || value.date !== '' ? (
				<Button type='button' size='sm' variant='ghost' onClick={() => onChange(EMPTY_REFERENCE)}>
					{t('tax:withholding.referenceClear')}
				</Button>
			) : null}
		</div>
	);
}
