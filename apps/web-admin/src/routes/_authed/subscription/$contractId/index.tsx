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
import { Field, FieldDescription, FieldGroup } from '@ims-erp/ui/components/field';
import { FieldLabel } from '@/components/form/field-label';
import { Input } from '@ims-erp/ui/components/input';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { Activity, Ban, Copy, KeyRound, Plus } from 'lucide-react';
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

/** `/subscription/$contractId` — one license contract, its keys and actions. */
export const Route = createFileRoute('/_authed/subscription/$contractId/')({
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
	const { contractId } = Route.useParams();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const canCreate = usePermission('license.create');
	const canActivate = usePermission('license.activate');
	const canRevoke = usePermission('license.revoke');
	const canExtend = usePermission('license.extend');
	const canQuote = usePermission('quotation.create');
	const { data, isPending, isError, error } = useQuery(contractQueryOptions(contractId));
	const [dialog, setDialog] = useState<TDialog>(null);
	const [quoteOpen, setQuoteOpen] = useState(false);
	const [reason, setReason] = useState('');
	const [keyValue, setKeyValue] = useState('');
	const [maxActivations, setMaxActivations] = useState('1');
	const [expiresOn, setExpiresOn] = useState('');
	const [keyNotes, setKeyNotes] = useState('');
	const [busy, setBusy] = useState(false);
	const confirm = useConfirm();

	if (isPending) return <PageSkeleton />;
	if (isError) {
		return (
			<div className='flex flex-col gap-6'>
				<ErrorState error={error} bordered />
				<Link to='/subscription' className='text-sm hover:underline'>
					{t('licensing:contracts.back')}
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
	const openDialog = (next: TDialog) => {
		setReason('');
		setKeyValue('');
		setMaxActivations('1');
		setExpiresOn('');
		setKeyNotes('');
		setDialog(next);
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
			void navigate({ to: '/subscription/$contractId', params: { contractId: created.id } });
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
			<Link to='/subscription' className='text-sm text-muted-foreground hover:underline'>
				{t('licensing:contracts.back')}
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
					{data.status === 'draft' && canCreate && (
						<Button
							variant='outline'
							render={<Link to='/subscription/$contractId/edit' params={{ contractId }} />}
							nativeButton={false}
						>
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
							<Link to='/subscription/$contractId' params={{ contractId: data.renewedFrom.id }} className='hover:underline'>
								{data.renewedFrom.code}
							</Link>
						)}
					</Detail>
					<Detail label={t('licensing:detail.renewal')}>
						{data.renewal && (
							<Link to='/subscription/$contractId' params={{ contractId: data.renewal.id }} className='hover:underline'>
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
						<EventTable events={data.events} showContract={false} />
					)}
				</CardContent>
			</Card>

			<Dialog open={dialog !== null} onOpenChange={(next) => !next && setDialog(null)}>
				<DialogContent>
					<form
						onSubmit={(event) => {
							event.preventDefault();
							if (dialog?.kind === 'suspend') {
								void run(() => suspendContract(contractId, reason.trim()), t('licensing:done.suspended'));
							} else if (dialog?.kind === 'terminate') {
								void run(() => terminateContract(contractId, reason.trim()), t('licensing:done.terminated'));
							} else if (dialog?.kind === 'revoke') {
								void run(() => revokeLicenseKey(contractId, dialog.keyId, reason.trim()), t('licensing:done.keyRevoked'));
							} else if (dialog?.kind === 'key') {
								void run(
									() =>
										addLicenseKey(contractId, {
											licenseKey: keyValue.trim() || null,
											maxActivations: Number(maxActivations) || 1,
											expiresOn: expiresOn || null,
											notes: keyNotes.trim() || null,
										}),
									t('licensing:done.keyAdded'),
								);
							}
						}}
					>
						<DialogHeader>
							<DialogTitle>
								{dialog?.kind === 'suspend'
									? t('licensing:reason.suspendTitle')
									: dialog?.kind === 'terminate'
									? t('licensing:reason.terminateTitle')
									: dialog?.kind === 'revoke'
										? t('licensing:reason.revokeTitle')
										: t('licensing:action.addKey')}
							</DialogTitle>
						</DialogHeader>
						<FieldGroup className='py-4'>
							{dialog?.kind === 'key' ? (
								<>
									<Field>
										<FieldLabel htmlFor='key-value'>{t('licensing:keys.key')}</FieldLabel>
										<Input
											id='key-value'
											required={!own}
											maxLength={500}
											autoComplete='off'
											className='font-mono'
											value={keyValue}
											onChange={(event) => setKeyValue(event.target.value)}
										/>
										<FieldDescription>{own ? t('licensing:keys.keyHintOwn') : t('licensing:keys.keyHintVendor')}</FieldDescription>
									</Field>
									<Field>
										<FieldLabel htmlFor='key-max'>{t('licensing:keys.maxActivations')}</FieldLabel>
										<Input
											id='key-max'
											type='number'
											min='1'
											max='100000'
											step='1'
											inputMode='numeric'
											required
											value={maxActivations}
											onChange={(event) => setMaxActivations(event.target.value)}
										/>
									</Field>
									<Field>
										<FieldLabel htmlFor='key-expires' optional>{t('licensing:keys.expiresOn')}</FieldLabel>
										<DatePicker id='key-expires' value={expiresOn} onChange={setExpiresOn} />
										<FieldDescription>{t('licensing:keys.expiresHint')}</FieldDescription>
									</Field>
									<Field>
										<FieldLabel htmlFor='key-notes' optional>{t('licensing:field.notes')}</FieldLabel>
										<Input id='key-notes' maxLength={1000} value={keyNotes} onChange={(event) => setKeyNotes(event.target.value)} />
									</Field>
								</>
							) : (
								<Field>
									<FieldLabel htmlFor='reason'>{t('licensing:reason.label')}</FieldLabel>
									<Textarea id='reason' required maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} />
								</Field>
							)}
						</FieldGroup>
						<DialogFooter>
							<Button type='button' variant='outline' onClick={() => setDialog(null)}>
								{t('common:action.cancel')}
							</Button>
							<Button
								type='submit'
								variant={dialog?.kind === 'key' ? 'default' : 'destructive'}
								disabled={busy || (dialog?.kind === 'key' ? !own && !keyValue.trim() : !reason.trim())}
							>
								{dialog?.kind === 'suspend'
									? t('licensing:action.suspend')
									: dialog?.kind === 'terminate'
									? t('licensing:action.terminate')
									: dialog?.kind === 'revoke'
										? t('licensing:action.revoke')
										: t('licensing:action.addKey')}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
			<QuotationCreateDialog
				open={quoteOpen}
				onOpenChange={setQuoteOpen}
				customerId={data.customerId ?? undefined}
			/>
		</div>
	);
}
