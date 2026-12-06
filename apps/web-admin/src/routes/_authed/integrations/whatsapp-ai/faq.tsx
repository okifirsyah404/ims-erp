import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Field, FieldGroup } from '@ims-erp/ui/components/field';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { acceptOrFocus, causeMessage, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';
import { Input } from '@ims-erp/ui/components/input';
import { Textarea } from '@ims-erp/ui/components/textarea';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { Pencil, Trash2 } from 'lucide-react';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { useConfirm } from '@/components/confirm-dialog';
import { toast } from '@/components/toast';
import { usePermission } from '@/lib/use-permission';
import { createFaq, faqQueryOptions, removeFaq, type TFaqEntry, type TFaqInput, updateFaq } from '@/lib/whatsapp-api';

/** `/integrations/whatsapp-ai/faq` — the answers the WhatsApp assistant may use (M04 stage 2). */
export const Route = createFileRoute('/_authed/integrations/whatsapp-ai/faq')({
	component: FaqPage,
});

function FaqPage() {
	const { t } = useTranslation(['integrations', 'common']);
	const queryClient = useQueryClient();
	const confirm = useConfirm();
	const canManage = usePermission('whatsapp.manage_faq');
	const { data, isPending, isError, error } = useQuery(faqQueryOptions());
	const [editing, setEditing] = useState<{ entry: TFaqEntry | null } | null>(null);
	const [busy, setBusy] = useState(false);

	const run = useCallback(
		async (work: () => Promise<unknown>, done: string) => {
			setBusy(true);
			try {
				await work();
				await queryClient.invalidateQueries({ queryKey: ['whatsapp', 'faq'] });
				toast.success(done);
				return true;
			} catch (cause) {
				toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
				return false;
			} finally {
				setBusy(false);
			}
		},
		[queryClient, t],
	);

	const columns = useMemo<ColumnDef<DataTableFeatures, TFaqEntry, CellData>[]>(
		() => [
			{
				accessorKey: 'question',
				header: t('integrations:faq.question'),
				meta: { cellClassName: 'max-w-64 font-medium' },
			},
			{
				accessorKey: 'answer',
				header: t('integrations:faq.answer'),
				meta: { cellClassName: 'max-w-96 truncate text-sm' },
			},
			{
				id: 'state',
				header: t('integrations:faq.state'),
				cell: ({ row }) => (
					<Badge variant={row.original.isActive ? 'default' : 'outline'}>
						{row.original.isActive ? t('integrations:faq.active') : t('integrations:faq.inactive')}
					</Badge>
				),
			},
			{
				id: 'actions',
				header: () => <span className='sr-only'>{t('common:action.actions')}</span>,
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RowActions
						label={t('common:action.actions')}
						actions={[
							{
								key: 'edit',
								label: t('integrations:faq.edit'),
								icon: Pencil,
								hidden: !canManage,
								onSelect: () => setEditing({ entry: row.original }),
							},
							{
								key: 'remove',
								label: t('integrations:faq.remove'),
								icon: Trash2,
								destructive: true,
								disabled: busy,
								hidden: !canManage,
								onSelect: async () => {
									if (await confirm({ title: t('integrations:faq.confirmRemove'), destructive: true })) {
										void run(() => removeFaq(row.original.id), t('integrations:faq.removed'));
									}
								},
							},
						]}
					/>
				),
			},
		],
		[t, busy, canManage, confirm, run],
	);

	return (
		<div className='flex flex-col gap-6 p-6'>
			<div className='flex flex-wrap items-start justify-between gap-2'>
				<div>
					<Link to='/integrations/whatsapp-ai' className='text-sm text-muted-foreground hover:underline'>
						← {t('integrations:whatsapp.title')}
					</Link>
					<h1 className='text-2xl font-bold'>{t('integrations:faq.title')}</h1>
					<p className='text-sm text-muted-foreground'>{t('integrations:faq.description')}</p>
				</div>
				{canManage && <Button onClick={() => setEditing({ entry: null })}>{t('integrations:faq.new')}</Button>}
			</div>
			<DataTableCard>
				{isError ? (
					<ErrorState error={error} />
				) : !isPending && data.length === 0 ? (
					<EmptyState title={t('integrations:faq.empty')} />
				) : (
					<DataTable columns={columns} data={data ?? []} getRowId={(row) => row.id} loading={isPending} sortable />
				)}
			</DataTableCard>
			{editing && (
				<FaqDialog
					entry={editing.entry}
					onClose={() => setEditing(null)}
					onSave={async (input) => {
						// A refusal rejects; the dialog keeps it on screen (P7-6).
						await (editing.entry ? updateFaq(editing.entry.id, input) : createFaq(input));
						await queryClient.invalidateQueries({ queryKey: ['whatsapp', 'faq'] });
						toast.success(t('integrations:faq.saved'));
						setEditing(null);
					}}
				/>
			)}
		</div>
	);
}

/**
 * Add or edit an FAQ answer (U-7c, F99), P7-6 pattern: question and answer
 * are required and checked on submit (Save is never disabled for empty
 * fields), and a refused save stays on the dialog.
 */
function FaqDialog({ entry, onClose, onSave }: { entry: TFaqEntry | null; onClose: () => void; onSave: (input: TFaqInput) => Promise<void> }) {
	const { t } = useTranslation(['integrations', 'common']);
	const [question, setQuestion] = useState(entry?.question ?? '');
	const [answer, setAnswer] = useState(entry?.answer ?? '');
	const [keywords, setKeywords] = useState(entry?.keywords ?? '');
	const [isActive, setIsActive] = useState(entry?.isActive ?? true);
	const [sortOrder, setSortOrder] = useState(String(entry?.sortOrder ?? 0));
	const [errors, setErrors] = useState<TFormErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	function validate(): TFormErrors {
		const order = Number(sortOrder);
		const orderLabel = t('integrations:faq.order');
		return {
			'faq-question': question.trim() ? undefined : t('common:formError.required', { label: t('integrations:faq.question') }),
			'faq-answer': answer.trim() ? undefined : t('common:formError.required', { label: t('integrations:faq.answer') }),
			'faq-order':
				sortOrder.trim() && (!Number.isInteger(order) || order < 0)
					? t('common:formError.notNegative', { label: orderLabel })
					: order > 10000
						? t('common:formError.max', { label: orderLabel, max: 10000 })
						: undefined,
		};
	}

	return (
		<Dialog open onOpenChange={(next) => !next && onClose()}>
			<DialogContent className='sm:max-w-xl'>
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
								question: question.trim(),
								answer: answer.trim(),
								keywords: keywords.trim() || null,
								isActive,
								sortOrder: Number(sortOrder) || 0,
							});
						} catch (cause) {
							setFormMessage(causeMessage(cause, t('common:error.failed')));
						} finally {
							setBusy(false);
						}
					}}
				>
					<DialogHeader>
						<DialogTitle>{entry ? t('integrations:faq.edit') : t('integrations:faq.new')}</DialogTitle>
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={summaryItems(errors)} formMessage={formMessage} />
					<FieldGroup>
						<FormField id='faq-question' label={t('integrations:faq.question')} required error={errors['faq-question']}>
							<Input
								id='faq-question'
								maxLength={300}
								aria-invalid={Boolean(errors['faq-question'])}
								value={question}
								onChange={(event) => setQuestion(event.target.value)}
							/>
						</FormField>
						<FormField
							id='faq-answer'
							label={t('integrations:faq.answer')}
							required
							description={t('integrations:faq.answerHint')}
							error={errors['faq-answer']}
						>
							<Textarea
								id='faq-answer'
								maxLength={4000}
								rows={5}
								aria-invalid={Boolean(errors['faq-answer'])}
								value={answer}
								onChange={(event) => setAnswer(event.target.value)}
							/>
						</FormField>
						<FormField id='faq-keywords' label={t('integrations:faq.keywords')} optional description={t('integrations:faq.keywordsHint')}>
							<Input id='faq-keywords' maxLength={500} value={keywords} onChange={(event) => setKeywords(event.target.value)} />
						</FormField>
						<div className='grid gap-4 sm:grid-cols-2'>
							<FormField id='faq-order' label={t('integrations:faq.order')} optional error={errors['faq-order']}>
								<Input
									id='faq-order'
									type='number'
									min='0'
									max='10000'
									step='1'
									inputMode='numeric'
									aria-invalid={Boolean(errors['faq-order'])}
									value={sortOrder}
									onChange={(event) => setSortOrder(event.target.value)}
								/>
							</FormField>
							<Field orientation='horizontal' className='self-end pb-2'>
								<Checkbox id='faq-active' checked={isActive} onCheckedChange={(checked) => setIsActive(checked === true)} />
								<FieldLabel htmlFor='faq-active'>{t('integrations:faq.activeLabel')}</FieldLabel>
							</Field>
						</div>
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
