import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@ims-erp/ui/components/button';
import { Download } from 'lucide-react';
import { toast } from '@/components/toast';
import { downloadFile } from '@/lib/download';

/** Today's business date (Asia/Jakarta) as `YYYY-MM-DD`, like the server's file name. */
function today(): string {
	return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

/**
 * "Export" for a main list (M12-16-D): downloads the list with the filters on
 * screen as `.xlsx`. The page shows the button only to holders of the
 * resource's `export` permission; the server checks it again and writes the
 * audit entry.
 *
 * @param path - The export endpoint, e.g. `/sales/invoices/export`
 * @param params - The list filters on screen (paging is ignored by the server)
 * @param name - The file name prefix, e.g. `invoices`
 */
export function ExportListButton({
	path,
	params,
	name,
}: {
	path: string;
	params: Record<string, string | number | undefined | null>;
	name: string;
}) {
	const { t } = useTranslation('common');
	const [busy, setBusy] = useState(false);

	async function run() {
		const search = new URLSearchParams();
		for (const [key, value] of Object.entries(params)) {
			if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
		}
		setBusy(true);
		try {
			await downloadFile(`${path}${search.size ? `?${search}` : ''}`, `${name}-${today()}.xlsx`);
			toast.success(t('export.done'));
		} catch (error) {
			toast.error((error as Error).message || t('export.failed'));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Button variant='outline' onClick={() => void run()} disabled={busy} title={t('export.hint')}>
			<Download className='size-4' aria-hidden='true' />
			{busy ? t('export.running') : t('export.action')}
		</Button>
	);
}
