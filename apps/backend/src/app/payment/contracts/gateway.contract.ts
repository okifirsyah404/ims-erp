import { z } from 'zod';
import { GATEWAY_MODES, GATEWAY_PROVIDERS } from '@drizzle/schemas/payment.schema';

/**
 * Admin contracts of the payment gateways (`/admin/payments/gateways`, ADR-0024 Q18).
 *
 * @remarks
 * The `.describe()` texts are published in `/docs`; they do not change validation.
 */

const secretText = z.string().min(8).max(512);

export const gatewayCreateSchema = z.object({
	provider: z.enum(GATEWAY_PROVIDERS).describe('Payment provider; `fake` is a stand-in for tests and demos'),
	code: z
		.string()
		.trim()
		.min(2)
		.max(32)
		.regex(/^[A-Za-z0-9_-]+$/, 'Letters, digits, dash and underscore only')
		.describe('Short code, unique per provider within the organization'),
	name: z.string().trim().min(2).max(120).describe('Display name'),
	mode: z.enum(GATEWAY_MODES).default('sandbox').describe('`sandbox` for testing, `live` for real money'),
	config: z.record(z.string(), z.unknown()).nullish().transform((v) => v ?? null).describe('Non-secret provider settings'),
	isActive: z.boolean().default(true).describe('An inactive gateway cannot open checkouts'),
	/** Write-only; encrypted with `PAYMENT_GATEWAY_SECRET_KEY` before it is stored. */
	secret: secretText.optional().describe('Provider API secret. Write-only: sealed before it is stored and never returned'),
	/** Write-only; the provider's webhook verification token. */
	webhookToken: secretText.optional().describe('Token the provider’s webhooks are verified with. Write-only and never returned'),
});

export const gatewayUpdateSchema = z.object({
	name: z.string().trim().min(2).max(120).optional().describe('Display name'),
	mode: z.enum(GATEWAY_MODES).optional().describe('`sandbox` for testing, `live` for real money'),
	config: z.record(z.string(), z.unknown()).nullish().optional().describe('Non-secret provider settings; replaces the current ones'),
	isActive: z.boolean().optional().describe('An inactive gateway cannot open checkouts'),
	secret: secretText.optional().describe('A new API secret replaces the old one, which is dropped. Write-only'),
	webhookToken: secretText.optional().describe('A new webhook token replaces the old one. Write-only'),
});

export const gatewayIdParamSchema = z.object({ id: z.uuid().describe('Gateway id') });

export type TGatewayCreateInput = z.output<typeof gatewayCreateSchema>;
export type TGatewayUpdateInput = z.output<typeof gatewayUpdateSchema>;
