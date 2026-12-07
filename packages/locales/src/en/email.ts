/** Transactional emails (verification, password reset) sent by the backend. */
const email = {
	'verification.subject': 'Verify your email address',
	'verification.greeting': 'Hi {{name}},',
	'verification.body':
		'Welcome to {{app}}. Please confirm your email address by clicking the button below. The link expires when your verification request does.',
	'verification.action': 'Verify email',
	'verification.fallback':
		'If the button does not work, copy and paste this link into your browser:',

	'resetPassword.subject': 'Reset your password',
	'resetPassword.greeting': 'Hi {{name}},',
	'resetPassword.body':
		'We received a request to reset the password for your {{app}} account. Click the button below to choose a new password. If you did not request this, you can safely ignore this email.',
	'resetPassword.action': 'Reset password',
	'resetPassword.fallback':
		'If the button does not work, copy and paste this link into your browser:',

	// App invitation (invitation.type = 'app'): invite to create an account
	// on the application itself — no organization context.
	'appInvitation.subject': "You're invited to create your {{app}} account",
	'appInvitation.greeting': 'Hi {{name}},',
	'appInvitation.body':
		'You have been invited to create your account on {{app}}. Accept the invitation to set up your account and get started.',
	'appInvitation.action': 'Create account',
	'appInvitation.fallback':
		'If the button does not work, copy and paste this link into your browser:',

	// Customer portal invitation (ERP-0022): the link sets the first password
	// on the customer portal.
	'portalInvitation.subject': 'Your {{app}} customer portal account',
	'portalInvitation.greeting': 'Hi {{name}},',
	'portalInvitation.body':
		'An account has been created for you on the {{app}} customer portal, where you can follow your projects, warranties and service tickets. Set your password to sign in. The link expires in 3 days.',
	'portalInvitation.action': 'Set password',
	'portalInvitation.fallback':
		'If the button does not work, copy and paste this link into your browser:',

	// Customer portal sign-up code (ERP-0022): verifies the email of an
	// individual who signed up.
	'portalSignupCode.subject': '{{code}} is your {{app}} portal code',
	'portalSignupCode.greeting': 'Hi {{name}},',
	'portalSignupCode.body': 'Use this code to finish creating your {{app}} customer portal account.',
	'portalSignupCode.expiry': 'The code expires in 10 minutes. If you did not sign up, ignore this email.',

	// Customer account credentials (ERP-0114): staff created the account with
	// a default password that must be changed at the first sign-in.
	'customerCredentials.subject': 'Your {{app}} customer account',
	'customerCredentials.greeting': 'Hi {{name}},',
	'customerCredentials.body': 'A {{app}} customer account has been created for you. Sign in to the customer portal with the details below.',
	'customerCredentials.username': 'Username',
	'customerCredentials.password': 'Password',
	'customerCredentials.changeNotice': 'For your security, you will be asked to change this password the first time you sign in.',
	'customerCredentials.action': 'Sign in',

	// Organization invitation (invitation.type = 'org'): invite to join a
	// specific organization with a role.
	'organizationInvitation.subject': 'You are invited to join {{organization}}',
	'organizationInvitation.greeting': 'Hi {{name}},',
	'organizationInvitation.intro':
		'You have been invited to join {{organization}} on {{app}} as {{role}}. Accept the invitation to create your account and start collaborating.',
	'organizationInvitation.expires': 'This invitation expires on {{expiresAt}}.',
	'organizationInvitation.action': 'Accept invitation',
	'organizationInvitation.fallback':
		'If the button does not work, copy and paste this link into your browser:',

	// Investor portal invitation (invitation.type = 'investor', ERP-0254): the
	// link opens the investor portal, where the investor sets a username,
	// password and phone.
	'investorInvitation.subject': 'Your {{app}} investor portal invitation',
	'investorInvitation.greeting': 'Hi {{name}},',
	'investorInvitation.body':
		'You have been invited to the {{app}} investor portal, where you can follow your capital, loans, project funds and profit sharing. Accept the invitation to choose your username and password.',
	'investorInvitation.expires': 'This invitation expires on {{expiresAt}}.',
	'investorInvitation.action': 'Accept invitation',
	'investorInvitation.fallback':
		'If the button does not work, copy and paste this link into your browser:',

	// Investor fund decisions (ERP-0254, decision 16): one email per decision.
	'investorFund.subject.received': 'Your deposit {{code}} was received',
	'investorFund.subject.rejected': 'Your request {{code}} was rejected',
	'investorFund.subject.approved': 'Your withdrawal {{code}} was approved',
	'investorFund.subject.paid': 'Your withdrawal {{code}} was paid',
	'investorFund.greeting': 'Hi {{name}},',
	'investorFund.body.received': 'We received your deposit {{code}} of {{amount}}. It counts in your capital from {{date}}.',
	'investorFund.body.rejected': 'Your request {{code}} of {{amount}} was rejected. Reason: {{reason}}',
	'investorFund.body.approved':
		'Your withdrawal {{code}} of {{amount}} was approved. Finance will transfer it to your bank account.',
	'investorFund.body.paid': 'Your withdrawal {{code}} of {{amount}} was transferred on {{date}}.',
	'investorFund.action': 'Open investor portal',
	'investorFund.fallback': 'If the button does not work, copy and paste this link into your browser:',

	'footer.noReply':
		'This is an automated message from {{app}}; replies to this address are not monitored.',
	'notice.staff.greeting': 'Hi {{name}},',
	'notice.customer.greeting': 'Dear {{name}},',
	'notice.fallback': 'If the button does not work, copy and paste this link into your browser:',
	'notice.customer.quotationSent.subject': 'Quotation {{code}} from {{app}}',
	'notice.customer.quotationSent.line': 'Our quotation {{code}} ({{title}}) is ready. Total: {{total}}.',
	'notice.customer.quotationSent.action': 'Open the quotation',
	'notice.customer.invoiceIssued.subject': 'Invoice {{code}} from {{app}}',
	'notice.customer.invoiceIssued.line': 'Invoice {{code}} of {{total}} has been issued and is due on {{dueDate}}.',
	'notice.customer.receiptRecorded.subject': 'Payment received: {{code}}',
	'notice.customer.receiptRecorded.line': 'Thank you, we received your payment {{code}} of {{amount}} for invoice {{invoiceCode}}. Outstanding: {{outstanding}}.',
	'notice.staff.leadCreated.subject': 'New lead {{reference}}',
	'notice.staff.leadCreated.line': 'A new lead {{reference}} was recorded for you.',
	'notice.staff.leadFollowUpDue.subject': 'Follow up lead {{reference}}',
	'notice.staff.leadFollowUpDue.line': 'The follow-up of lead {{reference}} is due.',
	'notice.staff.quotationFollowUpDue.subject': 'Follow up quotation {{reference}}',
	'notice.staff.quotationFollowUpDue.line': 'It is time to follow up quotation {{reference}} with the customer.',
	'notice.staff.licenseDue.subject': 'Licence {{reference}} ends soon',
	'notice.staff.licenseDue.line': 'Licence contract {{reference}} is ending or has ended; arrange the renewal.',
	'notice.staff.supplierBillDue.subject': 'Supplier bill {{reference}} is due',
	'notice.staff.supplierBillDue.line': 'Supplier bill {{reference}} is due soon or overdue.',
	'notice.staff.serviceTicketUpdated.subject': 'Ticket {{reference}} updated',
	'notice.staff.serviceTicketUpdated.line': 'Service ticket {{reference}} you handle was updated.',
	'notice.staff.quotationSubmitted.subject': 'Quotation {{reference}} awaits approval',
	'notice.staff.quotationSubmitted.line': 'Quotation {{reference}} was submitted and waits for your approval.',
} as const;

export default email;
