import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { z } from 'zod';

import { ErrorState } from '@/components/empty-state';
import { InvoiceDocument } from '@/components/finance/invoice-document';
import { invoiceRenderQueryOptions } from '@/lib/invoice-api';

/** The backend appends the invoice's organization and its short-lived render token. */
const printSearchSchema = z.object({
	org: z.string().min(1),
	token: z.string().min(1),
});

/**
 * `/print/invoices/$invoiceId?org=…&token=…` — the invoice exactly as the
 * print page shows it, for the backend's PDF renderer (B-41).
 *
 * @remarks
 * Public: the render token is the only credential (no session, no app
 * shell), so the bank accounts come with the render data instead of the
 * finance API. Once the document and every image have loaded the page marks
 * itself `data-render-ready="true"`, which is what the renderer waits for.
 */
export const Route = createFileRoute('/print/invoices/$invoiceId')({
	validateSearch: printSearchSchema,
	component: InvoiceRenderPage,
});

function InvoiceRenderPage() {
	const { invoiceId } = Route.useParams();
	const { org, token } = Route.useSearch();
	const render = useQuery(invoiceRenderQueryOptions(invoiceId, org, token));
	const [ready, setReady] = useState(false);

	// The PDF prints backgrounds, so the app's page background must be white here, like paper.
	useEffect(() => {
		const { body } = document;
		const previous = body.style.background;
		body.style.background = 'white';
		return () => {
			body.style.background = previous;
		};
	}, []);

	useEffect(() => {
		if (!render.data) return;
		let cancelled = false;
		const pending = Array.from(document.images)
			.filter((image) => !image.complete)
			.map(
				(image) =>
					new Promise((resolve) => {
						// A broken image must not hold the PDF back forever.
						image.addEventListener('load', resolve, { once: true });
						image.addEventListener('error', resolve, { once: true });
					}),
			);
		void Promise.all(pending).then(() => {
			if (!cancelled) setReady(true);
		});
		return () => {
			cancelled = true;
		};
	}, [render.data]);

	if (render.isError)
		return (
			<div className='p-8'>
				<ErrorState error={render.error} />
			</div>
		);
	if (!render.data) return null;
	return (
		<div data-render-ready={ready ? 'true' : 'false'} className='p-10'>
			<InvoiceDocument invoice={render.data.invoice} profile={render.data.profile} banks={render.data.banks} />
		</div>
	);
}
