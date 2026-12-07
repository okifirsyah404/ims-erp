import { toast } from '@/components/toast';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
	createAdjustment,
	type TAdjustmentItemType,
	type TAdjustmentLineInput,
	type TAdjustmentType,
	type TAdjustmentUnitOutcome,
} from '@/lib/adjustment-api';
import { getProduct, productsQueryOptions } from '@/lib/inventory-api';
import { SearchableSelect } from '@/components/inventory/searchable-select';
import {
	balancesQueryOptions,
	parseSerialLines,
	stockUnitsQueryOptions,
	type TStockUnitKind,
	warehouseSerialsQueryOptions,
} from '@/lib/stock-api';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { linkedWarehousesQueryOptions } from '@/lib/warehouse-api';
import { Button } from '@ims-erp/ui/components/button';
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from '@ims-erp/ui/components/card';
import {
	Combobox,
	ComboboxContent,
	ComboboxEmpty,
	ComboboxInput,
	ComboboxItem,
	ComboboxList,
} from '@ims-erp/ui/components/combobox';
import { Field, FieldError, FieldGroup } from '@ims-erp/ui/components/field';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { focusControl } from '@/lib/form-validation';
import { Input } from '@ims-erp/ui/components/input';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';

/** One editable line row. `key` is React's, so removing a row cannot reuse state. */
type TLineDraft = {
	key: number;
	itemId: string;
	/** ADR-0036: the catalog of the chosen item; '' until one is chosen. */
	itemType: TAdjustmentItemType | '';
	/** ERP-0320 (product/component): in-stock units to remove, serial -> outcome. */
	removed: Record<string, TAdjustmentUnitOutcome>;
	/** ERP-0320 (product/component): new serials as typed, one per line. */
	addedText: string;
	/** Optional storage bin; the balance is tracked per bin when set. */
	binId: string;
	/** Counted total as typed; empty means "not entered yet". */
	quantityAfter: string;
	note: string;
};

let nextKey = 1;
const blankLine = (): TLineDraft => ({
	key: nextKey++,
	itemId: '',
	itemType: '',
	removed: {},
	addedText: '',
	binId: '',
	quantityAfter: '',
	note: '',
});

/** One combobox choice; `searchText` is what client-side filtering matches. */
type TOption = { value: string; label: string; searchText: string };

/** Select sentinel for "no bin": a Select item cannot carry an empty value. */
const NO_BIN = 'none';

/**
 * Product picker for one line, searched **server-side**.
 *
 * @remarks
 * The product list is paginated (20 per page), so filtering one page in the
 * browser hid every product past the first page. The chosen product stays an
 * option even when the current search no longer returns it, and a prefilled
 * id (from the stock card menu) is resolved by id.
 */
function ProductPicker({
	id,
	value,
	onChange,
}: {
	id: string;
	value: string;
	onChange: (itemId: string, itemType: TAdjustmentItemType | '') => void;
}) {
	const { t } = useTranslation(['inventory', 'common']);
	const [term, setTerm] = useState('');
	const onSearch = useCallback((next: string) => setTerm(next), []);
	const results = useQuery(productsQueryOptions({ search: term || undefined, activeOnly: true }));
	const rows = results.data?.data ?? [];
	const chosenListed = value === '' || rows.some((row) => row.id === value);
	const chosen = useQuery({
		queryKey: ['products', 'one', value],
		queryFn: () => getProduct(value),
		enabled: !chosenListed,
	});
	const options = rows.map((row) => ({ value: row.id, label: `${row.sku} — ${row.name}` }));
	if (!chosenListed && chosen.data) {
		options.unshift({ value: chosen.data.id, label: `${chosen.data.sku} — ${chosen.data.name}` });
	}
	const kindOf = (id: string): TAdjustmentItemType | '' =>
		rows.find((row) => row.id === id)?.productKind ?? (chosen.data?.id === id ? chosen.data.productKind : '');
	return (
		<SearchableSelect
			id={id}
			value={value === '' ? null : value}
			options={options}
			loading={results.isFetching}
			placeholder={t('inventory:adjustmentForm.item')}
			emptyLabel={t('common:state.noResults')}
			onSearch={onSearch}
			onChange={(next) => onChange(next ?? '', next ? kindOf(next) : '')}
		/>
	);
}

/**
 * ERP-0320: the units of a product or component line (owner decision
 * 2026-12-07). Ticked `in_stock` units of the warehouse are removed as lost
 * or damaged; typed serials are added as new units at the approval cost.
 */
function UnitLineEditor({
	line,
	warehouseId,
	onChange,
}: {
	line: TLineDraft;
	warehouseId: string;
	onChange: (patch: Partial<TLineDraft>) => void;
}) {
	const { t } = useTranslation(['inventory']);
	const pool = useQuery(
		warehouseSerialsQueryOptions(line.itemType === 'component' ? 'component' : 'product', line.itemId, warehouseId, 'in_stock'),
	);
	const serials = pool.data ?? [];
	return (
		<div className='grid gap-3 sm:col-span-2 xl:col-span-7 sm:grid-cols-2'>
			<Field>
				<FieldLabel htmlFor={`line-removed-${line.key}`} optional>
					{t('inventory:adjustmentForm.removeUnits')}
				</FieldLabel>
				<p className='text-xs text-muted-foreground'>{t('inventory:adjustmentForm.removeUnitsHelp')}</p>
				{serials.length === 0 ? (
					<p id={`line-removed-${line.key}`} className='text-sm text-muted-foreground'>
						{t('inventory:adjustmentForm.noUnitsInStock')}
					</p>
				) : (
					<ul id={`line-removed-${line.key}`} className='max-h-48 space-y-1 overflow-y-auto'>
						{serials.map((serial) => {
							const outcome = line.removed[serial];
							return (
								<li key={serial} className='flex items-center gap-2'>
									<Checkbox
										id={`line-removed-${line.key}-${serial}`}
										checked={outcome !== undefined}
										onCheckedChange={(checked) => {
											const next = { ...line.removed };
											if (checked) next[serial] = 'lost';
											else delete next[serial];
											onChange({ removed: next });
										}}
									/>
									<label htmlFor={`line-removed-${line.key}-${serial}`} className='font-mono text-sm'>
										{serial}
									</label>
									{outcome !== undefined ? (
										<Select
											value={outcome}
											onValueChange={(value: string | null) => {
												if (value) onChange({ removed: { ...line.removed, [serial]: value as TAdjustmentUnitOutcome } });
											}}
										>
											<SelectTrigger className='h-7 w-32'>
												<SelectValue />
											</SelectTrigger>
											<SelectContent>
												<SelectItem value='lost'>{t('inventory:adjustmentForm.outcomeLost')}</SelectItem>
												<SelectItem value='damaged'>{t('inventory:adjustmentForm.outcomeDamaged')}</SelectItem>
											</SelectContent>
										</Select>
									) : null}
								</li>
							);
						})}
					</ul>
				)}
			</Field>
			<Field>
				<FieldLabel htmlFor={`line-added-${line.key}`} optional>
					{t('inventory:adjustmentForm.addSerials')}
				</FieldLabel>
				<Textarea
					id={`line-added-${line.key}`}
					rows={4}
					value={line.addedText}
					onChange={(event) => onChange({ addedText: event.target.value })}
				/>
				<p className='text-xs text-muted-foreground'>{t('inventory:adjustmentForm.addSerialsHelp')}</p>
			</Field>
		</div>
	);
}

/** Whether a line counts units (a product or component) rather than a quantity. */
const isUnitLine = (line: TLineDraft) => line.itemType === 'product' || line.itemType === 'component';

/** Whether a line has something to submit. */
const isFilled = (line: TLineDraft) =>
	line.itemId !== '' &&
	(isUnitLine(line) ? Object.keys(line.removed).length > 0 || parseSerialLines(line.addedText).length > 0 : line.quantityAfter !== '');

/**
 * The adjustment create form.
 *
 * @remarks
 * Each line takes a **counted total**, not a difference — the same asymmetry the
 * backend enforces (`quantity_before` is snapshotted server-side, direction is
 * derived from the difference). Asking for a delta here would let a typo of one
 * sign flip the movement, so the form deliberately cannot express one.
 *
 * The document is always created in `draft`: creating it does not move stock,
 * so the form has no "post" action. Posting happens from the list, after
 * approval, by someone holding the post permission.
 */
export function AdjustmentForm({
	initial,
}: {
	/** Prefill from the card menus: the first line's product and/or the warehouse. */
	initial?: { productId?: string; itemType?: TAdjustmentItemType; warehouseId?: string };
} = {}) {
	const { t } = useTranslation(['inventory', 'common', 'product']);
	const queryClient = useQueryClient();
	// Line costs (opening stock) are for `product:read_cost` holders only.

	const [warehouseId, setWarehouseId] = useState(initial?.warehouseId ?? '');
	const [adjustmentType, setAdjustmentType] =
		useState<TAdjustmentType>('recount');
	const [reasonCode, setReasonCode] = useState('');
	const [notes, setNotes] = useState('');
	const [lines, setLines] = useState<TLineDraft[]>(() => [
		{ ...blankLine(), itemId: initial?.productId ?? '', itemType: initial?.itemType ?? '' },
	]);

	const navigate = useNavigate();
	// ERP-0320: a prefilled item (stock card menu) needs its catalog before the line can be sent.
	const prefilled = useQuery({
		queryKey: ['products', 'one', initial?.productId ?? ''],
		queryFn: () => getProduct(initial!.productId!),
		enabled: Boolean(initial?.productId) && !initial?.itemType,
	});
	useEffect(() => {
		const found = prefilled.data;
		if (!found) return;
		setLines((current) =>
			current.map((line) => (line.itemId === found.id && line.itemType === '' ? { ...line, itemType: found.productKind } : line)),
		);
	}, [prefilled.data]);
	const [errors, setErrors] = useState<Record<string, string>>({});
	const warehouses = useQuery(linkedWarehousesQueryOptions());
	// The system's belief, so the counter sees what they are counting against.
	// BE-8-2: a material reads its balances (one query per material, filtered to
	// the warehouse: a balance is per warehouse and bin, and one warehouse-wide
	// page could miss the row); a product or component counts its `in_stock`
	// units in the warehouse from the unit list total.
	const chosenMaterials = [...new Set(lines.filter((line) => line.itemType === 'material').map((line) => line.itemId).filter((id) => id !== ''))];
	const balanceQueries = useQueries({
		queries: chosenMaterials.map((materialId) => ({
			...balancesQueryOptions({ warehouseId, materialId, limit: 100 }),
			enabled: warehouseId !== '',
		})),
	});
	const chosenUnitItems = [
		...new Map(lines.filter((line) => isUnitLine(line) && line.itemId !== '').map((line) => [line.itemId, line.itemType as TStockUnitKind])),
	];
	const unitCountQueries = useQueries({
		queries: chosenUnitItems.map(([modelId, kind]) => ({
			...stockUnitsQueryOptions(kind, { modelId, storageWarehouseId: warehouseId, status: 'in_stock', limit: 1 }),
			enabled: warehouseId !== '',
		})),
	});
	const unitCounts = new Map(chosenUnitItems.map(([modelId], index) => [modelId, unitCountQueries[index]?.data?.meta?.total]));

	const creation = useMutation({
		mutationFn: (payload: {
			warehouseId: string;
			adjustmentType: TAdjustmentType;
			reasonCode: string | null;
			notes: string | null;
			lines: TAdjustmentLineInput[];
		}) => createAdjustment(payload),
		onSuccess: (created) => {
			void queryClient.invalidateQueries({ queryKey: ['stock'] });
			// Open the new draft so the counter sees its number and can submit it.
			if (!created) return;
			toast.success(t('inventory:adjustmentForm.savedDraft', { code: created.adjustment.code }));
			void navigate({
				to: '/inventory/stock/adjustments/$adjustmentId',
				params: { adjustmentId: created.adjustment.id },
			});
		},
	});

	function updateLine(key: number, patch: Partial<TLineDraft>) {
		setLines((current) =>
			current.map((line) => (line.key === key ? { ...line, ...patch } : line)),
		);
	}

	/** The checks the screen can make before sending (the server re-checks). */
	function validate(): Record<string, string> {
		const next: Record<string, string> = {};
		const counted = t('inventory:adjustmentForm.countedQuantity');
		if (!warehouseId) next['adjustment-warehouse'] = t('common:formError.required', { label: t('inventory:adjustmentForm.warehouse') });
		for (const line of lines) {
			// ERP-0320: a unit line has no counted quantity; it changes units instead.
			if (isUnitLine(line)) continue;
			const id = `line-qty-${line.key}`;
			if (line.itemId !== '' && line.quantityAfter === '') next[id] = t('common:formError.required', { label: counted });
			else if (line.quantityAfter !== '' && Number(line.quantityAfter) < 0) next[id] = t('common:formError.notNegative', { label: counted });
		}
		const filled = lines.some(isFilled);
		const lineErrors = Object.keys(next).some((id) => id.startsWith('line-'));
		if (!filled && !lineErrors && lines[0]) next[`line-item-${lines[0].key}`] = t('inventory:adjustmentForm.emptyLines');
		return next;
	}

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const found = validate();
		setErrors(found);
		const first = Object.keys(found)[0];
		if (first) return focusControl(first);

		// Rows the user added but never filled are dropped rather than rejected:
		// an empty trailing row is a UI affordance, not a mistake.
		const payloadLines: TAdjustmentLineInput[] = lines
			.filter((line) => line.itemType !== '' && isFilled(line))
			.map((line) => ({
				itemType: line.itemType as TAdjustmentItemType,
				itemId: line.itemId,
				binId: line.binId === '' ? null : line.binId,
				...(isUnitLine(line)
					? {
							removedUnits: Object.entries(line.removed).map(([serialNumber, outcome]) => ({ serialNumber, outcome })),
							addedSerialNumbers: parseSerialLines(line.addedText),
						}
					: { quantityAfter: Number(line.quantityAfter) }),
				// FU8: the counter enters no cost; the approver sets it (average by default).
				unitCost: null,
				note: line.note === '' ? null : line.note,
			}));

		creation.mutate({
			warehouseId,
			adjustmentType,
			reasonCode: reasonCode === '' ? null : reasonCode,
			notes: notes === '' ? null : notes,
			lines: payloadLines,
		});
	}

	const warehouseRows = warehouses.data ?? [];
	const balanceRows = balanceQueries.flatMap((query) => query.data?.data ?? []);
	const storages = (warehouseRows.find((warehouse) => warehouse.id === warehouseId)?.storages ?? []).filter(
		(storage) => storage.isActive && storage.deletedAt === null,
	);

	/** Warehouse choices: searchable by code and name. */
	const warehouseOptions: TOption[] = warehouseRows.map((warehouse) => ({
		value: warehouse.id,
		label: `${warehouse.code} — ${warehouse.name}`,
		searchText: `${warehouse.code} ${warehouse.name}`,
	}));

	/** The system's on-hand for an item in the chosen warehouse, or `null`. */
	function systemQuantity(itemId: string, binId: string): string | null {
		if (itemId === '') return null;
		// ERP-0320 / BE-8-2: a product or component counts its in-stock units in the warehouse (any storage).
		const unitLine = lines.find((line) => line.itemId === itemId && isUnitLine(line));
		if (unitLine) {
			const onHand = unitCounts.get(itemId);
			return onHand === undefined ? null : onHand.toFixed(3);
		}
		const match = balanceRows.find(
			(row) =>
				row.materialId === itemId && row.binId === (binId === '' ? null : binId),
		);
		return match?.quantityOnHand ?? '0';
	}

	/**
	 * Renders the counted-minus-system difference for one line.
	 *
	 * @remarks
	 * Shown, never submitted: the backend snapshots `quantity_before` and derives
	 * the direction itself, so this is a preview of what posting would do. A
	 * zero difference posts nothing, which is valid — says so rather than
	 * showing a bare `+0`.
	 */
	function differenceLabel(line: TLineDraft): string {
		const system = systemQuantity(line.itemId, line.binId);
		if (isUnitLine(line)) {
			const unitDelta = parseSerialLines(line.addedText).length - Object.keys(line.removed).length;
			return unitDelta === 0 ? '0' : `${unitDelta > 0 ? '+' : ''}${unitDelta}`;
		}
		if (system === null || line.quantityAfter === '') return '—';
		const delta = Number(line.quantityAfter) - Number(system);
		if (delta === 0) return '0';
		return `${delta > 0 ? '+' : ''}${delta.toFixed(3)}`;
	}
	const summary: TSummaryItem[] = Object.entries(errors).map(([id, text]) => ({ id, text }));
	const emptyLinesError = lines[0] ? errors[`line-item-${lines[0].key}`] : undefined;

	return (
		<form noValidate onSubmit={handleSubmit} className='space-y-4'>
			<div>
				<h1 className='text-2xl font-semibold'>
					{t('inventory:adjustmentForm.new')}
				</h1>
				<p className='text-sm text-muted-foreground'>
					{t('inventory:adjustmentForm.newDescription')}
				</p>
			</div>
			<RequiredLegend />
			<FormErrorSummary items={summary} formMessage={creation.isError ? creation.error.message : null} />

			<Card>
				<CardHeader>
					<CardTitle>{t('inventory:adjustmentForm.details')}</CardTitle>
				</CardHeader>
				<CardContent>
					<FieldGroup className='grid gap-4 sm:grid-cols-2'>
						<Field data-invalid={errors['adjustment-warehouse'] ? true : undefined}>
							<FieldLabel htmlFor='adjustment-warehouse' required>
								{t('inventory:adjustmentForm.warehouse')}
							</FieldLabel>
							<Combobox
								items={warehouseOptions}
								value={
									warehouseOptions.find((o) => o.value === warehouseId) ?? null
								}
								onValueChange={(next) => {
									setWarehouseId((next as TOption | null)?.value ?? '');
									// Bins belong to one warehouse: a bin chosen for the old one is invalid.
									setLines((current) => current.map((line) => ({ ...line, binId: '' })));
								}}
								isItemEqualToValue={(item: TOption, candidate: TOption) =>
									item.value === candidate.value
								}
								filter={(item: TOption, query: string) =>
									item.searchText.toLowerCase().includes(query.toLowerCase())
								}
							>
								<ComboboxInput
									id='adjustment-warehouse'
									placeholder={t('inventory:adjustmentForm.warehouse')}
									showClear
									aria-invalid={errors['adjustment-warehouse'] ? true : undefined}
								/>
								<ComboboxContent>
									<ComboboxList>
										<ComboboxEmpty>{t('common:state.noResults')}</ComboboxEmpty>
										{warehouseOptions.map((option) => (
											<ComboboxItem key={option.value} value={option}>
												{option.label}
											</ComboboxItem>
										))}
									</ComboboxList>
								</ComboboxContent>
							</Combobox>
							{errors['adjustment-warehouse'] && <FieldError>{errors['adjustment-warehouse']}</FieldError>}
						</Field>
						<Field>
							<FieldLabel htmlFor='adjustment-type' required>
								{t('inventory:adjustmentForm.type')}
							</FieldLabel>
							<Select
								value={adjustmentType}
								onValueChange={(value: string | null) => {
									if (value !== null) setAdjustmentType(value as TAdjustmentType);
								}}
							>
								<SelectTrigger id='adjustment-type' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value='recount'>
										{t('inventory:adjustments.type.recount')}
									</SelectItem>
									<SelectItem value='increase'>
										{t('inventory:adjustments.type.increase')}
									</SelectItem>
									<SelectItem value='decrease'>
										{t('inventory:adjustments.type.decrease')}
									</SelectItem>
								</SelectContent>
							</Select>
						</Field>
						<Field>
							<FieldLabel htmlFor='adjustment-reason' optional>
								{t('inventory:adjustmentForm.reasonCode')}
							</FieldLabel>
							<Input
								id='adjustment-reason'
								list='adjustment-reasons'
								value={reasonCode}
								onChange={(event) => setReasonCode(event.target.value)}
								maxLength={64}
							/>
							<datalist id='adjustment-reasons'>
								<option value='opening_stock'>{t('inventory:adjustmentForm.reasonOpeningStock')}</option>
							</datalist>
						</Field>
						<Field>
							<FieldLabel htmlFor='adjustment-notes' optional>
								{t('inventory:adjustmentForm.notes')}
							</FieldLabel>
							<Input
								id='adjustment-notes'
								value={notes}
								onChange={(event) => setNotes(event.target.value)}
								maxLength={2000}
							/>
						</Field>
					</FieldGroup>
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle>{t('inventory:adjustmentForm.lines')}</CardTitle>
					<CardDescription>
						{t('inventory:adjustmentForm.linesDescription')}{' '}
						{t('inventory:adjustmentForm.costByApprover')}
					</CardDescription>
				</CardHeader>
				<CardContent className='space-y-3'>
					{lines.map((line, index) => (
						<div
							key={line.key}
							className='grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[2fr_1.5fr_0.7fr_0.8fr_0.7fr_1.5fr_auto]'
						>
							<Field data-invalid={index === 0 && emptyLinesError ? true : undefined}>
								<FieldLabel htmlFor={`line-item-${line.key}`} required>
									{t('inventory:adjustmentForm.item')}
								</FieldLabel>
								<ProductPicker
									id={`line-item-${line.key}`}
									value={line.itemId}
									onChange={(itemId, itemType) => updateLine(line.key, { itemId, itemType, removed: {}, addedText: '' })}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor={`line-bin-${line.key}`} optional>
									{t('inventory:adjustmentForm.bin')}
								</FieldLabel>
								<Select
									disabled={warehouseId === ''}
									value={line.binId || NO_BIN}
									onValueChange={(value: string | null) =>
										updateLine(line.key, { binId: value === NO_BIN || value === null ? '' : value })
									}
								>
									<SelectTrigger id={`line-bin-${line.key}`} className='w-full'>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value={NO_BIN}>{t('inventory:stock.noBin')}</SelectItem>
										{storages.map((storage) => (
											<SelectItem key={storage.id} value={storage.id}>
												{storage.code}
												{storage.name ? ` — ${storage.name}` : ''}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</Field>
							<Field>
								<FieldLabel htmlFor={`line-system-${line.key}`}>
									{t('inventory:adjustmentForm.systemQuantity')}
								</FieldLabel>
								{/*
								 * Read-only: the system quantity is whatever the
								 * ledger says. Editable here would let the
								 * counter change the baseline they are being
								 * judged against.
								 */}
								<Input
									id={`line-system-${line.key}`}
									value={systemQuantity(line.itemId, line.binId) ?? '—'}
									readOnly
									className='bg-muted'
								/>
							</Field>
							<Field data-invalid={errors[`line-qty-${line.key}`] ? true : undefined}>
								<FieldLabel htmlFor={`line-qty-${line.key}`} required>
									{t('inventory:adjustmentForm.countedQuantity')}
								</FieldLabel>
								<Input
									id={`line-qty-${line.key}`}
									type='number'
									min={0}
									step='0.001'
									disabled={isUnitLine(line)}
									value={isUnitLine(line) ? '' : line.quantityAfter}
									aria-invalid={errors[`line-qty-${line.key}`] ? true : undefined}
									onChange={(event) =>
										updateLine(line.key, { quantityAfter: event.target.value })
									}
								/>
								{errors[`line-qty-${line.key}`] && <FieldError>{errors[`line-qty-${line.key}`]}</FieldError>}
							</Field>
							<Field>
								<FieldLabel htmlFor={`line-diff-${line.key}`}>
									{t('inventory:adjustmentForm.difference')}
								</FieldLabel>
								{/*
								 * Derived, never submitted: the backend recomputes
								 * it from the counted total so a client cannot
								 * disagree about the direction of the movement.
								 */}
								<Input
									id={`line-diff-${line.key}`}
									value={differenceLabel(line)}
									readOnly
									className='bg-muted'
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor={`line-note-${line.key}`} optional>
									{t('inventory:adjustmentForm.lineNote')}
								</FieldLabel>
								<Input
									id={`line-note-${line.key}`}
									value={line.note}
									onChange={(event) =>
										updateLine(line.key, { note: event.target.value })
									}
									maxLength={1000}
								/>
							</Field>
							<Button
								type='button'
								variant='ghost'
								size='sm'
								disabled={lines.length === 1}
								onClick={() =>
									setLines((current) =>
										current.filter((_, position) => position !== index),
									)
								}
							>
								{t('inventory:adjustmentForm.removeLine')}
							</Button>
							{isUnitLine(line) && warehouseId !== '' ? (
								<UnitLineEditor line={line} warehouseId={warehouseId} onChange={(patch) => updateLine(line.key, patch)} />
							) : null}
						</div>
					))}
					{/* F65: the "at least one line" message sits next to the table. */}
					{emptyLinesError && <FieldError>{emptyLinesError}</FieldError>}

					<Button
						type='button'
						variant='outline'
						size='sm'
						onClick={() => setLines((current) => [...current, blankLine()])}
					>
						{t('inventory:adjustmentForm.addLine')}
					</Button>
				</CardContent>
			</Card>

			<div className='flex justify-end gap-2'>
				<Button type='button' variant='outline' onClick={() => void navigate({ to: '/inventory/stock/adjustments' })}>
					{t('common:action.cancel')}
				</Button>
				<Button type='submit' disabled={creation.isPending}>
					{creation.isPending ? t('common:action.saving') : t('common:action.save')}
				</Button>
			</div>
		</form>
	);
}
