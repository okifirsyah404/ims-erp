import { useTranslation } from 'react-i18next';

import { PLACEHOLDERS } from './po-placeholders';

/** The placeholder reference shown next to the PO text fields (ERP-0165). */
export function PoPlaceholderHelp() {
	const { t } = useTranslation('procurement');
	return (
		<details className='rounded-md border bg-muted/30 px-3 py-2 text-sm sm:col-span-2'>
			<summary className='cursor-pointer font-medium'>{t('placeholders.title')}</summary>
			<p className='mt-2 text-muted-foreground'>{t('placeholders.hint', { example: '{{grand_total_pct:50}}' })}</p>
			<dl className='mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-[max-content_1fr]'>
				{PLACEHOLDERS.map(({ token, labelKey }) => (
					<div key={token} className='contents'>
						<dt>
							<code className='rounded bg-background px-1 py-0.5 text-xs'>{token}</code>
						</dt>
						<dd className='text-muted-foreground'>{t(labelKey)}</dd>
					</div>
				))}
			</dl>
			<p className='mt-2 text-xs text-muted-foreground'>{t('placeholders.percentHint')}</p>
		</details>
	);
}
