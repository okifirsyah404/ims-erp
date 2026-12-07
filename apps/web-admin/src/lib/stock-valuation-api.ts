import type { TApiResponse, TPaginationMeta } from '@ims-erp/common';
import { queryOptions } from '@tanstack/react-query';
import { currentLanguage } from '@/i18n';
import { organizationHeaders } from './organization-store';
import { fetchOrNetworkError } from '@/lib/network-error';

/**
 * API client for the inventory value view (`/stock/valuation`, ADR-0011
 * step 5b, BE-8-2): material balances at moving-average cost, and per
 * warehouse the materials plus the `in_stock` product and component units at
 * their own cost. Needs `stock:read` and `product:read_cost`. Money is IDR
 * minor units.
 */

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

/** One material balance at cost. */
export type TStockValuationRow = {
	materialId: string;
	sku: string;
	name: string;
	unit: string;
	warehouseId: string;
	warehouseCode: string;
	warehouseName: string;
	binCode: string | null;
	quantityOnHand: string;
	averageCost: number;
	totalValue: number;
};

export type TStockValuationWarehouse = {
	warehouseId: string;
	code: string;
	name: string;
	/** Non-zero material balances. */
	balances: number;
	/** `in_stock` product units. */
	productUnits: number;
	/** `in_stock` component units. */
	componentUnits: number;
	materialsValue: number;
	productUnitsValue: number;
	componentUnitsValue: number;
	/** Materials plus product and component units (inventory). */
	totalValue: number;
	/** Live assets and equipment located here. */
	assets: number;
	/** Their book value; not part of `totalValue`. */
	assetsValue: number;
};

export type TStockValuation = {
	meta: TPaginationMeta;
	data: TStockValuationRow[];
	warehouses: TStockValuationWarehouse[];
	materialsValue: number;
	productUnitsValue: number;
	componentUnitsValue: number;
	grandTotal: number;
	/** Book value of the assets and equipment; not part of `grandTotal`. */
	assetsValue: number;
};

export function stockValuationQueryOptions(params: { page?: number; limit?: number; warehouseId?: string; search?: string }) {
	return queryOptions({
		queryKey: ['stock', 'valuation', params] as const,
		queryFn: async () => {
			const search = new URLSearchParams();
			for (const [key, value] of Object.entries(params)) {
				if (value !== undefined && value !== '') search.set(key, String(value));
			}
			const response = await fetchOrNetworkError(`${API_URL}/stock/valuation${search.size ? `?${search}` : ''}`, {
				credentials: 'include',
				headers: { ...organizationHeaders(), 'Accept-Language': currentLanguage() },
			});
			const envelope = (await response.json()) as TApiResponse<TStockValuation>;
			if (!response.ok) throw new Error(envelope.errors?.[0]?.message ?? envelope.message ?? 'Request failed');
			return envelope.data as TStockValuation;
		},
	});
}
