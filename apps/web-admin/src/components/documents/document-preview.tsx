import { useQuery } from '@tanstack/react-query';
import { FileX } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@ims-erp/ui/components/sheet';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { SectionSkeleton } from '@/components/page-skeleton';
import { documentDetailQueryOptions } from '@/lib/documents-api';
import { formatDateTime } from '@/lib/format';
import { documentSignatureSectionQueryOptions } from '@/lib/signature-api';
import { usePermission } from '@/lib/use-permission';

/** The file a preview shows: a presigned inline URL and its type. */
export type TPreviewFile = { url: string; mimeType: string | null; fileName?: string };

/**
 * Shows one document file inline (U-25, decision 2a: preview is mandatory).
 *
 * @remarks
 * A PDF goes into the browser's own viewer (`<iframe>`), which already scrolls
 * through every page, zooms and downloads; an image is an `<img>`. A document
 * without a file says so plainly instead of leaving an empty area.
 */
export function DocumentFilePreview({
	file,
	className = 'h-[70vh]',
}: {
	file: TPreviewFile | null | undefined;
	className?: string;
}) {
	const { t } = useTranslation(['documents']);
	if (!file) {
		return (
			<div className={`flex items-center justify-center rounded-md border border-dashed ${className}`}>
				<EmptyState
					icon={FileX}
					size='sm'
					title={t('documents:preview.noFile')}
					description={t('documents:preview.noFileHint')}
				/>
			</div>
		);
	}
	const mime = file.mimeType ?? '';
	if (mime === 'application/pdf' || file.fileName?.toLowerCase().endsWith('.pdf')) {
		return (
			<iframe
				src={file.url}
				title={file.fileName ?? t('documents:preview.title')}
				className={`w-full rounded-md border bg-muted ${className}`}
			/>
		);
	}
	if (mime.startsWith('image/')) {
		return (
			<div className={`overflow-auto rounded-md border bg-muted ${className}`}>
				<img src={file.url} alt={file.fileName ?? t('documents:preview.title')} className='mx-auto max-w-full' />
			</div>
		);
	}
	return (
		<div className={`flex items-center justify-center rounded-md border border-dashed ${className}`}>
			<EmptyState icon={FileX} size='sm' title={t('documents:preview.unsupported')} />
		</div>
	);
}

/**
 * Preview of a document known only by id (signature dialogs and rows).
 *
 * @remarks
 * Reads the document detail, which appends a `view` row to the access trail:
 * opening the preview is reading the document. The newest file is shown.
 */
export function DocumentPreviewById({
	documentId,
	className,
}: {
	documentId: string;
	className?: string;
}) {
	const detail = useQuery({ ...documentDetailQueryOptions(documentId), enabled: Boolean(documentId) });
	if (detail.isPending) return <SectionSkeleton lines={6} />;
	if (detail.isError) return <ErrorState error={detail.error} size='sm' />;
	const [newest] = detail.data.files;
	return <DocumentFilePreview file={newest ?? null} className={className} />;
}

/**
 * Signature history of one document: recorded signatures and every request.
 * Hidden for a user without `document.signature_read` (the backend guard).
 */
export function DocumentSignatureHistory({ documentId }: { documentId: string }) {
	const { t, i18n } = useTranslation(['documents', 'signatures']);
	const canRead = usePermission('document.signature_read');
	const section = useQuery({
		...documentSignatureSectionQueryOptions(documentId),
		enabled: canRead && Boolean(documentId),
	});
	if (!canRead) return null;

	const signatures = section.data?.signatures ?? [];
	const requests = (section.data?.requests ?? []).filter((request) => request.effectiveStatus !== 'signed');

	return (
		<div className='flex flex-col gap-2'>
			<h3 className='text-sm font-medium'>{t('documents:preview.signatures')}</h3>
			{section.isPending ? (
				<SectionSkeleton lines={2} />
			) : section.isError ? (
				<ErrorState error={section.error} size='sm' />
			) : signatures.length === 0 && requests.length === 0 ? (
				<p className='text-sm text-muted-foreground'>{t('documents:preview.noSignatures')}</p>
			) : (
				<ul className='flex flex-col divide-y rounded-md border text-sm'>
					{signatures.map((signature) => (
						<li key={signature.id} className='flex flex-wrap items-center justify-between gap-2 px-3 py-2'>
							<div>
								<div className='font-medium'>{signature.signerName}</div>
								<div className='text-xs text-muted-foreground'>
									{t(`signatures:methodOption.${signature.method}`)} ·{' '}
									{formatDateTime(signature.signedAt, i18n.language)}
								</div>
							</div>
							<Badge variant='secondary'>{t('signatures:status.signed')}</Badge>
						</li>
					))}
					{requests.map((request) => (
						<li key={request.id} className='flex flex-wrap items-center justify-between gap-2 px-3 py-2'>
							<div>
								<div className='font-medium'>{request.signerName}</div>
								<div className='text-xs text-muted-foreground'>
									{t('signatures:requestedBy', { name: request.requestedByName ?? '—' })} ·{' '}
									{formatDateTime(request.createdAt, i18n.language)}
								</div>
							</div>
							<Badge variant='outline'>{t(`signatures:status.${request.effectiveStatus}`)}</Badge>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}

/**
 * Side panel with a document's preview and signature history, for rows that
 * only know the document id (I requested / All signatures tabs).
 */
export function DocumentPreviewSheet({
	documentId,
	title,
	description,
	onOpenChange,
}: {
	/** The document to show; `null` keeps the panel closed. */
	documentId: string | null;
	title?: string | null;
	description?: string | null;
	onOpenChange: (open: boolean) => void;
}) {
	const { t } = useTranslation(['documents']);
	return (
		<Sheet open={documentId !== null} onOpenChange={onOpenChange}>
			<SheetContent side='right' className='w-full overflow-y-auto data-[side=right]:sm:max-w-3xl'>
				<SheetHeader>
					<SheetTitle className='font-mono'>{title ?? t('documents:preview.title')}</SheetTitle>
					{description ? <SheetDescription>{description}</SheetDescription> : null}
				</SheetHeader>
				{documentId && (
					<div className='flex flex-col gap-4 px-4 pb-4'>
						<DocumentPreviewById documentId={documentId} className='h-[70vh]' />
						<DocumentSignatureHistory documentId={documentId} />
					</div>
				)}
			</SheetContent>
		</Sheet>
	);
}
