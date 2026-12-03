import { container } from 'tsyringe';
import { z } from 'zod';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok } from '@http/response';
import { GATEWAY_CHECKOUT_SERVICE_TOKEN, GATEWAY_CONFIG_SERVICE_TOKEN } from '../constants/di';
import { gatewayCreateSchema, gatewayIdParamSchema, gatewayUpdateSchema } from '../contracts/gateway.contract';
import { checkoutStatusSchema, checkoutViewSchema, gatewayViewSchema } from '../contracts/payment-response.contract';
import type { GatewayCheckoutService, TCheckoutView } from '../services/gateway-checkout.service';
import type { TGatewayView } from '../services/gateway-config.service';

/** `:id` of the invoice being paid (uuid; a malformed id is a 400, never a 500). */
const invoiceIdParamSchema = z.object({ id: z.string().uuid().describe('Id of the invoice being paid') });

/** `/docs` must match what the gateway services return. */
export type TGatewayDocs = [
	AssertDoc<DocFits<TCheckoutView, typeof checkoutViewSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<GatewayCheckoutService['status']>>, typeof checkoutStatusSchema>>,
	AssertDoc<DocFits<TGatewayView, typeof gatewayViewSchema>>,
];

/**
 * Online payment of invoices for staff (ERP-0020, ADR-0024 Q18): whether a
 * gateway is on, the checkouts of an invoice, and opening one to send to the
 * customer. Opening a checkout is receiving a payment, so it takes
 * `receipt:create`.
 */
export class GatewayCheckoutController {
	static plugin() {
		const service = container.resolve(GATEWAY_CHECKOUT_SERVICE_TOKEN);

		return domainPlugin({
			name: 'payment-checkouts',
			prefix: '/payments',
			tags: ['Payment'],
			guards: 'erp',
		})
			.get('/checkouts/status', async ({ erp }) => ok(await service.status(erp.organizationId)), {
				erp: { permission: ['invoice:read'] },
				detail: routeDoc({
					summary: 'Check whether online payment is on',
					description:
						'Whether the organization has an active default payment gateway and which provider it is. The invoice screen uses it to show or hide the "pay online" action.',
					permission: ['invoice:read'],
					response: checkoutStatusSchema,
				}),
			})
			.get(
				'/checkouts/invoices/:id',
				async ({ params, erp }) => ok(await service.list(erp.organizationId, invoiceIdParamSchema.parse(params).id)),
				{
					erp: { permission: ['invoice:read'] },
					detail: routeDoc({
						summary: 'List the online checkouts of an invoice',
						description: 'Every online payment checkout opened for the invoice, newest first, with its provider status and payment link.',
						permission: ['invoice:read'],
						params: invoiceIdParamSchema,
						response: z.array(checkoutViewSchema),
						errors: { 404: 'Invoice not found' },
					}),
				},
			)
			.post(
				'/checkouts/invoices/:id',
				async ({ params, erp, status }) =>
					status(
						201,
						created(
							await service.open(
								{ organizationId: erp.organizationId, actorUserId: erp.session.user.id },
								invoiceIdParamSchema.parse(params).id,
							),
						),
					),
				{
					erp: { permission: ['receipt:create'] },
					detail: routeDoc({
						summary: 'Open an online checkout for an invoice',
						description:
							'Opens (or reuses a still-open) hosted checkout of the invoice’s outstanding amount at the default gateway and returns the payment link to send to the customer. When the provider confirms payment, a webhook records the receipt.',
						permission: ['receipt:create'],
						params: invoiceIdParamSchema,
						status: 201,
						response: checkoutViewSchema,
						successDescription: 'The checkout, new or reused',
						errors: {
							404: 'Invoice not found',
							409: 'Online payment is not configured (`sales.gatewayNotConfigured`), the default gateway has no usable secret (`payment.gatewaySecretUnavailable`), or the invoice is not issued or partially paid (`sales.invoiceNotPayable`)',
							502: 'The payment provider did not accept the request (`sales.gatewayProvider`)',
						},
					}),
				},
			);
	}
}

/**
 * Gateway configuration (`/admin/payments/gateways`). Secrets are write-only:
 * the API never returns the ciphertext or the plaintext, only `hasSecret` and
 * the last four characters.
 */
export class GatewayConfigController {
	static plugin() {
		const service = container.resolve(GATEWAY_CONFIG_SERVICE_TOKEN);
		const id = (params: unknown) => gatewayIdParamSchema.parse(params).id;

		return domainPlugin({
			name: 'payment-gateways',
			prefix: '/admin/payments/gateways',
			tags: ['Payment'],
			guards: 'erp',
		})
			.get('', async ({ erp }) => ok(await service.list(erp.organizationId)), {
				erp: { permission: ['payment_gateway:read'] },
				detail: routeDoc({
					summary: 'List payment gateways',
					description: 'The organization’s configured gateways. Secrets are never returned: `hasSecret` and `secretLast4` tell which one is loaded.',
					permission: ['payment_gateway:read'],
					response: z.array(gatewayViewSchema),
				}),
			})
			.post(
				'',
				async ({ body, erp, status }) =>
					status(
						201,
						created(await service.create(erp.organizationId, gatewayCreateSchema.parse(body), erp.session.user.id)),
					),
				{
					erp: { permission: ['payment_gateway:update'] },
					detail: routeDoc({
						summary: 'Add a payment gateway',
						description:
							'Adds a gateway. Its `secret` and `webhookToken` are sealed with the payment secret key before they are stored and can never be read back. The first gateway of an organization becomes its default; later ones become the default through `POST /{id}/default`.',
						permission: ['payment_gateway:update'],
						body: gatewayCreateSchema,
						status: 201,
						response: gatewayViewSchema,
						errors: {
							409: 'A secret or webhook token was sent but the payment secret key is not configured (`payment.gatewaySecretUnavailable`)',
						},
					}),
				},
			)
			.patch(
				'/:id',
				async ({ params, body, erp }) => ok(await service.update(erp.organizationId, id(params), gatewayUpdateSchema.parse(body))),
				{
					erp: { permission: ['payment_gateway:update'] },
					detail: routeDoc({
						summary: 'Edit a payment gateway',
						description: 'Changes the sent fields only. A new `secret` is sealed and the old one dropped; the provider and code cannot change.',
						permission: ['payment_gateway:update'],
						params: gatewayIdParamSchema,
						body: gatewayUpdateSchema,
						response: gatewayViewSchema,
						errors: {
							404: 'Gateway not found (`payment.gatewayNotFound`)',
							409: 'A new secret or webhook token was sent but the payment secret key is not configured (`payment.gatewaySecretUnavailable`)',
						},
					}),
				},
			)
			.post(
				'/:id/default',
				async ({ params, erp }) => ok(await service.setDefault(erp.organizationId, id(params))),
				{
					erp: { permission: ['payment_gateway:update'] },
					detail: routeDoc({
						summary: 'Make a gateway the default',
						description: 'Makes this gateway the one that opens new checkouts; the previous default stops being the default.',
						permission: ['payment_gateway:update'],
						params: gatewayIdParamSchema,
						response: gatewayViewSchema,
						errors: { 404: 'Gateway not found (`payment.gatewayNotFound`)' },
					}),
				},
			);
	}
}
