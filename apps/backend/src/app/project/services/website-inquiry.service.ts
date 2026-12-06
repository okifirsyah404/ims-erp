import { isUniqueViolation } from '@drizzle/errors';
import type { LeadChannel } from '@drizzle/schemas/project.schema';
import { type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import type { CodeType } from '@shared/numbering';
import { EVENT_SERVICE_TOKEN } from '@app/automation/constants/di';
import { leadCreatedEvent } from '../utils/lead-event';
import type { EventService } from '@app/automation/services/event.service';
import { CUSTOMER_SERVICE_TOKEN } from '@app/customer/constants/di';
import type { CustomerService } from '@app/customer/services/customer.service';
import { DOCUMENT_SERVICE_TOKEN } from '@app/document/constants/di';
import type { DocumentService } from '@app/document/services/document.service';
import { inject, injectable } from 'tsyringe';
import {
	LEAD_ATTACHMENT_REPOSITORY_TOKEN,
	LEAD_REPOSITORY_TOKEN,
	PROJECT_NUMBERING_SERVICE_TOKEN,
} from '../constants/di';
import type {
	ILeadAttachmentRepository,
	ILeadRepository,
} from '../contracts/lead.repository.interface';
import type { ProjectNumberingService } from './project-numbering.service';
import {
	RFQ_ATTACHMENT_LIMITS,
	type TContactMessage,
	type TDemoRequest,
	type TRfqSubmission,
} from '../contracts/website-inquiry.contract';
import { WebsiteInquiryError } from '../errors/lead.errors';

export type TInquiryReceipt = {
	reference: string;
	/** True when an earlier request with the same Idempotency-Key answered. */
	replayed: boolean;
};

const REFERENCE_TYPE: Record<LeadChannel, CodeType> = {
	rfq: 'web_rfq',
	contact: 'web_contact',
	demo: 'web_demo',
};

// The lead summary is business data shown to Indonesian sales staff, not UI
// copy: it is stored once, in the business language.
const PROJECT_TYPE_LABEL: Record<TRfqSubmission['project']['type'], string> = {
	'new-installation': 'Instalasi baru',
	upgrade: 'Upgrade',
	'multi-site': 'Multi-lokasi',
	government: 'Pemerintahan',
};
const CONTACT_TOPIC_LABEL: Record<TContactMessage['topic'], string> = {
	sales: 'Penjualan',
	support: 'Dukungan',
	partnership: 'Kemitraan',
	careers: 'Karier',
};
const DEMO_FORMAT_LABEL: Record<TDemoRequest['format'], string> = {
	online: 'Online',
	onsite: 'Di lokasi',
	showroom: 'Showroom',
};

const lines = (...parts: (string | false | undefined)[]) =>
	parts.filter((part): part is string => Boolean(part)).join('\n');

/** Readable summary stored as the lead's `needs` (max 2000 chars). */
function rfqNeeds(s: TRfqSubmission): string {
	return lines(
		`[RFQ] ${PROJECT_TYPE_LABEL[s.project.type]} - ${s.project.siteLocation}`,
		s.project.siteName && `Lokasi/gedung: ${s.project.siteName}`,
		s.project.targetInstallation && `Target instalasi: ${s.project.targetInstallation}`,
		s.project.budgetRange && `Anggaran: ${s.project.budgetRange}`,
		s.items.length > 0 && `Produk: ${s.items.map((i) => `${i.productSlug} x${i.quantity}`).join(', ')}`,
		(s.solutions?.length ?? 0) > 0 && `Solusi: ${s.solutions?.join(', ')}`,
		s.notes && `Catatan: ${s.notes}`,
	).slice(0, 2000);
}

function contactNeeds(m: TContactMessage): string {
	return `[Kontak - ${CONTACT_TOPIC_LABEL[m.topic]}] ${m.message}`.slice(0, 2000);
}

function demoNeeds(d: TDemoRequest): string {
	return lines(
		`[Demo ${DEMO_FORMAT_LABEL[d.format]}] ${d.date} ${d.time} WIB`,
		d.jobTitle && `Jabatan: ${d.jobTitle}`,
		d.industry && `Industri: ${d.industry}`,
		d.interests.length > 0 && `Minat: ${d.interests.join(', ')}`,
		d.sites && `Jumlah lokasi: ${d.sites}`,
		d.dailyEntries && `Akses harian: ${d.dailyEntries}`,
	).slice(0, 2000);
}

/** The customer fields a public submission carries before the customer exists. */
type TInquiryCustomer = {
	name: string;
	email: string;
	phone: string | null;
	companyName: string | null;
};

/** A submission before the customer/lead rows exist. */
type TInquiryDraft = TInquiryCustomer & {
	channel: LeadChannel;
	needs: string;
	submission: Record<string, unknown>;
};

/**
 * Captures website RFQ / contact / demo submissions as customer-first leads
 * (source `website`, unassigned, status `new`) and hands back the public
 * reference.
 *
 * @remarks
 * Called only by the public API (server-to-server key). Idempotent per
 * `Idempotency-Key`: a replay returns the original reference without a
 * second lead. The customer is matched by email or created with a dormant
 * account (BE-5); uploaded files become document-registry rows.
 */
@injectable()
export class WebsiteInquiryService {
	constructor(
		@inject(LEAD_REPOSITORY_TOKEN)
		private readonly leads: Pick<ILeadRepository, 'createInquiry' | 'findByIdempotencyKey'>,
		@inject(LEAD_ATTACHMENT_REPOSITORY_TOKEN)
		private readonly attachmentRows: Pick<ILeadAttachmentRepository, 'createMany'>,
		@inject(CUSTOMER_SERVICE_TOKEN)
		private readonly customers: Pick<CustomerService, 'findOrCreateProspect'>,
		@inject(DOCUMENT_SERVICE_TOKEN)
		private readonly documents: Pick<DocumentService, 'issueForSource' | 'attachGeneratedFileTo'>,
		@inject(PROJECT_NUMBERING_SERVICE_TOKEN)
		private readonly numbering: Pick<ProjectNumberingService, 'next'>,
		@inject(TRANSACTION_RUNNER_TOKEN)
		private readonly transactions: ITransactionRunner,
		@inject(EVENT_SERVICE_TOKEN)
		private readonly outbox: Pick<EventService, 'publish'>,
	) {}

	async submitRfq(submission: TRfqSubmission, files: File[], idempotencyKey: string | null) {
		this.assertAttachments(files);
		return this.capture(
			idempotencyKey,
			{
				channel: 'rfq',
				name: submission.company.contactName,
				companyName: submission.company.name ?? null,
				phone: submission.company.phone,
				email: submission.company.email,
				needs: rfqNeeds(submission),
				submission: submission as Record<string, unknown>,
			},
			files,
		);
	}

	sendContactMessage(message: TContactMessage, idempotencyKey: string | null) {
		return this.capture(idempotencyKey, {
			channel: 'contact',
			name: message.name,
			companyName: message.company ?? null,
			phone: message.phone ?? null,
			email: message.email,
			needs: contactNeeds(message),
			submission: message as Record<string, unknown>,
		});
	}

	requestDemo(request: TDemoRequest, idempotencyKey: string | null) {
		return this.capture(idempotencyKey, {
			channel: 'demo',
			name: request.name,
			companyName: request.organisation,
			phone: request.whatsapp ?? null,
			email: request.email,
			needs: demoNeeds(request),
			submission: request as Record<string, unknown>,
		});
	}

	private assertAttachments(files: File[]) {
		const { maxFiles, maxBytes, extensions } = RFQ_ATTACHMENT_LIMITS;
		if (files.length > maxFiles) throw new WebsiteInquiryError('tooManyFiles', { max: maxFiles });
		for (const file of files) {
			if (file.size > maxBytes) throw new WebsiteInquiryError('fileTooLarge');
			if (file.size === 0 || !extensions.test(file.name)) throw new WebsiteInquiryError('fileType');
		}
	}

	private async capture(
		idempotencyKey: string | null,
		draft: TInquiryDraft,
		files: File[] = [],
	): Promise<TInquiryReceipt> {
		if (idempotencyKey) {
			const existing = await this.replay(idempotencyKey);
			if (existing) return existing;
		}
		const customer = await this.customers.findOrCreateProspect(
			{ name: draft.name, email: draft.email, phone: draft.phone, companyName: draft.companyName },
			null,
		);
		let reference: string;
		try {
			// One transaction: the reference number and the lead commit together,
			// so a failure leaves no gap in the sequence and no half lead.
			const result = await this.transactions.run(async (tx) => {
				const number = await this.numbering.next(REFERENCE_TYPE[draft.channel], tx);
				const row = await this.leads.createInquiry(
					{
						customerId: customer.id,
						channel: draft.channel,
						needs: draft.needs,
						submission: draft.submission,
						reference: number,
						idempotencyKey,
					},
					tx,
				);
				return { created: row, reference: number };
			});
			reference = result.reference;
			const { created } = result;
			await this.storeDocuments(created.id, files);
			// the event reaches staff and webhooks (ADR-0034); never fails the submission.
			await this.outbox.publish('lead.created', { type: 'lead', id: created.id }, leadCreatedEvent(created));
		} catch (error) {
			if (idempotencyKey && isUniqueViolation(error)) {
				// A concurrent retry with the same key won the insert.
				const existing = await this.replay(idempotencyKey);
				if (existing) return existing;
			}
			throw error;
		}
		return { reference, replayed: false };
	}

	private async storeDocuments(leadId: string, files: File[]): Promise<void> {
		if (files.length === 0) return;
		const links: Array<{ documentId: string }> = [];
		for (const file of files) {
			const document = await this.documents.issueForSource(
				{
					documentType: 'lead_attachment',
					title: file.name.slice(0, 200),
					module: 'project',
					sourceType: 'lead',
					sourceId: leadId,
					organizationId: null,
				},
				null,
			);
			await this.documents.attachGeneratedFileTo(document.id, file, null);
			links.push({ documentId: document.id });
		}
		await this.attachmentRows.createMany(leadId, links);
	}

	private async replay(idempotencyKey: string): Promise<TInquiryReceipt | null> {
		const existing = await this.leads.findByIdempotencyKey(idempotencyKey);
		return existing?.reference ? { reference: existing.reference, replayed: true } : null;
	}
}
