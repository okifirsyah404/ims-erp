import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardFooter } from '@ims-erp/ui/components/card';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { FieldGroup } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { OptionCombobox } from '@/components/form/option-combobox';
import { acceptOrFocus, causeMessage, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';
import { toast } from '@/components/toast';
import { FormDialog } from '@/components/form/form-dialog';
import { formatIdr } from '@/lib/format';
import { createProject, openDealsQueryOptions, projectStaffQueryOptions } from '@/lib/project-api';

/**
 * Create-project dialog from an open deal (sales order).
 *
 * @remarks
 * P7-6 pattern (U-7e, F48): one searchable deal picker (no separate search
 * box), deal and PIC required and checked on submit (the button is never
 * disabled for empty fields), and a refused save stays on the dialog.
 */
export function ProjectCreateDialog({
	open: dialogOpen,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { t } = useTranslation(['projects', 'common']);
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const deals = useQuery(openDealsQueryOptions());
	const staff = useQuery(projectStaffQueryOptions());
	const [orderId, setOrderId] = useState('');
	const [picUserId, setPicUserId] = useState('');
	const [siteName, setSiteName] = useState('');
	const [targetStartDate, setTargetStartDate] = useState('');
	const [targetEndDate, setTargetEndDate] = useState('');
	const [notes, setNotes] = useState('');
	const [submitting, setSubmitting] = useState(false);
	const [errors, setErrors] = useState<TFormErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const open = (deals.data ?? []).filter((deal) => !deal.hasProject);
	const deal = deals.data?.find((row) => row.id === orderId);

	function validate(): TFormErrors {
		return {
			'project-deal': orderId ? undefined : t('common:formError.required', { label: t('projects:field.deal') }),
			'project-pic': picUserId ? undefined : t('common:formError.required', { label: t('projects:field.pic') }),
			'project-end':
				targetStartDate && targetEndDate && targetEndDate < targetStartDate
					? t('common:formError.dateOrder', { label: t('projects:field.targetEnd'), other: t('projects:field.targetStart') })
					: undefined,
		};
	}

	return (
		<FormDialog
			open={dialogOpen}
			onOpenChange={onOpenChange}
			title={t('projects:new.title')}
			description={t('projects:new.hint')}
			className='sm:max-w-3xl'
		>
			<form
				noValidate
				onSubmit={async (event) => {
					event.preventDefault();
					setFormMessage(null);
					if (!acceptOrFocus(validate(), setErrors)) return;
					setSubmitting(true);
					try {
						const created = await createProject({
							orderId,
							picUserId,
							siteName: siteName.trim() || null,
							targetStartDate: targetStartDate || null,
							targetEndDate: targetEndDate || null,
							notes: notes.trim() || null,
						});
						await queryClient.invalidateQueries({ queryKey: ['projects'] });
						toast.success(t('projects:new.created'));
						onOpenChange(false);
						void navigate({ to: '/projects/$projectId', params: { projectId: created.id } });
					} catch (cause) {
						setFormMessage(causeMessage(cause, t('common:error.failed')));
					} finally {
						setSubmitting(false);
					}
				}}
			>
				<Card>
					<CardContent className='flex flex-col gap-4'>
						<RequiredLegend />
						<FormErrorSummary items={summaryItems(errors)} formMessage={formMessage} />
						<FieldGroup className='grid gap-4 sm:grid-cols-2'>
							<FormField
								id='project-deal'
								label={t('projects:field.deal')}
								required
								className='sm:col-span-2'
								description={deals.data && open.length === 0 ? t('projects:new.noDeals') : undefined}
								error={errors['project-deal']}
							>
								<OptionCombobox
									id='project-deal'
									placeholder={t('projects:new.pickDeal')}
									invalid={Boolean(errors['project-deal'])}
									options={open.map((row) => ({ id: row.id, label: `${row.code} — ${row.customerName}`, hint: `${row.quotationCode} · ${row.title}` }))}
									value={orderId}
									onChange={setOrderId}
								/>
							</FormField>
							{deal && (
								<div className='rounded-md bg-muted p-3 text-sm sm:col-span-2'>
									<div className='font-medium'>{deal.title}</div>
									<div className='text-muted-foreground'>
										{deal.customerName} · {formatIdr(deal.grandTotal)}
									</div>
								</div>
							)}
							<FormField id='project-pic' label={t('projects:field.pic')} required error={errors['project-pic']}>
								<OptionCombobox
									id='project-pic'
									placeholder={t('projects:new.pickPic')}
									invalid={Boolean(errors['project-pic'])}
									options={(staff.data?.pics ?? []).map((person) => ({ id: person.userId, label: person.name }))}
									value={picUserId}
									onChange={setPicUserId}
								/>
							</FormField>
							<FormField id='project-site' label={t('projects:field.site')} optional>
								<Input id='project-site' maxLength={200} value={siteName} onChange={(event) => setSiteName(event.target.value)} />
							</FormField>
							<FormField id='project-start' label={t('projects:field.targetStart')} optional>
								<DatePicker id='project-start' value={targetStartDate} onChange={setTargetStartDate} />
							</FormField>
							<FormField id='project-end' label={t('projects:field.targetEnd')} optional error={errors['project-end']}>
								<DatePicker
									id='project-end'
									min={targetStartDate || undefined}
									value={targetEndDate}
									onChange={setTargetEndDate}
								/>
							</FormField>
							<FormField id='project-notes' label={t('projects:field.notes')} optional className='sm:col-span-2'>
								<Textarea id='project-notes' rows={3} maxLength={4000} value={notes} onChange={(event) => setNotes(event.target.value)} />
							</FormField>
						</FieldGroup>
					</CardContent>
					<CardFooter className='justify-end gap-2'>
						<Button type='button' variant='outline' onClick={() => onOpenChange(false)}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={submitting}>
							{t('projects:new.submit')}
						</Button>
					</CardFooter>
				</Card>
			</form>
		</FormDialog>
	);
}
