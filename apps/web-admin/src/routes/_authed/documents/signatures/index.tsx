import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Ban, Download, Eye, PenLine, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@ims-erp/ui/components/tabs';
import { useConfirm } from '@/components/confirm-dialog';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { DocumentPreviewSheet } from '@/components/documents/document-preview';
import { RequestSignatureDialog } from '@/components/documents/request-signature-dialog';
import { SignRequestDialog } from '@/components/documents/sign-request-dialog';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { toast } from '@/components/toast';
import { formatDateTime } from '@/lib/format';
import {
	SIGNATURE_METHODS,
	cancelSignatureRequest,
	incomingSignatureRequestsQueryOptions,
	outgoingSignatureRequestsQueryOptions,
	signaturesQueryOptions,
	signedPdfUrl,
	type TSignature,
	type TSignatureMethod,
	type TSignatureRequest,
} from '@/lib/signature-api';
import { usePermission } from '@/lib/use-permission';

const TABS = ['waiting', 'requested', 'all'] as const;
type TSignatureTab = (typeof TABS)[number];

type TSignaturesSearch = {
	tab?: TSignatureTab;
	page?: number;
	method?: string;
	/** Preselected document: opens "Request signature" with it (Files row action). */
	document?: string;
};

export const Route = createFileRoute('/_authed/documents/signatures/')({
	validateSearch: (search: Record<string, unknown>): TSignaturesSearch => ({
		tab: TABS.includes(search.tab as TSignatureTab) ? (search.tab as TSignatureTab) : undefined,
		page: search.page ? Number(search.page) || 1 : undefined,
		method: typeof search.method === 'string' && search.method ? search.method : undefined,
		document: typeof search.document === 'string' && search.document ? search.document : undefined,
	}),
	component: SignaturesPage,
});

/** The document a preview panel opens, with its heading. */
type TPreviewTarget = { documentId: string; code: string | null; title: string | null };

function documentLabel(row: { documentCode: string | null; documentId: string; documentTitle: string | null }) {
	return (
		<>
			<span className='font-mono text-xs'>{row.documentCode ?? row.documentId}</span>
			{row.documentTitle && <span className='block text-xs text-muted-foreground'>{row.documentTitle}</span>}
		</>
	);
}

/**
 * `/documents/signatures` — one page for the signature flow (U-25, RU-21):
 * **Waiting for me** (default, with a count badge), **I requested** and
 * **All signatures**. Each tab is shown only with its own permission
 * (`document.signature_sign` / `_request` / `_read`), the same actions the
 * backend checks.
 */
function SignaturesPage() {
	const { t } = useTranslation(['signatures', 'common']);
	const search = Route.useSearch();
	const navigate = Route.useNavigate();
	const canSign = usePermission('document.signature_sign');
	const canRequest = usePermission('document.signature_request');
	const canRead = usePermission('document.signature_read');
	const [preview, setPreview] = useState<TPreviewTarget | null>(null);

	const allowed = TABS.filter(
		(tab) => (tab === 'waiting' && canSign) || (tab === 'requested' && canRequest) || (tab === 'all' && canRead),
	);
	const tab: TSignatureTab | undefined =
		search.tab && allowed.includes(search.tab) ? search.tab : search.document && canRequest ? 'requested' : allowed[0];

	// Badge count: the first page of pending requests carries the total.
	const waitingCount = useQuery({
		...incomingSignatureRequestsQueryOptions({ page: 1, limit: 20, pendingOnly: true }),
		enabled: canSign,
	});
	const pendingTotal = waitingCount.data?.meta.total ?? 0;

	const openPreview = (row: { documentId: string; documentCode: string | null; documentTitle: string | null }) =>
		setPreview({ documentId: row.documentId, code: row.documentCode, title: row.documentTitle });

	return (
		<div className='flex flex-col gap-6'>
			<div>
				<h1 className='text-2xl font-bold'>{t('signatures:title')}</h1>
				<p className='text-sm text-muted-foreground'>{t('signatures:description')}</p>
			</div>

			{!tab ? (
				<div className='text-sm text-muted-foreground'>{t('signatures:noTabPermission')}</div>
			) : (
				<Tabs
					value={tab}
					onValueChange={(value) =>
						void navigate({ search: { tab: value as TSignatureTab }, replace: true })
					}
				>
					<TabsList>
						{allowed.map((key) => (
							<TabsTrigger key={key} value={key}>
								{t(`signatures:tab.${key}`)}
								{key === 'waiting' && pendingTotal > 0 && (
									<Badge className='ml-1 h-5 min-w-5 px-1.5 tabular-nums'>{pendingTotal}</Badge>
								)}
							</TabsTrigger>
						))}
					</TabsList>
					{canSign && (
						<TabsContent value='waiting' className='mt-4'>
							{tab === 'waiting' && <WaitingTab page={search.page ?? 1} onPreview={openPreview} />}
						</TabsContent>
					)}
					{canRequest && (
						<TabsContent value='requested' className='mt-4'>
							{tab === 'requested' && (
								<RequestedTab
									page={search.page ?? 1}
									initialDocumentId={search.document}
									onPreview={openPreview}
								/>
							)}
						</TabsContent>
					)}
					{canRead && (
						<TabsContent value='all' className='mt-4'>
							{tab === 'all' && (
								<AllTab page={search.page ?? 1} method={search.method} onPreview={openPreview} />
							)}
						</TabsContent>
					)}
				</Tabs>
			)}

			<DocumentPreviewSheet
				documentId={preview?.documentId ?? null}
				title={preview?.code}
				description={preview?.title}
				onOpenChange={(open) => !open && setPreview(null)}
			/>
		</div>
	);
}

type TPreviewHandler = (row: { documentId: string; documentCode: string | null; documentTitle: string | null }) => void;

/** Requests addressed to me: pending ones to sign, then my signing history. */
function WaitingTab({ page, onPreview }: { page: number; onPreview: TPreviewHandler }) {
	const { t, i18n } = useTranslation(['signatures', 'common']);
	const navigate = Route.useNavigate();
	const [signing, setSigning] = useState<TSignatureRequest | null>(null);

	const incoming = useQuery(incomingSignatureRequestsQueryOptions({ page, limit: 20, pendingOnly: true }));
	const history = useQuery(incomingSignatureRequestsQueryOptions({ page: 1, limit: 20 }));

	const pending = incoming.data?.data ?? [];
	const historyRows = (history.data?.data ?? []).filter((request) => request.effectiveStatus !== 'pending');

	const columns = useMemo<ColumnDef<DataTableFeatures, TSignatureRequest, CellData>[]>(
		() => [
			{ id: 'document', header: t('signatures:document'), cell: ({ row }) => documentLabel(row.original) },
			{ id: 'requester', header: t('signatures:requester'), cell: ({ row }) => row.original.requestedByName ?? '—' },
			{
				id: 'sentAt',
				header: t('signatures:sentAt'),
				meta: { cellClassName: 'whitespace-nowrap text-xs' },
				cell: ({ row }) => formatDateTime(row.original.createdAt, i18n.language),
			},
			{
				id: 'dueOn',
				header: t('signatures:dueOn'),
				meta: { cellClassName: 'whitespace-nowrap text-xs' },
				cell: ({ row }) => formatDateTime(row.original.expiresAt, i18n.language),
			},
			{
				id: 'note',
				header: t('signatures:note'),
				cell: ({ row }) => <span className='line-clamp-2 text-xs'>{row.original.note ?? '—'}</span>,
			},
			{
				id: 'actions',
				header: () => <span className='sr-only'>{t('common:action.actions')}</span>,
				meta: { cellClassName: 'w-px whitespace-nowrap' },
				cell: ({ row }) => (
					<div className='flex items-center gap-1'>
						<RowActions
							label={t('common:action.actions')}
							actions={[
								{
									key: 'preview',
									label: t('signatures:previewAction'),
									icon: Eye,
									onSelect: () => onPreview(row.original),
								},
							]}
						/>
						<Button size='sm' onClick={() => setSigning(row.original)}>
							<PenLine className='size-4' /> {t('signatures:sign')}
						</Button>
					</div>
				),
			},
		],
		[t, i18n.language, onPreview],
	);

	return (
		<div className='flex flex-col gap-6'>
			<DataTableCard title={t('signatures:incoming')} description={t('signatures:incomingHint')}>
				<div className='flex flex-col gap-4'>
					{incoming.isError && <ErrorState error={incoming.error} size='sm' />}
					{!incoming.isPending && !incoming.isError && pending.length === 0 && (
						<EmptyState title={t('signatures:incomingEmpty')} size='sm' />
					)}
					{(incoming.isPending || pending.length > 0) && (
						<DataTable columns={columns} data={pending} getRowId={(row) => row.id} loading={incoming.isPending} />
					)}
					{incoming.data?.meta && (
						<PaginationControls
							meta={incoming.data.meta}
							onPageChange={(next) => void navigate({ search: (prev) => ({ ...prev, page: next }) })}
						/>
					)}
				</div>
			</DataTableCard>

			<DataTableCard title={t('signatures:history')}>
				{history.isError && <ErrorState error={history.error} size='sm' />}
				{!history.isPending && !history.isError && historyRows.length === 0 && (
					<EmptyState title={t('signatures:historyEmpty')} size='sm' />
				)}
				<ul className='flex flex-col gap-2'>
					{historyRows.map((request) => (
						<li
							key={request.id}
							className='flex flex-wrap items-center justify-between gap-2 rounded-md border p-3'
						>
							<div>
								<p className='text-sm font-medium'>
									{request.documentCode ?? request.documentId}
									{request.documentTitle ? ` · ${request.documentTitle}` : ''}
								</p>
								{request.declineReason && (
									<p className='text-xs text-muted-foreground'>{request.declineReason}</p>
								)}
							</div>
							<div className='flex flex-wrap items-center gap-2'>
								{request.effectiveStatus === 'signed' && !request.hasSignedPdf && (
									<Link
										to='/documents/signatures/$requestId/place'
										params={{ requestId: request.id }}
										className='text-sm font-medium text-primary hover:underline'
									>
										{t('signatures:placeAction')}
									</Link>
								)}
								{request.hasSignedPdf && (
									<Button
										size='sm'
										variant='outline'
										onClick={() => {
											void signedPdfUrl(request.id)
												.then(({ url }) => window.open(url, '_blank', 'noopener'))
												.catch((cause: unknown) =>
													toast.error(cause instanceof Error ? cause.message : t('common:error.failed')),
												);
										}}
									>
										<Download className='size-4' /> {t('signatures:downloadSignedPdf')}
									</Button>
								)}
								<Button size='sm' variant='ghost' onClick={() => onPreview(request)}>
									<Eye className='size-4' /> {t('signatures:previewAction')}
								</Button>
								<Badge variant='outline'>{t(`signatures:status.${request.effectiveStatus}`)}</Badge>
							</div>
						</li>
					))}
				</ul>
			</DataTableCard>

			<SignRequestDialog key={signing?.id ?? 'none'} request={signing} onOpenChange={(open) => !open && setSigning(null)} />
		</div>
	);
}

/** Requests I sent, one row per signer, with the request dialog top right. */
function RequestedTab({
	page,
	initialDocumentId,
	onPreview,
}: {
	page: number;
	initialDocumentId?: string;
	onPreview: TPreviewHandler;
}) {
	const { t, i18n } = useTranslation(['signatures', 'documents', 'common']);
	const navigate = Route.useNavigate();
	const queryClient = useQueryClient();
	const confirm = useConfirm();
	const [requestOpen, setRequestOpen] = useState(Boolean(initialDocumentId));

	const outgoing = useQuery(outgoingSignatureRequestsQueryOptions({ page, limit: 20 }));
	const rows = outgoing.data?.data ?? [];

	const cancelMutation = useMutation({
		mutationFn: cancelSignatureRequest,
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: ['documents', 'signatures'] });
			toast.success(t('signatures:requestCancelled'));
		},
		onError: (error: Error) => toast.error(error.message),
	});

	const columns = useMemo<ColumnDef<DataTableFeatures, TSignatureRequest, CellData>[]>(
		() => [
			{ id: 'document', header: t('signatures:document'), cell: ({ row }) => documentLabel(row.original) },
			{ accessorKey: 'signerName', header: t('signatures:signer') },
			{
				id: 'status',
				header: t('documents:status'),
				cell: ({ row }) => (
					<Badge variant={row.original.effectiveStatus === 'pending' ? 'secondary' : 'outline'}>
						{t(`signatures:status.${row.original.effectiveStatus}`)}
					</Badge>
				),
			},
			{
				id: 'sentAt',
				header: t('signatures:sentAt'),
				meta: { cellClassName: 'whitespace-nowrap text-xs' },
				cell: ({ row }) => formatDateTime(row.original.createdAt, i18n.language),
			},
			{
				id: 'dueOn',
				header: t('signatures:dueOn'),
				meta: { cellClassName: 'whitespace-nowrap text-xs' },
				cell: ({ row }) => formatDateTime(row.original.expiresAt, i18n.language),
			},
			{
				id: 'actions',
				header: () => <span className='sr-only'>{t('common:action.actions')}</span>,
				meta: { cellClassName: 'w-px' },
				cell: ({ row }) => (
					<div onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
						<RowActions
							label={t('common:action.actions')}
							actions={[
								{
									key: 'preview',
									label: t('signatures:previewAction'),
									icon: Eye,
									onSelect: () => onPreview(row.original),
								},
								{
									key: 'cancel',
									label: t('signatures:cancelRequest'),
									icon: Ban,
									destructive: true,
									hidden: row.original.effectiveStatus !== 'pending',
									disabled: cancelMutation.isPending,
									onSelect: async () => {
										const confirmed = await confirm({
											title: t('signatures:cancelRequest'),
											description: `${row.original.documentCode ?? row.original.documentId} · ${t('signatures:requestedOf', { name: row.original.signerName })}`,
											confirmLabel: t('signatures:cancelRequest'),
											destructive: true,
										});
										if (confirmed) cancelMutation.mutate(row.original.id);
									},
								},
							]}
						/>
					</div>
				),
			},
		],
		[t, i18n.language, onPreview, cancelMutation, confirm],
	);

	return (
		<>
			<DataTableCard
				title={t('signatures:outgoing')}
				description={t('signatures:outgoingHint')}
				action={
					<Button onClick={() => setRequestOpen(true)}>
						<Plus className='size-4' /> {t('signatures:requestTitle')}
					</Button>
				}
			>
				<div className='flex flex-col gap-4'>
					{outgoing.isError && <ErrorState error={outgoing.error} size='sm' />}
					{!outgoing.isPending && !outgoing.isError && rows.length === 0 && (
						<EmptyState title={t('signatures:outgoingEmpty')} size='sm' />
					)}
					{(outgoing.isPending || rows.length > 0) && (
						<DataTable
							columns={columns}
							data={rows}
							getRowId={(row) => row.id}
							loading={outgoing.isPending}
							onRowClick={onPreview}
						/>
					)}
					{outgoing.data?.meta && (
						<PaginationControls
							meta={outgoing.data.meta}
							onPageChange={(next) => void navigate({ search: (prev) => ({ ...prev, page: next }) })}
						/>
					)}
				</div>
			</DataTableCard>
			<RequestSignatureDialog
				key={initialDocumentId ?? 'none'}
				open={requestOpen}
				initialDocumentId={initialDocumentId}
				onOpenChange={(open) => {
					setRequestOpen(open);
					// The preselection is one-shot: drop it from the URL once closed.
					if (!open && initialDocumentId) {
						void navigate({ search: (prev) => ({ ...prev, document: undefined }), replace: true });
					}
				}}
			/>
		</>
	);
}

/** The full signature evidence log, for holders of `document.signature_read`. */
function AllTab({ page, method, onPreview }: { page: number; method?: string; onPreview: TPreviewHandler }) {
	const { t, i18n } = useTranslation(['signatures', 'common']);
	const navigate = Route.useNavigate();
	const register = useQuery(
		signaturesQueryOptions({ page, limit: 20, method: method as TSignatureMethod | undefined }),
	);
	const rows = register.data?.data ?? [];

	const columns = useMemo<ColumnDef<DataTableFeatures, TSignature, CellData>[]>(
		() => [
			{ id: 'document', header: t('signatures:document'), cell: ({ row }) => documentLabel(row.original) },
			{ accessorKey: 'signerName', header: t('signatures:signer') },
			{
				id: 'method',
				header: t('signatures:method'),
				cell: ({ row }) => (
					<Badge variant={row.original.method === 'electronic' ? 'secondary' : 'outline'}>
						{t(`signatures:methodOption.${row.original.method}`)}
					</Badge>
				),
			},
			{
				id: 'signedAt',
				header: t('signatures:signedAt'),
				meta: { cellClassName: 'whitespace-nowrap text-xs' },
				cell: ({ row }) => formatDateTime(row.original.signedAt, i18n.language),
			},
			{
				id: 'ipAddress',
				header: t('signatures:ipAddress'),
				meta: { cellClassName: 'font-mono text-xs' },
				cell: ({ row }) => row.original.ipAddress ?? '—',
			},
		],
		[t, i18n.language],
	);

	return (
		<DataTableCard
			title={t('signatures:entries')}
			description={register.data?.meta ? t('signatures:count', { count: register.data.meta.total }) : null}
			action={
				<Select
					value={method ?? 'all'}
					onValueChange={(value) =>
						void navigate({
							search: (prev) => ({
								...prev,
								page: 1,
								method: value === 'all' ? undefined : (value ?? undefined),
							}),
						})
					}
				>
					<SelectTrigger className='w-52' aria-label={t('signatures:method')}>
						<SelectValue>
							{(value: string) =>
								value === 'all'
									? t('signatures:allMethods')
									: t(`signatures:methodOption.${value as TSignatureMethod}`)
							}
						</SelectValue>
					</SelectTrigger>
					<SelectContent>
						<SelectItem value='all'>{t('signatures:allMethods')}</SelectItem>
						{SIGNATURE_METHODS.map((option) => (
							<SelectItem key={option} value={option}>
								{t(`signatures:methodOption.${option}`)}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			}
		>
			<div className='flex flex-col gap-4'>
				{register.isError && <ErrorState error={register.error} size='sm' />}
				{!register.isPending && !register.isError && rows.length === 0 && (
					<EmptyState title={t('signatures:empty')} size='sm' />
				)}
				{(register.isPending || rows.length > 0) && (
					<DataTable
						columns={columns}
						data={rows}
						getRowId={(row) => row.id}
						loading={register.isPending}
						onRowClick={onPreview}
					/>
				)}
				{register.data?.meta && (
					<PaginationControls
						meta={register.data.meta}
						onPageChange={(next) => void navigate({ search: (prev) => ({ ...prev, page: next }) })}
					/>
				)}
			</div>
		</DataTableCard>
	);
}
