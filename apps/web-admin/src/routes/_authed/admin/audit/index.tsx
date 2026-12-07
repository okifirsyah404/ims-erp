import { ExportListButton } from '@/components/export-list-button';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Info, ScrollText } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Alert, AlertDescription, AlertTitle } from '@ims-erp/ui/components/alert';
import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import {
	Combobox,
	ComboboxContent,
	ComboboxEmpty,
	ComboboxInput,
	ComboboxItem,
	ComboboxList,
} from '@ims-erp/ui/components/combobox';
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
import {
	AUDIT_ACTION_CODES,
	AUDIT_TARGET_TYPES,
	hasActionLabel,
	hasMetaKeyLabel,
	hasTargetTypeLabel,
	jakartaDayEndUtc,
	jakartaDayStartUtc,
	readableMeta,
	roleLabels,
} from '@/lib/audit-labels';
import { formatAmount, formatDateTime, humanizeIdentifier } from '@/lib/format';
import { useActiveOrganizationId } from '@/lib/use-active-organization';
import { usePermission } from '@/lib/use-permission';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { PaginationControls } from '@/components/pagination/pagination-controls';

/** Remembers that the how-to panel was hidden (RF-29), per browser. */
const HELP_DISMISSED_KEY = 'ims.audit.help.dismissed';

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
	const { t, i18n } = useTranslation(['admin', 'common']);
	// Composed keys (M12-12): `audit-labels.ts` reports which ones exist.
	const actionLabel = (action: string) =>
		hasActionLabel(action) ? t(`admin:audit.actions.${action}` as 'admin:audit.title') : action;
	const targetLabel = (type: string) =>
		hasTargetTypeLabel(type) ? t(`admin:audit.targetType.${type}` as 'admin:audit.title') : type;
	const metaKeyLabel = (key: string) =>
		hasMetaKeyLabel(key) ? t(`admin:audit.metaKey.${key}` as 'admin:audit.title') : humanizeIdentifier(key);

	// U-4: a metadata value as a label or a formatted figure, not a raw code.
	const metaValue = (key: string, value: string): string => {
		if (value === 'true') return t('audit.meta.yes');
		if (value === 'false') return t('audit.meta.no');
		if (META_MONEY_KEYS.has(key) && /^-?\d+$/.test(value)) return formatAmount(value);
		if (META_STATUS_KEYS.has(key) && i18n.exists(`common:status.${value}`)) {
			return t(`common:status.${value}` as 'common:status.active');
		}
		return META_STATUS_KEYS.has(key) && /^[a-z]+(_[a-z]+)*$/.test(value) ? humanizeIdentifier(value) : value;
	};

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
		// M12-12: the chosen days are Asia/Jakarta days, sent as UTC instants.
		from: search.from ? jakartaDayStartUtc(search.from) : undefined,
		to: search.to ? jakartaDayEndUtc(search.to) : undefined,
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
				cell: ({ row }) => formatDateTime(row.original.createdAt, i18n.language),
			},
			{
				accessorKey: 'action',
				header: t('audit.action'),
				cell: ({ row }) => {
					const { action } = row.original;
					return (
						<Badge variant='secondary' title={action}>
							{actionLabel(action)}
						</Badge>
					);
				},
			},
			{
				id: 'actor',
				header: t('audit.actor'),
				meta: { cellClassName: 'text-xs' },
				// U-3: name, then email, then a short id; no actor means the system.
				cell: ({ row }) => (
					<span title={row.original.actorEmail ?? row.original.actorUserId ?? undefined}>
						{row.original.actorName ||
							row.original.actorEmail ||
							(row.original.actorUserId ? shortId(row.original.actorUserId) : t('audit.systemActor'))}
					</span>
				),
			},
			{
				id: 'target',
				header: t('audit.target'),
				meta: { cellClassName: 'text-xs' },
				cell: ({ row }) => (
					<>
						<span className='text-muted-foreground' title={row.original.targetType}>
							{targetLabel(row.original.targetType)}
						</span>{' '}
						{/* U-4: the record's number when the entry carries one, else a short id. */}
						<span className='font-mono' title={row.original.targetId}>
							{typeof row.original.meta?.code === 'string' ? row.original.meta.code : shortId(row.original.targetId)}
						</span>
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
					const oldRoles = roleLabels(meta.oldRoles, i18n.language);
					const newRoles = roleLabels(meta.newRoles, i18n.language);
					const heldRoles = roleLabels(meta.roles, i18n.language);
					const raw = JSON.stringify(meta);
					const removedRolesShown = row.original.action === 'member.removed' && heldRoles !== null;
					const entries = readableMeta(meta).filter((entry) => !(removedRolesShown && entry.key === 'roles'));
					return (
						<div className='flex flex-wrap items-center gap-1' title={raw}>
							{oldRoles !== null && newRoles !== null ? (
								<span className='text-foreground'>
									{t('audit.meta.roleChange', { oldRoles, newRoles })}
								</span>
							) : removedRolesShown ? (
								<span className='text-foreground'>
									{t('audit.meta.removedRoles', { roles: heldRoles })}
								</span>
							) : null}
							{/* M12-12: readable pairs; the raw JSON stays in the tooltip. */}
							{entries.map((entry) => (
								<span key={entry.key} className='break-all'>
									<span className='text-foreground'>{metaKeyLabel(entry.key)}:</span> {metaValue(entry.key, entry.value)}
								</span>
							))}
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
		// The label helpers close over `t` only.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[t, i18n.language],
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

	const rows = data?.data ?? [];
	const pagination = data?.meta;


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
					<ActionFilter
						value={search.action ?? null}
						label={actionLabel}
						onChange={(action) =>
							void navigate({
								search: (prev) => ({ ...prev, page: 1, action: action ?? undefined }),
							})
						}
					/>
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
						<SelectTrigger className='w-52'>
							<SelectValue>
								{(value: string) => (value === 'all' ? t('audit.allTargets') : targetLabel(value))}
							</SelectValue>
						</SelectTrigger>
						<SelectContent>
							<SelectItem value='all'>{t('audit.allTargets')}</SelectItem>
							{[...AUDIT_TARGET_TYPES]
								.sort((a, b) => targetLabel(a).localeCompare(targetLabel(b)))
								.map((target) => (
									<SelectItem key={target} value={target}>
										{targetLabel(target)}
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
							meta={pagination}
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

/**
 * Searchable action filter (M12-12): every audited action, labelled and
 * sorted by its label; empty means all actions.
 */
function ActionFilter({
	value,
	label,
	onChange,
}: {
	value: string | null;
	label: (action: string) => string;
	onChange: (action: string | null) => void;
}) {
	const { t } = useTranslation(['admin']);
	const [query, setQuery] = useState('');
	const search = useDeferredValue(value && query === label(value) ? '' : query.trim().toLowerCase());
	const sorted = useMemo(
		() => [...AUDIT_ACTION_CODES].sort((a, b) => label(a).localeCompare(label(b))),
		[label],
	);
	const items = useMemo(
		() =>
			search === ''
				? sorted
				: sorted.filter((action) => label(action).toLowerCase().includes(search) || action.includes(search)),
		[sorted, search, label],
	);
	return (
		<Combobox
			items={items}
			value={value}
			onValueChange={(next: string | null) => onChange(next)}
			itemToStringLabel={label}
			onInputValueChange={(next: string) => setQuery(next)}
			filter={null}
		>
			<ComboboxInput
				className='w-64'
				placeholder={t('audit.allActions')}
				aria-label={t('audit.filterAction')}
				showClear={value !== null}
			/>
			<ComboboxContent>
				<ComboboxList>
					<ComboboxEmpty>{t('audit.noActionMatch')}</ComboboxEmpty>
					{items.map((action) => (
						<ComboboxItem key={action} value={action}>
							{label(action)}
						</ComboboxItem>
					))}
				</ComboboxList>
			</ComboboxContent>
		</Combobox>
	);
}

/** Metadata keys that hold IDR minor units (formatted as money). */
const META_MONEY_KEYS = new Set(['amount', 'total', 'cost', 'unitCost', 'grandTotal', 'subtotal']);

/** Metadata keys that hold a status code (shown as a label). */
const META_STATUS_KEYS = new Set(['status', 'from', 'to', 'previousStatus', 'newStatus', 'oldStatus']);

/** Truncates long ids for the table while keeping them recognizable. */
function shortId(id: string): string {
	return id.length > 12 ? `${id.slice(0, 8)}…` : id;
}

