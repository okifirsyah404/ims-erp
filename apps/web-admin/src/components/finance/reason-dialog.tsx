import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import {
	Dialog,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError } from '@ims-erp/ui/components/field';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { focusControl } from '@/lib/form-validation';

const REASON_ID = 'journal-reason';

/**
 * Asks for a mandatory reason before a finance action (journal reject or
 * reverse, cash/bank cancellation). The server enforces the reason too;
 * this only collects it.
 *
 * @remarks
 * P7-6 pattern (U-7f): the reason is checked on submit, never by disabling
 * the button; `minLength` (default 1) is the shortest trimmed reason and
 * `hint` states the rule before the user types (RF-31). `formMessage` is the
 * last server refusal, kept on the dialog. `label` names the reason input
 * (defaults to "Reason").
 */
export function ReasonDialog({
	title,
	description,
	confirmLabel,
	submitting,
	onConfirm,
	onClose,
	minLength = 1,
	hint,
	label,
	formMessage = null,
}: {
	title: string;
	description?: string;
	confirmLabel: string;
	submitting: boolean;
	onConfirm: (reason: string) => void;
	onClose: () => void;
	minLength?: number;
	hint?: string;
	label?: string;
	/** The last server refusal, shown at the top of the dialog. */
	formMessage?: string | null;
}) {
	const { t } = useTranslation(['finance', 'common']);
	const [reason, setReason] = useState('');
	const [error, setError] = useState<string | null>(null);
	const trimmed = reason.trim();
	const reasonLabel = label ?? t('finance:journal.reason');

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-lg'>
				<form
					noValidate
					className='flex flex-col gap-4'
					onSubmit={(event) => {
						event.preventDefault();
						const found = !trimmed
							? t('common:formError.required', { label: reasonLabel })
							: trimmed.length < minLength
								? t('common:formError.minLength', { label: reasonLabel, min: minLength })
								: null;
						setError(found);
						if (found) return focusControl(REASON_ID);
						onConfirm(trimmed);
					}}
				>
					<DialogHeader>
						<DialogTitle>{title}</DialogTitle>
						{description ? <DialogDescription>{description}</DialogDescription> : null}
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={[]} formMessage={formMessage} />
					<Field data-invalid={error ? true : undefined}>
						<FieldLabel htmlFor={REASON_ID} required>
							{reasonLabel}
						</FieldLabel>
						<Textarea
							id={REASON_ID}
							value={reason}
							maxLength={500}
							aria-invalid={Boolean(error)}
							onChange={(event) => setReason(event.target.value)}
						/>
						{hint ? (
							<FieldDescription>
								{hint} ({trimmed.length}/500)
							</FieldDescription>
						) : null}
						{error && <FieldError>{error}</FieldError>}
					</Field>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' variant='destructive' disabled={submitting}>
							{confirmLabel}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
