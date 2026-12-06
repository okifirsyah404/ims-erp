import type { ReactNode } from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Field, FieldError } from '@ims-erp/ui/components/field';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { causeMessage } from '@/components/procurement/form-utils';
import { focusControl } from '@/lib/form-validation';

/**
 * A decision that needs a written reason: reject, cancel or close a
 * procurement document (F79, F82, U-7b).
 *
 * @remarks
 * P7-6 pattern: the reason is required and checked on submit (the button is
 * never disabled for an empty reason), the action button carries the
 * decision's own verb, and a refused request stays on the dialog.
 * `onConfirm` rejects with the server error; the caller closes the dialog on
 * success. Mounted only while open, so the reason starts empty.
 */
export function ReasonDialog({
	id,
	title,
	description,
	confirmLabel,
	label,
	destructive = false,
	onClose,
	onConfirm,
}: {
	/** Id of the reason input. */
	id: string;
	title: ReactNode;
	description?: ReactNode;
	/** The decision's verb, e.g. "Reject" or "Close order". */
	confirmLabel: string;
	/** Label of the reason input; defaults to "Reason". */
	label?: string;
	destructive?: boolean;
	onClose: () => void;
	onConfirm: (reason: string) => Promise<unknown>;
}) {
	const { t } = useTranslation(['procurement', 'common']);
	const [reason, setReason] = useState('');
	const [error, setError] = useState<string | null>(null);
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const reasonLabel = label ?? t('procurement:po.reason');

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent>
				<form
					noValidate
					className='flex flex-col gap-4'
					onSubmit={async (event) => {
						event.preventDefault();
						setFormMessage(null);
						if (!reason.trim()) {
							setError(t('common:formError.required', { label: reasonLabel }));
							focusControl(id);
							return;
						}
						setError(null);
						setBusy(true);
						try {
							await onConfirm(reason.trim());
						} catch (cause) {
							setFormMessage(causeMessage(cause, t('common:error.failed')));
						} finally {
							setBusy(false);
						}
					}}
				>
					<DialogHeader>
						<DialogTitle>{title}</DialogTitle>
						{description && <DialogDescription>{description}</DialogDescription>}
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={[]} formMessage={formMessage} />
					<Field data-invalid={error ? true : undefined}>
						<FieldLabel htmlFor={id} required>
							{reasonLabel}
						</FieldLabel>
						<Textarea
							id={id}
							maxLength={1000}
							aria-invalid={error ? true : undefined}
							value={reason}
							onChange={(event) => setReason(event.target.value)}
						/>
						{error && <FieldError>{error}</FieldError>}
					</Field>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' variant={destructive ? 'destructive' : 'default'} disabled={busy}>
							{confirmLabel}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
