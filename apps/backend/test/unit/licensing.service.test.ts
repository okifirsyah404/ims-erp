/**
 * License register (M03 stage 1): references checked on a draft, the state
 * machine, renewal (next period, old contract renewed on activation), keys
 * (generated for own applications, typed for third-party ones, unique,
 * masked without `license:read_key`) and the pure date rules.
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import type { TLicenseApplicationSelect, TLicenseContractSelect, TLicenseKeySelect } from '@drizzle/schemas/project.schema';
import { businessDateOf } from '@utils/business-date.util';
import { contractBodySchema, contractListQuerySchema, keyBodySchema, type TContractRow } from '../../src/app/project/contracts/licensing.contract';

const contractListQuerySchemaParse = (input: Record<string, unknown>) => contractListQuerySchema.parse(input);
import { ApplicationLockedError, ContractInvalidError, ContractStateError, LicenseKeyError } from '../../src/app/project/errors/licensing.errors';
import { LicensingService, type TLicenseContext } from '../../src/app/project/services/licensing.service';
import { addDays, addMonths, contractTiming, dueNoticeThreshold, generateLicenseKey, maskLicenseKey, renewalPeriod, wholeMonths } from '../../src/app/project/utils/license';

const CUSTOMER = '0190a1b2-0000-7000-8000-00000000c001';
const OTHER = '0190a1b2-0000-7000-8000-00000000c002';
const VENDOR_APP = '0190a1b2-0000-7000-8000-00000000a001';
const OWN_APP = '0190a1b2-0000-7000-8000-00000000a002';
const RETIRED_APP = '0190a1b2-0000-7000-8000-00000000a003';
const ORDER = '0190a1b2-0000-7000-8000-00000000d001';
const RENEWAL_ORDER = '0190a1b2-0000-7000-8000-00000000d002';
/** DB-3-4: the project of ORDER (and of RENEWAL_ORDER, which joined it). */
const PROJECT = '0190a1b2-0000-7000-8000-00000000e001';
const OTHER_PROJECT = '0190a1b2-0000-7000-8000-00000000e002';
const CANCELLED_PROJECT = '0190a1b2-0000-7000-8000-00000000e003';
const PROJECTS: Record<string, { id: string; status: string; customerId: string; companyId: string | null; orderId: string | null }> = {
	[PROJECT]: { id: PROJECT, status: 'active', customerId: CUSTOMER, companyId: null, orderId: ORDER },
	[OTHER_PROJECT]: { id: OTHER_PROJECT, status: 'active', customerId: OTHER, companyId: null, orderId: null },
	[CANCELLED_PROJECT]: { id: CANCELLED_PROJECT, status: 'cancelled', customerId: CUSTOMER, companyId: null, orderId: null },
};
/** What the last list call asked the repository for. */
let listed: Record<string, unknown> | null;

const manager: TLicenseContext = { actorUserId: 'manager', canReadKeys: true };
const finance: TLicenseContext = { actorUserId: 'finance', canReadKeys: false };

let applications: TLicenseApplicationSelect[];
let contracts: TLicenseContractSelect[];
let keys: TLicenseKeySelect[];
let numbers: number;
let paid: Record<string, number>;
let events: { eventType: string; licenseContractId?: string | null; actorUserId?: string | null; description?: string | null }[];
/** Registry calls made by the service (ERP-0044). */
let registered: { code: string; sourceId: string; documentType: string }[];
let voided: string[];
let service: LicensingService;
let notices: { data: Record<string, unknown>; dedupeKey?: string }[];
let dedupeKeys: Set<string>;
/** Applications that have an API key (B-14: their code is locked). */
let apiKeyApps: Set<string>;

const app = (id: string, source: 'own' | 'third_party', status: 'active' | 'retired' = 'active') =>
	({ id, code: id.slice(-4), name: `App ${id.slice(-4)}`, source, status }) as TLicenseApplicationSelect;

const row = (contract: TLicenseContractSelect): TContractRow => {
	const application = applications.find((item) => item.id === contract.licenseApplicationId)!;
	return { ...contract, applicationCode: application.code, applicationName: application.name, applicationSource: application.source };
};

beforeEach(() => {
	applications = [app(VENDOR_APP, 'third_party'), app(OWN_APP, 'own'), app(RETIRED_APP, 'third_party', 'retired')];
	contracts = [];
	keys = [];
	numbers = 0;
	paid = {};
	events = [];
	notices = [];
	dedupeKeys = new Set();
	apiKeyApps = new Set();
	registered = [];
	voided = [];
	service = new LicensingService(
		{
			listApplications: async () => applications,
			findApplication: async (id) => applications.find((item) => item.id === id) ?? null,
			createApplication: async () => {
				throw new Error('unused');
			},
			updateApplication: async (id, data) => {
				const found = applications.find((item) => item.id === id);
				return found ? Object.assign(found, data) : null;
			},
			applicationsInUse: async (ids) =>
				new Set(ids.filter((id) => apiKeyApps.has(id) || contracts.some((contract) => contract.licenseApplicationId === id))),
			paginateContracts: async (query) => {
				listed = query as Record<string, unknown>;
				const data = contracts.filter((item) => !query.projectId || item.projectId === query.projectId);
				return { meta: { page: 1, limit: 20, total: data.length, totalPages: 1 }, data: data.map(row) };
			},
			findContract: async (id) => {
				const found = contracts.find((item) => item.id === id);
				return found ? row(found) : null;
			},
			async createContract(data) {
				const created = { ...data, id: crypto.randomUUID(), renewedFromContractId: data.renewedFromContractId ?? null } as TLicenseContractSelect;
				contracts.push(created);
				return created;
			},
			async updateDraft(id, data) {
				const found = contracts.find((item) => item.id === id && item.status === 'draft');
				return found ? Object.assign(found, data) : null;
			},
			async transition(id, from, data) {
				const found = contracts.find((item) => item.id === id);
				return found && from.includes(found.status) ? Object.assign(found, data) : null;
			},
			findOpenRenewal: async (id) =>
				contracts.find((item) => item.renewedFromContractId === id && ['draft', 'active'].includes(item.status)) ?? null,
			countDue: async () => ({ endingSoon: 0, ended: 0 }),
			listKeys: async (id) => keys.filter((key) => key.licenseContractId === id),
			findKeyByValue: async (value) => keys.find((key) => key.licenseKey === value) ?? null,
			async createKey(data) {
				const created = { ...data, id: crypto.randomUUID(), status: 'active' } as TLicenseKeySelect;
				keys.push(created);
				return created;
			},
			listRenewalCandidates: async (from) =>
				contracts.filter(
					(item) =>
						item.status === 'draft' &&
						item.renewedFromContractId &&
						(!from || item.renewedFromContractId === from) &&
						item.orderId &&
						item.startDate,
				),
			listStartedRenewals: async (today, from) =>
				contracts.filter(
					(item) =>
						item.status === 'active' &&
						item.renewedFromContractId &&
						(!from || item.renewedFromContractId === from) &&
						item.startDate &&
						item.startDate <= today,
				),
			async moveKeys(from, to, oldEnd, newEnd) {
				const moved = keys.filter((key) => key.licenseContractId === from);
				for (const key of moved) {
					if (oldEnd && key.expiresOn === oldEnd) key.expiresOn = newEnd;
					key.licenseContractId = to;
				}
				return moved.map((key) => key.id);
			},
			async revokeKey(contractId, keyId, actor, reason) {
				const found = keys.find((key) => key.id === keyId && key.licenseContractId === contractId && key.status === 'active');
				return found ? Object.assign(found, { status: 'revoked', revokedBy: actor, revokeReason: reason }) : null;
			},
		},
		{ getActiveCustomer: async (id: string) => (id === CUSTOMER || id === OTHER ? ({ id, name: `Customer ${id.slice(-4)}` } as never) : null) },
		{
			getLiveOrder: async (id: string) =>
				id === ORDER || id === RENEWAL_ORDER
					? ({ id, code: `SO-${id.slice(-4)}`, customerId: CUSTOMER, projectId: PROJECT, grandTotal: 1_000_000_00 } as never)
					: null,
		},
		{ next: async () => `${String(++numbers).padStart(4, '0')}/LIC/IMS/XI/26` },
		{ run: (work) => work({} as never) },
		{
			insertEvent: async (data) => {
				events.push(data);
			},
			listActivations: async () => [],
			paginateEvents: async () => ({ meta: { page: 1, limit: 30, total: 0, totalPages: 0 }, data: [] }),
		},
		{ paidTotal: async (orderId: string) => paid[orderId] ?? 0 },
		{
			publish: async (_topic, _aggregate, data, options) => {
				if (options?.dedupeKey && dedupeKeys.has(options.dedupeKey)) return null;
				if (options?.dedupeKey) dedupeKeys.add(options.dedupeKey);
				notices.push({ data, dedupeKey: options?.dedupeKey });
				return {} as never;
			},
		},
		{
			// ERP-0044: registry side effects are asserted through `registered` / `voided`.
			register: async (input) => {
				registered.push(input);
				return {} as never;
			},
			voidBySource: async (module, sourceType, sourceId) => {
				voided.push(`${module}/${sourceType}/${sourceId}`);
				return 1;
			},
		},
		{
			liveProjectOfOrder: async (orderId: string) => (Object.values(PROJECTS).find((project) => project.orderId === orderId && project.status !== 'cancelled') ?? null) as never,
			getProject: async (id: string) => (PROJECTS[id] ?? null) as never,
		},
	);
	listed = null;
});

const draft = (extra: Record<string, unknown> = {}) =>
	service.create(
		manager,
		contractBodySchema.parse({
			projectId: PROJECT,
			customerId: CUSTOMER,
			licenseApplicationId: VENDOR_APP,
			startDate: '2026-01-01',
			endDate: '2026-12-31',
			billingCycle: 'annual',
			contractValue: 1_200_000_00,
			...extra,
		}),
	);

/**
 * DB-3-4 / BE-3-4 (ERP-0330): a contract belongs to a project. The project
 * gives the customer and, when none is sent, the order; a customer or order
 * of another project is refused; a renewal copies the project; the list
 * filters by project and every row carries `projectId`.
 */
describe('license contracts belong to a project (BE-3-4)', () => {
	test('projectId is required by the request schema', () => {
		expect(
			contractBodySchema.safeParse({ customerId: CUSTOMER, licenseApplicationId: VENDOR_APP, billingCycle: 'annual', contractValue: 0 }).success,
		).toBe(false);
	});

	test('customer and creating order come from the project when omitted', async () => {
		const contract = await service.create(
			manager,
			contractBodySchema.parse({ projectId: PROJECT, licenseApplicationId: VENDOR_APP, billingCycle: 'annual', contractValue: 0 }),
		);
		expect(contract).toMatchObject({ projectId: PROJECT, customerId: CUSTOMER, orderId: ORDER, customerName: 'Customer c001' });
	});

	test('an order that joined the project is accepted', async () => {
		expect(await draft({ orderId: RENEWAL_ORDER })).toMatchObject({ projectId: PROJECT, orderId: RENEWAL_ORDER });
	});

	test('a missing or cancelled project, or a customer or order of another project, is a validation error', async () => {
		const missing = await draft({ projectId: '0190a1b2-0000-7000-8000-00000000e0ff' }).catch((error: unknown) => error);
		expect((missing as ContractInvalidError).key).toBe('licensing.contract.project');
		const cancelled = await draft({ projectId: CANCELLED_PROJECT }).catch((error: unknown) => error);
		expect((cancelled as ContractInvalidError).key).toBe('licensing.contract.project');
		const customer = await draft({ customerId: OTHER }).catch((error: unknown) => error);
		expect((customer as ContractInvalidError).key).toBe('licensing.contract.projectMismatch');
		// ORDER belongs to PROJECT, not to OTHER_PROJECT (and to another customer).
		const order = await draft({ projectId: OTHER_PROJECT, customerId: OTHER, orderId: ORDER }).catch((error: unknown) => error);
		expect(order).toBeInstanceOf(ContractInvalidError);
	});

	test('the project of a contract cannot change on update', async () => {
		const { id } = await draft();
		const moved = await service
			.update(id, contractBodySchema.parse({ projectId: OTHER_PROJECT, customerId: OTHER, licenseApplicationId: VENDOR_APP, billingCycle: 'annual', contractValue: 0 }))
			.catch((error: unknown) => error);
		expect((moved as ContractInvalidError).key).toBe('licensing.contract.projectMismatch');
	});

	test('a renewal copies the project', async () => {
		const old = await draft();
		await service.activate(manager, old.id);
		const renewal = await service.renew(manager, old.id);
		expect(renewal.projectId).toBe(PROJECT);
		expect((await service.get(manager, renewal.id)).projectId).toBe(PROJECT);
	});

	test('the list filters by project and every row carries projectId', async () => {
		await draft();
		await service.create(
			manager,
			contractBodySchema.parse({ projectId: OTHER_PROJECT, licenseApplicationId: VENDOR_APP, billingCycle: 'annual', contractValue: 0 }),
		);
		const query = contractListQuerySchemaParse({ projectId: PROJECT });
		const result = await service.list(query);
		expect(listed).toMatchObject({ projectId: PROJECT });
		expect(result.data.map((item) => item.projectId)).toEqual([PROJECT]);
	});
});

describe('license contracts', () => {
	test('a draft is numbered and keeps the customer name', async () => {
		const contract = await draft({ orderId: ORDER });
		expect(contract).toMatchObject({ code: '0001/LIC/IMS/XI/26', status: 'draft', customerName: 'Customer c001', orderId: ORDER });
	});

	test('references are checked', async () => {
		await expect(draft({ customerId: '0190a1b2-0000-7000-8000-00000000c0ff' })).rejects.toBeInstanceOf(ContractInvalidError);
		await expect(draft({ licenseApplicationId: RETIRED_APP })).rejects.toBeInstanceOf(ContractInvalidError);
		await expect(draft({ customerId: OTHER, orderId: ORDER })).rejects.toBeInstanceOf(ContractInvalidError);
		await expect(draft({ startDate: '2026-02-01', endDate: '2026-01-01' })).rejects.toBeInstanceOf(ContractInvalidError);
	});

	test('draft → active → suspended → active → terminated; only drafts are edited', async () => {
		const { id } = await draft();
		expect((await service.activate(manager, id)).status).toBe('active');
		await expect(service.update(id, contractBodySchema.parse({ projectId: PROJECT, customerId: CUSTOMER, licenseApplicationId: VENDOR_APP, billingCycle: 'annual', contractValue: 0 }))).rejects.toBeInstanceOf(ContractStateError);
		await expect(service.activate(manager, id)).rejects.toBeInstanceOf(ContractStateError);
		expect((await service.suspend(manager, id, 'Unpaid')).status).toBe('suspended');
		await expect(service.suspend(manager, id, null)).rejects.toBeInstanceOf(ContractStateError);
		expect((await service.reactivate(manager, id)).status).toBe('active');
		const terminated = await service.terminate(manager, id, 'Customer stopped');
		expect(terminated).toMatchObject({ status: 'terminated', terminationReason: 'Customer stopped' });
		await expect(service.terminate(manager, id, 'again')).rejects.toBeInstanceOf(ContractStateError);
		// ERP-0044: only the activation is registered, and terminating voids it.
		expect(registered).toEqual([
			expect.objectContaining({ code: '0001/LIC/IMS/XI/26', documentType: 'license_contract', sourceId: id }),
		]);
		expect(voided).toEqual([`licensing/license_contract/${id}`]);
		// Every staff override is logged with the actor.
		expect(events.map((event) => [event.eventType, event.actorUserId, event.description])).toEqual([
			['suspended', 'manager', 'Unpaid'],
			['reactivated', 'manager', null],
			['terminated', 'manager', 'Customer stopped'],
		]);
	});

	test('a renewal paid in full activates by itself, once, and takes the keys over', async () => {
		const old = await draft();
		await service.addKey(manager, old.id, keyBodySchema.parse({ licenseKey: 'VENDOR-KEY-0009' }));
		await service.activate(manager, old.id);
		const renewal = await service.renew(manager, old.id);
		await service.update(
			renewal.id,
			contractBodySchema.parse({
				projectId: PROJECT,
				customerId: CUSTOMER,
				licenseApplicationId: VENDOR_APP,
				orderId: RENEWAL_ORDER,
				startDate: renewal.startDate,
				endDate: renewal.endDate,
				billingCycle: 'annual',
				contractValue: 1_000_000_00,
			}),
		);
		paid[RENEWAL_ORDER] = 400_000_00; // DP only
		expect(await service.activatePaidRenewals()).toBe(0);
		expect(contracts.find((item) => item.id === renewal.id)?.status).toBe('draft');
		paid[RENEWAL_ORDER] = 1_000_000_00;
		const detail = await service.get(manager, old.id); // reading the register runs the check
		// B-14 (T-2): paid early, the renewal is active but the customer stays on the old contract.
		expect(detail).toMatchObject({ status: 'active', keySwitchOn: '2027-01-01', renewal: { status: 'active', startDate: '2027-01-01' } });
		expect(contracts.find((item) => item.id === renewal.id)).toMatchObject({ status: 'active', activatedBy: null });
		expect(keys[0]).toMatchObject({ licenseContractId: old.id, expiresOn: '2026-12-31' });
		expect(await service.activatePaidRenewals(undefined, '2026-12-31')).toBe(0);
		// The new period starts: the old contract is renewed and the keys move, once.
		expect(await service.activatePaidRenewals(undefined, '2027-01-01')).toBe(1);
		expect(contracts.find((item) => item.id === old.id)?.status).toBe('renewed');
		expect(keys[0]).toMatchObject({ licenseContractId: renewal.id, expiresOn: '2027-12-31' });
		expect(await service.activatePaidRenewals(undefined, '2027-01-02')).toBe(0);
		expect(events.filter((event) => event.eventType === 'renewed').map((event) => (event as { result?: string }).result)).toEqual([
			'scheduled',
			'ok',
		]);
	});

	test('activation needs a start date', async () => {
		const { id } = await draft({ startDate: null, endDate: null });
		await expect(service.activate(manager, id)).rejects.toBeInstanceOf(ContractInvalidError);
	});

	test('renewal drafts the next period once; activating it marks the old contract renewed', async () => {
		const { id } = await draft();
		await expect(service.renew(manager, id)).rejects.toBeInstanceOf(ContractStateError);
		await service.activate(manager, id);
		const renewal = await service.renew(manager, id);
		expect(renewal).toMatchObject({ status: 'draft', startDate: '2027-01-01', endDate: '2027-12-31', renewedFromContractId: id, contractValue: 1_200_000_00 });
		await expect(service.renew(manager, id)).rejects.toBeInstanceOf(ContractStateError);
		await service.activate(manager, renewal.id);
		// B-14: activated before 2027-01-01, the old contract keeps running until then.
		expect(contracts.find((item) => item.id === id)?.status).toBe('active');
		const detail = await service.get(manager, renewal.id);
		expect(detail).toMatchObject({ renewedFrom: { id }, keySwitchOn: '2027-01-01' });
		expect(await service.switchStartedRenewals(undefined, '2027-01-01')).toBe(1);
		expect(contracts.find((item) => item.id === id)?.status).toBe('renewed');
	});

	test('B-14: a renewal whose period already started switches over on activation', async () => {
		const old = await draft({ startDate: '2025-01-01', endDate: '2025-12-31' });
		await service.addKey(manager, old.id, keyBodySchema.parse({ licenseKey: 'VENDOR-KEY-0010' }));
		await service.activate(manager, old.id);
		const renewal = await service.renew(manager, old.id);
		expect(renewal).toMatchObject({ startDate: '2026-01-01', endDate: '2026-12-31' });
		await service.activate(manager, renewal.id);
		expect(contracts.find((item) => item.id === old.id)?.status).toBe('renewed');
		expect(keys[0].licenseContractId).toBe(renewal.id);
		expect((await service.get(manager, renewal.id)).keySwitchOn).toBeNull();
	});

	test('B-14: no due reminder for a contract whose renewal is already active', async () => {
		const old = await draft({ endDate: '2026-12-20' });
		await service.activate(manager, old.id);
		const renewal = await service.renew(manager, old.id);
		await service.activate(manager, renewal.id);
		expect(await service.publishDueNotices('2026-11-25')).toMatchObject({ processed: 0 });
	});
});

describe('application code lock (B-14, T-3)', () => {
	const body = (extra: Record<string, unknown> = {}) => ({ code: 'NEWCODE', name: 'App', vendor: null, source: 'third_party' as const, description: null, ...extra });

	test('an unused application can change its code; one with a contract or an API key cannot', async () => {
		expect((await service.updateApplication(VENDOR_APP, body())).code).toBe('NEWCODE');
		await draft();
		await expect(service.updateApplication(VENDOR_APP, body({ code: 'OTHER' }))).rejects.toBeInstanceOf(ApplicationLockedError);
		await expect(service.updateApplication(VENDOR_APP, body({ source: 'own' }))).rejects.toBeInstanceOf(ApplicationLockedError);
		// Name, vendor and description stay editable.
		expect((await service.updateApplication(VENDOR_APP, body({ name: 'Renamed' }))).name).toBe('Renamed');
		apiKeyApps.add(OWN_APP);
		await expect(service.updateApplication(OWN_APP, body({ source: 'own' }))).rejects.toBeInstanceOf(ApplicationLockedError);
	});

	test('the list marks the applications in use', async () => {
		await draft();
		const list = await service.listApplications();
		expect(list.map((item) => [item.id, item.inUse])).toEqual([
			[VENDOR_APP, true],
			[OWN_APP, false],
			[RETIRED_APP, false],
		]);
	});
});

describe('license keys', () => {
	test('third-party keys are typed in; own keys are generated', async () => {
		const vendor = await draft();
		await expect(service.addKey(manager, vendor.id, keyBodySchema.parse({}))).rejects.toBeInstanceOf(LicenseKeyError);
		const typed = await service.addKey(manager, vendor.id, keyBodySchema.parse({ licenseKey: 'VENDOR-KEY-0001' }));
		expect(typed).toMatchObject({ licenseKey: 'VENDOR-KEY-0001', keySource: 'vendor', expiresOn: '2026-12-31', masked: false });
		await expect(service.addKey(manager, vendor.id, keyBodySchema.parse({ licenseKey: 'VENDOR-KEY-0001' }))).rejects.toBeInstanceOf(LicenseKeyError);

		const own = await draft({ licenseApplicationId: OWN_APP });
		const generated = await service.addKey(manager, own.id, keyBodySchema.parse({ maxActivations: 5 }));
		expect(generated.keySource).toBe('generated');
		expect(generated.licenseKey).toMatch(/^[A-Z2-9]{5}(-[A-Z2-9]{5}){3}$/);
	});

	test('masked without license:read_key; revoked with a reason; none on a terminated contract', async () => {
		const contract = await draft();
		const key = await service.addKey(manager, contract.id, keyBodySchema.parse({ licenseKey: 'VENDOR-KEY-0002' }));
		const seen = await service.get(finance, contract.id);
		expect(seen.keys[0]).toMatchObject({ licenseKey: '••••-0002', masked: true });
		expect((await service.revokeKey(manager, contract.id, key.id, 'Leaked')).status).toBe('revoked');
		await service.terminate(manager, contract.id, 'Cancelled');
		await expect(service.addKey(manager, contract.id, keyBodySchema.parse({ licenseKey: 'VENDOR-KEY-0003' }))).rejects.toBeInstanceOf(ContractStateError);
	});
});

describe('license rules', () => {
	test('renewal period keeps the length; perpetual renews a year from today', () => {
		expect(renewalPeriod({ startDate: '2026-03-01', endDate: '2026-05-31' }, '2026-05-20')).toEqual({ startDate: '2026-06-01', endDate: '2026-08-31' });
		expect(renewalPeriod({ startDate: '2026-01-01', endDate: null }, '2026-11-06')).toEqual({ startDate: '2026-11-06', endDate: '2027-11-05' });
	});

	test('B-14 (T-2): calendar periods over a leap day', () => {
		// 1 Mar 2027 – 29 Feb 2028 renews as 1 Mar 2028 – 28 Feb 2029, not a day short.
		expect(renewalPeriod({ startDate: '2027-03-01', endDate: '2028-02-29', billingCycle: 'annual' }, '2028-02-01')).toEqual({
			startDate: '2028-03-01',
			endDate: '2029-02-28',
		});
		// And back into a leap year: 1 Mar 2027 – 29 Feb 2028 is a calendar year, as is 1 Mar 2026 – 28 Feb 2027.
		expect(renewalPeriod({ startDate: '2026-03-01', endDate: '2027-02-28' }, '2027-02-01')).toEqual({ startDate: '2027-03-01', endDate: '2028-02-29' });
		// A monthly contract: February is short, March is not.
		expect(renewalPeriod({ startDate: '2027-02-01', endDate: '2027-02-28', billingCycle: 'monthly' }, '2027-02-20')).toEqual({
			startDate: '2027-03-01',
			endDate: '2027-03-31',
		});
		// Not whole months: the billing cycle decides; without one, the length in days.
		expect(renewalPeriod({ startDate: '2026-01-10', endDate: '2026-12-31', billingCycle: 'annual' }, '2026-12-01')).toEqual({
			startDate: '2027-01-01',
			endDate: '2027-12-31',
		});
		expect(renewalPeriod({ startDate: '2026-01-10', endDate: '2026-01-19', billingCycle: 'one_time' }, '2026-01-15')).toEqual({
			startDate: '2026-01-20',
			endDate: '2026-01-29',
		});
	});

	test('addMonths clamps to the month end; wholeMonths only for exact months', () => {
		expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
		expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
		expect(addMonths('2027-11-15', 3)).toBe('2028-02-15');
		expect(wholeMonths('2027-03-01', '2028-02-29')).toBe(12);
		expect(wholeMonths('2026-03-01', '2026-05-31')).toBe(3);
		expect(wholeMonths('2026-01-10', '2026-12-31')).toBeNull();
	});

	test('timing: due within the window, expired after the end, only when active', () => {
		const today = businessDateOf();
		expect(contractTiming({ status: 'active', endDate: addDays(today, 10) }, today)).toEqual({ isExpired: false, isDue: true, daysLeft: 10 });
		expect(contractTiming({ status: 'active', endDate: addDays(today, 40) }, today).isDue).toBe(false);
		expect(contractTiming({ status: 'active', endDate: addDays(today, -1) }, today)).toEqual({ isExpired: true, isDue: true, daysLeft: -1 });
		expect(contractTiming({ status: 'renewed', endDate: addDays(today, -1) }, today).isExpired).toBe(false);
		expect(contractTiming({ status: 'active', endDate: null }, today).daysLeft).toBeNull();
	});

	test('generated keys avoid look-alike characters; masking keeps the last four', () => {
		for (let i = 0; i < 50; i++) expect(generateLicenseKey()).not.toMatch(/[01OI]/);
		expect(maskLicenseKey('ABCDE-FGHJK-LMNPQ-RSTUV')).toBe('••••-STUV');
	});
});

describe('license.due reminders (M04)', () => {
	test('thresholds: 30 days, 7 days (today included), ended within grace, nothing else', () => {
		expect([31, 30, 8, 7, 0, -1, -7, -8].map(dueNoticeThreshold)).toEqual([null, 30, 30, 7, 7, 0, 0, null]);
		expect(dueNoticeThreshold(null)).toBeNull();
	});

	test('each contract, end date and threshold is reminded once; drafts and far ends never', async () => {
		const ending = (await draft({ endDate: '2026-12-20' })).id;
		await service.activate(manager, ending);
		await draft({ endDate: '2026-12-10' });
		const far = (await draft({ endDate: '2027-06-30' })).id;
		await service.activate(manager, far);
		expect(await service.publishDueNotices('2026-11-25')).toEqual({ processed: 1, skipped: 2 });
		expect(notices[0]).toMatchObject({
			dedupeKey: `license.due:${ending}:2026-12-20:30`,
			data: { threshold: 30, stage: 'ending', daysLeft: 25, endDate: '2026-12-20', customer: { id: CUSTOMER } },
		});
		// The next day sends nothing new; a week before the end sends the 7-day one.
		expect((await service.publishDueNotices('2026-11-26')).processed).toBe(0);
		expect((await service.publishDueNotices('2026-12-14')).processed).toBe(1);
		expect((await service.publishDueNotices('2026-12-22')).processed).toBe(1);
		expect(notices.map((notice) => notice.data.stage)).toEqual(['ending', 'ending', 'ended']);
		expect((await service.publishDueNotices('2026-12-29')).processed).toBe(0);
	});
});
