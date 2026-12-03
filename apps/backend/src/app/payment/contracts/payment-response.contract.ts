import { z } from 'zod';
import {
	GATEWAY_MODES,
	GATEWAY_PROVIDERS,
	PAYMENT_CHANNELS,
	PAYMENT_DIRECTIONS,
	PAYMENT_METHODS,
	PAYMENT_STATUSES,
	PAYMENT_TYPES,
} from '@drizzle/schemas/payment.schema';
import { docDate, docEnum, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the payment module as `/docs` publishes them.
 *
 * @remarks
 * They describe what the services return (a drizzle row, JSON-encoded: dates
 * as ISO strings). The controllers check each against the service's return
 * type with `AssertDoc<DocFits<…>>`, so a column added to a table fails the
 * type check until it is documented here. Nothing here validates a response.
 */

/** `data` of every ledger route: one payment document (a row of `payment.payments`). */
export const paymentViewSchema = z
	.object({
		id: docId('Payment id'),
		organizationId: z.string().nullable().describe('Owning organization'),
		code: z.string().describe('Document number issued from the payment numbering series, e.g. `PAY/IMS/2026/0001`'),
		paymentType: docEnum(PAYMENT_TYPES, 'What the payment is: customer receipt, supplier disbursement, refund, advance, payroll or an investor payout'),
		direction: docEnum(PAYMENT_DIRECTIONS, '`in` money received, `out` money paid'),
		channel: docEnum(PAYMENT_CHANNELS, '`manual` recorded by staff; `gateway` an online checkout'),
		gatewayId: z.string().nullable().describe('Gateway that opened the checkout (gateway channel only)'),
		provider: docEnum(GATEWAY_PROVIDERS, 'Payment provider of a gateway checkout').nullable(),
		providerReference: z.string().nullable().describe('Provider-side reference of the checkout; unique per provider'),
		paymentUrl: z.string().nullable().describe('Hosted checkout page to send to the customer'),
		expiresAt: docTimestamp('When an open checkout stops accepting payment').nullable(),
		paidAt: docTimestamp('When the provider confirmed payment').nullable(),
		paidAmount: docMoney('Amount the provider confirmed, in minor units').nullable(),
		paymentChannel: z.string().nullable().describe('Provider payment channel the payer used (bank, e-wallet, card…)'),
		providerTransactionId: z.string().nullable().describe('Provider transaction id of the confirmed payment'),
		receiptId: z.string().nullable().describe('Receipt (`sale.receipts`) a paid checkout created; a replayed webhook finds it and does nothing'),
		settlementNote: z.string().nullable().describe('Why a payment was settled in an unusual state (e.g. paid after expiry)'),
		lastEvent: z.record(z.string(), z.unknown()).nullable().describe('Last provider event received, as sent'),
		counterpartyType: docEnum(['customer', 'supplier', 'employee', 'investor'], 'Kind of party paid or paying').nullable(),
		counterpartyId: z.string().nullable().describe('Id of the counterparty in its owning module'),
		amount: docMoney('Payment amount in minor units; must equal the sum of the allocations'),
		currencyCode: z.string().describe('Always `IDR`'),
		paymentMethod: docEnum(PAYMENT_METHODS),
		paymentDate: docDate('Date the money moved').nullable(),
		status: docEnum(PAYMENT_STATUSES, 'Ledger flow `draft → submitted → approved → executed`, or `void`; gateway checkouts use `pending`, `paid`, `expired`, `failed`'),
		requestedBy: docUserId('User who created the payment').nullable(),
		requestedAt: docTimestamp().nullable(),
		submittedAt: docTimestamp().nullable(),
		approvedBy: docUserId('User who approved it').nullable(),
		approvedAt: docTimestamp().nullable(),
		executedBy: docUserId('User who executed it').nullable(),
		executedAt: docTimestamp('When it was executed: allocations applied and cash movement posted').nullable(),
		cashBankAccountId: z.string().nullable().describe('Cash or bank account the money moves through; required to execute'),
		referenceNumber: z.string().nullable().describe('Bank or cheque reference typed by staff'),
		notes: z.string().nullable(),
		voidedAt: docTimestamp().nullable(),
		voidReason: z.string().nullable(),
		withholdingTaxId: z.string().nullable().describe('PPh withheld from a supplier payment (tax id)'),
		withholdingAmount: docMoney('PPh withheld, in minor units; the bank pays `amount - withholdingAmount`'),
		taxObjectCode: z.string().nullable().describe('Tax object code of the withholding'),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp('Set when the payment is soft-deleted').nullable(),
	})
	.describe('A payment document of the single payment ledger')
	.meta({ id: 'PaymentView' });

/** `data` of the checkout routes: a gateway payment without the raw provider event. */
export const checkoutViewSchema = paymentViewSchema
	.omit({ lastEvent: true, deletedAt: true })
	.describe('An online payment checkout of an invoice')
	.meta({ id: 'PaymentCheckoutView' });

/** `data` of `GET /payments/checkouts/status`. */
export const checkoutStatusSchema = z.object({
	enabled: z.boolean().describe('True when an active default gateway is configured'),
	provider: docEnum(GATEWAY_PROVIDERS, 'Provider of the default gateway').nullable(),
});

/** `data` of the gateway admin routes: a gateway without its sealed secrets. */
export const gatewayViewSchema = z
	.object({
		id: docId('Gateway id'),
		organizationId: z.string().nullable(),
		provider: docEnum(GATEWAY_PROVIDERS),
		code: z.string().describe('Short code, unique per organization and provider'),
		name: z.string(),
		mode: docEnum(GATEWAY_MODES, '`sandbox` for testing, `live` for real money'),
		config: z.record(z.string(), z.unknown()).nullable().describe('Non-secret provider settings'),
		secretLast4: z.string().nullable().describe('Last four characters of the API secret, to recognise which one is loaded'),
		keyVersion: z.number().int().describe('Version of the key the secrets are sealed with'),
		isActive: z.boolean(),
		isDefault: z.boolean().describe('The gateway that opens new checkouts; one per organization'),
		rotatedAt: docTimestamp('When the secret was last replaced').nullable(),
		createdBy: docUserId().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		hasSecret: z.boolean().describe('Whether an API secret is loaded; the secret itself is never returned'),
		hasWebhookToken: z.boolean().describe('Whether a webhook verification token is loaded; never returned'),
	})
	.describe('A payment gateway configuration; secrets are write-only')
	.meta({ id: 'GatewayView' });
