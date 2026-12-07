import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CircleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { SectionSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';
import { useConfirm } from '@/components/confirm-dialog';
import {
	deleteMySignatureImage,
	mySignatureImageQueryOptions,
	uploadMySignatureImage,
} from '@/lib/signature-api';
import { usePermission } from '@/lib/use-permission';

type TFeedback = { tone: 'success' | 'error'; message: string } | null;

/**
 * "Signature image" on the account page (U-25 item 3, moved from the old
 * My Signature page): the caller's own image with upload feedback, a local
 * preview while the upload runs and an inline success or error line.
 * Hidden for a user who cannot sign (`document.signature_sign`).
 */
export function SignatureImageCard({ id }: { id: string }) {
	const { t } = useTranslation(['signatures', 'common']);
	const queryClient = useQueryClient();
	const canSign = usePermission('document.signature_sign');
	const fileInput = useRef<HTMLInputElement>(null);
	const [localPreview, setLocalPreview] = useState<string | null>(null);
	const [feedback, setFeedback] = useState<TFeedback>(null);

	const image = useQuery({ ...mySignatureImageQueryOptions(), enabled: canSign });

	// Release the object URL of the local preview when it is replaced.
	useEffect(() => {
		if (!localPreview) return;
		return () => URL.revokeObjectURL(localPreview);
	}, [localPreview]);

	const invalidate = () => queryClient.invalidateQueries({ queryKey: ['documents', 'signatures'] });

	const uploadMutation = useMutation({
		mutationFn: uploadMySignatureImage,
		onSuccess: async () => {
			await invalidate();
			setLocalPreview(null);
			setFeedback({ tone: 'success', message: t('signatures:imageSavedHint') });
			toast.success(t('signatures:imageUploaded'));
		},
		onError: (error: Error) => {
			setLocalPreview(null);
			setFeedback({ tone: 'error', message: t('signatures:imageUploadFailed', { message: error.message }) });
			toast.error(error.message);
		},
	});

	const confirm = useConfirm();
	const removeMutation = useMutation({
		mutationFn: deleteMySignatureImage,
		onSuccess: async () => {
			await invalidate();
			setFeedback(null);
			toast.success(t('signatures:imageRemoved'));
		},
		onError: (error: Error) => toast.error(error.message),
	});

	if (!canSign) return null;

	const shown = localPreview ?? image.data ?? null;

	return (
		<section id={id} className='scroll-mt-4'>
			<Card>
				<CardHeader>
					<CardTitle>{t('signatures:imageTitle')}</CardTitle>
					<CardDescription>{t('signatures:imageHint')}</CardDescription>
				</CardHeader>
				<CardContent className='flex flex-col gap-3'>
					{image.isPending && !localPreview ? (
						<SectionSkeleton lines={2} />
					) : image.isError ? (
						<ErrorState error={image.error} size='sm' />
					) : shown ? (
						<div className='flex h-28 items-center justify-center rounded-md border bg-white p-2'>
							<img
								src={shown}
								alt={t('signatures:imageTitle')}
								className={`max-h-24 w-auto object-contain ${uploadMutation.isPending ? 'opacity-50' : ''}`}
							/>
						</div>
					) : (
						<EmptyState title={t('signatures:imageEmpty')} size='sm' />
					)}
					{feedback && (
						<p
							role='status'
							className={`flex items-center gap-2 text-sm ${feedback.tone === 'success' ? 'text-emerald-600' : 'text-destructive'}`}
						>
							{feedback.tone === 'success' ? (
								<CheckCircle2 className='size-4' />
							) : (
								<CircleAlert className='size-4' />
							)}
							{feedback.message}
						</p>
					)}
					<input
						ref={fileInput}
						type='file'
						accept='image/png,image/jpeg,image/webp'
						className='hidden'
						onChange={(event) => {
							const file = event.target.files?.[0];
							if (file) {
								setFeedback(null);
								setLocalPreview(URL.createObjectURL(file));
								uploadMutation.mutate(file);
							}
							event.target.value = '';
						}}
					/>
					<div className='flex gap-2'>
						<Button
							variant='outline'
							size='sm'
							disabled={uploadMutation.isPending}
							onClick={() => fileInput.current?.click()}
						>
							{uploadMutation.isPending
								? t('common:action.saving')
								: image.data
									? t('signatures:replaceImage')
									: t('signatures:uploadImage')}
						</Button>
						{image.data && (
							<Button
								variant='ghost'
								size='sm'
								disabled={removeMutation.isPending || uploadMutation.isPending}
								onClick={async () => {
									// U-13: removing the image is not undoable.
									if (await confirm({ title: t('signatures:removeImageConfirm'), destructive: true }))
										removeMutation.mutate();
								}}
							>
								{t('signatures:removeImage')}
							</Button>
						)}
					</div>
				</CardContent>
			</Card>
		</section>
	);
}
