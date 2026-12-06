import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { useDeferredValue, useMemo, useState } from 'react';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@ims-erp/ui/components/native-select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { Plus, Wrench } from 'lucide-react';
import { getRouteApi, Link } from '@tanstack/react-router';

import { AssetCombobox, type TAssetPick } from '@/components/assets/asset-combobox';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { MoneyInput } from '@/components/money-input';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { toast } from '@/components/toast';
import {
	assetsQueryOptions,
	assetDetailQueryOptions,
	logMaintenance,
	type TAssetMaintenance,
} from '@/lib/asset-api';
import { formatBusinessDate, formatIdr, rupiahToMinor } from '@/lib/format';
import { focusControl } from '@/lib/form-validation';
import { usePermission } from '@/lib/use-permission';

/** The route API for `/assets/service-records` (validated search params). */
const routeApi = getRouteApi('/_authed/assets/service-records/');

const MAINTENANCE_TYPES = ['preventive', 'corrective', 'calibration', 'inspection'] as const;
const MAINTENANCE_STATUSES = ['scheduled', 'in_progress', 'completed', 'cancelled'] as const;

/** One table row: a service record with the asset it belongs to. */
type TServiceRow = TAssetMaintenance & { assetCode: string; assetName: string };

/**
 * Service records page (Phase A-4, U-10 D4): one table of service records
 * with an Asset column, a search and a "log service" action.
 *
 * @remarks
 * The operations API exposes service records per asset only
 * (`GET /inventory/items/:id/history`), so the page reads one page of assets
 * (searched by code or name on the server) and lists the records of those
 * assets in a single table. Pagination therefore walks assets, not records.
 */
export function AssetServiceRecordList() {
	const { t, i18n } = useTranslation(['assets', 'common']);
	const navigate = routeApi.useNavigate();
	const search = routeApi.useSearch();
	const canLog = usePermission('asset.maintain');
	const [query, setQuery] = useState('');
	const [logging, setLogging] = useState(false);
	const deferred = useDeferredValue(query.trim());

	const page = search.page ?? 1;
	const assets = useQuery({
		...assetsQueryOptions({ page, limit: 10, search: deferred || undefined }),
		placeholderData: (previous) => previous,
	});
	const details = useQueries({
		queries: (assets.data?.data ?? []).map((asset) => assetDetailQueryOptions(asset.id)),
	});
	const detailsPending = details.some((detail) => detail.isPending);
	const rows = useMemo<TServiceRow[]>(
		() =>
			details.flatMap((detail) => {
				const item = detail.data?.item;
				if (!item) return [];
				return detail.data!.history.maintenances.map((record) => ({ ...record, assetCode: item.code, assetName: item.name }));
			}),
		[details],
	);

	const columns = useMemo<ColumnDef<DataTableFeatures, TServiceRow, CellData>[]>(
		() => [
			{
				id: 'asset',
				accessorFn: (row) => row.assetName,
				header: t('assets:service.asset'),
				meta: { cellClassName: 'whitespace-normal' },
				cell: ({ row }) => (
					<div>
						<Link
							to='/assets/register/$assetId'
							params={{ assetId: row.original.itemId }}
							className='font-medium underline-offset-4 hover:underline'
						>
							{row.original.assetName}
						</Link>
						<div className='font-mono text-xs text-muted-foreground'>{row.original.assetCode}</div>
					</div>
				),
			},
			{
				accessorKey: 'code',
				header: t('assets:service.code'),
				meta: { cellClassName: 'font-mono text-xs' },
			},
			{
				id: 'maintenanceType',
				accessorFn: (row) => t(`maintenanceType.${row.maintenanceType}`),
				header: t('assets:service.type'),
				cell: ({ row }) => t(`maintenanceType.${row.original.maintenanceType}`),
			},
			{
				id: 'date',
				accessorFn: (row) => row.performedDate ?? row.scheduledDate ?? '',
				header: t('assets:service.date'),
				cell: ({ row }) =>
					formatBusinessDate(row.original.performedDate ?? row.original.scheduledDate, i18n.language),
			},
			{
				id: 'vendor',
				accessorFn: (row) => row.vendorName ?? '',
				header: t('assets:service.vendor'),
				cell: ({ row }) => row.original.vendorName ?? '—',
			},
			{
				id: 'cost',
				accessorFn: (row) => row.cost,
				header: t('assets:service.cost'),
				meta: { align: 'right' },
				cell: ({ row }) => formatIdr(row.original.cost),
			},
			{
				id: 'status',
				accessorFn: (row) => row.status,
				header: t('assets:service.status'),
				cell: ({ row }) => (
					<Badge variant='secondary'>
						{t(`assets:maintenanceStatus.${row.original.status}` as 'assets:maintenanceStatus.scheduled')}
					</Badge>
				),
			},
		],
		[i18n.language, t],
	);

	return (
		<div className='flex flex-col gap-4'>
			<div className='flex flex-wrap items-start justify-between gap-2'>
				<div>
					<h1 className='text-2xl font-bold'>{t('assets:service.title')}</h1>
					<p className='text-sm text-muted-foreground'>{t('assets:service.description')}</p>
				</div>
				{canLog && (
					<Button onClick={() => setLogging(true)}>
						<Plus data-icon='inline-start' />
						{t('assets:service.new')}
					</Button>
				)}
			</div>
			<Input
				type='search'
				className='w-72'
				aria-label={t('assets:service.search')}
				placeholder={t('assets:service.search')}
				value={query}
				onChange={(event) => {
					setQuery(event.target.value);
					if (page !== 1) void navigate({ search: (prev) => ({ ...prev, page: undefined }) });
				}}
			/>

			{assets.isError ? (
				<ErrorState error={assets.error} bordered />
			) : (
				<DataTableCard>
					<DataTable
						columns={columns}
						data={rows}
						getRowId={(row) => row.id}
						loading={assets.isPending || detailsPending}
						sortable
						empty={
							<EmptyState
								icon={Wrench}
								size='sm'
								title={t('assets:service.emptyTitle')}
								description={t('assets:service.empty')}
							/>
						}
					/>
					<PaginationControls
						meta={assets.data?.meta}
						onPageChange={(next) => void navigate({ search: (prev) => ({ ...prev, page: next }) })}
					/>
				</DataTableCard>
			)}
			{logging && <ServiceRecordDialog onClose={() => setLogging(false)} />}
		</div>
	);
}

/** Field errors of the log-service dialog, by control id. */
type TServiceErrors = Partial<Record<'service-asset' | 'service-cost', string>>;

/**
 * Log a service record (U-10 D4) with the P7-6 form pattern: `*` on the
 * asset, Save never disabled, errors under the field and summed up at the
 * top, a refused save kept on the form. Mounted only while open.
 */
export function ServiceRecordDialog({ onClose }: { onClose: () => void }) {
	const { t } = useTranslation(['assets', 'common']);
	const queryClient = useQueryClient();
	const [asset, setAsset] = useState<TAssetPick | null>(null);
	const [maintenanceType, setMaintenanceType] = useState<TAssetMaintenance['maintenanceType']>('preventive');
	const [status, setStatus] = useState<TAssetMaintenance['status']>('scheduled');
	const [scheduledDate, setScheduledDate] = useState('');
	const [performedDate, setPerformedDate] = useState('');
	const [vendorName, setVendorName] = useState('');
	const [cost, setCost] = useState('');
	const [nextServiceDate, setNextServiceDate] = useState('');
	const [description, setDescription] = useState('');
	const [errors, setErrors] = useState<TServiceErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const save = useMutation({
		mutationFn: () =>
			logMaintenance(asset!.id, {
				maintenanceType,
				status,
				scheduledDate: scheduledDate || null,
				performedDate: performedDate || null,
				vendorName: vendorName.trim() || null,
				cost: cost ? rupiahToMinor(cost) : 0,
				nextServiceDate: nextServiceDate || null,
				description: description.trim() || null,
			}),
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: ['assets'] });
			toast.success(t('assets:service.saved'));
			onClose();
		},
		onError: (error: Error) => setFormMessage(error.message),
	});

	function validate(): TServiceErrors {
		const next: TServiceErrors = {};
		if (!asset) next['service-asset'] = t('common:formError.required', { label: t('assets:service.asset') });
		return next;
	}

	const summary: TSummaryItem[] = Object.entries(errors).flatMap(([id, text]) => (text ? [{ id, text }] : []));

	return (
		<FormDialog open onOpenChange={(next) => !next && onClose()} title={t('assets:service.new')} className='sm:max-w-2xl'>
			<form
				noValidate
				className='flex flex-col gap-4 pt-2'
				onSubmit={(event) => {
					event.preventDefault();
					setFormMessage(null);
					const found = validate();
					setErrors(found);
					const first = Object.keys(found)[0];
					if (first) return focusControl(first);
					save.mutate();
				}}
			>
				<RequiredLegend />
				<FormErrorSummary items={summary} formMessage={formMessage} />
				<Field data-invalid={errors['service-asset'] ? true : undefined}>
					<FieldLabel htmlFor='service-asset' required>
						{t('assets:service.asset')}
					</FieldLabel>
					<AssetCombobox
						id='service-asset'
						value={asset}
						onChange={setAsset}
						placeholder={t('assets:service.assetPlaceholder')}
						invalid={Boolean(errors['service-asset'])}
					/>
					{errors['service-asset'] && <FieldError>{errors['service-asset']}</FieldError>}
				</Field>
				<div className='grid gap-4 sm:grid-cols-2'>
					<Field>
						<FieldLabel htmlFor='service-type'>{t('assets:service.type')}</FieldLabel>
						<NativeSelect
							id='service-type'
							className='w-full'
							value={maintenanceType}
							onChange={(event) => setMaintenanceType(event.target.value as TAssetMaintenance['maintenanceType'])}
						>
							{MAINTENANCE_TYPES.map((value) => (
								<NativeSelectOption key={value} value={value}>
									{t(`assets:maintenanceType.${value}`)}
								</NativeSelectOption>
							))}
						</NativeSelect>
					</Field>
					<Field>
						<FieldLabel htmlFor='service-status'>{t('assets:service.status')}</FieldLabel>
						<NativeSelect
							id='service-status'
							className='w-full'
							value={status}
							onChange={(event) => setStatus(event.target.value as TAssetMaintenance['status'])}
						>
							{MAINTENANCE_STATUSES.map((value) => (
								<NativeSelectOption key={value} value={value}>
									{t(`assets:maintenanceStatus.${value}`)}
								</NativeSelectOption>
							))}
						</NativeSelect>
						<FieldDescription>{t('assets:service.statusHint')}</FieldDescription>
					</Field>
					<Field>
						<FieldLabel htmlFor='service-scheduled' optional>
							{t('assets:service.scheduledDate')}
						</FieldLabel>
						<DatePicker id='service-scheduled' value={scheduledDate} onChange={setScheduledDate} />
					</Field>
					<Field>
						<FieldLabel htmlFor='service-performed' optional>
							{t('assets:service.performedDate')}
						</FieldLabel>
						<DatePicker id='service-performed' value={performedDate} onChange={setPerformedDate} />
					</Field>
					<Field>
						<FieldLabel htmlFor='service-vendor' optional>
							{t('assets:service.vendor')}
						</FieldLabel>
						<Input id='service-vendor' maxLength={200} value={vendorName} onChange={(event) => setVendorName(event.target.value)} />
					</Field>
					<Field>
						<FieldLabel htmlFor='service-cost' optional>
							{t('assets:service.cost')}
						</FieldLabel>
						<MoneyInput id='service-cost' value={cost} onValueChange={setCost} />
					</Field>
					<Field>
						<FieldLabel htmlFor='service-next' optional>
							{t('assets:service.nextServiceDate')}
						</FieldLabel>
						<DatePicker id='service-next' value={nextServiceDate} onChange={setNextServiceDate} />
					</Field>
				</div>
				<Field>
					<FieldLabel htmlFor='service-notes' optional>
						{t('assets:service.notes')}
					</FieldLabel>
					<Textarea id='service-notes' rows={3} maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} />
				</Field>
				<DialogFooter>
					<Button type='button' variant='outline' onClick={onClose}>
						{t('common:action.cancel')}
					</Button>
					<Button type='submit' disabled={save.isPending}>
						{save.isPending ? t('common:action.saving') : t('common:action.save')}
					</Button>
				</DialogFooter>
			</form>
		</FormDialog>
	);
}
