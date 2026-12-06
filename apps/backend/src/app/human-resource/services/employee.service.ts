import { assertImportFile, cellsOf, ImportFileError, MAX_IMPORT_ROWS, readRows, rowIssues, templateWorkbook, type TImportResult, type TRowError } from '@shared/import';
import type { z } from 'zod';
import { employeeBaseSchema } from '../contracts/hr.contract';
import { inTransaction, type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import type { AuditWriter } from '@shared/audit';
import { collectPages } from '@shared/export/list-export';
import { recordExport } from '@shared/export/record-export';
import type { TEmployeeInsert, TEmployeeSelect } from '@drizzle/schemas/human-resource.schema';
import type { TTx } from '@drizzle/types';
import { inject, injectable } from 'tsyringe';
import { EXPORTED_USER_SERVICE_TOKEN } from '@app/user/constants/di';
import type { ExportedUserService } from '@app/user/services/exported-user.service';
import { HUMAN_RESOURCE_NUMBERING_SERVICE_TOKEN } from '../constants/di';
import type { HumanResourceNumberingService } from './human-resource-numbering.service';
import { USER_PERSONAL_FIELDS_PORT_TOKEN } from '@app/user/constants/di';
import type { IUserPersonalFieldsPort } from '@app/user/contracts/user-personal-fields.port';
import { EMPLOYEE_INVITE_SERVICE_TOKEN, EMPLOYEE_REPOSITORY_TOKEN, HUMAN_RESOURCE_AUDIT_WRITER_TOKEN } from '../constants/di';
import type { EmployeeInviteService } from './employee-invite.service';
import type { IEmployeeRepository } from '../contracts/employee.repository.interface';
import type {
	TEmployeeDto,
	TEmployeeListQuery,
	TEmployeePage,
	TEmployeePickerRow,
	TUpdateEmployee,
} from '../contracts/hr.contract';
import {
	CompanyEmployeeForbiddenError,
	EmployeeEmailTakenError,
	EmployeeInviteError,
	EmployeeNotFoundError,
	EmployeeRestoreConflictError,
} from '../errors/hr.errors';

/** Audit/actor context carried from the controller's `erp` guard. */
export type TEmployeeActor = {
	userId: string;
	email: string;
	ip?: string | null;
	userAgent?: string | null;
};

/** Who is calling: org-scoped member or a platform admin without an org. */
export type TEmployeeContext = {
	actor: TEmployeeActor;
	/** `null` for platform admins operating outside any organization. */
	organizationId: string | null;
	/** Platform admin bypasses the company-level management restriction. */
	isPlatformAdmin: boolean;
	/** Organization-level `employee:*` grant decided by `erpGuard`. */
	canManage: boolean;
	/**
	 * `employee:read_private` (M08 owner decision 2026-11-07): without it the
	 * NIK is masked on reads and never written back on updates. Absent = allowed
	 * (internal callers).
	 */
	canReadPrivate?: boolean;
};

/** The NIK shown to a caller without `employee:read_private`. */
function masked(ctx: TEmployeeContext, dto: TEmployeeDto): TEmployeeDto {
	if (ctx.canReadPrivate !== false) return dto;
	return { ...dto, nationalId: maskTail(dto.nationalId ?? null), taxId: maskTail(dto.taxId ?? null) } as TEmployeeDto;
}

import { jakartaDate, personalPatchFrom, toRow, withPersonalFields, freelanceFields } from './employee.mappers';
import { maskTail } from '../utils/hr';

/**
 * Employee master data (ERP-0034).
 *
 * @remarks
 * **Invite-first creation** (locked decision): every employee is born from
 * an invitation — `HrService.create` calls the user module's invitation
 * pipeline, which pre-creates the `auth.users` row, and stores the returned
 * user id as `hr.employees.user_id`. There is no employee without a login.
 *
 * **Company-level employees** (`organization_id IS NULL`) are a permanent,
 * valid state (ADR-0011 global master data pattern): every `employee:read`
 * holder sees them, and only platform admins (or owners) manage them.
 *
 * **Roles**: the employee row carries none. Permissions come exclusively
 * from the caller's Better Auth organization membership.
 */
/** L-12-D: columns of the employee import template, in order. */
export const EMPLOYEE_IMPORT_COLUMNS = ['kode', 'nama', 'panggilan', 'email', 'telepon', 'nik', 'npwp', 'ptkp', 'bpjs_kesehatan', 'bpjs_ketenagakerjaan', 'jenis', 'tipe_kerja', 'penempatan', 'tanggal_masuk'] as const;

/** Employment type words a sheet may use (Indonesian or the stored value). */
const EMPLOYMENT_TYPE_WORDS: Record<string, string> = { '': 'permanent', tetap: 'permanent', permanent: 'permanent', kontrak: 'contract', contract: 'contract', percobaan: 'probation', probation: 'probation', magang: 'internship', internship: 'internship', 'alih daya': 'outsourced', alih_daya: 'outsourced', outsourced: 'outsourced', freelance: 'freelance' };

/** Placement words (B-45). */
const PLACEMENT_WORDS: Record<string, string> = { '': 'office', kantor: 'office', office: 'office', lapangan: 'field', field: 'field' };

@injectable()
export class EmployeeService {
	constructor(
		@inject(EMPLOYEE_REPOSITORY_TOKEN)
		private readonly repository: IEmployeeRepository,
		@inject(HUMAN_RESOURCE_NUMBERING_SERVICE_TOKEN)
		private readonly numbering: HumanResourceNumberingService,
		@inject(USER_PERSONAL_FIELDS_PORT_TOKEN)
		private readonly personalFields: IUserPersonalFieldsPort,
		@inject(EMPLOYEE_INVITE_SERVICE_TOKEN)
		private readonly inviteService: EmployeeInviteService,
		/** The linked login on the detail screen; optional for tests that never read it. */
		@inject(EXPORTED_USER_SERVICE_TOKEN)
		private readonly users?: Pick<ExportedUserService, 'accountDetail'> & Partial<Pick<ExportedUserService, 'summaries'>>,
		/** M12-16-D: list exports are audited. */
		@inject(HUMAN_RESOURCE_AUDIT_WRITER_TOKEN)
		private readonly audit?: Pick<AuditWriter, 'record' | 'recordInTx'>,
		@inject(TRANSACTION_RUNNER_TOKEN)
		private readonly transactions?: ITransactionRunner,
	) {}

	/**
	 * M12-16-D: every employee the list shows with these filters (up to the
	 * export limit), masked like the list, audited as `export.performed`.
	 */
	async exportEmployees(ctx: TEmployeeContext, query: Omit<TEmployeeListQuery, 'page' | 'limit'>) {
		const rows = await collectPages((page, limit) => this.list(ctx, { ...query, page, limit } as TEmployeeListQuery));
		await recordExport(this.audit, this.transactions, { actor: ctx.actor, list: 'employees', rows: rows.length, organizationId: ctx.organizationId, filters: query });
		return rows;
	}

	/**
	 * Lists employees visible to the caller: their organization's rows plus
	 * company-level rows (`organization_id IS NULL`).
	 */
	async list(ctx: TEmployeeContext, query: TEmployeeListQuery): Promise<TEmployeePage> {
		const organizationIds = ctx.organizationId ? [ctx.organizationId] : [];
		// Gender and marital status live on auth.users: the user module turns them into user ids.
		const personalFilter = query.gender || query.maritalStatus;
		const userIds =
			personalFilter && this.personalFields.findUserIds
				? await this.personalFields.findUserIds({ gender: query.gender, maritalStatus: query.maritalStatus })
				: null;
		const page = await this.repository.paginate({
			...query,
			// "Organization level" without an explicit organization means the caller's own.
			organizationId: query.organizationId ?? (query.scope === 'organization' ? (ctx.organizationId ?? undefined) : undefined),
			organizationIds,
			includeCompany: true,
			userIds,
		});
		const [data, logins] = await Promise.all([
			Promise.all(page.data.map((row) => this.withPersonal(row))),
			this.users?.summaries ? this.users.summaries(page.data.flatMap((row) => (row.userId ? [row.userId] : []))) : Promise.resolve(new Map()),
		]);
		return {
			meta: page.meta,
			data: data.map((dto) => {
				const login = dto.userId ? logins.get(dto.userId) : undefined;
				return { ...masked(ctx, dto), login: login ? { username: login.username, image: login.image } : null };
			}),
		};
	}

	/** One employee; a non-admin only sees own-org or company-level rows. */
	async get(ctx: TEmployeeContext, id: string): Promise<TEmployeeDto> {
		const row = await this.repository.findById(id);
		if (!row) throw new EmployeeNotFoundError();
		if (
			row.organizationId !== null &&
			row.organizationId !== ctx.organizationId &&
			!ctx.isPlatformAdmin
		) {
			throw new EmployeeNotFoundError();
		}
		const [dto, account] = await Promise.all([
			this.withPersonal(row).then((value) => masked(ctx, value)),
			row.userId && this.users ? this.users.accountDetail(row.userId) : Promise.resolve(null),
		]);
		return { ...dto, account };
	}

	/** Joins personal fields from `auth.users` onto an employee row. */
	private withPersonal(row: TEmployeeSelect): Promise<TEmployeeDto> {
		return withPersonalFields(this.personalFields, row);
	}

	/**
	 * Invite-first creation: one step that (1) resolves the target org,
	 * (2) reserves the employee code, (3) runs the invitation pipeline
	 * (pre-creating the user), and (4) inserts the employee row linked to
	 * the pre-created user.
	 *
	 * @remarks
	 * The invitation pre-creates the user even before the invite is claimed,
	 * so the employee record exists — with a responsible person reachable by
	 * email — from the moment the invite is sent.
	 */
	async create(
		ctx: TEmployeeContext,
		body: import('../contracts/hr.contract').TCreateEmployee,
	): Promise<TEmployeeDto> {
		const organizationId = body.organizationId ?? null;
		if (organizationId === null && !ctx.isPlatformAdmin) {
			throw new CompanyEmployeeForbiddenError();
		}
		if (
			organizationId !== null &&
			ctx.organizationId !== null &&
			organizationId !== ctx.organizationId
		) {
			// Org-scoped callers can only create employees in their own org.
			throw new CompanyEmployeeForbiddenError();
		}
		if (!body.email) {
			throw new EmployeeInviteError('An email is required to invite the employee');
		}
		if (await this.repository.findByEmail(body.email)) {
			throw new EmployeeEmailTakenError();
		}

		const employeeCode = body.employeeCode ?? (await this.nextCode());
		if (await this.repository.codeTaken(organizationId, employeeCode)) {
			throw new EmployeeEmailTakenError();
		}

		// Manager must exist and be visible to the caller's org (or company).
		if (body.managerEmployeeId) {
			const ok = await this.repository.managerExists(
				body.managerEmployeeId,
				organizationId,
			);
			if (!ok) throw new EmployeeNotFoundError();
		}

		// Invite and insert happen in EmployeeInviteService (owns rollback).
		return (await this.inviteService.invite(
			{
				email: body.email,
				name: body.fullName,
				organizationId: organizationId ?? undefined,
				organizationRoles: body.organizationRoles,
				employee: body,
			},
			{
				userId: ctx.actor.userId,
				email: ctx.actor.email,
				ip: ctx.actor.ip ?? undefined,
				userAgent: ctx.actor.userAgent ?? undefined,
			},
		)).employee;
	}

	/** The employee import template (L-12-D): headers and one example row. */
	employeeTemplate(): Promise<Uint8Array> {
		return templateWorkbook('Karyawan', [...EMPLOYEE_IMPORT_COLUMNS], [
			['', 'Budi Santoso', 'Budi', 'budi@contoh.co.id', '081234567890', '3171234567890001', '', 'TK/0', '', '', 'tetap', 'onsite', 'kantor', '2026-01-05'],
		]);
	}

	/**
	 * Imports employees from a filled template (L-12-D, NM-1): all rows or
	 * none, into the caller's organization, **without a login**: each one is
	 * invited later from its page (`inviteExisting`). Freelancers need a rate
	 * and are added from the form. Personal fields that live on the login
	 * (gender, birth date, marital status) are filled after the invite.
	 */
	async importEmployees(ctx: TEmployeeContext, file: unknown): Promise<TImportResult> {
		const organizationId = ctx.organizationId;
		if (organizationId === null) throw new CompanyEmployeeForbiddenError();
		const rows = await readRows(assertImportFile(file));
		if (rows.length === 0) throw new ImportFileError('empty');
		if (rows.length > MAX_IMPORT_ROWS) throw new ImportFileError('tooMany');
		const errors: TRowError[] = [];
		const valid: { row: number; body: z.output<typeof employeeBaseSchema> }[] = [];
		const seenCode = new Set<string>();
		const seenEmail = new Set<string>();
		for (const { row, cells: raw } of rows) {
			const cells = cellsOf(EMPLOYEE_IMPORT_COLUMNS, raw);
			const parsed = employeeBaseSchema.safeParse({
				employeeCode: cells.kode,
				fullName: cells.nama,
				nickname: cells.panggilan || null,
				email: cells.email || null,
				phone: cells.telepon || null,
				nationalId: cells.nik || null,
				taxId: cells.npwp || null,
				ptkpStatus: cells.ptkp ? cells.ptkp.toUpperCase() : null,
				bpjsHealthNumber: cells.bpjs_kesehatan || null,
				bpjsEmploymentNumber: cells.bpjs_ketenagakerjaan || null,
				employmentType: EMPLOYMENT_TYPE_WORDS[cells.jenis.toLowerCase()] ?? cells.jenis,
				workType: cells.tipe_kerja === '' ? undefined : cells.tipe_kerja.toLowerCase(),
				placement: PLACEMENT_WORDS[cells.penempatan.toLowerCase()] ?? cells.penempatan,
				hireDate: cells.tanggal_masuk || null,
			});
			if (!parsed.success) {
				errors.push(
					...rowIssues(
						row,
						parsed.error,
						{ fullName: cells.nama, email: cells.email, ptkpStatus: cells.ptkp, employmentType: cells.jenis, workType: cells.tipe_kerja, placement: cells.penempatan, hireDate: cells.tanggal_masuk, employeeCode: cells.kode },
						{ fullName: 'nameInvalid', email: 'emailInvalid', ptkpStatus: 'ptkpInvalid', employmentType: 'typeInvalid', workType: 'workTypeInvalid', placement: 'placementInvalid', hireDate: 'dateInvalid', employeeCode: 'codeInvalid' },
					),
				);
				continue;
			}
			const body = parsed.data;
			if (body.employmentType === 'freelance') {
				errors.push({ row, code: 'freelanceNotImported', value: cells.jenis });
				continue;
			}
			if (body.employeeCode && seenCode.has(body.employeeCode.toUpperCase())) errors.push({ row, code: 'duplicate', value: cells.kode });
			if (body.email && seenEmail.has(body.email.toLowerCase())) errors.push({ row, code: 'duplicate', value: cells.email });
			if (body.employeeCode) seenCode.add(body.employeeCode.toUpperCase());
			if (body.email) seenEmail.add(body.email.toLowerCase());
			valid.push({ row, body });
		}
		for (const { row, body } of valid) {
			if (body.employeeCode && (await this.repository.codeTaken(organizationId, body.employeeCode))) errors.push({ row, code: 'codeTaken', value: body.employeeCode });
			if (body.email && (await this.repository.findByEmail(body.email))) errors.push({ row, code: 'emailTaken', value: body.email });
		}
		if (errors.length > 0) return { imported: 0, errors: errors.sort((a, b) => a.row - b.row) };
		await inTransaction(this.transactions, async (tx) => {
			for (const { body } of valid) {
				const employeeCode = body.employeeCode ?? (await this.nextCode(tx));
				await this.repository.insert({ ...toRow(body), employeeCode, organizationId, userId: null, createdAt: new Date() }, tx);
			}
		});
		return { imported: valid.length, errors: [] };
	}

	/**
	 * L-12-D: sends the invitation of an employee without a login (an
	 * imported one) and links the login. The email comes from the body or the
	 * employee record; organization roles follow the invite ladder (checked
	 * by the controller).
	 */
	async inviteExisting(ctx: TEmployeeContext, id: string, body: { email?: string | null; organizationRoles?: import('../contracts/hr.contract').TCreateEmployee['organizationRoles'] }): Promise<TEmployeeDto> {
		const row = await this.repository.findById(id);
		if (!row) throw new EmployeeNotFoundError();
		if (row.organizationId === null && !ctx.isPlatformAdmin) throw new CompanyEmployeeForbiddenError();
		if (row.organizationId !== null && ctx.organizationId !== null && row.organizationId !== ctx.organizationId) throw new EmployeeNotFoundError();
		if (row.userId) throw new EmployeeInviteError('The employee already has a login');
		const email = (body.email ?? row.email ?? '').trim().toLowerCase();
		if (!email) throw new EmployeeInviteError('An email is required to invite the employee');
		const holder = await this.repository.findByEmail(email);
		if (holder && holder.id !== row.id) throw new EmployeeEmailTakenError();
		const { employee } = await this.inviteService.inviteExisting(row, email, body.organizationRoles, {
			userId: ctx.actor.userId,
			email: ctx.actor.email,
			ip: ctx.actor.ip ?? undefined,
			userAgent: ctx.actor.userAgent ?? undefined,
		});
		return this.withPersonal(employee).then((dto) => masked(ctx, dto));
	}

	/** Patch of mutable fields; identity columns (`user_id`, org) never change. */
	async update(
		ctx: TEmployeeContext,
		id: string,
		body: TUpdateEmployee,
	): Promise<TEmployeeDto> {
		const row = await this.repository.findById(id);
		if (!row) throw new EmployeeNotFoundError();
		if (row.organizationId === null && !ctx.isPlatformAdmin) {
			throw new CompanyEmployeeForbiddenError();
		}
		if (
			row.organizationId !== null &&
			ctx.organizationId !== null &&
			row.organizationId !== ctx.organizationId
		) {
			throw new EmployeeNotFoundError();
		}

		const employeeCode = body.employeeCode ?? undefined;
		if (employeeCode !== undefined && employeeCode !== null && (await this.repository.codeTaken(row.organizationId, employeeCode, id))) {
			throw new EmployeeEmailTakenError();
		}
		if (body.managerEmployeeId) {
			const ok = await this.repository.managerExists(body.managerEmployeeId, row.organizationId);
			if (!ok) throw new EmployeeNotFoundError();
		}

		const patch: Partial<TEmployeeInsert> = {
			...(body.employeeCode !== undefined && body.employeeCode !== null ? { employeeCode: body.employeeCode } : {}),
			...(body.fullName !== undefined ? { fullName: body.fullName } : {}),
			...(body.nickname !== undefined ? { nickname: body.nickname } : {}),
			...(body.nationalId !== undefined && ctx.canReadPrivate !== false ? { nationalId: body.nationalId } : {}),
			...(body.taxId !== undefined && ctx.canReadPrivate !== false ? { taxId: body.taxId } : {}),
			...(body.ptkpStatus !== undefined ? { ptkpStatus: body.ptkpStatus } : {}),
			...(body.bpjsHealthNumber !== undefined ? { bpjsHealthNumber: body.bpjsHealthNumber } : {}),
			...(body.bpjsEmploymentNumber !== undefined ? { bpjsEmploymentNumber: body.bpjsEmploymentNumber } : {}),
			...(body.email !== undefined ? { email: body.email } : {}),
			...(body.phone !== undefined ? { phone: body.phone } : {}),
			...(body.employmentStatus !== undefined ? { employmentStatus: body.employmentStatus } : {}),
			...(body.employmentType !== undefined ? { employmentType: body.employmentType } : {}),
			...(body.workType !== undefined ? { workType: body.workType } : {}),
			...(body.placement !== undefined ? { placement: body.placement } : {}),
			// B-45: the freelance pay fields follow the employment type after the patch.
			...(body.employmentType !== undefined || body.freelanceRateType !== undefined || body.freelanceDailyRate !== undefined
				? freelanceFields({
						employmentType: body.employmentType ?? row.employmentType,
						freelanceRateType: body.freelanceRateType !== undefined ? body.freelanceRateType : row.freelanceRateType,
						freelanceDailyRate: body.freelanceDailyRate !== undefined ? body.freelanceDailyRate : row.freelanceDailyRate,
					})
				: {}),
			...(body.hireDate !== undefined ? { hireDate: jakartaDate(body.hireDate) } : {}),
			...(body.terminationDate !== undefined ? { terminationDate: jakartaDate(body.terminationDate) } : {}),
			...(body.managerEmployeeId !== undefined ? { managerEmployeeId: body.managerEmployeeId } : {}),
		};
		const updated = await this.repository.update(id, patch);
		if (!updated) throw new EmployeeNotFoundError();
		if (row.userId) {
			await this.personalFields.update(row.userId, personalPatchFrom(body));
		}
		return this.withPersonal(updated).then((dto) => masked(ctx, dto));
	}

	/** Soft delete. Company-level rows need a platform admin. */
	async archive(ctx: TEmployeeContext, id: string): Promise<void> {
		const row = await this.repository.findById(id);
		if (!row) throw new EmployeeNotFoundError();
		if (row.organizationId === null && !ctx.isPlatformAdmin) {
			throw new CompanyEmployeeForbiddenError();
		}
		if (
			row.organizationId !== null &&
			ctx.organizationId !== null &&
			row.organizationId !== ctx.organizationId
		) {
			throw new EmployeeNotFoundError();
		}
		await this.repository.softDelete(id);
	}

	/**
	 * Brings an archived employee back to the lists (U-14, decision RU-7).
	 *
	 * @remarks
	 * The same scope rule as {@link archive}: company-level rows are
	 * admin-only, another organization's row is "not found". The live unique
	 * indexes (code per organization, one employee per login) skip archived
	 * rows, so a newer employee may hold the code or login meanwhile: that is
	 * refused instead of failing on the index.
	 *
	 * @throws EmployeeNotFoundError When no archived employee is visible under the id
	 * @throws CompanyEmployeeForbiddenError When a non-admin restores a company-level row
	 * @throws EmployeeRestoreConflictError When a live employee holds its code or login
	 */
	async restore(ctx: TEmployeeContext, id: string): Promise<TEmployeeDto> {
		const row = await this.repository.findArchivedById(id);
		if (!row) throw new EmployeeNotFoundError();
		if (row.organizationId === null && !ctx.isPlatformAdmin) {
			throw new CompanyEmployeeForbiddenError();
		}
		if (row.organizationId !== null && ctx.organizationId !== null && row.organizationId !== ctx.organizationId) {
			throw new EmployeeNotFoundError();
		}
		const codeTaken = row.employeeCode ? await this.repository.codeTaken(row.organizationId, row.employeeCode, row.id) : false;
		const loginTaken = row.userId ? (await this.repository.findByUserId(row.userId)) !== null : false;
		if (codeTaken || loginTaken) throw new EmployeeRestoreConflictError();
		const restored = await this.repository.restore(id);
		if (!restored) throw new EmployeeNotFoundError();
		return masked(ctx, await this.withPersonal(restored));
	}

	/**
	 * Warehouse PIC dropdown: candidates from the given linked orgs plus
	 * company-level employees.
	 */
	async picker(
		organizationIds: string[],
		search: string | undefined,
		limit: number,
	): Promise<TEmployeePickerRow[]> {
		return this.repository.picker(organizationIds, search, limit);
	}

	/** Reserves the next `EMP-xxxxx` from the shared numbering service. */
	private async nextCode(tx?: TTx): Promise<string> {
		return this.numbering.next('employee', tx);
	}
}

export type { TEmployeeDto };
