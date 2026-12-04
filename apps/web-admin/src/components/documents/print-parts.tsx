import { Button } from '@ims-erp/ui/components/button';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { ErrorState } from '@/components/empty-state';
import type { TCompanyProfile } from '@/lib/company-api';

/**
 * Shared parts of the B-37 print documents (receipt, sales order, goods
 * receipt, purchase return, sales return).
 *
 * @remarks
 * The company has no paper sample for these five documents (NM-11), so they
 * follow the house style of the existing prints: the letterhead of the
 * delivery note, the bordered tables of the invoice, A4 paper. Labels come
 * from the `id` bundle (`getFixedT`): the company's documents are Indonesian
 * whatever the UI language.
 */
export const docCell = 'border border-black px-2 py-1 align-top';

/** Page frame of a print route: back link, Print button, the paper. */
export function PrintPage({
	back,
	ready,
	error,
	children,
}: {
	back: ReactNode;
	ready: boolean;
	error: unknown;
	children: ReactNode;
}) {
	const { t } = useTranslation('common');
	return (
		<div className='flex flex-col gap-4'>
			<div className='flex justify-between gap-2 print:hidden'>
				{back}
				<Button onClick={() => window.print()} disabled={!ready}>
					{t('printDoc.print')}
				</Button>
			</div>
			{error ? (
				<ErrorState error={error} />
			) : ready ? (
				<div className='mx-auto w-full max-w-4xl rounded-md border p-12 print:max-w-none print:border-0 print:p-0'>{children}</div>
			) : null}
		</div>
	);
}

/** A4 paper with the company letterhead, the title and an optional cancelled stamp. */
export function PrintDocument({
	profile,
	title,
	cancelled = false,
	children,
}: {
	profile: TCompanyProfile | null | undefined;
	title: string;
	cancelled?: boolean;
	children: ReactNode;
}) {
	const { i18n } = useTranslation();
	const t = i18n.getFixedT('id', 'common');
	const address = [profile?.addressLine, profile?.postalCode].filter(Boolean).join(' ');
	const contact = [profile?.phone, profile?.email].filter(Boolean).join(' / ');

	return (
		<article className="relative bg-white [-webkit-print-color-adjust:exact] [print-color-adjust:exact] font-['Arial',_'Helvetica',_sans-serif] text-[10pt] leading-snug text-black">
			<style>{'@page { size: A4; margin: 15mm 18mm 15mm; }'}</style>
			<header className='flex items-start gap-6'>
				{profile?.logoUrl && (
					<div className='w-[40mm] shrink-0'>
						<img src={profile.logoUrl} alt='' className='h-[20mm] w-auto object-contain' />
					</div>
				)}
				<div className='leading-tight'>
					<div className='text-[14pt] font-bold'>{profile?.legalName ?? ''}</div>
					{address && <div className='whitespace-pre-line'>{address}</div>}
					{contact && (
						<div>
							{t('printDoc.contact')}: {contact}
						</div>
					)}
				</div>
			</header>
			<div className='mt-2 border-b-2 border-black' />
			<h1 className='my-4 text-center text-[15pt] font-bold tracking-wide'>{title}</h1>
			{cancelled && (
				<div
					aria-hidden
					className='pointer-events-none absolute inset-x-0 top-[45%] text-center text-[54pt] font-bold tracking-widest text-red-600/30 [transform:rotate(-20deg)]'
				>
					{t('printDoc.cancelled')}
				</div>
			)}
			{children}
		</article>
	);
}

/** Label/value rows in two columns. Empty values print a dash. */
export function DocFields({ rows }: { rows: [string, string | null | undefined][] }) {
	return (
		<dl className='grid grid-cols-[auto_1fr_auto_1fr] gap-x-3 gap-y-1'>
			{rows.map(([label, value]) => (
				<div key={label} className='contents'>
					<dt className='whitespace-nowrap'>{label}</dt>
					<dd className='whitespace-pre-line'>: {value || '-'}</dd>
				</div>
			))}
		</dl>
	);
}

/** Notes box; nothing when empty. */
export function DocNotes({ label, text }: { label: string; text: string | null | undefined }) {
	if (!text) return null;
	return (
		<section className='mt-4 border border-black px-2 py-1 [break-inside:avoid]'>
			<div className='font-bold'>{label}</div>
			<div className='whitespace-pre-line'>{text}</div>
		</section>
	);
}

/** Signature columns: label on top, "(name)" on the line below the space. */
export function DocSignatures({ slots }: { slots: { label: string; name?: string | null; title?: string | null }[] }) {
	return (
		<section className='mt-8 grid gap-4 [break-inside:avoid]' style={{ gridTemplateColumns: `repeat(${slots.length}, minmax(0, 1fr))` }}>
			{slots.map((slot) => (
				<div key={slot.label} className='flex flex-col items-center text-center'>
					<div>{slot.label}</div>
					<div className='h-[22mm]' />
					<div className='min-w-[45mm] border-b border-black px-1 font-bold'>{slot.name || ' '}</div>
					{slot.title && <div className='text-[9pt]'>{slot.title}</div>}
				</div>
			))}
		</section>
	);
}

/** "12" or "1,5" for a decimal quantity string. */
export function qty(value: string): string {
	return Number(value).toLocaleString('id-ID');
}
