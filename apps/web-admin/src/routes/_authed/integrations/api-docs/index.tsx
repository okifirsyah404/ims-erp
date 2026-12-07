import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { BookOpen, ChevronDown } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@ims-erp/ui/components/collapsible';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { SectionSkeleton } from '@/components/page-skeleton';
import { exposedApiDocumentQueryOptions, resolveSchema, type TOpenApiOperation } from '@/lib/exposed-api';

/**
 * `/integrations/api-docs` — the operations offered to outside programs
 * (ADR-0034, WA-4-2), open to every staff member. Only the filtered document
 * is shown; the full internal reference is never linked.
 */
export const Route = createFileRoute('/_authed/integrations/api-docs/')({
	component: ApiDocsPage,
});

const METHOD_VARIANT: Record<string, 'default' | 'secondary' | 'outline'> = { GET: 'secondary', POST: 'default', PUT: 'default', PATCH: 'default', DELETE: 'outline' };

type TListedOperation = TOpenApiOperation & { method: string; path: string };

function ApiDocsPage() {
	const { t } = useTranslation(['integrations']);
	const { data, isPending, isError, error } = useQuery(exposedApiDocumentQueryOptions());
	const groups = useMemo(() => {
		const map = new Map<string, TListedOperation[]>();
		for (const [path, item] of Object.entries(data?.paths ?? {})) {
			for (const [method, operation] of Object.entries(item)) {
				const module = operation.tags?.[0] ?? 'General';
				map.set(module, [...(map.get(module) ?? []), { ...operation, method: method.toUpperCase(), path }]);
			}
		}
		return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
	}, [data]);

	return (
		<div className='flex flex-col gap-6'>
			<div>
				<h1 className='text-2xl font-bold'>{t('integrations:apiDocs.title')}</h1>
				<p className='text-sm text-muted-foreground'>{t('integrations:apiDocs.description')}</p>
			</div>
			<div className='grid gap-4 md:grid-cols-2'>
				<Card>
					<CardHeader>
						<CardTitle>{t('integrations:apiDocs.authTitle')}</CardTitle>
						<CardDescription>{t('integrations:apiDocs.authBody')}</CardDescription>
					</CardHeader>
					<CardContent className='flex flex-col gap-2 text-sm'>
						<code className='rounded-md border bg-muted p-2 font-mono text-xs'>Authorization: Bearer epk_…</code>
						<Link to='/integrations/api-keys' className='font-medium hover:underline'>
							{t('integrations:apiDocs.authLink')}
						</Link>
					</CardContent>
				</Card>
				<Card>
					<CardHeader>
						<CardTitle>{t('integrations:apiDocs.webhooksTitle')}</CardTitle>
						<CardDescription>{t('integrations:apiDocs.webhooksBody')}</CardDescription>
					</CardHeader>
					<CardContent className='flex flex-col gap-2 text-sm'>
						<code className='rounded-md border bg-muted p-2 font-mono text-xs whitespace-pre-wrap'>
							{'{ id, topic, version: 1, occurredAt, aggregate: { type, id }, data }\nX-Webhook-Signature: sha256=HMAC(secret, timestamp + "." + body)'}
						</code>
						<Link to='/integrations/webhooks' className='font-medium hover:underline'>
							{t('integrations:apiDocs.webhooksLink')}
						</Link>
					</CardContent>
				</Card>
			</div>
			{isPending ? (
				<SectionSkeleton lines={6} />
			) : isError ? (
				<ErrorState error={error} bordered />
			) : groups.length === 0 ? (
				<EmptyState icon={BookOpen} title={t('integrations:apiDocs.empty')} bordered />
			) : (
				groups.map(([module, operations]) => (
					<Card key={module}>
						<CardHeader>
							<CardTitle>{module}</CardTitle>
						</CardHeader>
						<CardContent className='flex flex-col gap-2'>
							{operations.map((operation) => (
								<OperationItem key={`${operation.method} ${operation.path}`} operation={operation} components={data.components?.schemas ?? {}} />
							))}
						</CardContent>
					</Card>
				))
			)}
		</div>
	);
}

function OperationItem({ operation, components }: { operation: TListedOperation; components: Record<string, unknown> }) {
	const { t } = useTranslation(['integrations']);
	const body = operation.requestBody?.content?.['application/json']?.schema;
	const success = Object.entries(operation.responses ?? {}).find(([status]) => status.startsWith('2'));
	const response = success?.[1].content?.['application/json']?.schema;
	const parameters = (operation.parameters ?? []).filter((parameter) => parameter.in === 'path' || parameter.in === 'query');
	return (
		<Collapsible className='rounded-md border'>
			<CollapsibleTrigger className='flex w-full items-center gap-3 p-3 text-left text-sm'>
				<Badge variant={METHOD_VARIANT[operation.method] ?? 'outline'} className='w-16 justify-center font-mono'>
					{operation.method}
				</Badge>
				<code className='font-mono text-xs'>{operation.path}</code>
				<span className='flex-1 truncate text-muted-foreground'>{operation.summary}</span>
				<ChevronDown className='size-4 shrink-0' aria-hidden='true' />
			</CollapsibleTrigger>
			<CollapsibleContent className='flex flex-col gap-3 border-t p-3 text-sm'>
				<p className='whitespace-pre-line'>{operation.description}</p>
				<div>
					<span className='font-medium'>{t('integrations:apiDocs.permission')}: </span>
					{(operation['x-permission'] ?? []).length > 0 ? (
						operation['x-permission']!.map((permission) => (
							<code key={permission} className='mr-1 rounded bg-muted px-1 font-mono text-xs'>
								{permission}
							</code>
						))
					) : (
						<span className='text-muted-foreground'>{t('integrations:apiDocs.anyStaff')}</span>
					)}
				</div>
				{parameters.length > 0 && (
					<div>
						<div className='mb-1 font-medium'>{t('integrations:apiDocs.parameters')}</div>
						<ul className='flex flex-col gap-1'>
							{parameters.map((parameter) => (
								<li key={`${parameter.in}:${parameter.name}`} className='text-xs'>
									<code className='font-mono'>{parameter.name}</code> <span className='text-muted-foreground'>({parameter.in}{parameter.required ? `, ${t('integrations:apiDocs.required')}` : ''})</span> {parameter.description}
								</li>
							))}
						</ul>
					</div>
				)}
				{body ? <SchemaBlock title={t('integrations:apiDocs.requestBody')} schema={resolveSchema(body, components)} /> : null}
				{response ? <SchemaBlock title={t('integrations:apiDocs.response')} schema={resolveSchema(response, components)} /> : null}
			</CollapsibleContent>
		</Collapsible>
	);
}

function SchemaBlock({ title, schema }: { title: string; schema: unknown }) {
	return (
		<div>
			<div className='mb-1 font-medium'>{title}</div>
			<pre className='max-h-72 overflow-auto rounded-md border bg-muted p-2 font-mono text-xs'>{JSON.stringify(schema, null, 2)}</pre>
		</div>
	);
}
