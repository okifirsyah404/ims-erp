import type { DependencyContainer } from 'tsyringe';
import { registerAuthorization } from '../authorization/container';
import { registerAudit } from './audit';
import { registerAutomation } from './automation';
import { registerCompany } from './company';
import { registerCustomer } from './customer';
import { registerDocument } from './document';
import { registerFinance } from './finance';
import { registerHumanResource } from './human-resource';
import { registerInventory } from './inventory';
import { registerInvestor } from './investor';
import { registerLocation } from './location/container';
import { registerNotification } from './notification';
import { registerOrganization } from './organization';
import { registerPayment } from './payment';
import { registerProcurement } from './procurement';
import { registerProduct } from './product';
import { registerProject } from './project';
import { registerSales } from './sale/container';
import { registerSupplier } from './supplier';
import { registerTask } from './task';
import { registerTax } from './tax';
import { registerTicket } from './ticket';
import { registerUser } from './user';
import { registerWarehouse } from './warehouse';
import { registerWebhook } from './webhook';

/**
 * Register every business module, then the authorization layer, into the
 * container.
 *
 * @remarks
 * Call once at the composition root (`src/index.ts`), after
 * `registerProvider(container)` (Drizzle, Redis) and before `createApp()` or
 * `startBackgroundJobs()`, which resolve from the populated container. The
 * order below is load-bearing where a comment says so: a module whose
 * registration resolves another module's token eagerly must come after it.
 */
export function registerModules(container: DependencyContainer): void {
	registerLocation(container);
	registerSales(container);
	// ADR-0023: payment owns `payment.gateway_payments`; it reads invoices and
	// records receipts through sales' port, so sales must be registered first.
	registerPayment(container);
	// Company first, then code numbers: CodeNumberService reads the company
	// document code ({COMPANY}) through COMPANY_SERVICE_TOKEN. Both are injected
	// into the document services of every module.
	registerCompany(container);
	registerSupplier(container);
	registerOrganization(container);
	registerNotification(container);
	registerDocument(container);
	// Audit before the modules that resolve AUDIT_SERVICE_TOKEN eagerly
	// (registerInventory builds the shared InventoryAuditWriter at
	// registration time).
	registerAudit(container);
	// ADR-0026: product and warehouse own their schemas now, and inventory
	// consumes their export facades — register them first so a resolve of
	// EXPORTED_INVENTORY_SERVICE_TOKEN never races a missing product token.
	registerProduct(container);
	registerWarehouse(container);
	registerInventory(container);
	// Automation before the modules that publish events (project leads, …).
	registerAutomation(container);
	// Customer (with the portal, ADR-0024 Q28) needs the user module's exported
	// service at resolve time; project (leads) needs customer and company.
	registerCustomer(container);
	registerProject(container);
	// ADR-0035: every task (employee and project tasks); read by project, finance and HR through its facade.
	registerTask(container);
	registerTicket(container);
	registerHumanResource(container);
	registerWebhook(container);
	registerProcurement(container);
	registerFinance(container);
	registerTax(container);
	// ERP-0254 (ADR-0033): investors. Publishes the payment module's investor
	// payable facade and the user module's investor claim port (both resolved
	// lazily, so the order only has to precede `createApp()`).
	registerInvestor(container);
	registerUser(container);
	registerAuthorization(container);
}
