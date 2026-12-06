import type { TLeadSelect } from '@drizzle/schemas/project.schema';

/** A lead overdue by more than this many days is also escalated to the sales manager. */
export const LEAD_FOLLOW_UP_ESCALATE_AFTER_DAYS = 3;

export type LeadFollowUpStage = 'due' | 'overdue';

export type TLeadOwnerContact = { userId: string; name: string | null; phone: string | null; email: string | null };

/**
 * The `lead.follow_up_due` event data published as a business event (ERP-0066): the lead, when
 * the follow-up was planned, how late it is, and its owner's contact so a consumer
 * can message that salesperson. `overdue` (more than 3 days late) also goes
 * to the sales manager.
 */
export function leadFollowUpEvent(
	lead: TLeadSelect,
	dueDate: string,
	daysOverdue: number,
	owner: TLeadOwnerContact | null,
): Record<string, unknown> {
	return {
		leadId: lead.id,
		reference: lead.reference,
		customerId: lead.customerId,
		status: lead.status,
		source: lead.source,
		needs: lead.needs,
		estimatedValue: lead.estimatedValue,
		nextFollowUpAt: lead.nextFollowUpAt?.toISOString() ?? null,
		dueDate,
		daysOverdue,
		stage: daysOverdue > LEAD_FOLLOW_UP_ESCALATE_AFTER_DAYS ? 'overdue' : 'due',
		owner,
	};
}
