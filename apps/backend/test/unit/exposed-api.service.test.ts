/**
 * BE-5-4 (ADR-0034): exposed endpoints.
 *
 * Only `x-exposed` operations reach the filtered document and the MCP tool
 * list; tool input schemas are self-contained (component references inlined);
 * a tool call replays the route with the caller's own headers.
 */
import { describe, expect, test } from 'bun:test';
import { ExposedApiService } from '../../src/app/automation/services/exposed-api.service';

const DOC = {
	openapi: '3.0.3',
	info: { title: 'Full', version: 'v1' },
	paths: {
		'/sales/quotations': {
			get: { operationId: 'listQuotations', 'x-exposed': true, 'x-permission': ['quotation:read'], tags: ['Sales'], summary: 'List quotations', parameters: [{ name: 'page', in: 'query', schema: { type: 'integer' } }, { name: 'x-organization-id', in: 'header' }] },
			post: { summary: 'Create a draft quotation', tags: ['Sales'] },
		},
		'/sales/quotations/{id}/decision': {
			post: {
				operationId: 'decideQuotation',
				'x-exposed': true,
				'x-permission': ['quotation:approve'],
				tags: ['Sales'],
				summary: 'Approve or reject a quotation',
				parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
				requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Decision' } } } },
			},
		},
		'/admin/users': { get: { summary: 'List users', tags: ['Users'] } },
	},
	components: { schemas: { Decision: { type: 'object', properties: { decision: { type: 'string', enum: ['approve', 'reject'] } } } } },
};

function service(seen: Request[] = []) {
	return new ExposedApiService(async (request) => {
		seen.push(request);
		if (new URL(request.url).pathname === '/docs/json') return Response.json(DOC);
		return Response.json({ status: 200, data: { ok: true } });
	});
}

describe('exposed api', () => {
	test('the document keeps only exposed operations, with their permission', async () => {
		const document = (await service().document()) as { paths: Record<string, Record<string, unknown>>; info: { description: string } };
		expect(Object.keys(document.paths)).toEqual(['/sales/quotations', '/sales/quotations/{id}/decision']);
		expect(Object.keys(document.paths['/sales/quotations']!)).toEqual(['get']);
		expect(document.info.description).toContain('owner');
	});

	test('operations carry module, kind and self-contained input schemas; headers are not arguments', async () => {
		const [list, decide] = await service().operations();
		expect(list).toMatchObject({ operationId: 'listQuotations', module: 'Sales', kind: 'read', permission: ['quotation:read'] });
		expect(list!.parameters.map((parameter) => parameter.name)).toEqual(['page']);
		expect(decide!.kind).toBe('write');
		expect(ExposedApiService.inputSchema(decide!)).toEqual({
			type: 'object',
			properties: { id: { type: 'string' }, body: { type: 'object', properties: { decision: { type: 'string', enum: ['approve', 'reject'] } } } },
			required: ['id', 'body'],
		});
	});

	test('a call replays the route with the caller\'s authorization', async () => {
		const seen: Request[] = [];
		const api = service(seen);
		const [, decide] = await api.operations();
		const result = await api.call(decide!, { id: 'Q 1', body: { decision: 'approve' } }, new Headers({ authorization: 'Bearer epk_x', cookie: 'session=1' }));
		const call = seen[seen.length - 1]!;
		expect(result.status).toBe(200);
		expect(call.method).toBe('POST');
		expect(new URL(call.url).pathname).toBe('/sales/quotations/Q%201/decision');
		expect(call.headers.get('authorization')).toBe('Bearer epk_x');
		expect(call.headers.get('cookie')).toBeNull();
		expect(await call.json()).toEqual({ decision: 'approve' });
	});
});
