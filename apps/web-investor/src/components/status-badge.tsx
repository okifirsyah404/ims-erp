import { cn } from 'cn';
import type { ReactNode } from 'react';
import { Badge } from '@ims-erp/ui/components/badge';
import type { TStatusTone } from '@/lib/status-tone';

const TONE_CLASS: Record<TStatusTone, string> = {
	success: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
	warning: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
	danger: 'bg-destructive/10 text-destructive',
	info: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
	muted: 'bg-muted text-muted-foreground',
};

/** Shared status pill so every list reads the same colours. */
export function StatusBadge({ tone, children, className }: { tone: TStatusTone; children: ReactNode; className?: string }) {
	return (
		<Badge variant='outline' className={cn('border-transparent', TONE_CLASS[tone], className)}>
			{children}
		</Badge>
	);
}
