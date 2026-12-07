import { CUSTOMER_SERVICE_TOKEN } from '@app/customer/constants/di';
import type { CustomerService, TLeadCustomerRef } from '@app/customer/services/customer.service';
import { ORGANIZATION_SERVICE_TOKEN } from '@app/organization/constants/di';
import type { OrganizationService } from '@app/organization/services/organization.service';
import { USER_SERVICE_TOKEN } from '@app/user/constants/di';
import type { UserService } from '@app/user/services/user.service';
import {
	type IPermissionResolver,
	PERMISSION_RESOLVER_TOKEN,
} from '@authorization/permission-resolver';
import type {
	TLeadActivitySelect,
	TLeadAttachmentSelect,
	TLeadItemSelect,
	TLeadSelect,
} from '@drizzle/schemas/project.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { OUTBOX_SERVICE_TOKEN } from '@app/automation/constants/di';
import type { OutboxService } from '@app/automation/services/outbox.service';
import { DOCUMENT_SERVICE_TOKEN } from '@app/document/constants/di';
import type { DocumentService } from '@app/document/services/document.service';
import { EXPORTED_PRODUCT_SERVICE_TOKEN } from '@app/product/constants/di';
import type { ExportedProductService } from '@app/product/services/exported-product.service';
import { inject, injectable } from 'tsyringe';
import type { CatalogItemType } from '@shared/catalog/catalog-item';
import {
	LEAD_ACTIVITY_REPOSITORY_TOKEN,
	LEAD_ATTACHMENT_REPOSITORY_TOKEN,
	LEAD_ITEM_REPOSITORY_TOKEN,
	LEAD_REPOSITORY_TOKEN,
} from '../constants/di';
import type {
	TCreateLeadInput,
	TLeadActivityInput,
	TLeadItemInput,
	TLeadListQuery,
	TLeadStatusInput,
	TUpdateLeadInput,
} from '../contracts/lead.contract';
import type {
	ILeadActivityRepository,
	ILeadAttachmentRepository,
	ILeadItemRepository,
	ILeadRepository,
	TLeadItemCreateData,
} from '../contracts/lead.repository.interface';
import {
	LeadAlreadyConvertedError,
	LeadAssigneeInvalidError,
	LeadAssignForbiddenError,
	LeadAttachmentNotFoundError,
	LeadClosedError,
	LeadCustomerUnavailableError,
	LeadItemInvalidError,
	LeadLostError,
	LeadNotFoundError,
} from '../errors/lead.errors';
import { leadCreatedEvent } from '../utils/lead-event';
import { leadFollowUpEvent, type TLeadOwnerContact } from '../utils/lead-follow-up';
import { businessDateOf } from '@utils/business-date.util';
import {
	assertImportFile,
	cellsOf,
	ImportFileError,
	MAX_IMPORT_ROWS,
	readRows,
	templateWorkbook,
	type TImportResult,
	type TRowError,
} from '@shared/import';

/** Columns of the lead import template, in order. */
const LEAD_IMPORT_COLUMNS = [
	'leadRef',
	'customerEmail',
	'customerName',
	'customerPhone',
	'companyName',
	'needs',
	'source',
	'estimatedValue',
	'productCode',
	'itemKind',
	'quantity',
	'unitPrice',
] as const;

/** Whole or decimal rupiah as typed (`1.500.000`, `1500000,50`) → minor units. */
function rupiahMinor(value: string): number | null {
	if (value.trim() === '') return 0;
	const normalized = value.replace(/[Rp\s]/gi, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
	if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
	return Math.round(Number(normalized) * 100);
}

export type TLeadContext = {
	/** Caller's organization (decides permissions, not which leads exist). */
	organizationId: string;
	actorUserId: string;
	/**
	 * `lead:assign` holder (resolved by the controller with the dynamic
	 * permission resolver): sees every lead and may assign. Otherwise only
	 * leads assigned to the caller are visible.
	 */
	canManage: boolean;
};

export type TLeadPerson = { userId: string; name: string };
export type TLeadItemProduct = {
	id: string;
	code: string;
	sku: string;
	name: string;
	unitLabel: string;
	productKind: string;
};
export type TLeadItemView = TLeadItemSelect & { product: TLeadItemProduct | null };
export type TLeadView = TLeadSelect & {
	assignee: TLeadPerson | null;
	customer: TLeadCustomerRef | null;
	items: TLeadItemView[];
};
/** Attachment metadata for the admin; the document link is enough for the UI. */
export type TLeadAttachmentView = Omit<TLeadAttachmentSelect, 'deletedAt'>;
export type TLeadDetail = TLeadView & {
	activities: (TLeadActivitySelect & { author: TLeadPerson | null })[];
	attachments: TLeadAttachmentView[];
};

const toDate = (ms: number | null | undefined) => (ms === undefined ? undefined : ms === null ? null : new Date(ms));

/** Download links for attachments live this long (seconds). */
const ATTACHMENT_URL_SECONDS = 300;

/**
 * Lead pipeline use cases (M02, ADR-0011 step 3b; customer-first DB-4).
 *
 * @remarks
 * Leads are company-wide; visibility is a service rule (see
 * {@link TLeadContext.canManage}) and anything not visible answers 404.
 * Customer labels and product lines are batch-resolved through the owning
 * module's exported service; the project module never joins their tables.
 */
@injectable()
export class LeadService {
	constructor(
		@inject(LEAD_REPOSITORY_TOKEN)
		private readonly leads: ILeadRepository,
		@inject(LEAD_ITEM_REPOSITORY_TOKEN)
		private readonly items: ILeadItemRepository,
		@inject(LEAD_ACTIVITY_REPOSITORY_TOKEN)
		private readonly activities: ILeadActivityRepository,
		@inject(LEAD_ATTACHMENT_REPOSITORY_TOKEN)
		private readonly attachments: ILeadAttachmentRepository,
		@inject(CUSTOMER_SERVICE_TOKEN)
		private readonly customers: Pick<
			CustomerService,
			| 'getActiveCustomer'
			| 'leadCustomerRefs'
			| 'searchCustomerIds'
			| 'findOrCreateProspect'
			| 'findCustomerByEmail'
		>,
		@inject(ORGANIZATION_SERVICE_TOKEN)
		private readonly organizations: Pick<OrganizationService, 'getMemberRole'>,
		@inject(PERMISSION_RESOLVER_TOKEN)
		private readonly permissions: IPermissionResolver,
		@inject(USER_SERVICE_TOKEN)
		private readonly users: Pick<UserService, 'getUser'>,
		@inject(EXPORTED_PRODUCT_SERVICE_TOKEN)
		private readonly products: Pick<ExportedProductService, 'productsById' | 'productsBySku'>,
		@inject(DOCUMENT_SERVICE_TOKEN)
		private readonly documents: Pick<DocumentService, 'detail' | 'downloadFile'>,
		@inject(OUTBOX_SERVICE_TOKEN)
		private readonly outbox: Pick<OutboxService, 'publish'>,
	) {}

	/** The owner's contact for a reminder; `null` without an owner. */
	private async ownerContact(userId: string | null): Promise<TLeadOwnerContact | null> {
		if (!userId) return null;
		const user = await this.users.getUser(userId).catch(() => null);
		return { userId, name: user?.name ?? null, phone: user?.phone ?? null, email: user?.email ?? null };
	}

	/**
	 * Daily `lead.follow_up_due` reminders (ERP-0066, weekdays): open leads
	 * whose planned follow-up is today or past go to their owner; more than 3
	 * days late they are published again as `overdue` (n8n adds the sales
	 * manager). Once per (lead, planned time, stage) through the outbox
	 * dedupe key, so re-runs and a new follow-up date behave.
	 */
	async publishFollowUpNotices(now = new Date()): Promise<{ processed: number; skipped: number }> {
		const today = businessDateOf(now);
		const endOfToday = new Date(`${today}T23:59:59.999+07:00`);
		let processed = 0;
		let skipped = 0;
		for (const lead of await this.leads.listFollowUpsDue(endOfToday)) {
			if (!lead.nextFollowUpAt) continue;
			const dueDate = businessDateOf(lead.nextFollowUpAt);
			const daysOverdue = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86_400_000);
			const data = leadFollowUpEvent(lead, dueDate, daysOverdue, await this.ownerContact(lead.ownerUserId));
			const message = await this.outbox.publish('lead.follow_up_due', { type: 'lead', id: lead.id }, data, {
				dedupeKey: `lead.follow_up_due:${lead.id}:${lead.nextFollowUpAt.getTime()}:${data.stage}`,
			});
			if (message) processed += 1;
			else skipped += 1;
		}
		return { processed, skipped };
	}

	private async requireVisible(ctx: TLeadContext, id: string): Promise<TLeadSelect> {
		const lead = await this.leads.findById(id);
		if (!lead || (!ctx.canManage && lead.ownerUserId !== ctx.actorUserId)) throw new LeadNotFoundError();
		return lead;
	}

	private async people(userIds: (string | null)[]): Promise<Map<string, TLeadPerson>> {
		const ids = [...new Set(userIds.filter((id): id is string => !!id))];
		const found = await Promise.all(ids.map((id) => this.users.getUser(id)));
		return new Map(
			found.flatMap((user) => (user ? [[user.id, { userId: user.id, name: user.name }] as const] : [])),
		);
	}

	/** Customer labels and product lines for a page of leads, in two queries. */
	private async decorate(
		rows: TLeadSelect[],
	): Promise<Array<TLeadView>> {
		const [customers, itemRows, people] = await Promise.all([
			this.customers.leadCustomerRefs(
				rows.map((row) => row.customerId).filter((id): id is string => !!id),
			),
			this.items.listByLeads(rows.map((row) => row.id)),
			this.people(rows.map((row) => row.ownerUserId)),
		]);
		const products = await this.products.productsById(
			itemRows.map((item) => item.itemId).filter((id): id is string => !!id),
		);
		const itemsByLead = new Map<string, TLeadItemView[]>();
		for (const item of itemRows) {
			const list = itemsByLead.get(item.leadId) ?? [];
			const product = item.itemId ? products.get(item.itemId) : undefined;
			list.push({
				...item,
				product: product
					? {
							id: product.id,
							code: product.code,
							sku: product.sku,
							name: product.name,
							unitLabel: product.unitLabel,
							productKind: product.productKind,
						}
					: null,
			});
			itemsByLead.set(item.leadId, list);
		}
		return rows.map((row) => ({
			...row,
			assignee: row.ownerUserId ? (people.get(row.ownerUserId) ?? null) : null,
			customer: row.customerId ? (customers.get(row.customerId) ?? null) : null,
			items: itemsByLead.get(row.id) ?? [],
		}));
	}

	/** The assignee must be a member of the caller's organization who can read leads. */
	private async assertAssignable(organizationId: string, userId: string) {
		const role = await this.organizations.getMemberRole(organizationId, userId);
		const roles = role?.split(',').map((name) => name.trim()) ?? [];
		if (!role || !(await this.permissions.hasPermission(organizationId, roles, { lead: ['read'] }))) {
			throw new LeadAssigneeInvalidError();
		}
	}

	/** Validates the customer and every product line before the write. */
	private async validatedItems(input: TLeadItemInput[]): Promise<TLeadItemCreateData[]> {
		const products = await this.products.productsById(input.map((item) => item.productId));
		return input.map((item, index) => {
			const product = products.get(item.productId);
			if (!product) throw new LeadItemInvalidError(index, 'product');
			return {
				itemType: product.productKind as CatalogItemType,
				itemId: product.id,
				productKind: product.productKind,
				quantity: String(item.quantity),
				unitPrice: item.unitPrice ?? null,
				note: item.note ?? null,
				sortOrder: index,
			};
		});
	}

	private async assertCustomer(customerId: string) {
		const customer = await this.customers.getActiveCustomer(customerId);
		if (!customer) throw new LeadCustomerUnavailableError();
		return customer;
	}

	async list(ctx: TLeadContext, query: TLeadListQuery): Promise<TPaginationResult<TLeadView>> {
		let ownerUserId: string | null | undefined;
		if (!ctx.canManage || query.assigned === 'me') ownerUserId = ctx.actorUserId;
		else if (query.assigned === 'unassigned') ownerUserId = null;
		else ownerUserId = query.assigned;
		const customerIds = query.search ? await this.customers.searchCustomerIds(query.search) : undefined;
		const result = await this.leads.paginate({
			page: query.page,
			limit: query.limit,
			search: query.search,
			customerIds,
			status: query.status,
			source: query.source,
			ownerUserId,
			followUpDueBefore: query.followUpDue ? new Date() : undefined,
			sort: query.sort,
			order: query.order,
		});
		return { meta: result.meta, data: await this.decorate(result.data) };
	}

	async get(ctx: TLeadContext, id: string): Promise<TLeadDetail> {
		const lead = await this.requireVisible(ctx, id);
		const [activities, attachments] = await Promise.all([
			this.activities.listByLead(id),
			this.attachments.listByLead(id),
		]);
		const [view] = await this.decorate([lead]);
		const people = await this.people([lead.ownerUserId, ...activities.map((a) => a.createdBy)]);
		return {
			...view,
			activities: activities.map((activity) => ({ ...activity, author: activity.createdBy ? (people.get(activity.createdBy) ?? null) : null })),
			attachments: attachments.map(({ deletedAt: _deleted, ...rest }) => rest),
		};
	}

	/** Short-lived download URL for the first live file of the linked document. */
	async attachmentUrl(ctx: TLeadContext, leadId: string, attachmentId: string) {
		await this.requireVisible(ctx, leadId);
		const attachment = (await this.attachments.listByLead(leadId)).find((a) => a.id === attachmentId);
		if (!attachment?.documentId) throw new LeadAttachmentNotFoundError();
		const document = await this.documents.detail(attachment.documentId, ctx.actorUserId);
		const file = document.files[0];
		if (!file) throw new LeadAttachmentNotFoundError();
		const download = await this.documents.downloadFile(document.id, file.id, ctx.actorUserId);
		return { url: download.url, expiresIn: ATTACHMENT_URL_SECONDS };
	}

	async create(ctx: TLeadContext, input: TCreateLeadInput): Promise<TLeadSelect> {
		await this.assertCustomer(input.customerId);
		const items = await this.validatedItems(input.items);
		// Non-managers always own what they create; managers may assign.
		let ownerUserId: string | null = ctx.actorUserId;
		if (ctx.canManage && input.assignedTo !== undefined) {
			ownerUserId = input.assignedTo;
			if (ownerUserId) await this.assertAssignable(ctx.organizationId, ownerUserId);
		}
		const { assignedTo: _ignored, items: _lines, nextFollowUpAt, ...rest } = input;
		const lead = await this.leads.create({ ...rest, nextFollowUpAt: toDate(nextFollowUpAt), ownerUserId, createdBy: ctx.actorUserId });
		await this.items.replace(lead.id, items);
		// n8n notifies the sales admin (M04); never fails the lead.
		await this.outbox.publish('lead.created', { type: 'lead', id: lead.id }, leadCreatedEvent(lead));
		return lead;
	}

	/**
	 * A lead from a WhatsApp chat (M04, ERP-0021) — the contract the
	 * WhatsApp inbox calls when an admin turns a chat into a lead.
	 *
	 * @remarks
	 * Customer-first (DB-4): the chat must carry an email so a customer can be
	 * found or created; without one the capture is refused.
	 */
	async captureFromChat(
		actorUserId: string,
		input: { name: string; whatsapp: string; needs: string | null; email?: string | null },
	): Promise<TLeadSelect> {
		if (!input.email) throw new LeadCustomerUnavailableError();
		const customer = await this.customers.findOrCreateProspect(
			{ name: input.name, email: input.email, phone: input.whatsapp, companyName: null },
			actorUserId,
		);
		const lead = await this.leads.create({
			customerId: customer.id,
			source: 'whatsapp',
			needs: input.needs ? input.needs.slice(0, 2000) : null,
			ownerUserId: null,
			createdBy: actorUserId,
		});
		await this.outbox.publish('lead.created', { type: 'lead', id: lead.id }, leadCreatedEvent(lead));
		return lead;
	}

	async update(ctx: TLeadContext, id: string, patch: TUpdateLeadInput): Promise<TLeadSelect> {
		const lead = await this.requireVisible(ctx, id);
		if (lead.status === 'won') throw new LeadClosedError();
		if (patch.customerId) await this.assertCustomer(patch.customerId);
		const items = patch.items ? await this.validatedItems(patch.items) : null;
		const { nextFollowUpAt, items: _lines, ...rest } = patch;
		const updated = await this.leads.update(id, { ...rest, nextFollowUpAt: toDate(nextFollowUpAt) });
		if (!updated) throw new LeadClosedError();
		if (items) await this.items.replace(id, items);
		return updated;
	}

	async changeStatus(ctx: TLeadContext, id: string, input: TLeadStatusInput): Promise<TLeadSelect> {
		const lead = await this.requireVisible(ctx, id);
		if (lead.status === 'won') throw new LeadClosedError();
		const updated = await this.leads.setStatus(id, input.status, input.status === 'lost' ? (input.lostReason ?? null) : null);
		if (!updated) throw new LeadClosedError();
		return updated;
	}

	/**
	 * Cross-module contract for sales: confirms the lead exists and, when it is
	 * still before the quotation stage, moves it to `quotation`. Not bound to
	 * the caller's lead visibility — the quotation's creator may not own it.
	 *
	 * @returns `false` when the lead does not exist (or is archived)
	 */
	async noteQuotation(leadId: string): Promise<boolean> {
		const lead = await this.leads.findById(leadId);
		if (!lead) return false;
		await this.leads.markQuoted(leadId);
		return true;
	}

	async assign(ctx: TLeadContext, id: string, userId: string | null): Promise<TLeadSelect> {
		if (!ctx.canManage) throw new LeadAssignForbiddenError();
		await this.requireVisible(ctx, id);
		if (userId) await this.assertAssignable(ctx.organizationId, userId);
		const updated = await this.leads.assign(id, userId);
		if (!updated) throw new LeadNotFoundError();
		return updated;
	}

	async addActivity(ctx: TLeadContext, id: string, input: TLeadActivityInput): Promise<TLeadActivitySelect> {
		await this.requireVisible(ctx, id);
		const activity = await this.activities.create({
			leadId: id,
			activityType: input.activityType,
			notes: input.notes,
			occurredAt: new Date(input.occurredAt ?? Date.now()),
			createdBy: ctx.actorUserId,
		});
		if (input.nextFollowUpAt !== undefined) {
			await this.leads.update(id, { nextFollowUpAt: toDate(input.nextFollowUpAt) });
		}
		return activity;
	}

	/**
	 * Marks an open lead `won`. The customer already exists on the lead
	 * (customer-first, DB-4); conversion creates no customer.
	 */
	async convert(ctx: TLeadContext, id: string): Promise<TLeadSelect> {
		const lead = await this.requireVisible(ctx, id);
		if (lead.status === 'won' || lead.convertedAt) throw new LeadAlreadyConvertedError();
		if (lead.status === 'lost') throw new LeadLostError();
		const converted = await this.leads.markConverted(id);
		if (!converted) throw new LeadAlreadyConvertedError();
		return converted;
	}

	/** The `.xlsx` template of the lead import (WA-2, BE-5). */
	leadTemplate(): Promise<Uint8Array> {
		return templateWorkbook('Prospek', [...LEAD_IMPORT_COLUMNS], [
			['LEAD-001', 'budi@example.com', 'Budi Santoso', '081234567890', 'PT Contoh', 'Akses pintu kantor', 'phone', '15000000', 'SKU-001', 'product', '2', '2500000'],
		]);
	}

	/**
	 * Imports leads from a filled template: one row per item, grouped by
	 * `leadRef`. Every row is validated first; when any row fails nothing is
	 * written and the errors come back per row.
	 */
	async importLeads(
		organizationId: string | null,
		actorUserId: string,
		file: unknown,
	): Promise<TImportResult> {
		const rows = await readRows(assertImportFile(file));
		if (rows.length === 0) throw new ImportFileError('empty');
		if (rows.length > MAX_IMPORT_ROWS) throw new ImportFileError('tooMany');
		const errors: TRowError[] = [];
		const parsed: Array<{
			row: number;
			leadRef: string;
			customerEmail: string;
			customerName: string;
			customerPhone: string | null;
			companyName: string | null;
			needs: string | null;
			source: string;
			estimatedValue: number | null;
			productCode: string;
			quantity: number;
			unitPrice: number | null;
		}> = [];
		for (const { row, cells: raw } of rows) {
			const cells = cellsOf(LEAD_IMPORT_COLUMNS, raw);
			const leadRef = cells.leadRef?.trim() ?? '';
			const email = cells.customerEmail?.trim().toLowerCase() ?? '';
			const name = cells.customerName?.trim() ?? '';
			const source = cells.source?.trim() ?? '';
			if (!leadRef) errors.push({ row, code: 'leadRefRequired', value: '' });
			if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errors.push({ row, code: 'emailInvalid', value: email });
			if (!name) errors.push({ row, code: 'nameRequired', value: '' });
			if (!['website', 'whatsapp', 'instagram', 'phone', 'referral', 'walk_in', 'other'].includes(source)) {
				errors.push({ row, code: 'sourceInvalid', value: source });
			}
			const quantity = Number(cells.quantity ?? '');
			if (!Number.isFinite(quantity) || quantity <= 0) errors.push({ row, code: 'quantityInvalid', value: cells.quantity ?? '' });
			const estimatedValue = rupiahMinor(cells.estimatedValue ?? '');
			if (estimatedValue === null) errors.push({ row, code: 'amountInvalid', value: cells.estimatedValue ?? '' });
			const unitPrice = rupiahMinor(cells.unitPrice ?? '');
			if (unitPrice === null) errors.push({ row, code: 'amountInvalid', value: cells.unitPrice ?? '' });
			parsed.push({
				row,
				leadRef,
				customerEmail: email,
				customerName: name,
				customerPhone: cells.customerPhone || null,
				companyName: cells.companyName || null,
				needs: cells.needs || null,
				source,
				estimatedValue,
				productCode: cells.productCode?.trim() ?? '',
				quantity,
				unitPrice,
			});
		}
		if (errors.length > 0) return { imported: 0, errors: errors.sort((a, b) => a.row - b.row) };

		const products = await this.products.productsBySku(
			organizationId,
			parsed.map((row) => row.productCode).filter(Boolean),
		);
		for (const row of parsed) {
			if (row.productCode && !products.has(row.productCode.toLowerCase())) {
				errors.push({ row: row.row, code: 'productNotFound', value: row.productCode });
			}
		}
		if (errors.length > 0) return { imported: 0, errors: errors.sort((a, b) => a.row - b.row) };

		const groups = new Map<string, typeof parsed>();
		for (const row of parsed) {
			const list = groups.get(row.leadRef) ?? [];
			list.push(row);
			groups.set(row.leadRef, list);
		}
		let imported = 0;
		for (const group of groups.values()) {
			const first = group[0]!;
			const customer = await this.customers.findOrCreateProspect(
				{
					name: first.customerName,
					email: first.customerEmail,
					phone: first.customerPhone,
					companyName: first.companyName,
				},
				actorUserId,
			);
			const lead = await this.leads.create({
				customerId: customer.id,
				source: first.source as TCreateLeadInput['source'],
				needs: first.needs,
				estimatedValue: first.estimatedValue,
				ownerUserId: actorUserId,
				createdBy: actorUserId,
			});
			const items: TLeadItemCreateData[] = group
				.filter((row) => row.productCode)
				.map((row, index) => {
					const product = products.get(row.productCode.toLowerCase())!;
					return {
						itemType: product.productKind as CatalogItemType,
						itemId: product.id,
						productKind: product.productKind,
						quantity: String(row.quantity),
						unitPrice: row.unitPrice,
						note: null,
						sortOrder: index,
					};
				});
			await this.items.replace(lead.id, items);
			await this.outbox.publish('lead.created', { type: 'lead', id: lead.id }, leadCreatedEvent(lead));
			imported += 1;
		}
		return { imported, errors: [] };
	}

	async archive(ctx: TLeadContext, id: string): Promise<void> {
		await this.requireVisible(ctx, id);
		if (!(await this.leads.softDelete(id))) throw new LeadNotFoundError();
	}
}
