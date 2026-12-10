import { useSyncExternalStore } from 'react';

/**
 * Minimal toast bus (ponytail: swap for sonner when toasts need queues,
 * actions, or stacking). Mount `<Toaster />` once in the root layout.
 */

export type ToastVariant = 'success' | 'error';

/** An optional button on a toast (e.g. "Open project"). */
export type ToastAction = { label: string; onClick: () => void };

type ToastMessage = { id: number; message: string; variant: ToastVariant; action?: ToastAction };

let messages: ToastMessage[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function dismiss(id: number) {
	messages = messages.filter((toast) => toast.id !== id);
	listeners.forEach((listener) => listener());
}

function emit(message: string, variant: ToastVariant, action?: ToastAction) {
	const id = nextId++;
	messages = [...messages, { id, message, variant, action }];
	listeners.forEach((listener) => listener());
	// A toast with an action stays a little longer so the button can be reached.
	setTimeout(() => dismiss(id), action ? 8000 : 5000);
}

export const toast = {
	success: (message: string, options?: { action?: ToastAction }) => emit(message, 'success', options?.action),
	error: (message: string) => emit(message, 'error'),
};

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

export function Toaster() {
	const current = useSyncExternalStore(
		subscribe,
		() => messages,
		() => messages,
	);

	if (current.length === 0) return null;

	return (
		<div className='fixed bottom-4 right-4 z-50 flex flex-col gap-2'>
			{current.map((toast) => (
				<div
					key={toast.id}
					role='status'
					className={`rounded-md border px-4 py-2 text-sm shadow-md ${
						toast.variant === 'error'
							? 'border-destructive/40 bg-destructive/10 text-destructive'
							: 'border-border bg-background text-foreground'
					}`}
				>
					<span>{toast.message}</span>
					{toast.action ? (
						<button
							type='button'
							className='ml-3 font-medium text-primary underline-offset-4 hover:underline'
							onClick={() => {
								toast.action?.onClick();
								dismiss(toast.id);
							}}
						>
							{toast.action.label}
						</button>
					) : null}
				</div>
			))}
		</div>
	);
}
