import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Copy, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Switch } from '@ims-erp/ui/components/switch';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { ErrorState } from '@/components/empty-state';
import { SectionSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';
import { mcpSettingsQueryOptions, setMcpEnabled, setMcpTool, type TMcpTool } from '@/lib/exposed-api';

/**
 * `/integrations/mcp` — the MCP server switch, its URL and client snippet,
 * and one switch per exposed operation (ADR-0034, WA-4-3). For
 * `integration:manage` holders; keys are created on the API Keys page.
 */
export const Route = createFileRoute('/_authed/integrations/mcp/')({
	component: McpPage,
});

/** OpenAPI tags of the exposed operations, worded per language (INT-F1). */
const MODULES = ['Sales', 'Customer', 'Product', 'Automation'] as const;
const isModule = (value: string): value is (typeof MODULES)[number] => (MODULES as readonly string[]).includes(value);

function McpPage() {
	const { t } = useTranslation(['integrations', 'common']);
	const queryClient = useQueryClient();
	const { data, isPending, isError, error } = useQuery(mcpSettingsQueryOptions());
	const [busy, setBusy] = useState<string | null>(null);
	const moduleLabel = (value: string) => (isModule(value) ? t(`integrations:mcp.moduleName.${value}`) : value);
	const enabledCount = (data?.tools ?? []).filter((tool) => tool.enabled).length;

	const run = async (key: string, work: () => Promise<unknown>, done: string) => {
		setBusy(key);
		try {
			await work();
			await queryClient.invalidateQueries({ queryKey: ['integrations', 'mcp'] });
			toast.success(done);
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
		} finally {
			setBusy(null);
		}
	};

	const snippet = data
		? JSON.stringify({ mcpServers: { erp: { type: 'http', url: data.url, headers: { Authorization: 'Bearer epk_…' } } } }, null, 2)
		: '';

	const columns = useMemo<ColumnDef<DataTableFeatures, TMcpTool, CellData>[]>(
		() => [
			{
				id: 'name',
				header: t('integrations:mcp.tool'),
				cell: ({ row }) => (
					<>
						<code className='font-mono text-xs font-medium'>{row.original.name}</code>
						<div className='text-xs text-muted-foreground'>{row.original.summary}</div>
					</>
				),
			},
			{
				id: 'module',
				header: t('integrations:mcp.module'),
				meta: { cellClassName: 'whitespace-nowrap' },
				cell: ({ row }) => <span className='text-xs'>{moduleLabel(row.original.module)}</span>,
			},
			{
				id: 'kind',
				header: t('integrations:mcp.kind'),
				cell: ({ row }) =>
					row.original.kind === 'write' ? (
						<Badge variant='destructive'>
							<TriangleAlert aria-hidden='true' />
							{t('integrations:mcp.write')}
						</Badge>
					) : (
						<Badge variant='secondary'>{t('integrations:mcp.read')}</Badge>
					),
			},
			{
				id: 'permission',
				header: t('integrations:mcp.permission'),
				cell: ({ row }) =>
					row.original.permission.length > 0 ? (
						<code className='font-mono text-xs'>{row.original.permission.join(', ')}</code>
					) : (
						<span className='text-xs text-muted-foreground'>{t('integrations:mcp.anyStaff')}</span>
					),
			},
			{
				id: 'enabled',
				header: t('integrations:mcp.enabled'),
				meta: { align: 'right' },
				cell: ({ row }) => (
					<Switch
						aria-label={t('integrations:mcp.toggleTool', { name: row.original.name })}
						checked={row.original.enabled}
						disabled={busy === row.original.name}
						onCheckedChange={(on) =>
							void run(row.original.name, () => setMcpTool(row.original.name, on), on ? t('integrations:mcp.toolOn') : t('integrations:mcp.toolOff'))
						}
					/>
				),
			},
		],
		// `run` only closes over setters and the query client.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[t, busy, moduleLabel],
	);

	if (isPending) return <SectionSkeleton lines={6} />;
	if (isError) return <ErrorState error={error} bordered />;

	return (
		<div className='flex flex-col gap-6'>
			<div>
				<h1 className='text-2xl font-bold'>{t('integrations:mcp.title')}</h1>
				<p className='text-sm text-muted-foreground'>{t('integrations:mcp.description')}</p>
			</div>
			<Card>
				<CardHeader>
					<CardTitle>{t('integrations:mcp.serverTitle')}</CardTitle>
					<CardDescription>{t('integrations:mcp.serverBody')}</CardDescription>
				</CardHeader>
				<CardContent className='flex flex-col gap-4 text-sm'>
					<label className='flex items-center gap-3'>
						<Switch
							checked={data.enabled}
							disabled={busy === 'server'}
							onCheckedChange={(on) => void run('server', () => setMcpEnabled(on), on ? t('integrations:mcp.serverOn') : t('integrations:mcp.serverOff'))}
						/>
						{data.enabled ? t('integrations:mcp.serverEnabled') : t('integrations:mcp.serverDisabled')}
					</label>
					<div className='flex flex-wrap items-center gap-2'>
						<span className='font-medium'>{t('integrations:mcp.url')}:</span>
						<code className='rounded bg-muted px-2 py-1 font-mono text-xs'>{data.url}</code>
						<Button
							size='sm'
							variant='outline'
							onClick={() => {
								void navigator.clipboard.writeText(data.url);
								toast.success(t('integrations:mcp.copied'));
							}}
						>
							<Copy data-icon='inline-start' />
							{t('integrations:mcp.copy')}
						</Button>
					</div>
					<div>
						<div className='mb-1 font-medium'>{t('integrations:mcp.snippet')}</div>
						<pre className='overflow-auto rounded-md border bg-muted p-3 font-mono text-xs'>{snippet}</pre>
						<p className='mt-2 text-xs text-muted-foreground'>
							{t('integrations:mcp.keyHint')}{' '}
							<Link to='/integrations/api-keys' className='font-medium hover:underline'>
								{t('integrations:mcp.keyLink')}
							</Link>
						</p>
					</div>
				</CardContent>
			</Card>
			<Card>
				<CardHeader>
					<CardTitle>{t('integrations:mcp.toolsTitle')}</CardTitle>
					<CardDescription>
						{t('integrations:mcp.toolsBody')} {t('integrations:mcp.toolsCount', { enabled: enabledCount, total: data.tools.length })}
					</CardDescription>
				</CardHeader>
				<CardContent>
					<DataTable columns={columns} data={data.tools} getRowId={(row) => row.name} />
				</CardContent>
			</Card>
		</div>
	);
}
