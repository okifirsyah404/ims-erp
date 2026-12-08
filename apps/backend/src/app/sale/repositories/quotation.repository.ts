import { DRIZZLE_TOKEN } from '@di/provider';
import type { TTx } from '@drizzle/types';
import {
	type QuotationStatus,
	quotationItems,
	quotationSections,
	quotations,
	quotationStatusHistory,
	type TQuotationItemSelect,
	type TQuotationSectionSelect,
	type TQuotationSelect,
	type TQuotationStatusHistorySelect,
} from '@drizzle/schemas/sale.schema';
import { likePattern } from '@drizzle/search';
import type { TPaginationResult } from '@ims-erp/common';
import { paginationResult } from '@utils/pagination.util';
import { orderByColumns } from '@utils/sort-order.util';
import { and, asc, count, eq, ilike, inArray, isNull, lt, ne, notInArray, or, sql } from 'drizzle-orm';
import { businessDateOf } from '@utils/business-date.util';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';
import type {
	IQuotationRepository,
	TQuotationHeaderData,
	TQuotationPaginationRequest,
	TQuotationSectionData,
	TQuotationTransitionPatch,
} from '../contracts/quotation.repository.interface';
import { copySections } from '../utils/quotation-sections';

/** Drizzle implementation of {@link IQuotationRepository}. */
@injectable()
export class QuotationRepository implements IQuotationRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	async findLiveByTicket(ticketId: string): Promise<TQuotationSelect | null> {
		const [row] = await this.database
			.select()
			.from(quotations)
			.where(
				and(
					eq(quotations.ticketId, ticketId),
					isNull(quotations.deletedAt),
					notInArray(quotations.status, ['rejected', 'superseded', 'lost']),
				),
			)
			.limit(1);
		return row ?? null;
	}

	private live(id: string) {
		return and(eq(quotations.id, id), isNull(quotations.deletedAt));
	}

	/**
	 * DB-11-1: writes the sections in order and their lines with one
	 * `sortOrder` running over the whole quotation. `keep` holds the ids of
	 * live sections of this quotation that are updated in place.
	 */
	private async insertSections(
		tx: TTx,
		quotationId: string,
		sections: TQuotationSectionData[],
		now: Date,
		keep: ReadonlySet<string> = new Set(),
	) {
		let position = 0;
		for (const [index, section] of sections.entries()) {
			let sectionId: string;
			if (section.id && keep.has(section.id)) {
				sectionId = section.id;
				await tx
					.update(quotationSections)
					.set({ title: section.title, sortOrder: index, updatedAt: now })
					.where(eq(quotationSections.id, sectionId));
			} else {
				const [row] = await tx
					.insert(quotationSections)
					.values({ quotationId, title: section.title, sortOrder: index, createdAt: now, updatedAt: now })
					.returning({ id: quotationSections.id });
				sectionId = row.id;
			}
			if (section.items.length === 0) continue;
			await tx.insert(quotationItems).values(
				section.items.map((item) => ({
					...item,
					quotationId,
					sectionId,
					sortOrder: position++,
					createdAt: now,
					updatedAt: now,
				})),
			);
		}
	}

	private async log(
		tx: TTx,
		quotationId: string,
		fromStatus: QuotationStatus | null,
		toStatus: QuotationStatus,
		changedBy: string,
		now: Date,
		note: string | null = null,
	) {
		await tx.insert(quotationStatusHistory).values({
			quotationId,
			fromStatus,
			toStatus,
			changedBy,
			changedAt: now,
			note,
			createdAt: now,
			updatedAt: now,
		});
	}

	async paginate(request: TQuotationPaginationRequest): Promise<TPaginationResult<TQuotationSelect>> {
		const { page, limit, search, status, customerId, createdBy, includeWon, excludeSuperseded, expired } = request;
		const where = and(
			isNull(quotations.deletedAt),
			status ? eq(quotations.status, status) : undefined,
			excludeSuperseded && status !== 'superseded' ? ne(quotations.status, 'superseded') : undefined,
			customerId ? eq(quotations.customerId, customerId) : undefined,
			// FU3: past the valid-until day (Jakarta) and still open; derived, never a status.
			expired
				? and(lt(quotations.validUntil, businessDateOf()), notInArray(quotations.status, ['won', 'lost', 'superseded']))
				: undefined,
			createdBy
				? includeWon
					? or(eq(quotations.createdBy, createdBy), eq(quotations.status, 'won'))
					: eq(quotations.createdBy, createdBy)
				: undefined,
			search
				? or(
						ilike(quotations.code, likePattern(search)),
						ilike(quotations.title, likePattern(search)),
						ilike(sql`${quotations.customerSnapshot}->>'name'`, likePattern(search)),
					)
				: undefined,
		);
		const [{ value: total }] = await this.database.select({ value: count() }).from(quotations).where(where);
		const data = await this.database
			.select()
			.from(quotations)
			.where(where)
			.orderBy(
				...orderByColumns(
					{
						code: quotations.code,
						status: quotations.status,
						quotationDate: quotations.quotationDate,
						validUntil: quotations.validUntil,
						createdAt: quotations.createdAt,
					},
					quotations.id,
					request.sort,
					request.order,
				),
			)
			.limit(limit)
			.offset((page - 1) * limit);
		return paginationResult({ page, limit }, total, data);
	}

	async findById(id: string): Promise<TQuotationSelect | null> {
		const [row] = await this.database.select().from(quotations).where(this.live(id)).limit(1);
		return row ?? null;
	}

	listSentForFollowUp(): Promise<TQuotationSelect[]> {
		return this.database
			.select()
			.from(quotations)
			.where(and(isNull(quotations.deletedAt), eq(quotations.status, 'sent')))
			.orderBy(asc(quotations.sentAt));
	}

	findItems(quotationId: string): Promise<TQuotationItemSelect[]> {
		return this.database
			.select()
			.from(quotationItems)
			.where(and(eq(quotationItems.quotationId, quotationId), isNull(quotationItems.deletedAt)))
			.orderBy(asc(quotationItems.sortOrder));
	}

	findSections(quotationId: string): Promise<TQuotationSectionSelect[]> {
		return this.database
			.select()
			.from(quotationSections)
			.where(and(eq(quotationSections.quotationId, quotationId), isNull(quotationSections.deletedAt)))
			.orderBy(asc(quotationSections.sortOrder), asc(quotationSections.id));
	}

	findRevisions(baseCode: string): Promise<TQuotationSelect[]> {
		return this.database
			.select()
			.from(quotations)
			.where(and(eq(quotations.baseCode, baseCode), isNull(quotations.deletedAt)))
			.orderBy(asc(quotations.revision));
	}

	findHistory(quotationId: string): Promise<TQuotationStatusHistorySelect[]> {
		return this.database
			.select()
			.from(quotationStatusHistory)
			.where(eq(quotationStatusHistory.quotationId, quotationId))
			.orderBy(asc(quotationStatusHistory.changedAt), asc(quotationStatusHistory.id));
	}

	create(
		header: TQuotationHeaderData & { code: string; createdBy: string },
		sections: TQuotationSectionData[],
		outer?: TTx,
	): Promise<TQuotationSelect> {
		return (outer ?? this.database).transaction(async (tx) => {
			const now = new Date();
			const [row] = await tx
				.insert(quotations)
				.values({ ...header, baseCode: header.code, revision: 0, status: 'draft', createdAt: now, updatedAt: now })
				.returning();
			await this.insertSections(tx, row.id, sections, now);
			await this.log(tx, row.id, null, 'draft', header.createdBy, now);
			return row;
		});
	}

	replaceDraft(id: string, header: TQuotationHeaderData, sections: TQuotationSectionData[]): Promise<TQuotationSelect | null> {
		return this.database.transaction(async (tx) => {
			const now = new Date();
			const [row] = await tx
				.update(quotations)
				.set({ ...header, updatedAt: now })
				.where(and(this.live(id), eq(quotations.status, 'draft')))
				.returning();
			if (!row) return null;
			// Draft lines are replaced as a whole (soft delete); nothing references them yet.
			await tx
				.update(quotationItems)
				.set({ deletedAt: now, updatedAt: now })
				.where(and(eq(quotationItems.quotationId, id), isNull(quotationItems.deletedAt)));
			// DB-11-1: sections named by id stay (same id), the others are soft-deleted.
			const live = await tx
				.select({ id: quotationSections.id })
				.from(quotationSections)
				.where(and(eq(quotationSections.quotationId, id), isNull(quotationSections.deletedAt)));
			const requested = new Set(sections.flatMap((section) => (section.id ? [section.id] : [])));
			const keep = new Set(live.map((section) => section.id).filter((sectionId) => requested.has(sectionId)));
			const dropped = live.map((section) => section.id).filter((sectionId) => !keep.has(sectionId));
			if (dropped.length > 0) {
				await tx
					.update(quotationSections)
					.set({ deletedAt: now, updatedAt: now })
					.where(inArray(quotationSections.id, dropped));
			}
			await this.insertSections(tx, id, sections, now, keep);
			return row;
		});
	}

	transition(
		id: string,
		from: readonly QuotationStatus[],
		to: QuotationStatus,
		patch: TQuotationTransitionPatch,
		actor: { userId: string; note?: string | null; inTx?: (tx: TTx, row: TQuotationSelect) => Promise<void> },
	): Promise<TQuotationSelect | null> {
		return this.database.transaction(async (tx) => {
			const now = new Date();
			const [current] = await tx
				.select({ status: quotations.status })
				.from(quotations)
				.where(this.live(id))
				.for('update');
			if (!current || !from.includes(current.status)) return null;
			const [row] = await tx
				.update(quotations)
				.set({ ...patch, status: to, updatedAt: now })
				.where(and(this.live(id), inArray(quotations.status, [...from])))
				.returning();
			if (!row) return null;
			await this.log(tx, id, current.status, to, actor.userId, now, actor.note ?? null);
			await actor.inTx?.(tx, row);
			return row;
		});
	}

	createRevision(id: string, from: readonly QuotationStatus[], actorUserId: string): Promise<TQuotationSelect | null> {
		return this.database.transaction(async (tx) => {
			const now = new Date();
			const [current] = await tx
				.select({ status: quotations.status })
				.from(quotations)
				.where(this.live(id))
				.for('update');
			if (!current || !from.includes(current.status)) return null;
			const [old] = await tx
				.update(quotations)
				.set({ status: 'superseded', updatedAt: now })
				.where(this.live(id))
				.returning();
			await this.log(tx, id, current.status, 'superseded', actorUserId, now);

			const [{ value: latest }] = await tx
				.select({ value: sql<number>`max(${quotations.revision})` })
				.from(quotations)
				.where(eq(quotations.baseCode, old.baseCode));
			const revision = Number(latest) + 1;
			const {
				id: _id,
				createdAt: _createdAt,
				updatedAt: _updatedAt,
				deletedAt: _deletedAt,
				...copy
			} = old;
			const [row] = await tx
				.insert(quotations)
				.values({
					...copy,
					code: `${old.baseCode}-R${revision}`,
					revision,
					previousRevisionId: old.id,
					status: 'draft',
					// The SPH keeps its owner; the history records who revised it.
					createdBy: old.createdBy,
					submittedAt: null,
					approvedBy: null,
					approvedAt: null,
					rejectedReason: null,
					sentBy: null,
					sentAt: null,
					closedBy: null,
					closedAt: null,
					lostReason: null,
					lostNote: null,
					createdAt: now,
					updatedAt: now,
				})
				.returning();
			// DB-11-1: the revision copies the sections (titles, order) and every line with its note.
			const sections = await tx
				.select()
				.from(quotationSections)
				.where(and(eq(quotationSections.quotationId, id), isNull(quotationSections.deletedAt)))
				.orderBy(asc(quotationSections.sortOrder), asc(quotationSections.id));
			const items = await tx
				.select()
				.from(quotationItems)
				.where(and(eq(quotationItems.quotationId, id), isNull(quotationItems.deletedAt)))
				.orderBy(asc(quotationItems.sortOrder));
			await this.insertSections(tx, row.id, copySections(sections, items), now);
			await this.log(tx, row.id, null, 'draft', actorUserId, now, `revision of ${old.code}`);
			return row;
		});
	}
}
