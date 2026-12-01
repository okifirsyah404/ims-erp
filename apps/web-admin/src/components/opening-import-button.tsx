import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@ims-erp/ui/components/button';
import { Upload } from 'lucide-react';
import { ImportDialog } from '@/components/import-dialog';
import { toast } from '@/components/toast';
import { OPENING_IMPORTS, type TOpeningImport, uploadOpeningImport } from '@/lib/import-api';

/**
 * "Import" for an opening data list (L-12-D, NM-1, NM-2): downloads the
 * template and uploads it, all rows or none. The page shows it only to callers
 * allowed to create the records (`create`, or `product.import` for products);
 * the server checks again.
 */
export function OpeningImportButton({
	kind,
	onDone,
	query,
}: {
	kind: TOpeningImport;
	onDone: () => void;
	/** Extra upload parameters, e.g. the opening balances' `asOfDate` (PH-IMPOR). */
	query?: Record<string, string>;
}) {
	const { t } = useTranslation(['common']);
	const [open, setOpen] = useState(false);
	const endpoints = OPENING_IMPORTS[kind];
	return (
		<>
			<Button variant='outline' onClick={() => setOpen(true)} title={t(`common:import.hint.${kind}`)}>
				<Upload className='size-4' aria-hidden='true' />
				{t('common:import.action')}
			</Button>
			<ImportDialog
				open={open}
				onOpenChange={setOpen}
				templatePath={endpoints.template}
				templateName={endpoints.file}
				templateLabel={t('common:import.template')}
				onImport={async (file) => {
					const result = await uploadOpeningImport(kind, file, query);
					if (result.adjustmentCode) toast.success(t('common:import.openingStockDraft', { code: result.adjustmentCode }));
					return result;
				}}
				onDone={onDone}
			/>
		</>
	);
}
