import { createFileRoute } from '@tanstack/react-router';

import { StockList } from '@/components/inventory/stock-list';

/**
 * `/inventory/stock` — the Stock page (WA-8-7): product units, component units
 * and material balances, with the receive and issue dialogs.
 *
 * @remarks
 * Not wrapped in `ProductAccessGate`: stock reads ride `erpGuard` on `stock:read`, so
 * an ordinary member with a stock grant (or a person in charge of a
 * warehouse) must be able to see them; the server narrows the rows to the
 * warehouses they may see. Pagination, filters and the active tab live in the
 * list-state store, not the URL.
 */
export const Route = createFileRoute('/_authed/inventory/stock/')({
	component: StockList,
});
