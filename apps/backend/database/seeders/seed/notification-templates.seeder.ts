import { and, inArray, isNull } from 'drizzle-orm';
import pino from 'pino';
import { drizzleDB } from '../../../drizzle/db';
import {
	pushNotificationTemplates,
	type PushNotificationTemplateCode,
} from '../../../drizzle/schemas/notification.schema';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/**
 * The canonical notification templates (ERP-0047), one per `module.event`
 * code in `NOTIFICATION_TEMPLATE_CODES`.
 *
 * @remarks
 * Copy is **English** on purpose: the server copy is the fallback the worker
 * writes onto the row, while the client renders localized copy from
 * `templateCode` + `variables`. Adding a code means adding it to
 * `NOTIFICATION_TEMPLATE_CODES`, to this list, and to the client
 * `pushNotifications` locale namespace.
 *
 * `variables` is the contract a producer must satisfy — the worker renders
 * `{{name}}` placeholders and a missing value becomes an empty string, so a
 * declared variable the producer forgets is a visible gap, not a crash.
 */
export const NOTIFICATION_TEMPLATE_SEEDS: ReadonlyArray<{
	code: PushNotificationTemplateCode;
	name: string;
	subjectTemplate: string;
	bodyTemplate: string;
	variables: string[];
}> = [
	{
		code: 'org.member_added',
		name: 'Member added',
		subjectTemplate: 'You joined {{organizationName}}',
		bodyTemplate: 'You were added to {{organizationName}} as {{role}}.',
		variables: ['organizationName', 'role'],
	},
	{
		code: 'org.org_created',
		name: 'Organization created',
		subjectTemplate: '{{organizationName}} is ready',
		bodyTemplate: 'You created {{organizationName}}. Invite your team to get started.',
		variables: ['organizationName'],
	},
	{
		code: 'sales.invoice_issued',
		name: 'Invoice issued',
		subjectTemplate: 'Invoice {{invoiceNumber}} issued',
		bodyTemplate:
			'Invoice {{invoiceNumber}} for {{customerName}} was issued for {{amount}}.',
		variables: ['invoiceNumber', 'customerName', 'amount'],
	},
	{
		code: 'document.signature_requested',
		name: 'Signature requested',
		subjectTemplate: 'Signature requested: {{documentName}}',
		bodyTemplate:
			'{{requesterName}} requested your signature on {{documentName}}.',
		variables: ['requesterName', 'documentName'],
	},
	{
		code: 'document.signature_signed',
		name: 'Signature signed',
		subjectTemplate: 'Document signed: {{documentName}}',
		bodyTemplate: '{{signerName}} signed {{documentName}}.',
		variables: ['signerName', 'documentName'],
	},
	{
		code: 'document.signature_declined',
		name: 'Signature declined',
		subjectTemplate: 'Signature declined: {{documentName}}',
		bodyTemplate: '{{signerName}} declined to sign {{documentName}}.',
		variables: ['signerName', 'documentName'],
	},
	{
		code: 'hr.task_assigned',
		name: 'Task assigned',
		subjectTemplate: 'New task: {{title}}',
		bodyTemplate: 'You were given the task {{title}} due {{dueDate}}.',
		variables: ['title', 'dueDate'],
	},
	{
		code: 'hr.leave_decided',
		name: 'Leave decided',
		subjectTemplate: 'Your {{requestType}} request was {{decision}}',
		bodyTemplate: 'Your {{requestType}} request for {{period}} was {{decision}}.',
		variables: ['requestType', 'period', 'decision'],
	},
	{
		code: 'project.attendance_recorded',
		name: 'Project attendance recorded',
		subjectTemplate: 'Attendance recorded on {{projectName}}',
		bodyTemplate: '{{employeeName}} checked in on {{projectName}} at {{checkedAt}}.',
		variables: ['projectName', 'employeeName', 'checkedAt'],
	},
	{
		code: 'hr.payroll_draft_ready',
		name: 'Payroll draft ready',
		subjectTemplate: 'Payroll {{period}} is ready for approval',
		bodyTemplate: 'The payday run created {{records}} draft salary record(s) for {{period}}.',
		variables: ['period', 'records'],
	},
	{
		code: 'hr.payslip_ready',
		name: 'Payslip ready',
		subjectTemplate: 'Your payslip for {{period}} is ready',
		bodyTemplate: 'Your payslip for {{period}} can be downloaded from your account page.',
		variables: ['period'],
	},
	{
		// B-44 (LK-3): the evening reminder.
		code: 'hr.work_report_missing',
		name: 'Daily report missing',
		subjectTemplate: 'Daily report {{date}} not filled in yet',
		bodyTemplate: 'Your daily work report for {{date}} has not been filled in yet. Fill it in from the employee portal.',
		variables: ['date'],
	},
	{
		// ERP-0254: a deposit or withdrawal request from the investor portal.
		code: 'investor.request_submitted',
		name: 'Investor request submitted',
		subjectTemplate: 'New investor request {{code}}',
		bodyTemplate: '{{investorName}} submitted a {{kind}} request {{code}} of {{amount}}. Review it on the investor fund page.',
		variables: ['investorName', 'kind', 'code', 'amount'],
	},
	{
		// ERP-0254: the daily H-7 / H-0 installment reminder to the owner and finance.
		code: 'investor.installment_due',
		name: 'Investor loan installment due',
		subjectTemplate: 'Loan installment due {{dueDate}}',
		bodyTemplate: 'Installment {{sequence}} of loan {{agreementCode}} ({{investorName}}) of {{amount}} is due on {{dueDate}}.',
		variables: ['investorName', 'agreementCode', 'sequence', 'amount', 'dueDate'],
	},
	{
		// B-35: a project task given to someone (alur lengkap 7).
		code: 'project.task_assigned',
		name: 'Project task assigned',
		subjectTemplate: 'New task: {{title}}',
		bodyTemplate: 'You were given the task {{title}} on project {{projectCode}}, due {{dueDate}}.',
		variables: ['title', 'projectCode', 'dueDate'],
	},
	{
		// B-35: the morning reminder for project tasks due tomorrow.
		code: 'project.task_due',
		name: 'Project task due',
		subjectTemplate: 'Task due tomorrow: {{title}}',
		bodyTemplate: 'The task {{title}} on project {{projectCode}} is due on {{dueDate}}.',
		variables: ['title', 'projectCode', 'dueDate'],
	},
	{
		// ADR-0035 (Q11): the morning reminder for an employee task (no project) due tomorrow.
		code: 'task.due',
		name: 'Task due',
		subjectTemplate: 'Task due tomorrow: {{title}}',
		bodyTemplate: 'The task {{title}} is due on {{dueDate}}.',
		variables: ['title', 'dueDate'],
	},
	{
		// ADR-0034 (BE-6-1): lead, follow-up, licence, bill, ticket and approval notices
		// that used to go through n8n. The client words it per topic.
		code: 'automation.business_event',
		name: 'Business event notice',
		subjectTemplate: 'Update: {{reference}}',
		bodyTemplate: 'There is an update on {{reference}} ({{topic}}).',
		variables: ['topic', 'reference'],
	},
];

/**
 * Idempotent template seeder: inserts only the codes that have no live row.
 *
 * @remarks
 * Anchored on `code`, which carries a partial unique index over live rows, so
 * re-running is a no-op and an operator's edited copy is never overwritten.
 * Runs in every environment — these are reference rows, not demo content.
 */
export async function seedNotificationTemplates(): Promise<number> {
	const codes = NOTIFICATION_TEMPLATE_SEEDS.map((template) => template.code);
	const existing = await drizzleDB
		.select({ code: pushNotificationTemplates.code })
		.from(pushNotificationTemplates)
		.where(
			and(
				isNull(pushNotificationTemplates.deletedAt),
				inArray(pushNotificationTemplates.code, codes),
			),
		);
	const have = new Set(existing.map((row) => row.code));
	const missing = NOTIFICATION_TEMPLATE_SEEDS.filter(
		(template) => !have.has(template.code),
	);

	if (missing.length > 0) {
		const now = new Date();
		await drizzleDB.insert(pushNotificationTemplates).values(
			missing.map((template) => ({
				code: template.code,
				name: template.name,
				channel: 'in_app' as const,
				subjectTemplate: template.subjectTemplate,
				bodyTemplate: template.bodyTemplate,
				variables: template.variables,
				isActive: true,
				createdAt: now,
				updatedAt: now,
			})),
		);
	}

	logger.info(
		{ inserted: missing.length, total: codes.length },
		'Notification templates seeded',
	);
	return missing.length;
}
