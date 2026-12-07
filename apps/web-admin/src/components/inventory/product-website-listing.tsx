import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EyeOff, Globe, Pencil, Plus, Trash2 } from 'lucide-react';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Dialog, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldGroup } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { useConfirm } from '@/components/confirm-dialog';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { FieldLabel } from '@/components/form/field-label';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
import {
	listingsQueryOptions,
	OUT_OF_STOCK_MODES,
	PRICE_MODES,
	publishListing,
	removeListing,
	saveListing,
	slugify,
	type TListing,
	type TListingInput,
	type TOutOfStockMode,
	type TPriceMode,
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
				<CardTitle>{t('integrations:catalog.title')}</CardTitle>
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
					<ListingSummary listing={listing} />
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
	];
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
	const id = (name: string) => `listing-${productId}-${name}`;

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
					</FieldGroup>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={busy || !slug}>
							{t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
