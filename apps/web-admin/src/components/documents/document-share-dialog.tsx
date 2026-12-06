import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Copy } from 'lucide-react';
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
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { toast } from '@/components/toast';
import { createDocumentShare, publicShareUrl } from '@/lib/documents-api';

/** Same expiry choices as the share card on the document detail page. */
const EXPIRY_CHOICES = [7, 30, 90, 365];

/**
 * "Share" from a Files row (U-25): creates a public link with a mandatory
 * expiry and shows it ready to copy. Revoking stays on the detail page.
 */
export function DocumentShareDialog({
	documentId,
	title,
	onOpenChange,
}: {
	/** The document to share; `null` keeps the dialog closed. */
	documentId: string | null;
	title?: string;
	onOpenChange: (open: boolean) => void;
}) {
	const { t } = useTranslation(['documents', 'common']);
	const queryClient = useQueryClient();
	const [expiresInDays, setExpiresInDays] = useState(30);
	const [link, setLink] = useState<string | null>(null);

	const shareMutation = useMutation({
		mutationFn: (id: string) => createDocumentShare(id, expiresInDays),
		onSuccess: async (envelope) => {
			await queryClient.invalidateQueries({ queryKey: ['documents'] });
			if (envelope.data) setLink(publicShareUrl(envelope.data.token));
			toast.success(t('documents:shareCreated'));
		},
		onError: (cause) => toast.error(cause instanceof Error ? cause.message : t('common:error.failed')),
	});

	const close = (open: boolean) => {
		if (!open) {
			setLink(null);
			setExpiresInDays(30);
		}
		onOpenChange(open);
	};

	return (
		<Dialog open={documentId !== null} onOpenChange={close}>
			<DialogContent className='sm:max-w-lg'>
				<DialogHeader>
					<DialogTitle>{t('documents:shareDialog.title')}</DialogTitle>
					<DialogDescription>
						{title ? `${title} · ` : ''}
						{t('documents:shareDialog.description')}
					</DialogDescription>
				</DialogHeader>
				{link ? (
					<div className='flex flex-col gap-2'>
						<p className='text-sm text-muted-foreground'>{t('documents:shareDialog.linkReady')}</p>
						<div className='flex gap-2'>
							<Input readOnly value={link} onFocus={(event) => event.target.select()} />
							<Button
								variant='outline'
								onClick={() =>
									void navigator.clipboard
										.writeText(link)
										.then(() => toast.success(t('documents:linkCopied')))
								}
							>
								<Copy className='size-4' /> {t('documents:copyLink')}
							</Button>
						</div>
					</div>
				) : (
					<div className='flex flex-col gap-1'>
						<span className='text-xs text-muted-foreground'>{t('documents:shareDialog.expiry')}</span>
						<Select value={String(expiresInDays)} onValueChange={(value) => setExpiresInDays(Number(value))}>
							<SelectTrigger className='w-44'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{EXPIRY_CHOICES.map((days) => (
									<SelectItem key={days} value={String(days)}>
										{t('documents:expiresInDays', { count: days })}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
				)}
				<DialogFooter>
					<Button variant='outline' onClick={() => close(false)}>
						{t('common:action.close')}
					</Button>
					{!link && (
						<Button
							disabled={!documentId || shareMutation.isPending}
							onClick={() => documentId && shareMutation.mutate(documentId)}
						>
							{t('documents:createShare')}
						</Button>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
