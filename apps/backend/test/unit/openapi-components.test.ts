/**
 * Named schemas (`.meta({ id })`) are published once in `components.schemas`
 * and referenced by `$ref`, so a row schema used by many routes is not
 * repeated in `/docs/json`.
 */
import { describe, expect, test } from 'bun:test';
import { z } from 'zod';
import { componentSchemas, routeDoc } from '../../src/http/openapi';

type TSchemaRef = { $ref?: string };
type TEnvelopeProperties = { data?: TSchemaRef & { items?: TSchemaRef } };

const successSchema = (doc: ReturnType<typeof routeDoc>) =>
	(doc.responses['200'] as unknown as { content: { 'application/json': { schema: { properties: TEnvelopeProperties } } } }).content['application/json'].schema.properties.data;

describe('OpenAPI component schemas', () => {
	const line = z.object({ sku: z.string(), amount: z.number().int() }).meta({ id: 'CompTestLine' });
	const invoice = z.object({ id: z.string(), lines: z.array(line) }).meta({ id: 'CompTestInvoice' });

	test('a schema with an id is referenced, not inlined, and published once', () => {
		const one = routeDoc({ summary: 's', description: 'd'.repeat(40), response: invoice });
		const list = routeDoc({ summary: 's', description: 'd'.repeat(40), response: invoice, paginated: true });
		expect(successSchema(one)?.$ref).toBe('#/components/schemas/CompTestInvoice');
		expect(successSchema(list)?.items?.$ref).toBe('#/components/schemas/CompTestInvoice');
		const components = componentSchemas();
		expect(Object.keys(components)).toEqual(expect.arrayContaining(['CompTestInvoice', 'CompTestLine']));
		// The nested id is a reference too, and no `$defs` leaks into the document.
		expect(JSON.stringify(components.CompTestInvoice)).toContain('#/components/schemas/CompTestLine');
		expect(JSON.stringify(components)).not.toContain('$defs');
	});

	test('a form-only body lists multipart/form-data alone, with the JSON as the payload text', () => {
		const form = routeDoc({
			summary: 's',
			description: 'd'.repeat(40),
			body: z.object({ note: z.string() }),
			multipart: { filesField: 'receipt_<n>', filesDescription: 'One receipt per line', only: true },
			response: z.null(),
		});
		const content = form.requestBody?.content ?? {};
		expect(Object.keys(content)).toEqual(['multipart/form-data']);
		const properties = (content['multipart/form-data']?.schema as { properties: Record<string, { type?: string; contentMediaType?: string; format?: string }> }).properties;
		expect(properties.payload?.contentMediaType).toBe('application/json');
		expect(properties['receipt_<n>']?.format).toBe('binary');
		const both = routeDoc({ summary: 's', description: 'd'.repeat(40), body: z.object({ note: z.string() }), multipart: { filesField: 'files' }, response: z.null() });
		expect(Object.keys(both.requestBody?.content ?? {}).sort()).toEqual(['application/json', 'multipart/form-data']);
	});

	test('the safe-integer bounds zod adds to .int() are not published', () => {
		const doc = routeDoc({ summary: 's', description: 'd'.repeat(40), response: z.object({ amount: z.number().int(), small: z.number().int().max(100) }) });
		const json = JSON.stringify(doc.responses['200']);
		expect(json).not.toContain('9007199254740991');
		expect(json).toContain('"maximum":100');
		// A bound that says something stays: positive, and capped below the safe maximum.
		const request = routeDoc({ summary: 's', description: 'd'.repeat(40), body: z.object({ amount: z.number().int().positive().max(5000) }), response: z.null() });
		const body = JSON.stringify(request.requestBody);
		expect(body).toContain('"exclusiveMinimum":0');
		expect(body).toContain('"maximum":5000');
		expect(body).not.toContain('9007199254740991');
	});

	test('an upload whose file may be left out does not require the file field', () => {
		const required = (optional: boolean) => {
			const doc = routeDoc({
				summary: 's',
				description: 'd'.repeat(40),
				upload: { field: 'receipt', fields: z.object({ amount: z.number() }), optional },
				response: z.null(),
			});
			return (doc.requestBody?.content['multipart/form-data']?.schema as { required: string[] }).required;
		};
		expect(required(false)).toEqual(['receipt', 'amount']);
		expect(required(true)).toEqual(['amount']);
	});

	test('one id for two different shapes is refused', () => {
		const other = z.object({ different: z.boolean() }).meta({ id: 'CompTestLine' });
		expect(() => routeDoc({ summary: 's', description: 'd'.repeat(40), response: other })).toThrow(/CompTestLine/);
	});
});
