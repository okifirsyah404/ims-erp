import { EXPORTED_TAX_SERVICE_TOKEN } from '@app/tax/constants/di';
import type { ExportedTaxService } from '@app/tax/services/exported-tax.service';
import { decideMakerChecker } from '@shared/approval/maker-checker';
import { AuditWriter } from '@shared/audit';
import { SALES_AUDIT_WRITER_TOKEN } from '../constants/di';
import { TICKET_BILLING_SERVICE_TOKEN } from '../constants/di';
import type { TicketBillingService } from './ticket-billing.service';
import { EXPORTED_CUSTOMER_SERVICE_TOKEN } from '@app/customer/constants/di';
import type { ExportedCustomerService } from '@app/customer/services/exported-customer.service';
import { EXPORTED_PROJECT_SERVICE_TOKEN, LEAD_SERVICE_TOKEN } from '@app/project/constants/di';
import type { ExportedProjectService, TProjectBadge } from '@app/project/services/exported-project.service';
import type { LeadService } from '@app/project/services/lead.service';
import { EXPORTED_PRODUCT_SERVICE_TOKEN } from '@app/product/constants/di';
import type { ExportedProductService } from '@app/product/services/exported-product.service';
import { activeCatalogItems, catalogColumns } from '@shared/catalog/catalog-item';
import { SALE_NUMBERING_SERVICE_TOKEN } from '../constants/di';
import type { SaleNumberingService } from './sale-numbering.service';
import { DOCUMENT_SERVICE_TOKEN } from '@app/document/constants/di';
import type { DocumentService } from '@app/document';
import { USER_SERVICE_TOKEN } from '@app/user/constants/di';
import type { UserService } from '@app/user/services/user.service';
import {
	type TQuotationItemSelect,
	type TQuotationSectionSelect,
	type TQuotationSelect,
	type TQuotationStatusHistorySelect,
} from '@drizzle/schemas/sale.schema';
import { businessDateOf } from '@utils/business-date.util';
import { EVENT_SERVICE_TOKEN } from '@app/automation/constants/di';
import type { EventService } from '@app/automation/services/event.service';
import { quotationStatusEvent } from '../utils/quotation-status-event';
import { quotationFollowUpEvent, quotationFollowUpStages } from '../utils/quotation-follow-up';
import type { TPaginationResult } from '@ims-erp/common';
import { documentImageUrl } from '@providers/s3/document-image';
import { type IObjectStorage, OBJECT_STORAGE_TOKEN } from '@providers/s3/object-storage';
import { inject, injectable } from 'tsyringe';
import { inTransaction, type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { pinoLogger } from '@providers/logger/logger';
import type { IQuotationSentDispatcher } from '../queues/quotation-sent.queue';
import { QUOTATION_REPOSITORY_TOKEN, QUOTATION_SENT_DISPATCHER_TOKEN, SALES_ORDER_REPOSITORY_TOKEN } from '../constants/di';
import type { ISalesOrderRepository } from '../contracts/sales-order.repository.interface';
import {
	QUOTATION_OPEN_STATUSES,
	type TQuotationBodyRequest,
	type TQuotationDecisionRequest,
	type TQuotationListQuery,
	type TQuotationLostRequest,
} from '../contracts/quotation.contract';
import type {
	IQuotationRepository,
	TQuotationHeaderData,
	TQuotationItemData,
	TQuotationSectionData,
} from '../contracts/quotation.repository.interface';
import {
	QuotationCustomerUnavailableError,
	QuotationDiscountTooLargeError,
	QuotationVatReasonRequiredError,
	QuotationItemUnavailableError,
	QuotationLeadNotFoundError,
	QuotationNetDiscountRateError,
	QuotationNotFoundError,
	QuotationSelfApprovalError,
	QuotationStateError,
} from '../errors/quotation.errors';
import { describeSchedule } from '../utils/payment-schedule';
import {
	computeTotals,
	DEFAULT_VAT_RATE_BPS,
	lineGross,
	lineTotal,
	quotationSummary,
} from '../utils/quotation-totals';
import { groupSections } from '../utils/quotation-sections';
import { isQuotationExpired, quotationExpiresAt } from '../utils/quotation-validity';

/** The tax master code of the VAT rate (OC4). */
export const PPN_TAX_CODE = 'PPN';

export type TQuotationContext = {
	actorUserId: string;
	/**
	 * Holders of `quotation:approve` or `quotation:export` (sales manager,
	 * owner, auditor) see every quotation; everyone else only their own
	 * (owner decision 2026-10-31, same rule as leads).
	 */
	canViewAll: boolean;
	/** P7-3 (K1): the actor's roles in the resolved organization (the owner may approve their own SPH). */
	roles?: readonly string[];
	/** P7-3: the actor's email, for a readable audit row. */
	email?: string | null;
	/** P7-3: the resolved organization, so the audit row shows in that organization's log. */
	organizationId?: string | null;
	/**
	 * Billing staff (`invoice:read`, e.g. finance) also see "Deal" (`won`)
	 * SPHs and that SPH's earlier revisions, read only (decision 2026-11-04).
	 */
	canViewDeals: boolean;
	/**
	 * ADR-0034 (BE-5-4): the call came with a personal API key (an outside
	 * program or an AI). It may revise only a quotation that is not approved or
	 * sent; the owner's approval stays the gate before anything reaches the
	 * customer.
	 */
	viaApiKey?: boolean;
};

/** Validity as shown to users (end of the "valid until" Jakarta day). */
export type TQuotationValidity = {
	/** Unix ms of 23:59:59.999 WIB on the valid-until date; null = open-ended. */
	expiresAt: number | null;
	/** Past `expiresAt` while still open (informational, not a status). */
	expired: boolean;
};

/** DB-11-1: the printed summary derived from the stored totals. */
export type TQuotationSummary = {
	/** Sum of the section totals (line totals after their discounts), printed "Sub total". */
	sectionsSubtotal: number;
	/** sectionsSubtotal − netDiscountAmount: the VAT base. */
	totalAfterDiscount: number;
};

export type TQuotationView = TQuotationSelect & TQuotationValidity & TQuotationSummary;

/** One line as shown, with a short-lived URL of its snapshotted photo. */
export type TQuotationItemView = TQuotationItemSelect & { imageUrl: string | null };

/** DB-11-1: a section with its lines and computed total. */
export type TQuotationSectionView = TQuotationSectionSelect & {
	/** Sum of the line totals of the section (computed, never stored). */
	total: number;
	items: TQuotationItemView[];
};

export type TQuotationPerson = { userId: string; name: string };

export type TQuotationDetail = TQuotationView & {
	/** DB-11-1: sections in print order, each with its lines and total. */
	sections: TQuotationSectionView[];
	revisions: Pick<TQuotationSelect, 'id' | 'code' | 'revision' | 'status' | 'grandTotal' | 'createdAt'>[];
	history: (TQuotationStatusHistorySelect & { by: TQuotationPerson | null })[];
	creator: TQuotationPerson | null;
	approver: TQuotationPerson | null;
	/** The live sales order of a Deal (`won`) SPH. */
	salesOrder: { id: string; code: string; status: string } | null;
	/** DB-3-6: the project of the live order, else the existing project the SPH names. */
	project: TProjectBadge | null;
};

function withValidity(quotation: TQuotationSelect): TQuotationView {
	const expiresAt = quotationExpiresAt(quotation.validUntil);
	return {
		...quotation,
		expiresAt,
		expired: isQuotationExpired(quotation.status, expiresAt),
		...quotationSummary(quotation),
	};
}


/**
 * Quotation (SPH) use cases (M02, ADR-0011 step 3c).
 *
 * @remarks
 * Quotations are company-wide. Customer, lead, item and numbering data come
 * through those modules' services; customer and line data are snapshotted
 * so later master-data edits never change an issued SPH. The stored totals
 * are a cache of the lines, recomputed on every write. Separation of duties:
 * the creator can never approve or reject their own SPH; there is no amount
 * limit (owner decision 2026-10-31). Anything not visible answers 404.
 */
@injectable()
export class QuotationService {
	constructor(
		@inject(QUOTATION_REPOSITORY_TOKEN)
		private readonly quotations: IQuotationRepository,
		@inject(EXPORTED_CUSTOMER_SERVICE_TOKEN)
		private readonly customers: Pick<ExportedCustomerService, 'getActiveCustomer' | 'getActiveCompany' | 'getSnapshot'>,
		@inject(LEAD_SERVICE_TOKEN)
		private readonly leads: Pick<LeadService, 'noteQuotation'>,
		/** BE-9-1: a line names a product model, component model or material. */
		@inject(EXPORTED_PRODUCT_SERVICE_TOKEN)
		private readonly items: Pick<ExportedProductService, 'productsById'>,
		@inject(SALE_NUMBERING_SERVICE_TOKEN)
		private readonly numbering: Pick<SaleNumberingService, 'next'>,
		@inject(USER_SERVICE_TOKEN)
		private readonly users: Pick<UserService, 'getUser'>,
		@inject(OBJECT_STORAGE_TOKEN)
		private readonly storage: Pick<IObjectStorage, 'presignGet'>,
		@inject(SALES_ORDER_REPOSITORY_TOKEN)
		private readonly orders: Pick<ISalesOrderRepository, 'findLiveByQuotation'>,
		/** ERP-0044: the issued quotation is recorded in the document registry. */
		@inject(DOCUMENT_SERVICE_TOKEN)
		private readonly documents: Pick<DocumentService, 'register' | 'voidBySource'>,
		/** ERP-0066: follow-up reminders are published as business events through the outbox. */
		@inject(EVENT_SERVICE_TOKEN)
		private readonly outbox: Pick<EventService, 'publish'>,
		/** ERP-0067: a sent quotation gets its PDF and `quotation.sent` in a queue. */
		@inject(QUOTATION_SENT_DISPATCHER_TOKEN)
		private readonly sentDispatcher: IQuotationSentDispatcher,
		/** P7-5: document number + write in one transaction; optional for unit tests built by hand. */
		@inject(TRANSACTION_RUNNER_TOKEN)
		private readonly transactions?: ITransactionRunner,
		/** B-31: a paid ticket is billed once (live SPH or invoice). */
		@inject(TICKET_BILLING_SERVICE_TOKEN)
		private readonly ticketBilling?: Pick<TicketBillingService, 'assertBillable'>,
		/** P7-3 (K1): an owner self-approval is audited in the approval's transaction. */
		@inject(SALES_AUDIT_WRITER_TOKEN)
		private readonly audit?: Pick<AuditWriter, 'recordInTx'>,
		/** OC4: the dated PPN rate of the tax master. */
		@inject(EXPORTED_TAX_SERVICE_TOKEN)
		private readonly taxes?: Pick<ExportedTaxService, 'taxInForce'>,
		/** DB-3-6: the existing project a renewal or add-on SPH joins, and the project badge. */
		@inject(EXPORTED_PROJECT_SERVICE_TOKEN)
		private readonly projects?: Pick<ExportedProjectService, 'assertProjectOfCustomer' | 'badge'>,
	) {}

	/**
	 * The tax master's PPN rate on a date in basis points (OC4); the standard
	 * rate when the master has none for that date.
	 */
	async masterVatRate(organizationId: string | null | undefined, date: string = businessDateOf()): Promise<{ rateBps: number; fromMaster: boolean }> {
		const tax = organizationId ? await this.taxes?.taxInForce(organizationId, PPN_TAX_CODE, date) : null;
		return tax ? { rateBps: Math.round(Number(tax.rate) * 100), fromMaster: true } : { rateBps: DEFAULT_VAT_RATE_BPS, fromMaster: false };
	}

	/**
	 * Daily `quotation.follow_up_due` reminders (ERP-0066, weekdays): a
	 * quotation still `sent` (no answer) 3 and 7 days after sending, and 2
	 * days before it stops being valid, goes to the salesperson who made it.
	 * Internal only (no message to the customer). Once per (quotation, stage)
	 * through the outbox dedupe key; won / lost / superseded quotations stop.
	 */
	async publishFollowUpNotices(now = new Date()): Promise<{ processed: number; skipped: number }> {
		const today = businessDateOf(now);
		let processed = 0;
		let skipped = 0;
		for (const quotation of await this.quotations.listSentForFollowUp()) {
			if (!quotation.sentAt) continue;
			const sentDate = businessDateOf(quotation.sentAt);
			const stages = quotationFollowUpStages(sentDate, quotation.validUntil, today);
			if (stages.length === 0) continue;
			const user = quotation.createdBy ? await this.users.getUser(quotation.createdBy).catch(() => null) : null;
			const owner = quotation.createdBy
				? { userId: quotation.createdBy, name: user?.name ?? null, phone: user?.phone ?? null, email: user?.email ?? null }
				: null;
			for (const stage of stages) {
				const message = await this.outbox.publish(
					'quotation.follow_up_due',
					{ type: 'quotation', id: quotation.id },
					quotationFollowUpEvent(quotation, stage, sentDate, today, owner),
					{ dedupeKey: `quotation.follow_up_due:${quotation.id}:${stage}` },
				);
				if (message) processed += 1;
				else skipped += 1;
			}
		}
		return { processed, skipped };
	}

	private async requireVisible(ctx: TQuotationContext, id: string): Promise<TQuotationSelect> {
		const quotation = await this.quotations.findById(id);
		if (!quotation || !(await this.isVisible(ctx, quotation))) throw new QuotationNotFoundError();
		return quotation;
	}

	private async isVisible(ctx: TQuotationContext, quotation: TQuotationSelect): Promise<boolean> {
		if (ctx.canViewAll || quotation.createdBy === ctx.actorUserId) return true;
		if (!ctx.canViewDeals) return false;
		if (quotation.status === 'won') return true;
		// An earlier revision of a deal stays readable from the deal's history.
		const family = await this.quotations.findRevisions(quotation.baseCode);
		return family.some((revision) => revision.status === 'won');
	}

	private async people(userIds: (string | null)[]): Promise<Map<string, TQuotationPerson>> {
		const ids = [...new Set(userIds.filter((id): id is string => !!id))];
		const found = await Promise.all(ids.map((id) => this.users.getUser(id)));
		return new Map(
			found.flatMap((user) => (user ? [[user.id, { userId: user.id, name: user.name }] as const] : [])),
		);
	}

	/** Validates references and derives the snapshot header and priced lines. */
	private async build(
		body: TQuotationBodyRequest,
		organizationId?: string | null,
	): Promise<{ header: TQuotationHeaderData; sections: TQuotationSectionData[] }> {
		if (!Number.isInteger(body.netDiscountRateBps) || body.netDiscountRateBps < 0 || body.netDiscountRateBps > 10_000) {
			throw new QuotationNetDiscountRateError();
		}
		const customer = await this.customers.getActiveCustomer(body.customerId);
		if (!customer) throw new QuotationCustomerUnavailableError();

		// The person is the contact; a company, when named, is the billed entity (Q16).
		if (body.companyId && !(await this.customers.getActiveCompany(body.companyId))) {
			throw new QuotationCustomerUnavailableError();
		}
		const snapshot = await this.customers.getSnapshot({ customerId: customer.id, companyId: body.companyId });
		if (!snapshot) throw new QuotationCustomerUnavailableError();
		// DB-3-6: a renewal or add-on names a live project of the same customer.
		if (body.projectId && this.projects) await this.projects.assertProjectOfCustomer(body.projectId, customer.id);
		const attention = body.attention ?? customer.name;

		// DB-11-1: sections in their requested order (`sortOrder`, then position); lines numbered over the whole SPH.
		const ordered = body.sections
			.map((section, position) => ({ section, position }))
			.sort((a, b) => (a.section.sortOrder ?? a.position) - (b.section.sortOrder ?? b.position) || a.position - b.position)
			.map(({ section }) => section);
		const lines = ordered.flatMap((section) => section.items);

		const found = await activeCatalogItems(
			(ids) => this.items.productsById(ids),
			lines.flatMap((line) => (line.itemType && line.itemId ? [{ itemType: line.itemType, itemId: line.itemId }] : [])),
		);

		const items: TQuotationItemData[] = lines.map((line, index) => {
			let base: Pick<
			TQuotationItemData,
			'itemId' | 'itemType' | 'itemId' | 'sku' | 'name' | 'specification' | 'imageObjectKey' | 'unit' | 'unitPrice'
		>;
			if (line.itemId) {
				const item = found.get(line.itemId);
				if (!item) throw new QuotationItemUnavailableError(index + 1);
				base = {
					...catalogColumns(item),
					sku: item.sku,
					name: line.name ?? item.name,
					specification: line.specification ?? item.specification,
					imageObjectKey: item.imageObjectKey,
					unit: line.unit ?? item.unitLabel,
					unitPrice: line.unitPrice ?? item.sellingPrice,
				};
			} else {
				base = {
					...catalogColumns(null),
					sku: null,
					name: line.name!,
					specification: line.specification,
					imageObjectKey: null,
					unit: line.unit!,
					unitPrice: line.unitPrice!,
				};
			}
			const amounts = { quantity: line.quantity, unitPrice: base.unitPrice!, discountAmount: line.discountAmount };
			if (amounts.discountAmount > lineGross(amounts)) throw new QuotationDiscountTooLargeError(index + 1);
			return { ...base, note: line.note, ...amounts, lineTotal: lineTotal(amounts) };
		});
		let cursor = 0;
		const sections: TQuotationSectionData[] = ordered.map((section) => {
			const own = items.slice(cursor, cursor + section.items.length);
			cursor += section.items.length;
			return { id: section.id ?? null, title: section.title, items: own };
		});

		// OC4: the dated master rate applies; another rate is an exception with a reason.
		const quotationDate = body.quotationDate ?? businessDateOf();
		const master = body.vatEnabled ? await this.masterVatRate(organizationId, quotationDate) : null;
		const vatRateBps = master ? (body.vatRateBps ?? master.rateBps) : 0;
		const vatDiffers = master !== null && vatRateBps !== master.rateBps;
		if (vatDiffers && !body.vatRateReason) throw new QuotationVatReasonRequiredError(master.rateBps);
		const totals = computeTotals(
			items.map((item) => ({ quantity: String(item.quantity), unitPrice: item.unitPrice!, discountAmount: item.discountAmount! })),
			{ enabled: body.vatEnabled, rateBps: vatRateBps },
			body.netDiscountRateBps,
		);

		return {
			header: {
				customerId: customer.id,
				companyId: body.companyId ?? null,
				// The frozen snapshot keeps its `whatsapp` key; the phone is that number
				// since ERP-0114.
				customerSnapshot: snapshot ? { ...snapshot, whatsapp: snapshot.phone } : snapshot,
				leadId: body.leadId ?? null,
				projectKind: body.projectKind,
				projectId: body.projectId ?? null,
				title: body.title,
				heading: body.heading,
				attention,
				// The printed "Payment" line defaults to the planned schedule.
				paymentTerms: body.paymentTerms ?? (body.paymentSchedule ? describeSchedule(body.paymentSchedule) : null),
				paymentSchedule: body.paymentSchedule ?? null,
				guarantee: body.guarantee,
				quotationDate,
				validUntil: body.validUntil,
				vatEnabled: body.vatEnabled,
				vatRateBps,
				vatRateReason: vatDiffers ? body.vatRateReason : null,
				subtotal: totals.subtotal,
				netDiscountRateBps: body.netDiscountRateBps,
				netDiscountAmount: totals.netDiscountAmount,
				discountTotal: totals.discountTotal,
				taxTotal: totals.taxTotal,
				grandTotal: totals.grandTotal,
				notes: body.notes,
				terms: body.terms,
			},
			sections,
		};
	}

	async list(ctx: TQuotationContext, query: TQuotationListQuery): Promise<TPaginationResult<TQuotationView>> {
		const result = await this.quotations.paginate({
			...query,
			createdBy: ctx.canViewAll ? undefined : ctx.actorUserId,
			includeWon: !ctx.canViewAll && ctx.canViewDeals,
			excludeSuperseded: true,
		});
		return { meta: result.meta, data: result.data.map(withValidity) };
	}

	async get(ctx: TQuotationContext, id: string): Promise<TQuotationDetail> {
		const quotation = await this.requireVisible(ctx, id);
		const [sections, items, revisions, history, order] = await Promise.all([
			this.quotations.findSections(id),
			this.quotations.findItems(id),
			this.quotations.findRevisions(quotation.baseCode),
			this.quotations.findHistory(id),
			quotation.status === 'won' ? this.orders.findLiveByQuotation(id) : Promise.resolve(null),
		]);
		const [people, project] = await Promise.all([
			this.people([quotation.createdBy, quotation.approvedBy, ...history.map((h) => h.changedBy)]),
			this.projects ? this.projects.badge(order?.projectId ?? quotation.projectId) : Promise.resolve(null),
		]);
		const person = (userId: string | null) => (userId ? (people.get(userId) ?? null) : null);
		return {
			...withValidity(quotation),
			sections: groupSections(
				sections,
				items.map((item) => ({ ...item, imageUrl: documentImageUrl(this.storage, item.imageObjectKey) })),
			),
			revisions: revisions.map(({ id, code, revision, status, grandTotal, createdAt }) => ({
				id,
				code,
				revision,
				status,
				grandTotal,
				createdAt,
			})),
			history: history.map((entry) => ({ ...entry, by: person(entry.changedBy) })),
			creator: person(quotation.createdBy),
			approver: person(quotation.approvedBy),
			salesOrder: order ? { id: order.id, code: order.code, status: order.status } : null,
			project,
		};
	}

	async create(ctx: TQuotationContext, body: TQuotationBodyRequest): Promise<TQuotationSelect> {
		const { header, sections } = await this.build(body, ctx.organizationId);
		if (header.leadId && !(await this.leads.noteQuotation(header.leadId))) throw new QuotationLeadNotFoundError();
		// B-31 (KF-P1): a paid ticket is billed once; the SPH names the ticket's customer.
		if (body.ticketId && this.ticketBilling) await this.ticketBilling.assertBillable(body.ticketId, body.customerId);
		// Numbered on creation (an abandoned draft keeps its number). P7-5
		// (T-1): number, draft and registry entry commit together, so a failed
		// save does not use a number up.
		return inTransaction(this.transactions, async (tx) => {
			const code = await this.numbering.next('quotation', { date: new Date(), tx });
			const quotation = await this.quotations.create(
				{ ...header, ...(body.ticketId ? { ticketId: body.ticketId } : {}), code, createdBy: ctx.actorUserId },
				sections,
				tx,
			);
			// ERP-0044: the printed SPH is registered with the same code.
			await this.documents.register(
				{
					code: quotation.code,
					title: `Penawaran - ${quotation.customerSnapshot.name}`,
					documentType: 'quotation',
					module: 'sale',
					sourceType: 'quotation',
					sourceId: quotation.id,
					organizationId: null,
					issuedOn: quotation.quotationDate,
					issuedByUserId: ctx.actorUserId,
				},
				tx,
			);
			return quotation;
		});
	}

	async update(ctx: TQuotationContext, id: string, body: TQuotationBodyRequest): Promise<TQuotationSelect> {
		const quotation = await this.requireVisible(ctx, id);
		if (quotation.status !== 'draft') throw new QuotationStateError('notDraft');
		const { header, sections } = await this.build(body, ctx.organizationId);
		if (header.leadId && header.leadId !== quotation.leadId && !(await this.leads.noteQuotation(header.leadId))) {
			throw new QuotationLeadNotFoundError();
		}
		const updated = await this.quotations.replaceDraft(id, header, sections);
		if (!updated) throw new QuotationStateError('notDraft');
		return updated;
	}

	async submit(ctx: TQuotationContext, id: string): Promise<TQuotationSelect> {
		await this.requireVisible(ctx, id);
		const updated = await this.quotations.transition(
			id,
			['draft'],
			'submitted',
			{ submittedAt: new Date() },
			{ userId: ctx.actorUserId },
		);
		if (!updated) throw new QuotationStateError('notDraft');
		// ADR-0034 Q33: the approval flow is visible to webhooks (never fails the submit).
		await this.outbox.publish('quotation.submitted', { type: 'quotation', id }, quotationStatusEvent(updated));
		return updated;
	}

	async decide(ctx: TQuotationContext, id: string, input: TQuotationDecisionRequest): Promise<TQuotationSelect> {
		const quotation = await this.requireVisible(ctx, id);
		// K1: not one's own SPH, unless the approver is the owner (audited in the transaction).
		const verdict = decideMakerChecker({ makerUserId: quotation.createdBy, approver: { userId: ctx.actorUserId, roles: ctx.roles ?? [] } });
		if (verdict === 'refused') throw new QuotationSelfApprovalError();
		const approve = input.decision === 'approve';
		const updated = await this.quotations.transition(
			id,
			['submitted'],
			approve ? 'approved' : 'rejected',
			approve
				? { approvedBy: ctx.actorUserId, approvedAt: new Date(), rejectedReason: null }
				: { rejectedReason: input.reason ?? null },
			{
				userId: ctx.actorUserId,
				note: approve ? null : (input.reason ?? null),
				inTx:
					approve && verdict === 'self' && this.audit
						? (tx, row) =>
								this.audit!.recordInTx(
									{
										actor: { userId: ctx.actorUserId, email: ctx.email ?? null },
										action: 'quotation.approved',
										targetType: 'quotation',
										targetId: id,
										organizationId: ctx.organizationId ?? null,
										meta: AuditWriter.selfApproved({ code: row.code }),
									},
									tx,
								)
						: undefined,
			},
		);
		if (!updated) throw new QuotationStateError('notSubmitted');
		if (approve) await this.outbox.publish('quotation.approved', { type: 'quotation', id }, quotationStatusEvent(updated));
		return updated;
	}

	/** Supersedes a non-draft SPH and opens its next draft revision. */
	async revise(ctx: TQuotationContext, id: string): Promise<TQuotationSelect> {
		const quotation = await this.requireVisible(ctx, id);
		if (quotation.status === 'draft') throw new QuotationStateError('revisionOfDraft');
		if (quotation.status === 'superseded') throw new QuotationStateError('notLatest');
		if (ctx.viaApiKey && (quotation.status === 'approved' || quotation.status === 'sent')) {
			throw new QuotationStateError('apiRevisionOfApproved');
		}
		if (quotation.status === 'won' || (await this.orders.findLiveByQuotation(id))) {
			throw new QuotationStateError('won');
		}
		const revision = await this.quotations.createRevision(
			id,
			['submitted', 'approved', 'rejected', 'sent', 'lost'],
			ctx.actorUserId,
		);
		if (!revision) throw new QuotationStateError('notLatest');
		return revision;
	}

	/** Approved → sent (recorded after sending it to the customer). */
	async markSent(ctx: TQuotationContext, id: string): Promise<TQuotationSelect> {
		await this.requireVisible(ctx, id);
		const updated = await this.quotations.transition(
			id,
			['approved'],
			'sent',
			{ sentBy: ctx.actorUserId, sentAt: new Date() },
			{ userId: ctx.actorUserId },
		);
		if (!updated) throw new QuotationStateError('notApproved');
		// ERP-0067: the PDF and the `quotation.sent` event never block or fail
		// the transition; a queue outage is logged and the SPH stays sent.
		if (updated.sentAt) {
			await this.sentDispatcher.enqueue(id, updated.sentAt).catch((error: unknown) => {
				pinoLogger.error({ err: error, quotationId: id }, 'quotation-sent job not enqueued');
			});
		}
		return updated;
	}

	/**
	 * Any open status → lost ("Batal") with a reason (decision 2026-11-04).
	 * "Deal" is not set here: it happens by creating the sales order.
	 */
	async markLost(ctx: TQuotationContext, id: string, input: TQuotationLostRequest): Promise<TQuotationSelect> {
		await this.requireVisible(ctx, id);
		const updated = await this.quotations.transition(
			id,
			QUOTATION_OPEN_STATUSES,
			'lost',
			{ closedBy: ctx.actorUserId, closedAt: new Date(), lostReason: input.reason, lostNote: input.note ?? null },
			{ userId: ctx.actorUserId, note: input.note ?? null },
		);
		if (!updated) throw new QuotationStateError('notOpen');
		// ERP-0044: a lost SPH is a dead document in the registry.
		await this.documents.voidBySource('sale', 'quotation', id);
		await this.outbox.publish(
			'quotation.lost',
			{ type: 'quotation', id },
			quotationStatusEvent(updated, { lostReason: input.reason }),
		);
		return updated;
	}
}
