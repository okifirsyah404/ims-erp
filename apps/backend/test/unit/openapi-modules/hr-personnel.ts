import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 14a: employees, people, employee documents, the employee portal, attendance and schedules. */
export const hrPersonnel: TOpenApiModule = {
	name: 'hr-personnel',
	load: async () => {
		const { EmployeeController } = await import('../../../src/app/human-resource/controllers/employee.controller');
		const { HrPeopleController } = await import('../../../src/app/human-resource/controllers/people.controller');
		const { EmployeeDocumentController, AgreementRenderController } = await import('../../../src/app/human-resource/controllers/employee-document.controller');
		const { MyPortalAccessController, EmployeePortalController } = await import('../../../src/app/human-resource/controllers/employee-portal.controller');
		const { AttendanceController } = await import('../../../src/app/human-resource/controllers/attendance.controller');
		const { ScheduleController } = await import('../../../src/app/human-resource/controllers/schedule.controller');
		const { HumanResourceCodeNumberingController } = await import('../../../src/app/human-resource/controllers/code-numbering.controller');
		return [
			EmployeeController.plugin(),
			HrPeopleController.plugin(),
			EmployeeDocumentController.plugin(),
			AgreementRenderController.plugin(),
			MyPortalAccessController.plugin(),
			EmployeePortalController.plugin(),
			AttendanceController.plugin(),
			ScheduleController.plugin(),
			HumanResourceCodeNumberingController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [
		'post /human-resources/employees/{id}/restore',
		'post /human-resources/employees/{id}/documents/{documentId}/void',
		'post /human-resources/employees/{id}/documents/{documentId}/regenerate-pdf',
		'post /human-resources/me/attendance/check-in',
		'post /human-resources/me/attendance/check-out',
		'post /human-resources/me/leave/{id}/cancel',
	],
};
