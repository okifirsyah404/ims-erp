import type { ReactNode } from 'react';

import {
	Dialog,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';

/**
 * Shared shell for create/edit dialogs.
 *
 * @remarks
 * Every create path is a dialog (no `/new` route), so the frame lives here:
 * a scrollable body, a title and an optional description. The form itself
 * owns its fields, submit and server error; closing resets it because the
 * caller mounts the dialog only while open.
 */
export function FormDialog({
	open,
	onOpenChange,
	title,
	description,
	children,
	className,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: ReactNode;
	description?: ReactNode;
	children: ReactNode;
	/** Dialog width override, e.g. `sm:max-w-4xl`. */
	className?: string;
}) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<ScrollDialogContent className={className ?? 'sm:max-w-3xl'}>
				<DialogHeader>
					<DialogTitle>{title}</DialogTitle>
					{description ? <DialogDescription>{description}</DialogDescription> : null}
				</DialogHeader>
				<div className='pb-4'>{children}</div>
			</ScrollDialogContent>
		</Dialog>
	);
}
