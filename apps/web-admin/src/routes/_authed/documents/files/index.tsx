import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Download, Eye, PenLine, Share2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { DateRangePicker } from '@ims-erp/ui/components/date-range-picker';
import { Input } from '@ims-erp/ui/components/input';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@ims-erp/ui/components/sheet';
import { Tabs, TabsList, TabsTrigger } from '@ims-erp/ui/components/tabs';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { DocumentFilePreview, DocumentSignatureHistory } from '@/components/documents/document-preview';
import { DocumentShareDialog } from '@/components/documents/document-share-dialog';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { toast } from '@/components/toast';
import {
	DOCUMENT_STATUSES,
	documentTypesQueryOptions,
	documentsQueryOptions,
	downloadDocumentFile,
	type TDocument,
	type TDocumentListParams,
	type TDocumentStatus,
} from '@/lib/documents-api';
import { formatDate } from '@/lib/format';
import { usePermission } from '@/lib/use-permission';
import { useSourceTypeLabel } from '@/lib/use-source-type-label';

/** Quick tabs (U-25, RU-20) and the owning modules each one lists. */
const MODULE_TABS = {
	all: undefined,
	sales: 'sale',
	purchasing: 'procurement',
	hr: 'human_resource',
	projects: 'project,projects,licensing',
} as const;
type TModuleTab = keyof typeof MODULE_TABS;
const TAB_KEYS = Object.keys(MODULE_TABS) as TModuleTab[];

type TDocumentSearch = {
	page?: number;
	search?: string;
	status?: string;
	type?: string;
	tab?: TModuleTab;
	from?: string;
	to?: string;
};

/** "1/2": recorded signatures over signed plus pending requests. */
function signatureProgress(document: TDocument): string {
	const signed = document.signedCount ?? 0;
	const total = signed + (document.pendingSignatureCount ?? 0);
	return total === 0 ? '—' : `${signed}/${total}`;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined);
const date = (value: unknown) => (typeof value === 'string' && ISO_DATE.test(value) ? value : undefined);

export const Route = createFileRoute('/_authed/documents/files/')({
	validateSearch: (search: Record<string, unknown>): TDocumentSearch => ({
		page: search.page ? Number(search.page) || 1 : undefined,
		search: text(search.search),
		status: text(search.status),
		type: text(search.type),
		tab: TAB_KEYS.includes(search.tab as TModuleTab) ? (search.tab as TModuleTab) : undefined,
		from: date(search.from),
		to: date(search.to),
	}),
	component: DocumentsPage,
});

/**
 * `/documents/files` — the document registry as a table (U-25, RU-20): quick
 * module tabs, type/status/date filters, live search, row icon actions and a
 * preview panel with the file, the document info and its signature history.
 */
function DocumentsPage() {
	const { t, i18n } = useTranslation(['documents', 'common']);
	const search = Route.useSearch();
	const navigate = Route.useNavigate();
	const { sourceTypeLabel } = useSourceTypeLabel();
	const canRead = usePermission('document.read');
	const canUpdate = usePermission('document.update');
	const canDownload = usePermission('document.download');
	const canRequestSignature = usePermission('document.signature_request');
	const [draft, setDraft] = useState(search.search ?? '');
	const [previewId, setPreviewId] = useState<string | null>(null);
	const [sharing, setSharing] = useState<TDocument | null>(null);

	// Live search: the URL follows the input after a short pause, no button.
	useEffect(() => {
		const value = draft.trim() || undefined;
		if (value === search.search) return;
		const handle = setTimeout(
			() => void navigate({ search: (prev) => ({ ...prev, page: 1, search: value }), replace: true }),
			300,
		);
		return () => clearTimeout(handle);
	}, [draft, search.search, navigate]);

	const tab = search.tab ?? 'all';
	const params: TDocumentListParams = {
		page: search.page ?? 1,
		limit: 20,
		search: search.search,
		status: search.status as TDocumentStatus | undefined,
		documentType: search.type,
		module: MODULE_TABS[tab],
		issuedFrom: search.from,
		issuedTo: search.to,
	};
	const { data, isPending, isError, error } = useQuery({ ...documentsQueryOptions(params), enabled: canRead });
	const types = useQuery({ ...documentTypesQueryOptions(), enabled: canRead });

	const rows = data?.data ?? [];
	const pagination = data?.meta;
	const previewed = rows.find((row) => row.id === previewId) ?? null;

	const columns = useMemo<ColumnDef<DataTableFeatures, TDocument, CellData>[]>(() => {
		const download = (document: TDocument) => {
			if (!document.preview) return;
			void downloadDocumentFile(document.id, document.preview.fileId)
				.then((url) => window.open(url, '_blank', 'noopener'))
				.catch((cause) => toast.error(cause instanceof Error ? cause.message : t('common:error.failed')));
		};
		return [
			{
				id: 'code',
				header: t('documents:code'),
				meta: { cellClassName: 'whitespace-nowrap font-mono text-xs' },
				cell: ({ row }) => row.original.code,
			},
			{
				id: 'title',
				header: t('documents:documentTitle'),
				cell: ({ row }) => <span className='line-clamp-2'>{row.original.title}</span>,
			},
			{
				id: 'type',
				header: t('documents:type'),
				cell: ({ row }) => sourceTypeLabel(row.original.documentType),
			},
			{
				id: 'date',
				header: t('documents:date'),
				meta: { cellClassName: 'whitespace-nowrap' },
				cell: ({ row }) => formatDate(row.original.issuedOn, i18n.language),
			},
			{
				id: 'status',
				header: t('documents:status'),
				cell: ({ row }) => (
					<Badge variant={row.original.status === 'void' ? 'outline' : 'secondary'}>
						{t(`documents:status.${row.original.status}`)}
					</Badge>
				),
			},
			{
				id: 'signatures',
				header: t('documents:signaturesColumn'),
				meta: { cellClassName: 'whitespace-nowrap tabular-nums' },
				cell: ({ row }) => signatureProgress(row.original),
			},
			{
				id: 'actions',
				header: () => <span className='sr-only'>{t('common:action.actions')}</span>,
				meta: { cellClassName: 'w-px' },
				cell: ({ row }) => (
					// Row actions must not also open the preview panel.
					<div onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
						<RowActions
							label={t('common:action.actions')}
							actions={[
								{ key: 'view', label: t('documents:view'), icon: Eye, onSelect: () => setPreviewId(row.original.id) },
								{
									key: 'download',
									label: t('common:action.download'),
									icon: Download,
									disabled: !row.original.preview,
									hidden: !canDownload,
									onSelect: () => download(row.original),
								},
								{
									key: 'share',
									label: t('documents:share'),
									icon: Share2,
									hidden: !canUpdate || row.original.status === 'void',
									onSelect: () => setSharing(row.original),
								},
								{
									key: 'request',
									label: t('documents:requestSignature'),
									icon: PenLine,
									hidden: !canRequestSignature || row.original.status === 'void',
									onSelect: () =>
										void navigate({
											to: '/documents/signatures',
											search: { tab: 'requested', document: row.original.id },
										}),
								},
							]}
						/>
					</div>
				),
			},
		];
	}, [t, i18n.language, sourceTypeLabel, canDownload, canUpdate, canRequestSignature, navigate]);

	if (!canRead) {
		return <div className='text-sm text-muted-foreground'>{t('documents:noPermission')}</div>;
	}

	const setFilter = (patch: Partial<TDocumentSearch>) =>
		void navigate({ search: (prev) => ({ ...prev, ...patch, page: 1 }) });
	const hasFilters = Boolean(search.search || search.status || search.type || search.from || search.to);

	return (
		<div className='flex flex-col gap-6'>
			<div>
				<h1 className='text-2xl font-bold'>{t('documents:title')}</h1>
				<p className='text-sm text-muted-foreground'>{t('documents:description')}</p>
			</div>

			<Tabs value={tab} onValueChange={(value) => setFilter({ tab: value === 'all' ? undefined : (value as TModuleTab) })}>
				<TabsList>
					{TAB_KEYS.map((key) => (
						<TabsTrigger key={key} value={key}>
							{t(`documents:tab.${key}`)}
						</TabsTrigger>
					))}
				</TabsList>
			</Tabs>

			<div className='flex flex-wrap items-end gap-3'>
				<div className='flex flex-col gap-1'>
					<span className='text-xs text-muted-foreground'>{t('documents:search')}</span>
					<Input
						type='search'
						className='w-64'
						value={draft}
						placeholder={t('documents:searchPlaceholder')}
						onChange={(event) => setDraft(event.target.value)}
					/>
				</div>
				<div className='flex flex-col gap-1'>
					<span className='text-xs text-muted-foreground'>{t('documents:type')}</span>
					<Select
						value={search.type ?? 'all'}
						onValueChange={(value) => setFilter({ type: value === 'all' ? undefined : (value ?? undefined) })}
					>
						<SelectTrigger className='w-52'>
							<SelectValue>
								{(value: string) => (value === 'all' ? t('documents:allTypes') : sourceTypeLabel(value))}
							</SelectValue>
						</SelectTrigger>
						<SelectContent>
							<SelectItem value='all'>{t('documents:allTypes')}</SelectItem>
							{(types.data ?? []).map((type) => (
								<SelectItem key={type} value={type}>
									{sourceTypeLabel(type)}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
				<div className='flex flex-col gap-1'>
					<span className='text-xs text-muted-foreground'>{t('documents:status')}</span>
					<Select
						value={search.status ?? 'all'}
						onValueChange={(value) => setFilter({ status: value === 'all' ? undefined : (value ?? undefined) })}
					>
						<SelectTrigger className='w-44'>
							<SelectValue>
								{(value: string) =>
									value === 'all' ? t('documents:allStatuses') : t(`documents:status.${value as TDocumentStatus}`)
								}
							</SelectValue>
						</SelectTrigger>
						<SelectContent>
							<SelectItem value='all'>{t('documents:allStatuses')}</SelectItem>
							{DOCUMENT_STATUSES.map((status) => (
								<SelectItem key={status} value={status}>
									{t(`documents:status.${status}`)}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
				<div className='flex flex-col gap-1'>
					<span className='text-xs text-muted-foreground'>{t('documents:dateRange')}</span>
					<DateRangePicker
						className='w-64'
						value={{ from: search.from, to: search.to }}
						onChange={(next) => setFilter({ from: next.from, to: next.to })}
					/>
				</div>
				{hasFilters && (
					<Button
						variant='ghost'
						onClick={() => {
							setDraft('');
							setFilter({ search: undefined, status: undefined, type: undefined, from: undefined, to: undefined });
						}}
					>
						{t('documents:clearFilters')}
					</Button>
				)}
			</div>

			<DataTableCard description={pagination ? t('documents:count', { count: pagination.total }) : null}>
				<div className='flex flex-col gap-4'>
					{isError && <ErrorState error={error} size='sm' />}
					{!isPending && !isError && rows.length === 0 && <EmptyState title={t('documents:empty')} size='sm' />}
					{(isPending || rows.length > 0) && (
						<DataTable
							columns={columns}
							data={rows}
							getRowId={(row) => row.id}
							loading={isPending}
							onRowClick={(row) => setPreviewId(row.id)}
							rowClassName={(row) =>
								[row.id === previewId ? 'bg-muted' : '', row.status === 'void' ? 'opacity-60' : ''].join(' ')
							}
						/>
					)}
					{pagination && (
						<PaginationControls
							meta={pagination}
							onPageChange={(page) => void navigate({ search: (prev) => ({ ...prev, page }) })}
						/>
					)}
				</div>
			</DataTableCard>

			<Sheet open={previewed !== null} onOpenChange={(open) => !open && setPreviewId(null)}>
				<SheetContent side='right' className='w-full overflow-y-auto data-[side=right]:sm:max-w-3xl'>
					{previewed && (
						<>
							<SheetHeader>
								<SheetTitle className='font-mono'>{previewed.code}</SheetTitle>
								<SheetDescription>{previewed.title}</SheetDescription>
							</SheetHeader>
							<div className='flex flex-col gap-4 px-4 pb-4'>
								<DocumentFilePreview file={previewed.preview} className='h-[65vh]' />
								<div className='flex flex-col gap-2'>
									<h3 className='text-sm font-medium'>{t('documents:preview.info')}</h3>
									<dl className='grid grid-cols-2 gap-3 text-sm sm:grid-cols-4'>
										<div>
											<dt className='text-xs text-muted-foreground'>{t('documents:type')}</dt>
											<dd>{sourceTypeLabel(previewed.documentType)}</dd>
										</div>
										<div>
											<dt className='text-xs text-muted-foreground'>{t('documents:date')}</dt>
											<dd>{formatDate(previewed.issuedOn, i18n.language)}</dd>
										</div>
										<div>
											<dt className='text-xs text-muted-foreground'>{t('documents:status')}</dt>
											<dd>
												{t(`documents:status.${previewed.status}`)}
											</dd>
										</div>
										<div>
											<dt className='text-xs text-muted-foreground'>{t('documents:signaturesColumn')}</dt>
											<dd className='tabular-nums'>{signatureProgress(previewed)}</dd>
										</div>
									</dl>
								</div>
								<DocumentSignatureHistory documentId={previewed.id} />
								<div>
									<Button
										variant='outline'
										onClick={() =>
											void navigate({ to: '/documents/files/$documentId', params: { documentId: previewed.id } })
										}
									>
										{t('documents:openDetail')}
									</Button>
								</div>
							</div>
						</>
					)}
				</SheetContent>
			</Sheet>

			<DocumentShareDialog
				documentId={sharing?.id ?? null}
				title={sharing ? `${sharing.code} · ${sharing.title}` : undefined}
				onOpenChange={(open) => !open && setSharing(null)}
			/>
		</div>
	);
}
