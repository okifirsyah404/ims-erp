import type { ReactNode } from 'react';

/** One titled section of a long tax form (U-7f rule 10, the supplier form's pattern). */
export function TaxFormSection({
	title,
	description,
	children,
}: {
	title: string;
	description?: string;
	children: ReactNode;
}) {
	return (
		<section className='flex flex-col gap-3'>
			<div>
				<h3 className='text-sm font-medium'>{title}</h3>
				{description ? <p className='text-xs text-muted-foreground'>{description}</p> : null}
			</div>
			{children}
		</section>
	);
}
