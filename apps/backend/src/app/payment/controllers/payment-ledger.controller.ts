import { container } from 'tsyringe';
import type { ErpContext } from '@authorization/elysia-auth';
import type { TPaymentSelect } from '@drizzle/schemas/payment.schema';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import {
	paymentAllocationsSchema,
	paymentCreateSchema,
	paymentIdParamSchema,
	paymentListQuerySchema,
	paymentVoidSchema,
} from '../contracts/payment.contract';
import { paymentViewSchema } from '../contracts/payment-response.contract';
import { PAYMENT_SERVICE_TOKEN } from '../constants/di';
import type { IPaymentService } from '../contracts/payment.service.interface';

/** `/docs` must match the payment row the service returns. */
export type TPaymentLedgerDocs = [AssertDoc<DocFits<TPaymentSelect, typeof paymentViewSchema>>];

/** Errors every workflow transition can answer. */
const TRANSITION_ERRORS = {
	404: 'Payment not found',
	409: 'The payment is not in the status this step needs (`accounting.paymentInvalidTransition`)',
} as const;

/**
 * REST controller for the payment ledger (M09 F4, ADR-0024).
 *
 * @remarks
 * Permissions follow the D5 workflow: `payment:create` (draft and its
 * allocations), `payment:submit`, `payment:approve` (one approver role),
 * `payment:execute`, `payment:read` for the list and one document.
 *
 * `POST /payments/:id/void-executed` stays in Accounting (F7 reversal through a
 * month-end adjustment), so it is deliberately not mounted here.
 */
export class PaymentLedgerController {
	static plugin() {
		const payments = container.resolve<IPaymentService>(PAYMENT_SERVICE_TOKEN);

		const ctxOf = (erp: ErpContext) => ({
			organizationId: erp.organizationId,
			actorUserId: erp.session.user.id,
		});

		return domainPlugin({
			name: 'payment-ledger',
			prefix: '',
			tags: ['Payment'],
			guards: 'erp',
		})
			.get(
				'/payments',
				async ({ query, erp }) =>
					okPaginated(
						await payments.list({
							organizationId: erp.organizationId,
							...paymentListQuerySchema.parse(query),
						}),
					),
				{
					erp: { permission: ['payment:read'] },
					detail: routeDoc({
						summary: 'List payments',
						description:
							'One page of the organization’s payment ledger, newest first: customer receipts, supplier disbursements, online checkouts and investor payouts. Filter by status, type or counterparty kind.',
						permission: ['payment:read'],
						query: paymentListQuerySchema,
						response: paymentViewSchema,
						paginated: true,
					}),
				},
			)
			.get(
				'/payments/:id',
				async ({ params, erp }) => ok(await payments.get(erp.organizationId, paymentIdParamSchema.parse(params).id)),
				{
					erp: { permission: ['payment:read'] },
					detail: routeDoc({
						summary: 'Get a payment',
						description: 'One payment document with its status, workflow actors and withholding.',
						permission: ['payment:read'],
						params: paymentIdParamSchema,
						response: paymentViewSchema,
						errors: { 404: 'Payment not found' },
					}),
				},
			)
			.post(
				'/payments',
				async ({ body, erp, status }) => {
					const input = paymentCreateSchema.parse(body);
					const payment = await payments.create(ctxOf(erp), input, input.allocations);
					if (input.allocations.length > 0) {
						await payments.setAllocations(ctxOf(erp), payment.id, input.allocations);
					}
					return status(201, created(payment));
				},
				{
					erp: { permission: ['payment:create'] },
					detail: routeDoc({
						summary: 'Create a draft payment',
						description:
							'Creates a payment in status `draft` and numbers it from the payment series. Optional `allocations` are validated against the payables they settle and stored while the payment is a draft. Nothing moves until the payment is submitted, approved and executed. `withholding` (PPh) is allowed only on a supplier disbursement and must stay below the amount.',
						permission: ['payment:create'],
						body: paymentCreateSchema,
						status: 201,
						response: paymentViewSchema,
						successDescription: 'The draft payment',
						errors: {
							422: 'The allocations do not add up to the amount, exceed what is outstanding, target a payable that is not issued, or mix payable kinds; or the withholding is invalid',
						},
					}),
				},
			)
			.put(
				'/payments/:id/allocations',
				async ({ params, body, erp }) => {
					const { allocations } = paymentAllocationsSchema.parse(body);
					return ok(
						await payments.setAllocations(
							ctxOf(erp),
							paymentIdParamSchema.parse(params).id,
							allocations,
						),
					);
				},
				{
					erp: { permission: ['payment:create'] },
					detail: routeDoc({
						summary: 'Replace the allocations of a draft payment',
						description:
							'Makes the allocation set of a draft payment equal to the one sent: pairs no longer listed are removed, new ones added. Only a `draft` payment can change; the amounts must add up exactly to the payment amount and each must not exceed what the payable still owes.',
						permission: ['payment:create'],
						params: paymentIdParamSchema,
						body: paymentAllocationsSchema,
						response: paymentViewSchema,
						errors: {
							404: 'Payment not found',
							409: 'The payment is no longer a draft (`accounting.paymentInvalidTransition`)',
							422: 'The allocations do not add up to the amount, exceed what is outstanding, target a payable that is not issued, or mix payable kinds',
						},
					}),
				},
			)
			.post(
				'/payments/:id/submit',
				async ({ params, erp }) =>
					ok(await payments.submit(ctxOf(erp), paymentIdParamSchema.parse(params).id)),
				{
					erp: { permission: ['payment:submit'] },
					detail: routeDoc({
						summary: 'Submit a payment for approval',
						description: 'Moves a payment `draft → submitted`. Its allocations can no longer be replaced.',
						permission: ['payment:submit'],
						params: paymentIdParamSchema,
						response: paymentViewSchema,
						errors: TRANSITION_ERRORS,
					}),
				},
			)
			.post(
				'/payments/:id/approve',
				async ({ params, erp }) =>
					ok(await payments.approve(ctxOf(erp), paymentIdParamSchema.parse(params).id)),
				{
					erp: { permission: ['payment:approve'] },
					detail: routeDoc({
						summary: 'Approve a payment',
						description: 'Moves a payment `submitted → approved` (single approver role, D5). Execution still needs a separate `payment:execute` call.',
						permission: ['payment:approve'],
						params: paymentIdParamSchema,
						response: paymentViewSchema,
						errors: TRANSITION_ERRORS,
					}),
				},
			)
			.post(
				'/payments/:id/execute',
				async ({ params, erp }) =>
					ok(await payments.execute(ctxOf(erp), paymentIdParamSchema.parse(params).id)),
				{
					erp: { permission: ['payment:execute'] },
					detail: routeDoc({
						summary: 'Execute an approved payment',
						description:
							'Moves a payment `approved → executed`. In one transaction it checks that the allocations add up to the amount, applies them to the invoices or bills (updating their outstanding totals and the AR/AP mirrors) and posts the cash movement with its journal. Needs a cash/bank account on the payment. For a supplier disbursement with `withholding`, it also records the withholding in Tax (ERP-0140, reworked by ERP-0257): one bukti potong per allocated bill, over the bill\u2019s DPP without VAT, with the supplier NPWP and the bill as the `CommercialInvoice` reference; a payment without bill allocations keeps one record over the whole amount with the payment as `PaymentProof`. The journal stays one per payment.',
						permission: ['payment:execute'],
						params: paymentIdParamSchema,
						response: paymentViewSchema,
						errors: {
							404: 'Payment not found',
							409: 'The payment is not `approved` (`accounting.paymentInvalidTransition`)',
							422: 'No cash/bank account, the allocations do not add up to the amount, a target is no longer issued, or an allocation exceeds what is outstanding',
						},
					}),
				},
			)
			.post(
				'/payments/:id/void',
				async ({ params, body, erp }) =>
					ok(
						await payments.void(
							ctxOf(erp),
							paymentIdParamSchema.parse(params).id,
							paymentVoidSchema.parse(body).reason,
						),
					),
				{
					erp: { permission: ['payment:approve'] },
					detail: routeDoc({
						summary: 'Void a payment that was not executed',
						description:
							'Voids a payment that has not been executed and records the reason. An executed payment cannot be voided here: it is corrected through a period-end adjustment (F7 reversal, Accounting).',
						permission: ['payment:approve'],
						params: paymentIdParamSchema,
						body: paymentVoidSchema,
						response: paymentViewSchema,
						errors: {
							404: 'Payment not found',
							409: 'The payment is already executed (`accounting.paymentVoidNotAllowed`) or already void (`accounting.paymentInvalidTransition`)',
						},
					}),
				},
			);
	}
}
