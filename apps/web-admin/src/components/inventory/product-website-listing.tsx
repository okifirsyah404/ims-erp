import { useQuery, useQueryClient } from '@tanstack/react-query';
import { WEBSITE_LISTING_LIMITS as LIMITS } from '@ims-erp/common';
import { Download, EyeOff, FileUp, Globe, Pencil, Plus, Star, Trash2, X } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Dialog, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldGroup } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { useConfirm } from '@/components/confirm-dialog';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { FieldLabel } from '@/components/form/field-label';
import { WebsiteFieldBadge } from '@/components/inventory/website-field-badge';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
import {
	listingsQueryOptions,
	OUT_OF_STOCK_MODES,
	PRICE_MODES,
	publishListing,
	removeDatasheet,
	removeListing,
	saveListing,
	slugify,
	type TListing,
	type TListingInput,
	type TOutOfStockMode,
	type TPriceMode,
	uploadDatasheet,
} from '@/lib/catalog-api';
import { formatIdr } from '@/lib/format';
import { usePermission } from '@/lib/use-permission';

/**
 * The Website Listing section of a product detail (WA-5-2, ADR-0034): how the
 * product appears on the public website. It replaces the Website Catalog
 * page; the listing columns stay on the product and are served by
 * `/products/public/v1/catalog`.
 */
export function ProductWebsiteListing({ productId, productName }: { productId: string; productName: string }) {
	const { t } = useTranslation(['integrations', 'common']);
	const queryClient = useQueryClient();
	const confirm = useConfirm();
	const canRead = usePermission('catalog.read');
	// Saving creates the listing on first save, so both need the update grant.
	const canUpdate = usePermission('catalog.update');
	const canPublish = usePermission('catalog.publish');
	const canRemove = usePermission('catalog.archive');
	const { data, isPending, isError, error } = useQuery({ ...listingsQueryOptions(), enabled: canRead });
	const [editing, setEditing] = useState(false);
	const [busy, setBusy] = useState(false);

	const run = useCallback(
		async (work: () => Promise<unknown>, done: string) => {
			setBusy(true);
			try {
				await work();
				await queryClient.invalidateQueries({ queryKey: ['catalog'] });
				toast.success(done);
				return true;
			} catch (cause) {
				toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
				return false;
			} finally {
				setBusy(false);
			}
		},
		[queryClient, t],
	);

	if (!canRead) return null;
	const listing = data?.find((row) => row.id === productId && row.slug) ?? null;

	return (
		<Card>
			<CardHeader>
				<CardTitle className='flex items-center'>
					{t('integrations:catalog.title')}
					<WebsiteFieldBadge />
				</CardTitle>
				<CardDescription>{t('integrations:catalog.description')}</CardDescription>
				{listing && (
					<CardAction className='flex flex-wrap gap-2'>
						{canPublish && (
							<Button
								variant='outline'
								disabled={busy}
								onClick={() =>
									void run(
										() => publishListing(productId, !listing.isPublished),
										listing.isPublished ? t('integrations:catalog.hiddenDone') : t('integrations:catalog.publishedDone'),
									)
								}
							>
								{listing.isPublished ? <EyeOff aria-hidden='true' /> : <Globe aria-hidden='true' />}
								{listing.isPublished ? t('integrations:catalog.hide') : t('integrations:catalog.publish')}
							</Button>
						)}
						{canUpdate && (
							<Button variant='outline' disabled={busy} onClick={() => setEditing(true)}>
								<Pencil aria-hidden='true' />
								{t('integrations:catalog.edit')}
							</Button>
						)}
						{canRemove && (
							<Button
								variant='destructive'
								disabled={busy}
								onClick={async () => {
									const ok = await confirm({
										title: t('integrations:catalog.removeConfirm', { name: productName }),
										description: t('integrations:catalog.removeConfirmBody'),
										confirmLabel: t('integrations:catalog.remove'),
										destructive: true,
									});
									if (ok) await run(() => removeListing(productId), t('integrations:catalog.removed'));
								}}
							>
								<Trash2 aria-hidden='true' />
								{t('integrations:catalog.remove')}
							</Button>
						)}
					</CardAction>
				)}
			</CardHeader>
			<CardContent>
				{isError ? (
					<ErrorState error={error} />
				) : isPending ? null : !listing ? (
					<EmptyState
						icon={Globe}
						title={t('integrations:catalog.empty')}
						action={
							canUpdate ? (
								<Button onClick={() => setEditing(true)}>
									<Plus aria-hidden='true' />
									{t('integrations:catalog.new')}
								</Button>
							) : undefined
						}
					/>
				) : (
					<>
						<ListingSummary listing={listing} />
						<DatasheetRow
							listing={listing}
							canUpdate={canUpdate}
							busy={busy}
							onUpload={(file) => void run(() => uploadDatasheet(productId, file), t('integrations:catalog.datasheetSaved'))}
							onRemove={async () => {
								const ok = await confirm({
									title: t('integrations:catalog.datasheetRemoveConfirm'),
									confirmLabel: t('integrations:catalog.remove'),
									destructive: true,
								});
								if (ok) await run(() => removeDatasheet(productId), t('integrations:catalog.datasheetRemoved'));
							}}
						/>
					</>
				)}
			</CardContent>
			{editing && (
				<ListingDialog
					productId={productId}
					productName={productName}
					listing={listing}
					busy={busy}
					onClose={() => setEditing(false)}
					onSave={async (input) => {
						if (await run(() => saveListing(productId, input), t('integrations:catalog.saved'))) setEditing(false);
					}}
				/>
			)}
		</Card>
	);
}

function ListingSummary({ listing }: { listing: TListing }) {
	const { t } = useTranslation(['integrations']);
	const rows: [string, React.ReactNode][] = [
		[
			t('integrations:catalog.status'),
			<Badge key='status' variant={listing.isPublished ? 'default' : 'outline'}>
				{listing.isPublished ? t('integrations:catalog.published') : t('integrations:catalog.hidden')}
			</Badge>,
		],
		[t('integrations:catalog.slug'), <span key='slug' className='font-mono text-xs'>{listing.slug}</span>],
		[
			t('integrations:catalog.price'),
			listing.priceMode === 'rfq' ? t('integrations:catalog.quotation') : formatIdr(listing.sellingPrice),
		],
		[t('integrations:catalog.priceCaption'), listing.priceCaption ?? '—'],
		[t('integrations:catalog.outOfStock'), t(`integrations:catalog.outOfStock.${listing.outOfStockMode}`)],
		[t('integrations:catalog.leadTime'), listing.leadTimeLabel ?? '—'],
		[t('integrations:catalog.specs'), listing.listingSpecs ?? '—'],
		[t('integrations:catalog.applications'), listing.applications.length ? listing.applications.join(', ') : '—'],
		[t('integrations:catalog.popularity'), listing.popularity],
		[
			t('integrations:catalog.featured'),
			listing.isFeatured ? (
				<Badge key='featured' variant='default' className='gap-1'>
					<Star aria-hidden='true' className='size-3' />
					{t('integrations:catalog.featuredYes')}
				</Badge>
			) : (
				'—'
			),
		],
	];
	return (
		<div className='flex flex-col gap-4'>
			<SummaryGrid rows={rows} />
			<div className='grid gap-4 text-sm sm:grid-cols-2'>
				<div>
					<p className='text-muted-foreground'>{t('integrations:catalog.summary')}</p>
					<p className='mt-1 whitespace-pre-line'>{listing.websiteSummary ?? '—'}</p>
				</div>
				<div>
					<p className='text-muted-foreground'>{t('integrations:catalog.features')}</p>
					{listing.websiteFeatures.length ? (
						<ul className='mt-1 list-disc pl-5'>
							{listing.websiteFeatures.map((feature, index) => (
								<li key={`${index}-${feature}`}>{feature}</li>
							))}
						</ul>
					) : (
						<p className='mt-1'>—</p>
					)}
				</div>
			</div>
			<div className='text-sm'>
				<p className='text-muted-foreground'>{t('integrations:catalog.specTable')}</p>
				{listing.websiteSpecs.length ? (
					<table className='mt-1 w-full max-w-xl border-collapse'>
						<tbody>
							{listing.websiteSpecs.map((row, index) => (
								<tr key={`${row.label}-${index}`} className='border-b last:border-0'>
									<th scope='row' className='w-2/5 py-1 pr-4 text-left font-medium'>
										{row.label}
									</th>
									<td className='py-1'>{row.value}</td>
								</tr>
							))}
						</tbody>
					</table>
				) : (
					<p className='mt-1'>—</p>
				)}
			</div>
		</div>
	);
}

function SummaryGrid({ rows }: { rows: [string, React.ReactNode][] }) {
	return (
		<dl className='grid grid-cols-1 gap-4 text-sm sm:grid-cols-3'>
			{rows.map(([label, value]) => (
				<div key={label}>
					<dt className='text-muted-foreground'>{label}</dt>
					<dd className='mt-1'>{value}</dd>
				</div>
			))}
		</dl>
	);
}

/** ERP-0333 (WP-1): the datasheet PDF behind "Download datasheet" on the website. */
function DatasheetRow({
	listing,
	canUpdate,
	busy,
	onUpload,
	onRemove,
}: {
	listing: TListing;
	canUpdate: boolean;
	busy: boolean;
	onUpload: (file: File) => void;
	onRemove: () => void;
}) {
	const { t } = useTranslation(['integrations']);
	const input = useRef<HTMLInputElement>(null);
	return (
		<div className='mt-4 flex flex-wrap items-center gap-2 border-t pt-4 text-sm'>
			<span className='text-muted-foreground'>{t('integrations:catalog.datasheet')}</span>
			{listing.datasheetUrl ? (
				<a
					className='inline-flex items-center gap-1 font-medium underline-offset-4 hover:underline'
					href={listing.datasheetUrl}
					target='_blank'
					rel='noreferrer'
				>
					<Download aria-hidden='true' className='size-4' />
					{t('integrations:catalog.datasheetOpen')}
				</a>
			) : (
				<span>—</span>
			)}
			{canUpdate && (
				<>
					<input
						ref={input}
						type='file'
						accept='application/pdf,.pdf'
						className='sr-only'
						aria-label={t('integrations:catalog.datasheetUpload')}
						onChange={(event) => {
							const file = event.target.files?.[0];
							event.target.value = '';
							if (file) onUpload(file);
						}}
					/>
					<Button type='button' size='sm' variant='outline' disabled={busy} onClick={() => input.current?.click()}>
						<FileUp aria-hidden='true' />
						{listing.datasheetUrl ? t('integrations:catalog.datasheetReplace') : t('integrations:catalog.datasheetUpload')}
					</Button>
					{listing.datasheetUrl && (
						<Button type='button' size='sm' variant='ghost' disabled={busy} onClick={onRemove}>
							<Trash2 aria-hidden='true' />
							{t('integrations:catalog.remove')}
						</Button>
					)}
				</>
			)}
			<span className='w-full text-xs text-muted-foreground'>
				{t('integrations:catalog.datasheetHint', { max: LIMITS.datasheetMb })}
			</span>
		</div>
	);
}

function ListingDialog({
	productId,
	productName,
	listing,
	busy,
	onClose,
	onSave,
}: {
	productId: string;
	productName: string;
	listing: TListing | null;
	busy: boolean;
	onClose: () => void;
	onSave: (input: TListingInput) => Promise<void>;
}) {
	const { t } = useTranslation(['integrations', 'common']);
	const [slug, setSlug] = useState(listing?.slug ?? slugify(productName));
	const [specs, setSpecs] = useState(listing?.listingSpecs ?? '');
	const [priceMode, setPriceMode] = useState<TPriceMode>(listing?.priceMode ?? 'list');
	const [priceCaption, setPriceCaption] = useState(listing?.priceCaption ?? '');
	const [outOfStockMode, setOutOfStockMode] = useState<TOutOfStockMode>(listing?.outOfStockMode ?? 'request');
	const [leadTimeLabel, setLeadTimeLabel] = useState(listing?.leadTimeLabel ?? '');
	const [applications, setApplications] = useState((listing?.applications ?? []).join(', '));
	const [popularity, setPopularity] = useState(String(listing?.popularity ?? 0));
	const [summary, setSummary] = useState(listing?.websiteSummary ?? '');
	// One feature per line; empty lines are dropped on save.
	const [features, setFeatures] = useState((listing?.websiteFeatures ?? []).join('\n'));
	const [specRows, setSpecRows] = useState<{ key: number; label: string; value: string }[]>(() =>
		(listing?.websiteSpecs ?? []).map((row, index) => ({ key: index, ...row })),
	);
	const nextKey = useRef(specRows.length);
	const [featured, setFeatured] = useState(listing?.isFeatured ?? false);
	const id = (name: string) => `listing-${productId}-${name}`;
	const featureLines = features
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean);
	const tooManyFeatures = featureLines.length > LIMITS.features;

	return (
		<Dialog open onOpenChange={(next) => !next && onClose()}>
			<ScrollDialogContent className='sm:max-w-xl'>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						void onSave({
							slug,
							specs: specs.trim() || null,
							priceMode,
							priceCaption: priceCaption.trim() || null,
							outOfStockMode,
							leadTimeLabel: leadTimeLabel.trim() || null,
							applications: applications
								.split(',')
								.map((tag) => tag.trim())
								.filter(Boolean),
							popularity: Number(popularity) || 0,
							summary: summary.trim() || null,
							features: featureLines,
							specTable: specRows
								.map((row) => ({ label: row.label.trim(), value: row.value.trim() }))
								.filter((row) => row.label && row.value),
							featured,
						});
					}}
				>
					<DialogHeader>
						<DialogTitle>{listing ? t('integrations:catalog.edit') : t('integrations:catalog.new')}</DialogTitle>
					</DialogHeader>
					<FieldGroup className='py-4'>
						<Field>
							<FieldLabel htmlFor={id('slug')}>{t('integrations:catalog.slug')}</FieldLabel>
							<Input
								id={id('slug')}
								required
								maxLength={120}
								pattern='[a-z0-9]+(-[a-z0-9]+)*'
								value={slug}
								onChange={(event) => setSlug(event.target.value.toLowerCase())}
							/>
							<FieldDescription>{t('integrations:catalog.slugHint')}</FieldDescription>
						</Field>
						<Field>
							<FieldLabel htmlFor={id('specs')} optional>
								{t('integrations:catalog.specs')}
							</FieldLabel>
							<Input id={id('specs')} maxLength={400} value={specs} onChange={(event) => setSpecs(event.target.value)} />
							<FieldDescription>{t('integrations:catalog.specsHint')}</FieldDescription>
						</Field>
						<div className='grid gap-4 sm:grid-cols-2'>
							<Field>
								<FieldLabel htmlFor={id('price-mode')}>{t('integrations:catalog.priceMode')}</FieldLabel>
								<Select value={priceMode} onValueChange={(value: string | null) => setPriceMode(value as TPriceMode)}>
									<SelectTrigger id={id('price-mode')} className='w-full'>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{PRICE_MODES.map((mode) => (
											<SelectItem key={mode} value={mode}>
												{t(`integrations:catalog.priceMode.${mode}`)}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</Field>
							<Field>
								<FieldLabel htmlFor={id('caption')} optional>
									{t('integrations:catalog.priceCaption')}
								</FieldLabel>
								<Input id={id('caption')} maxLength={120} value={priceCaption} onChange={(event) => setPriceCaption(event.target.value)} />
							</Field>
							<Field>
								<FieldLabel htmlFor={id('out')}>{t('integrations:catalog.outOfStock')}</FieldLabel>
								<Select value={outOfStockMode} onValueChange={(value: string | null) => setOutOfStockMode(value as TOutOfStockMode)}>
									<SelectTrigger id={id('out')} className='w-full'>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{OUT_OF_STOCK_MODES.map((mode) => (
											<SelectItem key={mode} value={mode}>
												{t(`integrations:catalog.outOfStock.${mode}`)}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</Field>
							<Field>
								<FieldLabel htmlFor={id('lead')} optional>
									{t('integrations:catalog.leadTime')}
								</FieldLabel>
								<Input id={id('lead')} maxLength={60} value={leadTimeLabel} onChange={(event) => setLeadTimeLabel(event.target.value)} />
							</Field>
						</div>
						<Field>
							<FieldLabel htmlFor={id('apps')} optional>
								{t('integrations:catalog.applications')}
							</FieldLabel>
							<Input id={id('apps')} value={applications} onChange={(event) => setApplications(event.target.value)} />
							<FieldDescription>{t('integrations:catalog.applicationsHint')}</FieldDescription>
						</Field>
						<Field>
							<FieldLabel htmlFor={id('popularity')} optional>
								{t('integrations:catalog.popularity')}
							</FieldLabel>
							<Input
								id={id('popularity')}
								type='number'
								min='0'
								step='1'
								inputMode='numeric'
								value={popularity}
								onChange={(event) => setPopularity(event.target.value)}
							/>
						</Field>
						<Field orientation='horizontal'>
							<Checkbox id={id('featured')} checked={featured} onCheckedChange={(checked) => setFeatured(checked === true)} />
							<FieldLabel htmlFor={id('featured')}>{t('integrations:catalog.featuredLabel')}</FieldLabel>
						</Field>
						<p className='text-sm font-medium'>{t('integrations:catalog.detailSection')}</p>
						<Field>
							<FieldLabel htmlFor={id('summary')} optional>
								{t('integrations:catalog.summary')}
							</FieldLabel>
							<Textarea
								id={id('summary')}
								rows={4}
								maxLength={LIMITS.summary}
								value={summary}
								onChange={(event) => setSummary(event.target.value)}
							/>
							<FieldDescription>{t('integrations:catalog.summaryHint')}</FieldDescription>
						</Field>
						<Field data-invalid={tooManyFeatures ? true : undefined}>
							<FieldLabel htmlFor={id('features')} optional>
								{t('integrations:catalog.features')}
							</FieldLabel>
							<Textarea
								id={id('features')}
								rows={4}
								value={features}
								aria-invalid={tooManyFeatures ? true : undefined}
								onChange={(event) => setFeatures(event.target.value)}
							/>
							<FieldDescription>
								{t('integrations:catalog.featuresHint', { max: LIMITS.features, length: LIMITS.featureLength })}
							</FieldDescription>
						</Field>
						<fieldset className='flex flex-col gap-2'>
							<legend className='text-sm font-medium'>
								{t('integrations:catalog.specTable')}{' '}
								<span className='font-normal text-muted-foreground'>({t('common:form.optional')})</span>
							</legend>
							{specRows.map((row, index) => (
								<div key={row.key} className='grid grid-cols-[1fr_1.5fr_auto] gap-2'>
									<Input
										aria-label={t('integrations:catalog.specLabel', { n: index + 1 })}
										placeholder={t('integrations:catalog.specLabelPlaceholder')}
										maxLength={LIMITS.specLabelLength}
										value={row.label}
										onChange={(event) =>
											setSpecRows((rows) => rows.map((r) => (r.key === row.key ? { ...r, label: event.target.value } : r)))
										}
									/>
									<Input
										aria-label={t('integrations:catalog.specValue', { n: index + 1 })}
										placeholder={t('integrations:catalog.specValuePlaceholder')}
										maxLength={LIMITS.specValueLength}
										value={row.value}
										onChange={(event) =>
											setSpecRows((rows) => rows.map((r) => (r.key === row.key ? { ...r, value: event.target.value } : r)))
										}
									/>
									<Button
										type='button'
										variant='ghost'
										size='icon'
										aria-label={t('integrations:catalog.specRemove', { n: index + 1 })}
										onClick={() => setSpecRows((rows) => rows.filter((r) => r.key !== row.key))}
									>
										<X aria-hidden='true' />
									</Button>
								</div>
							))}
							<Button
								type='button'
								variant='outline'
								size='sm'
								className='self-start'
								disabled={specRows.length >= LIMITS.specs}
								onClick={() => setSpecRows((rows) => [...rows, { key: nextKey.current++, label: '', value: '' }])}
							>
								<Plus aria-hidden='true' />
								{t('integrations:catalog.specAdd')}
							</Button>
							<FieldDescription>{t('integrations:catalog.specTableHint', { max: LIMITS.specs })}</FieldDescription>
						</fieldset>
					</FieldGroup>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={busy || !slug || tooManyFeatures}>
							{t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
