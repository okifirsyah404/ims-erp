import { MoneyInput } from '@/components/money-input';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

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
import { FieldGroup } from '@ims-erp/ui/components/field';
import { RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { causeMessage } from '@/components/procurement/form-utils';
import { focusControl } from '@/lib/form-validation';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { TicketThread } from '@/components/aftersales/ticket-thread';
import { ErrorState } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';
import { authClient } from '@/lib/auth-client';
import { formatBusinessDate, formatDateTime, formatIdr, rupiahToMinor } from '@/lib/format';
import {
	assignTicket,
	closeTicket,
	reopenTicket,
	resolveTicket,
	startTicket,
	STAFF_TICKET_CHANNELS,
	TICKET_STATUS_VARIANT,
	techniciansQueryOptions,
	ticketQueryOptions,
	type TTicketChannel,
} from '@/lib/service-ticket-api';
import { usePermission } from '@/lib/use-permission';
import { ticketBillingQueryOptions } from '@/lib/invoice-api';
import { Plus } from 'lucide-react';
import { InvoiceCreateDialog } from '@/components/sales/invoice-form';
import { QuotationCreateDialog } from '@/components/sales/quotation-form';

/** `/tickets/$ticketId` — one service ticket and its actions. */
export const Route = createFileRoute('/_authed/tickets/$ticketId')({
	component: TicketDetailPage,
});

function Detail({ label, value }: { label: string; value: string | null | undefined }) {
	return (
		<div>
			<div className='text-muted-foreground'>{label}</div>
			<div className='whitespace-pre-line'>{value || '—'}</div>
		</div>
	);
}

type TDialog = 'resolve' | 'close' | null;

function TicketDetailPage() {
	const { t, i18n } = useTranslation(['projects', 'common']);
	const { ticketId } = Route.useParams();
	const queryClient = useQueryClient();
	const { data: session } = authClient.useSession();
	const canAssign = usePermission('service_ticket.assign');
	const canUpdate = usePermission('service_ticket.update');
	const canResolve = usePermission('service_ticket.resolve');
	const canClose = usePermission('service_ticket.close');
	const canInvoice = usePermission('invoice.create');
	const canQuote = usePermission('quotation.create');
	const technicians = useQuery(techniciansQueryOptions(canAssign));
	const { data, isPending, isError, error } = useQuery(ticketQueryOptions(ticketId));
	const [dialog, setDialog] = useState<TDialog>(null);
	const [resolution, setResolution] = useState('');
	const [cost, setCost] = useState('');
	const [confirmedBy, setConfirmedBy] = useState('');
	const [confirmChannel, setConfirmChannel] = useState<TTicketChannel>('phone');
	const [busy, setBusy] = useState(false);
	// P7-6 (U-7e): the resolve/close dialog words its error under the field and keeps a refusal.
	const [fieldError, setFieldError] = useState<string | null>(null);
	const [formMessage, setFormMessage] = useState<string | null>(null);

	if (isPending) return <PageSkeleton />;
	if (isError) {
		return (
			<div className='flex flex-col gap-6'>
				<ErrorState error={error} bordered />
				<Link to='/tickets' className='text-sm hover:underline'>
					{t('projects:tickets.back')}
				</Link>
			</div>
		);
	}

	const worker = canAssign || canClose || data.assigneeUserId === session?.user.id;
	const run = async (work: () => Promise<unknown>, done: string) => {
		setBusy(true);
		try {
			await work();
			await queryClient.invalidateQueries({ queryKey: ['tickets'] });
			toast.success(done);
			setDialog(null);
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
		} finally {
			setBusy(false);
		}
	};
	const open = data.status === 'new' || data.status === 'in_progress';

	return (
		<div className='flex flex-col gap-6'>
			<Link to='/tickets' className='text-sm text-muted-foreground hover:underline'>
				{t('projects:tickets.back')}
			</Link>
			<div className='flex flex-wrap items-start justify-between gap-4'>
				<div>
					<h1 className='text-2xl font-bold'>{data.code}</h1>
					<p className='text-sm text-muted-foreground'>{data.customerName}</p>
					<div className='mt-2 flex gap-2'>
						<Badge variant={TICKET_STATUS_VARIANT[data.status]}>{t(`projects:ticketStatus.${data.status}`)}</Badge>
						<Badge variant={data.inWarranty ? 'default' : 'outline'}>
							{data.inWarranty ? t('projects:ticket.inWarranty') : t('projects:ticket.outOfWarranty')}
						</Badge>
					</div>
				</div>
				<div className='flex flex-wrap items-center gap-2'>
					{open && canAssign && (
						<Select
							value={data.assigneeUserId ?? 'none'}
							disabled={busy}
							onValueChange={(value: string | null) => {
								if (value && value !== 'none') void run(() => assignTicket(ticketId, value), t('projects:tickets.assigned'));
							}}
						>
							<SelectTrigger aria-label={t('projects:ticket.assignee')} className='w-56'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value='none'>{t('projects:tasks.unassigned')}</SelectItem>
								{(technicians.data ?? []).map((person) => (
									<SelectItem key={person.userId} value={person.userId}>
										{person.name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					)}
					{data.status === 'new' && worker && canUpdate && (
						<Button variant='outline' disabled={busy} onClick={() => void run(() => startTicket(ticketId), t('projects:tickets.started'))}>
							{t('projects:tickets.start')}
						</Button>
					)}
					{open && worker && canResolve && <Button onClick={() => setDialog('resolve')}>{t('projects:tickets.resolve')}</Button>}
					{data.status === 'resolved' && worker && canUpdate && (
						<Button variant='outline' disabled={busy} onClick={() => void run(() => reopenTicket(ticketId), t('projects:tickets.reopened'))}>
							{t('projects:tickets.reopen')}
						</Button>
					)}
					{data.status === 'resolved' && canClose && <Button onClick={() => setDialog('close')}>{t('projects:tickets.close')}</Button>}
				</div>
			</div>

			<div className='grid gap-6 lg:grid-cols-2'>
				<Card>
					<CardHeader>
						<CardTitle>{t('projects:ticket.report')}</CardTitle>
					</CardHeader>
					<CardContent className='grid gap-3 text-sm sm:grid-cols-2'>
						<Detail label={t('projects:ticket.reportedAt')} value={formatDateTime(data.reportedAt, i18n.language)} />
						<Detail label={t('projects:ticket.channel')} value={t(`projects:channel.${data.channel}`)} />
						<Detail label={t('projects:ticket.reporter')} value={[data.reporterName, data.reporterContact].filter(Boolean).join(' · ')} />
						<Detail label={t('projects:ticket.assignee')} value={data.assignee?.name} />
						<div className='sm:col-span-2'>
							<Detail label={t('projects:ticket.complaint')} value={data.complaint} />
						</div>
					</CardContent>
				</Card>
				<Card>
					<CardHeader>
						<CardTitle>{t('projects:ticket.device')}</CardTitle>
					</CardHeader>
					<CardContent className='grid gap-3 text-sm sm:grid-cols-2'>
						<Detail label={t('projects:ticket.serialNumber')} value={data.serialNumber} />
						<Detail label={t('projects:ticket.device')} value={data.deviceDescription} />
						<div>
							<div className='text-muted-foreground'>{t('projects:ticket.project')}</div>
							{data.projectId ? (
								<Link to='/projects/$projectId' params={{ projectId: data.projectId }} className='hover:underline'>
									{t('projects:ticket.openProject')}
								</Link>
							) : (
								'—'
							)}
						</div>
						<Detail
							label={t('projects:ticket.warranty')}
							value={
								data.warrantyEndsOn
									? `${data.warrantyCode ? `${data.warrantyCode} · ` : ''}${t('projects:ticket.until', { date: formatBusinessDate(data.warrantyEndsOn, i18n.language) })}`
									: t('projects:ticket.noWarranty')
							}
						/>
					</CardContent>
				</Card>
			</div>

			{(data.resolution || data.confirmedByName) && (
				<Card>
					<CardHeader>
						<CardTitle>{t('projects:ticket.outcome')}</CardTitle>
					</CardHeader>
					<CardContent className='grid gap-3 text-sm sm:grid-cols-3'>
						<Detail label={t('projects:ticket.resolution')} value={data.resolution} />
						<Detail label={t('projects:ticket.serviceCost')} value={formatIdr(data.serviceCost)} />
						<Detail
							label={t('projects:ticket.confirmedBy')}
							value={
								data.confirmedByName
									? `${data.confirmedByName} · ${t(`projects:channel.${data.confirmationChannel ?? 'other'}`)} · ${formatDateTime(data.confirmedAt!, i18n.language)}`
									: null
							}
						/>
					</CardContent>
				</Card>
			)}

			<TicketBilling
				ticketId={data.id}
				customerId={data.customerId}
				billable={(data.status === 'resolved' || data.status === 'closed') && !data.inWarranty && data.serviceCost > 0 && Boolean(data.customerId)}
				serviceCost={data.serviceCost}
				canInvoice={canInvoice}
				canQuote={canQuote}
			/>

			<TicketThread ticketId={data.id} canWrite={canUpdate} closed={data.status === 'closed'} />

			<Dialog
				open={dialog !== null}
				onOpenChange={(next) => {
					if (next) return;
					setDialog(null);
					setFieldError(null);
					setFormMessage(null);
				}}
			>
				<DialogContent>
					<form
						noValidate
						className='flex flex-col gap-4'
						onSubmit={async (event) => {
							event.preventDefault();
							setFormMessage(null);
							const resolving = dialog === 'resolve';
							const id = resolving ? 'ticket-resolution' : 'ticket-confirmed-by';
							const value = resolving ? resolution : confirmedBy;
							if (!value.trim()) {
								setFieldError(
									t('common:formError.required', { label: resolving ? t('projects:ticket.resolution') : t('projects:ticket.confirmedBy') }),
								);
								focusControl(id);
								return;
							}
							setFieldError(null);
							setBusy(true);
							try {
								if (resolving) await resolveTicket(ticketId, { resolution: resolution.trim(), serviceCost: rupiahToMinor(cost) });
								else await closeTicket(ticketId, { confirmedByName: confirmedBy.trim(), confirmationChannel: confirmChannel });
								await queryClient.invalidateQueries({ queryKey: ['tickets'] });
								toast.success(resolving ? t('projects:tickets.resolved') : t('projects:tickets.closed'));
								setDialog(null);
							} catch (cause) {
								setFormMessage(causeMessage(cause, t('common:error.failed')));
							} finally {
								setBusy(false);
							}
						}}
					>
						<DialogHeader>
							<DialogTitle>{dialog === 'resolve' ? t('projects:tickets.resolve') : t('projects:tickets.close')}</DialogTitle>
						</DialogHeader>
						<RequiredLegend />
						<FormErrorSummary items={[]} formMessage={formMessage} />
						<FieldGroup>
							{dialog === 'resolve' ? (
								<>
									<FormField id='ticket-resolution' label={t('projects:ticket.resolution')} required error={fieldError}>
										<Textarea
											id='ticket-resolution'
											maxLength={4000}
											aria-invalid={Boolean(fieldError)}
											value={resolution}
											onChange={(event) => setResolution(event.target.value)}
										/>
									</FormField>
									<FormField id='ticket-cost' label={t('projects:ticket.serviceCostRp')} optional>
										<MoneyInput id='ticket-cost' value={cost} onValueChange={setCost} />
									</FormField>
								</>
							) : (
								<>
									<p className='text-sm text-muted-foreground'>{t('projects:tickets.closeHint')}</p>
									<FormField id='ticket-confirmed-by' label={t('projects:ticket.confirmedBy')} required error={fieldError}>
										<Input
											id='ticket-confirmed-by'
											maxLength={200}
											aria-invalid={Boolean(fieldError)}
											value={confirmedBy}
											onChange={(event) => setConfirmedBy(event.target.value)}
										/>
									</FormField>
									<FormField id='ticket-confirm-channel' label={t('projects:ticket.channel')} required>
										<Select value={confirmChannel} onValueChange={(value: string | null) => setConfirmChannel(value as TTicketChannel)}>
											<SelectTrigger id='ticket-confirm-channel' className='w-full'>
												<SelectValue />
											</SelectTrigger>
											<SelectContent>
												{STAFF_TICKET_CHANNELS.map((value) => (
													<SelectItem key={value} value={value}>
														{t(`projects:channel.${value}`)}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									</FormField>
								</>
							)}
						</FieldGroup>
						<DialogFooter>
							<Button type='button' variant='outline' onClick={() => setDialog(null)}>
								{t('common:action.cancel')}
							</Button>
							<Button type='submit' disabled={busy}>
								{dialog === 'resolve' ? t('projects:tickets.resolve') : t('projects:tickets.close')}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
		</div>
	);
}

/**
 * B-31 (KF-P1): a done, paid ticket out of warranty is billed by one SPH or
 * one invoice; once billed the buttons give way to a link to that document.
 * Under warranty or without a cost nothing is shown.
 */
function TicketBilling({
	ticketId,
	customerId,
	billable,
	serviceCost,
	canInvoice,
	canQuote,
}: {
	ticketId: string;
	customerId: string | null;
	billable: boolean;
	serviceCost: number;
	canInvoice: boolean;
	canQuote: boolean;
}) {
	const { t } = useTranslation(['projects']);
	const billing = useQuery(ticketBillingQueryOptions(ticketId, billable));
	const [invoiceOpen, setInvoiceOpen] = useState(false);
	const [quoteOpen, setQuoteOpen] = useState(false);
	if (!billable || billing.isPending || billing.isError) return null;
	const { invoice, quotation } = billing.data;
	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('projects:ticket.billingTitle')}</CardTitle>
			</CardHeader>
			<CardContent className='flex flex-col gap-3 text-sm'>
				{invoice ? (
					<p>
						{t('projects:ticket.billedByInvoice')}{' '}
						<Link to='/sales/invoices/$invoiceId' params={{ invoiceId: invoice.id }} className='font-medium underline'>
							{invoice.code ?? t('projects:ticket.draftInvoice')}
						</Link>
					</p>
				) : quotation ? (
					<p>
						{t('projects:ticket.billedByQuotation')}{' '}
						<Link to='/sales/quotes/$quotationId' params={{ quotationId: quotation.id }} className='font-medium underline'>
							{quotation.code}
						</Link>
					</p>
				) : (
					<>
						<p className='text-muted-foreground'>{t('projects:ticket.billingHint', { amount: formatIdr(serviceCost) })}</p>
						{canInvoice || canQuote ? (
							<div className='flex flex-wrap gap-2'>
								{canInvoice && (
									<Button onClick={() => setInvoiceOpen(true)}>
										<Plus data-icon='inline-start' />
										{t('projects:ticket.createInvoice')}
									</Button>
								)}
								{canQuote && (
									<Button variant='outline' onClick={() => setQuoteOpen(true)}>
										<Plus data-icon='inline-start' />
										{t('projects:ticket.createQuotation')}
									</Button>
								)}
							</div>
						) : (
							<p className='text-muted-foreground'>{t('projects:ticket.billingNoRight')}</p>
						)}
					</>
				)}
			</CardContent>
			<InvoiceCreateDialog
				open={invoiceOpen}
				onOpenChange={setInvoiceOpen}
				ticketId={ticketId}
			/>
			<QuotationCreateDialog
				open={quoteOpen}
				onOpenChange={setQuoteOpen}
				ticketId={ticketId}
				customerId={customerId ?? undefined}
			/>
		</Card>
	);
}
