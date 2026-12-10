import type { TInvoiceItemSelect, TInvoiceSelect, TReceiptSelect } from '@drizzle/schemas/sale.schema';

/**
 * Sales' published contract for other modules (pattern: `Exported<Module>Service`).
 *
 * @remarks
 * Consumed by Accounting, which mirrors an invoice in its AR sub-ledger and
 * counts draft invoices in its month-end checklist. Before this facade,
 * Accounting read and wrote `sales.invoices` with its own repository — a
 * `elysia-module` rule 3.2/3.4 violation, because only Sales owns that table.
 *
 * The facade depends on Sales' invoice repository alone (no other module), so a
 * consumer cannot create a service-to-service cycle. Every method takes the
 * caller's transaction, because the AR mirror update has to commit with the
 * receipt that caused it.
 */
export interface IExportedInvoiceService {
	/** One invoice, tenant scoped and soft-delete aware. */
	findById(organizationId: string, id: string, tx?: unknown): Promise<TInvoiceSelect | null>;

	/** Updates the invoice's payment totals (the AR mirror write path). */
	updateTotals(
		organizationId: string,
		id: string,
		patch: { paidTotal?: number; outstandingTotal?: number; status?: string },
		tx?: unknown,
	): Promise<TInvoiceSelect | null>;

	/** How many invoices are still `draft` and were created inside a window. */
	countDraftsInWindow(organizationId: string, startDate: string, endDate: string): Promise<number>;

	/**
	 * Live receipts per withholding tax row (M10-1). The tax module counts them
	 * before it lets a rate row be re-rated or removed.
	 */
	countReceiptsByWithholdingTaxIds(organizationId: string, taxIds: readonly string[]): Promise<Map<string, number>>;

	/** Issued (not void) invoices with VAT whose issue date falls in the range, with their lines (Coretax, ERP-0140). */
	listTaxInvoices(
		organizationId: string,
		startDate: string,
		endDate: string,
	): Promise<Array<{ invoice: TInvoiceSelect; items: TInvoiceItemSelect[] }>>;

	/**
	 * DB-3-6 (BE-3-6): the invoices of these orders (void and cancelled ones
	 * included, oldest first) with their receipts, for the project sales summary.
	 */
	invoicesOfOrders(organizationId: string, orderIds: readonly string[]): Promise<TOrderInvoices[]>;
}

/** An invoice of an order with its receipts (the project sales summary, DB-3-6). */
export type TOrderInvoices = { invoice: TInvoiceSelect; receipts: TReceiptSelect[] };

