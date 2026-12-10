import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardFooter } from '@ims-erp/ui/components/card';
import { FieldGroup } from '@ims-erp/ui/components/field';
import { CustomerCombobox } from '@/components/crm/customer-combobox';
import { RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { OptionCombobox } from '@/components/form/option-combobox';
import { acceptOrFocus, causeMessage, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { toast } from '@/components/toast';
import { FormDialog } from '@/components/form/form-dialog';
import { formatBusinessDate } from '@/lib/format';
import { projectsQueryOptions } from '@/lib/project-api';
import { checkWarranty, createTicket, STAFF_TICKET_CHANNELS, type TTicketChannel, type TWarrantyCheck } from '@/lib/service-ticket-api';

/**
 * Create-service-ticket dialog with the warranty check.
 *
 * @remarks
 * P7-6 pattern (U-7e, F53): customer, reporter and complaint are required
 * and checked on submit (the button is never disabled for empty fields);
 * customer and project are searchable pickers, and the project explains why
 * it waits for a customer; a refused save stays on the dialog.
 */
export function TicketCreateDialog({
	open,
	onOpenChange,
	customerId: initialCustomerId,
	projectId: initialProjectId,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** WA-3-2: preselection from the project detail tickets card. */
	customerId?: string;
	projectId?: string;
}) {
	const { t, i18n } = useTranslation(['projects', 'common']);
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const projects = useQuery(projectsQueryOptions({ limit: 100 }));
	const [customerId, setCustomerId] = useState(initialCustomerId ?? '');
	const [projectId, setProjectId] = useState(initialProjectId ?? '');
	const [serialNumber, setSerialNumber] = useState('');
	const [deviceDescription, setDeviceDescription] = useState('');
	const [channel, setChannel] = useState<TTicketChannel>('whatsapp');
	const [reporterName, setReporterName] = useState('');
	const [reporterContact, setReporterContact] = useState('');
	const [complaint, setComplaint] = useState('');
	const [check, setCheck] = useState<TWarrantyCheck | null>(null);
	const [busy, setBusy] = useState(false);
	const [errors, setErrors] = useState<TFormErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const customerProjects = (projects.data?.data ?? []).filter((project) => project.customerId === customerId);

	const runCheck = async (query: { serialNumber?: string; projectId?: string }) => {
		if (!query.serialNumber && !query.projectId) {
			setCheck(null);
			return;
		}
		try {
			const result = await checkWarranty(query);
			setCheck(result);
			// A shipped serial fills in what it knows.
			if (result.customerId && !customerId) setCustomerId(result.customerId);
			if (result.projectId && !projectId) setProjectId(result.projectId);
			if (result.deviceDescription && !deviceDescription) setDeviceDescription(result.deviceDescription);
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
		}
	};

	function validate(): TFormErrors {
		const required = (label: string) => t('common:formError.required', { label });
		return {
			'ticket-customer': customerId ? undefined : required(t('projects:ticket.customer')),
			'ticket-reporter': reporterName.trim() ? undefined : required(t('projects:ticket.reporter')),
			'ticket-complaint': complaint.trim() ? undefined : required(t('projects:ticket.complaint')),
		};
	}

	return (
		<FormDialog
			open={open}
			onOpenChange={onOpenChange}
			title={t('projects:tickets.new')}
			description={t('projects:tickets.newHint')}
			className='sm:max-w-3xl'
		>
			<form
				noValidate
				onSubmit={async (event) => {
					event.preventDefault();
					setFormMessage(null);
					if (!acceptOrFocus(validate(), setErrors)) return;
					setBusy(true);
					try {
						const created = await createTicket({
							customerId,
							projectId: projectId || null,
							serialNumber: serialNumber.trim() || null,
							deviceDescription: deviceDescription.trim() || null,
							channel,
							reporterName: reporterName.trim(),
							reporterContact: reporterContact.trim() || null,
							complaint: complaint.trim(),
						});
						await queryClient.invalidateQueries({ queryKey: ['tickets'] });
						toast.success(t('projects:tickets.created'));
						onOpenChange(false);
						void navigate({ to: '/tickets/$ticketId', params: { ticketId: created.id } });
					} catch (cause) {
						setFormMessage(causeMessage(cause, t('common:error.failed')));
					} finally {
						setBusy(false);
					}
				}}
			>
				<Card>
					<CardContent className='flex flex-col gap-4'>
						<RequiredLegend />
						<FormErrorSummary items={summaryItems(errors)} formMessage={formMessage} />
						<FieldGroup className='grid gap-4 sm:grid-cols-2'>
							<FormField id='ticket-serial' label={t('projects:ticket.serialNumber')} optional description={t('projects:ticket.serialHint')}>
								<Input
									id='ticket-serial'
									maxLength={100}
									value={serialNumber}
									onChange={(event) => setSerialNumber(event.target.value)}
									onBlur={() => void runCheck({ serialNumber: serialNumber.trim() || undefined, projectId: projectId || undefined })}
								/>
							</FormField>
							<div className='flex items-end'>
								{check && (
									<div className='flex flex-col gap-1 text-sm' aria-live='polite'>
										<Badge variant={check.inWarranty ? 'default' : 'outline'}>
											{check.inWarranty ? t('projects:ticket.inWarranty') : t('projects:ticket.outOfWarranty')}
										</Badge>
										{check.warrantyEndsOn && (
											<span className='text-muted-foreground'>
												{check.warrantyCode ? `${check.warrantyCode} · ` : ''}
												{check.warrantySource === 'serial'
													? `${t('projects:ticket.sourceSerial')} · `
													: check.warrantySource === 'product'
														? `${t('projects:ticket.sourceProduct')} · `
														: ''}
												{t('projects:ticket.until', { date: formatBusinessDate(check.warrantyEndsOn, i18n.language) })}
											</span>
										)}
									</div>
								)}
							</div>
							{/* FU10: no warranty never blocks the ticket; it is flagged as paid. */}
							{check && !check.inWarranty && (
								<div
									role='status'
									className='rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 sm:col-span-2 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200'
								>
									{check.serialKnown === false
										? t('projects:ticket.paidUnknownSerial')
										: check.warrantyEndsOn
											? t('projects:ticket.paidExpired', { date: formatBusinessDate(check.warrantyEndsOn, i18n.language) })
											: t('projects:ticket.paidNoWarranty')}
								</div>
							)}
							<FormField id='ticket-customer' label={t('projects:ticket.customer')} required error={errors['ticket-customer']}>
								<CustomerCombobox
									id='ticket-customer'
									placeholder={t('projects:ticket.pickCustomer')}
									invalid={Boolean(errors['ticket-customer'])}
									value={customerId}
									onChange={(next) => {
										setCustomerId(next);
										setProjectId('');
									}}
								/>
							</FormField>
							<FormField
								id='ticket-project'
								label={t('projects:ticket.project')}
								optional
								description={customerId ? undefined : t('projects:ticket.projectHint')}
							>
								<OptionCombobox
									id='ticket-project'
									placeholder={t('projects:ticket.noProject')}
									disabled={!customerId}
									options={customerProjects.map((project) => ({ id: project.id, label: `${project.code} — ${project.title}` }))}
									value={projectId}
									onChange={(next) => {
										setProjectId(next);
										void runCheck({ serialNumber: serialNumber.trim() || undefined, projectId: next || undefined });
									}}
								/>
							</FormField>
							<FormField id='ticket-device' label={t('projects:ticket.device')} optional className='sm:col-span-2'>
								<Input id='ticket-device' maxLength={300} value={deviceDescription} onChange={(event) => setDeviceDescription(event.target.value)} />
							</FormField>
							<FormField id='ticket-reporter' label={t('projects:ticket.reporter')} required error={errors['ticket-reporter']}>
								<Input
									id='ticket-reporter'
									maxLength={200}
									aria-invalid={Boolean(errors['ticket-reporter'])}
									value={reporterName}
									onChange={(event) => setReporterName(event.target.value)}
								/>
							</FormField>
							<FormField id='ticket-contact' label={t('projects:ticket.contact')} optional>
								<Input id='ticket-contact' type='tel' maxLength={200} value={reporterContact} onChange={(event) => setReporterContact(event.target.value)} />
							</FormField>
							<FormField id='ticket-channel' label={t('projects:ticket.channel')} required>
								<Select value={channel} onValueChange={(value: string | null) => setChannel(value as TTicketChannel)}>
									<SelectTrigger id='ticket-channel' className='w-full'>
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
							<FormField id='ticket-complaint' label={t('projects:ticket.complaint')} required className='sm:col-span-2' error={errors['ticket-complaint']}>
								<Textarea
									id='ticket-complaint'
									rows={4}
									maxLength={4000}
									aria-invalid={Boolean(errors['ticket-complaint'])}
									value={complaint}
									onChange={(event) => setComplaint(event.target.value)}
								/>
							</FormField>
						</FieldGroup>
					</CardContent>
					<CardFooter className='justify-end gap-2'>
						<Button type='button' variant='outline' onClick={() => onOpenChange(false)}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={busy}>
							{t('projects:tickets.submit')}
						</Button>
					</CardFooter>
				</Card>
			</form>
		</FormDialog>
	);
}
