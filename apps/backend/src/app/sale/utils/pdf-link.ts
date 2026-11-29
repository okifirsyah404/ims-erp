import type { DocumentService } from '@app/document';
import { appConfig } from '@config/providers/config';
import type { IPdfRenderer } from '@providers/pdf/pdf-renderer';
import { createRenderToken } from '@providers/pdf/render-token';

/** A public link to a sales document's PDF (ERP-0067, B-41). */
export type TPdfLink = { url: string; fileName: string; expiresAt: string | null };

/** The document ports a PDF link needs. */
export type TPdfLinkDocuments = Pick<DocumentService, 'attachGeneratedFile' | 'createShare' | 'findLiveShare'>;

/** A link with less than a day left is not handed out again (B-41). */
export const PDF_LINK_MIN_REMAINING_MS = 24 * 60 * 60 * 1000;

/** Why no link could be made: PDFs are not configured, or the document is not in the registry. */
export type TPdfLinkProblem = 'notConfigured' | 'notRegistered';

const shareUrl = (token: string) => `${appConfig.app.url!.replace(/\/+$/, '')}/documents/public/v1/shares/${token}/file`;

/** True when the server can render PDFs and build public links. */
export function pdfLinksConfigured(renderer: IPdfRenderer): boolean {
	return Boolean(renderer.configured && appConfig.pdf.renderBaseUrl && appConfig.app.url);
}

/**
 * The public link to a sales document's PDF, made once (B-41).
 *
 * @remarks
 * Reuses the registry document's open link while it has more than
 * {@link PDF_LINK_MIN_REMAINING_MS} left; otherwise renders the admin app's
 * print view (`/print/<kind>s/:id`, short-lived render token), files the PDF
 * on the registry document and opens a link for `pdf.linkDays` days.
 *
 * @returns The link, or the reason there is none
 */
export async function ensurePdfLink(
	ports: { documents: TPdfLinkDocuments; renderer: IPdfRenderer },
	target: {
		kind: 'quotation' | 'invoice';
		id: string;
		actorUserId: string | null;
		/** What the render token is minted for; defaults to `id`. */
		tokenSubject?: string;
		/** Extra query parameters of the print view (e.g. the invoice's organization). */
		query?: Record<string, string>;
	},
): Promise<TPdfLink | TPdfLinkProblem> {
	if (!pdfLinksConfigured(ports.renderer)) return 'notConfigured';
	const source = { module: 'sale', sourceType: target.kind, sourceId: target.id };
	const existing = await ports.documents.findLiveShare(source, PDF_LINK_MIN_REMAINING_MS);
	if (existing) return { url: shareUrl(existing.token), fileName: existing.fileName, expiresAt: existing.expiresAt };
	const search = new URLSearchParams({ ...target.query, token: createRenderToken(target.kind, target.tokenSubject ?? target.id) });
	const url = `${appConfig.pdf.renderBaseUrl!.replace(/\/+$/, '')}/print/${target.kind}s/${target.id}?${search}`;
	const bytes = await ports.renderer.render(url);
	const attached = await ports.documents.attachGeneratedFile(
		source,
		new File([new Uint8Array(bytes)], `${target.kind}.pdf`, { type: 'application/pdf' }),
		target.actorUserId,
	);
	if (!attached) return 'notRegistered';
	const share = await ports.documents.createShare(attached.id, appConfig.pdf.linkDays, target.actorUserId);
	return { url: shareUrl(share.token), fileName: attached.fileName, expiresAt: share.expiresAt };
}
