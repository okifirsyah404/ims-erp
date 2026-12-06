import type { ReactNode } from 'react';

/**
 * A titled section of a detail page: an `h2` and a muted line above the
 * content, with no card or margin wrapper of its own.
 */
export function PageSection({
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
				<h2 className='text-lg font-semibold'>{title}</h2>
				{description ? <p className='text-sm text-muted-foreground'>{description}</p> : null}
			</div>
			{children}
		</section>
	);
}
