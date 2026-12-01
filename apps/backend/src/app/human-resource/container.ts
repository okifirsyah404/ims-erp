import { WorkReportRepository } from './repositories/work-report.repository';
import { WorkReportService } from './services/work-report.service';
import { FreelancePayService } from './services/freelance-pay.service';
import { FreelanceWageRepository } from './repositories/freelance-wage.repository';
import { FreelanceWageService } from './services/freelance-wage.service';
import { ExportedFreelanceWageService } from './services/exported-freelance-wage.service';
import type { DependencyContainer } from 'tsyringe';
import { HumanResourceCodeNumberingRepository } from './repositories/code-numbering.repository';
import { HumanResourceNumberingService } from './services/human-resource-numbering.service';
import { EmployeeRepository } from './repositories/employee.repository';
import { EmployeeService } from './services/employee.service';
import { EmployeeInviteService } from './services/employee-invite.service';
import { InvitationEmployeeAdapter } from './adapters/invitation-employee';
import { INVITATION_CLAIM_PORT_TOKEN, INVITATION_EMPLOYEE_PORT_TOKEN } from '@app/user/constants/di';
import { ExportedEmployeeService } from './services/exported-employee.service';
import { AttendanceRepository } from './repositories/attendance.repository';
import { LeaveRepository } from './repositories/leave.repository';
import { HrPeopleRepository } from './repositories/people.repository';
import { SalaryRepository, TaskRepository } from './repositories/task-salary.repository';
import { AttendanceService } from './services/attendance.service';
import { LeaveService } from './services/leave.service';
import { HrPeopleService } from './services/people.service';
import { SalaryService } from './services/salary.service';
import { TaskService } from './services/task.service';
import { ScheduleRepository } from './repositories/schedule.repository';
import { ScheduleService } from './services/schedule.service';
import { SalaryPeriodRepository } from './repositories/salary-period.repository';
import { SalaryPeriodService } from './services/salary-period.service';
import { HrSettingsRepository } from './repositories/hr-settings.repository';
import { PayrollScheduleService } from './services/payroll-schedule.service';
import { PayrollStatutoryService } from './services/payroll-statutory.service';
import { PayrollDeductionService } from './services/payroll-deduction.service';
import { PayrollCalculationService } from './services/payroll-calculation.service';
import { ExportedPayrollService } from './services/exported-payroll.service';
import { EmployeeAddressRepository } from './repositories/employee-address.repository';
import { AgreementPdfQueue } from './queues/agreement-pdf.queue';
import { EmployeeDocumentService } from './services/employee-document.service';
import { AgreementPdfService } from './services/agreement-pdf.service';
import { InvitationClaimAdapter } from './adapters/invitation-claim';
import { PayslipPdfQueue } from './queues/payslip-pdf.queue';
import { PayslipService } from './services/payslip.service';
import { EmployeePortalResolver } from './adapters/employee-portal-resolver';
import { EmployeePortalService } from './services/employee-portal.service';
import { EMPLOYEE_PORTAL_RESOLVER_TOKEN } from '@authorization/employee-portal-resolver';
import {
	ATTENDANCE_REPOSITORY_TOKEN,
	ATTENDANCE_SERVICE_TOKEN,
	EMPLOYEE_REPOSITORY_TOKEN,
	EMPLOYEE_INVITE_SERVICE_TOKEN,
	EMPLOYEE_SERVICE_TOKEN,
	EXPORTED_HUMAN_RESOURCE_SERVICE_TOKEN,
	HUMAN_RESOURCE_CODE_NUMBERING_REPOSITORY_TOKEN,
	HUMAN_RESOURCE_NUMBERING_SERVICE_TOKEN,
	HR_PEOPLE_REPOSITORY_TOKEN,
	HR_PEOPLE_SERVICE_TOKEN,
	LEAVE_REPOSITORY_TOKEN,
	LEAVE_SERVICE_TOKEN,
	SALARY_REPOSITORY_TOKEN,
	SALARY_SERVICE_TOKEN,
	FREELANCE_PAY_SERVICE_TOKEN,
	FREELANCE_WAGE_REPOSITORY_TOKEN,
	FREELANCE_WAGE_SERVICE_TOKEN,
	EXPORTED_FREELANCE_WAGE_SERVICE_TOKEN,
	WORK_REPORT_REPOSITORY_TOKEN,
	WORK_REPORT_SERVICE_TOKEN,
	SCHEDULE_REPOSITORY_TOKEN,
	SALARY_PERIOD_REPOSITORY_TOKEN,
	SALARY_PERIOD_SERVICE_TOKEN,
	HR_SETTINGS_REPOSITORY_TOKEN,
	PAYROLL_SCHEDULE_SERVICE_TOKEN,
	PAYROLL_STATUTORY_SERVICE_TOKEN,
	PAYROLL_DEDUCTION_SERVICE_TOKEN,
	PAYROLL_CALCULATION_SERVICE_TOKEN,
	EXPORTED_PAYROLL_SERVICE_TOKEN,
	EMPLOYEE_ADDRESS_REPOSITORY_TOKEN,
	AGREEMENT_PDF_QUEUE_TOKEN,
	EMPLOYEE_DOCUMENT_SERVICE_TOKEN,
	AGREEMENT_PDF_SERVICE_TOKEN,
	PAYSLIP_QUEUE_TOKEN,
	PAYSLIP_SERVICE_TOKEN,
	EMPLOYEE_PORTAL_SERVICE_TOKEN,
	SCHEDULE_SERVICE_TOKEN,
	TASK_REPOSITORY_TOKEN,
	TASK_SERVICE_TOKEN,
} from './constants/di';

import { AUDIT_SERVICE_TOKEN } from '@app/audit/constants/di';
import type { AuditService } from '@app/audit/services/audit.service';
import { AuditWriter } from '@shared/audit';
import { HUMAN_RESOURCE_AUDIT_WRITER_TOKEN } from './constants/di';
export * from './constants/di';

/**
 * Registers the HR module's repository and services.
 *
 * @remarks
 * Employee creation flows through the user module's invitation pipeline
 * (service-to-service via `INVITATION_SERVICE_TOKEN`) and numbering flows
 * through the organization module's `HumanResourceNumberingService` — HR owns no auth
 * tables of its own (elysia-module rule 3.3).
 */
export function registerHumanResource(container: DependencyContainer): void {
	// P7-1: this module's audit writer (mandatory approvals use recordInTx).
	container.register(HUMAN_RESOURCE_AUDIT_WRITER_TOKEN, {
		useFactory: (c) => new AuditWriter(c.resolve<AuditService>(AUDIT_SERVICE_TOKEN)),
	});
	container.register(EMPLOYEE_REPOSITORY_TOKEN, {
		useClass: EmployeeRepository,
	});
	container.register(HUMAN_RESOURCE_CODE_NUMBERING_REPOSITORY_TOKEN, {
		useClass: HumanResourceCodeNumberingRepository,
	});
	container.register(HUMAN_RESOURCE_NUMBERING_SERVICE_TOKEN, {
		useClass: HumanResourceNumberingService,
	});
	container.register(EMPLOYEE_SERVICE_TOKEN, {
		useClass: EmployeeService,
	});
	container.register(EMPLOYEE_INVITE_SERVICE_TOKEN, {
		useClass: EmployeeInviteService,
	});
	container.register(INVITATION_EMPLOYEE_PORT_TOKEN, {
		useClass: InvitationEmployeeAdapter,
	});
	container.register(EXPORTED_HUMAN_RESOURCE_SERVICE_TOKEN, {
		useClass: ExportedEmployeeService,
	});

	// M08 stage 1 employee records.
	container.register(HR_PEOPLE_REPOSITORY_TOKEN, { useClass: HrPeopleRepository });
	container.register(ATTENDANCE_REPOSITORY_TOKEN, { useClass: AttendanceRepository });
	container.register(LEAVE_REPOSITORY_TOKEN, { useClass: LeaveRepository });
	container.register(TASK_REPOSITORY_TOKEN, { useClass: TaskRepository });
	container.register(SALARY_REPOSITORY_TOKEN, { useClass: SalaryRepository });
	container.register(HR_PEOPLE_SERVICE_TOKEN, { useClass: HrPeopleService });
	container.register(ATTENDANCE_SERVICE_TOKEN, { useClass: AttendanceService });
	container.register(LEAVE_SERVICE_TOKEN, { useClass: LeaveService });
	container.register(TASK_SERVICE_TOKEN, { useClass: TaskService });
	container.register(SALARY_SERVICE_TOKEN, { useClass: SalaryService });
	// B-44 (LK-1 to LK-7): daily work reports.
	container.register(WORK_REPORT_REPOSITORY_TOKEN, { useClass: WorkReportRepository });
	container.register(WORK_REPORT_SERVICE_TOKEN, { useClass: WorkReportService });
	// B-45 (KL-4): freelance pay recap.
	container.register(FREELANCE_PAY_SERVICE_TOKEN, { useClass: FreelancePayService });
	// M09-18 (KL-4): freelance wages paid from the recap, and the facade payment settles them through.
	container.register(FREELANCE_WAGE_REPOSITORY_TOKEN, { useClass: FreelanceWageRepository });
	container.register(FREELANCE_WAGE_SERVICE_TOKEN, { useClass: FreelanceWageService });
	container.register(EXPORTED_FREELANCE_WAGE_SERVICE_TOKEN, { useClass: ExportedFreelanceWageService });

	// Employee work schedule (ERP-0118).
	container.register(SCHEDULE_REPOSITORY_TOKEN, { useClass: ScheduleRepository });
	container.register(SCHEDULE_SERVICE_TOKEN, { useClass: ScheduleService });

	// Salary periods (ERP-0119).
	container.register(SALARY_PERIOD_REPOSITORY_TOKEN, { useClass: SalaryPeriodRepository });
	container.register(SALARY_PERIOD_SERVICE_TOKEN, { useClass: SalaryPeriodService });

	// Payday setting and the daily draft run (ERP-0120).
	container.register(HR_SETTINGS_REPOSITORY_TOKEN, { useClass: HrSettingsRepository });
	container.register(PAYROLL_SCHEDULE_SERVICE_TOKEN, { useClass: PayrollScheduleService });
	container.register(PAYROLL_STATUTORY_SERVICE_TOKEN, { useClass: PayrollStatutoryService });
	container.register(PAYROLL_DEDUCTION_SERVICE_TOKEN, { useClass: PayrollDeductionService });
	container.register(PAYROLL_CALCULATION_SERVICE_TOKEN, { useClass: PayrollCalculationService });
	container.register(EXPORTED_PAYROLL_SERVICE_TOKEN, { useClass: ExportedPayrollService });

	// Employee documents, the claim's personal data and the agreement PDF (ERP-0121).
	container.register(EMPLOYEE_ADDRESS_REPOSITORY_TOKEN, { useClass: EmployeeAddressRepository });
	container.register(AGREEMENT_PDF_QUEUE_TOKEN, { useClass: AgreementPdfQueue });
	container.register(EMPLOYEE_DOCUMENT_SERVICE_TOKEN, { useClass: EmployeeDocumentService });
	container.register(AGREEMENT_PDF_SERVICE_TOKEN, { useClass: AgreementPdfService });
	container.register(INVITATION_CLAIM_PORT_TOKEN, { useClass: InvitationClaimAdapter });

	// Payslips (ERP-0122).
	container.register(PAYSLIP_QUEUE_TOKEN, { useClass: PayslipPdfQueue });
	container.register(PAYSLIP_SERVICE_TOKEN, { useClass: PayslipService });

	// Employee portal self-service (Phase A).
	container.register(EMPLOYEE_PORTAL_RESOLVER_TOKEN, { useClass: EmployeePortalResolver });
	container.register(EMPLOYEE_PORTAL_SERVICE_TOKEN, { useClass: EmployeePortalService });
}
