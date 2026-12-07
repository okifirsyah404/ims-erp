import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PackageMinus, PackagePlus } from 'lucide-react';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import { FieldGroup } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@ims-erp/ui/components/native-select';
import { Textarea } from '@ims-erp/ui/components/textarea';

import { useConfirm } from '@/components/confirm-dialog';
import { RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { useIssueText } from '@/components/form/use-issue-text';
import { SearchableSelect } from '@/components/inventory/searchable-select';
import { toast } from '@/components/toast';
import { ApiError } from '@/lib/api-error';
import { focusControl, serverIssues, type TFieldIssue, type TFieldIssues } from '@/lib/form-validation';
import { productsQueryOptions, type TProduct } from '@/lib/inventory-api';
import {
	issueStock,
	receiveStock,
	stockProjectOptionsQueryOptions,
	warehouseSerialsQueryOptions,
} from '@/lib/stock-api';
import { linkedWarehousesQueryOptions } from '@/lib/warehouse-api';

/** Control ids in on-screen order (focus and error summary, RF-16). */
const CONTROL_IDS = {
	warehouseId: 'sm-warehouse',
	binId: 'sm-bin',
	productId: 'sm-product',
	quantity: 'sm-quantity',
	projectId: 'sm-project',
	serialNumbers: 'sm-serials',
	notes: 'sm-notes',
} as const;
type TField = keyof typeof CONTROL_IDS;
const FIELD_ORDER = Object.keys(CONTROL_IDS) as TField[];
const NO_BIN = '__none__';

/** Which way the stock goes. */
export type TStockMovementMode = 'receive' | 'issue';

/**
 * Receive / issue stock dialog of the Stock page (WA-8-7, B-29, KF-G1):
 * warehouse, storage, item, quantity, project, units and notes.
 *
 * @remarks
 * - `issue` takes stock out (project material or own use); `receive` brings
 *   it in outside a purchase order (material back from site, own stock).
 * - A material is counted by quantity. A product or component is counted by
 *   its units, picked from a list, never typed: an issue picks the `in_stock`
 *   units of the warehouse, a receipt picks units `issued` earlier.
 * - Closing with an unsaved line asks for confirmation. A successful post
 *   closes the dialog and invalidates every `stock` query, so the active tab
 *   refetches.
 * - Errors follow the P7-6 pattern: the rule is shown before typing (RF-31),
 *   the server's refusal lands under its field or in the summary (RF-17).
 */
export function StockMovementDialog({
	mode,
	open,
	onOpenChange,
}: {
	mode: TStockMovementMode;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { t } = useTranslation(['inventory', 'common']);
	const issueText = useIssueText();
	const queryClient = useQueryClient();
	const confirm = useConfirm();
	const isIssue = mode === 'issue';

	const [warehouseId, setWarehouseId] = useState('');
	const [binId, setBinId] = useState('');
	const [product, setProduct] = useState<TProduct | null>(null);
	const [quantity, setQuantity] = useState('');
	const [projectId, setProjectId] = useState('');
	const [chosenSerials, setChosenSerials] = useState<string[]>([]);
	const [notes, setNotes] = useState('');
	const [submitted, setSubmitted] = useState(false);
	const [server, setServer] = useState<TFieldIssues>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const warehouses = useQuery({ ...linkedWarehousesQueryOptions(), enabled: open });
	const [productTerm, setProductTerm] = useState('');
	const products = useQuery({ ...productsQueryOptions({ search: productTerm || undefined, activeOnly: true }), enabled: open });
	const [projectTerm, setProjectTerm] = useState('');
	const projects = useQuery({ ...stockProjectOptionsQueryOptions(projectTerm), enabled: open });
	const serialized = product?.isSerialized ?? false;
	const serialPool = useQuery({
		...warehouseSerialsQueryOptions(
			product?.productKind === 'component' ? 'component' : 'product',
			product?.id ?? '',
			warehouseId,
			isIssue ? 'in_stock' : 'issued',
		),
		enabled: open && serialized && warehouseId !== '',
	});

	const warehouseRows = warehouses.data ?? [];
	const storages = (warehouseRows.find((row) => row.id === warehouseId)?.storages ?? []).filter(
		(storage) => storage.isActive && storage.deletedAt === null,
	);
	const effectiveQuantity = serialized ? chosenSerials.length : Number(quantity);
	/** A line the user started but did not post. */
	const dirty = product !== null || quantity !== '' || chosenSerials.length > 0 || notes.trim() !== '';

	const labels: Record<TField, string> = {
		warehouseId: t('inventory:manualStock.warehouse'),
		binId: t('inventory:manualStock.bin'),
		productId: t('inventory:manualStock.product'),
		quantity: t('inventory:manualStock.quantity'),
		projectId: t('inventory:manualStock.project'),
		serialNumbers: t('inventory:manualStock.serials'),
		notes: t('inventory:manualStock.notes'),
	};

	function reset() {
		setWarehouseId('');
		setBinId('');
		setProduct(null);
		setQuantity('');
		setProjectId('');
		setChosenSerials([]);
		setNotes('');
		setSubmitted(false);
		setServer({});
		setFormMessage(null);
	}

	async function requestClose() {
		if (
			dirty &&
			!(await confirm({
				title: t('inventory:manualStock.discardTitle'),
				description: t('inventory:manualStock.discardBody'),
				destructive: true,
			}))
		) {
			return;
		}
		reset();
		onOpenChange(false);
	}

	/** The checks the screen can make before sending (the server re-checks). */
	function localIssues(): TFieldIssues {
		const issues: TFieldIssues = {};
		if (!warehouseId) issues.warehouseId = { key: 'required' };
		if (!product) issues.productId = { key: 'required' };
		if (serialized) {
			if (chosenSerials.length === 0) issues.serialNumbers = { key: 'required' };
		} else if (!quantity) issues.quantity = { key: 'required' };
		else if (!(Number(quantity) > 0)) issues.quantity = { key: 'min', params: { min: 0.001 } };
		return issues;
	}

	const mutation = useMutation({
		mutationFn: () => {
			const input = {
				warehouseId,
				binId: binId || null,
				itemType: product!.productKind,
				itemId: product!.id,
				quantity: effectiveQuantity,
				projectId: projectId || null,
				serialNumbers: serialized ? chosenSerials : undefined,
				notes: notes.trim() || null,
			};
			return isIssue ? issueStock(input) : receiveStock(input);
		},
		onSuccess: async (result) => {
			// Every Stock tab (units and materials), the serial pools and the ledger.
			await queryClient.invalidateQueries({ queryKey: ['stock'] });
			toast.success(
				isIssue
					? t('inventory:manualStock.issuedDone', { code: result?.movement.code ?? '' })
					: t('inventory:manualStock.receivedDone', { code: result?.movement.code ?? '' }),
			);
			// WA-8-7: a successful post closes the dialog.
			reset();
			onOpenChange(false);
		},
		onError: (cause) => {
			const error = cause instanceof ApiError ? cause : null;
			const fieldIssues = error ? serverIssues(error) : {};
			setServer(fieldIssues);
			if (error?.isNetworkError) setFormMessage(t('common:form.networkError'));
			else if (error?.ref) setFormMessage(t('common:form.serverError', { ref: error.ref }));
			else setFormMessage(error?.message ?? (cause instanceof Error ? cause.message : t('common:error.failed')));
			const first = FIELD_ORDER.find((field) => fieldIssues[field]);
			if (first) focusControl(CONTROL_IDS[first]);
		},
	});

	const local = submitted ? localIssues() : {};
	const issueOf = (field: TField): TFieldIssue | undefined => server[field] ?? local[field];
	const errorOf = (field: TField) => issueText(issueOf(field), labels[field]);
	const summary = FIELD_ORDER.filter((field) => issueOf(field)).map((field) => ({
		id: CONTROL_IDS[field],
		text: errorOf(field) ?? '',
	}));

	const onProductSearch = useCallback((next: string) => setProductTerm(next), []);
	const onProjectSearch = useCallback((next: string) => setProjectTerm(next), []);
	const productRows = products.data?.data ?? [];
	const productOptions = productRows.map((row) => ({ value: row.id, label: `${row.sku} — ${row.name}` }));
	if (product && !productRows.some((row) => row.id === product.id)) {
		productOptions.unshift({ value: product.id, label: `${product.sku} — ${product.name}` });
	}
	const projectOptions = (projects.data ?? []).map((row) => ({
		value: row.id,
		label: `${row.code} — ${row.title} (${row.customerName})`,
	}));
	const pool = serialPool.data ?? [];

	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (next) onOpenChange(true);
				else void requestClose();
			}}
		>
			<DialogContent className='sm:max-w-2xl'>
				<DialogHeader>
					<DialogTitle className='flex items-center gap-2'>
						{isIssue ? <PackageMinus aria-hidden='true' className='size-5' /> : <PackagePlus aria-hidden='true' className='size-5' />}
						{isIssue ? t('inventory:manualStock.issueTitle') : t('inventory:manualStock.receiveTitle')}
					</DialogTitle>
					<DialogDescription>
						{isIssue ? t('inventory:manualStock.issueDescription') : t('inventory:manualStock.receiveDescription')}
					</DialogDescription>
				</DialogHeader>
				<form
					noValidate
					onSubmit={(event) => {
						event.preventDefault();
						setSubmitted(true);
						setServer({});
						setFormMessage(null);
						const issues = localIssues();
						const first = FIELD_ORDER.find((field) => issues[field]);
						if (first) {
							focusControl(CONTROL_IDS[first]);
							return;
						}
						mutation.mutate();
					}}
				>
					<FieldGroup>
						<RequiredLegend />
						<FormErrorSummary items={summary} formMessage={formMessage} />
						<div className='grid gap-4 sm:grid-cols-2'>
							<FormField id={CONTROL_IDS.warehouseId} label={labels.warehouseId} required error={errorOf('warehouseId')}>
								<NativeSelect
									id={CONTROL_IDS.warehouseId}
									className='w-full'
									value={warehouseId}
									aria-invalid={Boolean(errorOf('warehouseId')) || undefined}
									onChange={(event) => {
										setWarehouseId(event.target.value);
										setBinId('');
										setChosenSerials([]);
									}}
								>
									<NativeSelectOption value=''>{t('inventory:manualStock.pickWarehouse')}</NativeSelectOption>
									{warehouseRows.map((row) => (
										<NativeSelectOption key={row.id} value={row.id}>
											{row.code} — {row.name}
										</NativeSelectOption>
									))}
								</NativeSelect>
							</FormField>
							<FormField id={CONTROL_IDS.binId} label={labels.binId} optional description={t('inventory:manualStock.binHelp')}>
								<NativeSelect
									id={CONTROL_IDS.binId}
									className='w-full'
									value={binId || NO_BIN}
									disabled={storages.length === 0}
									onChange={(event) => setBinId(event.target.value === NO_BIN ? '' : event.target.value)}
								>
									<NativeSelectOption value={NO_BIN}>{t('inventory:manualStock.noBin')}</NativeSelectOption>
									{storages.map((storage) => (
										<NativeSelectOption key={storage.id} value={storage.id}>
											{storage.code} — {storage.name}
										</NativeSelectOption>
									))}
								</NativeSelect>
							</FormField>
						</div>
						<FormField id={CONTROL_IDS.productId} label={labels.productId} required error={errorOf('productId')}>
							<SearchableSelect
								id={CONTROL_IDS.productId}
								value={product?.id ?? null}
								options={productOptions}
								loading={products.isFetching}
								placeholder={t('inventory:manualStock.searchProduct')}
								emptyLabel={t('common:state.noResults')}
								onSearch={onProductSearch}
								onChange={(next) => {
									setProduct(productRows.find((row) => row.id === next) ?? null);
									setChosenSerials([]);
								}}
							/>
						</FormField>
						<div className='grid gap-4 sm:grid-cols-2'>
							<FormField
								id={CONTROL_IDS.quantity}
								label={product ? `${labels.quantity} (${product.unitLabel})` : labels.quantity}
								required={!serialized}
								description={t('inventory:manualStock.quantityHelp')}
								error={errorOf('quantity')}
							>
								<Input
									id={CONTROL_IDS.quantity}
									type='number'
									inputMode='decimal'
									min={0}
									step='0.001'
									disabled={serialized}
									value={serialized ? String(chosenSerials.length) : quantity}
									aria-invalid={Boolean(errorOf('quantity')) || undefined}
									onChange={(event) => setQuantity(event.target.value)}
								/>
							</FormField>
							<FormField
								id={CONTROL_IDS.projectId}
								label={labels.projectId}
								optional
								description={isIssue ? t('inventory:manualStock.projectHelpIssue') : t('inventory:manualStock.projectHelpReceipt')}
								error={errorOf('projectId')}
							>
								<SearchableSelect
									id={CONTROL_IDS.projectId}
									value={projectId || null}
									options={projectOptions}
									loading={projects.isFetching}
									placeholder={t('inventory:manualStock.searchProject')}
									emptyLabel={t('inventory:manualStock.noProjects')}
									onSearch={onProjectSearch}
									onChange={(next) => setProjectId(next ?? '')}
								/>
							</FormField>
						</div>
						{serialized && (
							<FormField
								id={CONTROL_IDS.serialNumbers}
								label={labels.serialNumbers}
								required
								description={isIssue ? t('inventory:manualStock.serialsHelpIssue') : t('inventory:manualStock.serialsHelpReceipt')}
								error={errorOf('serialNumbers')}
							>
								<div
									id={CONTROL_IDS.serialNumbers}
									tabIndex={-1}
									className='flex max-h-56 flex-col gap-2 overflow-y-auto rounded-md border p-3'
								>
									{!warehouseId ? (
										<p className='text-sm text-muted-foreground'>{t('inventory:manualStock.pickWarehouseFirst')}</p>
									) : pool.length === 0 ? (
										<p className='text-sm text-muted-foreground'>
											{isIssue ? t('inventory:manualStock.noSerialsInStock') : t('inventory:manualStock.noSerialsIssued')}
										</p>
									) : (
										pool.map((serial) => (
											<label key={serial} className='flex items-center gap-2 text-sm'>
												<Checkbox
													checked={chosenSerials.includes(serial)}
													onCheckedChange={(checked) =>
														setChosenSerials((current) =>
															checked ? [...current, serial] : current.filter((value) => value !== serial),
														)
													}
												/>
												<span className='font-mono'>{serial}</span>
											</label>
										))
									)}
								</div>
							</FormField>
						)}
						<FormField id={CONTROL_IDS.notes} label={labels.notes} optional>
							<Textarea id={CONTROL_IDS.notes} rows={2} maxLength={2000} value={notes} onChange={(event) => setNotes(event.target.value)} />
						</FormField>
						<DialogFooter>
							<Button type='button' variant='outline' onClick={() => void requestClose()}>
								{t('common:action.cancel')}
							</Button>
							<Button type='submit' disabled={mutation.isPending}>
								{mutation.isPending
									? t('common:action.saving')
									: isIssue
										? t('inventory:manualStock.submitIssue')
										: t('inventory:manualStock.submitReceipt')}
							</Button>
						</DialogFooter>
					</FieldGroup>
				</form>
			</DialogContent>
		</Dialog>
	);
}
