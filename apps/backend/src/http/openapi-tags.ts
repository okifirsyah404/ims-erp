/**
 * The tags of the `/docs` document: one per business module, plus the
 * external entry points. `test/unit/openapi-coverage.test.ts` fails when a
 * route uses a tag that is not listed here, so a new module or a typo cannot
 * produce an undescribed or duplicate group in the API reference.
 */

/** One tag with the text shown above its operations. */
export type TApiTag = { name: string; description: string };

export const API_TAGS: readonly TApiTag[] = [
	// Selling and buying
	{ name: 'Sales', description: 'Quotations, sales orders, delivery notes, invoices, receipts and returns. Money is IDR minor units.' },
	{ name: 'Procurement', description: 'Purchase requests, purchase orders, goods receipts, purchase returns and purchase term templates.' },
	{ name: 'Payment', description: 'The single payment ledger (draft, submit, approve, execute), online checkouts of invoices and the payment gateway settings.' },
	{ name: 'Tax', description: 'Tax rates, working papers, corrections, withholdings, PPh 21 tables and the tax exports.' },
	{ name: 'Finance', description: 'The general ledger, periods, cash and bank, receivables, expenses, employee advances, fixed assets, project budgets and financial reports.' },
	// Stock and catalog
	{ name: 'Inventory', description: 'Stock balances and movements, valuation, serial units, adjustments, assets, tool sets, disposals and borrowing.' },
	{ name: 'Warehouse', description: 'Warehouses, storages, images, persons in charge and the links between warehouses and organizations.' },
	{ name: 'Product', description: 'Products, product categories, the web listing of products and the public catalog.' },
	{ name: 'Supplier', description: 'Supplier companies, their people and addresses.' },
	// Customers and work
	{ name: 'Customer', description: 'Customer people and companies, their addresses and the portal accounts staff manage for them.' },
	{ name: 'Projects', description: 'Projects, stages, evidence, costs, handover documents (BAST), warranties, leads, licenses and the field-employee project portal.' },
	{ name: 'Task', description: 'Every task: employee tasks outside projects and project checklist tasks, their assignment and status, and the employee portal task routes (ADR-0035).' },
	{ name: 'Ticket', description: 'After-sales service tickets: assignment, work, resolution and confirmed close.' },
	// People
	{ name: 'Human Resource', description: 'Employees, employment documents, attendance, schedules, leave, work reports, salaries, payslips, payroll settings, freelance pay and the employee portal.' },
	{ name: 'Users', description: 'User accounts, the signed-in user’s own profile, user administration and invitations.' },
	{ name: 'Organization', description: 'Organizations, their members and member roles, and organization invitations.' },
	{ name: 'Company', description: 'The company profile, settings and letterheads used on printed documents.' },
	// Platform
	{ name: 'Document', description: 'The document registry, templates, files, public share links, signature requests and employee documents.' },
	{ name: 'Notification', description: 'The signed-in user’s own notification inbox.' },
	{ name: 'Audit', description: 'The audit trail: who did what and when, with the actor, IP address and user agent. Owner only (`audit_log:read`).' },
	{ name: 'Automation', description: 'The outbox of business events.' },
	{ name: 'Location', description: 'The Indonesian administrative tree (province, regency, district, village). Public reference data.' },
	{ name: 'Code Numbering', description: 'Document number patterns and reset policies of each module. Every module mounts the same three routes under its own prefix.' },
	{ name: 'Investor', description: 'Investors, agreements, funds, installments, profit sharing, project-fund settlements and yearly reports (staff side).' },
	// External entry points, each with its own credential
	{ name: 'Investor portal', description: 'The investor’s own portal (`/investors/portal/v1`): profile, funds, requests, profit shares and reports. An active investor account only; no organization header.' },
	{
		name: 'License API',
		description:
			'For the company’s own applications (M03). Server to server or an app backend only: the API key (`elk_…`) must never ship in a browser bundle or a mobile app. A key belongs to one application and sees only its license keys (another application’s key answers like an unknown one). 120 calls per minute per API key (429 above). Every call is written to the license log. Dates are `YYYY-MM-DD` on the Asia/Jakarta clock; timestamps are ISO 8601.',
	},
	{ name: 'Public Website', description: 'The company website’s server: form submissions become leads, and the catalog it shows. Money is whole rupiah.' },
	{ name: 'Webhook', description: 'Payment providers. Each call is verified with the provider’s signature or token; a replay has no second effect.' },
	{ name: 'Customer portal', description: 'The customer portal’s server, on behalf of a signed-in customer (session cookie from the portal sign-in, ADR-0027).' },
	{ name: 'Better Auth', description: 'Sign-in, sessions, passkeys and API keys, served by Better Auth under `/auth/api`. Its own request and response shapes, not the envelope.' },
];

/** The reference sidebar groups (`x-tagGroups`, read by the API reference UI). */
export const API_TAG_GROUPS: readonly { name: string; tags: readonly string[] }[] = [
	{ name: 'Selling and buying', tags: ['Sales', 'Procurement', 'Payment', 'Tax', 'Finance'] },
	{ name: 'Stock and catalog', tags: ['Inventory', 'Warehouse', 'Product', 'Supplier'] },
	{ name: 'Customers and work', tags: ['Customer', 'Projects', 'Task', 'Ticket'] },
	{ name: 'People and organization', tags: ['Human Resource', 'Users', 'Organization', 'Company'] },
	{ name: 'Platform', tags: ['Document', 'Notification', 'Audit', 'Automation', 'Location', 'Code Numbering', 'Investor'] },
	{ name: 'External entry points', tags: ['Investor portal', 'License API', 'Public Website', 'Webhook', 'Customer portal', 'Better Auth'] },
];
