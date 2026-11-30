import type { TAccountDetail } from '@app/user/services/exported-user.service';
import { z } from 'zod';
import { organizationRoleSchema } from '@ims-erp/common';
import {
	EMPLOYMENT_STATUSES,
	EMPLOYMENT_TYPES,
	FREELANCE_RATE_TYPES,
	PLACEMENTS,
	WORK_TYPES,
	type TEmployeeSelect,
} from '@drizzle/schemas/human-resource.schema';
import type { TPaginationResult } from '@ims-erp/common';

/**
 * Request schemas for the employee API (`/hr/employees`, ERP-0034).
 *
 * @remarks
 * Parsed at the controller boundary before any service call. Business dates
 * are Jakarta `YYYY-MM-DD` strings, stored as instants at midnight.
 */

const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => (value ? value : null));

/** PTKP statuses (ERP-0138); `NULL` on the employee counts as TK/0. */
export const EMPLOYEE_PTKP_STATUSES = ['TK/0', 'TK/1', 'TK/2', 'TK/3', 'K/0', 'K/1', 'K/2', 'K/3'] as const;

/** Identity/contact fields a caller can set on create and update. */
export const employeeBaseSchema = z.object({
	employeeCode: z
		.string()
		.trim()
		.max(32)
		.nullish()
		.transform((value) => (value ? value : null)),
	fullName: z.string().trim().min(1).max(200),
	nickname: optionalText(100),
	gender: z.enum(['male', 'female']).nullish(),
	birthDate: z.iso.date().nullish(),
	birthPlace: optionalText(200),
	nationalId: optionalText(32),
	/** NPWP; private like the NIK (ERP-0138). */
	taxId: optionalText(32),
	ptkpStatus: z.enum(EMPLOYEE_PTKP_STATUSES).nullish(),
	bpjsHealthNumber: optionalText(32),
	bpjsEmploymentNumber: optionalText(32),
	maritalStatus: z
		.enum(['single', 'married', 'divorced', 'widowed'])
		.nullish(),
	email: z.email().max(320).nullish(),
	phone: optionalText(100),
	employmentStatus: z.enum(EMPLOYMENT_STATUSES).default('active'),
	employmentType: z.enum(EMPLOYMENT_TYPES).default('permanent'),
	workType: z.enum(WORK_TYPES).default('onsite'),
	/** B-45 (KL-1): office or field (default office). */
	placement: z.enum(PLACEMENTS).default('office'),
	/** B-45 (KL-4): freelance only; dropped for any other employment type. */
	freelanceRateType: z.enum(FREELANCE_RATE_TYPES).nullish(),
	/** B-45 (KL-4): IDR minor units per valid day; required when paid daily. */
	freelanceDailyRate: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullish(),
	hireDate: z.iso.date().nullish(),
	terminationDate: z.iso.date().nullish(),
	managerEmployeeId: z.uuid().nullish(),
});

/** Invite-first creation: employee fields plus the invitation payload. */
export const createEmployeeSchema = employeeBaseSchema.extend({
	/** Target organization; omit for a company-level employee (admins only). */
	organizationId: z.string().min(1).nullish(),
	/** Organization roles granted on claim (org path only; default `member`). */
	organizationRoles: z.array(organizationRoleSchema).min(1).optional(),
});

/**
 * Patch: everything optional, identity columns never change here.
 *
 * @remarks
 * B-45-F1: the defaulted fields are redeclared without their default, so a
 * patch that omits them leaves them as they are (`.partial()` alone kept the
 * defaults and reset employment status, type, work type and placement).
 */
export const updateEmployeeSchema = employeeBaseSchema.partial().extend({
	employmentStatus: z.enum(EMPLOYMENT_STATUSES).optional(),
	employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
	workType: z.enum(WORK_TYPES).optional(),
	placement: z.enum(PLACEMENTS).optional(),
	employeeCode: z
		.string()
		.trim()
		.min(1)
		.max(32)
		.nullish()
		.transform((value) => (value ? value : null)),
});

/** Sort fields of the employee table (a whitelist; never raw input in SQL). */
export const EMPLOYEE_SORT_FIELDS = ['fullName', 'employeeCode', 'hireDate', 'createdAt'] as const;

export const employeeListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1),
	limit: z.coerce.number().int().min(1).max(100).default(20),
	search: z.string().trim().max(100).optional(),
	status: z.enum(EMPLOYMENT_STATUSES).optional(),
	organizationId: z.string().min(1).optional(),
	/** `company` selects only company-level (`organization_id IS NULL`). */
	scope: z.enum(['all', 'organization', 'company']).default('all'),
	employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
	workType: z.enum(WORK_TYPES).optional(),
	placement: z.enum(PLACEMENTS).optional(),
	/** On `auth.users` (ERP-0034): resolved to user ids through the user module. */
	gender: z.enum(['male', 'female']).optional(),
	maritalStatus: z.enum(['single', 'married', 'divorced', 'widowed']).optional(),
	/** `yes`: has a login; `no`: no login (`user_id IS NULL`). */
	login: z.enum(['yes', 'no']).optional(),
	sortBy: z.enum(EMPLOYEE_SORT_FIELDS).default('fullName'),
	sortDir: z.enum(['asc', 'desc']).default('asc'),
});

export const idParamSchema = z.object({ id: z.uuid() });

/** Picker query: warehouse form asks for candidates of the linked orgs. */
export const employeePickerQuerySchema = z.object({
	organizationIds: z
		.string()
		.min(1)
		.transform((value) =>
			value
				.split(',')
				.map((id) => id.trim())
				.filter(Boolean),
		),
	search: z.string().trim().max(100).optional(),
	limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type TCreateEmployee = z.output<typeof createEmployeeSchema>;
export type TUpdateEmployee = z.output<typeof updateEmployeeSchema>;
export type TEmployeeListQuery = z.output<typeof employeeListQuerySchema>;

/**
 * Page settings and filters of the employee listing, plus the caller's scope.
 *
 * @remarks
 * `organizationIds`/`includeCompany` are resolved by the service from the
 * caller's context, not supplied by the client.
 */
export type TEmployeePaginationRequest = TEmployeeListQuery & {
	/** Restrict to these organization ids (null = company-level only). */
	organizationIds: string[] | null;
	/** Include company-level rows (organization_id IS NULL). */
	includeCompany: boolean;
	/** Only these user ids (a personal-field filter matched them); `null` = no such filter. */
	userIds?: string[] | null;
};
export type TEmployeePickerQuery = z.output<typeof employeePickerQuerySchema>;

/** Picker row: minimal dropdown payload. */
export type TEmployeePickerRow = {
	id: string;
	employeeCode: string;
	fullName: string;
	organizationId: string | null;
};

/** Employee as the API returns it (dates as ISO strings). */
export type TEmployeeDto = TEmployeeSelect & {
	createdAt: string;
	updatedAt: string;
	deletedAt: string | null;
	birthDate: string | null;
	hireDate: string | null;
	terminationDate: string | null;
	/**
	 * The linked login (`auth.users`), on the detail endpoint only: `null`
	 * when the employee has no login, absent on lists.
	 */
	account?: TAccountDetail | null;
	/** Avatar and handle of the login, on list rows (the table identity cell). */
	login?: { username: string | null; image: string | null } | null;
};

export type TEmployeePage = TPaginationResult<TEmployeeDto>;

/** L-12-D: invites an employee without a login (e.g. imported); email defaults to the record. */
export const inviteExistingEmployeeSchema = z.object({
	email: z.email().max(320).nullish(),
	organizationRoles: z.array(organizationRoleSchema).min(1).optional(),
});
