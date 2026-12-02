import { container } from 'tsyringe';
import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { ok } from '@http/response';
import { STOCK_VALUATION_SERVICE_TOKEN } from '../constants/di';
import { stockValuationQuerySchema } from '../contracts/stock-valuation.contract';
import { stockValuationSchema } from '../contracts/stock-valuation-response.contract';
import type { TStockValuation } from '../services/stock-valuation.service';

/** `/docs` must match what the valuation service returns. */
export type TStockValuationDocs = [AssertDoc<DocFits<TStockValuation, typeof stockValuationSchema>>];

/**
 * REST controller for the inventory value view (`/stock/valuation`,
 * ADR-0011 step 5b). Cost is restricted, so both `stock:read` and
 * `product:read_cost` are required (owner, finance, purchasing).
 */
export class StockValuationController {
	static plugin() {
		const service = container.resolve(STOCK_VALUATION_SERVICE_TOKEN);

		return domainPlugin({ name: 'inventory-stock-valuation', prefix: '/stock/valuation', tags: ['Inventory'], guards: 'erp' }).get(
			'',
			async ({ query }) => ok(await service.get(stockValuationQuerySchema.parse(query))),
			{
				erp: { permission: ['stock:read', 'product:read_cost'] },
				detail: routeDoc({
					summary: 'Get the inventory value',
					description:
						'What the stock is worth at its moving-average cost: a page of non-zero balances (by warehouse, then SKU) with the value per warehouse and the grand total. Read-only; no journal is posted. Cost is restricted, so the caller needs both permissions. `data` holds the page itself (`data.data`, `data.meta`) next to the totals; the response has no top-level `pagination`.',
					permission: ['stock:read', 'product:read_cost'],
					query: stockValuationQuerySchema,
					response: stockValuationSchema,
				}),
			},
		);
	}
}
