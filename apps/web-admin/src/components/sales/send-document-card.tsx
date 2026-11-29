import { useMutation } from '@tanstack/react-query';
import { Copy, Download, FileText, Mail, MessageCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { toast } from '@/components/toast';
import { formatDateTime } from '@/lib/format';
import type { TPdfLink } from '@/lib/quotation-api';
import { mailtoUrl, whatsAppNumber, whatsAppUrl } from '@/lib/share-links';

/**
 * "Send to the customer" on the quotation and invoice pages (B-41, KF-S2):
 * prepares the document's public PDF link once, then offers Download PDF,
 * Copy link, WhatsApp (`wa.me` with a message and the link) and Email
 * (`mailto:`), with no n8n in between.
 *
 * @remarks
 * Two steps on purpose: the first PDF render takes a few seconds, and a
 * browser blocks a WhatsApp/email window opened after an awaited request, so
 * the links become plain anchors once the PDF is ready. The server reuses the
 * same link on every later call.
 */
export function SendDocumentCard({
	kind,
	code,
	customer,
	shareable,
	fetchLink,
}: {
	kind: 'quotation' | 'invoice';
	code: string;
	customer: { name: string; phone: string | null; email: string | null };
	/** False until the document may go out (a sent quotation, an issued invoice). */
	shareable: boolean;
	fetchLink: () => Promise<TPdfLink>;
}) {
	const { t, i18n } = useTranslation(['sales']);
	const link = useMutation({ mutationFn: fetchLink, onError: (error) => toast.error(error.message) });
	const pdf = link.data;
	const expires = pdf?.expiresAt ? formatDateTime(pdf.expiresAt, i18n.language) : null;
	const message =
		pdf &&
		(kind === 'quotation'
			? t('sales:send.quotationMessage', { name: customer.name, code, url: pdf.url, date: expires ?? '-' })
			: t('sales:send.invoiceMessage', { name: customer.name, code, url: pdf.url, date: expires ?? '-' }));
	const subject = kind === 'quotation' ? t('sales:send.quotationSubject', { code }) : t('sales:send.invoiceSubject', { code });

	const copy = async () => {
		if (!pdf) return;
		try {
			await navigator.clipboard.writeText(pdf.url);
			toast.success(t('sales:send.copied'));
		} catch {
			toast.error(t('sales:send.copyFailed'));
		}
	};

	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('sales:send.title')}</CardTitle>
				<CardDescription>{kind === 'quotation' ? t('sales:send.descriptionQuotation') : t('sales:send.descriptionInvoice')}</CardDescription>
			</CardHeader>
			<CardContent className='flex flex-col gap-3 text-sm'>
				{!shareable ? (
					<p className='text-muted-foreground'>{kind === 'quotation' ? t('sales:send.notYetQuotation') : t('sales:send.notYetInvoice')}</p>
				) : !pdf ? (
					<div>
						<Button onClick={() => link.mutate()} disabled={link.isPending}>
							<FileText aria-hidden='true' />
							{link.isPending ? t('sales:send.preparing') : t('sales:send.prepare')}
						</Button>
					</div>
				) : (
					<>
						<div className='flex flex-wrap gap-2'>
							<Button variant='outline' render={<a href={pdf.url} target='_blank' rel='noopener noreferrer' download={pdf.fileName} />} nativeButton={false}>
								<Download aria-hidden='true' />
								{t('sales:send.download')}
							</Button>
							<Button variant='outline' onClick={() => void copy()}>
								<Copy aria-hidden='true' />
								{t('sales:send.copy')}
							</Button>
							<Button variant='outline' render={<a href={whatsAppUrl(customer.phone, message ?? '')} target='_blank' rel='noopener noreferrer' />} nativeButton={false}>
								<MessageCircle aria-hidden='true' />
								{t('sales:send.whatsapp')}
							</Button>
							<Button variant='outline' render={<a href={mailtoUrl(customer.email, subject, message ?? '')} />} nativeButton={false}>
								<Mail aria-hidden='true' />
								{t('sales:send.email')}
							</Button>
						</div>
						{expires && <p className='text-muted-foreground text-xs'>{t('sales:send.expires', { date: expires })}</p>}
						{!whatsAppNumber(customer.phone) && <p className='text-muted-foreground text-xs'>{t('sales:send.noPhone')}</p>}
						{!customer.email && <p className='text-muted-foreground text-xs'>{t('sales:send.noEmail')}</p>}
					</>
				)}
			</CardContent>
		</Card>
	);
}
