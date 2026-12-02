/**
 * Posting-rule vocabulary (ERP-0128, ADR-0030).
 *
 * @remarks
 * A source module names a **role** (what the amount is) and finance resolves
 * the account through `finance.posting_rules`. Roles are application-guarded
 * (no DB check) so each phase can add roles without a migration. Event types
 * name the business fact; `'*'` rules are the per-role defaults.
 */
export const POSTING_ROLES = [
	'receivable',
	'revenue',
	'vat_output',
	'payable',
	'expense',
	'vat_input',
	'inventory',
	'claim_payable',
	// Phase B-D roles, documented now so rules can be configured ahead:
	'customer_advance',
	'deferred_revenue',
	'sales_return',
	'cogs',
	'project_cogs',
	'grir_clearing',
	'cash_receipt',
	'cash_payment',
	'wht_payable',
	// B-33 (KF-K3): PPh 23 a customer withheld from a receipt (tax credit).
	'wht_prepaid',
	'vat_payable',
	'vat_overpaid',
	'pph25_payable',
	'purchase_price_variance',
	'inventory_variance',
	'gateway_clearing',
	'gateway_fee',
	'salary_expense',
	'bpjs_expense',
	'salary_payable',
	'pph21_payable',
	'bpjs_payable',
	'employee_receivable',
	'employee_advance',
	'disposal_receivable',
	'asset_disposal_gain',
	'asset_disposal_loss',
	'fixed_asset',
	'accumulated_depreciation',
	'depreciation_expense',
	// M06-14: credit side of the capitalization the monthly run posts for a
	// register item that has no fixed-asset book yet.
	'capitalization_counterpart',
	'bad_debt_allowance',
	// M09-8 (OB10): approved receivable write-offs post straight to expense.
	'bad_debt_expense',
	'retained_earnings',
	// ERP-0153: income tax expense, split out by the closed-period profit contract.
	'income_tax_expense',
	// M09-18 (KL-4): a freelance wage is a project labour cost, not payroll;
	// accrued when finance pays it from the recap, settled by the payment.
	'freelance_wage_expense',
	'freelance_wage_payable',
	// M11-4 (ADR-0033): investor funds and profit sharing. Accounts proposed,
	// to be confirmed by Bella; posting rules can remap them.
	'investor_capital',
	'investor_loan_payable',
	'investor_project_fund',
	'investor_loan_return_expense',
	'project_fund_share_expense',
	'profit_distribution',
	'profit_share_payable',
] as const;
export type TPostingRole = (typeof POSTING_ROLES)[number];

/** Business events that post through `postBusinessEvent`. */
export const POSTING_EVENT_TYPES = [
	'*',
	'sale.invoice_issued',
	'payment.settled',
	'finance.supplier_bill_recorded',
	'finance.expense_claim_approved',
	'finance.deferred_revenue_recognized',
	'finance.credit_memo_applied',
	'finance.receivable_written_off',
	'procurement.goods_received',
	'procurement.purchase_returned',
	'sale.delivery_shipped',
	'sale.return_received',
	'inventory.adjustment_posted',
	'sale.receipt_posted',
	'payment.gateway_settled',
	'project.cost_recorded',
	'payment.withholding_recorded',
	'finance.ppn_settled',
	'finance.tax_paid',
	'payroll.approved',
	'payroll.paid',
	// M09-18: the accrual of a freelance wage (per project).
	'payroll.freelance_wage_recorded',
	'finance.advance_settled',
	'finance.asset_capitalized',
	'finance.asset_depreciated',
	'finance.asset_disposed',
	// M11-4: money received from an investor (the counterpart of the cash movement).
	'investor.capital_received',
	'investor.loan_received',
	'investor.project_fund_received',
	// ERP-0254: accruals of investor payouts (InvestorLedgerService).
	'investor.loan_return_accrued',
	'investor.profit_share_approved',
	'investor.project_share_approved',
] as const;
export type TPostingEventType = (typeof POSTING_EVENT_TYPES)[number];

/**
 * Legacy resolver role keys (`ArAccountResolverService`) mapped to posting
 * roles. Kept so the invoice, bill, claim and settlement flows did not change
 * their call sites when the hard-coded codes became seeded rules.
 */
export const LEGACY_ROLE_MAP = {
	ar: 'receivable',
	revenue: 'revenue',
	taxPayable: 'vat_output',
	ap: 'payable',
	expense: 'expense',
	taxInput: 'vat_input',
	inventory: 'inventory',
	claimPayable: 'claim_payable',
	employeeAdvance: 'employee_advance',
	// M09-18: the counterpart of a freelance wage payment's cash movement.
	freelanceWagePayable: 'freelance_wage_payable',
	// ERP-0254: the counterparts of investor payouts' cash movements.
	investorCapital: 'investor_capital',
	investorLoanPayable: 'investor_loan_payable',
	profitSharePayable: 'profit_share_payable',
	investorProjectFund: 'investor_project_fund',
} as const satisfies Record<string, TPostingRole>;
export type TLegacyPostingRole = keyof typeof LEGACY_ROLE_MAP;

/** Default account code per role, seeded as `'*'` rules (chart-of-accounts seeder). */
export const DEFAULT_POSTING_RULE_CODES: Partial<Record<TPostingRole, string>> = {
	receivable: '1-1310',
	revenue: '4-1100',
	vat_output: '2-1410',
	payable: '2-1100',
	expense: '6-2900',
	vat_input: '1-1810',
	inventory: '1-1410',
	claim_payable: '2-1200',
	customer_advance: '2-1300',
	deferred_revenue: '2-1500',
	sales_return: '4-1900',
	cogs: '5-1100',
	project_cogs: '5-1200',
	grir_clearing: '2-1150',
	cash_receipt: '1-1120',
	cash_payment: '1-1120',
	wht_payable: '2-1430',
	wht_prepaid: '1-1820',
	vat_payable: '2-1460',
	vat_overpaid: '1-1830',
	pph25_payable: '2-1450',
	purchase_price_variance: '5-1300',
	inventory_variance: '5-1400',
	gateway_clearing: '1-1250',
	gateway_fee: '6-3200',
	salary_expense: '6-1100',
	bpjs_expense: '6-1200',
	salary_payable: '2-1600',
	pph21_payable: '2-1420',
	bpjs_payable: '2-1700',
	employee_receivable: '1-1320',
	employee_advance: '1-1340',
	disposal_receivable: '1-1330',
	asset_disposal_gain: '7-2000',
	asset_disposal_loss: '8-2000',
	depreciation_expense: '6-2500',
	fixed_asset: '1-2110',
	accumulated_depreciation: '1-2210',
	capitalization_counterpart: '3-1000',
	bad_debt_allowance: '1-1390',
	bad_debt_expense: '6-2600',
	retained_earnings: '3-2000',
	income_tax_expense: '8-3000',
	// M09-18: proposed accounts, to be confirmed by Bella (posting rules can remap them).
	freelance_wage_expense: '5-1500',
	freelance_wage_payable: '2-1610',
	// M11-4: proposed accounts, to be confirmed by Bella.
	investor_capital: '3-1000',
	investor_loan_payable: '2-2200',
	investor_project_fund: '2-2300',
	investor_loan_return_expense: '8-4000',
	project_fund_share_expense: '5-1600',
	profit_distribution: '3-4000',
	profit_share_payable: '2-1900',
};
