import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Layers, X } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Field, FieldDescription } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { EmptyState } from '@/components/empty-state';
import { SearchableSelect } from '@/components/inventory/searchable-select';
import { listProducts, type TProductComponent } from '@/lib/inventory-api';
import { itemDetailLink } from '@/lib/item-routes';
import { MAX_COMPOSITION_LINES, parseQuantity, type TCompositionDraft } from '@/lib/product-composition';

/** Read-only composition of a product on its detail page. */
export function ProductCompositionPanel({
	components,
}: {
	components: readonly TProductComponent[];
}) {
	const { t } = useTranslation(['product']);
	const columns = useMemo<ColumnDef<DataTableFeatures, TProductComponent, CellData>[]>(
		() => [
			{
				accessorKey: 'code',
				header: t('product:composition.code'),
				meta: { cellClassName: 'font-mono text-xs' },
			},
			{
				id: 'name',
				header: t('product:composition.name'),
				cell: ({ row }) => (
					<>
						<Link {...itemDetailLink(row.original.productKind, row.original.componentId)} className='hover:underline'>
							{row.original.name}
						</Link>
						{row.original.isArchived && (
							<Badge variant='outline' className='ml-2'>
								{t('product:composition.archived')}
							</Badge>
						)}
					</>
				),
			},
			{
				id: 'kind',
				header: t('product:items.kind'),
				cell: ({ row }) => t(`product:kind.${row.original.productKind}`),
			},
			{
				id: 'quantity',
				header: t('product:composition.quantity'),
				meta: { align: 'right' },
				cell: ({ row }) => `${Number(row.original.quantity)} ${row.original.unitLabel}`,
			},
		],
		[t],
	);

	return (
		<div className='flex flex-col gap-3'>
			<DataTable
				columns={columns}
				data={[...components]}
				getRowId={(line) => line.id}
				empty={
					<EmptyState
						icon={Layers}
						title={t('product:composition.empty')}
						description={t('product:composition.emptyHint')}
					/>
				}
			/>
		</div>
	);
}

/**
 * Editor of a product's composition inside the create/edit form.
 *
 * @remarks
 * Controlled: the form owns the drafts and saves them with
 * `saveProductComponents` once the product exists. Candidates are searched
 * on the server (components and materials together); rows already added are
 * left out of the options.
 */
export function ProductCompositionEditor({
	value,
	onChange,
	disabled = false,
}: {
	value: TCompositionDraft[];
	onChange: (next: TCompositionDraft[]) => void;
	disabled?: boolean;
}) {
	const { t } = useTranslation(['product']);
	const [term, setTerm] = useState('');
	const onSearch = useCallback((next: string) => setTerm(next), []);

	const candidates = useQuery({
		queryKey: ['composition-candidates', term] as const,
		queryFn: async () => {
			const [components, materials] = await Promise.all(
				(['component', 'material'] as const).map((productKind) =>
					listProducts({ productKind, search: term || undefined, activeOnly: true, limit: 10 }),
				),
			);
			return [...(components?.data ?? []), ...(materials?.data ?? [])];
		},
	});

	const taken = new Set(value.map((line) => line.componentId));
	const options = (candidates.data ?? [])
		.filter((item) => !taken.has(item.id))
		.map((item) => ({ value: item.id, label: `${item.code} - ${item.name}` }));

	function add(componentId: string | null) {
		const item = candidates.data?.find((row) => row.id === componentId);
		if (!item || value.length >= MAX_COMPOSITION_LINES) return;
		onChange([
			...value,
			{
				componentId: item.id,
				code: item.code,
				name: item.name,
				productKind: item.productKind,
				unitLabel: item.unitLabel,
				quantity: '1',
			},
		]);
	}

	return (
		<Field>
			<div className='flex flex-col gap-2'>
				{value.map((line, index) => (
					<div key={line.componentId} className='flex items-center gap-2'>
						<div className='min-w-0 flex-1 truncate text-sm'>
							<span className='font-mono text-xs text-muted-foreground'>{line.code}</span> {line.name}
							<span className='ml-2 text-xs text-muted-foreground'>{t(`product:kind.${line.productKind}`)}</span>
						</div>
						<Input
							inputMode='decimal'
							className='w-24'
							aria-label={t('product:composition.quantity')}
							aria-invalid={parseQuantity(line.quantity) === null}
							value={line.quantity}
							disabled={disabled}
							onChange={(event) =>
								onChange(value.map((row, i) => (i === index ? { ...row, quantity: event.target.value } : row)))
							}
						/>
						<span className='w-10 text-xs text-muted-foreground'>{line.unitLabel}</span>
						<Button
							type='button'
							size='icon'
							variant='ghost'
							className='size-7'
							aria-label={t('product:composition.remove')}
							disabled={disabled}
							onClick={() => onChange(value.filter((_, i) => i !== index))}
						>
							<X className='size-4' />
						</Button>
					</div>
				))}
				{value.length < MAX_COMPOSITION_LINES && (
					<SearchableSelect
						value={null}
						options={options}
						loading={candidates.isFetching}
						disabled={disabled}
						placeholder={t('product:composition.add')}
						emptyLabel={t('product:composition.noMatch')}
						onSearch={onSearch}
						onChange={add}
					/>
				)}
			</div>
			<FieldDescription>{t('product:composition.hint', { max: MAX_COMPOSITION_LINES })}</FieldDescription>
		</Field>
	);
}
