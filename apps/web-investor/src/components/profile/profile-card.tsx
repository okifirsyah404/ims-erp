import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { ImageDropzone } from '@/components/image-dropzone';
import { toast } from '@/components/toast';
import {
	portalAccountQueryOptions,
	removeAccountPhoto,
	type TPortalAccount,
	uploadAccountPhoto,
} from '@/lib/portal-api';

/**
 * The investor's own profile card, laid out like web-admin's `/profiles`
 * editor: the photo leads (click or drop to pick, saved with the footer
 * button), the account identity sits beside it.
 *
 * @remarks
 * Only the photo is editable. Name, username and email belong to the login the
 * owner invited; the contact data card below says to ask the owner for
 * changes. The header avatar reads the same cached account, so it follows a
 * save at once.
 */
export function ProfileCard({ account }: { account: TPortalAccount }) {
	const { t } = useTranslation(['investor', 'common']);
	const queryClient = useQueryClient();
	const [imageFile, setImageFile] = useState<File | null>(null);

	// Object URL preview for the picked image; revoked when it is replaced.
	const pickedPreviewUrl = useMemo(() => (imageFile ? URL.createObjectURL(imageFile) : null), [imageFile]);
	useEffect(() => {
		if (!pickedPreviewUrl) return;
		return () => URL.revokeObjectURL(pickedPreviewUrl);
	}, [pickedPreviewUrl]);

	const afterChange = (updated: TPortalAccount, message: string) => {
		queryClient.setQueryData(portalAccountQueryOptions.queryKey, updated);
		setImageFile(null);
		toast.success(message);
	};

	const save = useMutation({
		mutationFn: (file: File) => uploadAccountPhoto(file),
		onSuccess: (updated) => afterChange(updated, t('profile.photoSaved')),
		onError: (error) => toast.error(error instanceof Error ? error.message : t('common:error.failed')),
	});
	const remove = useMutation({
		mutationFn: removeAccountPhoto,
		onSuccess: (updated) => afterChange(updated, t('profile.photoRemoved')),
		onError: (error) => toast.error(error instanceof Error ? error.message : t('common:error.failed')),
	});
	const pending = save.isPending || remove.isPending;

	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				if (imageFile && !pending) save.mutate(imageFile);
			}}
		>
			<Card size='sm'>
				<CardHeader>
					<CardTitle>{t('profile.title')}</CardTitle>
					<CardDescription>{t('profile.description')}</CardDescription>
				</CardHeader>
				<CardContent>
					<div className='flex flex-col gap-5 sm:flex-row sm:items-start'>
						<div className='flex flex-col items-center gap-1.5 sm:w-36'>
							<ImageDropzone
								previewUrl={pickedPreviewUrl ?? account.image}
								busy={save.isPending}
								disabled={pending}
								label={t('profile.photo')}
								hint={t('profile.photoHint')}
								onSelect={setImageFile}
								onReject={(reason) =>
									toast.error(t(reason === 'size' ? 'profile.photoTooLarge' : 'profile.photoInvalidType'))
								}
							/>
							{imageFile ? (
								<>
									<p className='max-w-full truncate text-xs text-muted-foreground'>{imageFile.name}</p>
									<Button type='button' variant='ghost' size='xs' disabled={pending} onClick={() => setImageFile(null)}>
										{t('profile.removeSelection')}
									</Button>
								</>
							) : account.image ? (
								<Button type='button' variant='ghost' size='xs' disabled={pending} onClick={() => remove.mutate()}>
									{t('profile.photoRemove')}
								</Button>
							) : null}
						</div>

						<div className='grid min-w-0 flex-1 gap-x-6 gap-y-3 rounded-lg border bg-muted/30 p-3 text-sm sm:grid-cols-2'>
							<div className='min-w-0 sm:col-span-2'>
								<p className='text-xs text-muted-foreground'>{t('profile.name')}</p>
								<p className='truncate font-medium'>{account.name || '—'}</p>
							</div>
							<div className='min-w-0'>
								<p className='text-xs text-muted-foreground'>{t('profile.username')}</p>
								<p className='truncate font-medium'>{account.username ? `@${account.username}` : '—'}</p>
							</div>
							<div className='min-w-0'>
								<p className='text-xs text-muted-foreground'>{t('profile.email')}</p>
								<div className='flex min-w-0 items-center gap-1.5'>
									<span className='truncate font-medium'>{account.email}</span>
									<Badge variant={account.emailVerified ? 'secondary' : 'outline'} className='shrink-0'>
										{account.emailVerified ? t('profile.emailVerified') : t('profile.emailUnverified')}
									</Badge>
								</div>
							</div>
						</div>
					</div>
				</CardContent>
				<CardFooter className='justify-end gap-2'>
					<Button type='button' variant='ghost' disabled={!imageFile || pending} onClick={() => setImageFile(null)}>
						{t('profile.discard')}
					</Button>
					<Button type='submit' disabled={!imageFile || pending}>
						{save.isPending ? t('common:action.saving') : t('profile.saveChanges')}
					</Button>
				</CardFooter>
			</Card>
		</form>
	);
}
