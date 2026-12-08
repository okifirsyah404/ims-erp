import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CellData, ColumnDef } from '@tanstack/react-table';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { FieldGroup } from '@ims-erp/ui/components/field';
import { RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { acceptOrFocus, causeMessage, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';
import { ReasonDialog } from '@/components/procurement/reason-dialog';
import { Input } from '@ims-erp/ui/components/input';
import { Activity, Ban, Copy, KeyRound, Pencil, Plus } from 'lucide-react';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { useConfirm } from '@/components/confirm-dialog';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';
import { ContractBadges } from '@/components/licensing/contract-badges';
import { EventTable } from '@/components/licensing/event-table';
import { toast } from '@/components/toast';
import { formatBusinessDate, formatDateTime, formatIdr } from '@/lib/format';
import {
	activateContract,
	addLicenseKey,
	contractQueryOptions,
	reactivateContract,
	releaseSeat,
	renewContract,
	revokeLicenseKey,
	suspendContract,
	terminateContract,
	type TLicenseKey,
} from '@/lib/license-api';
import { usePermission } from '@/lib/use-permission';
import { QuotationCreateDialog } from '@/components/sales/quotation-form';
import { ContractEditDialog } from '@/components/licensing/contract-form';
import { projectQueryOptions } from '@/lib/project-api';

/**
 * `/projects/$projectId/licenses/$contractId` — one license contract of a
 * project: its terms, keys with their activations, and its event log
 * (WA-3-1). Editing a draft is a dialog; there is no contract list outside
 * the project and the customer history.
 */
export const Route = createFileRoute('/_authed/projects/$projectId/licenses/$contractId/')({
	component: ContractDetailPage,
});

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
	return (
		<div>
			<div className='text-muted-foreground'>{label}</div>
			<div className='whitespace-pre-line'>{children || '—'}</div>
		</div>
	);
}

type TDialog = { kind: 'terminate' } | { kind: 'suspend' } | { kind: 'revoke'; keyId: string } | { kind: 'key' } | null;

function ContractDetailPage() {
	const { t, i18n } = useTranslation(['licensing', 'common']);
	const { projectId, contractId } = Route.useParams();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const canCreate = usePermission('license.create');
	const canActivate = usePermission('license.activate');
	const canRevoke = usePermission('license.revoke');
	const canExtend = usePermission('license.extend');
	const canQuote = usePermission('quotation.create');
	const { data, isPending, isError, error } = useQuery(contractQueryOptions(contractId));
	// The project fixes the customer and the orders of the edit dialog.
	const project = useQuery(projectQueryOptions(projectId));
	const [dialog, setDialog] = useState<TDialog>(null);
	const [editOpen, setEditOpen] = useState(false);
	const [quoteOpen, setQuoteOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	const confirm = useConfirm();

	if (isPending) return <PageSkeleton />;
	if (isError) {
		return (
			<div className='flex flex-col gap-6'>
				<ErrorState error={error} bordered />
				<Link to='/projects/$projectId' params={{ projectId }} className='text-sm hover:underline'>
					{t('licensing:contracts.backToProject')}
				</Link>
			</div>
		);
	}

	const run = async (work: () => Promise<unknown>, done: string) => {
		setBusy(true);
		try {
			await work();
			await queryClient.invalidateQueries({ queryKey: ['licenses'] });
			toast.success(done);
			setDialog(null);
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
		} finally {
			setBusy(false);
		}
	};
	const openDialog = (next: TDialog) => setDialog(next);
	/** A dialog's request: a refusal rejects, so the dialog keeps it on screen (P7-6). */
	const act = async (work: () => Promise<unknown>, done: string) => {
		await work();
		await queryClient.invalidateQueries({ queryKey: ['licenses'] });
		toast.success(done);
		setDialog(null);
	};
	const renew = async () => {
		if (
			!(await confirm({
				title: t('licensing:renewConfirm.title', { code: data.code }),
				description: t('licensing:renewConfirm.description'),
				confirmLabel: t('licensing:action.renew'),
			}))
		)
			return;
		setBusy(true);
		try {
			const created = await renewContract(contractId);
			await queryClient.invalidateQueries({ queryKey: ['licenses'] });
			toast.success(t('licensing:done.renewed'));
			void navigate({ to: '/projects/$projectId/licenses/$contractId', params: { projectId, contractId: created.id } });
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
		} finally {
			setBusy(false);
		}
	};
	const copy = async (value: string) => {
		await navigator.clipboard.writeText(value);
		toast.success(t('licensing:done.copied'));
	};

	const own = data.applicationSource === 'own';
	const live = data.status === 'draft' || data.status === 'active' || data.status === 'suspended';
	const showRenew = data.status === 'active' && canExtend && !data.renewal;
	const anyMasked = data.keys.some((key) => key.masked);

	const keyColumns: ColumnDef<DataTableFeatures, TLicenseKey, CellData>[] = [
		{
			id: 'key',
			header: t('licensing:keys.key'),
			cell: ({ row }) => {
				const key = row.original;
				const used = key.activations.filter((seat) => seat.status === 'active').length;
				return (
					<div className='flex flex-col gap-1'>
						<code className='font-mono text-sm'>{key.licenseKey}</code>
						{key.revokeReason && <div className='text-xs text-muted-foreground'>{key.revokeReason}</div>}
						{key.activations.length > 0 && (
							<div className='mt-1'>
								<div className='mb-1 text-xs font-medium text-muted-foreground'>
									{t('licensing:seats.title', { used, max: key.maxActivations })}
								</div>
								<ul className='flex flex-col gap-1 text-sm'>
									{key.activations.map((seat) => (
										<li key={seat.id} className='flex flex-wrap items-center gap-x-3 gap-y-1'>
											<code className='font-mono text-xs'>{seat.instanceId}</code>
											{seat.deviceName && <span>{seat.deviceName}</span>}
											<span className='text-xs text-muted-foreground'>
												{t('licensing:seats.lastSeen', { at: formatDateTime(seat.lastSeenAt, i18n.language) })}
											</span>
											{seat.status === 'active' ? (
												canRevoke && (
													<RowActions
														label={t('licensing:action.release')}
														disabled={busy}
														actions={[
															{
																key: 'release',
																label: t('licensing:action.release'),
																icon: KeyRound,
																onSelect: () => void run(() => releaseSeat(contractId, seat.id), t('licensing:done.seatReleased')),
															},
														]}
													/>
												)
											) : (
												<Badge variant='outline'>{t('licensing:seats.released')}</Badge>
											)}
										</li>
									))}
								</ul>
							</div>
						)}
					</div>
				);
			},
		},
		{
			id: 'source',
			header: t('licensing:field.source'),
			cell: ({ row }) => t(`licensing:keys.source.${row.original.keySource}`),
		},
		{
			id: 'maxActivations',
			header: t('licensing:keys.maxActivations'),
			cell: ({ row }) => row.original.maxActivations,
		},
		{
			id: 'expiresOn',
			header: t('licensing:keys.expiresOn'),
			meta: { cellClassName: 'whitespace-nowrap' },
			cell: ({ row }) => formatBusinessDate(row.original.expiresOn, i18n.language),
		},
		{
			id: 'status',
			header: t('licensing:field.status'),
			cell: ({ row }) => (
				<Badge variant={row.original.status === 'active' ? 'default' : 'outline'}>
					{t(`licensing:keys.status.${row.original.status}`)}
				</Badge>
			),
		},
		{
			id: 'actions',
			header: () => t('common:action.actions'),
			meta: { align: 'right', cellClassName: 'whitespace-nowrap' },
			cell: ({ row }) => {
				const key = row.original;
				return (
					<RowActions
						label={t('common:action.actions')}
						disabled={busy}
						actions={[
							{
								key: 'copy',
								label: t('licensing:action.copy'),
								icon: Copy,
								hidden: key.masked,
								onSelect: () => void copy(key.licenseKey),
							},
							{
								key: 'revoke',
								label: t('licensing:action.revoke'),
								icon: Ban,
								destructive: true,
								hidden: key.status !== 'active' || !canRevoke,
								onSelect: () => openDialog({ kind: 'revoke', keyId: key.id }),
							},
						]}
					/>
				);
			},
		},
	];

	return (
		<div className='flex flex-col gap-6'>
			<Link to='/projects/$projectId' params={{ projectId }} className='text-sm text-muted-foreground hover:underline'>
				{t('licensing:contracts.backToProject')}
			</Link>
			<div className='flex flex-wrap items-start justify-between gap-4'>
				<div>
					<h1 className='text-2xl font-bold'>{data.code}</h1>
					<p className='text-sm text-muted-foreground'>
						{data.customerName} · {data.applicationName}
					</p>
					<div className='mt-2'>
						<ContractBadges contract={data} />
					</div>
				</div>
				<div className='flex flex-wrap items-center gap-2'>
					{data.status === 'draft' && canCreate && project.data && (
						<Button variant='outline' onClick={() => setEditOpen(true)}>
							<Pencil data-icon='inline-start' />
							{t('licensing:action.edit')}
						</Button>
					)}
					{data.status === 'draft' && canActivate && (
						<Button disabled={busy} onClick={() => void run(() => activateContract(contractId), t('licensing:done.activated'))}>
							{t('licensing:action.activate')}
						</Button>
					)}
					{data.status === 'active' && canActivate && (
						<Button variant='outline' disabled={busy} onClick={() => openDialog({ kind: 'suspend' })}>
							{t('licensing:action.suspend')}
						</Button>
					)}
					{data.status === 'suspended' && canActivate && (
						<Button disabled={busy} onClick={() => void run(() => reactivateContract(contractId), t('licensing:done.reactivated'))}>
							{t('licensing:action.reactivate')}
						</Button>
					)}
					{showRenew && (
						<Button variant='outline' disabled={busy} onClick={() => void renew()}>
							{t('licensing:action.renew')}
						</Button>
					)}
					{canQuote && (data.status === 'draft' || data.status === 'active') && (
						<Button variant='outline' onClick={() => setQuoteOpen(true)}>
							{t('licensing:action.quote')}
						</Button>
					)}
					{live && canRevoke && (
						<Button variant='destructive' disabled={busy} onClick={() => openDialog({ kind: 'terminate' })}>
							{t('licensing:action.terminate')}
						</Button>
					)}
				</div>
			</div>

			{showRenew && <p className='text-sm text-muted-foreground'>{t('licensing:detail.renewHint')}</p>}

			<Card>
				<CardHeader>
					<CardTitle>{t('licensing:detail.terms')}</CardTitle>
				</CardHeader>
				<CardContent className='grid gap-3 text-sm sm:grid-cols-3'>
					<Detail label={t('licensing:field.application')}>
						{data.applicationCode} — {data.applicationName}
						<div className='text-xs text-muted-foreground'>{t(`licensing:source.${data.applicationSource}`)}</div>
					</Detail>
					<Detail label={t('licensing:field.package')}>{data.packageName}</Detail>
					<Detail label={t('licensing:field.period')}>
						{formatBusinessDate(data.startDate, i18n.language)} –{' '}
						{data.endDate ? formatBusinessDate(data.endDate, i18n.language) : t('licensing:timing.perpetual')}
						{data.isExpired && data.daysLeft !== null && (
							<div className='text-xs text-destructive'>{t('licensing:timing.daysAgo', { count: -data.daysLeft })}</div>
						)}
						{data.keySwitchOn && (
							<div className='text-xs text-muted-foreground'>
								{t('licensing:detail.keySwitch', { date: formatBusinessDate(data.keySwitchOn, i18n.language) })}
							</div>
						)}
					</Detail>
					<Detail label={t('licensing:field.value')}>
						{formatIdr(data.contractValue)} · {t(`licensing:cycle.${data.billingCycle}`)}
					</Detail>
					<Detail label={t('licensing:field.salesOrder')}>
						{data.orderId && (
							<Link to='/sales/orders/$orderId' params={{ orderId: data.orderId }} className='hover:underline'>
								{t('licensing:detail.openOrder')}
							</Link>
						)}
					</Detail>
					<Detail label={t('licensing:detail.renewedFrom')}>
						{data.renewedFrom && (
							<Link to='/projects/$projectId/licenses/$contractId' params={{ projectId, contractId: data.renewedFrom.id }} className='hover:underline'>
								{data.renewedFrom.code}
							</Link>
						)}
					</Detail>
					<Detail label={t('licensing:detail.renewal')}>
						{data.renewal && (
							<Link to='/projects/$projectId/licenses/$contractId' params={{ projectId, contractId: data.renewal.id }} className='hover:underline'>
								{data.renewal.code} · {t(`licensing:status.${data.renewal.status}`)}
							</Link>
						)}
					</Detail>
					<Detail label={t('licensing:field.notes')}>{data.notes}</Detail>
					{data.terminationReason && <Detail label={t('licensing:detail.terminationReason')}>{data.terminationReason}</Detail>}
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle>{t('licensing:keys.title')}</CardTitle>
					{live && canCreate && (
						<CardAction>
							<Button size='sm' onClick={() => openDialog({ kind: 'key' })}>
								<Plus data-icon='inline-start' />
								{t('licensing:action.addKey')}
							</Button>
						</CardAction>
					)}
				</CardHeader>
				<CardContent className='p-0'>
					{data.keys.length === 0 ? (
						<EmptyState icon={KeyRound} title={t('licensing:keys.empty')} size='sm' />
					) : (
						<DataTable columns={keyColumns} data={data.keys} getRowId={(row) => row.id} />
					)}
					{anyMasked && <p className='px-6 py-3 text-xs text-muted-foreground'>{t('licensing:keys.masked')}</p>}
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle>{t('licensing:events.title')}</CardTitle>
				</CardHeader>
				<CardContent className='p-0'>
					{data.events.length === 0 ? (
						<EmptyState icon={Activity} title={t('licensing:events.empty')} size='sm' />
					) : (
						<EventTable events={data.events} />
					)}
				</CardContent>
			</Card>

			{(dialog?.kind === 'suspend' || dialog?.kind === 'terminate' || dialog?.kind === 'revoke') && (
				<ReasonDialog
					id='reason'
					title={
						dialog.kind === 'suspend'
							? t('licensing:reason.suspendTitle')
							: dialog.kind === 'terminate'
								? t('licensing:reason.terminateTitle')
								: t('licensing:reason.revokeTitle')
					}
					confirmLabel={
						dialog.kind === 'suspend'
							? t('licensing:action.suspend')
							: dialog.kind === 'terminate'
								? t('licensing:action.terminate')
								: t('licensing:action.revoke')
					}
					destructive
					onClose={() => setDialog(null)}
					onConfirm={(reason) =>
						dialog.kind === 'suspend'
							? act(() => suspendContract(contractId, reason), t('licensing:done.suspended'))
							: dialog.kind === 'terminate'
								? act(() => terminateContract(contractId, reason), t('licensing:done.terminated'))
								: act(() => revokeLicenseKey(contractId, dialog.keyId, reason), t('licensing:done.keyRevoked'))
					}
				/>
			)}
			{dialog?.kind === 'key' && (
				<AddKeyDialog
					own={own}
					onClose={() => setDialog(null)}
					onSave={(input) => act(() => addLicenseKey(contractId, input), t('licensing:done.keyAdded'))}
				/>
			)}
			{editOpen && project.data && (
				<ContractEditDialog
					open
					onOpenChange={setEditOpen}
					contract={data}
					project={{
						id: project.data.id,
						customerName: project.data.customerName,
						orderId: project.data.orderId,
						orderCode: project.data.orderCode,
					}}
				/>
			)}
			<QuotationCreateDialog
				open={quoteOpen}
				onOpenChange={setQuoteOpen}
				customerId={data.customerId ?? undefined}
				projectId={data.projectId ?? projectId}
			/>
		</div>
	);
}

/**
 * Add a key to a contract (U-7c, F56), P7-6 pattern: a vendor key and the
 * max activations are checked on submit (Save is never disabled for empty
 * fields), and a refused save stays on the dialog. Mounted only while open.
 */
function AddKeyDialog({
	own,
	onClose,
	onSave,
}: {
	/** Own application: an empty key is generated by the server. */
	own: boolean;
	onClose: () => void;
	onSave: (input: { licenseKey: string | null; maxActivations: number; expiresOn: string | null; notes: string | null }) => Promise<unknown>;
}) {
	const { t } = useTranslation(['licensing', 'common']);
	const [keyValue, setKeyValue] = useState('');
	const [maxActivations, setMaxActivations] = useState('1');
	const [expiresOn, setExpiresOn] = useState('');
	const [keyNotes, setKeyNotes] = useState('');
	const [errors, setErrors] = useState<TFormErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	function validate(): TFormErrors {
		const max = Number(maxActivations);
		const maxLabel = t('licensing:keys.maxActivations');
		return {
			'key-value': !own && !keyValue.trim() ? t('common:formError.required', { label: t('licensing:keys.key') }) : undefined,
			'key-max': !maxActivations.trim()
				? t('common:formError.required', { label: maxLabel })
				: !Number.isInteger(max) || max < 1
					? t('common:formError.min', { label: maxLabel, min: 1 })
					: max > 100000
						? t('common:formError.max', { label: maxLabel, max: 100000 })
						: undefined,
		};
	}

	return (
		<Dialog open onOpenChange={(next) => !next && onClose()}>
			<DialogContent>
				<form
					noValidate
					className='flex flex-col gap-4'
					onSubmit={async (event) => {
						event.preventDefault();
						setFormMessage(null);
						if (!acceptOrFocus(validate(), setErrors)) return;
						setBusy(true);
						try {
							await onSave({
								licenseKey: keyValue.trim() || null,
								maxActivations: Number(maxActivations) || 1,
								expiresOn: expiresOn || null,
								notes: keyNotes.trim() || null,
							});
						} catch (cause) {
							setFormMessage(causeMessage(cause, t('common:error.failed')));
						} finally {
							setBusy(false);
						}
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('licensing:action.addKey')}</DialogTitle>
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={summaryItems(errors)} formMessage={formMessage} />
					<FieldGroup>
						<FormField
							id='key-value'
							label={t('licensing:keys.key')}
							required={!own}
							optional={own}
							description={own ? t('licensing:keys.keyHintOwn') : t('licensing:keys.keyHintVendor')}
							error={errors['key-value']}
						>
							<Input
								id='key-value'
								maxLength={500}
								autoComplete='off'
								className='font-mono'
								aria-invalid={Boolean(errors['key-value'])}
								value={keyValue}
								onChange={(event) => setKeyValue(event.target.value)}
							/>
						</FormField>
						<FormField id='key-max' label={t('licensing:keys.maxActivations')} required error={errors['key-max']}>
							<Input
								id='key-max'
								type='number'
								min='1'
								max='100000'
								step='1'
								inputMode='numeric'
								aria-invalid={Boolean(errors['key-max'])}
								value={maxActivations}
								onChange={(event) => setMaxActivations(event.target.value)}
							/>
						</FormField>
						<FormField id='key-expires' label={t('licensing:keys.expiresOn')} optional description={t('licensing:keys.expiresHint')}>
							<DatePicker id='key-expires' value={expiresOn} onChange={setExpiresOn} />
						</FormField>
						<FormField id='key-notes' label={t('licensing:field.notes')} optional>
							<Input id='key-notes' maxLength={1000} value={keyNotes} onChange={(event) => setKeyNotes(event.target.value)} />
						</FormField>
					</FieldGroup>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={busy}>
							{busy ? t('common:action.saving') : t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
