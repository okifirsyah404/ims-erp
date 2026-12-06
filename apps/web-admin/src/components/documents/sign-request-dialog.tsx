import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import { Input } from '@ims-erp/ui/components/input';
import { DocumentPreviewById } from '@/components/documents/document-preview';
import { toast } from '@/components/toast';
import { formatDateTime } from '@/lib/format';
import {
	SIGNATURE_METHODS,
	declineSignatureRequest,
	signSignatureRequest,
	type TSignatureMethod,
	type TSignatureRequest,
} from '@/lib/signature-api';

/**
 * "Sign" on a request addressed to me (U-25, RU-21 and decision 2a): the
 * document preview on the left, the method per request on the right, so the
 * document is read before it is signed. Declining needs a reason.
 *
 * @remarks
 * Render it with `key={request?.id}` so every request starts from a fresh
 * method and reason.
 */
export function SignRequestDialog({
	request,
	onOpenChange,
}: {
	/** The request to act on; `null` keeps the dialog closed. */
	request: TSignatureRequest | null;
	onOpenChange: (open: boolean) => void;
}) {
	const { t, i18n } = useTranslation(['signatures', 'common']);
	const queryClient = useQueryClient();
	const [method, setMethod] = useState<TSignatureMethod>('electronic');
	const [declining, setDeclining] = useState(false);
	const [reason, setReason] = useState('');

	const done = async (message: string) => {
		await queryClient.invalidateQueries({ queryKey: ['documents'] });
		onOpenChange(false);
		toast.success(message);
	};

	const signMutation = useMutation({
		mutationFn: (id: string) => signSignatureRequest(id, method),
		onSuccess: () => done(t('signatures:signed')),
		onError: (error: Error) => toast.error(error.message),
	});
	const declineMutation = useMutation({
		mutationFn: ({ id, text }: { id: string; text: string }) => declineSignatureRequest(id, text),
		onSuccess: () => done(t('signatures:declined')),
		onError: (error: Error) => toast.error(error.message),
	});
	const busy = signMutation.isPending || declineMutation.isPending;

	return (
		<Dialog open={request !== null} onOpenChange={onOpenChange}>
			<DialogContent className='sm:max-w-6xl'>
				<DialogHeader>
					<DialogTitle>{t('signatures:signDialogTitle')}</DialogTitle>
					<DialogDescription>
						{request
							? `${request.documentCode ?? request.documentId}${request.documentTitle ? ` · ${request.documentTitle}` : ''}`
							: null}
					</DialogDescription>
				</DialogHeader>
				{request && (
					<div className='grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]'>
						<DocumentPreviewById documentId={request.documentId} className='h-[65vh]' />
						<div className='flex flex-col gap-4'>
							<p className='text-sm text-muted-foreground'>{t('signatures:signDialogDescription')}</p>
							<div className='rounded-md border p-3 text-sm'>
								<div>{t('signatures:requestedBy', { name: request.requestedByName ?? '—' })}</div>
								<div className='text-xs text-muted-foreground'>
									{formatDateTime(request.createdAt, i18n.language)}
									{request.expiresAt
										? ` · ${t('signatures:dueOn')} ${formatDateTime(request.expiresAt, i18n.language)}`
										: ''}
								</div>
								{request.note && <p className='mt-2'>{request.note}</p>}
							</div>
							<fieldset className='flex flex-col gap-2'>
								<legend className='mb-1 text-xs text-muted-foreground'>{t('signatures:method')}</legend>
								{SIGNATURE_METHODS.map((option) => (
									<label
										key={option}
										className={`flex cursor-pointer gap-3 rounded-md border p-3 ${method === option ? 'border-primary bg-primary/5' : ''}`}
									>
										<input
											type='radio'
											name='signature-method'
											className='mt-1'
											value={option}
											checked={method === option}
											onChange={() => setMethod(option)}
										/>
										<span>
											<span className='block text-sm font-medium'>
												{t(`signatures:methodOption.${option}`)}
											</span>
											<span className='block text-xs text-muted-foreground'>
												{t(`signatures:methodHint.${option}`)}
											</span>
										</span>
									</label>
								))}
							</fieldset>
							{declining && (
								<div className='flex flex-col gap-1'>
									<span className='text-xs text-muted-foreground'>{t('signatures:declineReason')}</span>
									<Input
										value={reason}
										placeholder={t('signatures:declineReasonPlaceholder')}
										onChange={(event) => setReason(event.target.value)}
									/>
									{reason.trim().length === 0 && (
										<span className='text-xs text-muted-foreground'>{t('signatures:declineRequired')}</span>
									)}
								</div>
							)}
						</div>
					</div>
				)}
				<DialogFooter>
					{declining ? (
						<>
							<Button variant='outline' onClick={() => setDeclining(false)}>
								{t('common:action.cancel')}
							</Button>
							<Button
								variant='destructive'
								disabled={busy || reason.trim().length === 0}
								onClick={() => request && declineMutation.mutate({ id: request.id, text: reason.trim() })}
							>
								{t('signatures:decline')}
							</Button>
						</>
					) : (
						<>
							<Button variant='outline' disabled={busy} onClick={() => setDeclining(true)}>
								{t('signatures:decline')}
							</Button>
							<Button disabled={busy} onClick={() => request && signMutation.mutate(request.id)}>
								{t('signatures:sign')}
							</Button>
						</>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
