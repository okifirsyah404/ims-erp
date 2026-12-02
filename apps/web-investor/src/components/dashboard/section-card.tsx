import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';

/** A titled dashboard section; content decides its own empty state. */
export function SectionCard({
	title,
	description,
	children,
	action,
}: {
	title: string;
	description?: string;
	children: React.ReactNode;
	action?: React.ReactNode;
}) {
	return (
		<Card className='min-w-0'>
			<CardHeader className='flex flex-wrap items-start justify-between gap-2'>
				<div className='grid gap-1'>
					<CardTitle>{title}</CardTitle>
					{description ? <CardDescription>{description}</CardDescription> : null}
				</div>
				{action}
			</CardHeader>
			<CardContent>{children}</CardContent>
		</Card>
	);
}

/** One label/value line of a breakdown list. */
export function AmountRow({
	label,
	value,
	emphasis = false,
	muted = false,
}: {
	label: React.ReactNode;
	value: React.ReactNode;
	emphasis?: boolean;
	muted?: boolean;
}) {
	return (
		<div
			className={`flex items-baseline justify-between gap-4 py-1.5 text-sm ${emphasis ? 'border-t font-semibold' : ''} ${muted ? 'text-muted-foreground' : ''}`}
		>
			<dt className='min-w-0'>{label}</dt>
			<dd className='shrink-0 text-right tabular-nums'>{value}</dd>
		</div>
	);
}
