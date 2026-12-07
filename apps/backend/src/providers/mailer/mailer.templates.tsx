import {
	DEFAULT_LANGUAGE,
	en,
	id,
	type LanguageCode,
} from '@ims-erp/locales';
import {
	AppInvitationEmail,
	CodeEmail,
	CredentialsEmail,
	NoticeEmail,
	OrganizationInvitationEmail,
	ResetPasswordEmail,
	renderEmail,
	VerificationEmail,
} from '@ims-erp/react-email';
import { createInstance } from 'i18next';
import { container } from 'tsyringe';
import { appConfig } from '@config/providers/config';
import { EXPORTED_COMPANY_SERVICE_TOKEN } from '@app/company';
import type { MailPayload } from './mailer.transport';

/**
 * Email templates rendered with `@ims-erp/react-email`.
 *
 * This module owns i18n: a standalone i18next instance is built here (Better
 * Auth hooks run outside the Elysia request lifecycle — no request-scoped
 * `t`), translations are interpolated into final strings, and passed as
 * props to the layout components which know nothing about i18n.
 *
 * Language is a parameter defaulting to {@link DEFAULT_LANGUAGE}; pass the
 * user's locale once it is stored on the user record.
 */

const appNameFallback = () => appConfig.app.name ?? 'ERP';

/** The company display name (`tradingName ?? legalName`), or the env fallback. */
async function appName(): Promise<string> {
	try {
		const company = container.resolve(EXPORTED_COMPANY_SERVICE_TOKEN);
		return (await company.getDisplayName()) ?? appNameFallback();
	} catch {
		// Better Auth hooks can run before the container is populated (tests,
		// standalone scripts); the env name keeps emails working.
		return appNameFallback();
	}
}

type EmailKey = keyof typeof en.email & string;

function t(
	language: LanguageCode,
	key: `email:${EmailKey}`,
	options?: Record<string, unknown>,
): string {
	const instance = createInstance();
	instance.init({
		lng: language,
		fallbackLng: DEFAULT_LANGUAGE,
		supportedLngs: ['en', 'id'],
		keySeparator: false,
		nsSeparator: ':',
		interpolation: { escapeValue: false },
		resources: { en, id } as never,
	});
	return instance.t(key, options ?? {}) as string;
}

type TemplateInput = {
	name?: string | null;
	url: string;
	language?: LanguageCode;
};

/** Verification-email subject + HTML/plain-text body. */
export async function renderVerificationEmail({
	name,
	url,
	language = DEFAULT_LANGUAGE,
}: TemplateInput): Promise<Omit<MailPayload, 'to'>> {
	const app = await appName();
	const texts = {
		greeting: t(language, 'email:verification.greeting', {
			name: name ?? '',
		}),
		body: t(language, 'email:verification.body', { app }),
		action: t(language, 'email:verification.action'),
		fallback: t(language, 'email:verification.fallback'),
		footer: t(language, 'email:footer.noReply', { app }),
	};
	const { html, text } = await renderEmail(
		<VerificationEmail url={url} texts={texts} />,
	);
	return { subject: t(language, 'email:verification.subject'), html, text };
}

/** Password-reset-email subject + HTML/plain-text body. */
export async function renderResetPasswordEmail({
	name,
	url,
	language = DEFAULT_LANGUAGE,
}: TemplateInput): Promise<Omit<MailPayload, 'to'>> {
	const app = await appName();
	const texts = {
		greeting: t(language, 'email:resetPassword.greeting', {
			name: name ?? '',
		}),
		body: t(language, 'email:resetPassword.body', { app }),
		action: t(language, 'email:resetPassword.action'),
		fallback: t(language, 'email:resetPassword.fallback'),
		footer: t(language, 'email:footer.noReply', { app }),
	};
	const { html, text } = await renderEmail(
		<ResetPasswordEmail url={url} texts={texts} />,
	);
	return { subject: t(language, 'email:resetPassword.subject'), html, text };
}

/** App-invitation-email subject + HTML/plain-text body (`type: 'app'`). */
export async function renderAppInvitationEmail({
	name,
	url,
	language = DEFAULT_LANGUAGE,
}: TemplateInput): Promise<Omit<MailPayload, 'to'>> {
	const app = await appName();
	const texts = {
		greeting: t(language, 'email:appInvitation.greeting', {
			name: name ?? '',
		}),
		body: t(language, 'email:appInvitation.body', { app }),
		action: t(language, 'email:appInvitation.action'),
		fallback: t(language, 'email:appInvitation.fallback'),
		footer: t(language, 'email:footer.noReply', { app }),
	};
	const { html, text } = await renderEmail(
		<AppInvitationEmail url={url} texts={texts} />,
	);
	return {
		subject: t(language, 'email:appInvitation.subject', { app }),
		html,
		text,
	};
}

/**
 * Customer-portal invitation (ERP-0022): the link sets the first password on
 * the portal's `/reset-password` page. Reuses the app-invitation layout.
 */
export async function renderPortalInvitationEmail({
	name,
	url,
	language = DEFAULT_LANGUAGE,
}: TemplateInput): Promise<Omit<MailPayload, 'to'>> {
	const app = await appName();
	const texts = {
		greeting: t(language, 'email:portalInvitation.greeting', { name: name ?? '' }),
		body: t(language, 'email:portalInvitation.body', { app }),
		action: t(language, 'email:portalInvitation.action'),
		fallback: t(language, 'email:portalInvitation.fallback'),
		footer: t(language, 'email:footer.noReply', { app }),
	};
	const { html, text } = await renderEmail(<AppInvitationEmail url={url} texts={texts} />);
	return { subject: t(language, 'email:portalInvitation.subject', { app }), html, text };
}

/** Customer-portal sign-up code (ERP-0022, owner decision D1). */
export async function renderPortalSignupCodeEmail({
	name,
	code,
	language = DEFAULT_LANGUAGE,
}: {
	name: string;
	code: string;
	language?: LanguageCode;
}): Promise<Omit<MailPayload, 'to'>> {
	const app = await appName();
	const texts = {
		greeting: t(language, 'email:portalSignupCode.greeting', { name }),
		body: t(language, 'email:portalSignupCode.body', { app }),
		expiry: t(language, 'email:portalSignupCode.expiry'),
		footer: t(language, 'email:footer.noReply', { app }),
	};
	const { html, text } = await renderEmail(<CodeEmail code={code} texts={texts} />);
	return { subject: t(language, 'email:portalSignupCode.subject', { app, code }), html, text };
}

/**
 * Customer account credentials (ERP-0114): the username and default password
 * of an account staff created; `url` is the portal sign-in page when known.
 */
export async function renderCustomerCredentialsEmail({
	name,
	username,
	password,
	url,
	language = DEFAULT_LANGUAGE,
}: {
	name: string;
	username: string;
	password: string;
	url?: string | null;
	language?: LanguageCode;
}): Promise<Omit<MailPayload, 'to'>> {
	const app = await appName();
	const texts = {
		greeting: t(language, 'email:customerCredentials.greeting', { name }),
		body: t(language, 'email:customerCredentials.body', { app }),
		usernameLabel: t(language, 'email:customerCredentials.username'),
		passwordLabel: t(language, 'email:customerCredentials.password'),
		changeNotice: t(language, 'email:customerCredentials.changeNotice'),
		action: t(language, 'email:customerCredentials.action'),
		footer: t(language, 'email:footer.noReply', { app }),
	};
	const { html, text } = await renderEmail(
		<CredentialsEmail username={username} password={password} url={url ?? null} texts={texts} />,
	);
	return { subject: t(language, 'email:customerCredentials.subject', { app }), html, text };
}

/**
 * Investor-portal invitation (ERP-0254, `type: 'investor'`): the link opens
 * the investor portal's claim page. Reuses the organization-invitation layout
 * (intro + expiry + button).
 */
export async function renderInvestorInvitationEmail({
	name,
	url,
	expiresAt,
	language = DEFAULT_LANGUAGE,
}: TemplateInput & { expiresAt: string }): Promise<Omit<MailPayload, 'to'>> {
	const app = await appName();
	const intro = t(language, 'email:investorInvitation.body', { app });
	const expires = t(language, 'email:investorInvitation.expires', { expiresAt });
	const texts = {
		greeting: t(language, 'email:investorInvitation.greeting', { name: name ?? '' }),
		body: intro,
		action: t(language, 'email:investorInvitation.action'),
		fallback: t(language, 'email:investorInvitation.fallback'),
		footer: t(language, 'email:footer.noReply', { app }),
	};
	const { html, text } = await renderEmail(
		<OrganizationInvitationEmail intro={intro} expires={expires} url={url} texts={texts} />,
	);
	return { subject: t(language, 'email:investorInvitation.subject', { app }), html, text };
}

/** The investor fund decisions an email is sent for (ERP-0254, decision 16). */
export type TInvestorFundDecision = 'received' | 'rejected' | 'approved' | 'paid';

/**
 * One email to the investor per decision on a deposit or withdrawal; the
 * button opens the investor portal.
 */
export async function renderInvestorFundDecisionEmail({
	name,
	url,
	decision,
	code,
	amount,
	date,
	reason,
	language = DEFAULT_LANGUAGE,
}: TemplateInput & {
	decision: TInvestorFundDecision;
	code: string;
	/** Already formatted, e.g. `Rp 100.000.000`. */
	amount: string;
	date: string;
	reason?: string | null;
}): Promise<Omit<MailPayload, 'to'>> {
	const app = await appName();
	const values = { code, amount, date, reason: reason ?? '-' };
	const subjects = {
		received: t(language, 'email:investorFund.subject.received', values),
		rejected: t(language, 'email:investorFund.subject.rejected', values),
		approved: t(language, 'email:investorFund.subject.approved', values),
		paid: t(language, 'email:investorFund.subject.paid', values),
	} satisfies Record<TInvestorFundDecision, string>;
	const bodies = {
		received: t(language, 'email:investorFund.body.received', values),
		rejected: t(language, 'email:investorFund.body.rejected', values),
		approved: t(language, 'email:investorFund.body.approved', values),
		paid: t(language, 'email:investorFund.body.paid', values),
	} satisfies Record<TInvestorFundDecision, string>;
	const texts = {
		greeting: t(language, 'email:investorFund.greeting', { name: name ?? '' }),
		body: bodies[decision],
		action: t(language, 'email:investorFund.action'),
		fallback: t(language, 'email:investorFund.fallback'),
		footer: t(language, 'email:footer.noReply', { app }),
	};
	const { html, text } = await renderEmail(<AppInvitationEmail url={url} texts={texts} />);
	return { subject: subjects[decision], html, text };
}

/** Organization-invitation input; superset of the base template input. */
export type OrganizationInvitationTemplateInput = TemplateInput & {
	organizationName: string;
	roleName: string;
	/** Pre-formatted expiry (e.g. via luxon in the caller). */
	expiresAt: string;
};

/** Organization-invitation-email subject + HTML/plain-text body (`type: 'org'`). */
export async function renderOrganizationInvitationEmail({
	name,
	url,
	language = DEFAULT_LANGUAGE,
	organizationName,
	roleName,
	expiresAt,
}: OrganizationInvitationTemplateInput): Promise<Omit<MailPayload, 'to'>> {
	const app = await appName();
	const intro = t(language, 'email:organizationInvitation.intro', {
		organization: organizationName,
		role: roleName,
		app,
	});
	const expires = t(language, 'email:organizationInvitation.expires', {
		expiresAt,
	});
	const texts = {
		greeting: t(language, 'email:organizationInvitation.greeting', {
			name: name ?? '',
		}),
		body: intro,
		action: t(language, 'email:organizationInvitation.action'),
		fallback: t(language, 'email:organizationInvitation.fallback'),
		footer: t(language, 'email:footer.noReply', { app }),
	};
	const { html, text } = await renderEmail(
		<OrganizationInvitationEmail
			intro={intro}
			expires={expires}
			url={url}
			texts={texts}
		/>,
	);
	return {
		subject: t(language, 'email:organizationInvitation.subject', {
			organization: organizationName,
		}),
		html,
		text,
	};
}

/** Staff topics of the ERP's own notices (ADR-0034, BE-6-1); keys under `email:notice.staff.*`. */
export type TStaffNoticeKey =
	| 'leadCreated'
	| 'leadFollowUpDue'
	| 'quotationFollowUpDue'
	| 'licenseDue'
	| 'supplierBillDue'
	| 'serviceTicketUpdated'
	| 'quotationSubmitted';

/** Reminder or approval request to a staff member (BE-6-1). */
export async function renderStaffNoticeEmail({
	name,
	notice,
	reference,
	language = DEFAULT_LANGUAGE,
}: {
	name: string;
	notice: TStaffNoticeKey;
	reference: string;
	language?: LanguageCode;
}): Promise<Omit<MailPayload, 'to'>> {
	const app = await appName();
	const texts = {
		greeting: t(language, 'email:notice.staff.greeting', { name }),
		lines: [t(language, `email:notice.staff.${notice}.line`, { reference })],
		footer: t(language, 'email:footer.noReply', { app }),
	};
	const { html, text } = await renderEmail(<NoticeEmail texts={texts} />);
	return { subject: t(language, `email:notice.staff.${notice}.subject`, { reference }), html, text };
}

/** The ERP's own customer email for a topic (BE-6-1); sent only when its switch is on. */
export async function renderCustomerNoticeEmail(
	input: { name: string; language?: LanguageCode } & (
		| { notice: 'quotationSent'; code: string; title: string; total: string; url: string | null }
		| { notice: 'invoiceIssued'; code: string; total: string; dueDate: string }
		| { notice: 'receiptRecorded'; code: string; amount: string; invoiceCode: string; outstanding: string }
	),
): Promise<Omit<MailPayload, 'to'>> {
	const language = input.language ?? DEFAULT_LANGUAGE;
	const app = await appName();
	const greeting = t(language, 'email:notice.customer.greeting', { name: input.name });
	const footer = t(language, 'email:footer.noReply', { app });
	if (input.notice === 'quotationSent') {
		const texts = {
			greeting,
			lines: [t(language, 'email:notice.customer.quotationSent.line', { code: input.code, title: input.title, total: input.total })],
			action: t(language, 'email:notice.customer.quotationSent.action'),
			fallback: t(language, 'email:notice.fallback'),
			footer,
		};
		const { html, text } = await renderEmail(<NoticeEmail url={input.url} texts={texts} />);
		return { subject: t(language, 'email:notice.customer.quotationSent.subject', { code: input.code, app }), html, text };
	}
	if (input.notice === 'invoiceIssued') {
		const texts = { greeting, lines: [t(language, 'email:notice.customer.invoiceIssued.line', { code: input.code, total: input.total, dueDate: input.dueDate })], footer };
		const { html, text } = await renderEmail(<NoticeEmail texts={texts} />);
		return { subject: t(language, 'email:notice.customer.invoiceIssued.subject', { code: input.code, app }), html, text };
	}
	const texts = {
		greeting,
		lines: [t(language, 'email:notice.customer.receiptRecorded.line', { code: input.code, amount: input.amount, invoiceCode: input.invoiceCode, outstanding: input.outstanding })],
		footer,
	};
	const { html, text } = await renderEmail(<NoticeEmail texts={texts} />);
	return { subject: t(language, 'email:notice.customer.receiptRecorded.subject', { code: input.code }), html, text };
}
