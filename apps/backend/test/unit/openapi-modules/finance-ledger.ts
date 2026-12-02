import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 10a: finance general ledger and operations. */
export const financeLedger: TOpenApiModule = {
	name: 'finance-ledger',
	load: async () => {
		const { LedgerController } = await import('../../../src/app/finance/controllers/ledger.controller');
		const { FinanceOperationsController } = await import('../../../src/app/finance/controllers/finance-operations.controller');
		const { FinanceCodeNumberingController } = await import('../../../src/app/finance/controllers/code-numbering.controller');
		return [
			LedgerController.plugin(),
			FinanceOperationsController.plugin(),
			FinanceCodeNumberingController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [
		'post /finance/ledger/journal/{id}/submit',
		'post /finance/ledger/journal/{id}/approve',
		'post /finance/ledger/journal/{id}/void',
		'post /finance/ledger/opening-balances/post',
		'post /finance/ledger/opening-balances/subledger/discard',
		'post /finance/supplier-bills/{id}/cancel',
		'post /finance/supplier-bills/{id}/record',
		'post /finance/reconciliations/{id}/reconcile',
		'post /finance/reconciliations/{id}/close',
		'post /finance/reconciliations/{id}/auto-match',
	],
};
