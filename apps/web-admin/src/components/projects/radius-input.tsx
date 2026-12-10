import { useTranslation } from 'react-i18next';

import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { MAX_ATTENDANCE_RADIUS_METERS, RADIUS_UNITS, type TRadiusDraft, type TRadiusUnit } from '@/lib/attendance-radius';

/**
 * A check-in radius as a number plus a `m` / `km` unit (WA-3-1). The form
 * keeps the draft and converts it to whole metres on save
 * (`radiusToMeters`); the unit is never sent.
 */
export function RadiusInput({
	id,
	value,
	onChange,
	invalid,
	disabled,
}: {
	id: string;
	value: TRadiusDraft;
	onChange: (next: TRadiusDraft) => void;
	invalid?: boolean;
	disabled?: boolean;
}) {
	const { t } = useTranslation(['projects']);
	return (
		<div className='flex gap-2'>
			<Input
				id={id}
				type='number'
				inputMode='decimal'
				min={value.unit === 'km' ? '0.001' : '1'}
				max={value.unit === 'km' ? String(MAX_ATTENDANCE_RADIUS_METERS / 1000) : String(MAX_ATTENDANCE_RADIUS_METERS)}
				step={value.unit === 'km' ? '0.001' : '1'}
				className='min-w-0 flex-1'
				aria-invalid={invalid || undefined}
				disabled={disabled}
				value={value.value}
				onChange={(event) => onChange({ ...value, value: event.target.value })}
			/>
			<Select value={value.unit} disabled={disabled} onValueChange={(unit: string | null) => unit && onChange({ ...value, unit: unit as TRadiusUnit })}>
				<SelectTrigger className='w-36' aria-label={t('projects:radius.unit')}>
					<SelectValue>{(unit: string) => t(`projects:radius.unitOption.${unit as TRadiusUnit}`)}</SelectValue>
				</SelectTrigger>
				<SelectContent>
					{RADIUS_UNITS.map((unit) => (
						<SelectItem key={unit} value={unit}>
							{t(`projects:radius.unitOption.${unit}`)}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</div>
	);
}

