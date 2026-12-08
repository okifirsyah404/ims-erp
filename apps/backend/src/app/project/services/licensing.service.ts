import { EVENT_SERVICE_TOKEN } from '@app/automation/constants/di';
import { PROJECT_LOOKUP_SERVICE_TOKEN } from '../constants/di';
import type { ProjectLookupService } from './project-lookup.service';
import type { EventService } from '@app/automation/services/event.service';
import { CUSTOMER_SERVICE_TOKEN } from '@app/customer/constants/di';
import type { CustomerService } from '@app/customer/services/customer.service';
import { INVOICE_LOOKUP_SERVICE_TOKEN } from '@app/sale/constants/di';
import type { InvoiceLookupService } from '@app/sale/services/invoice-lookup.service';
import { PROJECT_NUMBERING_SERVICE_TOKEN } from '../constants/di';
import type { ProjectNumberingService } from './project-numbering.service';
import { DOCUMENT_SERVICE_TOKEN } from '@app/document';
import type { DocumentService } from '@app/document';
import { SALES_FULFILMENT_SERVICE_TOKEN } from '@app/sale/constants/di';
import type { SalesFulfilmentService } from '@app/sale/services/sales-fulfilment.service';
import { isUniqueViolation } from '@drizzle/errors';
import type {
	LicenseEventType,
	TLicenseApplicationSelect,
	TLicenseActivationSelect,
	TLicenseContractSelect,
	TLicenseKeySelect,
} from '@drizzle/schemas/project.schema';
import { businessDateOf } from '@utils/business-date.util';
import type { TPaginationResult } from '@ims-erp/common';
import { type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { pinoLogger } from '@providers/logger/logger';
import { inject, injectable } from 'tsyringe';
import { LICENSE_API_REPOSITORY_TOKEN, LICENSING_REPOSITORY_TOKEN } from '../constants/di';
import type { ILicenseApiRepository, TEventRow } from '../contracts/license-api.contract';
import type {
	ILicensingRepository,
	TApplicationBody,
	TContractBody,
	TContractListQuery,
	TContractRow,
	TKeyBody,
} from '../contracts/licensing.contract';
import {
	ApplicationCodeTakenError,
	ApplicationLockedError,
	ContractInvalidError,
	ContractStateError,
	LicenseKeyError,
	LicensingNotFoundError,
} from '../errors/licensing.errors';
import {
	addDays,
	contractTiming,
	dueNoticeThreshold,
	GRACE_DAYS,
	generateLicenseKey,
	maskLicenseKey,
	renewalPeriod,
	type TContractTiming,
} from '../utils/license';

/** Server-derived caller context (see the controller). */
export type TLicenseContext = {
	actorUserId: string;
	/** `license:read_key`: keys are shown in full, otherwise masked. */
	canReadKeys: boolean;
};

export type TContractView = TContractRow & TContractTiming & { graceEndsOn: string | null };
export type TKeyView = TLicenseKeySelect & { masked: boolean; activations: TLicenseActivationSelect[] };
export type TContractDetail = TContractView & {
	keys: TKeyView[];
	renewedFrom: { id: string; code: string } | null;
	renewal: { id: string; code: string; status: string; orderId: string | null; startDate: string | null } | null;
	/**
	 * B-14 (T-2): the date the keys move to the renewal, while an activated
	 * renewal waits for its period to start; null otherwise.
	 */
	keySwitchOn: string | null;
	events: TEventRow[];
	/**
	 * DB-3-6 (BE-3-6): the live project of the contract's sales order (or of
	 * the contract it renews), so the renewal SPH can be opened with that
	 * project filled (`projectId` on the quotation). Null when none.
	 */
	projectId: string | null;
};
/** An application as listed; `inUse` = it has a contract or an API key, so code and source are locked (B-14). */
export type TApplicationView = TLicenseApplicationSelect & { inUse: boolean };
export type TLicenseSummary = { endingWithinDays: number; endingSoon: number; ended: number };

/** Days ahead the due list and the dashboard look by default. */
export const DUE_WITHIN_DAYS = 30;

/**
 * The license register (M03, decisions of 2026-11-06).
 *
 * @remarks
 * A contract records what a customer licenses (a third-party vendor's or
 * the company's own application), its period and value. Billing stays in
 * the sales flow (SPH → SO → invoice); a contract may point to its sales
 * order. `draft → active ⇄ suspended → terminated`; renewing creates a
 * draft for the next calendar period, and once the renewal is active **and
 * its period has started** the old contract is marked `renewed` and its
 * keys (with their seats) move to the renewal (B-14, T-2): a renewal paid
 * early leaves the customer on the old contract until then. A draft
 * renewal whose sales order is paid in full activates by itself (stage 2):
 * checked whenever the register is read and whenever its key is validated,
 * and the daily `license.due` job runs the same check, so the switch-over
 * happens on the start date even when nobody looks. "Due", "expired" and the grace period are
 * derived from the end date. Staff overrides are written to the license
 * event log with the actor.
 */
@injectable()
export class LicensingService {
	constructor(
		@inject(LICENSING_REPOSITORY_TOKEN) private readonly repository: ILicensingRepository,
		@inject(CUSTOMER_SERVICE_TOKEN) private readonly customers: Pick<CustomerService, 'getActiveCustomer'>,
		@inject(SALES_FULFILMENT_SERVICE_TOKEN) private readonly sales: Pick<SalesFulfilmentService, 'getLiveOrder'>,
		@inject(PROJECT_NUMBERING_SERVICE_TOKEN) private readonly numbering: Pick<ProjectNumberingService, 'next'>,
		@inject(TRANSACTION_RUNNER_TOKEN) private readonly transactions: ITransactionRunner,
		@inject(LICENSE_API_REPOSITORY_TOKEN)
		private readonly api: Pick<ILicenseApiRepository, 'insertEvent' | 'listActivations' | 'paginateEvents'>,
		@inject(INVOICE_LOOKUP_SERVICE_TOKEN) private readonly invoices: Pick<InvoiceLookupService, 'paidTotal'>,
		@inject(EVENT_SERVICE_TOKEN) private readonly outbox: Pick<EventService, 'publish'>,
		/** ERP-0044: license contracts are registered documents. */
		@inject(DOCUMENT_SERVICE_TOKEN) private readonly documents: Pick<DocumentService, 'register' | 'voidBySource'>,
		/** DB-3-6: the project of the contract's order (renewal SPH prefill); optional for older unit tests. */
		@inject(PROJECT_LOOKUP_SERVICE_TOKEN) private readonly projects?: Pick<ProjectLookupService, 'liveProjectOfOrder' | 'getProject'>,
	) {}

	// Applications -----------------------------------------------------------

	async listApplications(includeRetired = false): Promise<TApplicationView[]> {
		const rows = await this.repository.listApplications(includeRetired);
		const inUse = await this.repository.applicationsInUse(rows.map((row) => row.id));
		return rows.map((row) => ({ ...row, inUse: inUse.has(row.id) }));
	}

	async getApplication(id: string): Promise<TLicenseApplicationSelect> {
		const application = await this.repository.findApplication(id);
		if (!application) throw new LicensingNotFoundError('application');
		return application;
	}

	async createApplication(ctx: TLicenseContext, body: TApplicationBody): Promise<TLicenseApplicationSelect> {
		try {
			return await this.repository.createApplication({ ...body, createdBy: ctx.actorUserId });
		} catch (error) {
			if (isUniqueViolation(error)) throw new ApplicationCodeTakenError();
			throw error;
		}
	}

	/**
	 * @throws {ApplicationLockedError} B-14 (T-3): the code or source changes
	 * while the application has a contract or an API key (machines and
	 * contracts refer to it by code).
	 */
	async updateApplication(id: string, body: TApplicationBody): Promise<TLicenseApplicationSelect> {
		const current = await this.getApplication(id);
		if (body.code !== current.code || body.source !== current.source) {
			if ((await this.repository.applicationsInUse([id])).has(id)) throw new ApplicationLockedError();
		}
		try {
			const updated = await this.repository.updateApplication(id, body);
			if (!updated) throw new LicensingNotFoundError('application');
			return updated;
		} catch (error) {
			if (isUniqueViolation(error)) throw new ApplicationCodeTakenError();
			throw error;
		}
	}

	/** Retired applications stay on their contracts but cannot be picked for new ones. */
	async setApplicationStatus(id: string, status: 'active' | 'retired'): Promise<TLicenseApplicationSelect> {
		const updated = await this.repository.updateApplication(id, { status });
		if (!updated) throw new LicensingNotFoundError('application');
		return updated;
	}

	// Contracts --------------------------------------------------------------

	private timed(row: TContractRow, today = businessDateOf()): TContractView {
		const timing = contractTiming(row, today, DUE_WITHIN_DAYS);
		return { ...row, ...timing, graceEndsOn: row.endDate ? addDays(row.endDate, GRACE_DAYS) : null };
	}

	private keyView(ctx: TLicenseContext, key: TLicenseKeySelect, activations: TLicenseActivationSelect[] = []): TKeyView {
		const shown = ctx.canReadKeys ? key : { ...key, licenseKey: maskLicenseKey(key.licenseKey) };
		return { ...shown, masked: !ctx.canReadKeys, activations };
	}

	private async require(id: string): Promise<TContractRow> {
		const contract = await this.repository.findContract(id);
		if (!contract) throw new LicensingNotFoundError('contract');
		return contract;
	}

	private event(
		type: LicenseEventType,
		contractId: string,
		actorUserId: string | null,
		description: string | null,
		licenseKeyId: string | null = null,
	) {
		return this.api.insertEvent({
			eventType: type,
			result: 'ok',
			licenseContractId: contractId,
			licenseKeyId,
			actorUserId,
			description,
			eventAt: new Date(),
		});
	}

	async list(query: TContractListQuery): Promise<TPaginationResult<TContractView>> {
		await this.activatePaidRenewals();
		const today = businessDateOf();
		const dueBefore = query.dueWithinDays === undefined ? undefined : addDays(today, query.dueWithinDays);
		const result = await this.repository.paginateContracts({ ...query, dueBefore });
		return { meta: result.meta, data: result.data.map((row) => this.timed(row, today)) };
	}

	async get(ctx: TLicenseContext, id: string): Promise<TContractDetail> {
		const before = await this.require(id);
		// Its own renewal, or itself when it is a renewal (paid draft, or active and started).
		await this.activatePaidRenewals(before.renewedFromContractId && ['draft', 'active'].includes(before.status) ? before.renewedFromContractId : id);
		const contract = await this.require(id);
		const [keys, renewal, renewedFrom, events] = await Promise.all([
			this.repository.listKeys(id),
			this.repository.findOpenRenewal(id),
			contract.renewedFromContractId ? this.repository.findContract(contract.renewedFromContractId) : null,
			this.api.paginateEvents({ page: 1, limit: 30, contractId: id, sort: 'createdAt', order: 'desc' }),
		]);
		const activations = await this.api.listActivations(keys.map((key) => key.id));
		const projectOrderId = contract.orderId ?? renewedFrom?.orderId ?? null;
		// DB-3-4: the contract's own project first; old rows fall back to the project of the order.
		const project = contract.projectId
			? { id: contract.projectId }
			: projectOrderId && this.projects
				? await this.projects.liveProjectOfOrder(projectOrderId)
				: null;
		// B-14: an activated renewal waits for its start; the old contract keeps the keys till then.
		const waiting = (renewalRow: { status: string; startDate: string | null } | null) =>
			renewalRow?.status === 'active' && renewalRow.startDate && renewalRow.startDate > businessDateOf() ? renewalRow.startDate : null;
		const keySwitchOn =
			waiting(renewal) ??
			(renewedFrom && ['active', 'suspended'].includes(renewedFrom.status) ? waiting(contract) : null);
		return {
			...this.timed(contract),
			keys: keys.map((key) =>
				this.keyView(
					ctx,
					key,
					activations.filter((activation) => activation.licenseKeyId === key.id),
				),
			),
			renewedFrom: renewedFrom ? { id: renewedFrom.id, code: renewedFrom.code } : null,
			renewal: renewal
				? { id: renewal.id, code: renewal.code, status: renewal.status, orderId: renewal.orderId, startDate: renewal.startDate }
				: null,
			keySwitchOn,
			events: events.data,
			projectId: project?.id ?? null,
		};
	}

	/** Counts for the dashboard widget. */
	async summary(): Promise<TLicenseSummary> {
		await this.activatePaidRenewals();
		const today = businessDateOf();
		const counts = await this.repository.countDue(today, addDays(today, DUE_WITHIN_DAYS));
		return { endingWithinDays: DUE_WITHIN_DAYS, ...counts };
	}

	/**
	 * Project, customer, application and sales order checked (DB-3-4): the
	 * project must be live and not cancelled; the customer comes from it and
	 * the order defaults to the one that created it; a customer or an order
	 * that is not the project's is refused. Returns the stored fields.
	 */
	private async references(body: TContractBody, currentApplicationId?: string) {
		const project = this.projects ? await this.projects.getProject(body.projectId) : null;
		if (!project || project.status === 'cancelled') throw new ContractInvalidError('project');
		if (!project.customerId || (body.customerId && body.customerId !== project.customerId)) {
			throw new ContractInvalidError('projectMismatch');
		}
		const orderId = body.orderId ?? project.orderId ?? null;
		const customer = await this.customers.getActiveCustomer(project.customerId);
		if (!customer) throw new ContractInvalidError('customer');
		const application = await this.repository.findApplication(body.licenseApplicationId);
		// A retired application may stay on a draft that already had it.
		if (!application || (application.status !== 'active' && application.id !== currentApplicationId)) {
			throw new ContractInvalidError('application');
		}
		if (orderId) {
			const order = await this.sales.getLiveOrder(orderId);
			if (!order || order.customerId !== customer.id) throw new ContractInvalidError('order');
			// A renewal or add-on order joined the project (sale.orders.project_id).
			if (order.id !== project.orderId && order.projectId !== project.id) throw new ContractInvalidError('projectMismatch');
		}
		if (body.startDate && body.endDate && body.endDate < body.startDate) throw new ContractInvalidError('dates');
		return { customerName: customer.name, customerId: customer.id, companyId: project.companyId, orderId, projectId: project.id };
	}

	async create(ctx: TLicenseContext, body: TContractBody): Promise<TContractView> {
		const { customerName, customerId, companyId, orderId, projectId } = await this.references(body);
		// P7-5 (T-1): the number is taken in the insert's transaction (no gap).
		const created = await this.transactions.run(async (tx) =>
			this.repository.createContract(
				{
					...body,
					customerId,
					companyId,
					projectId,
					orderId,
					startDate: body.startDate ?? null,
					endDate: body.endDate ?? null,
					code: await this.numbering.next('license_contract', tx),
					customerName,
					status: 'draft',
					createdBy: ctx.actorUserId,
				},
				tx,
			),
		);
		return this.timed(await this.require(created.id));
	}

	async update(id: string, body: TContractBody): Promise<TContractView> {
		const current = await this.require(id);
		if (current.status !== 'draft') throw new ContractStateError('edit');
		// DB-3-4: the project of a contract does not change (old rows without one may get it).
		if (current.projectId && current.projectId !== body.projectId) throw new ContractInvalidError('projectMismatch');
		const { customerName, customerId, companyId, orderId, projectId } = await this.references(body, current.licenseApplicationId);
		const updated = await this.repository.updateDraft(id, {
			...body,
			customerId,
			companyId,
			projectId,
			orderId,
			startDate: body.startDate ?? null,
			endDate: body.endDate ?? null,
			customerName,
		});
		if (!updated) throw new ContractStateError('edit');
		return this.timed(await this.require(id));
	}

	/**
	 * Draft → active in one transaction. A renewal whose period has started
	 * also marks the contract it renews `renewed` and takes over its keys; one
	 * that starts later only logs the scheduled switch-over (B-14, T-2), done
	 * by {@link switchStartedRenewals} on the start date. `actorUserId` null =
	 * activated by full payment.
	 */
	private async activateDraft(
		current: TLicenseContractSelect,
		actorUserId: string | null,
		description: string | null,
		today = businessDateOf(),
	) {
		if (current.status !== 'draft') throw new ContractStateError('activate');
		if (!current.startDate) throw new ContractInvalidError('startRequired');
		// The registry title names the counterparty, so the file name does too.
		const customer = current.customerId ? await this.customers.getActiveCustomer(current.customerId).catch(() => null) : null;
		await this.transactions.run(async (tx) => {
			const activated = await this.repository.transition(
				current.id,
				['draft'],
				{ status: 'active', activatedBy: actorUserId, activatedAt: new Date() },
				tx,
			);
			if (!activated) throw new ContractStateError('activate');
			// ERP-0044: an active contract is the document the customer signs;
			// drafts are internal and stay out of the registry.
			await this.documents.register(
				{
					code: activated.code,
					title: `Kontrak Lisensi - ${customer?.name ?? activated.code}`,
					documentType: 'license_contract',
					module: 'licensing',
					sourceType: 'license_contract',
					sourceId: activated.id,
					organizationId: null,
					issuedOn: activated.startDate ?? businessDateOf(),
					issuedByUserId: actorUserId,
				},
				tx,
			);
			if (!current.renewedFromContractId) return;
			if (current.startDate && current.startDate > today) {
				await this.api.insertEvent(
					{
						eventType: 'renewed',
						result: 'scheduled',
						licenseContractId: current.id,
						actorUserId,
						description: `${description ?? 'Renewal activated'}: keys move on ${current.startDate}`,
						eventAt: new Date(),
					},
					tx,
				);
				return;
			}
			await this.switchOver(current, actorUserId, description, tx);
		});
	}

	/**
	 * The old contract becomes `renewed` and its keys move to the renewal, in
	 * the caller's transaction. Guarded on the old status, so it happens once.
	 */
	private async switchOver(
		renewal: TLicenseContractSelect,
		actorUserId: string | null,
		description: string | null,
		tx: Parameters<Parameters<ITransactionRunner['run']>[0]>[0],
	): Promise<boolean> {
		if (!renewal.renewedFromContractId) return false;
		const old = await this.repository.transition(renewal.renewedFromContractId, ['active', 'suspended'], { status: 'renewed' }, tx);
		if (!old) return false;
		const moved = await this.repository.moveKeys(old.id, renewal.id, old.endDate, renewal.endDate, tx);
		await this.api.insertEvent(
			{
				eventType: 'renewed',
				result: 'ok',
				licenseContractId: renewal.id,
				actorUserId,
				description: `${description ?? 'Renewal activated'}: renews ${old.code}, ${moved.length} key(s) moved`,
				eventAt: new Date(),
			},
			tx,
		);
		return true;
	}

	/**
	 * B-14 (T-2): active renewals whose period started today or earlier take
	 * over from the contract they renew (marked `renewed`, keys moved).
	 * Idempotent; failures are logged and never break the caller.
	 */
	async switchStartedRenewals(renewedFromContractId?: string, today = businessDateOf()): Promise<number> {
		const started = await this.repository.listStartedRenewals(today, renewedFromContractId);
		let switched = 0;
		for (const renewal of started) {
			try {
				if (await this.transactions.run((tx) => this.switchOver(renewal, null, `Period started ${renewal.startDate}`, tx))) switched += 1;
			} catch (error) {
				pinoLogger.warn({ err: error, contractId: renewal.id }, 'license renewal switch-over skipped');
			}
		}
		return switched;
	}

	async activate(ctx: TLicenseContext, id: string): Promise<TContractView> {
		const current = await this.require(id);
		await this.activateDraft(current, ctx.actorUserId, null);
		return this.timed(await this.require(id));
	}

	/**
	 * Activates draft renewals whose sales order is paid in full (owner
	 * decision 2026-11-06), then switches over the active renewals whose
	 * period has started (B-14). Returns how many contracts changed.
	 * Idempotent: activation is guarded on `draft` and the switch-over on the
	 * old contract's status, so a payment renews once however often this
	 * runs. Failures are logged and never break the read that triggered it.
	 */
	async activatePaidRenewals(renewedFromContractId?: string, today = businessDateOf()): Promise<number> {
		const candidates = await this.repository.listRenewalCandidates(renewedFromContractId);
		let activated = 0;
		for (const draft of candidates) {
			try {
				const order = await this.sales.getLiveOrder(draft.orderId!);
				if (!order || order.customerId !== draft.customerId || order.grandTotal <= 0) continue;
				const paid = await this.invoices.paidTotal(order.id);
				if (paid < order.grandTotal) continue;
				await this.activateDraft(draft, null, `Paid in full (${order.code})`, today);
				activated += 1;
			} catch (error) {
				pinoLogger.warn({ err: error, contractId: draft.id }, 'license renewal auto-activation skipped');
			}
		}
		return activated + (await this.switchStartedRenewals(renewedFromContractId, today));
	}

	/**
	 * Daily `license.due` reminders (M04 stage 2): active contracts
	 * ending within 30 days, within 7 days, or ended and still in grace.
	 * Each (contract, end date, threshold) is published once — the outbox
	 * skips a repeated dedupe key — so the job is safe to run any number of
	 * times. Paid renewals are activated first, so a renewed license is not
	 * reminded.
	 */
	async publishDueNotices(today = businessDateOf()): Promise<{ processed: number; skipped: number }> {
		await this.activatePaidRenewals(undefined, today);
		let processed = 0;
		let skipped = 0;
		for (let page = 1; ; page += 1) {
			const result = await this.repository.paginateContracts({ page, limit: 100, dueBefore: addDays(today, DUE_WITHIN_DAYS), sort: 'createdAt', order: 'desc' });
			for (const row of result.data) {
				const contract = this.timed(row, today);
				const threshold = dueNoticeThreshold(contract.daysLeft);
				if (threshold === null || contract.status !== 'active' || !contract.endDate) {
					skipped += 1;
					continue;
				}
				// B-14: already renewed (paid, waiting for the new period): no reminder.
				if ((await this.repository.findOpenRenewal(contract.id))?.status === 'active') {
					skipped += 1;
					continue;
				}
				// ADR-0014: a contract may carry no customer; the notice still goes
				// out, with blank contact details.
				const customer = contract.customerId ? await this.customers.getActiveCustomer(contract.customerId) : null;
				const message = await this.outbox.publish(
					'license.due',
					{ type: 'license_contract', id: contract.id },
					{
						contractId: contract.id,
						code: contract.code,
						threshold,
						stage: threshold === 0 ? 'ended' : 'ending',
						daysLeft: contract.daysLeft,
						endDate: contract.endDate,
						graceEndsOn: contract.graceEndsOn,
						application: { code: contract.applicationCode, name: contract.applicationName },
						packageName: contract.packageName,
						orderId: contract.orderId,
						customer: {
							id: contract.customerId,
							name: contract.customerName,
							email: customer?.email ?? null,
							phone: customer?.phone ?? null,
							whatsapp: customer?.phone ?? null,
						},
					},
					{ dedupeKey: `license.due:${contract.id}:${contract.endDate}:${threshold}` },
				);
				if (message) processed += 1;
				else skipped += 1;
			}
			if (page >= result.meta.totalPages) break;
		}
		return { processed, skipped };
	}

	async suspend(ctx: TLicenseContext, id: string, reason: string | null): Promise<TContractView> {
		if (!(await this.repository.transition(id, ['active'], { status: 'suspended' }))) throw await this.stateError(id, 'suspend');
		await this.event('suspended', id, ctx.actorUserId, reason);
		return this.timed(await this.require(id));
	}

	async reactivate(ctx: TLicenseContext, id: string): Promise<TContractView> {
		if (!(await this.repository.transition(id, ['suspended'], { status: 'active' }))) throw await this.stateError(id, 'reactivate');
		await this.event('reactivated', id, ctx.actorUserId, null);
		return this.timed(await this.require(id));
	}

	async terminate(ctx: TLicenseContext, id: string, reason: string): Promise<TContractView> {
		const updated = await this.repository.transition(id, ['draft', 'active', 'suspended'], {
			status: 'terminated',
			terminatedBy: ctx.actorUserId,
			terminatedAt: new Date(),
			terminationReason: reason,
		});
		if (!updated) throw await this.stateError(id, 'terminate');
		await this.event('terminated', id, ctx.actorUserId, reason);
		// ERP-0044: a terminated contract is a dead document.
		await this.documents.voidBySource('licensing', 'license_contract', id);
		return this.timed(await this.require(id));
	}

	/** A draft for the next period with the same terms; billed through a new SPH/SO. */
	async renew(ctx: TLicenseContext, id: string): Promise<TContractView> {
		const current = await this.require(id);
		if (current.status !== 'active' || (await this.repository.findOpenRenewal(id))) throw new ContractStateError('renew');
		const period = renewalPeriod(current, businessDateOf());
		// P7-5 (T-1): the number is taken in the insert's transaction (no gap).
		const created = await this.transactions.run(async (tx) => {
			const code = await this.numbering.next('license_contract', tx);
			return this.repository.createContract({
				code,
				customerId: current.customerId,
				companyId: current.companyId,
				customerName: current.customerName,
				// DB-3-4: a renewal belongs to the same project.
				projectId: current.projectId,
				licenseApplicationId: current.licenseApplicationId,
				packageName: current.packageName,
				orderId: null,
				startDate: period.startDate,
				endDate: period.endDate,
				billingCycle: current.billingCycle,
				contractValue: current.contractValue,
				currencyCode: current.currencyCode,
				status: 'draft',
				renewedFromContractId: current.id,
				notes: current.notes,
				createdBy: ctx.actorUserId,
			}, tx);
		});
		return this.timed(await this.require(created.id));
	}

	/** Not found, or the state error of the action. */
	private async stateError(id: string, action: ConstructorParameters<typeof ContractStateError>[0]) {
		await this.require(id);
		return new ContractStateError(action);
	}

	// Keys -------------------------------------------------------------------

	async addKey(ctx: TLicenseContext, contractId: string, body: TKeyBody): Promise<TKeyView> {
		const contract = await this.require(contractId);
		if (!['draft', 'active', 'suspended'].includes(contract.status)) throw new ContractStateError('keys');
		const own = contract.applicationSource === 'own';
		if (!own && !body.licenseKey) throw new LicenseKeyError('required');
		const licenseKey = body.licenseKey ?? generateLicenseKey();
		if (await this.repository.findKeyByValue(licenseKey)) throw new LicenseKeyError('taken');
		try {
			const key = await this.repository.createKey({
				licenseContractId: contractId,
				licenseKey,
				keySource: body.licenseKey ? 'vendor' : 'generated',
				maxActivations: body.maxActivations,
				expiresOn: body.expiresOn ?? contract.endDate,
				notes: body.notes,
				createdBy: ctx.actorUserId,
			});
			return this.keyView(ctx, key);
		} catch (error) {
			if (isUniqueViolation(error)) throw new LicenseKeyError('taken');
			throw error;
		}
	}

	/** Ids of the contract's live keys (seat release checks ownership). */
	async contractKeyIds(contractId: string): Promise<string[]> {
		await this.require(contractId);
		return (await this.repository.listKeys(contractId)).map((key) => key.id);
	}

	async revokeKey(ctx: TLicenseContext, contractId: string, keyId: string, reason: string): Promise<TKeyView> {
		await this.require(contractId);
		const key = await this.repository.revokeKey(contractId, keyId, ctx.actorUserId, reason);
		if (!key) throw new LicensingNotFoundError('key');
		await this.event('key_revoked', contractId, ctx.actorUserId, reason, keyId);
		return this.keyView(ctx, key);
	}
}
