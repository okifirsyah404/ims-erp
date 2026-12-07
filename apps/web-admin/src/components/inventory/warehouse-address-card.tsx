import { useQuery } from '@tanstack/react-query';
import { MapPin, MapPinOff, Pencil, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import {
	Card,
	CardAction,
	CardContent,
	CardHeader,
	CardTitle,
} from '@ims-erp/ui/components/card';
import { Skeleton } from '@ims-erp/ui/components/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from '@ims-erp/ui/components/tooltip';
import { EmptyState } from '@/components/empty-state';
import { AddressMapView } from '@/components/form/address-location-field';
import { villageChainQueryOptions } from '@/lib/location-api';
import type { TWarehouseAddress } from '@/lib/warehouse-api';

/**
 * Section 2 of the warehouse detail (WA-7-2): the complete address and a
 * read-only map of its point. No section title; the title sits in the card.
 *
 * @remarks
 * Region names come from the stored village id. A missing point shows a
 * small empty state; a missing address shows the "add address" action.
 * Both actions open the edit dialog through `onEdit`.
 */
export function WarehouseAddressCard({
	address,
	onEdit,
}: {
	address: TWarehouseAddress | null;
	onEdit: () => void;
}) {
	const { t } = useTranslation(['warehouse', 'common']);
	const editLabel = t('warehouse:warehouses.editAddress');

	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('warehouse:warehouseForm.address')}</CardTitle>
				{address ? (
					<CardAction>
						<Tooltip>
							<TooltipTrigger
								render={
									<Button variant='ghost' size='icon' aria-label={editLabel} onClick={onEdit} />
								}
							>
								<Pencil className='size-4' />
							</TooltipTrigger>
							<TooltipContent>{editLabel}</TooltipContent>
						</Tooltip>
					</CardAction>
				) : null}
			</CardHeader>
			<CardContent>
				{address ? (
					// The address lines, then the map at the full card width.
					<div className='flex flex-col gap-6'>
						<AddressLines address={address} />
						{address.latitude !== null && address.longitude !== null ? (
							<AddressMapView
								latitude={Number(address.latitude)}
								longitude={Number(address.longitude)}
								height='22rem'
							/>
						) : (
							<EmptyState
								icon={MapPinOff}
								size='sm'
								bordered
								title={t('warehouse:warehouses.noMapPointTitle')}
								description={t('warehouse:warehouses.noMapPoint')}
								action={
									<Button variant='outline' size='sm' onClick={onEdit}>
										<Pencil data-icon='inline-start' />
										{editLabel}
									</Button>
								}
							/>
						)}
					</div>
				) : (
					<EmptyState
						icon={MapPin}
						title={t('warehouse:warehouses.noAddressTitle')}
						description={t('warehouse:warehouses.noAddress')}
						className='py-4'
						action={
							<Button onClick={onEdit}>
								<Plus data-icon='inline-start' />
								{t('warehouse:warehouses.addAddress')}
							</Button>
						}
					/>
				)}
			</CardContent>
		</Card>
	);
}

/** Label, street, RT/RW, village → province and postal code as a list. */
function AddressLines({ address }: { address: TWarehouseAddress }) {
	const { t } = useTranslation(['warehouse', 'common']);
	const chain = useQuery(villageChainQueryOptions(address.villageId));
	const rtRw = [address.rt && `RT ${address.rt}`, address.rw && `RW ${address.rw}`]
		.filter(Boolean)
		.join(' / ');

	const region = (name: string | null | undefined) =>
		chain.isPending && address.villageId ? <Skeleton className='h-4 w-32' /> : (name ?? '—');

	const rows: Array<[string, ReactNode]> = [
		[t('warehouse:address.label'), address.label ?? '—'],
		[t('common:addressPicker.addressLine'), address.addressLine],
		[`${t('warehouse:address.rt')} / ${t('warehouse:address.rw')}`, rtRw || '—'],
		[t('warehouse:address.village'), region(chain.data?.village?.name)],
		[t('warehouse:address.district'), region(chain.data?.district?.name)],
		[t('warehouse:address.regency'), region(chain.data?.regency?.name)],
		[t('warehouse:address.province'), region(chain.data?.province?.name)],
		[t('warehouse:address.postalCode'), address.postalCode ?? '—'],
	];

	return (
		<dl className='grid grid-cols-[minmax(0,10rem)_1fr] gap-x-4 gap-y-2 text-sm'>
			{rows.map(([label, value]) => (
				<div key={label} className='contents'>
					<dt className='text-muted-foreground'>{label}</dt>
					<dd className='min-w-0 break-words'>{value}</dd>
				</div>
			))}
		</dl>
	);
}
