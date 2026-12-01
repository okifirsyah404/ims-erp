import { okPaginated } from '@http/response';
import { domainPlugin } from '@http/plugin';
import { container } from 'tsyringe';
import { DEPRECIATION_SERVICE_TOKEN } from '../constants/di';
import { depreciationListQuerySchema } from '../contracts/depreciation.contract';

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
			{ erp: { permission: ['asset:read'] }, detail: { description: 'Depreciation entries, newest period first' } },
		);
	}
}
