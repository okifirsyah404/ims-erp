import { lazy, Suspense, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import type { TAddressLocationValue } from '@ims-erp/map/components/address-location-picker';
import { Skeleton } from '@ims-erp/ui/components/skeleton';

/** Leaflet touches `window`; the picker is loaded only when a form shows it. */
const AddressLocationPicker = lazy(() =>
	import('@ims-erp/map/components/address-location-picker').then((module) => ({
		default: module.AddressLocationPicker,
	})),
);

/**
 * The shared address picker of `@ims-erp/map`, lazy-loaded and labelled
 * from the `common` bundle.
 *
 * @remarks
 * `children` is the region combobox rendered beside the map. The point is
 * optional; the owning form decides whether its address needs one.
 */
export function AddressLocationField({
	value,
	onChange,
	children,
	disabled,
}: {
	value: TAddressLocationValue;
	onChange: (next: TAddressLocationValue) => void;
	children?: ReactNode;
	disabled?: boolean;
}) {
	const { t } = useTranslation('common');
	return (
		<Suspense
			fallback={
				<div className='grid gap-4 sm:grid-cols-2' aria-busy='true'>
					<div className='flex flex-col gap-3'>
						<Skeleton className='h-9 w-full' />
						<Skeleton className='h-9 w-full' />
						<Skeleton className='h-9 w-full' />
					</div>
					<Skeleton className='h-80 w-full' />
				</div>
			}
		>
			<AddressLocationPicker
				value={value}
				onChange={onChange}
				disabled={disabled}
				labels={{
					addressLine: t('addressPicker.addressLine'),
					addressPlaceholder: t('addressPicker.addressPlaceholder'),
					map: t('addressPicker.map'),
					mapHint: t('addressPicker.mapHint'),
					latitude: t('addressPicker.latitude'),
					longitude: t('addressPicker.longitude'),
				}}
			>
				{children}
			</AddressLocationPicker>
		</Suspense>
	);
}

/** The read-only map, lazy for the same reason as the picker. */
const AddressLocationMap = lazy(() =>
	import('@ims-erp/map/components/address-location-map').then((module) => ({
		default: module.AddressLocationMap,
	})),
);

/** Read-only map of a saved address point (detail pages). */
export function AddressMapView({
	latitude,
	longitude,
	height = '16rem',
}: {
	latitude: number;
	longitude: number;
	height?: string;
}) {
	const { t } = useTranslation('common');
	return (
		<Suspense fallback={<Skeleton className='w-full rounded-lg' style={{ height }} />}>
			<AddressLocationMap
				latitude={latitude}
				longitude={longitude}
				height={height}
				label={t('addressPicker.map')}
			/>
		</Suspense>
	);
}
