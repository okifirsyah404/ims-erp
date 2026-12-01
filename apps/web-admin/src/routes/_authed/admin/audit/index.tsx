import { ExportListButton } from '@/components/export-list-button';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Info, ScrollText } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Alert, AlertDescription, AlertTitle } from '@ims-erp/ui/components/alert';
import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from '@ims-erp/ui/components/card';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { Skeleton } from '@ims-erp/ui/components/skeleton';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import {
	ADMIN_PERMISSIONS,
	auditQueryOptions,
	type TAuditListParams,
	type TAdminAudit,
} from '@/lib/admin-api';
import { useActiveOrganizationId } from '@/lib/use-active-organization';
import { usePermission } from '@/lib/use-permission';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { PaginationControls } from '@/components/pagination/pagination-controls';

/**
 * Audit actions shown in the filter, each with its readable label key
 * (mirrors the backend vocabulary; P7-1 added approvals and exports).
 */
const AUDIT_ACTION_LABELS = {
	'invitation.sent': 'audit.actions.invitation.sent',
	'invitation.resent': 'audit.actions.invitation.resent',
	'invitation.cancelled': 'audit.actions.invitation.cancelled',
	'invitation.deleted': 'audit.actions.invitation.deleted',
	'invitation.claimed': 'audit.actions.invitation.claimed',
	'user.precreated': 'audit.actions.user.precreated',
	'user.deactivated': 'audit.actions.user.deactivated',
	'user.restored': 'audit.actions.user.restored',
	'user.deleted': 'audit.actions.user.deleted',
	'role.created': 'audit.actions.role.created',
	'role.updated': 'audit.actions.role.updated',
	'role.deleted': 'audit.actions.role.deleted',
	'member.added': 'audit.actions.member.added',
	'member.removed': 'audit.actions.member.removed',
	'member.roleChanged': 'audit.actions.member.roleChanged',
	'org.created': 'audit.actions.org.created',
	'quotation.approved': 'audit.actions.quotation.approved',
	'sales_order.approved': 'audit.actions.sales_order.approved',
	'purchase_order.approved': 'audit.actions.purchase_order.approved',
	'payment.approved': 'audit.actions.payment.approved',
	'expense_claim.approved': 'audit.actions.expense_claim.approved',
	'cash_advance.approved': 'audit.actions.cash_advance.approved',
	'payroll.approved': 'audit.actions.payroll.approved',
	'export.performed': 'audit.actions.export.performed',
	// P7-3 (K1): written for an owner self-approval (badge "self-approved").
	'purchase_request.approved': 'audit.actions.purchase_request.approved',
	'purchase_return.approved': 'audit.actions.purchase_return.approved',
	'sales_return.approved': 'audit.actions.sales_return.approved',
	'stock_adjustment.approved': 'audit.actions.stock_adjustment.approved',
	// M06-2: every borrowing approval (and the implicit one at issue) is audited.
	'borrowing.approved': 'audit.actions.borrowing.approved',
	'borrowing.cancelled': 'audit.actions.borrowing.cancelled',
	'leave.approved': 'audit.actions.leave.approved',
	'overtime.approved': 'audit.actions.overtime.approved',
	// M09-3 (OB7): the other payment transitions.
	'payment.created': 'audit.actions.payment.created',
	'payment.submitted': 'audit.actions.payment.submitted',
	'payment.executed': 'audit.actions.payment.executed',
	'payment.voided': 'audit.actions.payment.voided',
	// M09-4 (RO4): period transitions; the reopen carries its reason in meta.
	'accounting_period.closed': 'audit.actions.accounting_period.closed',
	'accounting_period.locked': 'audit.actions.accounting_period.locked',
	'accounting_period.reopened': 'audit.actions.accounting_period.reopened',
	// M09-7 (K1): an owner approving the settlement of their own advance.
	'expense_settlement.approved': 'audit.actions.expense_settlement.approved',
	// M06-6 (OD6): approve/execute found the asset borrowed and cancelled the disposal.
	'asset.disposal_auto_cancelled': 'audit.actions.asset.disposal_auto_cancelled',
	// M09-16 (KF-K2): a manual cash/bank movement cancelled with a reason.
	'cash_bank_transaction.reversed': 'audit.actions.cash_bank_transaction.reversed',
} as const;

type TAuditActionKey = keyof typeof AUDIT_ACTION_LABELS;

const AUDIT_ACTIONS = Object.keys(AUDIT_ACTION_LABELS) as TAuditActionKey[];

/** Target types the backend vocabulary uses. */
const TARGET_TYPES = [
	'invitation',
	'user',
	'role',
	'member',
	'organization',
	'quotation',
	'sales_order',
	'purchase_order',
	'payment',
	'expense_claim',
	'cash_advance',
	'payroll_run',
	'export',
	'purchase_request',
	'purchase_return',
	'sales_return',
	'stock_adjustment',
	'borrowing',
	'leave_request',
	'overtime_request',
	'accounting_period',
	'expense_settlement',
	'asset_disposal',
	'cash_bank_transaction',
] as const;

/** Remembers that the how-to panel was hidden (RF-29), per browser. */
const HELP_DISMISSED_KEY = 'ims.audit.help.dismissed';

function isAuditActionKey(action: string): action is TAuditActionKey {
	return Object.hasOwn(AUDIT_ACTION_LABELS, action);
}

function roleList(value: unknown): string | null {
	return Array.isArray(value) && value.every((role) => typeof role === 'string')
		? value.join(', ')
		: null;
}

type TAuditSearch = {
	page?: number;
	action?: string;
	targetType?: string;
	/** ISO date (`YYYY-MM-DD`) lower bound, converted to a full timestamp. */
	from?: string;
	to?: string;
};

export const Route = createFileRoute('/_authed/admin/audit/')({
	validateSearch: (search: Record<string, unknown>): TAuditSearch => ({
		page: search.page ? Number(search.page) || 1 : undefined,
		action: typeof search.action === 'string' ? search.action : undefined,
		targetType: typeof search.targetType === 'string' ? search.targetType : undefined,
		from: typeof search.from === 'string' ? search.from : undefined,
		to: typeof search.to === 'string' ? search.to : undefined,
	}),
	component: AuditPage,
});

function AuditPage() {
	const organizationId = useActiveOrganizationId();
	const search = Route.useSearch();
	const navigate = Route.useNavigate();
	const canRead = usePermission(ADMIN_PERMISSIONS.readAudit);
	const canExport = usePermission(ADMIN_PERMISSIONS.exportAudit);
	const { t } = useTranslation(['admin', 'common']);

	const [fromDraft, setFromDraft] = useState(search.from ?? '');
	const [toDraft, setToDraft] = useState(search.to ?? '');
	const [helpVisible, setHelpVisible] = useState(
		() => globalThis.localStorage?.getItem(HELP_DISMISSED_KEY) !== '1',
	);

	const params: TAuditListParams = {
		page: search.page ?? 1,
		limit: 50,
		action: search.action,
		targetType: search.targetType,
		organizationId: organizationId ?? undefined,
		// `from` at 00:00:00Z, `to` at the end of the chosen day.
		from: search.from ? `${search.from}T00:00:00.000Z` : undefined,
		to: search.to ? `${search.to}T23:59:59.000Z` : undefined,
	};

	const { data, isPending, isError, error } = useQuery({
		...auditQueryOptions(organizationId ?? '', params),
		enabled: !!organizationId && canRead,
	});

	const columns = useMemo<ColumnDef<DataTableFeatures, TAdminAudit, CellData>[]>(
		() => [
			{
				accessorKey: 'createdAt',
				header: t('audit.when'),
				meta: { cellClassName: 'whitespace-nowrap text-xs text-muted-foreground', skeletonClassName: 'h-4 w-36' },
				cell: ({ row }) => new Date(row.original.createdAt).toLocaleString(),
			},
			{
				accessorKey: 'action',
				header: t('audit.action'),
				cell: ({ row }) => {
					const { action } = row.original;
					return (
						<Badge variant='secondary' title={action}>
							{isAuditActionKey(action) ? t(AUDIT_ACTION_LABELS[action]) : action}
						</Badge>
					);
				},
			},
			{
				id: 'actor',
				header: t('audit.actor'),
				meta: { cellClassName: 'text-xs' },
				cell: ({ row }) => row.original.actorEmail ?? row.original.actorUserId,
			},
			{
				id: 'target',
				header: t('audit.target'),
				meta: { cellClassName: 'text-xs' },
				cell: ({ row }) => (
					<>
						<span className='text-muted-foreground'>{row.original.targetType}</span>{' '}
						<span className='font-mono'>{shortId(row.original.targetId)}</span>
					</>
				),
			},
			{
				id: 'metadata',
				header: () => (
					<span className='inline-flex items-center gap-1' title={t('audit.metadataHint')}>
						{t('audit.metadata')}
						<Info className='size-3.5 text-muted-foreground' aria-label={t('audit.metadataHint')} />
					</span>
				),
				meta: { cellClassName: 'max-w-md text-xs text-muted-foreground' },
				cell: ({ row }) => {
					const meta = row.original.meta as Record<string, unknown> | null;
					if (!meta) return '-';
					const oldRoles = roleList(meta.oldRoles);
					const newRoles = roleList(meta.newRoles);
					const heldRoles = roleList(meta.roles);
					const raw = JSON.stringify(meta);
					return (
						<div className='flex flex-wrap items-center gap-1' title={raw}>
							{oldRoles !== null && newRoles !== null ? (
								<span className='text-foreground'>
									{t('audit.meta.roleChange', { oldRoles, newRoles })}
								</span>
							) : row.original.action === 'member.removed' && heldRoles !== null ? (
								<span className='text-foreground'>
									{t('audit.meta.removedRoles', { roles: heldRoles })}
								</span>
							) : (
								<span className='truncate'>{raw}</span>
							)}
							{meta.source === 'user_admin' && (
								<Badge variant='outline'>{t('audit.meta.fromUsersPage')}</Badge>
							)}
							{meta.self_approved === true && (
								<Badge variant='outline'>{t('audit.meta.selfApproved')}</Badge>
							)}
							{meta.cancelled_by_owner === true && (
								<Badge variant='outline'>{t('audit.meta.cancelledByOwner')}</Badge>
							)}
						</div>
					);
				},
			},
		],
		[t],
	);

	if (!organizationId) {
		return (
			<div className='text-sm text-muted-foreground'>
				{t('audit.noOrganization')}
			</div>
		);
	}

	if (!canRead) {
		return (
			<div className='text-sm text-muted-foreground'>
				{t('audit.noPermission')}
			</div>
		);
	}

	const rows = data?.rows ?? [];
	const pagination = data?.pagination;


	return (
		<div className='flex flex-col gap-6'>
			<div className='flex flex-wrap items-start justify-between gap-3'>
				<div>
					<h1 className='flex items-center gap-2 text-2xl font-bold'>
						<ScrollText className='size-6' />
						{t('audit.title')}
					</h1>
					<p className='text-sm text-muted-foreground'>{t('audit.description')}</p>
				</div>
				{/* M12-16 (OA6): the filtered log as .xlsx; the export is itself logged. */}
				{canExport && (
					<ExportListButton
						path='/admin/audit/export'
						name='audit-log'
						params={{
							action: params.action,
							targetType: params.targetType,
							organizationId: params.organizationId,
							from: params.from,
							to: params.to,
						}}
					/>
				)}
			</div>

			{helpVisible && (
				<Alert>
					<Info />
					<AlertTitle>{t('audit.help.title')}</AlertTitle>
					<AlertDescription>
						<ol className='list-decimal space-y-1 pl-4'>
							<li>{t('audit.help.step1')}</li>
							<li>{t('audit.help.step2')}</li>
							<li>{t('audit.help.step3')}</li>
							<li>{t('audit.help.step4')}</li>
						</ol>
						<Button
							variant='link'
							size='sm'
							className='h-auto px-0'
							onClick={() => {
								globalThis.localStorage?.setItem(HELP_DISMISSED_KEY, '1');
								setHelpVisible(false);
							}}
						>
							{t('audit.help.dismiss')}
						</Button>
					</AlertDescription>
				</Alert>
			)}

			{/* Filters ------------------------------------------------------ */}
			<div className='flex flex-wrap items-end gap-3'>
				<div className='flex flex-col gap-1'>
					<span className='text-xs text-muted-foreground'>
						{t('audit.filterAction')}
					</span>
					<Select
						value={search.action ?? 'all'}
						onValueChange={(value) =>
							void navigate({
								search: (prev) => ({
									...prev,
									page: 1,
									action: value === 'all' ? undefined : (value ?? undefined),
								}),
							})
						}
					>
						<SelectTrigger className='w-52'>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value='all'>{t('audit.allActions')}</SelectItem>
							{AUDIT_ACTIONS.map((action) => (
								<SelectItem key={action} value={action}>
									{t(AUDIT_ACTION_LABELS[action])}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
				<div className='flex flex-col gap-1'>
					<span className='text-xs text-muted-foreground'>
						{t('audit.filterTarget')}
					</span>
					<Select
						value={search.targetType ?? 'all'}
						onValueChange={(value) =>
							void navigate({
								search: (prev) => ({
									...prev,
									page: 1,
									targetType: value === 'all' ? undefined : (value ?? undefined),
								}),
							})
						}
					>
						<SelectTrigger className='w-44'>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value='all'>{t('audit.allTargets')}</SelectItem>
							{TARGET_TYPES.map((target) => (
								<SelectItem key={target} value={target}>
									{target}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
				<div className='flex flex-col gap-1'>
					<span className='text-xs text-muted-foreground'>{t('audit.from')}</span>
					<DatePicker
						className='w-40'
						value={fromDraft}
						onChange={setFromDraft}
					/>
				</div>
				<div className='flex flex-col gap-1'>
					<span className='text-xs text-muted-foreground'>{t('audit.to')}</span>
					<DatePicker
						className='w-40'
						value={toDraft}
						onChange={setToDraft}
					/>
				</div>
				<Button
					onClick={() =>
						void navigate({
							search: (prev) => ({
								...prev,
								page: 1,
								from: fromDraft || undefined,
								to: toDraft || undefined,
							}),
						})
					}
				>
					{t('users.apply')}
				</Button>
				<Button
					variant='ghost'
					onClick={() => {
						setFromDraft('');
						setToDraft('');
						void navigate({ search: {} });
					}}
				>
					{t('users.reset')}
				</Button>
			</div>

			<Card>
				<CardHeader>
					<CardTitle>{t('audit.entries')}</CardTitle>
					<CardDescription>
						{pagination ? (
							t('audit.count', { count: pagination.total })
						) : isPending ? (
							<Skeleton className='h-4 w-24 motion-reduce:animate-none' />
						) : null}
					</CardDescription>
				</CardHeader>
				<CardContent>
					{isError && (
						<ErrorState error={error} size='sm' />
					)}
					{!isPending && !isError && rows.length === 0 && (
						<EmptyState title={t('audit.empty')} size='sm' />
					)}
					{(isPending || rows.length > 0) && (
						<DataTable
							columns={columns}
							data={rows}
							getRowId={(entry) => entry.id}
							loading={isPending}
						/>
					)}
					{isPending && <span className='sr-only'>{t('audit.loading')}</span>}

					{pagination && (
						<PaginationControls
							page={pagination.page}
							totalPages={pagination.totalPages}
							onPageChange={(page) =>
								void navigate({
									search: (prev) => ({ ...prev, page }),
								})
							}
						/>
					)}
				</CardContent>
			</Card>
		</div>
	);
}

/** Truncates long ids for the table while keeping them recognizable. */
function shortId(id: string): string {
	return id.length > 12 ? `${id.slice(0, 8)}…` : id;
}

