import { useTranslation } from 'react-i18next';

import { DocFields, DocNotes, PrintDocument, docCell } from '@/components/documents/print-parts';
import type { TCompanyProfile } from '@/lib/company-api';
import { formatBusinessDateLong, formatIdr } from '@/lib/format';
import type { TInvoiceDetail, TReceipt } from '@/lib/invoice-api';
import { terbilangRupiah } from '@/lib/terbilang';

/** Duty stamp threshold: a receipt of Rp5.000.000 or more carries a Rp10.000 stamp. */
export const STAMP_THRESHOLD_MINOR = 5_000_000_00;

function rp(minor: number): string {
	return formatIdr(minor, { fraction: 'auto', prefix: 'space' });
}

/** "Satu juta rupiah" with only the first letter capitalised. */
function words(minor: number): string {
	return terbilangRupiah(minor).toLowerCase().replace(/^\S/, (letter) => letter.toUpperCase());
}

/**
 * Receipt (kuitansi) print for one payment of an invoice (B-37).
 *
 * @remarks
 * "Telah terima dari / Uang sejumlah / Untuk pembayaran" with the amount in
 * words, as Indonesian receipts are written. The amount is the money
 * actually received; when the customer withheld PPh 23 (B-33) a small table
 * shows received + withheld = settled, with the withholding slip number. A
 * receipt of Rp5.000.000 or more gets a duty stamp box on the signature. A
 * reversed receipt still prints, stamped "DIBATALKAN". The signer is the
 * company signatory of the profile, as on the invoice.
 */
export function ReceiptDocument({
	invoice,
	receipt,
	profile,
}: {
	invoice: TInvoiceDetail;
	receipt: TReceipt;
	profile: TCompanyProfile | null | undefined;
}) {
	const { i18n } = useTranslation();
	const t = i18n.getFixedT('id', 'common');
	const tf = i18n.getFixedT('id', 'finance');
	const customer = invoice.customerSnapshot;
	const settled = receipt.amount + receipt.withholdingAmount;
	const purpose = [
		t('printDoc.receipt.forInvoice', { code: invoice.code ?? '-' }),
		[invoice.description, invoice.title].filter(Boolean).join(' '),
	]
		.filter(Boolean)
		.join(' - ');

	return (
		<PrintDocument profile={profile} title={t('printDoc.receipt.title')} cancelled={receipt.status === 'reversed'}>
			<DocFields
				rows={[
					[t('printDoc.number'), receipt.code],
					[t('printDoc.date'), formatBusinessDateLong(receipt.receivedDate, 'id')],
				]}
			/>

			<table className='mt-4 w-full table-fixed border-collapse'>
				<colgroup>
					<col className='w-[28%]' />
					<col className='w-[72%]' />
				</colgroup>
				<tbody>
					<tr>
						<td className={docCell}>{t('printDoc.receipt.receivedFrom')}</td>
						<td className={`${docCell} font-bold`}>{customer?.name ?? '-'}</td>
					</tr>
					<tr>
						<td className={docCell}>{t('printDoc.receipt.amountInWords')}</td>
						<td className={`${docCell} bg-[#eef1f5] italic`}>{words(receipt.amount)}</td>
					</tr>
					<tr>
						<td className={docCell}>{t('printDoc.receipt.for')}</td>
						<td className={docCell}>{purpose}</td>
					</tr>
					<tr>
						<td className={docCell}>{t('printDoc.receipt.method')}</td>
						<td className={docCell}>
							{tf(`method.${receipt.method}` as const)}
							{receipt.reference ? ` (${t('printDoc.receipt.reference')}: ${receipt.reference})` : ''}
						</td>
					</tr>
				</tbody>
			</table>

			{receipt.withholdingAmount > 0 && (
				<table className='mt-3 ml-auto w-[60%] table-fixed border-collapse'>
					<tbody>
						<tr>
							<td className={docCell}>{t('printDoc.receipt.received')}</td>
							<td className={`${docCell} text-right`}>{rp(receipt.amount)}</td>
						</tr>
						<tr>
							<td className={docCell}>
								{t('printDoc.receipt.withholding')}
								{receipt.withholdingSlipNumber ? ` (${t('printDoc.receipt.slip')}: ${receipt.withholdingSlipNumber})` : ''}
							</td>
							<td className={`${docCell} text-right`}>{rp(receipt.withholdingAmount)}</td>
						</tr>
						<tr className='font-bold'>
							<td className={docCell}>{t('printDoc.receipt.settled')}</td>
							<td className={`${docCell} text-right`}>{rp(settled)}</td>
						</tr>
					</tbody>
				</table>
			)}

			<div className='mt-5 flex items-end justify-between gap-6 [break-inside:avoid]'>
				<div className='border-2 border-black px-4 py-2 text-[14pt] font-bold'>{rp(receipt.amount)}</div>
				<div className='flex flex-col items-center text-center'>
					<div>{formatBusinessDateLong(receipt.receivedDate, 'id')}</div>
					<div>{t('printDoc.receipt.receiver')}</div>
					<div className='relative h-[24mm] w-[45mm]'>
						{receipt.amount >= STAMP_THRESHOLD_MINOR && (
							<div className='absolute top-2 left-0 flex h-[18mm] w-[22mm] items-center justify-center border border-dashed border-gray-500 text-center text-[7pt] text-gray-600'>
								{t('printDoc.receipt.stamp')}
							</div>
						)}
					</div>
					<div className='min-w-[45mm] border-b border-black px-1 font-bold'>{profile?.signatoryName || ' '}</div>
					{profile?.signatoryTitle && <div className='text-[9pt]'>{profile.signatoryTitle}</div>}
				</div>
			</div>

			<DocNotes label={t('printDoc.notes')} text={receipt.status === 'reversed' ? receipt.reversalReason : receipt.notes} />
		</PrintDocument>
	);
}
