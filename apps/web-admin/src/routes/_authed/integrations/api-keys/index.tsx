import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Ban, KeyRound, Plus, Search } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { FieldGroup } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@ims-erp/ui/components/input-group';
import { RadioGroup, RadioGroupItem } from '@ims-erp/ui/components/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { useConfirm } from '@/components/confirm-dialog';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { toast } from '@/components/toast';
import {
	API_KEY_CONTEXTS,
	API_KEY_TYPES,
	apiKeyScopeOptionsQueryOptions,
	apiKeysQueryOptions,
	createPersonalKey,
	endOfJakartaDay,
	issueLicensingKey,
	jakartaToday,
	revokeApiKey,
	revokeLicensingKey,
	type TApiKey,
	type TApiKeyContext,
	type TApiKeyScope,
	type TApiKeyType,
} from '@/lib/api-keys-api';
import { formatDateTime } from '@/lib/format';
import { applicationsQueryOptions } from '@/lib/license-api';
import { useListState } from '@/lib/list-state-store';
import { usePermission } from '@/lib/use-permission';

/**
 * `/integrations/api-keys` — one table of every API key (ADR-0034, WA-4-1).
 * Staff create and revoke their own personal keys; holders of
 * `integration:manage` see every key and also issue licence machine keys.
 */
export const Route = createFileRoute('/_authed/integrations/api-keys/')({
	component: ApiKeysPage,
});

const TYPE_VARIANT: Record<TApiKeyType, 'default' | 'secondary' | 'outline'> = {
	personal: 'default',
	website: 'secondary',
	licensing: 'outline',
};

function ApiKeysPage() {
	const { t, i18n } = useTranslation(['integrations', 'common']);
	const queryClient = useQueryClient();
	const confirm = useConfirm();
	const canManage = usePermission('integration.manage');
	const list = useListState('integrations.api-keys', { limit: 20 });
	const type = (list.filters.type as TApiKeyType | undefined) ?? undefined;
	const search = useDeferredValue(list.search.trim());
	const { data, isPending, isError, error } = useQuery(
		apiKeysQueryOptions({ page: list.page, limit: list.limit, type, search: search || undefined }),
	);
	const applications = useQuery({ ...applicationsQueryOptions(false), enabled: canManage });
	const applicationName = useMemo(
		() => new Map((applications.data ?? []).map((app) => [app.id, `${app.code} - ${app.name}`])),
		[applications.data],
	);
	const [creating, setCreating] = useState(false);
	const [secret, setSecret] = useState<string | null>(null);
	const [busy, setBusy] = useState<string | null>(null);

	const columns = useMemo<ColumnDef<DataTableFeatures, TApiKey, CellData>[]>(() => {
		const revoke = async (key: TApiKey) => {
			const ok = await confirm({
				title: t('integrations:apiKeys.revokeConfirm', { name: key.name ?? key.start ?? '' }),
				description: t('integrations:apiKeys.revokeConfirmBody'),
				confirmLabel: t('integrations:apiKeys.revoke'),
				destructive: true,
			});
			if (!ok) return;
			setBusy(key.id);
			try {
				await (key.type === 'licensing' ? revokeLicensingKey(key.id) : revokeApiKey(key.id));
				await queryClient.invalidateQueries({ queryKey: ['integrations', 'api-keys'] });
				toast.success(t('integrations:apiKeys.revoked'));
			} catch (cause) {
				toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
			} finally {
				setBusy(null);
			}
		};
		return [
			{
				id: 'name',
				header: t('integrations:apiKeys.name'),
				cell: ({ row }) => (
					<>
						<div className='font-medium'>{row.original.name ?? '—'}</div>
						<code className='font-mono text-xs text-muted-foreground'>{row.original.start ? `${row.original.start}…` : '—'}</code>
					</>
				),
			},
			{
				id: 'type',
				header: t('integrations:apiKeys.type'),
				cell: ({ row }) => <Badge variant={TYPE_VARIANT[row.original.type]}>{t(`integrations:apiKeys.typeLabel.${row.original.type}`)}</Badge>,
			},
			{
				id: 'owner',
				header: t('integrations:apiKeys.owner'),
				cell: ({ row }) =>
					row.original.type === 'personal'
						? (row.original.ownerName ?? '—')
						: row.original.type === 'licensing'
							? (applicationName.get(row.original.applicationId ?? '') ?? t('integrations:apiKeys.application'))
							: t('integrations:apiKeys.company'),
			},
			{
				id: 'context',
				header: t('integrations:apiKeys.context'),
				cell: ({ row }) =>
					row.original.context ? (
						<>
							{t(`integrations:apiKeys.contextLabel.${row.original.context}`)}
							{row.original.contextLabel && <div className='text-xs text-muted-foreground'>{row.original.contextLabel}</div>}
						</>
					) : (
						'—'
					),
			},
			{
				id: 'scope',
				header: t('integrations:apiKeys.scope'),
				meta: { cellClassName: 'max-w-64 text-xs' },
				cell: ({ row }) => scopeSummary(row.original.scope, t('integrations:apiKeys.scopeAll')),
			},
			{
				id: 'expires',
				header: t('integrations:apiKeys.expires'),
				meta: { cellClassName: 'whitespace-nowrap' },
				cell: ({ row }) => (row.original.expiresAt ? formatDateTime(row.original.expiresAt, i18n.language) : t('integrations:apiKeys.never')),
			},
			{
				id: 'lastUsed',
				header: t('integrations:apiKeys.lastUsed'),
				meta: { cellClassName: 'whitespace-nowrap' },
				cell: ({ row }) => (row.original.lastUsedAt ? formatDateTime(row.original.lastUsedAt, i18n.language) : '—'),
			},
			{
				id: 'status',
				header: t('integrations:apiKeys.status'),
				cell: ({ row }) => {
					const expired = !!row.original.expiresAt && new Date(row.original.expiresAt).getTime() < Date.now();
					const state = !row.original.enabled ? 'revoked' : expired ? 'expired' : 'active';
					return <Badge variant={state === 'active' ? 'default' : 'outline'}>{t(`integrations:apiKeys.state.${state}`)}</Badge>;
				},
			},
			{
				id: 'actions',
				header: () => <span className='sr-only'>{t('common:action.actions')}</span>,
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RowActions
						label={t('common:action.actions')}
						disabled={busy === row.original.id}
						actions={[
							{
								key: 'revoke',
								label: t('integrations:apiKeys.revoke'),
								icon: Ban,
								destructive: true,
								hidden: !row.original.enabled,
								onSelect: () => void revoke(row.original),
							},
						]}
					/>
				),
			},
		];
	}, [t, i18n.language, applicationName, busy, confirm, queryClient]);

	return (
		<div className='flex flex-col gap-6'>
			<div className='flex flex-wrap items-start justify-between gap-2'>
				<div>
					<h1 className='text-2xl font-bold'>{t('integrations:apiKeys.title')}</h1>
					<p className='text-sm text-muted-foreground'>{t('integrations:apiKeys.description')}</p>
				</div>
				<Button onClick={() => setCreating(true)}>
					<Plus data-icon='inline-start' />
					{t('integrations:apiKeys.new')}
				</Button>
			</div>
			<div className='flex flex-wrap gap-2'>
				{canManage && (
					<Select
						value={type ?? 'all'}
						onValueChange={(value: string | null) =>
							list.setFilters({ ...list.filters, type: value === null || value === 'all' ? undefined : value })
						}
					>
						<SelectTrigger aria-label={t('integrations:apiKeys.type')} className='w-44'>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value='all'>{t('integrations:apiKeys.allTypes')}</SelectItem>
							{API_KEY_TYPES.map((value) => (
								<SelectItem key={value} value={value}>
									{t(`integrations:apiKeys.typeLabel.${value}`)}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				)}
				<InputGroup className='max-w-sm'>
					<InputGroupAddon align='inline-start'>
						<Search aria-hidden='true' />
					</InputGroupAddon>
					<InputGroupInput
						type='search'
						aria-label={t('integrations:apiKeys.search')}
						placeholder={t('integrations:apiKeys.search')}
						value={list.search}
						onChange={(event) => list.setSearch(event.target.value)}
					/>
				</InputGroup>
			</div>
			<DataTableCard>
				{isError ? (
					<ErrorState error={error} />
				) : !isPending && data.data.length === 0 ? (
					<EmptyState icon={KeyRound} title={t('integrations:apiKeys.empty')} />
				) : (
					<>
						<DataTable columns={columns} data={data?.data ?? []} getRowId={(row) => row.id} loading={isPending} />
						{data && data.meta.totalPages > 1 && <PaginationControls meta={data.meta} onPageChange={list.setPage} />}
					</>
				)}
			</DataTableCard>
			{creating && (
				<CreateKeyDialog
					canManage={canManage}
					applications={(applications.data ?? []).filter((app) => app.source === 'own' && app.status === 'active')}
					onClose={() => setCreating(false)}
					onCreated={async (plaintext) => {
						setCreating(false);
						setSecret(plaintext);
						await queryClient.invalidateQueries({ queryKey: ['integrations', 'api-keys'] });
					}}
				/>
			)}
			{secret && <ShowOnceDialog secret={secret} onClose={() => setSecret(null)} />}
		</div>
	);
}

/** `quotation: read, create · invoice: read` — or "all read permissions". */
function scopeSummary(scope: TApiKeyScope | null, fallback: string) {
	if (!scope) return '—';
	const entries = Object.entries(scope);
	if (entries.length === 0) return fallback;
	const text = entries.map(([resource, actions]) => `${resource}: ${actions.join(', ')}`).join(' · ');
	return <span title={text} className='line-clamp-2'>{text}</span>;
}

function CreateKeyDialog({
	canManage,
	applications,
	onClose,
	onCreated,
}: {
	canManage: boolean;
	applications: { id: string; code: string; name: string }[];
	onClose: () => void;
	onCreated: (secret: string) => Promise<void>;
}) {
	const { t } = useTranslation(['integrations', 'common']);
	const options = useQuery(apiKeyScopeOptionsQueryOptions());
	const [kind, setKind] = useState<'personal' | 'licensing'>('personal');
	const [name, setName] = useState('');
	const [context, setContext] = useState<TApiKeyContext>('integration');
	const [contextLabel, setContextLabel] = useState('');
	const [scope, setScope] = useState<TApiKeyScope | null>(null);
	const [scopeFilter, setScopeFilter] = useState('');
	const [expiry, setExpiry] = useState<'never' | 'date'>('never');
	const [expiresOn, setExpiresOn] = useState('');
	const [applicationId, setApplicationId] = useState('');
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const selected = scope ?? options.data?.defaultScope ?? {};
	const granted = Object.entries(options.data?.granted ?? {})
		.filter(([resource]) => resource.includes(scopeFilter.trim().toLowerCase()))
		.sort(([a], [b]) => a.localeCompare(b));
	const today = jakartaToday();

	const toggle = (resource: string, action: string, on: boolean) => {
		const next: TApiKeyScope = { ...selected };
		const actions = new Set(next[resource] ?? []);
		if (on) actions.add(action);
		else actions.delete(action);
		if (actions.size === 0) delete next[resource];
		else next[resource] = [...actions];
		setScope(next);
	};

	const submit = async () => {
		const found: Record<string, string> = {};
		if (!name.trim()) found.name = t('common:formError.required', { label: t('integrations:apiKeys.name') });
		if (kind === 'personal' && Object.keys(selected).length === 0) found.scope = t('integrations:apiKeys.scopeRequired');
		if (kind === 'personal' && expiry === 'date' && (!expiresOn || expiresOn < today)) found.expiresOn = t('integrations:apiKeys.expiryFuture');
		if (kind === 'licensing' && !applicationId) found.application = t('common:formError.required', { label: t('integrations:apiKeys.application') });
		setErrors(found);
		setFormMessage(null);
		if (Object.keys(found).length > 0) return;
		setBusy(true);
		try {
			const created =
				kind === 'licensing'
					? await issueLicensingKey(applicationId, name.trim())
					: await createPersonalKey({
							name: name.trim(),
							context,
							contextLabel: contextLabel.trim() || null,
							scope: selected,
							expiresAt: expiry === 'never' ? null : endOfJakartaDay(expiresOn),
						});
			await onCreated(created.secret);
		} catch (cause) {
			setFormMessage(cause instanceof Error ? cause.message : t('common:error.failed'));
		} finally {
			setBusy(false);
		}
	};

	return (
		<FormDialog open onOpenChange={(next) => !next && onClose()} title={t('integrations:apiKeys.new')} className='sm:max-w-2xl'>
			<form
				noValidate
				className='flex flex-col gap-4'
				onSubmit={(event) => {
					event.preventDefault();
					void submit();
				}}
			>
				<RequiredLegend />
				<FormErrorSummary items={[]} formMessage={formMessage} />
				<FieldGroup>
					{canManage && (
						<FormField id='api-key-kind' label={t('integrations:apiKeys.type')} required description={t('integrations:apiKeys.kindHint')}>
							<RadioGroup id='api-key-kind' value={kind} onValueChange={(value) => setKind(value as 'personal' | 'licensing')} className='flex gap-6'>
								{(['personal', 'licensing'] as const).map((value) => (
									<label key={value} className='flex items-center gap-2 text-sm'>
										<RadioGroupItem value={value} />
										{t(`integrations:apiKeys.typeLabel.${value}`)}
									</label>
								))}
							</RadioGroup>
						</FormField>
					)}
					<FormField id='api-key-name' label={t('integrations:apiKeys.name')} required description={t('integrations:apiKeys.nameHint')} error={errors.name}>
						<Input id='api-key-name' maxLength={100} value={name} aria-invalid={!!errors.name} onChange={(event) => setName(event.target.value)} />
					</FormField>
					{kind === 'licensing' ? (
						<FormField id='api-key-application' label={t('integrations:apiKeys.application')} required error={errors.application}>
							<Select value={applicationId || null} onValueChange={(value: string | null) => setApplicationId(value ?? '')}>
								<SelectTrigger id='api-key-application' className='w-full' aria-invalid={!!errors.application}>
									<SelectValue placeholder={t('integrations:apiKeys.pickApplication')} />
								</SelectTrigger>
								<SelectContent>
									{applications.map((app) => (
										<SelectItem key={app.id} value={app.id}>
											{app.code} - {app.name}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</FormField>
					) : (
						<>
							<div className='grid gap-4 sm:grid-cols-2'>
								<FormField id='api-key-context' label={t('integrations:apiKeys.context')} required description={t('integrations:apiKeys.contextHint')}>
									<Select value={context} onValueChange={(value: string | null) => setContext((value as TApiKeyContext) ?? 'integration')}>
										<SelectTrigger id='api-key-context' className='w-full'>
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											{API_KEY_CONTEXTS.map((value) => (
												<SelectItem key={value} value={value}>
													{t(`integrations:apiKeys.contextLabel.${value}`)}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</FormField>
								<FormField id='api-key-context-label' label={t('integrations:apiKeys.contextNote')} optional>
									<Input id='api-key-context-label' maxLength={100} value={contextLabel} onChange={(event) => setContextLabel(event.target.value)} />
								</FormField>
							</div>
							<FormField id='api-key-scope' label={t('integrations:apiKeys.scope')} required description={t('integrations:apiKeys.scopeHint')} error={errors.scope}>
								<div id='api-key-scope' className='flex flex-col gap-2'>
									<Input
										type='search'
										aria-label={t('integrations:apiKeys.scopeSearch')}
										placeholder={t('integrations:apiKeys.scopeSearch')}
										value={scopeFilter}
										onChange={(event) => setScopeFilter(event.target.value)}
									/>
									<div className='max-h-64 overflow-y-auto rounded-md border p-2'>
										{granted.map(([resource, actions]) => (
											<div key={resource} className='flex flex-wrap items-center gap-x-4 gap-y-1 border-b py-1.5 last:border-b-0'>
												<code className='w-48 shrink-0 font-mono text-xs'>{resource}</code>
												{actions.map((action) => (
													<label key={action} className='flex items-center gap-1.5 text-xs'>
														<Checkbox
															checked={selected[resource]?.includes(action) ?? false}
															onCheckedChange={(on) => toggle(resource, action, on === true)}
														/>
														{action}
													</label>
												))}
											</div>
										))}
									</div>
								</div>
							</FormField>
							<FormField id='api-key-expiry' label={t('integrations:apiKeys.expires')} required error={errors.expiresOn}>
								<div className='flex flex-col gap-2'>
									<RadioGroup id='api-key-expiry' value={expiry} onValueChange={(value) => setExpiry(value as 'never' | 'date')} className='flex gap-6'>
										<label className='flex items-center gap-2 text-sm'>
											<RadioGroupItem value='never' />
											{t('integrations:apiKeys.never')}
										</label>
										<label className='flex items-center gap-2 text-sm'>
											<RadioGroupItem value='date' />
											{t('integrations:apiKeys.onDate')}
										</label>
									</RadioGroup>
									{expiry === 'date' && (
										<DatePicker id='api-key-expires-on' value={expiresOn} onChange={setExpiresOn} min={today} required />
									)}
								</div>
							</FormField>
						</>
					)}
				</FieldGroup>
				<DialogFooter>
					<Button type='button' variant='outline' onClick={onClose}>
						{t('common:action.cancel')}
					</Button>
					<Button type='submit' disabled={busy}>
						{t('integrations:apiKeys.create')}
					</Button>
				</DialogFooter>
			</form>
		</FormDialog>
	);
}

function ShowOnceDialog({ secret, onClose }: { secret: string; onClose: () => void }) {
	const { t } = useTranslation(['integrations']);
	return (
		<FormDialog open onOpenChange={(next) => !next && onClose()} title={t('integrations:apiKeys.createdTitle')} className='sm:max-w-xl'>
			<div className='flex flex-col gap-3'>
				<p className='text-sm'>{t('integrations:apiKeys.copyNow')}</p>
				<code className='rounded-md border bg-muted p-3 font-mono text-sm break-all'>{secret}</code>
				<DialogFooter>
					<Button
						variant='outline'
						onClick={() => {
							void navigator.clipboard.writeText(secret);
							toast.success(t('integrations:apiKeys.copied'));
						}}
					>
						{t('integrations:apiKeys.copy')}
					</Button>
					<Button onClick={onClose}>{t('integrations:apiKeys.done')}</Button>
				</DialogFooter>
			</div>
		</FormDialog>
	);
}
