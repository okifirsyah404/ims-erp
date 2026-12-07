import { Heading, Text } from '@react-email/components';
import { ActionButton, EmailLayout, FallbackLink } from './components/email-layout';

export type NoticeEmailProps = {
	/** Optional link (document share link, record page). */
	url?: string | null;
	texts: {
		greeting: string;
		/** One paragraph per entry. */
		lines: string[];
		action?: string;
		fallback?: string;
		footer: string;
	};
};

/**
 * A business notice (ADR-0034, BE-6-1): the ERP's own message for an event,
 * e.g. a quotation sent or an invoice issued to the customer, or a follow-up
 * reminder to the staff owner. Copy is passed in already translated.
 */
export function NoticeEmail({ url, texts }: NoticeEmailProps) {
	return (
		<EmailLayout preview={texts.lines[0] ?? texts.greeting} footer={texts.footer}>
			<Heading as="h1" className="text-foreground text-xl font-semibold m-0 mb-4">
				{texts.greeting}
			</Heading>
			{texts.lines.map((line, index) => (
				<Text key={index} className="text-foreground text-sm m-0 mb-3" style={{ lineHeight: 1.6 }}>
					{line}
				</Text>
			))}
			{url && texts.action ? <ActionButton url={url} label={texts.action} /> : null}
			{url && texts.fallback ? <FallbackLink text={texts.fallback} url={url} /> : null}
		</EmailLayout>
	);
}

NoticeEmail.PreviewProps = {
	url: 'https://erp.example.com/share/abc',
	texts: {
		greeting: 'Dear PT Maju,',
		lines: ['Our quotation 0001/QT/IMS/XII/26 (Swing gate installation) is ready.', 'Total: Rp 111.000.000.'],
		action: 'Open the quotation',
		fallback: 'If the button does not work, copy and paste this link into your browser:',
		footer: 'This is an automated message from IMS ERP; replies to this address are not monitored.',
	},
} satisfies NoticeEmailProps;

export default NoticeEmail;
