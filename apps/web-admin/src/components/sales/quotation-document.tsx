import { useTranslation } from 'react-i18next';

import type { TCompanyProfile } from '@/lib/company-api';
import { formatBusinessDateLong, formatIdr } from '@/lib/format';
import { formatBps } from '@/lib/investor-api';
import { termLines, type TQuotationDetail, type TQuotationItem, type TQuotationSection } from '@/lib/quotation-api';
import { terbilangRupiah } from '@/lib/terbilang';

/**
 * WA-10-2 (ERP-0329): the fixed print labels of the SPH, as in the company's
 * sample. The SPH goes to Indonesian customers whatever language the user's
 * screen is in, so these are deliberately not translated. Rates are printed
 * in the labels ("Diskon net 5%", "PPN 11%").
 */
const PRINT_LABELS = {
	no: 'NO',
	description: 'DESCRIPTION',
	detail: 'DETAIL',
	price: 'PRICE',
	qty: 'QTY',
	unit: 'SATUAN',
	subtotal: 'SUBTOTAL',
	sectionTotal: (title: string) => (title ? `Total ${title}` : 'Total'),
	lineDiscount: 'Diskon',
	sumAll: 'SUB JUMLAH',
	netDiscount: (rateBps: number) => `Diskon net ${formatBps(rateBps, 'id')}`,
	afterDiscount: 'Total setelah diskon',
	vat: (rateBps: number) => `PPN ${formatBps(rateBps, 'id')}`,
	grandTotal: 'TOTAL JUMLAH',
	inWords: 'Terbilang',
	terms: 'Term of Condition',
	regards: 'Hormat kami',
} as const;

/** Amounts as on the company's SPH: "50,000,000" (the "Rp" sits in its own spot). */
function amount(minor: number): string {
	return formatIdr(minor, { fraction: 'auto', prefix: 'none', locale: 'en-US' });
}

/** "Tujuh Ratus Sembilan Puluh Sembilan Juta Rupiah" — every word capitalised, as printed. */
function inWords(minor: number): string {
	return terbilangRupiah(minor).replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
}

const cell = 'border border-black px-1.5 py-0.5';

function Money({ value, bold }: { value: number; bold?: boolean }) {
	return (
		<div className={`flex justify-between gap-2 whitespace-nowrap ${bold ? 'font-bold' : ''}`}>
			<span>Rp</span>
			<span>{value < 0 ? `(${amount(-value)})` : amount(value)}</span>
		</div>
	);
}

/** Shared letterhead: logo, legal name, tagline, double rule. */
export function Letterhead({ profile }: { profile: TCompanyProfile | null | undefined }) {
	return (
		<div className='pb-2'>
			<div className='flex items-center justify-center gap-6'>
				{profile?.logoUrl && <img src={profile.logoUrl} alt='' className='h-[22mm] w-auto object-contain' />}
				<div className='text-center font-serif leading-tight'>
					<div className='text-[24pt] font-bold tracking-wide text-[#1f2a44]'>{profile?.legalName ?? ''}</div>
					{profile?.tagline && <div className='whitespace-pre-line text-[10pt]'>{profile.tagline}</div>}
				</div>
			</div>
			<div className='mx-[15%] mt-1 border-b-[3px] border-double border-gray-600' />
		</div>
	);
}

/**
 * Quotation (SPH) print in the company's SPH format (WA-10-2, sample in
 * `.agents/samples-private/`, not committed): letterhead repeated on every
 * page; amber heading bar; Kepada/Up/Telp/Hal and Date/Ref/Payment/Guaranty;
 * the lines grouped in sections (title bar, NO / DESCRIPTION / DETAIL /
 * PRICE / QTY / SATUAN / SUBTOTAL rows, "Total ‹section›"); then SUB JUMLAH,
 * the net discount, the total after discount, PPN and TOTAL JUMLAH with the
 * terbilang of the grand total beside them; terms and the signature below.
 *
 * @remarks
 * The table and summary labels are the fixed {@link PRINT_LABELS}; the
 * header block still reads the `id` bundle (`getFixedT`). Only snapshotted
 * data and the server's totals are rendered, so a print matches what was
 * approved. A single untitled section prints as one flat list without a
 * title bar or section total (SUB JUMLAH follows). A line priced 0 prints an
 * empty price and subtotal.
 */
export function QuotationDocument({
	quotation,
	profile,
}: {
	quotation: TQuotationDetail;
	profile: TCompanyProfile | null | undefined;
}) {
	const { i18n } = useTranslation();
	const t = i18n.getFixedT('id', 'sales');
	const customer = quotation.customerSnapshot;
	const sections = quotation.sections;
	const flat = sections.length === 1 && sections[0]!.title === '';
	const summary: { label: string; value: number; bold?: boolean }[] = [
		{ label: PRINT_LABELS.sumAll, value: quotation.sectionsSubtotal },
	];
	if (quotation.netDiscountRateBps > 0) {
		summary.push({ label: PRINT_LABELS.netDiscount(quotation.netDiscountRateBps), value: -quotation.netDiscountAmount });
		summary.push({ label: PRINT_LABELS.afterDiscount, value: quotation.totalAfterDiscount });
	}
	if (quotation.vatEnabled) summary.push({ label: PRINT_LABELS.vat(quotation.vatRateBps), value: quotation.taxTotal });
	summary.push({ label: PRINT_LABELS.grandTotal, value: quotation.grandTotal, bold: true });
	const info: [string, string | null][] = [
		[t('doc.to'), customer.name],
		[t('doc.date'), formatBusinessDateLong(quotation.quotationDate, 'id')],
		[t('doc.attention'), quotation.attention],
		[t('doc.ref'), quotation.code],
		[t('doc.phone'), customer.phone ?? customer.whatsapp],
		[t('doc.payment'), quotation.paymentTerms],
		[t('doc.subject'), quotation.title],
		[t('doc.guarantee'), quotation.guarantee],
	];
	const terms = quotation.terms ? termLines(quotation.terms) : [];

	return (
		<article className='bg-white [-webkit-print-color-adjust:exact] [print-color-adjust:exact] font-[Arial,Helvetica,sans-serif] text-[10.5pt] leading-snug text-black'>
			<style>{'@page { size: A4 portrait; margin: 16mm 18mm; }'}</style>
			{/* A table header repeats on every printed page: that is the letterhead. */}
			<table className='w-full border-collapse'>
				<thead>
					<tr>
						<td>
							<Letterhead profile={profile} />
						</td>
					</tr>
				</thead>
				<tbody>
					<tr>
						<td>
							<div className='mt-2 bg-[#ffc000] py-1 text-center font-bold print:bg-[#ffc000]'>
								{quotation.heading ?? t('doc.heading')}
							</div>

							<div className='mt-2 grid grid-cols-[13%_44%_12%_31%] gap-y-1.5 font-bold'>
								{info.map(([label, value]) => (
									<div key={label} className='contents'>
										<div>{label}</div>
										<div className='[overflow-wrap:anywhere]'>{': '}{value ?? ''}</div>
									</div>
								))}
							</div>
							<div className='mt-1 mb-2 border-b-4 border-double border-[#9dc3e6]' />

							<table className='w-full table-fixed border-collapse border border-black text-[9.5pt]'>
								<colgroup>
									<col className='w-[4%]' />
									<col className='w-[30%]' />
									<col className='w-[16%]' />
									<col className='w-[16%]' />
									<col className='w-[6%]' />
									<col className='w-[9%]' />
									<col className='w-[19%]' />
								</colgroup>
								<thead className='[display:table-row-group]'>
									<tr className='text-center font-bold'>
										<th className={cell}>{PRINT_LABELS.no}</th>
										<th className={cell}>{PRINT_LABELS.description}</th>
										<th className={cell}>{PRINT_LABELS.detail}</th>
										<th className={cell}>{PRINT_LABELS.price}</th>
										<th className={cell}>{PRINT_LABELS.qty}</th>
										<th className={cell}>{PRINT_LABELS.unit}</th>
										<th className={cell}>{PRINT_LABELS.subtotal}</th>
									</tr>
								</thead>
								{sections.map((section) => (
									<SectionRows key={section.id} section={section} flat={flat} />
								))}
								<tbody className='[break-inside:avoid]'>
									{summary.map((row, index) => (
										<tr key={row.label} className='font-bold'>
											{index === 0 && (
												<td className={`${cell} py-1.5 align-top`} colSpan={3} rowSpan={summary.length}>
													{PRINT_LABELS.inWords} : {inWords(quotation.grandTotal)}.
												</td>
											)}
											<td className={`${cell} whitespace-nowrap`} colSpan={3}>
												{row.label}
											</td>
											<td className={cell}>
												<Money value={row.value} />
											</td>
										</tr>
									))}
								</tbody>
							</table>

							<div className='mt-3 grid grid-cols-[1fr_32%] gap-6 [break-inside:avoid]'>
								<div className='text-[10pt]'>
									{terms.length > 0 && (
										<>
											<div className='font-bold underline'>{PRINT_LABELS.terms}</div>
											<ol className='list-decimal pl-5'>
												{terms.map((line, index) => (
													<li key={index}>{line}</li>
												))}
											</ol>
										</>
									)}
									{quotation.notes && <div className='mt-2 whitespace-pre-wrap'>{quotation.notes}</div>}
								</div>
								<div className='text-center text-[11pt]'>
									<div>{PRINT_LABELS.regards},</div>
									<div className='flex h-[28mm] items-center justify-center'>
										{profile?.signatureUrl && (
											<img src={profile.signatureUrl} alt='' className='max-h-full max-w-full object-contain' />
										)}
									</div>
									<div className='font-bold underline'>{profile?.signatoryName ?? ''}</div>
									{profile?.signatoryTitle && <div>{profile.signatoryTitle}</div>}
								</div>
							</div>
						</td>
					</tr>
				</tbody>
			</table>
		</article>
	);
}

/**
 * One section: its title bar (kept with the first line), the lines (one body
 * each, so a page break never cuts a line) and its "Total ‹section›" row.
 * A lone untitled section (`flat`) prints neither the bar nor the total.
 */
function SectionRows({ section, flat }: { section: TQuotationSection; flat: boolean }) {
	const [first, ...rest] = section.items;
	const titled = section.title !== '';
	return (
		<>
			<tbody className='[break-inside:avoid]'>
				{titled && (
					<tr className='[break-after:avoid]'>
						<td className={`${cell} bg-[#d9e1f2] py-1 font-bold print:bg-[#d9e1f2]`} colSpan={7}>
							{section.title}
						</td>
					</tr>
				)}
				{first && <ItemRow number={1} item={first} />}
			</tbody>
			{rest.map((item, index) => (
				<tbody key={item.id} className='[break-inside:avoid]'>
					<ItemRow number={index + 2} item={item} />
				</tbody>
			))}
			{!flat && (
				<tbody className='[break-inside:avoid]'>
					<tr className='font-bold'>
						<td className={`${cell} text-right`} colSpan={6}>
							{PRINT_LABELS.sectionTotal(section.title)}
						</td>
						<td className={cell}>
							<Money value={section.total} />
						</td>
					</tr>
				</tbody>
			)}
		</>
	);
}

/** One line: name and specification with the photo beside them, the detail/note, price, qty, unit, subtotal. */
function ItemRow({ number, item }: { number: number; item: TQuotationItem }) {
	const quantity = Number(item.quantity);
	// WA-10-2: a line priced 0 prints an empty price and subtotal, not "Rp 0".
	const priced = item.unitPrice !== 0;
	return (
		<tr className='align-top'>
			<td className={`${cell} text-center`}>{number}</td>
			<td className={cell}>
				<div className='flex gap-2'>
					<div className='min-w-0 flex-1'>
						<div className='font-bold'>{item.name}</div>
						{item.specification && <div className='whitespace-pre-line text-[9.5pt]'>{item.specification}</div>}
					</div>
					{item.imageUrl && <img src={item.imageUrl} alt='' className='max-h-[30mm] max-w-[35%] shrink-0 object-contain' />}
				</div>
			</td>
			<td className={`${cell} whitespace-pre-line`}>
				{item.note}
				{item.discountAmount > 0 && (
					<div className='whitespace-nowrap'>
						{PRINT_LABELS.lineDiscount} Rp ({amount(item.discountAmount)})
					</div>
				)}
			</td>
			<td className={cell}>{priced && <Money value={item.unitPrice} />}</td>
			<td className={`${cell} text-center`}>{quantity.toLocaleString('en-US')}</td>
			<td className={`${cell} text-center capitalize`}>{item.unit}</td>
			<td className={cell}>{priced && <Money value={item.lineTotal} />}</td>
		</tr>
	);
}
