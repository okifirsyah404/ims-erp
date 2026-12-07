import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Eye, FlaskConical, KeyRound, Pencil, Plus, Power, RotateCw, Send, Trash2, Webhook } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { FieldGroup } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { Switch } from '@ims-erp/ui/components/switch';
import { useConfirm } from '@/components/confirm-dialog';
import { DataTable } from '@/components/data-table/data-table';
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
	CUSTOMER_EMAIL_TOPICS,
	createWebhook,
	customerEmailSwitchesQueryOptions,
	DELIVERY_STATUS_VARIANT,
	DELIVERY_STATUSES,
	deleteWebhook,
	deliveriesQueryOptions,
	EVENT_TOPICS,
	resendDelivery,
	rotateWebhookSecret,
	subscribableTopicsQueryOptions,
	testWebhook,
	updateCustomerEmailSwitches,
	updateWebhook,
	webhooksQueryOptions,
	type TDelivery,
	type TDeliveryStatus,
	type TEventTopic,
	type TWebhook,
} from '@/lib/automation-api';
import { formatDateTime } from '@/lib/format';
import { useListState } from '@/lib/list-state-store';

/**
 * `/integrations/webhooks` — registered webhooks, their deliveries and the
 * customer email switches (ADR-0034, WA-4-4). Every card needs
 * `integration:manage`; payloads may hold customer contact data.
 */
export const Route = createFileRoute('/_authed/integrations/webhooks/')({
	component: WebhooksPage,
});

function WebhooksPage() {
	const { t } = useTranslation(['integrations']);
	return (
		<div className='flex flex-col gap-6'>
			<div>
				<h1 className='text-2xl font-bold'>{t('integrations:webhooks.title')}</h1>
				<p className='text-sm text-muted-foreground'>{t('integrations:webhooks.description')}</p>
			</div>
			<WebhooksCard />
			<DeliveriesCard />
			<CustomerEmailsCard />
		</div>
	);
}

/** Record page of an event's aggregate, when the ERP has one. */
function recordHref(type: string | null, id: string | null): string | null {
	if (!type || !id) return null;
	if (type === 'quotation') return `/sales/quotes/${id}`;
	if (type === 'invoice' || type === 'sale_invoice') return `/sales/invoices/${id}`;
	if (type === 'lead') return `/crm/leads/${id}`;
	return null;
}

function WebhooksCard() {
	const { t, i18n } = useTranslation(['integrations', 'common']);
	const queryClient = useQueryClient();
	const confirm = useConfirm();
	const [page, setPage] = useState(1);
	const { data, isPending, isError, error } = useQuery(webhooksQueryOptions({ page, limit: 20 }));
	const [editing, setEditing] = useState<TWebhook | 'new' | null>(null);
	const [secret, setSecret] = useState<string | null>(null);
	const [busy, setBusy] = useState<string | null>(null);

	const columns = useMemo<ColumnDef<DataTableFeatures, TWebhook, CellData>[]>(() => {
		const run = async (id: string, work: () => Promise<unknown>, done: string) => {
			setBusy(id);
			try {
				await work();
				await queryClient.invalidateQueries({ queryKey: ['automation'] });
				toast.success(done);
			} catch (cause) {
				toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
			} finally {
				setBusy(null);
			}
		};
		return [
			{
				id: 'name',
				header: t('integrations:webhooks.name'),
				cell: ({ row }) => (
					<>
						<div className='font-medium'>{row.original.name}</div>
						<div className='max-w-72 truncate font-mono text-xs text-muted-foreground'>{row.original.url}</div>
					</>
				),
			},
			{
				id: 'topics',
				header: t('integrations:webhooks.topics'),
				meta: { cellClassName: 'text-xs' },
				cell: ({ row }) => {
					const names = row.original.topics.map((topic) => t(`integrations:topic.${topic}`));
					return (
						<span title={names.join(', ')} className='flex flex-wrap items-center gap-1'>
							{names.slice(0, 2).map((name) => (
								<Badge key={name} variant='outline' className='font-normal'>
									{name}
								</Badge>
							))}
							{names.length > 2 && <span className='text-muted-foreground'>{t('integrations:webhooks.moreTopics', { count: names.length - 2 })}</span>}
						</span>
					);
				},
			},
			{
				id: 'active',
				header: t('integrations:webhooks.active'),
				cell: ({ row }) => (
					<Badge variant={row.original.isActive ? 'default' : 'outline'}>
						{row.original.isActive ? t('integrations:webhooks.on') : t('integrations:webhooks.off')}
					</Badge>
				),
			},
			{
				id: 'lastDelivery',
				header: t('integrations:webhooks.lastDelivery'),
				meta: { cellClassName: 'whitespace-nowrap' },
				cell: ({ row }) => (row.original.lastDeliveryAt ? formatDateTime(row.original.lastDeliveryAt, i18n.language) : '—'),
			},
			{ id: 'owner', header: t('integrations:webhooks.owner'), cell: ({ row }) => row.original.createdByName ?? '—' },
			{
				id: 'actions',
				header: () => <span className='sr-only'>{t('common:action.actions')}</span>,
				meta: { align: 'right' },
				cell: ({ row }) => {
					const hook = row.original;
					return (
						<RowActions
							label={t('common:action.actions')}
							disabled={busy === hook.id}
							actions={[
								{ key: 'edit', label: t('integrations:webhooks.edit'), icon: Pencil, onSelect: () => setEditing(hook) },
								{
									key: 'test',
									label: t('integrations:webhooks.sendTest'),
									icon: FlaskConical,
									onSelect: () => void run(hook.id, () => testWebhook(hook.id), t('integrations:webhooks.testQueued')),
								},
								{
									key: 'rotate',
									label: t('integrations:webhooks.rotate'),
									icon: KeyRound,
									onSelect: async () => {
										const ok = await confirm({
											title: t('integrations:webhooks.rotateConfirm', { name: hook.name }),
											description: t('integrations:webhooks.rotateConfirmBody'),
											confirmLabel: t('integrations:webhooks.rotate'),
										});
										if (!ok) return;
										await run(
											hook.id,
											async () => setSecret((await rotateWebhookSecret(hook.id)).secret),
											t('integrations:webhooks.rotated'),
										);
									},
								},
								{
									key: 'toggle',
									label: hook.isActive ? t('integrations:webhooks.deactivate') : t('integrations:webhooks.activate'),
									icon: Power,
									onSelect: () =>
										void run(
											hook.id,
											() => updateWebhook(hook.id, { isActive: !hook.isActive }),
											hook.isActive ? t('integrations:webhooks.deactivated') : t('integrations:webhooks.activated'),
										),
								},
								{
									key: 'delete',
									label: t('integrations:webhooks.delete'),
									icon: Trash2,
									destructive: true,
									onSelect: async () => {
										const ok = await confirm({
											title: t('integrations:webhooks.deleteConfirm', { name: hook.name }),
											description: t('integrations:webhooks.deleteConfirmBody'),
											confirmLabel: t('integrations:webhooks.delete'),
											destructive: true,
										});
										if (ok) await run(hook.id, () => deleteWebhook(hook.id), t('integrations:webhooks.deleted'));
									},
								},
							]}
						/>
					);
				},
			},
		];
	}, [t, i18n.language, busy, confirm, queryClient]);

	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('integrations:webhooks.cardTitle')}</CardTitle>
				<CardDescription>{t('integrations:webhooks.cardDescription')}</CardDescription>
				<CardAction>
					<Button size='sm' onClick={() => setEditing('new')}>
						<Plus data-icon='inline-start' />
						{t('integrations:webhooks.new')}
					</Button>
				</CardAction>
			</CardHeader>
			<CardContent>
				{isError ? (
					<ErrorState error={error} size='sm' />
				) : !isPending && data.data.length === 0 ? (
					<EmptyState icon={Webhook} title={t('integrations:webhooks.empty')} size='sm' />
				) : (
					<>
						<DataTable columns={columns} data={data?.data ?? []} getRowId={(row) => row.id} loading={isPending} />
						{data && data.meta.totalPages > 1 && <PaginationControls meta={data.meta} onPageChange={setPage} />}
					</>
				)}
			</CardContent>
			{editing && (
				<WebhookDialog
					webhook={editing === 'new' ? null : editing}
					onClose={() => setEditing(null)}
					onSaved={async (newSecret) => {
						setEditing(null);
						if (newSecret) setSecret(newSecret);
						await queryClient.invalidateQueries({ queryKey: ['automation'] });
					}}
				/>
			)}
			{secret && (
				<FormDialog open onOpenChange={(next) => !next && setSecret(null)} title={t('integrations:webhooks.secretTitle')} className='sm:max-w-xl'>
					<div className='flex flex-col gap-3'>
						<p className='text-sm'>{t('integrations:webhooks.secretOnce')}</p>
						<code className='rounded-md border bg-muted p-3 font-mono text-sm break-all'>{secret}</code>
						<DialogFooter>
							<Button
								variant='outline'
								onClick={() => {
									void navigator.clipboard.writeText(secret);
									toast.success(t('integrations:webhooks.copied'));
								}}
							>
								{t('integrations:webhooks.copy')}
							</Button>
							<Button onClick={() => setSecret(null)}>{t('integrations:webhooks.done')}</Button>
						</DialogFooter>
					</div>
				</FormDialog>
			)}
		</Card>
	);
}

/** `quotation.sent` → `quotation`: the module group of a topic in the picker. */
type TTopicGroup = 'lead' | 'quotation' | 'invoice' | 'receipt' | 'license' | 'service_ticket' | 'supplier_bill' | 'purchase_return' | 'sales_return';
const topicGroup = (topic: TEventTopic) => topic.split('.')[0] as TTopicGroup;

function WebhookDialog({ webhook, onClose, onSaved }: { webhook: TWebhook | null; onClose: () => void; onSaved: (secret: string | null) => Promise<void> }) {
	const { t } = useTranslation(['integrations', 'common']);
	const topics = useQuery(subscribableTopicsQueryOptions());
	const [name, setName] = useState(webhook?.name ?? '');
	const [url, setUrl] = useState(webhook?.url ?? 'https://');
	const [selected, setSelected] = useState<TEventTopic[]>(webhook?.topics ?? []);
	const [isActive, setIsActive] = useState(webhook?.isActive ?? true);
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const groups = useMemo(() => {
		const map = new Map<TTopicGroup, TEventTopic[]>();
		for (const { topic } of topics.data ?? []) map.set(topicGroup(topic), [...(map.get(topicGroup(topic)) ?? []), topic]);
		return [...map.entries()];
	}, [topics.data]);

	const submit = async () => {
		const found: Record<string, string> = {};
		if (!name.trim()) found.name = t('common:formError.required', { label: t('integrations:webhooks.name') });
		if (!/^https?:\/\/.+/.test(url.trim())) found.url = t('integrations:webhooks.urlHint');
		if (selected.length === 0) found.topics = t('integrations:webhooks.topicsRequired');
		setErrors(found);
		setFormMessage(null);
		if (Object.keys(found).length > 0) return;
		setBusy(true);
		try {
			const input = { name: name.trim(), url: url.trim(), topics: selected, isActive };
			if (webhook) {
				await updateWebhook(webhook.id, input);
				await onSaved(null);
			} else {
				await onSaved((await createWebhook(input)).secret);
			}
		} catch (cause) {
			setFormMessage(cause instanceof Error ? cause.message : t('common:error.failed'));
		} finally {
			setBusy(false);
		}
	};

	return (
		<FormDialog open onOpenChange={(next) => !next && onClose()} title={webhook ? t('integrations:webhooks.edit') : t('integrations:webhooks.new')} className='sm:max-w-2xl'>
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
					<FormField id='webhook-name' label={t('integrations:webhooks.name')} required error={errors.name}>
						<Input id='webhook-name' maxLength={100} value={name} aria-invalid={!!errors.name} onChange={(event) => setName(event.target.value)} />
					</FormField>
					<FormField id='webhook-url' label={t('integrations:webhooks.url')} required description={t('integrations:webhooks.urlHint')} error={errors.url}>
						<Input id='webhook-url' type='url' inputMode='url' maxLength={2000} value={url} aria-invalid={!!errors.url} onChange={(event) => setUrl(event.target.value)} />
					</FormField>
					<FormField id='webhook-topics' label={t('integrations:webhooks.topics')} required description={t('integrations:webhooks.topicsHint')} error={errors.topics}>
						<div id='webhook-topics' className='flex max-h-64 flex-col gap-3 overflow-y-auto rounded-md border p-3'>
							{groups.map(([group, list]) => (
								<div key={group}>
									<div className='mb-1 text-xs font-medium text-muted-foreground'>{t(`integrations:topicGroup.${group}`)}</div>
									<div className='grid gap-1 sm:grid-cols-2'>
										{list.map((topic) => (
											<label key={topic} className='flex items-center gap-2 text-sm'>
												<Checkbox
													checked={selected.includes(topic)}
													onCheckedChange={(on) => setSelected((current) => (on === true ? [...current, topic] : current.filter((item) => item !== topic)))}
												/>
												{t(`integrations:topic.${topic}`)}
											</label>
										))}
									</div>
								</div>
							))}
						</div>
					</FormField>
					<label className='flex items-center gap-2 text-sm'>
						<Switch checked={isActive} onCheckedChange={setIsActive} />
						{t('integrations:webhooks.activeLabel')}
					</label>
				</FieldGroup>
				<DialogFooter>
					<Button type='button' variant='outline' onClick={onClose}>
						{t('common:action.cancel')}
					</Button>
					<Button type='submit' disabled={busy}>
						{t('common:action.save')}
					</Button>
				</DialogFooter>
			</form>
		</FormDialog>
	);
}

function DeliveriesCard() {
	const { t, i18n } = useTranslation(['integrations', 'common']);
	const queryClient = useQueryClient();
	const list = useListState('integrations.deliveries', { limit: 20 });
	const webhookId = (list.filters.webhookId as string | undefined) ?? undefined;
	const topic = (list.filters.topic as TEventTopic | undefined) ?? undefined;
	const status = (list.filters.status as TDeliveryStatus | undefined) ?? undefined;
	const { data, isPending, isError, error } = useQuery(deliveriesQueryOptions({ page: list.page, limit: list.limit, webhookId, topic, status }));
	const hooks = useQuery(webhooksQueryOptions({ page: 1, limit: 100 }));
	const [payload, setPayload] = useState<TDelivery | null>(null);
	const [busy, setBusy] = useState<string | null>(null);

	const columns = useMemo<ColumnDef<DataTableFeatures, TDelivery, CellData>[]>(() => {
		const resend = async (delivery: TDelivery) => {
			setBusy(delivery.id);
			try {
				await resendDelivery(delivery.id);
				await queryClient.invalidateQueries({ queryKey: ['automation', 'deliveries'] });
				toast.success(t('integrations:deliveries.resent'));
			} catch (cause) {
				toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
			} finally {
				setBusy(null);
			}
		};
		return [
			{
				id: 'at',
				header: t('integrations:deliveries.at'),
				meta: { cellClassName: 'whitespace-nowrap text-xs' },
				cell: ({ row }) => formatDateTime(row.original.occurredAt, i18n.language),
			},
			{ id: 'topic', header: t('integrations:deliveries.topic'), meta: { cellClassName: 'text-sm whitespace-normal' }, cell: ({ row }) => t(`integrations:topic.${row.original.topic}`) },
			{
				id: 'record',
				header: t('integrations:deliveries.record'),
				meta: { cellClassName: 'text-sm whitespace-nowrap' },
				cell: ({ row }) => {
					const label = String(row.original.payload.code ?? row.original.payload.reference ?? '—');
					const href = recordHref(row.original.aggregateType, row.original.aggregateId);
					return href ? (
						<a href={href} className='font-medium hover:underline'>
							{label}
						</a>
					) : (
						label
					);
				},
			},
			{ id: 'webhook', header: t('integrations:deliveries.webhook'), meta: { cellClassName: 'text-sm whitespace-normal' }, cell: ({ row }) => row.original.webhookName },
			{
				id: 'status',
				header: t('integrations:deliveries.status'),
				cell: ({ row }) => (
					<>
						<Badge variant={DELIVERY_STATUS_VARIANT[row.original.status]}>{t(`integrations:deliveries.state.${row.original.status}`)}</Badge>
						<div className='text-xs whitespace-nowrap text-muted-foreground tabular-nums'>
							{t('integrations:deliveries.attemptsShort', { count: row.original.attempts })}
							{row.original.responseStatus ? ` · HTTP ${row.original.responseStatus}` : ''}
						</div>
						{row.original.errorMessage && <div title={row.original.errorMessage} className='max-w-48 truncate text-xs text-muted-foreground'>{row.original.errorMessage}</div>}
					</>
				),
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
							{ key: 'payload', label: t('integrations:deliveries.viewPayload'), icon: Eye, onSelect: () => setPayload(row.original) },
							{ key: 'resend', label: t('integrations:deliveries.resend'), icon: Send, onSelect: () => void resend(row.original) },
						]}
					/>
				),
			},
		];
	}, [t, i18n.language, busy, queryClient]);

	const filter = (key: string, value: string | null) => list.setFilters({ ...list.filters, [key]: value === null || value === 'all' ? undefined : value });

	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('integrations:deliveries.title')}</CardTitle>
				<CardDescription>{t('integrations:deliveries.description')}</CardDescription>
				<CardAction>
					<Button size='sm' variant='outline' onClick={() => void queryClient.invalidateQueries({ queryKey: ['automation', 'deliveries'] })}>
						<RotateCw data-icon='inline-start' />
						{t('integrations:deliveries.refresh')}
					</Button>
				</CardAction>
			</CardHeader>
			<CardContent className='flex flex-col gap-3'>
				<div className='flex flex-wrap gap-2'>
					<Select value={webhookId ?? 'all'} onValueChange={(value: string | null) => filter('webhookId', value)}>
						<SelectTrigger aria-label={t('integrations:deliveries.webhook')} className='w-48'>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value='all'>{t('integrations:deliveries.allWebhooks')}</SelectItem>
							{(hooks.data?.data ?? []).map((hook) => (
								<SelectItem key={hook.id} value={hook.id}>
									{hook.name}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
					<Select value={topic ?? 'all'} onValueChange={(value: string | null) => filter('topic', value)}>
						<SelectTrigger aria-label={t('integrations:deliveries.topic')} className='w-52'>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value='all'>{t('integrations:deliveries.allTopics')}</SelectItem>
							{EVENT_TOPICS.map((value) => (
								<SelectItem key={value} value={value}>
									{t(`integrations:topic.${value}`)}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
					<Select value={status ?? 'all'} onValueChange={(value: string | null) => filter('status', value)}>
						<SelectTrigger aria-label={t('integrations:deliveries.status')} className='w-40'>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value='all'>{t('integrations:deliveries.allStatuses')}</SelectItem>
							{DELIVERY_STATUSES.map((value) => (
								<SelectItem key={value} value={value}>
									{t(`integrations:deliveries.state.${value}`)}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
				{isError ? (
					<ErrorState error={error} size='sm' />
				) : !isPending && data.data.length === 0 ? (
					<EmptyState icon={Send} title={t('integrations:deliveries.empty')} size='sm' />
				) : (
					<>
						<DataTable columns={columns} data={data?.data ?? []} getRowId={(row) => row.id} loading={isPending} />
						{data && data.meta.totalPages > 1 && <PaginationControls meta={data.meta} onPageChange={list.setPage} />}
					</>
				)}
			</CardContent>
			{payload && (
				<FormDialog open onOpenChange={(next) => !next && setPayload(null)} title={t('integrations:deliveries.payloadTitle', { topic: t(`integrations:topic.${payload.topic}`) })} className='sm:max-w-2xl'>
					<pre className='max-h-[60vh] overflow-auto rounded-md border bg-muted p-3 font-mono text-xs'>{JSON.stringify(payload.payload, null, 2)}</pre>
				</FormDialog>
			)}
		</Card>
	);
}

function CustomerEmailsCard() {
	const { t } = useTranslation(['integrations', 'common']);
	const queryClient = useQueryClient();
	const { data, isPending, isError, error } = useQuery(customerEmailSwitchesQueryOptions());
	const [busy, setBusy] = useState(false);

	const toggle = async (topic: (typeof CUSTOMER_EMAIL_TOPICS)[number], on: boolean) => {
		setBusy(true);
		try {
			await updateCustomerEmailSwitches({ [topic]: on });
			await queryClient.invalidateQueries({ queryKey: ['automation', 'customer-emails'] });
			toast.success(on ? t('integrations:customerEmails.turnedOn') : t('integrations:customerEmails.turnedOff'));
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
		} finally {
			setBusy(false);
		}
	};

	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('integrations:customerEmails.title')}</CardTitle>
				<CardDescription>{t('integrations:customerEmails.description')}</CardDescription>
			</CardHeader>
			<CardContent className='flex flex-col gap-3'>
				{isError ? (
					<ErrorState error={error} size='sm' />
				) : isPending ? null : (
					CUSTOMER_EMAIL_TOPICS.map((topic) => (
						<label key={topic} className='flex items-center justify-between gap-4 rounded-md border p-3 text-sm'>
							<span>
								<span className='font-medium'>{t(`integrations:topic.${topic}`)}</span>
								<span className='block text-xs text-muted-foreground'>{t(`integrations:customerEmails.hint.${topic}`)}</span>
							</span>
							<Switch checked={data[topic]} disabled={busy} onCheckedChange={(on) => void toggle(topic, on)} />
						</label>
					))
				)}
			</CardContent>
		</Card>
	);
}
