import type { TAssetDepreciationSelect } from '@drizzle/schemas/finance.schema';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { okPaginated } from '@http/response';
import { domainPlugin } from '@http/plugin';
import { container } from 'tsyringe';
import { DEPRECIATION_SERVICE_TOKEN } from '../constants/di';
import { depreciationListQuerySchema } from '../contracts/depreciation.contract';
import { depreciationEntrySchema } from '../contracts/fixed-asset-response.contract';

/** `/docs` must match the depreciation row the service returns. */
export type TDepreciationDocs = [AssertDoc<DocFits<TAssetDepreciationSelect, typeof depreciationEntrySchema>>];

/**
 * Depreciation entries (`/finance/depreciations`, ADR-0024 Q15), read only.
 * Reading needs `asset:read`. Entries are written only by the monthly run
 * (`POST /finance/fixed-assets/depreciation-runs`, M06-14): the manual
 * `POST` was removed so no asset can skip the journal.
 */
export class DepreciationController {
	static plugin() {
		const service = container.resolve(DEPRECIATION_SERVICE_TOKEN);
		return domainPlugin({
			name: 'finance-depreciations',
			prefix: '/finance/depreciations',
			tags: ['Finance'],
			guards: 'erp',
		}).get(
			'',
			async ({ query, erp }) =>
				okPaginated(
					await service.list({
						organizationId: erp.organizationId,
						...depreciationListQuerySchema.parse(query),
					}),
				),
			{
				erp: { permission: ['asset:read'] },
				detail: routeDoc({
					summary: 'List depreciation entries',
					description:
						'One page of the depreciation entries, newest period first, optionally of one inventory item. Read only: entries are written by the monthly run (`POST /finance/fixed-assets/depreciation-runs`), which also posts their journal.',
					permission: ['asset:read'],
					query: depreciationListQuerySchema,
					response: depreciationEntrySchema,
					paginated: true,
				}),
			},
		);
	}
}
