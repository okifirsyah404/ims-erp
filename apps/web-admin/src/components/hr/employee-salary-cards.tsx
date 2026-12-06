import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldGroup } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { Switch } from '@ims-erp/ui/components/switch';
import { useConfirm } from '@/components/confirm-dialog';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { FieldLabel } from '@/components/form/field-label';
import { MoneyInput } from '@/components/money-input';
import { toast } from '@/components/toast';
import { formatBusinessDate, formatIdr, minorToRupiah, rupiahToMinor, todayBusinessDate } from '@/lib/format';
import {
	createEmployeeBankAccount,
	createSalaryPeriod,
	EMPLOYEE_ACCOUNT_TYPES,
	employeeBankAccountsQueryOptions,
	removeEmployeeBankAccount,
	removeSalaryPeriod,
	salaryPeriodsQueryOptions,
	type TEmployeeBankAccount,
	type TEmployeeBankAccountInput,
	type TSalaryPeriodRow,
	updateEmployeeBankAccount,
	updateSalaryPeriod,
} from '@/lib/hr-records-api';
import { usePermission } from '@/lib/use-permission';

/** Runs a write, refreshes `queryKey`, toasts the outcome; `true` on success. */
function useRun(queryKey: readonly unknown[]) {
	const { t } = useTranslation('common');
	const queryClient = useQueryClient();
	const [busy, setBusy] = useState(false);
	const run = async (work: () => Promise<unknown>, done: string) => {
		setBusy(true);
		try {
			await work();
			await queryClient.invalidateQueries({ queryKey });
			toast.success(done);
			return true;
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : t('error.failed'));
			return false;
		} finally {
			setBusy(false);
		}
	};
	return { busy, run };
}

/**
 * Salary periods of an employee (ERP-0119): base salary and fixed allowances
 * per effective period. A new period closes the current one; only the
 * active period is edited and only the latest is deleted (the server
 * enforces both). Reading `payroll.read`; a new period `payroll.create`;
 * editing and deleting `payroll.update`.
 */
export function SalaryPeriodsCard({ employeeId }: { employeeId: string }) {
	const { t, i18n } = useTranslation(['hr', 'common']);
	const canCreate = usePermission('payroll.create');
	const canUpdate = usePermission('payroll.update');
	const confirm = useConfirm();
	const query = useQuery(salaryPeriodsQueryOptions(employeeId));
	const { busy, run } = useRun(['hr', 'salary-periods', employeeId]);
	/** `undefined` closed, `null` a new period, a row = editing its amounts. */
	const [editing, setEditing] = useState<TSalaryPeriodRow | null | undefined>(undefined);
	const latestId = query.data?.[0]?.id;

	const columns = useMemo<ColumnDef<DataTableFeatures, TSalaryPeriodRow, CellData>[]>(
		() => [
			{
				id: 'effective',
				header: t('hr:salaryPeriod.effective'),
				meta: { cellClassName: 'whitespace-nowrap' },
				cell: ({ row }) =>
					`${formatBusinessDate(row.original.effectiveFrom, i18n.language)} – ${
						row.original.effectiveTo ? formatBusinessDate(row.original.effectiveTo, i18n.language) : t('hr:salaryPeriod.ongoing')
					}`,
			},
			{
				accessorKey: 'baseSalary',
				header: t('hr:salaryPeriod.base'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => formatIdr(row.original.baseSalary),
			},
			{
				accessorKey: 'fixedAllowances',
				header: t('hr:salaryPeriod.allowances'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => formatIdr(row.original.fixedAllowances),
			},
			{
				// U-21 (RU-16): the employee's own overtime rate, when set.
				id: 'overtimeRate',
				header: t('hr:salaryPeriod.overtimeRateShort'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => (row.original.overtimeHourlyRate != null ? formatIdr(row.original.overtimeHourlyRate) : <span className='text-muted-foreground'>—</span>),
			},
			{
				id: 'status',
				header: t('hr:field.status'),
				cell: ({ row }) => (
					<Badge variant={row.original.isActive ? 'default' : 'outline'}>
						{row.original.isActive ? t('hr:salaryPeriod.active') : t('hr:salaryPeriod.closed')}
					</Badge>
				),
			},
			{
				id: 'actions',
				header: t('common:action.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RowActions
						label={t('hr:salaryPeriod.actions')}
						disabled={busy}
						actions={[
							{
								key: 'edit',
								label: t('hr:salaryPeriod.edit'),
								icon: Pencil,
								hidden: !(canUpdate && row.original.isActive),
								onSelect: () => setEditing(row.original),
							},
							{
								key: 'delete',
								label: t('hr:salaryPeriod.delete'),
								icon: Trash2,
								destructive: true,
								hidden: !(canUpdate && row.original.id === latestId),
								onSelect: async () => {
									if (
										await confirm({
											title: t('hr:salaryPeriod.deleteConfirm'),
											description: t('hr:salaryPeriod.deleteConfirmDescription'),
											destructive: true,
										})
									) {
										void run(() => removeSalaryPeriod(row.original.id), t('hr:salaryPeriod.deleted'));
									}
								},
							},
						]}
					/>
				),
			},
		],
		[busy, canUpdate, confirm, i18n.language, latestId, run, t],
	);

	return (
		<Card className='lg:col-span-2'>
			<CardHeader>
				<CardTitle>{t('hr:salaryPeriod.title')}</CardTitle>
				{canCreate && (
					<CardAction>
						<Button size='sm' variant='outline' onClick={() => setEditing(null)}>
							<Plus data-icon='inline-start' />
							{t('hr:salaryPeriod.new')}
						</Button>
					</CardAction>
				)}
			</CardHeader>
			<CardContent className='text-sm'>
				{query.isError ? (
					<ErrorState error={query.error} size='sm' />
				) : (
					<DataTable
						columns={columns}
						data={query.data ?? []}
						getRowId={(row) => row.id}
						loading={query.isPending}
						empty={<EmptyState title={t('hr:salaryPeriod.none')} size='sm' />}
					/>
				)}
			</CardContent>
			{editing !== undefined && (
				<SalaryPeriodDialog key={editing?.id ?? 'new'} employeeId={employeeId} row={editing} busy={busy} run={run} onClose={() => setEditing(undefined)} />
			)}
		</Card>
	);
}

function SalaryPeriodDialog({
	employeeId,
	row,
	busy,
	run,
	onClose,
}: {
	employeeId: string;
	row: TSalaryPeriodRow | null;
	busy: boolean;
	run: (work: () => Promise<unknown>, done: string) => Promise<boolean>;
	onClose: () => void;
}) {
	const { t } = useTranslation(['hr', 'common']);
	const [effectiveFrom, setEffectiveFrom] = useState(row?.effectiveFrom ?? todayBusinessDate());
	const [base, setBase] = useState(row ? minorToRupiah(row.baseSalary) : '');
	const [allowances, setAllowances] = useState(row ? minorToRupiah(row.fixedAllowances) : '0');
	/** U-21 (RU-16): optional; empty = the company rate or the PP 35/2021 formula. */
	const [overtimeRate, setOvertimeRate] = useState(row?.overtimeHourlyRate != null ? minorToRupiah(row.overtimeHourlyRate) : '');

	return (
		<Dialog open onOpenChange={(next) => !next && onClose()}>
			<DialogContent>
				<form
					onSubmit={async (event) => {
						event.preventDefault();
						const amounts = { baseSalary: rupiahToMinor(base), fixedAllowances: rupiahToMinor(allowances), overtimeHourlyRate: overtimeRate ? rupiahToMinor(overtimeRate) : null };
						const done = await run(
							() => (row ? updateSalaryPeriod(row.id, amounts) : createSalaryPeriod(employeeId, { effectiveFrom, ...amounts })),
							row ? t('hr:salaryPeriod.updated') : t('hr:salaryPeriod.created'),
						);
						if (done) onClose();
					}}
				>
					<DialogHeader>
						<DialogTitle>{row ? t('hr:salaryPeriod.edit') : t('hr:salaryPeriod.new')}</DialogTitle>
					</DialogHeader>
					<FieldGroup className='py-4'>
						<Field>
							<FieldLabel htmlFor='period-from'>{t('hr:salaryPeriod.effectiveFrom')}</FieldLabel>
							<DatePicker id='period-from' required disabled={!!row} value={effectiveFrom} onChange={setEffectiveFrom} />
							<FieldDescription>{row ? t('hr:salaryPeriod.dateLocked') : t('hr:salaryPeriod.closesPrevious')}</FieldDescription>
						</Field>
						<div className='grid gap-4 sm:grid-cols-2'>
							<Field>
								<FieldLabel htmlFor='period-base'>{t('hr:salaryPeriod.base')}</FieldLabel>
								<MoneyInput id='period-base' required value={base} onValueChange={setBase} />
							</Field>
							<Field>
								<FieldLabel htmlFor='period-allowances'>{t('hr:salaryPeriod.allowances')}</FieldLabel>
								<MoneyInput id='period-allowances' value={allowances} onValueChange={setAllowances} />
							</Field>
							<Field className='sm:col-span-2'>
								<FieldLabel htmlFor='period-overtime-rate' optional>
									{t('hr:salaryPeriod.overtimeRate')}
								</FieldLabel>
								<MoneyInput id='period-overtime-rate' value={overtimeRate} onValueChange={setOvertimeRate} />
								<FieldDescription>{t('hr:salaryPeriod.overtimeRateHint')}</FieldDescription>
							</Field>
						</div>
					</FieldGroup>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={busy || !base || !effectiveFrom}>
							{t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

/**
 * Salary payee accounts of an employee (ERP-0119). Finance owns them
 * (`/finance/employee-bank-accounts`); the number is masked without
 * `employee.read_private`. The first account is primary; making another one
 * primary moves the role. Writing needs `payroll.update`.
 */
export function BankAccountsCard({ employeeId, fullName }: { employeeId: string; fullName: string }) {
	const { t } = useTranslation(['hr', 'common']);
	const canUpdate = usePermission('payroll.update');
	const canReadPrivate = usePermission('employee.read_private');
	const canEdit = canUpdate && canReadPrivate;
	const confirm = useConfirm();
	const query = useQuery(employeeBankAccountsQueryOptions(employeeId));
	const { busy, run } = useRun(['hr', 'bank-accounts', employeeId]);
	const [editing, setEditing] = useState<TEmployeeBankAccount | null | undefined>(undefined);

	const inputOf = (row: TEmployeeBankAccount, patch: Partial<TEmployeeBankAccountInput> = {}): TEmployeeBankAccountInput => ({
		accountType: row.accountType,
		bankName: row.bankName ?? '',
		bankCode: row.bankCode,
		accountNumber: row.accountNumber ?? '',
		accountHolder: row.accountHolder ?? '',
		isPrimary: row.isPrimary,
		isActive: row.isActive,
		...patch,
	});

	const columns = useMemo<ColumnDef<DataTableFeatures, TEmployeeBankAccount, CellData>[]>(
		() => [
			{
				id: 'bank',
				header: t('hr:bank.name'),
				cell: ({ row }) => (
					<>
						<div>{row.original.bankName}</div>
						<div className='text-xs text-muted-foreground'>{t(`hr:bank.type.${row.original.accountType}`)}</div>
					</>
				),
			},
			{
				accessorKey: 'accountNumber',
				header: t('hr:bank.number'),
				meta: { cellClassName: 'font-mono' },
			},
			{ accessorKey: 'accountHolder', header: t('hr:bank.holder') },
			{
				id: 'status',
				header: t('hr:field.status'),
				meta: { cellClassName: 'space-x-1' },
				cell: ({ row }) => (
					<>
						{row.original.isPrimary && <Badge>{t('hr:bank.primary')}</Badge>}
						{!row.original.isActive && <Badge variant='outline'>{t('hr:bank.inactive')}</Badge>}
					</>
				),
			},
			{
				id: 'actions',
				header: t('common:action.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RowActions
						label={t('hr:bank.actions')}
						disabled={busy}
						actions={[
							{
								key: 'primary',
								label: t('hr:bank.makePrimary'),
								icon: Star,
								hidden: !canEdit || row.original.isPrimary,
								onSelect: () =>
									void run(() => updateEmployeeBankAccount(row.original.id, inputOf(row.original, { isPrimary: true })), t('hr:bank.saved')),
							},
							{
								key: 'edit',
								label: t('hr:bank.edit'),
								icon: Pencil,
								hidden: !canEdit,
								onSelect: () => setEditing(row.original),
							},
							{
								key: 'delete',
								label: t('hr:bank.delete'),
								icon: Trash2,
								destructive: true,
								hidden: !canEdit,
								onSelect: async () => {
									if (await confirm({ title: t('hr:bank.deleteConfirm'), destructive: true })) {
										void run(() => removeEmployeeBankAccount(row.original.id), t('hr:bank.deleted'));
									}
								},
							},
						]}
					/>
				),
			},
		],
		[busy, canEdit, confirm, inputOf, run, t],
	);

	return (
		<Card className='lg:col-span-2'>
			<CardHeader>
				<CardTitle>{t('hr:bank.title')}</CardTitle>
				{canEdit && (
					<CardAction>
						<Button size='sm' variant='outline' onClick={() => setEditing(null)}>
							<Plus data-icon='inline-start' />
							{t('hr:bank.add')}
						</Button>
					</CardAction>
				)}
			</CardHeader>
			<CardContent className='text-sm'>
				{query.isError ? (
					<ErrorState error={query.error} size='sm' />
				) : (
					<DataTable
						columns={columns}
						data={query.data ?? []}
						getRowId={(row) => row.id}
						loading={query.isPending}
						empty={<EmptyState title={t('hr:bank.none')} size='sm' />}
					/>
				)}
			</CardContent>
			{editing !== undefined && (
				<BankAccountDialog
					key={editing?.id ?? 'new'}
					employeeId={employeeId}
					fullName={fullName}
					row={editing}
					busy={busy}
					run={run}
					onClose={() => setEditing(undefined)}
				/>
			)}
		</Card>
	);
}

function BankAccountDialog({
	employeeId,
	fullName,
	row,
	busy,
	run,
	onClose,
}: {
	employeeId: string;
	fullName: string;
	row: TEmployeeBankAccount | null;
	busy: boolean;
	run: (work: () => Promise<unknown>, done: string) => Promise<boolean>;
	onClose: () => void;
}) {
	const { t } = useTranslation(['hr', 'common']);
	const [draft, setDraft] = useState<TEmployeeBankAccountInput>({
		accountType: row?.accountType ?? 'bank',
		bankName: row?.bankName ?? '',
		bankCode: row?.bankCode ?? null,
		accountNumber: row?.accountNumber ?? '',
		accountHolder: row?.accountHolder ?? fullName,
		isPrimary: row?.isPrimary ?? false,
		isActive: row?.isActive ?? true,
	});
	const set = (patch: Partial<TEmployeeBankAccountInput>) => setDraft((current) => ({ ...current, ...patch }));

	return (
		<Dialog open onOpenChange={(next) => !next && onClose()}>
			{/* U-14 (D7): two columns of fields need more than the default width. */}
			<DialogContent className='sm:max-w-xl'>
				<form
					onSubmit={async (event) => {
						event.preventDefault();
						const done = await run(
							() => (row ? updateEmployeeBankAccount(row.id, draft) : createEmployeeBankAccount(employeeId, draft)),
							t('hr:bank.saved'),
						);
						if (done) onClose();
					}}
				>
					<DialogHeader>
						<DialogTitle>{row ? t('hr:bank.edit') : t('hr:bank.add')}</DialogTitle>
					</DialogHeader>
					<FieldGroup className='py-4'>
						<div className='grid gap-4 sm:grid-cols-2'>
							<Field>
								<FieldLabel htmlFor='bank-type'>{t('hr:bank.accountType')}</FieldLabel>
								<Select value={draft.accountType} onValueChange={(value: string | null) => set({ accountType: (value ?? 'bank') as TEmployeeBankAccountInput['accountType'] })}>
									<SelectTrigger id='bank-type' className='w-full'>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{EMPLOYEE_ACCOUNT_TYPES.map((value) => (
											<SelectItem key={value} value={value}>
												{t(`hr:bank.type.${value}`)}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</Field>
							<Field>
								<FieldLabel htmlFor='bank-name'>{t('hr:bank.name')}</FieldLabel>
								<Input id='bank-name' required maxLength={100} value={draft.bankName} onChange={(event) => set({ bankName: event.target.value })} />
							</Field>
							<Field>
								<FieldLabel htmlFor='bank-number'>{t('hr:bank.number')}</FieldLabel>
								<Input
									id='bank-number'
									required
									inputMode='numeric'
									maxLength={50}
									value={draft.accountNumber}
									onChange={(event) => set({ accountNumber: event.target.value.replace(/[^0-9 -]/g, '') })}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor='bank-holder'>{t('hr:bank.holder')}</FieldLabel>
								<Input id='bank-holder' required maxLength={200} value={draft.accountHolder} onChange={(event) => set({ accountHolder: event.target.value })} />
							</Field>
						</div>
						<label className='flex items-center gap-2 text-sm' htmlFor='bank-primary'>
							<Switch id='bank-primary' checked={draft.isPrimary} onCheckedChange={(checked: boolean) => set({ isPrimary: checked })} />
							{t('hr:bank.primaryHint')}
						</label>
						<label className='flex items-center gap-2 text-sm' htmlFor='bank-active'>
							<Switch id='bank-active' checked={draft.isActive} onCheckedChange={(checked: boolean) => set({ isActive: checked })} />
							{t('hr:bank.activeLabel')}
						</label>
					</FieldGroup>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={busy || !draft.bankName.trim() || draft.accountNumber.trim().length < 3 || !draft.accountHolder.trim()}>
							{t('hr:bank.save')}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
