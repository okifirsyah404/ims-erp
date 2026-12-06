import { Link } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { formatDate } from '@/lib/format';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent } from '@ims-erp/ui/components/card';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import {
	borrowingDocumentsQueryOptions,
	borrowingRequestsQueryOptions,
	closeBorrowing,
	transitionBorrowing,
	type TBorrowingDocument,
	type TBorrowingRequest,
	type TBorrowingStatus,
} from '@/lib/borrowing-api';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { Ban, Check, CircleCheck, PackageCheck, X } from 'lucide-react';
import { BorrowingCreateDialog } from '@/components/assets/borrowing-form';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { SectionSkeleton } from '@/components/page-skeleton';
import { ItemThumb } from '@/components/item-thumb';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { toast } from '@/components/toast';
import { useConfirm } from '@/components/confirm-dialog';
import { useClampPage } from '@/lib/use-clamp-page';
import { useActiveOrganizationId } from '@/lib/use-active-organization';
import { useCallerOrgRoles } from '@/lib/use-caller-org-roles';
import { authClient } from '@/lib/auth-client';
import { usePermission } from '@/lib/use-permission';

/** Rows per page: 24 keeps a full-height page without endless scrolling. */
const PAGE_SIZE = 24;

/** Which half of the lifecycle the list shows. */
export type TBorrowingListTab = 'requests' | 'issued';

/**
 * Badge emphasis per status.
 *
 * @remarks
 * `issued` and `partially_returned` are the states where stock is **out**, so
 * they get the loudest variant: a reader scanning the list should see at a
 * glance what the warehouse cannot use right now.
 */
const STATUS_VARIANT: Record<
	TBorrowingStatus,
	'default' | 'secondary' | 'outline' | 'destructive'
> = {
	draft: 'outline',
	requested: 'secondary',
	approved: 'secondary',
	rejected: 'outline',
	issued: 'default',
	partially_returned: 'default',
	returned: 'secondary',
	closed: 'outline',
	cancelled: 'outline',
};

/** The request transitions this list offers. Each is gated server-side independently. */
type TListAction = 'approve' | 'reject' | 'issue' | 'cancel';

/**
 * The borrowing list: requests on one tab, issued borrowings on the other.
 *
 * @remarks
 * A borrowing is a request (`/inventory/borrowing-requests`) until it is issued
 * and an issue document (`/inventory/borrowings`) afterwards, and the backend
 * lists the two separately, so the screen does too. Every row links to the
 * detail page by its **request id**.
 *
 * The inline buttons mirror the backend state machine; the machine stays
 * authoritative, so an illegal edge is refused server-side no matter what this
 * table renders. They are only offered on `requested` rows: a request keeps the
 * `approved` status after it is issued and the list cannot tell the two apart,
 * so approved rows are acted on from the detail page, which knows whether a
 * borrowing exists. `issue` is offered from `requested` because approval is
 * skippable for a caller holding `asset_borrowing:issue` — the backend decides
 * whether *this* caller may skip it.
 */
export function BorrowingList({
	page,
	tab,
	onPageChange,
	onTabChange,
}: {
	/** Current page, owned by the route's `page` search param. */
	page: number;
	/** Current tab, owned by the route's `tab` search param. */
	tab: TBorrowingListTab;
	onPageChange: (page: number) => void;
	onTabChange: (tab: TBorrowingListTab) => void;
}) {
	const { t } = useTranslation(['assets', 'common']);
	const confirm = useConfirm();
	const queryClient = useQueryClient();
	const [createOpen, setCreateOpen] = useState(false);
	const requests = useQuery({
		...borrowingRequestsQueryOptions({ page, limit: PAGE_SIZE }),
		enabled: tab === 'requests',
		// Keeps the current page visible while the next one loads.
		placeholderData: (previous) => previous,
	});
	const issued = useQuery({
		...borrowingDocumentsQueryOptions({ page, limit: PAGE_SIZE }),
		enabled: tab === 'issued',
		placeholderData: (previous) => previous,
	});
	const active = tab === 'requests' ? requests : issued;

	const transition = useMutation({
		mutationFn: ({ id, action }: { id: string; action: TListAction }) =>
			transitionBorrowing(id, action),
		onSuccess: (_data, { action }) => {
			// Each key is spelled out rather than looked up: the compiler and the
			// dead-key scan then see exactly which translations are used.
			switch (action) {
				case 'approve':
					toast.success(t('assets:borrowingActions.approved'));
					break;
				case 'reject':
					toast.success(t('assets:borrowingActions.rejected'));
					break;
				case 'issue':
					toast.success(t('assets:borrowingActions.issued'));
					break;
				case 'cancel':
					toast.success(t('assets:borrowingActions.cancelled'));
					break;
			}
			void queryClient.invalidateQueries({ queryKey: ['assets'] });
		},
		onError: (mutationError) => {
			toast.error(mutationError.message);
		},
	});

	const close = useMutation({
		mutationFn: (borrowingId: string) => closeBorrowing(borrowingId),
		onSuccess: () => {
			toast.success(t('assets:borrowingActions.closed'));
			void queryClient.invalidateQueries({ queryKey: ['assets'] });
		},
		onError: (mutationError) => {
			toast.error(mutationError.message);
		},
	});

	// A shrinking result set must not leave the list on a page that no longer
	// exists.
	const pagination = active.data?.meta;
	useClampPage(page, pagination?.totalPages, onPageChange);

	// U-10 D1: the page title, description and primary action sit above the
	// card like on the other list pages, not inside it.
	const header = (
		<div className='flex flex-wrap items-start justify-between gap-2'>
			<div>
				<h1 className='text-2xl font-bold'>{t('assets:borrowings.title')}</h1>
				<p className='text-sm text-muted-foreground'>{t('assets:borrowings.description')}</p>
			</div>
			<Button onClick={() => setCreateOpen(true)}>
				<Plus data-icon='inline-start' />
				{t('assets:borrowings.new')}
			</Button>
		</div>
	);

	const tabs = (
		<div className='flex gap-2'>
			<Button
				size='sm'
				variant={tab === 'requests' ? 'default' : 'outline'}
				onClick={() => onTabChange('requests')}
			>
				{t('assets:borrowings.tabRequests')}
			</Button>
			<Button
				size='sm'
				variant={tab === 'issued' ? 'default' : 'outline'}
				onClick={() => onTabChange('issued')}
			>
				{t('assets:borrowings.tabIssued')}
			</Button>
		</div>
	);

	if (active.isPending) {
		return (
			<div className='flex flex-col gap-4'>
				{header}
				<Card>
					<CardContent className='space-y-4'>
						{tabs}
						<SectionSkeleton lines={5} />
					</CardContent>
				</Card>
			</div>
		);
	}

	if (active.isError) {
		return (
			<div className='flex flex-col gap-4'>
				{header}
				<Card>
					<CardContent className='space-y-4'>
						{tabs}
						<ErrorState error={active.error} size='sm' />
					</CardContent>
				</Card>
			</div>
		);
	}

	return (
		<div className='flex flex-col gap-4'>
		{header}
		<Card>
			<CardContent className='space-y-4'>
				{tabs}

				{tab === 'requests' ? (
					<RequestTable
						rows={requests.data?.data ?? []}
						pendingId={
							transition.isPending ? transition.variables?.id : undefined
						}
						onAction={async (id, action) => {
							// U-13: rejecting or cancelling a request cannot be undone.
							if (action === 'reject' || action === 'cancel') {
								const ok = await confirm({
									title:
										action === 'reject'
											? t('assets:borrowingActions.rejectConfirm')
											: t('assets:borrowingActions.cancelConfirm'),
									destructive: true,
								});
								if (!ok) return;
							}
							transition.mutate({ id, action });
						}}
					/>
				) : (
					<IssuedTable
						rows={issued.data?.data ?? []}
						pendingId={close.isPending ? close.variables : undefined}
						onClose={(id) => close.mutate(id)}
					/>
				)}

				<PaginationControls
					meta={pagination}
					onPageChange={onPageChange}
				/>
			</CardContent>
		</Card>
		<BorrowingCreateDialog open={createOpen} onOpenChange={setCreateOpen} />
	</div>
	);
}

/** The request half: raised, approved, rejected or cancelled documents. */
function RequestTable({
	rows,
	pendingId,
	onAction,
}: {
	rows: TBorrowingRequest[];
	pendingId: string | undefined;
	onAction: (id: string, action: TListAction) => void | Promise<void>;
}) {
	const { t, i18n } = useTranslation(['assets', 'common']);
	const organizationId = useActiveOrganizationId();
	const { callerRoles } = useCallerOrgRoles(organizationId);
	const isOwner = callerRoles.includes('owner');
	// U-5: buttons follow what the server allows (UX only; the server enforces).
	const canApprove = usePermission('asset_borrowing.approve');
	const canCreate = usePermission('asset_borrowing.create');
	const { data: session } = authClient.useSession();
	const me = session?.user.id ?? null;

	const columns = useMemo<
		ColumnDef<DataTableFeatures, TBorrowingRequest, CellData>[]
	>(
		() => [
			{
				id: 'code',
				header: t('assets:borrowings.code'),
				cell: ({ row }) => (
					<div className='flex items-center gap-2'>
						<ItemThumb src={row.original.imageUrl} name={row.original.code} />
						<Link
							to='/assets/borrowings/$borrowingId'
							params={{ borrowingId: row.original.id }}
							className='font-mono text-xs underline-offset-4 hover:underline'
						>
							{row.original.code}
						</Link>
					</div>
				),
			},
			{
				id: 'borrower',
				header: t('assets:borrowings.borrower'),
				// A guest's name survives redaction (only the identity fields are
				// withheld); the fallback covers a retention sweep that nulled it.
				cell: ({ row }) =>
					row.original.borrowerType === 'guest'
						? (row.original.guestName ?? t('assets:borrowings.guest'))
						: (row.original.borrowerName ?? '—'),
			},
			{
				id: 'purpose',
				header: t('assets:borrowings.purpose'),
				meta: { cellClassName: 'text-xs text-muted-foreground' },
				cell: ({ row }) =>
					t(
						`assets:borrowingPurpose.${row.original.purpose}` as 'assets:borrowingPurpose.rental',
					),
			},
			{
				id: 'dueAt',
				header: t('assets:borrowings.dueAt'),
				meta: { cellClassName: 'text-xs' },
				cell: ({ row }) => formatDate(row.original.dueAt, i18n.language),
			},
			{
				id: 'status',
				header: t('assets:borrowings.status'),
				cell: ({ row }) => (
					<Badge variant={STATUS_VARIANT[row.original.status]}>
						{t(
							`assets:borrowingStatus.${row.original.status}` as 'assets:borrowingStatus.requested',
						)}
					</Badge>
				),
			},
			{
				id: 'actions',
				header: t('common:action.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => {
					const id = row.original.id;
					const hidden = row.original.status !== 'requested';
					// The server lets the requester cancel their own request, and the owner any.
					const ownRequest = row.original.requestedBy === null || row.original.requestedBy === me;
					const mayCancel = canCreate && (ownRequest || isOwner);
					return (
						<RowActions
							label={t('assets:borrowings.actions')}
							disabled={pendingId === id}
							actions={[
								{
									key: 'approve',
									label: t('assets:borrowingActions.approve'),
									icon: Check,
									hidden: hidden || !canApprove,
									onSelect: () => onAction(id, 'approve'),
								},
								{
									key: 'issue',
									label: t('assets:borrowingActions.issue'),
									icon: PackageCheck,
									// ERP-0250 (C13): only the owner hands over a requested
									// request; everyone else approves first (detail page).
									hidden: hidden || !isOwner,
									onSelect: () => onAction(id, 'issue'),
								},
								{
									key: 'reject',
									label: t('assets:borrowingActions.reject'),
									icon: X,
									destructive: true,
									hidden: hidden || !canApprove,
									onSelect: () => onAction(id, 'reject'),
								},
								{
									key: 'cancel',
									label: t('assets:borrowingActions.cancel'),
									icon: Ban,
									destructive: true,
									hidden: hidden || !mayCancel,
									onSelect: () => onAction(id, 'cancel'),
								},
							]}
						/>
					);
				},
			},
		],
		[onAction, pendingId, i18n.language, t, isOwner, canApprove, canCreate, me],
	);

	if (rows.length === 0) {
		return <EmptyState size='sm' title={t('assets:borrowings.empty')} />;
	}

	return <DataTable columns={columns} data={rows} getRowId={(row) => row.id} sortable />;
}

/** The issued half: issue documents, linked to their request's detail page. */
function IssuedTable({
	rows,
	pendingId,
	onClose,
}: {
	rows: TBorrowingDocument[];
	pendingId: string | undefined;
	onClose: (borrowingId: string) => void;
}) {
	const { t, i18n } = useTranslation(['assets', 'common']);

	const columns = useMemo<
		ColumnDef<DataTableFeatures, TBorrowingDocument, CellData>[]
	>(
		() => [
			{
				id: 'code',
				header: t('assets:borrowings.code'),
				cell: ({ row }) => (
					<Link
						to='/assets/borrowings/$borrowingId'
						params={{ borrowingId: row.original.borrowingRequestId }}
						className='font-mono text-xs underline-offset-4 hover:underline'
					>
						{row.original.code}
					</Link>
				),
			},
			{
				id: 'issuedAt',
				header: t('assets:borrowings.issuedAt'),
				meta: { cellClassName: 'text-xs' },
				cell: ({ row }) =>
					row.original.issuedAt
						? formatDate(row.original.issuedAt, i18n.language)
						: '—',
			},
			{
				id: 'dueAt',
				header: t('assets:borrowings.dueAt'),
				meta: { cellClassName: 'text-xs' },
				cell: ({ row }) => formatDate(row.original.dueAt, i18n.language),
			},
			{
				id: 'status',
				header: t('assets:borrowings.status'),
				cell: ({ row }) => (
					<div className='flex flex-wrap gap-1'>
						<Badge variant={STATUS_VARIANT[row.original.status]}>
							{t(
								`assets:borrowingStatus.${row.original.status}` as 'assets:borrowingStatus.issued',
							)}
						</Badge>
						{/* FU13: still out after the due date. */}
						{(row.original.status === 'issued' || row.original.status === 'partially_returned') &&
						new Date(row.original.dueAt).getTime() < Date.now() ? (
							<Badge variant='destructive' title={t('assets:borrowings.overdueHint')}>
								{t('assets:borrowings.late')}
							</Badge>
						) : null}
					</div>
				),
			},
			{
				id: 'actions',
				header: t('common:action.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RowActions
						label={t('assets:borrowings.actions')}
						disabled={pendingId === row.original.id}
						actions={[
							{
								key: 'close',
								label: t('assets:borrowingActions.close'),
								icon: CircleCheck,
								hidden: row.original.status !== 'returned',
								onSelect: () => onClose(row.original.id),
							},
						]}
					/>
				),
			},
		],
		[onClose, pendingId, i18n.language, t],
	);

	if (rows.length === 0) {
		return <EmptyState size='sm' title={t('assets:borrowings.emptyIssued')} />;
	}

	return <DataTable columns={columns} data={rows} getRowId={(row) => row.id} sortable />;
}

