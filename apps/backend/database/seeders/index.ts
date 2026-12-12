import 'reflect-metadata';
import { DateTime, Duration } from 'luxon';
import pino from 'pino';
import { and, eq } from 'drizzle-orm';
import { closeDB, drizzleDB } from '../../drizzle/db';
import { organizations } from '../../drizzle/schemas/auth.schema';
import { village } from '../../drizzle/schemas/location.schema';
import { isProductionEnv } from '../../config/providers/env';
import { seedLocations } from './seed/location.seeder';
import { seedAuth } from './seed/auth.seeder';
import { seedProduct, seedProductUnits } from './seed/product.seeder';
import { seedWarehouse } from './seed/warehouse.seeder';
import { seedWebsiteCatalogDemo } from './seed/website-catalog-demo.seeder';
import { seedInventory, seedUnitOpenings } from './seed/inventory.seeder';
import { seedWarehouseManagers } from './seed/warehouse-managers.seeder';
import { seedBorrowingDemo } from './seed/borrowing-demo.seeder';
import { seedFinance } from './seed/finance.seeder';
import { seedChartOfAccounts } from './seed/chart-of-accounts.seeder';
import { seedCustomerWithholdingCredits, seedTax } from './seed/tax.seeder';
import { SEED_ORGANIZATION_SLUG, seedOrganization } from './seed/organization.seeder';
import { seedOrganizationMembers } from './seed/organization-members.seeder';
import { seedOrganizationRoles } from './seed/organization-roles.seeder';
import { seedCompany } from './seed/company.seeder';
import { seedLeaveTypes } from './seed/hr-leave-types.seeder';
import { seedPurchaseTermTemplates } from './seed/procurement-term-templates.seeder';
import { seedHrEmployees } from './seed/hr.seeder';
import { seedHrSchedules } from './seed/hr-schedules.seeder';
import { seedTasks } from './seed/task.seeder';
import { seedHrSalaries } from './seed/hr-salaries.seeder';
import { seedHrDocuments } from './seed/hr-documents.seeder';
import { seedDemoProject } from './seed/project-demo.seeder';
import { seedFreelanceDemo } from './seed/freelance-demo.seeder';
import { seedMealZoneDemo } from './seed/meal-zone-demo.seeder';
import { seedFreelanceWageDemo } from './seed/freelance-wage-demo.seeder';
import { seedPayrollAttendanceDemo } from './seed/payroll-attendance-demo.seeder';
import { seedWorkReportDemo } from './seed/work-report-demo.seeder';
import { seedDemoLeads } from './seed/lead-demo.seeder';
import { seedDemoSuppliers } from './seed/supplier-demo.seeder';
import { seedTaxPaymentDemo } from './seed/tax-payment-demo.seeder';
import { seedPurchaseOrderDemo } from './seed/purchase-order-demo.seeder';
import { seedChartOfAccountsDemo } from './seed/chart-of-accounts-demo.seeder';
import { seedInvoiceDemo } from './seed/invoice-demo.seeder';
import { seedAccountingPeriodDemo } from './seed/accounting-period-demo.seeder';
import { seedFixedAssetDemo } from './seed/fixed-asset-demo.seeder';
import { seedCashTransferDemo } from './seed/cash-transfer-demo.seeder';
import { seedCashBankReversalDemo } from './seed/cash-bank-reversal-demo.seeder';
import { seedEmployeeAdvanceDemo } from './seed/employee-advance-demo.seeder';
import { seedTravelExpenseDemo } from './seed/travel-expense-demo.seeder';
import { seedInvestorDemo } from './seed/investor.seeder';
import { seedPortalMenuDemo } from './seed/portal-menu-demo.seeder';
import { seedQuotationValidityDemo } from './seed/quotation-validity-demo.seeder';
import { seedLicenseDemo } from './seed/license-demo.seeder';
import { seedTicketDemo } from './seed/ticket-demo.seeder';
import { seedCustomerHistoryDemo } from './seed/customer-history-demo.seeder';
import { seedProjectPerOrderDemo } from './seed/project-per-order-demo.seeder';
import { seedTicketConfirmDemo } from './seed/ticket-confirm-demo.seeder';
import { seedPortalDemo } from './seed/portal-demo.seeder';
import { seedNotificationTemplates } from './seed/notification-templates.seeder';
import { seedNotificationDemo } from './seed/notification-demo.seeder';
import { seedAuditDemo } from './seed/audit-demo.seeder';
import { redisClient } from '../../src/providers/redis/redis';

const logger = pino({
	timestamp: false,
	formatters: {
		level: (label) => ({ level: label }),
	},
});

/**
 * Runs all seeders. Exported so other scripts (e.g. migrate-reset) can reuse
 * it without spawning a child process; the caller owns closeDB/exit handling.
 */
export async function runSeeders(): Promise<void> {
	const startedAt = DateTime.now();
	logger.info({ startedAt: startedAt.toISO() }, 'Seeding started');

	// Stale cache after reseeding points at old rows; clear everything first.
	await redisClient.flushall();
	logger.info('Cache flushed');

	// Company first: every later seeder may allocate a code, and the numbering
	// authority needs the company document code ({COMPANY}).
	await seedCompany();
	await seedAuth();
	await seedLocations(drizzleDB);
	await seedOrganization();
	await seedOrganizationMembers();
	await seedOrganizationRoles();
	// ADR-0026: the product master and the warehouse estate are their own
	// modules now, and the inventory fixtures reference both.
	await seedProduct();
	const [organization] = await drizzleDB
		.select({ id: organizations.id })
		.from(organizations)
		.where(eq(organizations.slug, SEED_ORGANIZATION_SLUG))
		.limit(1);
	const [villageRow] = await drizzleDB.select({ id: village.id }).from(village).limit(1);
	const estate = await seedWarehouse({
		organizationId: organization?.id ?? null,
		villageId: villageRow?.id ?? null,
		isProduction: isProductionEnv(),
	});
	if (estate) await seedInventory(estate);
	// ERP-0315: product units and installs need the warehouse and the component
	// units that `seedInventory` created.
	if (estate) await seedProductUnits(estate.globalWarehouse);
	// ERP-0333: published website products (detail fields, featured) and their units.
	await seedWebsiteCatalogDemo(estate?.globalWarehouse ?? null);
	// ERP-0320: every seeded unit on hand gets its opening receipt in the ledger.
	if (estate) await seedUnitOpenings();
	// Needs the live warehouse rows above and the seeded `warehouse` role
	// account from `seedOrganizationMembers` (ADR-0017).
	await seedWarehouseManagers();
	// M06-1: an approved, not yet issued request (its unit leaves the borrowable
	// list) and a shelved unit; needs the fleet above and Fahri/Agus (dev only).
	await seedBorrowingDemo();
	// COA first: `seedFinance` links the cash/bank accounts to its `1-1xxx` rows.
	await seedChartOfAccounts();
	await seedFinance();
	await seedTax();
	await seedHrEmployees();
	// Needs the employees above (ERP-0118).
	await seedHrSchedules();
	// Salary periods + payee accounts of the employees above (ERP-0119).
	await seedHrSalaries();
	// Draft employment agreements of the employees above (ERP-0121).
	await seedHrDocuments();
	// Demo project for the employee portal (Phase B): PIC employee, site
	// coordinates and the attendance radius. Needs the HR employees above.
	await seedDemoProject();
	// DB-6-1 (ADR-0035): demo employee tasks, after the employees and the demo project.
	await seedTasks();
	// B-45: one freelance field technician paid per day, with accepted check-ins (dev only).
	await seedFreelanceDemo();
	await seedMealZoneDemo();
	// B-39: one employee with a month of schedule, attendance, overtime and a field day (dev only).
	await seedPayrollAttendanceDemo();
	// B-44: daily work reports for the portal, the HR recap and the freelance pay recap (dev only).
	await seedWorkReportDemo();
	// Demo leads for the lead form (P7-6 / FU1): passed, upcoming and no follow-up.
	await seedDemoLeads();
	// Demo suppliers for document numbering (P7-5): two short codes, one long legacy code.
	await seedDemoSuppliers();
	// PH-PO: an approved order whose price is the item's last purchase price (dev only).
	await seedPurchaseOrderDemo();
	// M09-2: 80 detail expense accounts (chart past 100) + a draft bill with its own expense account (dev only).
	await seedChartOfAccountsDemo();
	// M09-4: October 2026 locked (owner reopens) + November 2026 open; December left for Finance to prepare (dev only).
	await seedAccountingPeriodDemo();
	// M06-14: AST-SEED-006 capitalized in November 2026 with its journal; the November run does the rest (dev only).
	await seedFixedAssetDemo();
	// M09-15: Rp 20.000.000 deposited into CASH, then Rp 5.000.000 moved CASH -> BANK-BCA in November 2026 (dev only).
	await seedCashTransferDemo();
	await seedCashBankReversalDemo();
	// M10-11: PPh 23 November 2026 Rp 600.000 owed and unpaid + PPN October 2026 paid in full from CASH (dev only).
	await seedTaxPaymentDemo();
	// M09-18: Ade with 5 unpaid valid days, one paid lump-sum job and a bank deposit (dev only, open November 2026).
	await seedFreelanceWageDemo();
	// M09-7: Fahri as an employee with an open task on PRJ-DEMO-001 + two submitted advances (one created by Aqim) (dev only).
	await seedEmployeeAdvanceDemo();
	// M09-19: Settings -> Travel (meal allowances, hotel/transport/ticket limits) + Fahri's submitted travel claim over the hotel limit (dev only).
	await seedTravelExpenseDemo();
	// M11-4: Budi (capital Rp 500 jt, loan Rp 100 jt x 12, project fund Rp 50 jt) and Sari (capital Rp 250 jt) into BANK-BCA in November 2026, two portal requests waiting, quarterly settings (dev only).
	await seedInvestorDemo();
	// PK-10: one employee per portal menu shape (freelance, office with and without a project task).
	await seedPortalMenuDemo();
	// B-42: one draft invoice without a sales order (dev only, needs an active customer).
	await seedInvoiceDemo();
	// ERP-0258: after the invoice demo, the customer bukti potong demo + backfill.
	await seedCustomerWithholdingCredits();
	// PH-SPH: a sent quotation past its valid-until date (dev only).
	await seedQuotationValidityDemo();
	// B-31: one resolved, paid ticket out of warranty (dev only, needs an active customer).
	await seedTicketDemo();
	// B-40: one active project of the first active customer (dev only), for the customer history.
	await seedCustomerHistoryDemo();
	// BE-3-6 (ERP-0328): every order has its project; one without installation, one renewal joining (dev only).
	await seedProjectPerOrderDemo();
	// B-14: one active license contract over a leap day (dev only). DB-3-4 (ERP-0330):
	// it belongs to a project, so it runs after the projects above.
	await seedLicenseDemo();
	// B-36: one resolved ticket waiting for confirmation, for a customer with a portal login (dev only).
	await seedTicketConfirmDemo();
	// A pending leave request, an approved overtime record and the portal account
	// printed for a manual walk-through.
	await seedPortalDemo();
	// M08 leave types are reference rows the attendance/leave records depend on.
	await seedLeaveTypes();
	// ERP-0165: starter purchase term templates (reference rows, every environment).
	await seedPurchaseTermTemplates();
	// Notification templates are reference rows (every environment); the demo
	// rows that reference them are dev-only and need the seed admin, which
	// `seedAuth` created above.
	await seedNotificationTemplates();
	await seedNotificationDemo();
	// P7-1: demo audit rows (role change old → new, member removed, self-approval), dev only.
	await seedAuditDemo();

	const finishedAt = DateTime.now();
	const elapsed = Duration.fromObject({
		milliseconds: finishedAt.diff(startedAt).milliseconds,
	})
		.shiftTo('hours', 'minutes', 'seconds', 'milliseconds')
		.toHuman();

	logger.info(
		{
			finishedAt: finishedAt.toISO(),
			duration: elapsed,
		},
		'Seeding complete',
	);
}

async function main(): Promise<void> {
	try {
		await runSeeders();
	} catch (error) {
		logger.error({ err: error }, 'Location seeding failed');
		process.exit(1);
	} finally {
		await closeDB();
	}
}

// Only run the CLI when invoked directly; importers (migrate-reset.ts) call
// runSeeders() themselves.
if (import.meta.main) {
	main().catch((error) => {
		console.error('Seeding failed:', error);
		process.exit(1);
	});
}


