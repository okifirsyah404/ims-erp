import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { humanizeIdentifier } from './format';

/**
 * Labels a server source/document type code (`supplier_bill`,
 * `goods_receipt`, `ppn_settlement`, ...) and a journal source module
 * (`finance`, `sale`, ...) for display (U-4).
 *
 * @remarks
 * The codes come from the server (journal `sourceType`, document registry
 * `documentType` / `sourceType`, stock movement `referenceType`), so the
 * labels are composed keys under `common:sourceType.` and
 * `common:sourceModule.`. A code without a label yet is humanized instead
 * of printed raw.
 */
export function useSourceTypeLabel() {
	const { t, i18n } = useTranslation(['common']);
	const sourceTypeLabel = useCallback(
		(type: string | null | undefined): string => {
			if (!type) return '—';
			return i18n.exists(`common:sourceType.${type}`)
				? t(`common:sourceType.${type}` as 'common:action.edit')
				: humanizeIdentifier(type);
		},
		[i18n, t],
	);
	const sourceModuleLabel = useCallback(
		(module: string | null | undefined): string => {
			if (!module) return '—';
			return i18n.exists(`common:sourceModule.${module}`)
				? t(`common:sourceModule.${module}` as 'common:action.edit')
				: humanizeIdentifier(module);
		},
		[i18n, t],
	);
	return { sourceTypeLabel, sourceModuleLabel };
}
