import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Dialog, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { FieldDescription, FieldGroup } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { LEAD_IMPORT_TEMPLATE_URL, importLeads } from '@/lib/lead-api';

/** Upload a lead spreadsheet and show the shared per-row error list. */
export function LeadImportDialog({
	onClose,
	onImported,
}: {
	onClose: () => void;
	onImported: () => void;
}) {
	const { t } = useTranslation(['crm', 'common']);
	const [file, setFile] = useState<File | null>(null);
	const [errors, setErrors] = useState<{ row: number; code: string; value: string }[]>([]);
	const [message, setMessage] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	async function submit(event: React.FormEvent) {
		event.preventDefault();
		if (!file) return;
		setSubmitting(true);
		setErrors([]);
		setMessage(null);
		try {
			const result = await importLeads(file);
			if (result.errors.length > 0) {
				setErrors(result.errors);
				return;
			}
			onImported();
			setMessage(t('crm:leads.importSuccess', { count: result.imported }));
		} catch (cause) {
			setMessage(cause instanceof Error ? cause.message : t('common:error.failed'));
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-xl'>
				<form onSubmit={(event) => void submit(event)}>
					<DialogHeader>
						<DialogTitle>{t('crm:leads.importTitle')}</DialogTitle>
					</DialogHeader>
					<FieldGroup className='py-4'>
						<FieldDescription>{t('crm:leads.importHint')}</FieldDescription>
						<div className='flex flex-wrap items-center gap-2'>
							<a
								href={LEAD_IMPORT_TEMPLATE_URL}
								className='inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium hover:bg-muted'
							>
								{t('crm:leads.importTemplate')}
							</a>
							<Input
								type='file'
								accept='.xlsx,.csv'
								aria-label={t('crm:leads.importFile')}
								onChange={(e) => setFile(e.target.files?.[0] ?? null)}
							/>
						</div>
						{message && <p className='text-sm text-muted-foreground'>{message}</p>}
						{errors.length > 0 && (
							<div className='flex flex-col gap-1 text-sm'>
								<p className='text-destructive'>{t('crm:leads.importErrors')}</p>
								<ul className='max-h-64 overflow-auto rounded-md border p-2'>
									{errors.map((error) => (
										<li key={`${error.row}-${error.code}-${error.value}`}>
											#{error.row} · {error.code} · {error.value}
										</li>
									))}
								</ul>
							</div>
						)}
					</FieldGroup>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={!file || submitting}>
							{submitting ? t('common:action.saving') : t('crm:leads.import')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
