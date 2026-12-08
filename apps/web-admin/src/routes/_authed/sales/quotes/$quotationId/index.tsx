import { useSelfApproval } from '@/lib/use-self-approval';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ErrorState } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import { Field, FieldError, FieldGroup } from '@ims-erp/ui/components/field';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { focusControl } from '@/lib/form-validation';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { CreateOrderDialog } from '@/components/sales/create-order-dialog';
import { SendDocumentCard } from '@/components/sales/send-document-card';
import { ProjectBadge, ProjectKindBadge } from '@/components/projects/project-kind';
import { toast } from '@/components/toast';
import { useConfirm } from '@/components/confirm-dialog';
import { authClient } from '@/lib/auth-client';
import { formatBusinessDate, formatDateTime, formatIdr, formatNumber } from '@/lib/format';
import { formatBps } from '@/lib/investor-api';
import {
	decideQuotation,
	markQuotationLost,
	QUOTATION_LOST_REASONS,
	QUOTATION_OPEN_STATUSES,
	QUOTATION_STATUS_VARIANT,
	quotationQueryOptions,
	quotationShareLink,
	reviseQuotation,
	sendQuotation,
	submitQuotation,
	type TQuotation,
	type TQuotationItem,
	type TQuotationSection,
	type TQuotationLostReason,
} from '@/lib/quotation-api';
import { createSalesOrder } from '@/lib/sales-order-api';
import { usePermission } from '@/lib/use-permission';

/** `/sales/quotes/$quotationId` — one SPH: lines, workflow, revisions, history. */
export const Route = createFileRoute('/_authed/sales/quotes/$quotationId/')({
	component: QuotationDetailPage,
});

function Detail({ label, value }: { label: string; value: string | null | undefined }) {
	return (
		<div>
			<div className='text-muted-foreground'>{label}</div>
			<div className='whitespace-pre-line'>{value || '—'}</div>
		</div>
	);
}

/** The quotation's lines; its own component so the column hooks run before the page's early returns. */
function QuotationItemsTable({ items, language }: { items: TQuotationItem[]; language: string }) {
	const { t } = useTranslation(['sales', 'common']);
	const columns = useMemo<ColumnDef<DataTableFeatures, TQuotationItem, CellData>[]>(
		() => [
			{
				id: 'name',
				header: t('sales:line.name'),
				cell: ({ row }) => (
					<>
						<div className='font-medium'>{row.original.name}</div>
						{row.original.specification && (
							<div className='whitespace-pre-line text-xs text-muted-foreground'>{row.original.specification}</div>
						)}
						{row.original.note && (
							<div className='text-xs'>
								<span className='text-muted-foreground'>{t('sales:line.note')}:</span> {row.original.note}
							</div>
						)}
					</>
				),
			},
			{
				id: 'quantity',
				header: t('sales:line.quantity'),
				meta: { align: 'right' },
				cell: ({ row }) => `${formatNumber(row.original.quantity, language)} ${row.original.unit}`,
			},
			{
				id: 'unitPrice',
				header: t('sales:line.unitPrice'),
				meta: { align: 'right' },
				cell: ({ row }) => formatIdr(row.original.unitPrice),
			},
			{
				id: 'discount',
				header: t('sales:line.discount'),
				meta: { align: 'right' },
				cell: ({ row }) => (row.original.discountAmount ? formatIdr(row.original.discountAmount) : '—'),
			},
			{
				id: 'lineTotal',
				header: t('sales:line.total'),
				meta: { align: 'right' },
				cell: ({ row }) => formatIdr(row.original.lineTotal),
			},
		],
		[t, language],
	);

	return <DataTable columns={columns} data={items} getRowId={(row) => row.id} />;
}

/** WA-10-2: the quotation's sections, read-only: title, lines and section total (one untitled section = a flat list). */
function QuotationSections({ sections, language }: { sections: TQuotationSection[]; language: string }) {
	const { t } = useTranslation(['sales']);
	if (sections.length === 1 && sections[0]!.title === '') {
		return <QuotationItemsTable items={sections[0]!.items} language={language} />;
	}
	return (
		<div className='flex flex-col'>
			{sections.map((section, index) => (
				<section key={section.id} aria-label={section.title || t('sales:form.sectionNumber', { number: index + 1 })} className='border-b'>
					<h3 className='bg-muted/50 px-4 py-2 text-sm font-semibold'>
						{section.title || t('sales:form.sectionNumber', { number: index + 1 })}
					</h3>
					<QuotationItemsTable items={section.items} language={language} />
					<div className='flex justify-end gap-4 px-4 py-2 text-sm font-medium'>
						<span>{t('sales:form.sectionTotal', { section: section.title || t('sales:form.sectionNumber', { number: index + 1 }) })}</span>
						<span>{formatIdr(section.total)}</span>
					</div>
				</section>
			))}
		</div>
	);
}

function QuotationDetailPage() {
	const { t, i18n } = useTranslation(['sales', 'common']);
	const { quotationId } = Route.useParams();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const { data: session } = authClient.useSession();
	const canUpdate = usePermission('quotation.update');
	const canSubmit = usePermission('quotation.submit');
	const canApprove = usePermission('quotation.approve');
	const selfApproval = useSelfApproval();
	const confirm = useConfirm();
	const canSend = usePermission('quotation.send');
	const canOrder = usePermission('sales_order.create');
	const [ordering, setOrdering] = useState(false);
	const [busy, setBusy] = useState(false);
	const [rejecting, setRejecting] = useState(false);
	const [rejectReason, setRejectReason] = useState('');
	const [rejectError, setRejectError] = useState<string | null>(null);
	const [losing, setLosing] = useState(false);
	// B10 (F8): no reason is picked for the user.
	const [lostReason, setLostReason] = useState<TQuotationLostReason | ''>('');
	const [lostNote, setLostNote] = useState('');
	const [lostErrors, setLostErrors] = useState<Partial<Record<'lost-reason' | 'lost-note', string>>>({});
	const { data, isPending, isError, error } = useQuery(quotationQueryOptions(quotationId));

	async function run(action: () => Promise<TQuotation>, message: string, open?: (row: TQuotation) => boolean) {
		setBusy(true);
		try {
			const row = await action();
			await queryClient.invalidateQueries({ queryKey: ['sales', 'quotations'] });
			toast.success(message);
			if (open?.(row)) void navigate({ to: '/sales/quotes/$quotationId', params: { quotationId: row.id } });
			return true;
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
			return false;
		} finally {
			setBusy(false);
		}
	}

	if (isPending) return <PageSkeleton />;
	if (isError) {
		return (
			<div className='flex flex-col gap-6'>
				<ErrorState error={error} bordered />
				<Link to='/sales/quotes' className='text-sm hover:underline'>
					{t('sales:detail.back')}
				</Link>
			</div>
		);
	}

	const own = data.createdBy === session?.user.id;
	const open = QUOTATION_OPEN_STATUSES.includes(data.status);
	const revisable = ['submitted', 'approved', 'rejected', 'sent', 'lost'].includes(data.status);
	const customer = data.customerSnapshot;

	return (
		<div className='flex flex-col gap-6'>
			<Link to='/sales/quotes' className='text-sm text-muted-foreground hover:underline'>
				{t('sales:detail.back')}
			</Link>
			<div className='flex flex-wrap items-start justify-between gap-4'>
				<div>
					<h1 className='text-2xl font-bold'>{data.code}</h1>
					<p className='text-sm text-muted-foreground'>{data.title}</p>
					<div className='mt-2 flex flex-wrap gap-1'>
						<Badge variant={QUOTATION_STATUS_VARIANT[data.status]}>{t(`sales:status.${data.status}`)}</Badge>
						{data.expired && <Badge variant='outline'>{t('sales:quotation.expired')}</Badge>}
						<ProjectKindBadge kind={data.projectKind} />
						{data.project && <ProjectBadge project={data.project} />}
					</div>
				</div>
				<div className='flex flex-wrap gap-2'>
					<Button
						variant='outline'
						render={<Link to='/sales/quotes/$quotationId/print' params={{ quotationId }} />}
						nativeButton={false}
					>
						{t('sales:detail.print')}
					</Button>
					{data.status === 'draft' && canUpdate && (
						<Button
							variant='outline'
							render={<Link to='/sales/quotes/$quotationId/edit' params={{ quotationId }} />}
							nativeButton={false}
						>
							{t('common:action.edit')}
						</Button>
					)}
					{data.status === 'draft' && canSubmit && (
						<Button
							disabled={busy}
							onClick={() =>
								void confirm({
									title: t('sales:confirm.submitTitle', { code: data.code }),
									description: t('sales:confirm.submitBody'),
									confirmLabel: t('sales:detail.submit'),
								}).then((go) => {
									if (go) void run(() => submitQuotation(quotationId), t('sales:detail.submitted'));
								})
							}
						>
							{t('sales:detail.submit')}
						</Button>
					)}
					{data.status === 'submitted' && canApprove && !selfApproval.blocked(own) && (
						<>
							<Button
								disabled={busy}
								onClick={() =>
									void (async () => {
										// K1 (P7-3): the owner confirms approving their own SPH; it is audited.
										// FU3: anyone else confirms the approval too.
										const go = own
											? await selfApproval.confirmOwn(own, 'quotation')
											: await confirm({
													title: t('sales:confirm.approveTitle', { code: data.code }),
													description: t('sales:confirm.approveBody'),
													confirmLabel: t('sales:detail.approve'),
												});
										if (!go) return;
										await run(() => decideQuotation(quotationId, 'approve'), t('sales:detail.approved'));
									})()
								}
							>
								{t('sales:detail.approve')}
							</Button>
							<Button variant='outline' disabled={busy} onClick={() => setRejecting(true)}>
								{t('sales:detail.reject')}
							</Button>
						</>
					)}
					{data.status === 'approved' && canSend && (
						<Button
							disabled={busy}
							onClick={() => void run(() => sendQuotation(quotationId), t('sales:detail.sent'))}
						>
							{t('sales:detail.markSent')}
						</Button>
					)}
					{(data.status === 'approved' || data.status === 'sent') && canOrder && (
						<Button disabled={busy} onClick={() => setOrdering(true)}>
							{t('sales:orders.new')}
						</Button>
					)}
					{data.salesOrder && (
						<Button
							variant='outline'
							render={<Link to='/sales/orders/$orderId' params={{ orderId: data.salesOrder.id }} />}
							nativeButton={false}
						>
							{t('sales:orders.open', { code: data.salesOrder.code })}
						</Button>
					)}
					{revisable && canUpdate && (
						<Button
							variant='outline'
							disabled={busy}
							onClick={() =>
								void run(() => reviseQuotation(quotationId), t('sales:detail.revised'), () => true)
							}
						>
							{t('sales:detail.revise')}
						</Button>
					)}
					{open && canUpdate && (
						<Button variant='outline' disabled={busy} onClick={() => setLosing(true)}>
							{t('sales:detail.markLost')}
						</Button>
					)}
				</div>
			</div>

			{data.status === 'submitted' && canApprove && selfApproval.blocked(own) && (
				<p className='text-sm text-muted-foreground'>{t('sales:detail.ownNoApprove')}</p>
			)}
			{data.status === 'rejected' && data.rejectedReason && (
				<p className='text-sm text-destructive'>
					{t('sales:quotation.rejectedReason')}: {data.rejectedReason}
				</p>
			)}
			{data.status === 'lost' && data.lostReason && (
				<p className='text-sm text-muted-foreground'>
					{t('sales:quotation.lostReason')}: {t(`sales:lostReason.${data.lostReason}`)}
					{data.lostNote ? ` — ${data.lostNote}` : ''}
				</p>
			)}

			{/* B-41: download the SPH PDF or send its link by WhatsApp or email, without n8n. */}
			{canSend && ['approved', 'sent', 'won'].includes(data.status) && (
				<SendDocumentCard
					kind='quotation'
					code={data.code}
					customer={{ name: customer.name, phone: customer.whatsapp ?? customer.phone, email: customer.email }}
					shareable={data.status === 'sent' || data.status === 'won'}
					fetchLink={() => quotationShareLink(data.id)}
				/>
			)}

			<div className='grid gap-6 lg:grid-cols-2'>
				<Card>
					<CardHeader>
						<CardTitle>{t('sales:form.customer')}</CardTitle>
					</CardHeader>
					<CardContent className='grid gap-3 text-sm sm:grid-cols-2'>
						<Detail label={t('sales:quotation.customer')} value={`${customer.code} — ${customer.name}`} />
						<Detail label={t('sales:quotation.attention')} value={data.attention} />
						<Detail label={t('sales:detail.phone')} value={customer.phone ?? customer.whatsapp} />
						<Detail label={t('sales:detail.email')} value={customer.email} />
						<Detail label={t('sales:detail.address')} value={customer.addressLine} />
						<Detail label={t('sales:detail.taxId')} value={customer.taxId} />
					</CardContent>
				</Card>
				<Card>
					<CardHeader>
						<CardTitle>{t('sales:form.document')}</CardTitle>
					</CardHeader>
					<CardContent className='grid gap-3 text-sm sm:grid-cols-2'>
						<Detail label={t('sales:quotation.date')} value={formatBusinessDate(data.quotationDate, i18n.language)} />
						<Detail label={t('sales:quotation.validUntil')} value={formatBusinessDate(data.validUntil, i18n.language)} />
						<Detail label={t('sales:quotation.paymentTerms')} value={data.paymentTerms} />
						<Detail label={t('sales:quotation.guarantee')} value={data.guarantee} />
						<Detail label={t('sales:detail.createdBy')} value={data.creator?.name ?? null} />
						<Detail label={t('sales:detail.approvedBy')} value={data.approver?.name ?? null} />
					</CardContent>
				</Card>
			</div>

			<Card className='gap-0 py-0'>
				<CardContent className='p-0'>
					<QuotationSections sections={data.sections} language={i18n.language === 'en' ? 'en-GB' : 'id-ID'} />
					<dl className='ml-auto flex max-w-sm flex-col gap-1 p-4 text-sm'>
						{data.sections.length > 1 &&
							data.sections.map((section, index) => (
								<div key={section.id} className='flex justify-between gap-4 text-muted-foreground'>
									<dt>{section.title || t('sales:form.sectionNumber', { number: index + 1 })}</dt>
									<dd>{formatIdr(section.total)}</dd>
								</div>
							))}
						<div className='flex justify-between'>
							<dt>{t('sales:quotation.subtotal')}</dt>
							<dd>{formatIdr(data.sectionsSubtotal)}</dd>
						</div>
						{data.netDiscountRateBps > 0 && (
							<>
								<div className='flex justify-between'>
									<dt>{t('sales:quotation.netDiscountAt', { percent: formatBps(data.netDiscountRateBps, i18n.language) })}</dt>
									<dd>− {formatIdr(data.netDiscountAmount)}</dd>
								</div>
								<div className='flex justify-between'>
									<dt>{t('sales:quotation.totalAfterDiscount')}</dt>
									<dd>{formatIdr(data.totalAfterDiscount)}</dd>
								</div>
							</>
						)}
						<div className='flex justify-between'>
							<dt>
								{data.vatEnabled
									? t('sales:detail.vatAt', { percent: data.vatRateBps / 100 })
									: t('sales:detail.noVat')}
							</dt>
							<dd>{formatIdr(data.taxTotal)}</dd>
						</div>
						{data.vatRateReason ? (
							<p className='text-muted-foreground text-xs'>
								{t('sales:quotation.vatReason')}: {data.vatRateReason}
							</p>
						) : null}
						<div className='flex justify-between border-t pt-1 text-base font-bold'>
							<dt>{t('sales:quotation.grandTotal')}</dt>
							<dd>{formatIdr(data.grandTotal)}</dd>
						</div>
					</dl>
				</CardContent>
			</Card>

			{data.paymentSchedule && (
				<Card>
					<CardHeader>
						<CardTitle>{t('sales:quotation.schedule')}</CardTitle>
					</CardHeader>
					<CardContent>
						<ul className='flex flex-col gap-1 text-sm'>
							{data.paymentSchedule.map((term) => (
								<li key={term.label} className='flex justify-between'>
									<span>{term.label}</span>
									<span>{term.percentBps / 100}%</span>
								</li>
							))}
						</ul>
					</CardContent>
				</Card>
			)}

			<div className='grid gap-6 lg:grid-cols-2'>
				<Card>
					<CardHeader>
						<CardTitle>{t('sales:detail.revisions')}</CardTitle>
					</CardHeader>
					<CardContent>
						<ul className='flex flex-col gap-2 text-sm'>
							{data.revisions.map((revision) => (
								<li key={revision.id} className='flex items-center justify-between gap-2'>
									{revision.id === data.id ? (
										<span className='font-medium'>{revision.code}</span>
									) : (
										<Link
											to='/sales/quotes/$quotationId'
											params={{ quotationId: revision.id }}
											className='hover:underline'
										>
											{revision.code}
										</Link>
									)}
									<span className='flex items-center gap-2'>
										<Badge variant={QUOTATION_STATUS_VARIANT[revision.status]}>
											{t(`sales:status.${revision.status}`)}
										</Badge>
										{formatIdr(revision.grandTotal)}
									</span>
								</li>
							))}
						</ul>
					</CardContent>
				</Card>
				<Card>
					<CardHeader>
						<CardTitle>{t('sales:detail.history')}</CardTitle>
					</CardHeader>
					<CardContent>
						<ol className='flex flex-col gap-2 text-sm'>
							{data.history.map((entry) => (
								<li key={entry.id}>
									<div>
										{t(`sales:status.${entry.toStatus}`)}
										{entry.by ? ` · ${entry.by.name}` : ''}
									</div>
									<div className='text-xs text-muted-foreground'>
										{formatDateTime(entry.changedAt, i18n.language)}
										{entry.note ? ` — ${entry.note}` : ''}
									</div>
								</li>
							))}
						</ol>
					</CardContent>
				</Card>
			</div>

			{(data.terms || data.notes) && (
				<Card>
					<CardHeader>
						<CardTitle>{t('sales:quotation.termsAndNotes')}</CardTitle>
					</CardHeader>
					<CardContent className='grid gap-3 text-sm'>
						<Detail label={t('sales:quotation.terms')} value={data.terms} />
						<Detail label={t('sales:quotation.notes')} value={data.notes} />
					</CardContent>
				</Card>
			)}

			{ordering && (
				<CreateOrderDialog
					quotationId={quotationId}
					submitting={busy}
					onClose={() => setOrdering(false)}
					onSave={async (input) => {
						setBusy(true);
						try {
							const order = await createSalesOrder(input);
							await queryClient.invalidateQueries({ queryKey: ['sales'] });
							await queryClient.invalidateQueries({ queryKey: ['projects'] });
							setOrdering(false);
							// BE-3-6: the order created its project or joined the one the SPH named.
							const { project } = order;
							toast.success(
								order.projectCreated
									? t('sales:orders.createdWithProject', { code: project.code })
									: t('sales:orders.addedToProject', { code: project.code }),
								{
									action: {
										label: t('sales:orders.openProject'),
										onClick: () => void navigate({ to: '/projects/$projectId', params: { projectId: project.id } }),
									},
								},
							);
							void navigate({ to: '/sales/orders/$orderId', params: { orderId: order.id } });
						} catch (cause) {
							toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
						} finally {
							setBusy(false);
						}
					}}
				/>
			)}

			<Dialog open={rejecting} onOpenChange={setRejecting}>
				<DialogContent>
					<form
						noValidate
						onSubmit={async (event) => {
							event.preventDefault();
							const missing = rejectReason.trim() === '' ? t('common:formError.required', { label: t('sales:quotation.rejectedReason') }) : null;
							setRejectError(missing);
							if (missing) return focusControl('reject-reason');
							const done = await run(
								() => decideQuotation(quotationId, 'reject', rejectReason.trim()),
								t('sales:detail.rejected'),
							);
							if (done) setRejecting(false);
						}}
					>
						<DialogHeader>
							<DialogTitle>{t('sales:detail.reject')}</DialogTitle>
						</DialogHeader>
						<FieldGroup className='py-4'>
							<RequiredLegend />
							<Field data-invalid={rejectError ? true : undefined}>
								<FieldLabel htmlFor='reject-reason' required>
									{t('sales:quotation.rejectedReason')}
								</FieldLabel>
								<Textarea
									id='reject-reason'
									maxLength={1000}
									aria-invalid={rejectError ? true : undefined}
									value={rejectReason}
									onChange={(e) => setRejectReason(e.target.value)}
								/>
								{rejectError && <FieldError>{rejectError}</FieldError>}
							</Field>
						</FieldGroup>
						<DialogFooter>
							<Button type='button' variant='outline' onClick={() => setRejecting(false)}>
								{t('common:action.cancel')}
							</Button>
							<Button type='submit' disabled={busy}>
								{t('sales:detail.reject')}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>

			<Dialog open={losing} onOpenChange={setLosing}>
				<DialogContent>
					<form
						noValidate
						onSubmit={async (event) => {
							event.preventDefault();
							const found: typeof lostErrors = {};
							if (!lostReason) found['lost-reason'] = t('common:formError.required', { label: t('sales:quotation.lostReason') });
							if (lostReason === 'other' && !lostNote.trim()) {
								found['lost-note'] = t('common:formError.required', { label: t('sales:quotation.lostNote') });
							}
							setLostErrors(found);
							const first = Object.keys(found)[0];
							if (first || !lostReason) return focusControl(first ?? 'lost-reason');
							const reason = lostReason;
							const done = await run(
								() => markQuotationLost(quotationId, reason, lostNote.trim() || undefined),
								t('sales:detail.lost'),
							);
							if (done) setLosing(false);
						}}
					>
						<DialogHeader>
							<DialogTitle>{t('sales:detail.markLost')}</DialogTitle>
						</DialogHeader>
						<FieldGroup className='py-4'>
							<RequiredLegend />
							<Field data-invalid={lostErrors['lost-reason'] ? true : undefined}>
								<FieldLabel htmlFor='lost-reason' required>
									{t('sales:quotation.lostReason')}
								</FieldLabel>
								<Select value={lostReason} onValueChange={(value: string | null) => setLostReason((value ?? '') as TQuotationLostReason | '')}>
									<SelectTrigger id='lost-reason' className='w-full' aria-invalid={lostErrors['lost-reason'] ? true : undefined}>
										<SelectValue placeholder={t('sales:detail.pickLostReason')}>
											{(value: string) => (value ? t(`sales:lostReason.${value as TQuotationLostReason}`) : t('sales:detail.pickLostReason'))}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										{QUOTATION_LOST_REASONS.map((reason) => (
											<SelectItem key={reason} value={reason}>
												{t(`sales:lostReason.${reason}`)}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
								{lostErrors['lost-reason'] && <FieldError>{lostErrors['lost-reason']}</FieldError>}
							</Field>
							<Field data-invalid={lostErrors['lost-note'] ? true : undefined}>
								<FieldLabel htmlFor='lost-note' required={lostReason === 'other'} optional={lostReason !== 'other'}>
									{t('sales:quotation.lostNote')}
								</FieldLabel>
								<Textarea
									id='lost-note'
									maxLength={1000}
									aria-invalid={lostErrors['lost-note'] ? true : undefined}
									value={lostNote}
									onChange={(e) => setLostNote(e.target.value)}
								/>
								{lostErrors['lost-note'] && <FieldError>{lostErrors['lost-note']}</FieldError>}
							</Field>
						</FieldGroup>
						<DialogFooter>
							<Button type='button' variant='outline' onClick={() => setLosing(false)}>
								{t('common:action.cancel')}
							</Button>
							<Button type='submit' disabled={busy}>
								{t('sales:detail.markLost')}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
		</div>
	);
}
