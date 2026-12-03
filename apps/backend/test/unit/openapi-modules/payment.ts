import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 2: the payment ledger, the online checkouts and the gateway admin. */
export const payment: TOpenApiModule = {
	name: 'payment',
	load: async () => {
		const { PaymentLedgerController } = await import('../../../src/app/payment/controllers/payment-ledger.controller');
		const { GatewayCheckoutController, GatewayConfigController } = await import('../../../src/app/payment/controllers/gateway.controller');
		const { PaymentCodeNumberingController } = await import('../../../src/app/payment/controllers/code-numbering.controller');
		return [
			PaymentLedgerController.plugin(),
			GatewayCheckoutController.plugin(),
			GatewayConfigController.plugin(),
			PaymentCodeNumberingController.plugin(),
		] as Elysia[];
	},
	noBody: [
		'post /payments/{id}/submit',
		'post /payments/{id}/approve',
		'post /payments/{id}/execute',
		'post /payments/checkouts/invoices/{id}',
		'post /admin/payments/gateways/{id}/default',
	],
};
