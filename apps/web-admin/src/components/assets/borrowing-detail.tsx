import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { formatDate, formatDateTime } from '@/lib/format';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from '@ims-erp/ui/components/card';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@ims-erp/ui/components/field';
import { NativeSelect, NativeSelectOption } from '@ims-erp/ui/components/native-select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { useConfirm } from '@/components/confirm-dialog';
import { useActiveOrganizationId } from '@/lib/use-active-organization';
import { useCallerOrgRoles } from '@/lib/use-caller-org-roles';
import {
	borrowingQueryOptions,
	borrowingStatusOf,
	closeBorrowing,
	extendBorrowing,
	extendBorrowingRequest,
	markBorrowingItemLost,
	returnBorrowing,
	transitionBorrowing,
	type TBorrowingAction,
	type TBorrowingItem,
	type TBorrowingNames,
	type TBorrowingStatus,
	type TReturnCondition,
	RETURN_CONDITIONS,
} from '@/lib/borrowing-api';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { CircleAlert, Undo2 } from 'lucide-react';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';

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

/**
 * One borrowing with its units, its timeline, and the actions its status allows.
 *
 * @remarks
 * The page is keyed by the **request id**; once the request is issued the view
 * carries the issue document as `borrowing`, and the actions that belong to it
 * (return, extend, mark lost, close) address `borrowing.id`.
 *
 * **The timeline is the point of this page.** Every `issued`, `returned`, and
 * `marked_lost` entry shows the `movementId` it wrote, because that link is
 * what distinguishes a real custody change from a claimed one — the backend's
 * CHECK constraint makes the link mandatory, so a rendered entry without a
 * movement id is either an automated `marked_late`, a request-half event, or a
 * bug.
 *
 * **Redaction is rendered, not assumed.** When the server withholds the guest
 * identity fields it says so with `guestIdentityRedacted`, and the page shows a
 * marker explaining why rather than a blank row that looks like missing data.
 */
export function BorrowingDetail({ borrowingId }: { borrowingId: string }) {
	const { t, i18n } = useTranslation(['assets', 'common']);
	const queryClient = useQueryClient();
	const { data, isPending, isError, error } = useQuery(
		borrowingQueryOptions(borrowingId),
	);

	const invalidate = () => {
		void queryClient.invalidateQueries({ queryKey: ['assets'] });
	};

	const transition = useMutation({
		mutationFn: (action: TBorrowingAction) =>
			transitionBorrowing(borrowingId, action),
		onSuccess: (_data, action) => {
			// Each key is spelled out rather than looked up, so the compiler and
			// the dead-key scan see exactly which translations are used.
			if (action === 'submit') {
				toast.success(t('assets:borrowingActions.submitted'));
			}
			invalidate();
		},
		onError: (mutationError) => toast.error(mutationError.message),
	});

	const close = useMutation({
		mutationFn: (issuedBorrowingId: string) =>
			closeBorrowing(issuedBorrowingId),
		onSuccess: () => {
			toast.success(t('assets:borrowingActions.closed'));
			invalidate();
		},
		onError: (mutationError) => toast.error(mutationError.message),
	});

	const extend = useMutation({
		mutationFn: ({
			issuedBorrowingId,
			dueAt,
		}: {
			/** `null` extends the not-yet-issued request instead. */
			issuedBorrowingId: string | null;
			dueAt: string;
		}) =>
			issuedBorrowingId
				? extendBorrowing(issuedBorrowingId, dueAt)
				: extendBorrowingRequest(borrowingId, dueAt),
		onSuccess: () => {
			toast.success(t('assets:borrowingActions.extended'));
			invalidate();
		},
		onError: (mutationError) => toast.error(mutationError.message),
	});

	const returnItems = useMutation({
		mutationFn: ({
			issuedBorrowingId,
			borrowingItemId,
			condition,
			note,
		}: {
			issuedBorrowingId: string;
			borrowingItemId?: string;
			/** OD7 (PH-PINJAM): as checked on return, no longer always "good". */
			condition: TReturnCondition;
			note: string | null;
		}) =>
			returnBorrowing(issuedBorrowingId, {
				...(borrowingItemId ? { borrowingItemId } : {}),
				condition,
				note,
			}),
		onSuccess: () => {
			toast.success(t('assets:borrowingActions.returned'));
			setReturning(null);
			invalidate();
		},
		onError: (mutationError) => toast.error(mutationError.message),
	});
	/** The return being filled in: one unit, or every open unit when `borrowingItemId` is absent. */
	const [returning, setReturning] = useState<{ borrowingItemId?: string } | null>(null);
	const confirm = useConfirm();
	// C13 (PH-PINJAM): only the owner hands over a request that is not approved yet.
	const organizationId = useActiveOrganizationId();
	const { callerRoles } = useCallerOrgRoles(organizationId);
	const isOwner = callerRoles.includes('owner');

	const markLost = useMutation({
		mutationFn: ({
			issuedBorrowingId,
			borrowingItemId,
		}: {
			issuedBorrowingId: string;
			borrowingItemId: string;
		}) => markBorrowingItemLost(issuedBorrowingId, { borrowingItemId }),
		onSuccess: () => {
			toast.success(t('assets:borrowingActions.lost'));
			invalidate();
		},
		onError: (mutationError) => toast.error(mutationError.message),
	});

	if (isPending) {
		return <PageSkeleton />;
	}

	if (isError) {
		return <ErrorState error={error} bordered />;
	}

	if (!data) {
		return <EmptyState title={t('assets:borrowings.notFound')} bordered />;
	}

	const { borrowing, items, events } = data;
	const status = borrowingStatusOf(data);
	const dueAt = borrowing?.dueAt ?? data.dueAt;
	const openItems = items.filter(
		(item) =>
			item.issuedAt !== null &&
			item.returnedAt === null &&
			item.markedLostAt === null,
	);
	const busy =
		transition.isPending ||
		close.isPending ||
		returnItems.isPending ||
		markLost.isPending ||
		extend.isPending;

	/**
	 * Prompts for a new due date and requests the extension.
	 *
	 * @remarks
	 * A `prompt` rather than a date input keeps the detail page's action bar
	 * uniform: extension is a rare action and does not deserve permanent form
	 * furniture. The value is converted to ISO at the boundary, and a cancelled
	 * prompt sends nothing.
	 */
	function promptExtend() {
		const input = window.prompt(t('assets:borrowingForm.dueAt'));
		if (!input) return;
		const parsed = new Date(input);
		if (Number.isNaN(parsed.getTime())) return;
		extend.mutate({
			issuedBorrowingId: borrowing?.id ?? null,
			dueAt: parsed.toISOString(),
		});
	}

	return (
		<div className='space-y-4'>
			<div className='flex flex-wrap items-start justify-between gap-3'>
				<div>
					<div className='flex items-center gap-2'>
						<h2 className='font-mono text-lg font-semibold'>
							{borrowing?.code ?? data.code}
						</h2>
						<Badge variant={STATUS_VARIANT[status]}>
							{t(
								`assets:borrowingStatus.${status}` as 'assets:borrowingStatus.requested',
							)}
						</Badge>
						{/* FU13: still out after the due date. */}
						{(status === 'issued' || status === 'partially_returned') && new Date(dueAt).getTime() < Date.now() ? (
							<Badge variant='destructive' title={t('assets:borrowings.overdueHint')}>
								{t('assets:borrowings.late')}
							</Badge>
						) : null}
					</div>
					<p className='text-sm text-muted-foreground'>
						{t('assets:borrowings.dueAt')}:{' '}
						{formatDate(dueAt, i18n.language)}
					</p>
				</div>
				<div className='flex flex-wrap gap-2'>
					{status === 'draft' ? (
						<Button
							size='sm'
							disabled={busy}
							onClick={() => transition.mutate('submit')}
						>
							{t('assets:borrowingActions.submit')}
						</Button>
					) : null}
					{status === 'requested' ? (
						<>
							<Button
								size='sm'
								disabled={busy}
								onClick={() => transition.mutate('approve')}
							>
								{t('assets:borrowingActions.approve')}
							</Button>
							<Button
								size='sm'
								variant='ghost'
								disabled={busy}
								onClick={() => transition.mutate('reject')}
							>
								{t('assets:borrowingActions.reject')}
							</Button>
						</>
					) : null}
					{/* C13: hand over an approved request; only the owner skips approval. */}
					{status === 'approved' || (status === 'requested' && isOwner) ? (
						<Button
							size='sm'
							disabled={busy}
							onClick={() => transition.mutate('issue')}
						>
							{t('assets:borrowingActions.issue')}
						</Button>
					) : null}
					{borrowing && openItems.length > 1 ? (
						<Button
							size='sm'
							disabled={busy}
							onClick={() => setReturning({})}
						>
							{t('assets:borrowingActions.returnAll')}
						</Button>
					) : null}
					{status === 'issued' ||
					status === 'partially_returned' ||
					status === 'approved' ? (
						<Button
							size='sm'
							variant='secondary'
							disabled={busy}
							onClick={promptExtend}
						>
							{t('assets:borrowingActions.extend')}
						</Button>
					) : null}
					{borrowing && status === 'returned' ? (
						<Button
							size='sm'
							disabled={busy}
							onClick={() => close.mutate(borrowing.id)}
						>
							{t('assets:borrowingActions.close')}
						</Button>
					) : null}
					{status === 'requested' || status === 'approved' ? (
						<Button
							size='sm'
							variant='ghost'
							disabled={busy}
							onClick={() => transition.mutate('cancel')}
						>
							{t('assets:borrowingActions.cancel')}
						</Button>
					) : null}
				</div>
			</div>

			{status === 'requested' ? (
				// RF-28–RF-34 (M06-2, K1): who may approve, before the click is refused.
				<p className='text-sm text-muted-foreground'>
					{t('assets:borrowings.approvalHint')} {t('assets:borrowings.issueAfterApproval')}
				</p>
			) : null}

			<BorrowerCard borrowing={data} names={data.names} />

			<Card>
				<CardHeader>
					<CardTitle>
						{t('assets:borrowings.lines')}
					</CardTitle>
					<p className='text-sm text-muted-foreground'>
						{t('assets:borrowings.linesDescription')}
					</p>
				</CardHeader>
				<CardContent>
					<ItemsTable
						items={items}
						names={data.names}
						busy={busy}
						canAct={borrowing !== null}
						onReturn={(item) => setReturning({ borrowingItemId: item.id })}
						onMarkLost={async (item) => {
							if (!borrowing) return;
							// OD7: a lost unit cannot be undone here, so ask first.
							const unit = data.names.units[item.itemId];
							const ok = await confirm({
								title: t('assets:borrowings.markLostConfirmTitle'),
								description: t('assets:borrowings.markLostConfirm', { unit: unit ? `${unit.code} · ${unit.name}` : '' }),
								confirmLabel: t('assets:borrowingActions.markLost'),
								destructive: true,
							});
							if (ok) markLost.mutate({ issuedBorrowingId: borrowing.id, borrowingItemId: item.id });
						}}
					/>
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle>
						{t('assets:borrowings.timeline')}
					</CardTitle>
					<p className='text-sm text-muted-foreground'>
						{t('assets:borrowings.timelineDescription')}
					</p>
				</CardHeader>
				<CardContent>
					{events.length === 0 ? (
						<p className='text-sm text-muted-foreground'>
							{t('assets:borrowings.noEvents')}
						</p>
					) : (
						<ol className='space-y-3'>
							{events.map((event) => (
								<li key={event.id} className='flex flex-wrap items-baseline gap-2'>
									<span className='text-xs text-muted-foreground'>
										{formatDateTime(event.occurredAt, i18n.language)}
									</span>
									<Badge variant={event.movementId ? 'default' : 'outline'}>
										{t(
											`assets:borrowingEvent.${event.eventType}` as 'assets:borrowingEvent.issued',
										)}
									</Badge>
									{/* OD4: who did it, by name (the movement id is internal). */}
									{event.actorUserId === null ? (
										<Badge variant='secondary'>
											{t('assets:borrowings.auto')}
										</Badge>
									) : (
										<span className='text-xs text-muted-foreground'>
											{data.names.people[event.actorUserId] ?? t('assets:borrowings.unknownPerson')}
										</span>
									)}
									{event.note ? (
										<span className='text-xs text-muted-foreground'>
											{event.eventType === 'due_date_extended'
												? extendNote(event.note, t, i18n.language)
												: event.note}
										</span>
									) : null}
								</li>
							))}
						</ol>
					)}
				</CardContent>
			</Card>

			{borrowing ? (
				<ReturnDialog
					open={returning !== null}
					busy={returnItems.isPending}
					unitLabel={(() => {
						const item = returning?.borrowingItemId ? items.find((row) => row.id === returning.borrowingItemId) : undefined;
						const unit = item ? data.names.units[item.itemId] : undefined;
						return unit ? `${unit.code} · ${unit.name}` : null;
					})()}
					onOpenChange={(open) => {
						if (!open) setReturning(null);
					}}
					onSubmit={(condition, note) =>
						returnItems.mutate({
							issuedBorrowingId: borrowing.id,
							...(returning?.borrowingItemId ? { borrowingItemId: returning.borrowingItemId } : {}),
							condition,
							note,
						})
					}
				/>
			) : null}
		</div>
	);
}

/**
 * ERP-0250: an extend event's note is the new due date (ISO). Older rows
 * carry "New due date: <ISO>"; both read as "Jatuh tempo baru: <date>".
 */
function extendNote(note: string, t: TFunction<['assets', 'common']>, language: string): string {
	const iso = /\d{4}-\d{2}-\d{2}T[\d:.]+Z/.exec(note)?.[0];
	if (!iso) return note;
	return t('assets:borrowings.newDueDate', { date: formatDate(iso, language) });
}

/**
 * Return of one unit or of every open unit (OD7): the condition as checked
 * (Baik / Rusak / Tidak lengkap) and an optional note, both kept on the
 * unit's history.
 */
function ReturnDialog({
	open,
	busy,
	unitLabel,
	onOpenChange,
	onSubmit,
}: {
	open: boolean;
	busy: boolean;
	/** The unit being returned; `null` returns every open unit. */
	unitLabel: string | null;
	onOpenChange: (open: boolean) => void;
	onSubmit: (condition: TReturnCondition, note: string | null) => void;
}) {
	const { t } = useTranslation(['assets', 'common']);
	const [condition, setCondition] = useState<TReturnCondition>('good');
	const [note, setNote] = useState('');
	const needsNote = condition !== 'good' && note.trim() === '';
	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (!next) {
					setCondition('good');
					setNote('');
				}
				onOpenChange(next);
			}}
		>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{t('assets:borrowingReturn.title')}</DialogTitle>
					<DialogDescription>
						{unitLabel ? t('assets:borrowingReturn.oneUnit', { unit: unitLabel }) : t('assets:borrowingReturn.allUnits')}
					</DialogDescription>
				</DialogHeader>
				<FieldGroup>
					<Field>
						<FieldLabel htmlFor='return-condition'>{t('assets:borrowings.condition')}</FieldLabel>
						<NativeSelect
							id='return-condition'
							value={condition}
							onChange={(event) => setCondition(event.target.value as TReturnCondition)}
						>
							{RETURN_CONDITIONS.map((value) => (
								<NativeSelectOption key={value} value={value}>
									{t(`assets:borrowingCondition.${value}` as 'assets:borrowingCondition.good')}
								</NativeSelectOption>
							))}
						</NativeSelect>
						<FieldDescription>{t('assets:borrowingReturn.conditionHint')}</FieldDescription>
					</Field>
					<Field>
						<FieldLabel htmlFor='return-note'>{t('assets:borrowingReturn.note')}</FieldLabel>
						<Textarea id='return-note' rows={3} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} />
						<FieldDescription>{t('assets:borrowingReturn.noteHint')}</FieldDescription>
					</Field>
				</FieldGroup>
				<DialogFooter>
					<Button variant='outline' onClick={() => onOpenChange(false)}>
						{t('common:action.cancel')}
					</Button>
					<Button disabled={busy || needsNote} onClick={() => onSubmit(condition, note.trim() === '' ? null : note.trim())}>
						{t('assets:borrowingActions.return')}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

/** The borrower block, including the guest redaction marker when present. */
function BorrowerCard({
	borrowing,
	names,
}: {
	/** OD4: the user's or customer's name instead of the id. */
	names: TBorrowingNames;
	borrowing: {
		borrowerType: string;
		borrowerUserId: string | null;
		borrowerCustomerId: string | null;
		guestName: string | null;
		guestPhone: string | null;
		guestIdType: string | null;
		guestIdNumber: string | null;
		guestAddressText: string | null;
		guestIdDocumentRef: string | null;
		guestIdentityRedacted?: boolean;
	};
}) {
	const { t } = useTranslation(['assets', 'common']);

	// The detail projection attaches the flag; the list projection does not.
	const redacted = borrowing.guestIdentityRedacted === true;

	return (
		<Card>
			<CardHeader>
				<CardTitle>
					{t('assets:borrowings.borrower')}
				</CardTitle>
			</CardHeader>
			<CardContent className='space-y-1 text-sm'>
				{borrowing.borrowerType === 'guest' ? (
					<>
						<p className='font-medium'>
							{borrowing.guestName ?? t('assets:borrowings.guest')}
						</p>
						{borrowing.guestPhone ? <p>{borrowing.guestPhone}</p> : null}
						{redacted ? (
							<div className='rounded-md border border-dashed p-2 text-xs text-muted-foreground'>
								<p className='font-medium'>
									{t('assets:borrowings.redacted')}
								</p>
								<p>{t('assets:borrowings.redactedHint')}</p>
							</div>
						) : (
							<>
								{borrowing.guestIdType && borrowing.guestIdNumber ? (
									<p className='font-mono text-xs'>
										{borrowing.guestIdType.toUpperCase()} {borrowing.guestIdNumber}
									</p>
								) : null}
								{borrowing.guestAddressText ? (
									<p className='text-xs text-muted-foreground'>
										{borrowing.guestAddressText}
									</p>
								) : null}
								{borrowing.guestIdDocumentRef ? (
									<p className='text-xs text-muted-foreground'>
										{borrowing.guestIdDocumentRef}
									</p>
								) : null}
							</>
						)}
					</>
				) : (
					<p className='font-medium'>
						{borrowing.borrowerType === 'user'
							? ((borrowing.borrowerUserId ? names.people[borrowing.borrowerUserId] : null) ?? t('assets:borrowings.unknownPerson'))
							: (names.customer ?? t('assets:borrowings.unknownPerson'))}
					</p>
				)}
			</CardContent>
		</Card>
	);
}

/** The borrowed units plus the per-item actions each one allows. */
function ItemsTable({
	items,
	names,
	busy,
	canAct,
	onReturn,
	onMarkLost,
}: {
	items: TBorrowingItem[];
	/** OD4: unit and warehouse names instead of ids. */
	names: TBorrowingNames;
	busy: boolean;
	/** `false` before issue: there is no borrowing to return against. */
	canAct: boolean;
	onReturn: (item: TBorrowingItem) => void;
	onMarkLost: (item: TBorrowingItem) => void;
}) {
	const { t, i18n } = useTranslation(['assets', 'common']);

	const columns = useMemo<
		ColumnDef<DataTableFeatures, TBorrowingItem, CellData>[]
	>(
		() => [
			{
				id: 'serial',
				header: t('assets:borrowings.serial'),
				meta: { cellClassName: 'text-xs' },
				cell: ({ row }) => {
					const unit = names.units[row.original.itemId];
					return (
					<>
						{unit ? (
							<span>
								<span className='font-mono'>{unit.code}</span> · {unit.name}
								{unit.serialNumber ? <span className='text-muted-foreground'> · {unit.serialNumber}</span> : null}
							</span>
						) : (
							t('assets:borrowings.unknownUnit')
						)}
						{row.original.markedLateAt ? (
							<Badge variant='destructive' className='ml-2'>
								{t('assets:borrowings.late')}
							</Badge>
						) : null}
						{row.original.markedLostAt ? (
							<Badge variant='destructive' className='ml-2'>
								{t('assets:borrowings.lost')}
							</Badge>
						) : null}
					</>
					);
				},
			},
			{
				id: 'origin',
				header: t('assets:borrowings.origin'),
				meta: { cellClassName: 'text-xs text-muted-foreground' },
				cell: ({ row }) =>
					row.original.originWarehouseId ? (names.warehouses[row.original.originWarehouseId] ?? '—') : '—',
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
				id: 'returnedAt',
				header: t('assets:borrowings.returnedAt'),
				meta: { cellClassName: 'text-xs' },
				cell: ({ row }) =>
					row.original.returnedAt
						? formatDate(row.original.returnedAt, i18n.language)
						: '—',
			},
			{
				id: 'condition',
				header: t('assets:borrowings.condition'),
				meta: { cellClassName: 'text-xs text-muted-foreground' },
				cell: ({ row }) =>
					row.original.returnedCondition
						? t(
								`assets:borrowingCondition.${row.original.returnedCondition}` as 'assets:borrowingCondition.good',
							)
						: '—',
			},
			{
				id: 'actions',
				header: t('common:action.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => {
					const item = row.original;
					// An item is "open" only once issued and while neither returned nor lost.
					const open =
						item.issuedAt !== null &&
						item.returnedAt === null &&
						item.markedLostAt === null;
					return (
						<RowActions
							label={t('assets:borrowings.actions')}
							disabled={busy}
							actions={[
								{
									key: 'return',
									label: t('assets:borrowingActions.return'),
									icon: Undo2,
									hidden: !(open && canAct),
									onSelect: () => onReturn(item),
								},
								{
									key: 'lost',
									label: t('assets:borrowingActions.markLost'),
									icon: CircleAlert,
									destructive: true,
									hidden: !(open && canAct),
									onSelect: () => onMarkLost(item),
								},
							]}
						/>
					);
				},
			},
		],
		[busy, canAct, i18n.language, names, onMarkLost, onReturn, t],
	);

	return <DataTable columns={columns} data={items} getRowId={(row) => row.id} />;
}
