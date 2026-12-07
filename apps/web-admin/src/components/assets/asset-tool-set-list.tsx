import {
	useMutation,
	useQuery,
	useQueryClient,
} from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import {
	Card,
	CardContent,
	CardFooter,
	CardHeader,
	CardTitle,
} from '@ims-erp/ui/components/card';
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import { Input } from '@ims-erp/ui/components/input';
import { Package, Plus } from 'lucide-react';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { Skeleton } from '@ims-erp/ui/components/skeleton';
import { toast } from '@/components/toast';
import { AssetCombobox, type TAssetPick } from '@/components/assets/asset-combobox';
import { RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { OptionCombobox } from '@/components/form/option-combobox';
import {
	addToolSetItem,
	assetsQueryOptions,
	createToolSet,
	removeToolSetItem,
	toolSetDetailQueryOptions,
	toolSetsQueryOptions,
	type TToolSet,
} from '@/lib/asset-api';
import { focusControl } from '@/lib/form-validation';
import { usePermission } from '@/lib/use-permission';

/** The route API for `/assets/tool-sets` (validated search params). */
const routeApi = getRouteApi('/_authed/assets/tool-sets/');

const PAGE_SIZE = 12;

/**
 * Tool sets page (Phase A-4 / D11): kit list with create dialog and
 * add/remove item actions.
 */
export function AssetToolSetList() {
	const { t } = useTranslation(['assets', 'common']);
	const navigate = routeApi.useNavigate();
	const search = routeApi.useSearch();
	const [createOpen, setCreateOpen] = useState(false);
	const [addItemTarget, setAddItemTarget] = useState<TToolSet | null>(null);
	const [removeTarget, setRemoveTarget] = useState<TToolSet | null>(null);
	const canCreate = usePermission('asset.create');
	const canUpdate = usePermission('asset.update');

	const page = search.page ?? 1;
	const { data, isPending, isError, error } = useQuery({
		...toolSetsQueryOptions({ page, limit: PAGE_SIZE }),
		placeholderData: (previous) => previous,
	});

	if (isError) {
		return <ErrorState error={error} bordered />;
	}

	return (
		<div className='space-y-4'>
			<div className='flex flex-wrap items-center justify-between gap-3'>
				<div>
					<h1 className='text-xl font-semibold'>{t('assets:toolSets.title')}</h1>
					<p className='text-sm text-muted-foreground'>
						{t('assets:toolSets.description')}
					</p>
				</div>
				{canCreate ? (
					<Button onClick={() => setCreateOpen(true)}>
						<Plus className='size-4' data-icon='inline-start' />
						{t('assets:toolSets.new')}
					</Button>
				) : null}
			</div>

			{isPending ? (
				<div className='grid gap-4 sm:grid-cols-2 lg:grid-cols-3'>
					{Array.from({ length: 3 }, (_, index) => (
						<Card key={index}>
							<CardHeader>
								<Skeleton className='h-5 w-1/2' />
								<Skeleton className='h-3 w-1/3' />
							</CardHeader>
							<CardContent>
								<Skeleton className='h-4 w-1/4' />
							</CardContent>
						</Card>
					))}
				</div>
			) : !data || data.data.length === 0 ? (
				<EmptyState
					icon={Package}
					title={t('assets:toolSets.emptyTitle')}
					description={t('assets:toolSets.empty')}
					bordered
				/>
			) : (
				<div className='grid gap-4 sm:grid-cols-2 lg:grid-cols-3'>
					{data.data.map((toolSet) => (
						<Card key={toolSet.id}>
							<CardHeader>
								<CardTitle>{toolSet.name}</CardTitle>
								<p className='font-mono text-xs text-muted-foreground'>
									{toolSet.code}
								</p>
							</CardHeader>
							<CardContent className='text-sm'>
								{t(`assets:toolSetStatus.${toolSet.status}`)}
							</CardContent>
							<CardFooter className='justify-end gap-2'>
								{canUpdate ? (
									<>
										<Button
											size='sm'
											variant='outline'
											onClick={() => setAddItemTarget(toolSet)}
										>
											{t('assets:toolSets.addItem')}
										</Button>
										<Button
											size='sm'
											variant='ghost'
											onClick={() => setRemoveTarget(toolSet)}
										>
											{t('assets:toolSets.removeItem')}
										</Button>
									</>
								) : null}
							</CardFooter>
						</Card>
					))}
				</div>
			)}

			<PaginationControls
				meta={data?.meta}
				onPageChange={(next) =>
					void navigate({ search: (prev) => ({ ...prev, page: next }) })
				}
			/>

			{createOpen ? <CreateToolSetDialog onClose={() => setCreateOpen(false)} /> : null}
			{addItemTarget ? (
				<AddToolSetItemDialog toolSet={addItemTarget} onClose={() => setAddItemTarget(null)} />
			) : null}
			{removeTarget ? (
				<RemoveToolSetItemDialog toolSet={removeTarget} onClose={() => setRemoveTarget(null)} />
			) : null}
		</div>
	);
}

/**
 * Creates a tool set (TST-KIT code minted server-side). P7-6 pattern (U-7e,
 * F71): a labelled, required name checked on submit (the button is never
 * disabled for an empty name), Save as the action, and a refused save kept
 * on the dialog.
 */
function CreateToolSetDialog({ onClose }: { onClose: () => void }) {
	const { t } = useTranslation(['assets', 'common']);
	const queryClient = useQueryClient();
	const [name, setName] = useState('');
	const [nameError, setNameError] = useState<string | null>(null);

	const create = useMutation({
		mutationFn: () => createToolSet({ name: name.trim() }),
		onSuccess: async () => {
			toast.success(t('assets:toolSets.created'));
			onClose();
			await queryClient.invalidateQueries({ queryKey: ['asset-tool-sets'] });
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
						if (!name.trim()) {
							setNameError(t('common:formError.required', { label: t('assets:toolSets.name') }));
							focusControl('tool-set-name');
							return;
						}
						setNameError(null);
						create.mutate();
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('assets:toolSets.new')}</DialogTitle>
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={[]} formMessage={create.error?.message} />
					<FormField id='tool-set-name' label={t('assets:toolSets.name')} required error={nameError}>
						<Input
							id='tool-set-name'
							maxLength={200}
							aria-invalid={Boolean(nameError)}
							value={name}
							onChange={(event) => setName(event.target.value)}
						/>
					</FormField>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={create.isPending}>
							{create.isPending ? t('common:action.saving') : t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

/** Adds a registered asset (searchable picker, U-7e) to a tool set. */
function AddToolSetItemDialog({
	toolSet,
	onClose,
}: {
	toolSet: TToolSet;
	onClose: () => void;
}) {
	const { t } = useTranslation(['assets', 'common']);
	const queryClient = useQueryClient();
	const [asset, setAsset] = useState<TAssetPick | null>(null);
	const [assetError, setAssetError] = useState<string | null>(null);

	const add = useMutation({
		mutationFn: (assetId: string) => addToolSetItem(toolSet.id, assetId),
		onSuccess: async () => {
			toast.success(t('assets:toolSets.itemAdded'));
			onClose();
			await queryClient.invalidateQueries({ queryKey: ['asset-tool-sets'] });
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
						if (!asset) {
							setAssetError(t('common:formError.required', { label: t('assets:toolSets.asset') }));
							focusControl('tool-set-asset');
							return;
						}
						setAssetError(null);
						add.mutate(asset.id);
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('assets:toolSets.addItem')}</DialogTitle>
						<DialogDescription>{toolSet.name}</DialogDescription>
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={[]} formMessage={add.error?.message} />
					<FormField id='tool-set-asset' label={t('assets:toolSets.asset')} required error={assetError}>
						<AssetCombobox
							id='tool-set-asset'
							placeholder={t('assets:toolSets.pickAsset')}
							invalid={Boolean(assetError)}
							value={asset}
							onChange={setAsset}
						/>
					</FormField>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={add.isPending}>
							{t('assets:toolSets.add')}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

/**
 * Removes an item from a tool set: the user picks one of the set's items by
 * name instead of typing a row id (U-7e, F71).
 */
function RemoveToolSetItemDialog({
	toolSet,
	onClose,
}: {
	toolSet: TToolSet;
	onClose: () => void;
}) {
	const { t } = useTranslation(['assets', 'common']);
	const queryClient = useQueryClient();
	const detail = useQuery(toolSetDetailQueryOptions(toolSet.id));
	const assets = useQuery(assetsQueryOptions({ page: 1, limit: 100 }));
	const [rowId, setRowId] = useState('');
	const [rowError, setRowError] = useState<string | null>(null);
	const names = new Map((assets.data?.data ?? []).map((asset) => [asset.id, `${asset.code} - ${asset.name}`]));
	const options = (detail.data?.items ?? []).map((item, index) => ({
		id: item.id,
		label: names.get(item.itemId) ?? t('assets:toolSets.itemNumber', { number: index + 1 }),
	}));

	const remove = useMutation({
		mutationFn: () => removeToolSetItem(toolSet.id, rowId),
		onSuccess: async () => {
			toast.success(t('assets:toolSets.itemRemoved'));
			onClose();
			await queryClient.invalidateQueries({ queryKey: ['asset-tool-sets'] });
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
						if (!rowId) {
							setRowError(t('common:formError.required', { label: t('assets:toolSets.item') }));
							focusControl('tool-set-item');
							return;
						}
						setRowError(null);
						remove.mutate();
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('assets:toolSets.removeItemTitle')}</DialogTitle>
						<DialogDescription>{toolSet.name}</DialogDescription>
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={[]} formMessage={remove.error?.message} />
					<FormField
						id='tool-set-item'
						label={t('assets:toolSets.item')}
						required
						description={detail.data && options.length === 0 ? t('assets:toolSets.noItems') : undefined}
						error={rowError}
					>
						<OptionCombobox
							id='tool-set-item'
							placeholder={t('assets:toolSets.pickItem')}
							invalid={Boolean(rowError)}
							options={options}
							value={rowId}
							onChange={setRowId}
						/>
					</FormField>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' variant='destructive' disabled={remove.isPending}>
							{t('assets:toolSets.removeItem')}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
