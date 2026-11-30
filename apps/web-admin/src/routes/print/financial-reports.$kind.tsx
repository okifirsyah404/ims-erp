import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { z } from 'zod';

import { ErrorState } from '@/components/empty-state';
import { FinancialReportDocument } from '@/components/finance/financial-report-document';
import { financialReportRenderQueryOptions, type TFinancialReportKind } from '@/lib/finance-api';

/** The backend appends the organization, the dates and its short-lived render token. */
const printSearchSchema = z.object({
	org: z.string().min(1),
	token: z.string().min(1),
	startDate: z.string().optional(),
	endDate: z.string().optional(),
	asOfDate: z.string().optional(),
});

const KINDS: readonly TFinancialReportKind[] = ['profit-and-loss', 'balance-sheet', 'cash-flow'];

/**
 * `/print/financial-reports/$kind?org=…&token=…` — a financial statement with
 * the company letterhead for the backend's PDF renderer (M12-16), same
 * contract as the payslip print view: public, the render token is the only
 * credential, and the page marks itself `data-render-ready="true"` once its
 * images loaded.
 */
export const Route = createFileRoute('/print/financial-reports/$kind')({
	validateSearch: printSearchSchema,
	component: FinancialReportRenderPage,
});

function FinancialReportRenderPage() {
	const { kind } = Route.useParams();
	const search = Route.useSearch();
	const known = (KINDS as readonly string[]).includes(kind);
	const render = useQuery({
		...financialReportRenderQueryOptions(kind as TFinancialReportKind, search),
		enabled: known,
	});
	const [ready, setReady] = useState(false);

	// Printed like paper: a white page background.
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

	if (render.isError) {
		return (
			<div className='p-8'>
				<ErrorState error={render.error} />
			</div>
		);
	}
	if (!render.data) return null;
	return (
		<div data-render-ready={ready ? 'true' : 'false'}>
			<FinancialReportDocument data={render.data} />
		</div>
	);
}
