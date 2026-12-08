import { useTranslation } from 'react-i18next';

import { MAX_ATTENDANCE_RADIUS_METERS, type TRadiusError } from '@/lib/attendance-radius';

/** The worded error of a radius draft (`common:formError.*` with the field label). */
export function useRadiusErrorText() {
	const { t } = useTranslation(['projects', 'common']);
	return (error: TRadiusError, label: string): string | undefined => {
		switch (error) {
			case 'required':
				return t('common:formError.required', { label });
			case 'invalid':
				return t('common:formError.invalidFormat', { label });
			case 'min':
				return t('projects:radius.errorMin', { label });
			case 'max':
				return t('projects:radius.errorMax', { label, max: MAX_ATTENDANCE_RADIUS_METERS });
			default:
				return undefined;
		}
	};
}
