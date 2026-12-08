/** In-app notification bell and template copy (ERP-0047). */
const notifications = {
	'title': 'Notifications',
	'unreadLabel': 'Notifications, {{count}} unread',
	'markAllRead': 'Mark all as read',
	'empty': 'No notifications yet',
	'loadFailed': 'Could not load notifications',
	'offline': 'Live updates unavailable',

	// Rendered from `templateCode` + `variables`; the server's stored English
	// copy is only the fallback for a code this bundle does not know. Key names
	// are camelCase, not the code's snake_case: i18next's typed keys treat `_`
	// as a plural suffix and would reject `template.org.member_added.title`.
	'template.org.memberAdded.title': 'You joined {{organizationName}}',
	'template.org.memberAdded.body':
		'You were added to {{organizationName}} as {{role}}.',
	'template.org.orgCreated.title': '{{organizationName}} is ready',
	'template.org.orgCreated.body':
		'You created {{organizationName}}. Invite your team to get started.',
	'template.sales.invoiceIssued.title': 'Invoice {{invoiceNumber}} issued',
	'template.sales.invoiceIssued.body':
		'Invoice {{invoiceNumber}} for {{customerName}} was issued for {{amount}}.',
	'template.document.signatureRequested.title':
		'Signature requested: {{documentName}}',
	'template.document.signatureRequested.body':
		'{{requesterName}} requested your signature on {{documentName}}.',
	'template.document.signatureSigned.title': 'Document signed: {{documentName}}',
	'template.document.signatureSigned.body': '{{signerName}} signed {{documentName}}.',
	'template.document.signatureDeclined.title':
		'Signature declined: {{documentName}}',
	'template.document.signatureDeclined.body':
		'{{signerName}} declined to sign {{documentName}}.',
	'template.hr.taskAssigned.title': 'New task: {{title}}',
	'template.hr.taskAssigned.body':
		'You were given the task {{title}} due {{dueDate}}.',
	'template.hr.leaveDecided.title':
		'Your {{requestType}} request was {{decision}}',
	'template.hr.leaveDecided.body':
		'Your {{requestType}} request for {{period}} was {{decision}}.',
	'template.project.attendanceRecorded.title':
		'Attendance recorded on {{projectName}}',
	'template.project.attendanceRecorded.body':
		'{{employeeName}} checked in on {{projectName}} at {{checkedAt}}.',
	'template.hr.payrollDraftReady.title': 'Payroll {{period}} is ready for approval',
	'template.hr.payrollDraftReady.body': 'The payday run created {{records}} draft salary record(s) for {{period}}.',
	'template.hr.payslipReady.title': 'Your payslip for {{period}} is ready',
	'template.hr.payslipReady.body': 'Your payslip for {{period}} can be downloaded from your account page.',
	'template.hr.workReportMissing.title': 'Daily report {{date}} not filled in yet',
	'template.project.taskAssigned.title': 'New task: {{title}}',
	'template.project.taskAssigned.body': 'You were given the task {{title}} on project {{projectCode}}, due {{dueDate}}. Open it from Projects.',
	'template.project.taskDue.title': 'Task due tomorrow: {{title}}',
	'template.project.taskDue.body': 'The task {{title}} on project {{projectCode}} is due on {{dueDate}}.',
	'template.task.due.title': 'Task due tomorrow: {{title}}',
	'template.task.due.body': 'The task {{title}} is due on {{dueDate}}.',
	'template.automation.businessEvent.leadCreated.title': 'New lead {{reference}}',
	'template.automation.businessEvent.leadCreated.body': 'A new lead {{reference}} was recorded for you.',
	'template.automation.businessEvent.leadFollowUpDue.title': 'Follow up lead {{reference}}',
	'template.automation.businessEvent.leadFollowUpDue.body': 'The follow-up of lead {{reference}} is due.',
	'template.automation.businessEvent.quotationFollowUpDue.title': 'Follow up quotation {{reference}}',
	'template.automation.businessEvent.quotationFollowUpDue.body': 'It is time to follow up quotation {{reference}} with the customer.',
	'template.automation.businessEvent.licenseDue.title': 'Licence {{reference}} ends soon',
	'template.automation.businessEvent.licenseDue.body': 'Licence contract {{reference}} is ending or has ended; arrange the renewal.',
	'template.automation.businessEvent.supplierBillDue.title': 'Supplier bill {{reference}} is due',
	'template.automation.businessEvent.supplierBillDue.body': 'Supplier bill {{reference}} is due soon or overdue.',
	'template.automation.businessEvent.serviceTicketUpdated.title': 'Ticket {{reference}} updated',
	'template.automation.businessEvent.serviceTicketUpdated.body': 'Service ticket {{reference}} you handle was updated.',
	'template.automation.businessEvent.quotationSubmitted.title': 'Quotation {{reference}} awaits approval',
	'template.automation.businessEvent.quotationSubmitted.body': 'Quotation {{reference}} was submitted and waits for your approval.',
	'template.hr.workReportMissing.body': 'Your daily work report for {{date}} has not been filled in yet. Fill it in from the Daily report page.',
	'template.investor.requestSubmitted.title': 'New investor request {{code}}',
	'template.investor.requestSubmitted.bodyIn': '{{investorName}} asks to add capital {{code}} of {{amount}}. Check the transfer and decide.',
	'template.investor.requestSubmitted.bodyOut': '{{investorName}} asks to withdraw capital {{code}} of {{amount}}. Approve or reject it.',
	'template.investor.installmentDue.title': 'Loan installment due {{dueDate}}',
	'template.investor.installmentDue.body':
		'Installment {{sequence}} of loan {{agreementCode}} ({{investorName}}) of {{amount}} is due on {{dueDate}}.',
} as const;

export default notifications;
