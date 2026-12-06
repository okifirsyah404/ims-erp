import type { TEmployeeSelect, TEmployeeSalaryRecordSelect } from '@drizzle/schemas/human-resource.schema';
import { type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { inject, injectable } from 'tsyringe';
import { PAYROLL_LEDGER_SERVICE_TOKEN } from '@app/finance/constants/di';
import type { PayrollLedgerService } from '@app/finance/services/payroll-ledger.service';
import { EXPORTED_TAX_SERVICE_TOKEN } from '@app/tax/constants/di';
import type { ExportedTaxService } from '@app/tax/services/exported-tax.service';
import {
	HR_PEOPLE_SERVICE_TOKEN,
	LEAVE_SERVICE_TOKEN,
	PAYROLL_CALCULATION_SERVICE_TOKEN,
	PAYROLL_DEDUCTION_SERVICE_TOKEN,
	PAYSLIP_QUEUE_TOKEN,
	SALARY_PERIOD_SERVICE_TOKEN,
	SALARY_REPOSITORY_TOKEN,
} from '../constants/di';
import type { TTx } from '@drizzle/types';
import type { PayrollCalculationService, TPayrollMonth } from './payroll-calculation.service';
import { type TSalaryAmounts, type TStatutoryResult, withoutStatutory } from '../utils/payroll-statutory';
import type { IPayslipQueue } from '../contracts/payslip.contract';
import { salaryItemTotals, type THrScope, type TSalaryBody } from '../contracts/hr-records.contract';
import type { ISalaryRepository } from '../contracts/hr-records.repository.interface';
import { HrNotFoundError, PayrollStatutoryError, SalaryStateError } from '../errors/hr.errors';
import { periodRange, previousPeriod } from '../utils/hr';
import { assertImportFile, ImportFileError, MAX_IMPORT_ROWS, readRows, templateWorkbook, type TImportResult, type TRowError } from '@shared/import';
import { type HrPeopleService, worksOn } from './people.service';
import type { LeaveService } from './leave.service';
import type { SalaryPeriodService } from './salary-period.service';
import type { PayrollDeductionService } from './payroll-deduction.service';
import { attendanceDeductions, type TAttendancePay } from '../utils/payroll-deduction';

/** U-23: one item line as the payroll screen and payslip show it. */
export type TSalaryItemView = { id: string; kind: 'allowance' | 'deduction'; category: string; description: string | null; amount: number };

export type TSalaryPeriod = {
	period: string;
	rows: (Omit<TEmployeeSalaryRecordSelect, 'overtimeHours'> & { overtimeHours: number; items: TSalaryItemView[] })[];
	totals: Pick<
		TEmployeeSalaryRecordSelect,
		'baseSalary' | 'allowances' | 'overtimePay' | 'bonus' | 'deductions' | 'pph21Amount' | 'bpjsEmployeeAmount' | 'bpjsCompanyAmount' | 'netPay'
	>;
	/** `empty`, `draft` (something to approve) or `approved` (all locked). */
	state: 'empty' | 'draft' | 'approved';
};

const AMOUNTS = ['baseSalary', 'allowances', 'overtimePay', 'bonus', 'deductions', 'pph21Amount', 'bpjsEmployeeAmount', 'bpjsCompanyAmount', 'netPay'] as const;

/** Whole or decimal rupiah as typed in a sheet (`1.500.000`, `1500000,50`) → minor units. */
/** Employees by upper-cased code; a code used in two organizations maps to `null` (ambiguous). */
function byCode(employees: TEmployeeSelect[]): Map<string, TEmployeeSelect | null> {
	const map = new Map<string, TEmployeeSelect | null>();
	for (const employee of employees) {
		const key = employee.employeeCode.toUpperCase();
		map.set(key, map.has(key) ? null : employee);
	}
	return map;
}

function rupiahCell(value: string): number | null {
	if (value === '') return 0;
	const normalized = value.replace(/[Rp\s]/gi, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
	if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
	return Math.round(Number(normalized) * 100);
}

/**
 * Monthly salary summaries (M08 stage 1, decision of 2026-11-07).
 *
 * @remarks
 * HR / finance enter or import base salary, allowances, overtime pay,
 * bonus and deductions per employee per month; net pay is computed. The
 * owner approves the whole period, which locks it. Approved overtime hours
 * are shown next to each row as a reference; there is no payroll engine
 * (stage 2) and no journal (M09) yet.
 */
@injectable()
export class SalaryService {
	constructor(
		@inject(SALARY_REPOSITORY_TOKEN) private readonly repository: ISalaryRepository,
		@inject(HR_PEOPLE_SERVICE_TOKEN) private readonly employees: Pick<HrPeopleService, 'require' | 'listVisible' | 'findByCodes'>,
		@inject(LEAVE_SERVICE_TOKEN) private readonly leave: Pick<LeaveService, 'approvedHours'>,
		@inject(TRANSACTION_RUNNER_TOKEN) private readonly transactions: ITransactionRunner,
		@inject(SALARY_PERIOD_SERVICE_TOKEN) private readonly periods: Pick<SalaryPeriodService, 'amountsFor'>,
		/** ERP-0122: the payslip PDF queue; optional so tests that do not approve can omit it. */
		@inject(PAYSLIP_QUEUE_TOKEN) private readonly payslips?: IPayslipQueue,
		/** ERP-0138: PPh 21 and BPJS; without it records carry no statutory amounts. */
		@inject(PAYROLL_CALCULATION_SERVICE_TOKEN) private readonly calculator?: Pick<PayrollCalculationService, 'month' | 'calculate'>,
		/** ERP-0138: the payroll journal on approval. */
		@inject(PAYROLL_LEDGER_SERVICE_TOKEN) private readonly finance?: Pick<PayrollLedgerService, 'postPayroll'>,
		/** ERP-0138: the BP21 Coretax file. */
		@inject(EXPORTED_TAX_SERVICE_TOKEN) private readonly taxes?: Pick<ExportedTaxService, 'bp21Xml'>,
		/** B-39: attendance deductions and overtime pay; without it drafts carry none. */
		@inject(PAYROLL_DEDUCTION_SERVICE_TOKEN) private readonly attendance?: Pick<PayrollDeductionService, 'forPeriod'>,
	) {}

	/** B-39: the record fields that come from attendance (counts, deductions, overtime). */
	private static attendanceFields(pay: TAttendancePay) {
		return {
			absenceDeduction: pay.absenceDeduction,
			unpaidLeaveDeduction: pay.unpaidLeaveDeduction,
			lateDeduction: pay.lateDeduction,
			prorateDeduction: pay.prorateDeduction,
			workingDays: pay.workingDays,
			absentDays: pay.absentDays,
			unpaidLeaveDays: pay.unpaidLeaveDays,
			lateCount: pay.lateCount,
			fieldDays: pay.fieldDays,
			overtimeHours: pay.overtimeHours.toFixed(2),
		};
	}

	/**
	 * B-39 (PG-2..PG-6, KF-H2): recomputes the attendance deductions, counts
	 * and (when switched on) overtime pay of every visible draft of a period.
	 * Other deductions HR entered are kept; the statutory amounts follow.
	 */
	async applyAttendance(scope: THrScope, period: string): Promise<TSalaryPeriod> {
		if (!this.attendance) return this.period(scope, period);
		const drafts = (await this.repository.listPeriod(period, scope)).filter((row) => row.status === 'draft');
		const people = new Map((await this.employees.listVisible(scope)).map((employee) => [employee.id, employee]));
		const targets = drafts.flatMap((row) => {
			const employee = people.get(row.employeeId);
			return employee ? [{ row, employee }] : [];
		});
		// U-21 (RU-16): the employee's own overtime rate comes from the salary period in force.
		const { start, end } = periodRange(period);
		const rates = await this.periods.amountsFor(start, end);
		const pays = await this.attendance.forPeriod(
			scope,
			period,
			targets.map(({ row, employee }) => ({ employee, baseSalary: row.baseSalary, overtimeHourlyRate: rates.get(employee.id)?.overtimeHourlyRate ?? null })),
		);
		const month = await this.month(period);
		await this.transactions.run(async (tx) => {
			for (const { row, employee } of targets) {
				const pay = pays.get(employee.id);
				if (!pay) continue;
				const other = Math.max(0, row.deductions - attendanceDeductions(row));
				const amounts = {
					baseSalary: row.baseSalary,
					allowances: row.allowances,
					overtimePay: pay.overtimeComputed ? pay.overtimePay : row.overtimePay,
					bonus: row.bonus,
					deductions: other + attendanceDeductions(pay),
				};
				await this.repository.upsertDraft(
					{
						...amounts,
						...(await this.figures(month, employee, amounts, tx)),
						...SalaryService.attendanceFields(pay),
						period,
						employeeId: row.employeeId,
						employeeName: row.employeeName,
						notes: row.notes,
						status: 'draft',
						createdBy: row.createdBy,
					},
					tx,
				);
			}
		});
		return this.period(scope, period);
	}

	private month(period: string): Promise<TPayrollMonth | null> {
		return this.calculator ? this.calculator.month(period) : Promise.resolve(null);
	}

	/** Net pay and the statutory amounts of one record; refuses a negative net. */
	private async figures(month: TPayrollMonth | null, employee: TEmployeeSelect, amounts: TSalaryAmounts, tx?: TTx): Promise<TStatutoryResult> {
		const result =
			month && this.calculator ? await this.calculator.calculate(month, employee, amounts, tx) : withoutStatutory(amounts, employee.ptkpStatus);
		if (result.netPay < 0) throw new SalaryStateError('netNegative');
		return result;
	}

	/** Recalculates every visible draft of a period (after a table or setting change). */
	private async recalculateDrafts(scope: THrScope, period: string, month: TPayrollMonth, tx?: TTx): Promise<number> {
		const drafts = (await this.repository.listPeriod(period, scope)).filter((row) => row.status === 'draft');
		if (drafts.length === 0) return 0;
		const people = new Map((await this.employees.listVisible(scope)).map((employee) => [employee.id, employee]));
		for (const row of drafts) {
			const employee = people.get(row.employeeId);
			if (!employee) continue;
			const amounts = { baseSalary: row.baseSalary, allowances: row.allowances, overtimePay: row.overtimePay, bonus: row.bonus, deductions: row.deductions };
			const result = await this.figures(month, employee, amounts, tx);
			await this.repository.upsertDraft(
				{ ...amounts, ...result, period, employeeId: row.employeeId, employeeName: row.employeeName, notes: row.notes, status: 'draft', createdBy: row.createdBy },
				tx,
			);
		}
		return drafts.length;
	}

	/** `payroll:calculate`: recomputes PPh 21 and BPJS on the period's drafts. */
	async recalculate(scope: THrScope, period: string): Promise<TSalaryPeriod> {
		const month = await this.month(period);
		if (month) await this.transactions.run((tx) => this.recalculateDrafts(scope, period, month, tx));
		return this.period(scope, period);
	}

	async period(scope: THrScope, period: string): Promise<TSalaryPeriod> {
		const [rows, hours] = await Promise.all([this.repository.listPeriod(period, scope), this.leave.approvedHours(period)]);
		const items = this.repository.listItems ? await this.repository.listItems(rows.map((row) => row.id)) : [];
		const byEmployee = new Map(hours.map((row) => [row.employeeId, row.hours]));
		const totals = Object.fromEntries(AMOUNTS.map((key) => [key, rows.reduce((sum, row) => sum + row[key], 0)])) as TSalaryPeriod['totals'];
		return {
			period,
			// B-39: the stored hours once attendance was applied, otherwise the live approved hours.
			rows: rows.map((row) => ({
				...row,
				// U-23 (RU-18): the item lines, printed on the payslip.
				items: items.filter((item) => item.salaryRecordId === row.id).map((item) => ({ id: item.id, kind: item.kind, category: item.category, description: item.description, amount: item.amount })),
				overtimeHours: row.workingDays > 0 ? Number(row.overtimeHours) : (byEmployee.get(row.employeeId) ?? 0),
			})),
			totals,
			state: rows.length === 0 ? 'empty' : rows.some((row) => row.status === 'draft') ? 'draft' : 'approved',
		};
	}

	async save(scope: THrScope, actorUserId: string, body: TSalaryBody): Promise<TEmployeeSalaryRecordSelect> {
		const employee = await this.employees.require(scope, body.employeeId);
		// U-23 (RU-18): item lines add to the fixed allowances and the other deductions.
		const lines = salaryItemTotals(body.items ?? []);
		const { items: _items, ...fields } = body;
		// B-39 (PG-5): the total holds the attendance deductions plus the other deductions.
		const amounts = { ...fields, allowances: body.allowances + lines.allowances, deductions: body.deductions + lines.deductions + attendanceDeductions(body) };
		const result = await this.figures(await this.month(body.period), employee, amounts);
		const saved = await this.repository.upsertDraft({
			...amounts,
			...result,
			employeeName: employee.fullName,
			status: 'draft',
			createdBy: actorUserId,
		});
		if (!saved) throw new SalaryStateError('locked');
		if (body.items) {
			await this.repository.replaceItems?.(
				saved.id,
				body.items.map((item) => ({ kind: item.kind, category: item.category, description: item.description, amount: item.amount })),
				actorUserId,
			);
		}
		return saved;
	}

	async remove(scope: THrScope, id: string): Promise<void> {
		const row = await this.repository.findById(id);
		if (!row || !(await this.employees.require(scope, row.employeeId).catch(() => null))) throw new HrNotFoundError('salary');
		if (!(await this.repository.removeDraft(id))) throw new SalaryStateError('locked');
	}

	/** Drafts every active employee without a row yet, at their base salary. */
	/**
	 * Drafts a row for every visible employee who worked in the period and
	 * has none yet. Base salary and allowances are copied from the previous
	 * month's summary (ERP-0034 employees carry no salary; the salary
	 * components of `docs.dbml` are not built yet), otherwise 0.
	 */
	/** `actorUserId` is `null` for the daily payday run (ERP-0120). */
	async generate(scope: THrScope, actorUserId: string | null, period: string): Promise<TSalaryPeriod> {
		const { start, end } = periodRange(period);
		const [current, previous, people, agreed] = await Promise.all([
			this.repository.listPeriod(period, scope),
			this.repository.listPeriod(previousPeriod(period), scope),
			this.employees.listVisible(scope),
			this.periods.amountsFor(start, end),
		]);
		const month = await this.month(period);
		const existing = new Set(current.map((row) => row.employeeId));
		const last = new Map(previous.map((row) => [row.employeeId, row]));
		// B-45 (KL-3): a freelance employee has no monthly salary (paid per day or per job).
		const working = (employee: TEmployeeSelect) =>
			employee.employmentType !== 'freelance' && (worksOn(employee, start) || worksOn(employee, end));
		// The salary period in force (ERP-0119); without one, last month's summary.
		const fresh = people
			.filter(working)
			.filter((employee) => !existing.has(employee.id))
			.map((employee) => {
				const before = agreed.get(employee.id) ?? last.get(employee.id);
				return { employee, baseSalary: before?.baseSalary ?? 0, allowances: before?.allowances ?? 0, overtimeHourlyRate: agreed.get(employee.id)?.overtimeHourlyRate ?? null };
			});
		// B-39: attendance deductions and overtime pay of the month.
		const pays = this.attendance ? await this.attendance.forPeriod(scope, period, fresh) : new Map<string, TAttendancePay>();
		for (const { employee, baseSalary, allowances } of fresh) {
			const pay = pays.get(employee.id);
			const amounts = {
				baseSalary,
				allowances,
				overtimePay: pay?.overtimePay ?? 0,
				bonus: 0,
				deductions: pay ? attendanceDeductions(pay) : 0,
			};
			await this.repository.upsertDraft({
				...amounts,
				...(await this.figures(month, employee, amounts)),
				...(pay ? SalaryService.attendanceFields(pay) : {}),
				period,
				employeeId: employee.id,
				employeeName: employee.fullName,
				notes: null,
				status: 'draft',
				createdBy: actorUserId,
			});
		}
		return this.period(scope, period);
	}

	/** The owner locks the period (`payroll:approve`, checked by the controller). */
	async approve(scope: THrScope, actorUserId: string, period: string): Promise<TSalaryPeriod> {
		const month = await this.month(period);
		// ERP-0138: drafts are recalculated with the tables in force, locked, and
		// posted as one payroll journal in the same transaction.
		const approved = await this.transactions.run(async (tx) => {
			if (month) await this.recalculateDrafts(scope, period, month, tx);
			const ids = await this.repository.approvePeriod(period, actorUserId, scope, tx);
			if (ids.length === 0) throw new SalaryStateError('nothingToApprove');
			if (this.finance) {
				const rows = await this.repository.listByIds(ids, tx);
				const sum = (pick: (row: TEmployeeSalaryRecordSelect) => number) => rows.reduce((total, row) => total + pick(row), 0);
				const journalEntryId = await this.finance.postPayroll(tx, {
					organizationId: scope.organizationId,
					actorUserId,
					period,
					entryDate: periodRange(period).end,
					recordIds: ids,
					totals: {
						pay: sum((row) => row.baseSalary + row.allowances + row.overtimePay + row.bonus),
						deductions: sum((row) => row.deductions),
						pph21: sum((row) => row.pph21Amount),
						bpjsEmployee: sum((row) => row.bpjsEmployeeAmount),
						bpjsCompany: sum((row) => row.bpjsCompanyAmount),
						net: sum((row) => row.netPay),
					},
				});
				if (journalEntryId) await this.repository.setJournalEntry(ids, journalEntryId, tx);
			}
			return ids;
		});
		// ERP-0122 (grill-me Q32): one payslip PDF per approved record; the queue never fails the approval.
		for (const recordId of approved) await this.payslips?.enqueue(recordId);
		return this.period(scope, period);
	}

	/**
	 * The monthly BP21 Coretax file of an approved period (ERP-0138). Every
	 * employee needs a NIK or NPWP; the last tax month goes on the annual slip,
	 * which this export does not build.
	 */
	async bp21Xml(scope: THrScope, period: string): Promise<string> {
		if (!this.taxes) throw new PayrollStatutoryError('bp21NothingToExport');
		const rows = (await this.repository.listPeriod(period, scope)).filter((row) => row.status === 'approved' && row.taxMethod !== null);
		if (rows.length === 0) throw new PayrollStatutoryError('bp21NothingToExport');
		if (rows.some((row) => row.taxMethod === 'annual')) throw new PayrollStatutoryError('bp21AnnualUnsupported');
		const people = new Map((await this.employees.listVisible(scope)).map((employee) => [employee.id, employee]));
		const missing = rows.filter((row) => {
			const employee = people.get(row.employeeId);
			return !employee || !(employee.taxId || employee.nationalId);
		});
		if (missing.length > 0) {
			throw new PayrollStatutoryError('bp21IdentityMissing', { names: missing.map((row) => row.employeeName).join(', ') });
		}
		const [year, month] = period.split('-').map(Number) as [number, number];
		return this.taxes.bp21Xml(
			rows.map((row) => {
				const employee = people.get(row.employeeId)!;
				return {
					periodYear: year,
					periodMonth: month,
					counterpartyTin: (employee.taxId || employee.nationalId) as string,
					ptkpStatus: row.ptkpStatus ?? 'TK/0',
					taxObjectCode: '21-100-01',
					gross: row.taxableGross,
					ratePercent: row.terRate ? String(Number(row.terRate)) : '0',
					withholdingDate: periodRange(period).end,
				};
			}),
		);
	}

	template(): Promise<Uint8Array> {
		return templateWorkbook(
			'Gaji',
			['kode_karyawan', 'gaji_pokok', 'tunjangan', 'lembur', 'bonus', 'potongan', 'catatan'],
			[['EMP-0001', '5000000', '500000', '250000', '0', '100000', '']],
		);
	}

	/** Imports a period sheet; all rows or none (amounts in rupiah). */
	async import(scope: THrScope, actorUserId: string, period: string, file: unknown): Promise<TImportResult> {
		const rows = await readRows(assertImportFile(file));
		if (rows.length === 0) throw new ImportFileError('empty');
		if (rows.length > MAX_IMPORT_ROWS) throw new ImportFileError('tooMany');
		const locked = new Set((await this.repository.listPeriod(period, scope)).filter((row) => row.status === 'approved').map((row) => row.employeeId));
		const people = byCode(await this.employees.findByCodes(scope, [...new Set(rows.map(({ cells }) => (cells[0] ?? '').toUpperCase()))]));
		const month = await this.month(period);
		const errors: TRowError[] = [];
		const seen = new Set<string>();
		const drafts: Parameters<ISalaryRepository['upsertDraft']>[0][] = [];
		for (const { row, cells } of rows) {
			const [code = '', ...rest] = cells;
			const found = people.get(code.toUpperCase());
			const employee = found ?? undefined;
			const amounts = rest.slice(0, 5).concat(['', '', '', '', '']).slice(0, 5).map(rupiahCell);
			if (found === null) errors.push({ row, code: 'employeeAmbiguous', value: code });
			else if (!employee) errors.push({ row, code: 'employeeUnknown', value: code });
			amounts.forEach((amount, index) => {
				if (amount === null) errors.push({ row, code: 'amountInvalid', value: rest[index] ?? '' });
			});
			if (!employee || amounts.some((amount) => amount === null)) continue;
			if (seen.has(employee.id)) errors.push({ row, code: 'duplicate', value: code });
			if (locked.has(employee.id)) errors.push({ row, code: 'salaryLocked', value: code });
			seen.add(employee.id);
			const [baseSalary, allowances, overtimePay, bonus, deductions] = amounts as number[];
			const values = { baseSalary: baseSalary!, allowances: allowances!, overtimePay: overtimePay!, bonus: bonus!, deductions: deductions! };
			let result: TStatutoryResult;
			try {
				result = await this.figures(month, employee, values);
			} catch (error) {
				if (error instanceof SalaryStateError) {
					errors.push({ row, code: 'netNegative', value: code });
					continue;
				}
				throw error;
			}
			drafts.push({
				...values,
				...result,
				// B-39: the sheet's `potongan` is the whole deduction (no attendance split).
				absenceDeduction: 0,
				unpaidLeaveDeduction: 0,
				lateDeduction: 0,
				prorateDeduction: 0,
				period,
				employeeId: employee.id,
				employeeName: employee.fullName,
				notes: rest[5] || null,
				status: 'draft',
				createdBy: actorUserId,
			});
		}
		if (errors.length > 0) return { imported: 0, errors };
		await this.transactions.run(async (tx) => {
			for (const draft of drafts) await this.repository.upsertDraft(draft, tx);
		});
		return { imported: drafts.length, errors: [] };
	}
}
