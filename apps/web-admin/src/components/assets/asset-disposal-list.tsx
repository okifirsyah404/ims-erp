import { MoneyInput } from '@/components/money-input';
import {
	useMutation,
	useQuery,
	useQueryClient,
} from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { Ban, Check, Trash2 } from 'lucide-react';
import { RowActions } from '@/components/data-table/row-actions';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { toast } from '@/components/toast';
import {
	DISPOSAL_METHODS,
	disposalsQueryOptions,
	executeDisposal,
	approveDisposal,
	cancelDisposal,
	requestDisposal,
	type TAssetDisposal,
	type TDisposalMethod,
} from '@/lib/asset-api';
import { formatIdr, rupiahToMinor } from '@/lib/format';
import { usePermission } from '@/lib/use-permission';
import { AssetCombobox, type TAssetPick } from '@/components/assets/asset-combobox';
import { RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { acceptOrFocus, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';

/** The route API for `/assets/disposals` (validated search params). */
const routeApi = getRouteApi('/_authed/assets/disposals/');

const PAGE_SIZE = 20;

/**
 * Disposal workflow page (Phase A-4 / D21): list with approve / execute /
 * cancel actions per row, and a request-disposal dialog that picks an asset.
 */
export function AssetDisposalList() {
	const { t } = useTranslation(['assets', 'common']);
	const navigate = routeApi.useNavigate();
	const queryClient = useQueryClient();
	const search = routeApi.useSearch();
	const [requestOpen, setRequestOpen] = useState(false);
	const canDispose = usePermission('asset.dispose');

	const page = search.page ?? 1;
	const { data, isPending, isError, error } = useQuery({
		...disposalsQueryOptions({ page, limit: PAGE_SIZE }),
		placeholderData: (previous) => previous,
	});

	const invalidate = async () => {
		await queryClient.invalidateQueries({ queryKey: ['asset-disposals'] });
		await queryClient.invalidateQueries({ queryKey: ['assets'] });
	};

	/**
	 * M06-6 (OD6): approving or executing a disposal of a borrowed asset fails
	 * after the server cancelled it, so the list is refreshed on error too.
	 */
	const failAndRefresh = async (mutationError: Error) => {
		toast.error(mutationError.message);
		await invalidate();
	};

	const approve = useMutation({
		mutationFn: approveDisposal,
		onSuccess: async () => {
			toast.success(t('assets:disposals.approved'));
			await invalidate();
		},
		onError: failAndRefresh,
	});
	const execute = useMutation({
		mutationFn: executeDisposal,
		onSuccess: async () => {
			toast.success(t('assets:disposals.executed'));
			await invalidate();
		},
		onError: failAndRefresh,
	});
	const cancel = useMutation({
		mutationFn: cancelDisposal,
		onSuccess: async () => {
			toast.success(t('assets:disposals.cancelled'));
			await invalidate();
		},
		onError: (mutationError: Error) => toast.error(mutationError.message),
	});

	const columns = useMemo<
		ColumnDef<DataTableFeatures, TAssetDisposal, CellData>[]
	>(
		() => [
			{
				accessorKey: 'code',
				header: t('assets:disposals.code'),
				meta: { cellClassName: 'font-mono text-xs' },
			},
			{
				id: 'status',
				header: t('assets:disposals.status'),
				cell: ({ row }) => (
					<Badge variant='secondary'>
						{t(`assets:disposalStatus.${row.original.status}`)}
					</Badge>
				),
			},
			{
				id: 'method',
				header: t('assets:disposals.method'),
				cell: ({ row }) =>
					t(`assets:disposalMethod.${row.original.disposalMethod}`),
			},
			{
				id: 'proceeds',
				header: t('assets:disposals.proceeds'),
				cell: ({ row }) => formatIdr(row.original.proceedsAmount),
			},
			{
				id: 'actions',
				header: t('common:action.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => {
					const disposal = row.original;
					return (
						<RowActions
							label={t('common:action.actions')}
							actions={[
								{
									key: 'approve',
									label: t('assets:disposals.approve'),
									icon: Check,
									disabled: approve.isPending,
									hidden:
										!canDispose ||
										!(disposal.status === 'draft' || disposal.status === 'submitted'),
									onSelect: () => void approve.mutateAsync(disposal.id),
								},
								{
									key: 'execute',
									label: t('assets:disposals.execute'),
									icon: Trash2,
									destructive: true,
									disabled: execute.isPending,
									hidden: !canDispose || disposal.status !== 'approved',
									onSelect: () => void execute.mutateAsync(disposal.id),
								},
								{
									key: 'cancel',
									label: t('assets:disposals.cancel'),
									icon: Ban,
									destructive: true,
									disabled: cancel.isPending,
									hidden:
										!canDispose ||
										disposal.status === 'executed' ||
										disposal.status === 'cancelled',
									onSelect: () => void cancel.mutateAsync(disposal.id),
								},
							]}
						/>
					);
				},
			},
		],
		[approve, cancel, canDispose, execute, t],
	);

	if (isError) {
		return <ErrorState error={error} bordered />;
	}

	return (
		<div className='space-y-4'>
			<div className='flex flex-wrap items-center justify-between gap-3'>
				<div>
					<h1 className='text-xl font-semibold'>{t('assets:disposals.title')}</h1>
					<p className='text-sm text-muted-foreground'>
						{t('assets:disposals.description')}
					</p>
				</div>
				{canDispose ? (
					<Button onClick={() => setRequestOpen(true)}>
						<Trash2 data-icon='inline-start' />
						{t('assets:detail.dispose')}
					</Button>
				) : null}
			</div>

			<DataTableCard>
				{!isPending && (!data || data.data.length === 0) ? (
					<EmptyState
						icon={Trash2}
						title={t('assets:disposals.emptyTitle')}
						description={t('assets:disposals.empty')}
					/>
				) : (
					<DataTable
						columns={columns}
						data={data?.data ?? []}
						loading={isPending}
						getRowId={(row) => row.id}
					/>
				)}

				<PaginationControls
					meta={data?.meta}
					onPageChange={(next) =>
						void navigate({ search: (prev) => ({ ...prev, page: next }) })
					}
				/>
			</DataTableCard>

			{requestOpen ? (
				<RequestDisposalDialog onClose={() => setRequestOpen(false)} />
			) : null}
		</div>
	);
}

/**
 * Requests a disposal for a selected asset (creates a draft, D21).
 *
 * @remarks
 * P7-6 pattern (U-7e, F72): every field labelled, the asset a searchable
 * picker (no raw id), the asset checked on submit (the button is never
 * disabled for an empty pick), and a refused request kept on the dialog.
 */
function RequestDisposalDialog({ onClose }: { onClose: () => void }) {
	const { t } = useTranslation(['assets', 'common']);
	const queryClient = useQueryClient();
	const [asset, setAsset] = useState<TAssetPick | null>(null);
	const [method, setMethod] = useState<TDisposalMethod>('scrap');
	const [proceeds, setProceeds] = useState('0');
	const [errors, setErrors] = useState<TFormErrors>({});

	const request = useMutation({
		mutationFn: (assetId: string) =>
			requestDisposal(assetId, {
				disposalMethod: method,
				proceedsAmount: rupiahToMinor(proceeds) || 0,
			}),
		onSuccess: async () => {
			toast.success(t('assets:disposalRequested'));
			onClose();
			await queryClient.invalidateQueries({ queryKey: ['asset-disposals'] });
		},
	});

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent>
				<form
					noValidate
					className='flex flex-col gap-4'
					onSubmit={(event) => {
						event.preventDefault();
						const found: TFormErrors = {
							'disposal-asset': asset ? undefined : t('common:formError.required', { label: t('assets:toolSets.asset') }),
						};
						if (!acceptOrFocus(found, setErrors) || !asset) return;
						request.mutate(asset.id);
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('assets:form.disposeTitle')}</DialogTitle>
						<DialogDescription>{t('assets:form.disposeDescription')}</DialogDescription>
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={summaryItems(errors)} formMessage={request.error?.message} />
					<FormField id='disposal-asset' label={t('assets:toolSets.asset')} required error={errors['disposal-asset']}>
						<AssetCombobox
							id='disposal-asset'
							placeholder={t('assets:toolSets.pickAsset')}
							invalid={Boolean(errors['disposal-asset'])}
							value={asset}
							onChange={setAsset}
						/>
					</FormField>
					<FormField id='disposal-method' label={t('assets:disposals.method')} required>
						<Select
							value={method}
							onValueChange={(value: string | null) => setMethod(value as TDisposalMethod)}
						>
							<SelectTrigger id='disposal-method' className='w-full'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{DISPOSAL_METHODS.map((value) => (
									<SelectItem key={value} value={value}>
										{t(`assets:disposalMethod.${value}`)}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</FormField>
					<FormField id='disposal-proceeds' label={t('assets:form.proceedsAmount')} optional description={t('assets:form.proceedsHint')}>
						<MoneyInput id='disposal-proceeds' value={proceeds} onValueChange={setProceeds} />
					</FormField>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={request.isPending}>
							{t('assets:form.dispose')}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
