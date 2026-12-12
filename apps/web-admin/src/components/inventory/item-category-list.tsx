import { WEBSITE_CATEGORY_ICONS, type WebsiteCategoryIcon } from '@ims-erp/common';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CellData, ColumnDef } from '@tanstack/react-table';

import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from '@ims-erp/ui/components/alert-dialog';
import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError, FieldGroup } from '@ims-erp/ui/components/field';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { focusControl } from '@/lib/form-validation';
import { SLUG_PATTERN, toSlug } from '@/lib/slug';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { WebsiteFieldBadge } from '@/components/inventory/website-field-badge';
import { DOCUMENT_IMAGE_ACCEPT } from '@/lib/document-image-api';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { Plus } from 'lucide-react';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { toast } from '@/components/toast';
import {
	archiveItemCategory,
	createItemCategory,
	itemCategoriesQueryOptions,
	type TItemCategory,
	type TItemCategoryInput,
	removeItemCategoryImage,
	updateItemCategory,
	uploadItemCategoryImage,
} from '@/lib/item-category-api';
import { usePermission } from '@/lib/use-permission';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { Archive, ImageUp, Pencil, Tags, Trash2 } from 'lucide-react';

/**
 * Item categories (ADR-0011): one level, company-wide. Lists every live
 * category, including inactive ones; actions follow the caller's
 * `product:create|update|archive` grants (the server enforces them).
 */
export function ItemCategoryList() {
	const { t } = useTranslation(['inventory', 'common', 'product']);
	const queryClient = useQueryClient();
	const canCreate = usePermission('product.create');
	const canUpdate = usePermission('product.update');
	const canArchive = usePermission('product.archive');
	const { data: categories, isPending, isError, error } = useQuery(itemCategoriesQueryOptions(true));
	const [editing, setEditing] = useState<TItemCategory | 'new' | null>(null);
	const [archiving, setArchiving] = useState<TItemCategory | null>(null);
	const [submitting, setSubmitting] = useState(false);
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const refresh = () =>
		Promise.all([
			queryClient.invalidateQueries({ queryKey: ['inventory', 'item-categories'] }),
			// The per-kind picker list of products reads the same rows (BE-9-3).
			queryClient.invalidateQueries({ queryKey: ['inventory', 'catalog-categories', 'product'] }),
		]);

	async function handleSave(input: TItemCategoryInput) {
		setSubmitting(true);
		setFormMessage(null);
		try {
			if (editing === 'new') {
				await createItemCategory(input);
			} else if (editing) {
				const { slug: _fixed, ...changes } = input;
				await updateItemCategory(editing.id, changes);
			}
			await refresh();
			toast.success(t('product:categories.saved'));
			setEditing(null);
		} catch (cause) {
			setFormMessage(cause instanceof Error ? cause.message : t('common:error.failed'));
		} finally {
			setSubmitting(false);
		}
	}

	async function handleArchive(category: TItemCategory) {
		try {
			await archiveItemCategory(category.id);
			await refresh();
			toast.success(t('product:categories.archived'));
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
		} finally {
			setArchiving(null);
		}
	}

	const columns = useMemo<ColumnDef<DataTableFeatures, TItemCategory, CellData>[]>(
		() => [
			{
				accessorKey: 'sortOrder',
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title={t('product:categories.sortOrder')} />
				),
				meta: { headClassName: 'w-16' },
			},
			{
				accessorKey: 'name',
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title={t('product:categories.name')} />
				),
				cell: ({ row }) => (
					<>
						{row.original.name}
						{!row.original.isActive && (
							<Badge variant='outline' className='ml-2'>
								{t('product:categories.inactive')}
							</Badge>
						)}
					</>
				),
			},
			{
				accessorKey: 'slug',
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title={t('product:categories.slug')} />
				),
				meta: { cellClassName: 'font-mono text-xs' },
			},
			{
				accessorKey: 'shortName',
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title={t('product:categories.shortName')} />
				),
				meta: { cellClassName: 'text-muted-foreground' },
				cell: ({ row }) => row.original.shortName ?? '—',
			},
			{
				id: 'actions',
				header: t('common:action.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RowActions
						label={t('common:action.edit')}
						actions={[
							{
								key: 'edit',
								label: t('common:action.edit'),
								icon: Pencil,
								hidden: !canUpdate,
								onSelect: () => setEditing(row.original),
							},
							{
								key: 'archive',
								label: t('product:categories.archive'),
								icon: Archive,
								hidden: !canArchive,
								destructive: true,
								onSelect: () => setArchiving(row.original),
							},
						]}
					/>
				),
			},
		],
		[canArchive, canUpdate, t],
	);

	return (
		<div className='flex flex-col gap-6'>
			<div className='flex flex-wrap items-start justify-between gap-2'>
				<div>
					<h1 className='text-2xl font-bold'>{t('product:categories.title')}</h1>
					<p className='text-sm text-muted-foreground'>{t('product:categories.description')}</p>
				</div>
				{canCreate && (
					<Button onClick={() => setEditing('new')}>
						<Plus data-icon='inline-start' />
						{t('product:categories.new')}
					</Button>
				)}
			</div>

			<DataTableCard>
				{isError ? (
					<ErrorState error={error} />
				) : !isPending && categories.length === 0 ? (
					<EmptyState icon={Tags} title={t('product:categories.empty')} />
				) : (
					<DataTable
						columns={columns}
						data={categories ?? []}
						getRowId={(category) => category.id}
						loading={isPending}
					/>
				)}
			</DataTableCard>

			{editing && (
				<CategoryDialog
					category={editing === 'new' ? null : editing}
					submitting={submitting}
					formMessage={formMessage}
					onClose={() => {
						setEditing(null);
						setFormMessage(null);
					}}
					onSave={(input) => void handleSave(input)}
					onImage={async (file) => {
						if (editing === 'new' || editing === null) return;
						setSubmitting(true);
						try {
							const saved = file
								? await uploadItemCategoryImage(editing.id, file)
								: await removeItemCategoryImage(editing.id);
							setEditing(saved);
							await refresh();
							toast.success(file ? t('product:categories.imageSaved') : t('product:categories.imageRemoved'));
						} catch (cause) {
							toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
						} finally {
							setSubmitting(false);
						}
					}}
				/>
			)}

			<AlertDialog open={archiving !== null} onOpenChange={(open) => !open && setArchiving(null)}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>{t('product:categories.archive')}</AlertDialogTitle>
						<AlertDialogDescription>
							{t('product:categories.archiveConfirm', { name: archiving?.name ?? '' })}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>{t('common:action.cancel')}</AlertDialogCancel>
						<AlertDialogAction onClick={() => archiving && void handleArchive(archiving)}>
							{t('product:categories.archive')}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}

/** Create/edit dialog; the slug is only editable when creating. */
function CategoryDialog({
	category,
	submitting,
	formMessage,
	onClose,
	onSave,
	onImage,
}: {
	category: TItemCategory | null;
	submitting: boolean;
	/** Server refusal of the last save, kept on the form (P7-6). */
	formMessage: string | null;
	onClose: () => void;
	onSave: (input: TItemCategoryInput) => void;
	/** ERP-0333: uploads (`File`) or removes (`null`) the website image right away; edit only. */
	onImage: (file: File | null) => Promise<void>;
}) {
	const { t } = useTranslation(['inventory', 'common', 'product']);
	const [slug, setSlug] = useState(category?.slug ?? '');
	const [name, setName] = useState(category?.name ?? '');
	const [shortName, setShortName] = useState(category?.shortName ?? '');
	const [sortOrder, setSortOrder] = useState(String(category?.sortOrder ?? 0));
	const [description, setDescription] = useState(category?.description ?? '');
	const [isActive, setIsActive] = useState(category?.isActive ?? true);
	const [icon, setIcon] = useState<WebsiteCategoryIcon | null>(category?.icon ?? null);
	const imageInput = useRef<HTMLInputElement>(null);
	// U-7 (F66): on create the link code follows the name until it is typed.
	const [slugTouched, setSlugTouched] = useState(category !== null);
	const [errors, setErrors] = useState<Partial<Record<'category-name' | 'category-slug', string>>>({});
	const summary: TSummaryItem[] = Object.entries(errors).flatMap(([id, text]) => (text ? [{ id, text }] : []));

	function validate() {
		const next: typeof errors = {};
		if (!name.trim()) next['category-name'] = t('common:formError.required', { label: t('product:categories.name') });
		const code = slug.trim();
		if (category === null) {
			if (!code) next['category-slug'] = t('common:formError.required', { label: t('product:categories.slugField') });
			else if (!SLUG_PATTERN.test(code)) next['category-slug'] = t('common:formError.invalidFormatExample', { label: t('product:categories.slugField'), example: 'access-controllers' });
		}
		return next;
	}

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent className='sm:max-w-lg'>
				<form
					noValidate
					onSubmit={(event) => {
						event.preventDefault();
						const found = validate();
						setErrors(found);
						const first = Object.keys(found)[0];
						if (first) return focusControl(first);
						onSave({
							slug: slug.trim().toLowerCase(),
							name: name.trim(),
							shortName: shortName.trim() || null,
							sortOrder: Number(sortOrder) || 0,
							description: description.trim() || null,
							isActive,
							icon,
						});
					}}
				>
					<DialogHeader>
						<DialogTitle>
							{category ? t('product:categories.edit') : t('product:categories.new')}
						</DialogTitle>
					</DialogHeader>
					<FieldGroup className='py-4'>
						<RequiredLegend />
						<FormErrorSummary items={summary} formMessage={formMessage} />
						<div className='grid gap-4 sm:grid-cols-[1fr_10rem]'>
							<Field data-invalid={errors['category-name'] ? true : undefined}>
								<FieldLabel htmlFor='category-name' required>
									{t('product:categories.name')}
									<WebsiteFieldBadge where='categoryCard' />
								</FieldLabel>
								<Input
									id='category-name'
									maxLength={120}
									value={name}
									aria-invalid={errors['category-name'] ? true : undefined}
									onChange={(event) => {
										setName(event.target.value);
										if (!slugTouched) setSlug(toSlug(event.target.value));
									}}
								/>
								{errors['category-name'] && <FieldError>{errors['category-name']}</FieldError>}
							</Field>
							<Field>
								<FieldLabel htmlFor='category-order' optional>{t('product:categories.sortOrder')}</FieldLabel>
								<Input
									id='category-order'
									type='number'
									min={0}
									max={9999}
									step={1}
									value={sortOrder}
									onChange={(event) => setSortOrder(event.target.value)}
								/>
							</Field>
						</div>
						<Field data-invalid={errors['category-slug'] ? true : undefined}>
							<FieldLabel htmlFor='category-slug' required={category === null}>
								{t('product:categories.slugField')}
							</FieldLabel>
							<Input
								id='category-slug'
								className='font-mono'
								maxLength={64}
								value={slug}
								disabled={category !== null}
								aria-invalid={errors['category-slug'] ? true : undefined}
								onChange={(event) => {
									setSlugTouched(true);
									setSlug(event.target.value.toLowerCase());
								}}
							/>
							{errors['category-slug'] ? (
								<FieldError>{errors['category-slug']}</FieldError>
							) : (
								<FieldDescription>{t('product:categories.slugHint')}</FieldDescription>
							)}
						</Field>
						<Field>
							<FieldLabel htmlFor='category-short' optional>
								{t('product:categories.shortName')}
								<WebsiteFieldBadge where='categoryCard' />
							</FieldLabel>
							<Input
								id='category-short'
								maxLength={60}
								value={shortName}
								onChange={(event) => setShortName(event.target.value)}
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor='category-description' optional>
								{t('product:categories.descriptionLabel')}
							</FieldLabel>
							<Textarea
								id='category-description'
								rows={3}
								maxLength={2000}
								value={description}
								onChange={(event) => setDescription(event.target.value)}
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor='category-icon' optional>
								{t('product:categories.icon')}
								<WebsiteFieldBadge where='categoryCard' />
							</FieldLabel>
							<Select
								value={icon ?? 'none'}
								onValueChange={(value: string | null) =>
									setIcon(value == null || value === 'none' ? null : (value as WebsiteCategoryIcon))
								}
							>
								<SelectTrigger id='category-icon' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value='none'>{t('product:categories.iconNone')}</SelectItem>
									{WEBSITE_CATEGORY_ICONS.map((name) => (
										<SelectItem key={name} value={name}>
											<span className='font-mono text-xs'>{name}</span>
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							<FieldDescription>{t('product:categories.iconHint')}</FieldDescription>
						</Field>
						<Field>
							<FieldLabel optional>
								{t('product:categories.image')}
								<WebsiteFieldBadge where='categoryCard' />
							</FieldLabel>
							{category === null ? (
								<FieldDescription>{t('product:categories.imageAfterCreate')}</FieldDescription>
							) : (
								<div className='flex flex-wrap items-center gap-3'>
									{category.imageUrl ? (
										<img src={category.imageUrl} alt='' className='h-16 w-24 rounded border object-cover' />
									) : (
										<span className='text-sm text-muted-foreground'>—</span>
									)}
									<input
										ref={imageInput}
										type='file'
										accept={DOCUMENT_IMAGE_ACCEPT}
										className='sr-only'
										aria-label={t('product:categories.imageUpload')}
										onChange={(event) => {
											const file = event.target.files?.[0];
											event.target.value = '';
											if (file) void onImage(file);
										}}
									/>
									<Button
										type='button'
										size='sm'
										variant='outline'
										disabled={submitting}
										onClick={() => imageInput.current?.click()}
									>
										<ImageUp aria-hidden='true' />
										{t('product:categories.imageUpload')}
									</Button>
									{category.imageUrl && (
										<Button
											type='button'
											size='sm'
											variant='ghost'
											disabled={submitting}
											onClick={() => void onImage(null)}
										>
											<Trash2 aria-hidden='true' />
											{t('product:categories.imageRemove')}
										</Button>
									)}
								</div>
							)}
						</Field>
						<Field orientation='horizontal'>
							<Checkbox
								id='category-is-active'
								checked={isActive}
								onCheckedChange={(checked) => setIsActive(checked === true)}
							/>
							<FieldLabel htmlFor='category-is-active'>{t('product:categories.isActive')}</FieldLabel>
						</Field>
					</FieldGroup>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={submitting}>
							{submitting ? t('common:action.saving') : t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
