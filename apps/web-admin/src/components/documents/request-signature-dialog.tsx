import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import {
	Combobox,
	ComboboxChip,
	ComboboxChips,
	ComboboxChipsInput,
	ComboboxContent,
	ComboboxEmpty,
	ComboboxItem,
	ComboboxList,
	ComboboxValue,
	useComboboxAnchor,
} from '@ims-erp/ui/components/combobox';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { DocumentPreviewById } from '@/components/documents/document-preview';
import { SearchableSelect } from '@/components/inventory/searchable-select';
import { toast } from '@/components/toast';
import { documentDetailQueryOptions, documentsQueryOptions } from '@/lib/documents-api';
import { organizationMembersQueryOptions } from '@/lib/organization-api';
import { createSignatureRequests } from '@/lib/signature-api';
import { useActiveOrganizationId } from '@/lib/use-active-organization';

function isoDate(date: Date): string {
	const pad = (part: number) => String(part).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** `days` working days (Monday to Friday) after today, as `YYYY-MM-DD`. */
function addWorkingDays(from: Date, days: number): string {
	const date = new Date(from);
	let left = days;
	while (left > 0) {
		date.setDate(date.getDate() + 1);
		const weekday = date.getDay();
		if (weekday !== 0 && weekday !== 6) left -= 1;
	}
	return isoDate(date);
}

/** A signing deadline is at least tomorrow: today or earlier makes no sense. */
function tomorrowIso(): string {
	const date = new Date();
	date.setDate(date.getDate() + 1);
	return isoDate(date);
}

/** `YYYY-MM-DD` at the end of that day, as an instant the backend accepts. */
function endOfDay(value: string): string | null {
	const [year, month, day] = value.split('-').map(Number);
	if (!year || !month || !day) return null;
	// 23:59:59.999 local: the request stays actionable through the whole day.
	return new Date(year, month - 1, day, 23, 59, 59, 999).toISOString();
}

type TSigner = { userId: string; name: string };

/**
 * "Request signature" as a wide dialog (U-25, RU-21): document and signers
 * through searchable pickers, a note and a due date that defaults to three
 * working days from today. The chosen document is previewed on the right.
 *
 * @remarks
 * Render it with a `key` that changes with `initialDocumentId`, so a dialog
 * opened for another document starts from that document.
 */
export function RequestSignatureDialog({
	open,
	initialDocumentId,
	onOpenChange,
}: {
	open: boolean;
	/** Preselected document, e.g. from a Files row. */
	initialDocumentId?: string;
	onOpenChange: (open: boolean) => void;
}) {
	const { t } = useTranslation(['signatures', 'common']);
	const queryClient = useQueryClient();
	const organizationId = useActiveOrganizationId();
	const signerAnchor = useComboboxAnchor();

	const [documentId, setDocumentId] = useState(initialDocumentId ?? '');
	const [signers, setSigners] = useState<TSigner[]>([]);
	const [note, setNote] = useState('');
	const [expiresOn, setExpiresOn] = useState(() => addWorkingDays(new Date(), 3));
	const [documentSearch, setDocumentSearch] = useState('');
	const [minExpiry] = useState(tomorrowIso);
	const [firstYear] = useState(() => new Date().getFullYear());

	const documents = useQuery({
		...documentsQueryOptions({ page: 1, limit: 50, search: documentSearch || undefined }),
		enabled: open,
	});
	const chosen = useQuery({ ...documentDetailQueryOptions(documentId), enabled: open && Boolean(documentId) });
	const members = useQuery({
		...organizationMembersQueryOptions(organizationId ?? '', 1, 100),
		enabled: open && Boolean(organizationId),
	});

	const documentOptions = useMemo(() => {
		const options = (documents.data?.data ?? [])
			.filter((document) => document.status !== 'void')
			.map((document) => ({ value: document.id, label: `${document.code} · ${document.title}` }));
		// A preselected document outside the first search page still has a label.
		if (chosen.data && !options.some((option) => option.value === chosen.data.id)) {
			options.unshift({ value: chosen.data.id, label: `${chosen.data.code} · ${chosen.data.title}` });
		}
		return options;
	}, [documents.data, chosen.data]);

	const signerOptions = useMemo<TSigner[]>(
		() =>
			(members.data?.data ?? []).map((member) => ({
				userId: member.userId,
				name: member.user?.name ?? member.userId,
			})),
		[members.data],
	);

	const reset = () => {
		setDocumentId(initialDocumentId ?? '');
		setSigners([]);
		setNote('');
		setExpiresOn(addWorkingDays(new Date(), 3));
		setDocumentSearch('');
	};

	const createMutation = useMutation({
		mutationFn: createSignatureRequests,
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: ['documents'] });
			reset();
			onOpenChange(false);
			toast.success(t('signatures:requestCreated'));
		},
		onError: (error: Error) => toast.error(error.message),
	});

	const submit = () => {
		const deadline = endOfDay(expiresOn);
		if (!deadline || !documentId) return;
		createMutation.mutate({
			documentId,
			signerUserIds: signers.map((signer) => signer.userId),
			note: note.trim() || null,
			expiresAt: deadline,
		});
	};

	const canSubmit = Boolean(documentId) && signers.length > 0 && !createMutation.isPending;

	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (!next) reset();
				onOpenChange(next);
			}}
		>
			<DialogContent className='sm:max-w-6xl'>
				<DialogHeader>
					<DialogTitle>{t('signatures:requestTitle')}</DialogTitle>
					<DialogDescription>{t('signatures:requestDialogDescription')}</DialogDescription>
				</DialogHeader>
				<div className='grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]'>
					<div className='flex flex-col gap-4'>
						<div className='flex flex-col gap-1'>
							<span className='text-xs text-muted-foreground'>{t('signatures:document')}</span>
							<SearchableSelect
								value={documentId || null}
								options={documentOptions}
								loading={documents.isPending}
								placeholder={t('signatures:documentPlaceholder')}
								emptyLabel={t('signatures:noDocumentMatch')}
								onSearch={setDocumentSearch}
								onChange={(value) => setDocumentId(value ?? '')}
							/>
						</div>

						<div className='flex flex-col gap-1'>
							<span className='text-xs text-muted-foreground'>{t('signatures:signers')}</span>
							<Combobox<TSigner, true>
								multiple
								items={signerOptions}
								value={signers}
								onValueChange={(next) => setSigners(next)}
								isItemEqualToValue={(item, candidate) => item.userId === candidate.userId}
							>
								<ComboboxChips ref={signerAnchor} className='w-full'>
									<ComboboxValue>
										{(selected: TSigner[]) => (
											<>
												{selected.map((signer) => (
													<ComboboxChip key={signer.userId}>{signer.name}</ComboboxChip>
												))}
												<ComboboxChipsInput placeholder={t('signatures:signersPlaceholder')} />
											</>
										)}
									</ComboboxValue>
								</ComboboxChips>
								<ComboboxContent anchor={signerAnchor}>
									<ComboboxList>
										<ComboboxEmpty>{t('signatures:noSignerMatch')}</ComboboxEmpty>
										{signerOptions.map((signer) => (
											<ComboboxItem key={signer.userId} value={signer}>
												{signer.name}
											</ComboboxItem>
										))}
									</ComboboxList>
								</ComboboxContent>
							</Combobox>
							<p className='text-xs text-muted-foreground'>{t('signatures:signersHint')}</p>
						</div>

						<div className='flex flex-col gap-1'>
							<span className='text-xs text-muted-foreground'>{t('signatures:note')}</span>
							<Textarea
								rows={3}
								value={note}
								placeholder={t('signatures:notePlaceholder')}
								onChange={(event) => setNote(event.target.value)}
							/>
						</div>

						<div className='flex flex-col gap-1'>
							<span className='text-xs text-muted-foreground'>{t('signatures:expiresOn')}</span>
							<DatePicker
								value={expiresOn}
								onChange={setExpiresOn}
								min={minExpiry}
								fromYear={firstYear}
								toYear={firstYear + 2}
								required
							/>
							<p className='text-xs text-muted-foreground'>{t('signatures:expiresOnHint')}</p>
						</div>
					</div>
					<div>
						{documentId ? (
							<DocumentPreviewById documentId={documentId} className='h-[60vh]' />
						) : (
							<div className='flex h-[60vh] items-center justify-center rounded-md border border-dashed text-sm text-muted-foreground'>
								{t('signatures:pickDocumentForPreview')}
							</div>
						)}
					</div>
				</div>
				<DialogFooter>
					<Button
						variant='outline'
						onClick={() => {
							reset();
							onOpenChange(false);
						}}
					>
						{t('common:action.cancel')}
					</Button>
					<Button disabled={!canSubmit} onClick={submit}>
						{t('signatures:sendRequest')}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
