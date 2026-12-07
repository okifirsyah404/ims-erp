import { PORTAL_ROLES } from '@drizzle/schemas/customer.schema';
import { z } from 'zod';

/**
 * Response bodies of the customer portal API (`/customers/portal/v1`) for
 * `/docs` (L-18). They describe what `utils/portal-presenter.ts` builds; the
 * type checks in `controllers/portal.controller.ts` fail when the two drift.
 * Labels (`*Label`, `time`, `ago`) are already worded in the request language.
 */

const empty = (what: string) => z.array(z.never()).describe(`${what}: always empty for now`);

export const portalUserSchema = z.object({
	id: z.string(),
	name: z.string(),
	initials: z.string(),
	email: z.string(),
	roles: z.array(z.string()).describe('Global roles; the customer portal admits only `customer` (ADR-0027)'),
	phone: z.string().optional(),
	accountType: z.enum(['business', 'individual']),
	verified: z.boolean(),
	company: z.object({ id: z.string(), name: z.string(), npwp: z.string().optional(), shortName: z.string() }).optional(),
});

export const portalSignInSchema = z.object({
	ok: z.literal(true),
	user: portalUserSchema,
	session: z.object({ expiresAt: z.iso.datetime() }),
});

export const portalVerifiedSchema = portalSignInSchema.omit({ ok: true });

export const portalSignupSentSchema = z.object({ email: z.string().describe('Where the 6-digit code went') });

export const portalMemberSchema = z.object({
	id: z.string(),
	name: z.string().optional(),
	email: z.string(),
	initials: z.string(),
	role: z.enum(PORTAL_ROLES),
	admin: z.boolean(),
	status: z.enum(['active', 'invited']),
	lastActiveLabel: z.string(),
});

export const portalAccountSchema = z.object({
	personal: z.object({ name: z.string(), email: z.string(), phone: z.string() }),
	company: z.object({ name: z.string(), shortName: z.string(), npwp: z.string().optional(), verified: z.boolean() }).optional(),
	members: z.array(portalMemberSchema),
	sites: empty('Sites'),
	security: z.object({ passwordChangedLabel: z.string(), activeDevices: z.number() }),
	preferences: z.object({ language: z.enum(['en', 'id']), currency: z.literal('IDR') }),
});

export const portalDeviceSessionSchema = z.object({
	id: z.string().describe('Session id (never the token)'),
	userAgent: z.string().nullable(),
	ipAddress: z.string().nullable(),
	createdAt: z.iso.datetime(),
	updatedAt: z.iso.datetime(),
	current: z.boolean(),
});

export const portalProjectSummarySchema = z.object({
	id: z.string(),
	code: z.string(),
	name: z.string(),
	site: z.string(),
	status: z.enum(['handed_over', 'on_track']),
	stage: z.number().describe('1-based stage number'),
	stageCount: z.number().int().describe('Number of stages of the project kind (7 with installation, 4 without)'),
	stageLabel: z.string(),
	progress: z.number().describe('0 to 1'),
	nextLabel: z.string(),
	completionLabel: z.string(),
	team: z.array(z.object({ initials: z.string(), name: z.string() })).optional(),
});

const portalTask = z.object({ label: z.string(), done: z.boolean() });

export const portalProjectDetailSchema = portalProjectSummarySchema.extend({
	daysLeft: z.number(),
	openTasks: z.number(),
	milestones: z.array(
		z.object({
			title: z.string(),
			dateLabel: z.string(),
			state: z.enum(['done', 'current', 'upcoming']),
			tasks: z.array(portalTask).optional(),
			tasksDone: z.number().optional(),
			tasksTotal: z.number().optional(),
		}),
	),
	documents: z.array(
		z.union([
			z.object({ id: z.string(), name: z.string(), meta: z.string(), kind: z.literal('file') }).describe('A handover report (BAST)'),
			z
				.object({ id: z.string(), name: z.string(), meta: z.string(), kind: z.enum(['pdf', 'file']), url: z.string() })
				.describe('A project file with a signed link (5 minutes)'),
		]),
	),
	manager: z.object({ name: z.string(), role: z.string() }),
});

export const portalTicketSummarySchema = z.object({
	id: z.string(),
	number: z.string(),
	subject: z.string(),
	shortSubject: z.string(),
	status: z.enum(['new', 'in_progress', 'awaiting_you', 'resolved']),
	priority: z.literal('normal'),
	lastMessage: z
		.object({ author: z.string(), role: z.string(), initials: z.string(), text: z.string(), ago: z.string(), unread: z.number() })
		.optional(),
	resolvedLabel: z.string().optional(),
});

export const portalTicketDetailSchema = portalTicketSummarySchema.extend({
	stage: z.number().describe('0 new, 1 assigned, 2 in progress, 4 resolved or closed'),
	agent: z.object({ name: z.string(), initials: z.string(), online: z.boolean(), replyLabel: z.string() }),
	messages: z.array(
		z.union([
			z
				.object({ kind: z.literal('message'), id: z.string(), from: z.literal('customer'), text: z.string(), time: z.string() })
				.describe('The original complaint'),
			z
				.object({ kind: z.literal('message'), id: z.string(), from: z.enum(['customer', 'agent']), author: z.string(), text: z.string(), time: z.string() })
				.describe('A thread message'),
			z.object({ kind: z.literal('event'), id: z.string(), text: z.string(), icon: z.literal('calendar') }).describe('The resolution'),
		]),
	),
	quickReplies: empty('Quick replies'),
	createdLabel: z.string(),
	device: z.object({ name: z.string(), serial: z.string() }).optional(),
	activity: z.array(z.object({ title: z.string(), description: z.string().optional(), dateLabel: z.string(), state: z.literal('done') })),
	canConfirm: z.boolean().describe('ERP extension: the fix can be confirmed with POST /tickets/:id/confirm'),
});

export const portalTicketCreatedSchema = z.object({ id: z.string(), number: z.string() });

export const portalTicketMessageSchema = z.object({
	id: z.string(),
	authorType: z.enum(['staff', 'customer']),
	authorName: z.string(),
	body: z.string(),
	createdAt: z.iso.datetime(),
});

export const portalHomeSchema = z.object({
	activeProject: portalProjectSummarySchema.extend({ index: z.number(), total: z.number() }).optional(),
	quotations: empty('Quotations (stage 2)'),
	openTickets: z.array(portalTicketSummarySchema).describe('Up to 3 open tickets'),
	activity: empty('Activity (stage 2)'),
	unreadNotifications: z.number(),
});

export const portalBadgesSchema = z.object({
	activeOrders: z.number(),
	quotationsAwaiting: z.number(),
	openTickets: z.number(),
	unreadNotifications: z.number(),
});

export const portalDeviceSchema = z.object({
	id: z.string(),
	name: z.string(),
	serialLabel: z.string(),
	site: z.string(),
	siteKey: z.string(),
	warrantyStatus: z.enum(['active', 'expiring', 'expired']),
	monthsLeft: z.number(),
	daysLeft: z.number(),
	progress: z.number().describe('Share of the warranty left, 0 to 1'),
});

export const portalWarrantySchema = z.object({
	productId: z.string(),
	certificate: z.string().describe('Warranty certificate code'),
	plan: z.string(),
	productName: z.string(),
	serial: z.string(),
	installedLabel: z.string(),
	monthsRemaining: z.number(),
	termMonths: z.number(),
	periodLabel: z.string(),
	coverage: z.array(z.object({ title: z.string(), detail: z.string(), covered: z.boolean() })),
	history: empty('Service history'),
	certificateFile: z.object({ id: z.string(), name: z.string(), meta: z.string(), kind: z.literal('file') }),
});
