import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { TAddressLocationValue } from '@ims-erp/map/components/address-location-picker';
import { Button } from '@ims-erp/ui/components/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import {
	FieldLabel as ChoiceLabel,
	Field,
	FieldContent,
	FieldDescription,
	FieldGroup,
	FieldLegend,
	FieldSet,
	FieldTitle,
} from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { RadioGroup, RadioGroupItem } from '@ims-erp/ui/components/radio-group';
import { RequiredLegend } from '@/components/form/field-label';
import { AddressLocationField } from '@/components/form/address-location-field';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { EMPTY_LOCATION_SELECTION, LocationCascade, type TLocationSelection } from '@/components/inventory/location-cascade';
import { acceptOrFocus, causeMessage, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';
import { RadiusInput } from '@/components/projects/radius-input';
import { useRadiusErrorText } from '@/components/projects/use-radius-error-text';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
import { formatRadius, radiusFromMeters, radiusToMeters, type TRadiusDraft, validateRadius } from '@/lib/attendance-radius';
import { createProjectSite, type TProjectSite, updateProjectSite } from '@/lib/project-api';

type TRadiusMode = 'project' | 'own';

/** The picker value of a stored site (coordinates are decimal strings). */
function addressOf(site: TProjectSite | null): TAddressLocationValue {
	const address = site?.address;
	const latitude = address?.latitude == null ? null : Number(address.latitude);
	const longitude = address?.longitude == null ? null : Number(address.longitude);
	return {
		addressLine: address?.addressLine ?? '',
		villageId: address?.villageId ?? null,
		latitude: latitude !== null && Number.isFinite(latitude) ? latitude : null,
		longitude: longitude !== null && Number.isFinite(longitude) ? longitude : null,
	};
}

/** The combobox chain of a stored site, straight from its village path. */
function locationOf(site: TProjectSite | null): TLocationSelection {
	const path = site?.address?.villagePath;
	if (!path) return EMPTY_LOCATION_SELECTION;
	return { provinceId: path.provinceId, regencyId: path.regencyId, districtId: path.districtId, villageId: path.villageId };
}

/**
 * Create or edit a project site (WA-3-1): label, the shared address picker
 * (text, region combobox and map; the point is **required**), and the
 * radius choice. "Follow project radius" (default) sends `null`; "Own radius"
 * starts empty (never prefilled with the project radius) and is converted to
 * whole metres. The map circle shows the effective radius and redraws live.
 * Mount it only while open so every opening starts from the site.
 */
export function ProjectSiteDialog({
	projectId,
	projectRadiusMeters,
	site,
	onClose,
}: {
	projectId: string;
	projectRadiusMeters: number;
	/** Null = a new site. */
	site: TProjectSite | null;
	onClose: () => void;
}) {
	const { t, i18n } = useTranslation(['projects', 'common']);
	const queryClient = useQueryClient();
	const radiusError = useRadiusErrorText();
	const [label, setLabel] = useState(site?.label ?? '');
	const [address, setAddress] = useState<TAddressLocationValue>(() => addressOf(site));
	const [location, setLocation] = useState<TLocationSelection>(() => locationOf(site));
	const [mode, setMode] = useState<TRadiusMode>(site?.radiusMeters != null ? 'own' : 'project');
	const [ownRadius, setOwnRadius] = useState<TRadiusDraft>(() =>
		site?.radiusMeters != null ? radiusFromMeters(site.radiusMeters) : { value: '', unit: 'm' },
	);
	const [errors, setErrors] = useState<TFormErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	const ownMeters = radiusToMeters(ownRadius);
	// The circle: the project radius, or the own radius once it is a valid number.
	const circleMeters = mode === 'project' ? projectRadiusMeters : validateRadius(ownRadius) === null ? ownMeters : null;

	function validate(): TFormErrors {
		const required = (field: string) => t('common:formError.required', { label: field });
		return {
			'site-label': label.trim() ? undefined : required(t('projects:sites.label')),
			'address-line': address.addressLine.trim() ? undefined : required(t('common:addressPicker.addressLine')),
			'address-latitude': address.latitude !== null && address.longitude !== null ? undefined : t('projects:sites.pointRequired'),
			'site-radius': mode === 'own' ? radiusError(validateRadius(ownRadius), t('projects:sites.ownRadius')) : undefined,
		};
	}

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-3xl'>
				<form
					noValidate
					className='flex flex-col gap-4'
					onSubmit={async (event) => {
						event.preventDefault();
						setFormMessage(null);
						if (!acceptOrFocus(validate(), setErrors)) return;
						setBusy(true);
						try {
							const input = {
								label: label.trim(),
								addressLine: address.addressLine.trim(),
								villageId: address.villageId,
								latitude: address.latitude as number,
								longitude: address.longitude as number,
								radiusMeters: mode === 'own' ? ownMeters : null,
							};
							if (site) await updateProjectSite(projectId, site.id, input);
							else await createProjectSite(projectId, input);
							await queryClient.invalidateQueries({ queryKey: ['projects', 'detail', projectId, 'sites'] });
							toast.success(t('projects:sites.saved'));
							onClose();
						} catch (cause) {
							setFormMessage(causeMessage(cause, t('common:error.failed')));
						} finally {
							setBusy(false);
						}
					}}
				>
					<DialogHeader>
						<DialogTitle>{site ? t('projects:sites.editTitle') : t('projects:sites.addTitle')}</DialogTitle>
						<DialogDescription>{t('projects:sites.dialogHint')}</DialogDescription>
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={summaryItems(errors)} formMessage={formMessage} />
					<FieldGroup>
						<FormField id='site-label' label={t('projects:sites.label')} required error={errors['site-label']} description={t('projects:sites.labelHint')}>
							<Input
								id='site-label'
								maxLength={100}
								aria-invalid={Boolean(errors['site-label']) || undefined}
								value={label}
								onChange={(event) => setLabel(event.target.value)}
							/>
						</FormField>
						<AddressLocationField
							value={address}
							onChange={(next) => {
								setAddress(next);
								// Clear the address errors as soon as they are fixed (ERP-0330-F4).
								setErrors((current) => ({
									...current,
									'address-line': next.addressLine.trim() ? undefined : current['address-line'],
									'address-latitude': next.latitude !== null && next.longitude !== null ? undefined : current['address-latitude'],
								}));
							}}
							radiusMeters={circleMeters}
							mapHint={t('projects:sites.mapHint')}
						>
							<LocationCascade
								value={location}
								initialVillageId={site?.address?.villageId ?? null}
								onChange={(next) => {
									setLocation(next);
									setAddress((current) => ({ ...current, villageId: next.villageId }));
								}}
							/>
						</AddressLocationField>
						{(errors['address-line'] || errors['address-latitude']) && (
							<p className='text-sm text-destructive' role='alert'>
								{errors['address-line'] ?? errors['address-latitude']}
							</p>
						)}
						<FieldSet>
							<FieldLegend variant='label'>{t('projects:sites.radius')}</FieldLegend>
							<RadioGroup
								aria-label={t('projects:sites.radius')}
								value={mode}
								onValueChange={(value) => setMode(value as TRadiusMode)}
								className='grid gap-3 sm:grid-cols-2'
							>
								<ChoiceLabel htmlFor='site-radius-project'>
									<Field orientation='horizontal'>
										<FieldContent>
											<FieldTitle>{t('projects:sites.followProject', { radius: formatRadius(projectRadiusMeters, i18n.language) })}</FieldTitle>
											<FieldDescription>{t('projects:sites.followProjectHint')}</FieldDescription>
										</FieldContent>
										<RadioGroupItem value='project' id='site-radius-project' />
									</Field>
								</ChoiceLabel>
								<ChoiceLabel htmlFor='site-radius-own'>
									<Field orientation='horizontal'>
										<FieldContent>
											<FieldTitle>{t('projects:sites.ownRadius')}</FieldTitle>
											<FieldDescription>{t('projects:sites.ownRadiusHint')}</FieldDescription>
										</FieldContent>
										<RadioGroupItem value='own' id='site-radius-own' />
									</Field>
								</ChoiceLabel>
							</RadioGroup>
						</FieldSet>
						{mode === 'own' && (
							<FormField id='site-radius' label={t('projects:sites.ownRadius')} required error={errors['site-radius']} description={t('projects:radius.unitHint')}>
								<RadiusInput id='site-radius' value={ownRadius} onChange={setOwnRadius} invalid={Boolean(errors['site-radius'])} />
							</FormField>
						)}
					</FieldGroup>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={busy}>
							{busy ? t('common:action.saving') : t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
