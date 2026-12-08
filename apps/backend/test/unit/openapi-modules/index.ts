import { numbering } from './numbering';
import { payment } from './payment';
import { tax } from './tax';
import { sale } from './sale';
import { procurement } from './procurement';
import { inventoryStock } from './inventory-stock';
import { inventoryItems } from './inventory-items';
import { warehouse } from './warehouse';
import { product } from './product';
import { supplier } from './supplier';
import { financeLedger } from './finance-ledger';
import { financeReceivables } from './finance-receivables';
import { financeAssets } from './finance-assets';
import { customer } from './customer';
import { projectCore } from './project-core';
import { projectLicensing } from './project-licensing';
import { ticket } from './ticket';
import { task } from './task';
import { hrPersonnel } from './hr-personnel';
import { hrPayroll } from './hr-payroll';
import { user } from './user';
import { organization } from './organization';
import { company } from './company';
import { location } from './location';
import { document } from './document';
import { notification } from './notification';
import { audit } from './audit';
import { automation } from './automation';
import { investorAdmin } from './investor-admin';
import { investorPortal } from './investor-portal';
import { webhook } from './webhook';
import type { TOpenApiModule } from './types';

/**
 * Documented modules, in phase order. A module is added here when its phase
 * starts; the coverage test then holds every one of its routes to the rules.
 */
export const MODULES: readonly TOpenApiModule[] = [numbering, payment, tax, sale, procurement, inventoryStock, inventoryItems, warehouse, product, supplier, financeLedger, financeReceivables, financeAssets, customer, projectCore, projectLicensing, task, ticket, hrPersonnel, hrPayroll, user, organization, company, location, document, notification, audit, automation, investorAdmin, investorPortal, webhook];
