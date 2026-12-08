import { z } from 'zod';
import {
	BAST_STATUSES,
	COST_CATEGORIES,
	COST_PAYMENT_SOURCES,
	COST_SOURCE_TYPES,
	EVIDENCE_KINDS,
	MEAL_ZONES,
	PROJECT_KINDS,
	PROJECT_STAGES,
	PROJECT_STATUSES,
	SITE_ATTENDANCE_STATUSES,
	TRANSPORT_KINDS,
} from '@drizzle/schemas/project.schema';
import { TASK_STATUSES } from '@drizzle/schemas/task.schema';
import { docDate, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the project controllers (`/projects`) as `/docs` publishes them.
 *
 * @remarks
 * They describe what the services return (drizzle rows, JSON-encoded: dates
 * as ISO strings). The controller checks each against the service's return
 * type with `AssertDoc<DocFits<.>>`, so a column added to a table fails the
 * type check until it is documented here. Nothing here validates a response.
 * Columns typed with a vocabulary (`$type<ProjectStage>()`) are `z.enum`
 * because that is the exact TypeScript type the service returns.
 */

const stage = z.enum(PROJECT_STAGES).describe('Work stage, in order; `warranty` is reached only by closing the project');

/** Shape of a `project.projects` row. */
const projectShape = {
	id: docId('Project id'),
	code: z.string().describe('Project number, e.g. `PRJ/IMS/2026/0001`'),
	orderId: z.string().nullable().describe('The sales order that created the project (renewal and add-on orders join it); one live project per creating order'),
	orderCode: z.string().describe('Code of the deal, snapshotted at creation'),
	quotationCode: z.string().nullable().describe('Code of the quotation behind the deal, snapshotted'),
	customerId: z.string().nullable().describe('Customer of the deal'),
	companyId: z.string().nullable().describe('Customer company'),
	leadId: z.string().nullable().describe('Lead the project came from'),
	customerName: z.string().describe('Customer name, snapshotted at creation'),
	title: z.string().describe('Project title, snapshotted from the deal'),
	attendanceRadiusMeters: z
		.number()
		.int()
		.describe('DB-3-3: site check-in radius in metres (default 50) for every site of the project without its own radius'),
	installationStartedAt: docTimestamp('DB-3-5: when the installation started; set when the project enters `installation`, editable').nullable(),
	installationFinishedAt: docTimestamp('DB-3-5: when the installation finished; set when the project leaves `installation`, editable. Both are copied to the delivered product units').nullable(),
	contractValue: docMoney('Contract value in minor units: the creating order total plus the live orders that joined the project'),
	kind: z
		.enum(PROJECT_KINDS)
		.describe('Project kind: `with_installation` (all stages; closes with function test, training and signed BAST) or `without_installation` (preparation, delivery, handover, warranty; closes with a signed BAST)'),
	picUserId: docUserId('Person in charge (PIC); null until assigned, required before closing').nullable(),
	targetStartDate: docDate('Planned start').nullable(),
	targetEndDate: docDate('Planned end').nullable(),
	stage,
	status: z.enum(PROJECT_STATUSES).describe('`active`, `closed` (closing evidence was complete) or `cancelled` (the deal is free again)'),
	notes: z.string().nullable().describe('Internal notes'),
	closedBy: docUserId('User who closed it').nullable(),
	closedAt: docTimestamp().nullable(),
	cancelledBy: docUserId('User who cancelled it').nullable(),
	cancelledAt: docTimestamp().nullable(),
	cancelReason: z.string().nullable(),
	createdBy: docUserId('User who created it').nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp('Set when the project is soft-deleted').nullable(),
};

/** A person as the project screens name them. */
export const projectPersonSchema = z
	.object({ userId: docUserId('User id'), name: z.string().describe('Display name') })
	.meta({ id: 'ProjectPerson' });

/** `data` of the project write routes (create, update, close, cancel): a project row. */
export const projectRecordSchema = z.object(projectShape).describe('A project').meta({ id: 'ProjectRecord' });

/** A row of the project list. */
export const projectViewSchema = z
	.object({ ...projectShape, pic: projectPersonSchema.nullable().describe('The person in charge, resolved from `picUserId`') })
	.describe('A project with its person in charge')
	.meta({ id: 'ProjectView' });

/** A task of the project checklist (a `task.tasks` row, ADR-0035) with its assignee employee. */
export const projectTaskViewSchema = z
	.object({
		id: docId('Task id'),
		projectId: docId('Project the task belongs to').nullable(),
		assigneeEmployeeId: docId('Employee who does the task').nullable(),
		title: z.string(),
		description: z.string().nullable(),
		dueDate: docDate('Due date').nullable(),
		stage: stage.nullable(),
		position: z.number().int().nullable().describe('Order inside the project'),
		fieldStartTime: z.string().nullable().describe('Optional field start time `HH:MM` (Asia/Jakarta); lateness that day counts from it'),
		status: z.enum(TASK_STATUSES).describe('`todo`, `in_progress`, `done` or `cancelled`'),
		doneBy: docUserId('User who marked it done').nullable(),
		doneAt: docTimestamp().nullable(),
		createdBy: docUserId().nullable(),
		deletedBy: docUserId('User who removed it').nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp('Set when the task is removed (soft)').nullable(),
		assignee: z
			.object({ id: docId('Employee id'), code: z.string().describe('Employee code'), name: z.string() })
			.nullable()
			.describe('The assignee employee'),
	})
	.describe('A project task with its assignee; written through `/tasks`')
	.meta({ id: 'ProjectTaskView' });

/** Shape of a `project.evidence` row. */
const evidenceShape = {
	id: docId('Evidence id'),
	projectId: docId(),
	taskId: z.string().nullable().describe('Task of the project the file belongs to'),
	kind: z.enum(EVIDENCE_KINDS).describe('What it proves; closing needs `testing`, `training` and `bast`'),
	storageKey: z.string().describe('Object-storage key of the file (internal; use `url` of the detail to download)'),
	fileName: z.string(),
	contentType: z.string().describe('Detected from the file content, not from the name'),
	sizeBytes: z.number().int(),
	note: z.string().nullable(),
	uploadedBy: docUserId('Uploader').nullable(),
	deletedBy: docUserId('User who removed it').nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp('Set when the file is removed (soft)').nullable(),
};

/** `data` of the evidence write routes: an evidence row. */
export const projectEvidenceSchema = z.object(evidenceShape).describe('An evidence file of a project').meta({ id: 'ProjectEvidence' });

/** An evidence file as the project detail lists it. */
export const projectEvidenceViewSchema = z
	.object({
		...evidenceShape,
		url: z.string().describe('Presigned download link, valid for 10 minutes'),
		uploader: projectPersonSchema.nullable().describe('The uploader, resolved from `uploadedBy`'),
	})
	.describe('An evidence file with a download link')
	.meta({ id: 'ProjectEvidenceView' });

const personRef = z.object({ id: docId('Employee id'), code: z.string(), name: z.string() });

/** Shape of a `project.costs` row. */
const costShape = {
	id: docId('Cost id'),
	projectId: docId(),
	category: z.enum(COST_CATEGORIES).describe('Cost category; `labor` comes only from a freelance wage'),
	transportKind: z.enum(TRANSPORT_KINDS).nullable().describe('What a transport cost was for'),
	employeeId: z.string().nullable().describe('Employee the cost belongs to; null = project-wide'),
	costDate: docDate('Date of the expense'),
	amount: docMoney('Amount in minor units'),
	description: z.string(),
	receiptStorageKey: z.string().nullable().describe('Object-storage key of the receipt (internal)'),
	receiptFileName: z.string().nullable(),
	receiptContentType: z.string().nullable(),
	createdBy: docUserId().nullable(),
	voidedBy: docUserId('User who voided it').nullable(),
	voidedAt: docTimestamp().nullable(),
	voidReason: z.string().nullable(),
	paymentSource: z
		.enum([...COST_PAYMENT_SOURCES, 'employee_advance'])
		.describe('Who paid: `employee_claim`, `petty_cash`, `bank`; `employee_advance` only on travel costs Finance recorded'),
	sourceType: z.enum(COST_SOURCE_TYPES).nullable().describe('Finance document the row was recorded from; null = the cost form'),
	reference: z.string().nullable(),
	journalEntryId: z.string().nullable().describe('Journal entry the cost posted (debit project COGS)'),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp().nullable(),
};

/** `data` of the cost write routes: a cost row. */
export const projectCostSchema = z.object(costShape).describe('A direct cost of a project').meta({ id: 'ProjectCost' });

/** A cost as the project detail lists it. */
export const projectCostViewSchema = z
	.object({
		...costShape,
		receiptUrl: z.string().nullable().describe('Presigned receipt link, valid for 10 minutes'),
		employee: personRef.nullable().describe('The employee the cost belongs to; null for a project-wide cost'),
	})
	.describe('A direct cost with its receipt link and employee')
	.meta({ id: 'ProjectCostView' });

/**
 * B-48 (BP-2): the daily meal allowance of a project, computed on read from
 * its verified site visits and the Settings -> Travel rates. Not a recorded
 * cost: it is not part of `total` and posts nothing.
 */
export const projectMealAllowanceSchema = z
	.object({
		rates: z
			.object({
				inTown: docMoney('Daily allowance in town').nullable(),
				outOfTown: docMoney('Daily allowance out of town').nullable(),
			})
			.describe('Settings -> Travel; null = not set (counts as 0)'),
		total: docMoney('Sum of every person amount'),
		byPerson: z
			.array(
				z.object({
					employee: personRef,
					inTownDays: z.number().int(),
					outOfTownDays: z.number().int(),
					unmarkedDays: z.number().int().describe('Verified visits without a zone: not counted until marked'),
					amount: docMoney('inTownDays x inTown + outOfTownDays x outOfTown'),
				}),
			)
			.describe('Per person, largest amount first'),
		days: z
			.array(
				z.object({
					attendanceId: docId('Site visit id (the meal-zone correction target)'),
					employee: personRef,
					businessDate: docDate(),
					mealZone: z.enum(MEAL_ZONES).nullable(),
				}),
			)
			.describe('Every verified visit of the project, newest first'),
	})
	.describe('Daily meal allowance from verified site visits (display only)')
	.meta({ id: 'ProjectMealAllowance' });

/** The cost summary of a project detail (only with `project:read_cost`). */
export const projectCostsSchema = z
	.object({
		entries: z.array(projectCostViewSchema).describe('Every manual cost entry, voided ones included'),
		directTotal: docMoney('Sum of the valid (not voided) manual entries'),
		materials: z
			.array(
				z.object({
					id: docId('Delivery note or stock movement id'),
					code: z.string(),
					shippedAt: docTimestamp().nullable(),
					value: docMoney('Value at issue cost'),
				}),
			)
			.describe('Goods shipped by the order delivery notes and issued from stock for the project'),
		materialTotal: docMoney(),
		total: docMoney('`directTotal` + `materialTotal`'),
		contractValue: docMoney(),
		byCategory: z.array(z.object({ category: z.enum(COST_CATEGORIES), total: docMoney() })).describe('Valid manual entries per category, largest first'),
		byPerson: z
			.array(z.object({ employee: personRef.nullable().describe('null = project-wide costs'), total: docMoney() }))
			.describe('Valid manual entries per person, largest first'),
		mealAllowance: projectMealAllowanceSchema,
	})
	.describe('Cost summary of a project')
	.meta({ id: 'ProjectCosts' });

const evidenceComplete = z
	.object({ testing: z.boolean(), training: z.boolean(), bast: z.boolean() })
	.describe('Which closing evidence exists: function test, training, signed BAST');

/** Shape of a project detail, shared with the field portal. */
const detailShape = {
	...projectShape,
	pic: projectPersonSchema.nullable().describe('The person in charge'),
	tasks: z.array(projectTaskViewSchema),
	evidence: z.array(projectEvidenceViewSchema),
	evidenceComplete,
	stages: z.array(stage).describe('The stages of the project kind, in order'),
	requiredEvidence: z.array(z.enum(EVIDENCE_KINDS)).describe('Evidence kinds closing needs for the project kind'),
	canClose: z.boolean().describe('True when the project is active, has a person in charge and the closing evidence of its kind is complete'),
	costs: projectCostsSchema.nullable().describe('Null without `project:read_cost` (always null in the field portal)'),
};

/** `data` of `GET /projects/:id`. */
export const projectDetailSchema = z
	.object(detailShape)
	.describe('A project with its tasks, evidence and, with `project:read_cost`, its costs')
	.meta({ id: 'ProjectDetail' });

export { detailShape as projectDetailShape, projectShape };

const nullableMoney = (description?: string) => docMoney(description).nullable();

/** `data` of `GET /projects/:id/sales-summary` (BE-3-6). */
export const projectSalesSummarySchema = z
	.object({
		lead: z
			.object({ id: docId('Lead id'), reference: z.string().nullable().describe('Public reference of a website lead'), status: z.string() })
			.nullable()
			.describe('The lead the deal came from'),
		orders: z
			.array(
				z.object({
					isCreatingOrder: z.boolean().describe('True for the order that created the project; the others are renewals and add-ons that joined it'),
					quotation: z
						.object({ id: docId('Quotation id'), code: z.string(), revision: z.number().int(), status: z.string() })
						.nullable()
						.describe('The SPH of the order'),
					order: z.object({
						id: docId('Sales order id'),
						code: z.string(),
						status: z.string(),
						orderDate: docDate(),
						total: nullableMoney('Order grand total; null without `invoice:read`'),
					}),
				}),
			)
			.describe('Every live order of the project: the creating order first, then renewals and add-ons by order date'),
		invoices: z
			.array(
				z.object({
					id: docId('Invoice id'),
					orderId: z.string().nullable(),
					number: z.string().nullable().describe('Invoice number; null for a draft'),
					termKind: z.string().nullable().describe('`down_payment`, `installment`, `settlement` or null'),
					date: docDate('Issue date').nullable(),
					dueDate: docDate().nullable(),
					total: nullableMoney(),
					paid: nullableMoney(),
					outstanding: nullableMoney(),
					status: z.string(),
				}),
			)
			.describe('Invoices of the orders (void and cancelled ones included), oldest first; money null without `invoice:read`'),
		downPayments: z
			.array(z.object({ id: docId('Invoice id'), number: z.string().nullable(), date: docDate().nullable(), amount: nullableMoney() }))
			.describe('Live down-payment invoices'),
		receipts: z
			.array(
				z.object({ id: docId('Receipt id'), invoiceId: docId('Invoice id'), number: z.string(), date: docDate().nullable(), amount: nullableMoney() }),
			)
			.describe('Receipts of the live invoices (not reversed or void)'),
		deliveryNotes: z
			.array(
				z.object({
					id: docId('Delivery note id'),
					orderId: docId('Sales order id'),
					number: z.string(),
					date: docDate(),
					warehouseName: z.string().nullable(),
					status: z.string(),
				}),
			)
			.describe('Delivery notes of the orders'),
		returns: z
			.array(z.object({ id: docId('Sales return id'), orderId: docId('Sales order id'), number: z.string().nullable(), date: docDate(), status: z.string() }))
			.describe('Sales returns of the orders'),
		totals: z
			.object({
				contractValue: docMoney(),
				invoiced: docMoney('Sum of the live invoices'),
				paid: docMoney(),
				outstanding: docMoney(),
			})
			.nullable()
			.describe('Null without `invoice:read`'),
	})
	.describe('The sales documents of a project')
	.meta({ id: 'ProjectSalesSummary' });

/** One assignable worker. */
const workerSchema = z.object({
	userId: docUserId(),
	name: z.string(),
	placement: z.string().nullable().describe('Placement of the employee (office, field.); null when not an employee'),
	employmentType: z.string().nullable().describe('Employment type; null when not an employee'),
	employeeId: z.string().nullable().describe('Employee record, for per-person costs; null for a member without one'),
});

/** `data` of `GET /projects/staff`. */
export const projectStaffSchema = z.object({
	pics: z.array(projectPersonSchema).describe('Members who can lead projects (`project:update`), by name'),
	workers: z.array(workerSchema).describe('Members who can work tasks (`task:update`) and every active employee with a login, by name'),
});

/** `data` of `GET /projects/stats`. */
export const projectStatsSchema = z.object({
	active: z.number().int(),
	closed: z.number().int(),
	cancelled: z.number().int(),
	overdue: z.number().int().describe('Active projects whose target end date (Jakarta business date) has passed'),
	byStage: z.array(z.object({ stage, count: z.number().int() })).describe('Active projects per stage'),
});

/** The items of a BAST or a warranty certificate. */
export const projectDocumentItemSchema = z
	.object({
		description: z.string(),
		volume: z.string().describe('Quantity with its unit, as printed'),
		remarks: z.string(),
	})
	.meta({ id: 'ProjectDocumentItem' });

/** Shape of the editable fields of a BAST. */
const bastDataShape = {
	bastDate: docDate('Handover date'),
	firstPartyCompany: z.string(),
	firstPartyName: z.string(),
	firstPartyTitle: z.string(),
	secondPartyCompany: z.string(),
	secondPartyName: z.string(),
	secondPartyTitle: z.string(),
	contractNumber: z.string().nullish(),
	workTitle: z.string(),
	projectName: z.string().nullish(),
	items: z.array(projectDocumentItemSchema),
	scope: z.array(z.string()).describe('Scope-of-work lines'),
};

/** `data` of `GET /projects/:id/basts/draft`: prefilled fields, not saved. */
export const projectBastDraftSchema = z.object(bastDataShape).describe('Prefilled fields of a new BAST (from the deal, company profile and PIC)');

/** Shape of a `project.handover` row. */
const bastShape = {
	id: docId('BAST id'),
	projectId: docId(),
	code: z.string().describe('BAST number, issued from the BAST date'),
	...bastDataShape,
	contractNumber: z.string().nullable(),
	projectName: z.string().nullable(),
	status: z.enum(BAST_STATUSES).describe('`issued`, or `cancelled` (a wrong BAST is cancelled, never deleted)'),
	createdBy: docUserId().nullable(),
	cancelledBy: docUserId().nullable(),
	cancelledAt: docTimestamp().nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp().nullable(),
};

/** `data` of the BAST routes: one BAST document. */
export const projectBastSchema = z.object(bastShape).describe('A BAST (Berita Acara Serah Terima) of a project').meta({ id: 'ProjectBast' });

/** A BAST as listed across projects. */
export const projectBastRowSchema = z
	.object({ ...bastShape, projectCode: z.string(), customerName: z.string() })
	.describe('A BAST with its project code and customer')
	.meta({ id: 'ProjectBastRow' });

/** Shape of a `project.site_attendances` row with the fields the service adds. */
const siteVisitShape = {
	id: docId('Site visit id'),
	organizationId: z.string().nullable(),
	projectId: docId(),
	siteId: z.string().nullable().describe('DB-3-3: the project site the visit was measured against (the nearest accepted one); null with `noSitePoint` or on old rows without a site'),
	employeeId: docId('Employee who checked in'),
	userId: docUserId(),
	businessDate: docDate('Jakarta calendar day of the visit'),
	checkInAt: docTimestamp('Server-stamped check-in time'),
	checkOutAt: docTimestamp('Server-stamped check-out time; null while still on site').nullable(),
	latitude: z.string().describe('Check-in latitude (decimal degrees, as text)'),
	longitude: z.string().describe('Check-in longitude (decimal degrees, as text)'),
	accuracyMeters: z.string().nullable().describe('GPS accuracy reported by the phone, metres (text)'),
	checkOutLatitude: z.string().nullable(),
	checkOutLongitude: z.string().nullable(),
	distanceMeters: z.string().nullable().describe('Metres from the site at check-in, measured by PostGIS (text); null with `noSitePoint`'),
	radiusMeters: z.number().int().nullable().describe('Effective radius at check-in (site radius, else project radius; snapshotted); null with `noSitePoint`'),
	noSitePoint: z.boolean().describe('B-49: the project had no active site with a map point; the visit was accepted and is flagged for review'),
	status: z.enum(SITE_ATTENDANCE_STATUSES).describe('`verified`; `out_of_range` only on rows stored before out-of-range visits were refused'),
	selfieKey: z.string().describe('Object-storage key of the selfie (internal; use `selfieUrl`)'),
	selfieContentType: z.string(),
	note: z.string().nullable(),
	mealZone: z
		.enum(MEAL_ZONES)
		.nullable()
		.describe('B-48: in town or out of town for the daily meal allowance; null = not marked (not counted)'),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp().nullable(),
	selfieUrl: z.string().nullable().describe('Presigned selfie link, valid for 10 minutes'),
	distance: z.number().nullable().describe('`distanceMeters` as a number'),
	radius: z.number().nullable().describe('`radiusMeters`'),
	siteLabel: z.string().nullable().describe('Label of the site of the visit'),
};

/** `data` of the meal-zone correction (B-48): the stored visit row. */
export const projectSiteVisitSchema = z
	.object((({ selfieUrl: _url, distance: _distance, radius: _radius, siteLabel: _site, ...row }) => row)(siteVisitShape))
	.describe('A site visit row')
	.meta({ id: 'ProjectSiteVisit' });

/** `data` of the admin list: a visit with the person and project. */
export const projectSiteVisitAdminSchema = z
	.object({
		...siteVisitShape,
		employeeName: z.string().nullable(),
		employeeCode: z.string().nullable(),
		projectCode: z.string().nullable(),
		projectTitle: z.string().nullable(),
	})
	.describe('A site visit with the employee and the project')
	.meta({ id: 'ProjectSiteVisitAdmin' });

export { siteVisitShape };

/** `data` item of `GET /projects/site-attendance/projects` (U-19): a project option of the site-visit filter. */
export const projectSiteVisitProjectSchema = z
	.object({
		id: z.string().describe('Project id'),
		code: z.string().describe('Project code'),
		title: z.string().describe('Project title'),
	})
	.meta({ id: 'ProjectSiteVisitProject' });
