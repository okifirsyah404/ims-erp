import type { ErpContext } from '@authorization/elysia-auth';
import { type IPermissionResolver, PERMISSION_RESOLVER_TOKEN } from '@authorization/permission-resolver';
import { container } from 'tsyringe';
import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { created, ok, okPaginated } from '@http/response';
import { z } from 'zod';
import { TICKET_SERVICE_TOKEN } from '../constants/di';
import {
	assignTicketSchema,
	closeTicketSchema,
	createTicketSchema,
	resolveTicketSchema,
	ticketCommentSchema,
	ticketIdParamSchema,
	ticketListQuerySchema,
	warrantyCheckQuerySchema,
} from '../contracts/ticket.contract';
import { ticketMessageSchema, ticketPersonSchema, ticketRecordSchema, ticketWarrantyCheckSchema } from '../contracts/ticket-response.contract';
import type { TPerson, TTicketComment, TTicketContext, TTicketView } from '../services/ticket.service';
import type { TWarrantyCheck } from '@app/project/services/warranty.service';

/** Drift guard: the documented response schemas fit what the service returns. */
export type TTicketDocs = [
	AssertDoc<DocFits<TTicketView, typeof ticketRecordSchema>>,
	AssertDoc<DocFits<TTicketComment, typeof ticketMessageSchema>>,
	AssertDoc<DocFits<TPerson, typeof ticketPersonSchema>>,
	AssertDoc<DocFits<TWarrantyCheck, typeof ticketWarrantyCheckSchema>>,
];

/** Shared explanation of who sees and works a ticket (verified in `TicketService`). */
const VISIBILITY =
	'A ticket manager (holder of `service_ticket:assign` or `service_ticket:close`) sees and works every ticket; everyone else sees and works only the tickets assigned to them, and another ticket answers 404 as if it did not exist.';

/**
 * REST controller for service tickets (`/service-tickets`, ADR-0011 step
 * 6c). Reading needs `service_ticket:read` (managers see all, others their
 * assigned tickets); creating `:create`; assigning `:assign`; starting and
 * reopening `:update`; resolving `:resolve`; closing `:close`.
 */
export class TicketController {
	static plugin() {
		const service = container.resolve(TICKET_SERVICE_TOKEN);
		const permissions = container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN);
		const context = async (erp: ErpContext): Promise<TTicketContext> => {
			const roles = erp.member.role.split(',').map((role) => role.trim());
			const [assign, close] = await Promise.all([
				permissions.hasPermission(erp.organizationId, roles, { service_ticket: ['assign'] }),
				permissions.hasPermission(erp.organizationId, roles, { service_ticket: ['close'] }),
			]);
			return { organizationId: erp.organizationId, actorUserId: erp.session.user.id, canManage: assign || close };
		};
		const id = (params: unknown) => ticketIdParamSchema.parse(params).id;

		return domainPlugin({ name: 'tickets', prefix: '/tickets', tags: ['Ticket'], guards: 'erp' })
			.get('', async ({ query, erp }) => okPaginated(await service.list(await context(erp), ticketListQuerySchema.parse(query))), {
				erp: { permission: ['service_ticket:read'] },
				detail: routeDoc({
					summary: 'List service tickets',
					description: `Paginated service tickets, newest first, filterable by state, customer, project (\`projectId\`, the project detail tickets card), free text and unit: \`productUnitId\` or \`componentUnitId\` gives the service history of one unit (BE-11-1; the unit is resolved from the typed serial when the ticket is opened). ${VISIBILITY} Each row carries the assigned technician.`,
					permission: ['service_ticket:read'],
					query: ticketListQuerySchema,
					response: ticketRecordSchema,
					paginated: true,
					errors: { 422: 'Both `productUnitId` and `componentUnitId` given (`aftersales.ticketUnitFilter`)' },
				}),
			})
			.get('/warranty-check', async ({ query }) => ok(await service.checkWarranty(warrantyCheckQuerySchema.parse(query))), {
				erp: { permission: ['service_ticket:create'] },
				detail: routeDoc({
					summary: 'Check the warranty of a serial number or project',
					description:
						"Looks up the warranty status of a serial number (through the shipped delivery note, the project and its warranty certificate) or of a project, as of today's business date (Asia/Jakarta). The new-ticket form calls it live; nothing is stored. `warrantySource` says whether the end date came from the certificate, the unit's own warranty date or the product's standard months.",
					permission: ['service_ticket:create'],
					query: warrantyCheckQuerySchema,
					response: ticketWarrantyCheckSchema,
				}),
			})
			.get('/technicians', async ({ erp }) => ok(await service.technicians(await context(erp))), {
				erp: { permission: ['service_ticket:assign'] },
				detail: routeDoc({
					summary: 'List the technicians a ticket can be assigned to',
					description:
						'Members of the caller\'s organization (first 100) whose roles hold `service_ticket:update`, sorted by name. These are the only users `POST /tickets/{id}/assign` accepts.',
					permission: ['service_ticket:assign'],
					response: z.array(ticketPersonSchema),
				}),
			})
			.get('/:id', async ({ params, erp }) => ok(await service.get(await context(erp), id(params))), {
				erp: { permission: ['service_ticket:read'] },
				detail: routeDoc({
					summary: 'Get a service ticket',
					description: `One service ticket with its assigned technician. ${VISIBILITY}`,
					permission: ['service_ticket:read'],
					params: ticketIdParamSchema,
					response: ticketRecordSchema,
					errors: { 404: 'The ticket does not exist, or the caller is not a manager and it is not assigned to them (`aftersales.ticketNotFound`)' },
				}),
			})
			.get('/:id/comments', async ({ params, erp }) => ok(await service.listComments(await context(erp), id(params))), {
				erp: { permission: ['service_ticket:read'] },
				detail: routeDoc({
					summary: 'List the messages of a ticket',
					description: `The message thread of a ticket, oldest first, staff view: internal notes, staff replies and customer messages (ERP-0022). Only \`customer\`-visible messages reach the customer portal. ${VISIBILITY}`,
					permission: ['service_ticket:read'],
					params: ticketIdParamSchema,
					response: z.array(ticketMessageSchema),
					errors: { 404: 'The ticket does not exist or is not visible to the caller (`aftersales.ticketNotFound`)' },
				}),
			})
			.post(
				'/:id/comments',
				async ({ params, body, erp, status }) =>
					status(201, created(await service.addComment(await context(erp), id(params), ticketCommentSchema.parse(body)))),
				{
					erp: { permission: ['service_ticket:update'] },
					detail: routeDoc({
						summary: 'Add a message to a ticket',
						description: `Adds a staff message authored by the caller: an internal note (default) or a reply the customer sees in the portal (ERP-0022). A closed ticket takes no new messages. ${VISIBILITY}`,
						permission: ['service_ticket:update'],
						params: ticketIdParamSchema,
						body: ticketCommentSchema,
						response: ticketMessageSchema,
						status: 201,
						errors: {
							404: 'The ticket does not exist or is not visible to the caller (`aftersales.ticketNotFound`)',
							422: 'The ticket is closed (`aftersales.ticketState.comment`)',
						},
					}),
				},
			)
			.post(
				'',
				async ({ body, erp, status }) => status(201, created(await service.create(await context(erp), createTicketSchema.parse(body)))),
				{
					erp: { permission: ['service_ticket:create'] },
					detail: routeDoc({
						summary: 'Open a service ticket',
						description:
							'Opens a ticket in state `new`, unassigned, with the next ticket number (allocated in the same transaction, no gaps). The customer must be active; a given project must belong to that customer. The warranty is checked as of `reportedAt` and the result (in warranty, end date, certificate) is stored on the ticket; a serial number that was delivered to another customer is refused. Publishes `service_ticket.updated` (`created`) to the outbox.',
						permission: ['service_ticket:create'],
						body: createTicketSchema,
						response: ticketRecordSchema,
						status: 201,
						errors: {
							422: 'The customer is missing or inactive (`aftersales.ticketRef.customer`), the project does not belong to the customer (`aftersales.ticketRef.project`), or the serial number was delivered to another customer (`aftersales.ticketRef.serial`)',
						},
					}),
				},
			)
			.post(
				'/:id/assign',
				async ({ params, body, erp }) => ok(await service.assign(await context(erp), id(params), assignTicketSchema.parse(body).assigneeUserId)),
				{
					erp: { permission: ['service_ticket:assign'] },
					detail: routeDoc({
						summary: 'Assign a technician to a ticket',
						description: `Sets the assignee of a ticket that is \`new\` or \`in_progress\`; the state does not change. The assignee must be a member who holds \`service_ticket:update\` (see \`GET /tickets/technicians\`). Reassigning is allowed. Publishes \`service_ticket.updated\` (\`assigned\`). ${VISIBILITY}`,
						permission: ['service_ticket:assign'],
						params: ticketIdParamSchema,
						body: assignTicketSchema,
						response: ticketRecordSchema,
						errors: {
							404: 'The ticket does not exist or is not visible to the caller (`aftersales.ticketNotFound`)',
							422: 'The user cannot work tickets (`aftersales.ticketAssignee`), or the ticket is `resolved` or `closed` (`aftersales.ticketState.assign`)',
						},
					}),
				},
			)
			.post('/:id/start', async ({ params, erp }) => ok(await service.start(await context(erp), id(params))), {
				erp: { permission: ['service_ticket:update'] },
				detail: routeDoc({
					summary: 'Start work on a ticket',
					description: `Moves a \`new\` ticket to \`in_progress\`. Only the assignee or a ticket manager may work the ticket. Publishes \`service_ticket.updated\` (\`started\`). ${VISIBILITY}`,
					permission: ['service_ticket:update'],
					params: ticketIdParamSchema,
					response: ticketRecordSchema,
					errors: {
						403: 'The caller is neither the assignee nor a ticket manager (`aftersales.ticketForbidden`)',
						404: 'The ticket does not exist or is not visible to the caller (`aftersales.ticketNotFound`)',
						422: 'The ticket is not `new` (`aftersales.ticketState.start`)',
					},
				}),
			})
			.post(
				'/:id/resolve',
				async ({ params, body, erp }) => ok(await service.resolve(await context(erp), id(params), resolveTicketSchema.parse(body))),
				{
					erp: { permission: ['service_ticket:resolve'] },
					detail: routeDoc({
						summary: 'Resolve a ticket',
						description: `Records the resolution text and the service cost, and moves a \`new\` or \`in_progress\` ticket to \`resolved\` (resolver and time are stored). Only the assignee or a ticket manager may resolve. The ticket then waits for the customer's confirmation (\`POST /tickets/{id}/close\`) or may be reopened. Publishes \`service_ticket.updated\` (\`resolved\`). ${VISIBILITY}`,
						permission: ['service_ticket:resolve'],
						params: ticketIdParamSchema,
						body: resolveTicketSchema,
						response: ticketRecordSchema,
						errors: {
							403: 'The caller is neither the assignee nor a ticket manager (`aftersales.ticketForbidden`)',
							404: 'The ticket does not exist or is not visible to the caller (`aftersales.ticketNotFound`)',
							422: 'The ticket is already `resolved` or `closed` (`aftersales.ticketState.resolve`)',
						},
					}),
				},
			)
			.post('/:id/reopen', async ({ params, erp }) => ok(await service.reopen(await context(erp), id(params))), {
				erp: { permission: ['service_ticket:update'] },
				detail: routeDoc({
					summary: 'Reopen a resolved ticket',
					description: `Moves a \`resolved\` ticket back to \`in_progress\` and clears the resolver and resolution time (the resolution text and cost stay until it is resolved again). Only the assignee or a ticket manager may reopen. A closed ticket cannot be reopened. Publishes \`service_ticket.updated\` (\`reopened\`). ${VISIBILITY}`,
					permission: ['service_ticket:update'],
					params: ticketIdParamSchema,
					response: ticketRecordSchema,
					errors: {
						403: 'The caller is neither the assignee nor a ticket manager (`aftersales.ticketForbidden`)',
						404: 'The ticket does not exist or is not visible to the caller (`aftersales.ticketNotFound`)',
						422: 'The ticket is not `resolved` (`aftersales.ticketState.reopen`)',
					},
				}),
			})
			.post(
				'/:id/close',
				async ({ params, body, erp }) => ok(await service.close(await context(erp), id(params), closeTicketSchema.parse(body))),
				{
					erp: { permission: ['service_ticket:close'] },
					detail: routeDoc({
						summary: "Close a resolved ticket with the customer's confirmation",
						description: `Moves a \`resolved\` ticket to \`closed\`, recording who confirmed the fix and through which channel, plus the closing user and time. The closed ticket is registered in the document registry as the signed service report, and \`service_ticket.updated\` (\`closed\`) is published. A closed ticket takes no more messages. Unlike start, resolve and reopen, closing does not require being the assignee: any caller who can see the ticket and holds the close permission may close it. ${VISIBILITY}`,
						permission: ['service_ticket:close'],
						params: ticketIdParamSchema,
						body: closeTicketSchema,
						response: ticketRecordSchema,
						errors: {
							404: 'The ticket does not exist or is not visible to the caller (`aftersales.ticketNotFound`)',
							422: 'The ticket is not `resolved` (`aftersales.ticketState.close`)',
						},
					}),
				},
			);
	}
}
