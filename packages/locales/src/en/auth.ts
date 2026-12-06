/** Login, forgot-password and reset-password flows. */
const auth = {
	'login.title': 'Welcome back',
	'login.subtitle': 'Login to your {{app}} account',
	'login.identifier': 'Username or email',
	'login.identifierPlaceholder': 'Username or work email, e.g. budi.santoso',
	// U-11: investors sign in with a personal email, not a work one.
	'login.identifierPlaceholderInvestor': 'Username or email, e.g. budi@gmail.com',
	'login.passwordPlaceholder': 'Your password',
	'login.showPassword': 'Show password',
	'login.hidePassword': 'Hide password',
	// U-11 (E1): per-app identity on the sign-in pages and links between apps.
	'login.otherApps': 'Wrong app? Sign in to:',
	'brand.admin.name': 'ERP Admin',
	'brand.admin.audience': 'For office staff: sales, purchasing, warehouse, finance and HR.',
	'brand.employee.name': 'Employee Portal',
	'brand.employee.audience': 'For technicians and field staff: attendance, tasks, work reports, leave and payslips.',
	'brand.investor.name': 'Investor Portal',
	'brand.investor.audience': 'For investors: capital, profit sharing, reports and fund requests.',
	// Still used by the forgot-password form (email-only flow).
	'login.email': 'Email',
	'login.emailPlaceholder': 'm@example.com',
	'login.password': 'Password',
	'login.forgotPassword': 'Forgot your password?',
	'login.submit': 'Login',
	'login.submitting': 'Signing in…',
	'login.invalidCredentials': 'Invalid email/username or password',
	'login.accountDeactivated': 'This account has been deactivated. Contact the owner.',
	'login.invitationPending':
		'This account is not set up yet. Open the invitation link sent to your email to finish it.',
	'login.noAccess': 'This account has no access to the ERP. Contact an administrator.',
	'login.banned': 'This account has been blocked. Contact an administrator.',
	'login.tooManyAttempts': 'Too many sign-in attempts. Wait a few minutes, then try again.',

	// B-51 (B51-7): technicians and freelancers with an employee record.
	'employeePortal.title': 'Use the employee portal',
	'employeePortal.body':
		'Your work (attendance, tasks, site check-in, work reports) is in the employee portal. Sign in there with the same account.',
	'employeePortal.open': 'Open the employee portal',
	'employeePortal.signOut': 'Sign out',

	'forgot.title': 'Forgot your password?',
	'forgot.subtitle': "Enter your email and we'll send you a reset link",
	'forgot.sent': 'If an account exists for that email, a password reset link has been sent. Check your inbox.',
	'forgot.submit': 'Send reset link',
	'forgot.submitting': 'Sending…',
	'forgot.backToLogin': 'Back to login',

	'reset.title': 'Reset your password',
	'reset.subtitle': 'Choose a new password for your account',
	'reset.newPassword': 'New password',
	'reset.confirmPassword': 'Confirm password',
	'reset.passwordHint': 'At least 8 characters.',
	'reset.submit': 'Reset password',
	'reset.submitting': 'Resetting…',
	'reset.requestNewLink': 'Request a new reset link',
	'reset.mismatch': 'Passwords do not match',
	'reset.invalidLink': 'Invalid or expired reset link',
} as const;

export default auth;
