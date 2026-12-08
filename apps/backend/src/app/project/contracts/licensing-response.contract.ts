import { z } from 'zod';
import {
	ACTIVATION_STATUSES,
	API_KEY_STATUSES,
	APPLICATION_SOURCES,
	APPLICATION_STATUSES,
	BILLING_CYCLES,
	CONTRACT_STATUSES,
	KEY_SOURCES,
	KEY_STATUSES,
	LICENSE_EVENT_TYPES,
} from '@drizzle/schemas/project.schema';
import { docDate, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';

/** Response schemas of the license register (`/projects/licenses`), published in `/docs`. */

/** A licensable application (the vendor's or the company's own). */
const applicationShape = {
	id: docId('Application id'),
	code: z.string().describe('Application code, upper case, unique among live applications; own applications are addressed by it on the machine API'),
	name: z.string().describe('Application name'),
	vendor: z.string().nullable().describe('Vendor name'),
	source: z.enum(APPLICATION_SOURCES).describe('`own` = the company\'s own application (keys are generated and the machine API applies); `third_party` = a vendor\'s'),
	description: z.string().nullable().describe('Free-form description'),
	status: z.enum(APPLICATION_STATUSES).describe('`retired` applications stay on their contracts but cannot be picked for new ones'),
	createdBy: docUserId('User who created the application').nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp('Set when the application was soft-deleted').nullable(),
};

export const licenseApplicationSchema = z.object(applicationShape).meta({ id: 'LicenseApplication' });

/** An application as listed. */
export const licenseApplicationViewSchema = z
	.object({ ...applicationShape, inUse: z.boolean().describe('It has a contract or an API key, so its code and source can no longer change') })
	.meta({ id: 'LicenseApplicationView' });

/** One activation (a seat taken by an installation). */
export const licenseActivationSchema = z
	.object({
		id: docId('Activation id'),
		licenseKeyId: docId('Key the seat belongs to'),
		instanceId: z.string().describe('Identifier of the installation, chosen by the application'),
		deviceName: z.string().nullable().describe('Device name sent at activation'),
		activatedAt: docTimestamp(),
		lastSeenAt: docTimestamp('Last validate or activate call of the installation'),
		lastIp: z.string().nullable().describe('IP address of the last call'),
		status: z.enum(ACTIVATION_STATUSES).describe('`deactivated` = the seat was released'),
		deactivatedAt: docTimestamp().nullable(),
		deactivatedBy: docUserId('Staff user who released the seat; null when the application released it itself').nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp('Set when the activation was soft-deleted').nullable(),
	})
	.meta({ id: 'LicenseActivation' });

/** A license key row. */
const keyShape = {
	id: docId('Key id'),
	licenseContractId: docId('Contract the key belongs to'),
	licenseKey: z.string().describe('The key; masked (`••••-WXYZ`) unless the caller holds `license:read_key`'),
	keySource: z.enum(KEY_SOURCES).describe('`vendor` = typed from the vendor; `generated` = made by the ERP'),
	maxActivations: z.number().int().describe('Seats the key may hold at once'),
	expiresOn: docDate('Key expiry; the earlier of this and the contract end applies').nullable(),
	status: z.enum(KEY_STATUSES),
	notes: z.string().nullable().describe('Free-form notes'),
	createdBy: docUserId('User who added the key').nullable(),
	revokedBy: docUserId('User who revoked the key').nullable(),
	revokedAt: docTimestamp().nullable(),
	revokeReason: z.string().nullable().describe('Why the key was revoked'),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp('Set when the key was soft-deleted').nullable(),
};

/** A key as returned by add/revoke and in the contract detail. */
export const licenseKeyViewSchema = z
	.object({
		...keyShape,
		masked: z.boolean().describe('true when `licenseKey` is masked because the caller lacks `license:read_key`'),
		activations: z.array(licenseActivationSchema).describe('Seats of the key (active and released); empty right after adding a key'),
	})
	.meta({ id: 'LicenseKeyView' });

/** A license contract with its application and derived timing. */
const contractShape = {
	id: docId('Contract id'),
	code: z.string().describe('Contract number, allocated when the draft is created'),
	customerId: docId('Customer (`customer.customers` id)').nullable(),
	companyId: docId('Customer company (`customer.companies` id)').nullable(),
	customerName: z.string().describe('Customer name, copied when the contract was saved'),
	licenseApplicationId: docId('Licensed application'),
	packageName: z.string().nullable().describe('Package or plan name'),
	orderId: docId('Sales order the contract is billed through (`sale.orders` id)').nullable(),
	projectId: docId('DB-3-4: the project the contract belongs to; web-admin opens it at `/projects/$projectId/licenses/$contractId`. Null only on old rows that could not be backfilled').nullable(),
	startDate: docDate().nullable(),
	endDate: docDate('Last day of the contract; null = perpetual').nullable(),
	billingCycle: z.enum(BILLING_CYCLES),
	contractValue: docMoney('Contract value in IDR minor units'),
	currencyCode: z.string().describe('Always `IDR`'),
	status: z.enum(CONTRACT_STATUSES).describe('`draft` → `active` ⇄ `suspended` → `terminated`; `renewed` once its renewal has taken over'),
	renewedFromContractId: docId('Contract this one renews').nullable(),
	notes: z.string().nullable().describe('Free-form notes'),
	createdBy: docUserId('User who created the contract').nullable(),
	activatedBy: docUserId('User who activated the contract; null when a full payment did').nullable(),
	activatedAt: docTimestamp().nullable(),
	terminatedBy: docUserId('User who terminated the contract').nullable(),
	terminatedAt: docTimestamp().nullable(),
	terminationReason: z.string().nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp('Set when the contract was soft-deleted').nullable(),
	applicationCode: z.string().describe('Code of the licensed application'),
	applicationName: z.string().describe('Name of the licensed application'),
	applicationSource: z.string().describe('`own` or `third_party`'),
	isExpired: z.boolean().describe('Active and past its end date'),
	isDue: z.boolean().describe('Active and ending within 30 days (expired ones included)'),
	daysLeft: z.number().int().nullable().describe('Days until the end (negative once ended); null when perpetual'),
	graceEndsOn: docDate('End date + 7 days of grace; null when perpetual').nullable(),
};

export const licenseContractSchema = z.object(contractShape).meta({ id: 'LicenseContract' });

/** One entry of the license event log. */
export const licenseEventSchema = z
	.object({
		id: docId('Event id'),
		licenseKeyId: docId('Key concerned').nullable(),
		licenseContractId: docId('Contract concerned').nullable(),
		licenseApiKeyId: docId('Machine key of the call; null for staff actions').nullable(),
		eventType: z.enum(LICENSE_EVENT_TYPES),
		result: z.string().describe('`ok`, `grace`, `scheduled`, or the refusal code (`unknown`, `expired`, `seat_limit`, …)'),
		instanceId: z.string().nullable().describe('Installation of a machine call'),
		ipAddress: z.string().nullable().describe('IP address of a machine call'),
		actorUserId: docUserId('Staff user of a staff action').nullable(),
		description: z.string().nullable(),
		eventAt: docTimestamp(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		contractCode: z.string().nullable().describe('Number of the contract concerned'),
		customerName: z.string().nullable().describe('Customer of the contract concerned'),
	})
	.meta({ id: 'LicenseEvent' });

/** A contract with its keys, renewal links and recent events. */
export const licenseContractDetailSchema = z.object({
	...contractShape,
	keys: z.array(licenseKeyViewSchema).describe('Live keys, with their seats'),
	renewedFrom: z.object({ id: docId(), code: z.string() }).nullable().describe('The contract this one renews'),
	renewal: z
		.object({
			id: docId(),
			code: z.string(),
			status: z.string().describe('Status of the renewal'),
			orderId: docId('Sales order of the renewal').nullable(),
			startDate: docDate().nullable(),
		})
		.nullable()
		.describe('The open renewal of this contract'),
	keySwitchOn: docDate('While an activated renewal waits for its period to start: the date the keys move to it').nullable(),
	events: z.array(licenseEventSchema).describe('The 30 latest events of the contract'),
	projectId: z
		.string()
		.nullable()
		.describe('The project of the contract (DB-3-4), else the live project of its sales order (or of the contract it renews); the renewal SPH is opened with it as `projectId` so the renewal order joins that project. Null when none'),
});

/** Dashboard counters. */
export const licenseSummarySchema = z.object({
	endingWithinDays: z.number().int().describe('Look-ahead window in days (30)'),
	endingSoon: z.number().int().describe('Active contracts ending within the window'),
	ended: z.number().int().describe('Active contracts already past their end date'),
});

/** A machine key of an application (the secret is never part of it). */
const apiKeyShape = {
	id: docId('Machine key id'),
	licenseApplicationId: docId('Application the key belongs to'),
	apiKeyId: z.string().nullable().describe('Id of the issued key in the auth store (not the secret)'),
	name: z.string().describe('Label chosen when the key was issued'),
	keyStart: z.string().nullable().describe('First characters of the key, to recognise it'),
	status: z.enum(API_KEY_STATUSES),
	createdBy: docUserId('User who issued the key').nullable(),
	revokedBy: docUserId('User who revoked the key').nullable(),
	revokedAt: docTimestamp().nullable(),
	lastUsedAt: docTimestamp('Last machine call with this key').nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp().nullable(),
};

export const licenseApiKeySchema = z.object(apiKeyShape).meta({ id: 'LicenseApiKey' });

/** A freshly issued machine key. */
export const licenseIssuedApiKeySchema = z.object({
	apiKey: licenseApiKeySchema,
	secret: z.string().describe('The key (`elk_…`) for the application. Shown in this response only and never again'),
});
