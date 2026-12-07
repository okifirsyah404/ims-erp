import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { requireStaff } from '@authorization/require-staff';
import { routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { errorEnvelope, ok } from '@http/response';
import { container } from 'tsyringe';
import { z } from 'zod';
import { AUTOMATION_SETTINGS_SERVICE_TOKEN, EXPOSED_API_SERVICE_TOKEN } from '../constants/di';
import { EXPOSED_API_INSTRUCTIONS, ExposedApiService } from '../services/exposed-api.service';

const mcpToolSchema = z.object({
	name: z.string().describe('Tool name (the operation id)'),
	module: z.string().describe('Module the operation belongs to'),
	method: z.string().describe('HTTP method of the route the tool calls'),
	path: z.string().describe('Route the tool calls'),
	kind: z.enum(['read', 'write']).describe('`write` tools change data'),
	permission: z.array(z.string()).describe('Permission the caller needs'),
	summary: z.string().describe('What the tool does'),
	enabled: z.boolean().describe('Offered to MCP clients'),
});
const mcpSettingsSchema = z
	.object({
		enabled: z.boolean().describe('The MCP server answers; off = 503'),
		url: z.string().describe('Server URL to configure in an MCP client'),
		tools: z.array(mcpToolSchema).describe('Every exposed operation; new ones stay off until switched on'),
	})
	.meta({ id: 'McpSettings' });
const mcpServerBodySchema = z.object({ enabled: z.boolean().describe('Turn the MCP server on or off') });
const mcpToolBodySchema = z.object({ enabled: z.boolean().describe('Offer this tool to MCP clients') });
const mcpToolParamSchema = z.object({ name: z.string().min(1).max(120).describe('Tool name (operation id)') });

const MANAGE = { permission: ['integration:manage'], session: 'required', policy: requireStaff } as const;

/**
 * MCP server and its settings (ADR-0034, BE-5-4, web-admin WA-4-3).
 *
 * @remarks
 * - `POST /mcp`: Streamable HTTP, stateless, official TypeScript SDK. Only a
 *   personal API key is accepted (no session cookie, no machine key). One tool
 *   per exposed operation that is switched on; a call replays the route with
 *   the caller's headers, so permission, scope, ownership and audit apply as
 *   for a direct API call. Off (`mcp.enabled` false) = 503.
 * - `/integrations/mcp`: the server switch and the tool switches
 *   (`integration:manage`).
 * - `/integrations/api-docs/openapi.json`: the exposed operations only, for
 *   every staff member.
 */
function toolLister() {
	const settings = container.resolve(AUTOMATION_SETTINGS_SERVICE_TOKEN);
	const exposed = container.resolve(EXPOSED_API_SERVICE_TOKEN);
	return async () => {
		const [operations, switches] = await Promise.all([exposed.operations(), settings.mcpToolSwitches()]);
		return operations.map((operation) => ({
			name: operation.operationId,
			module: operation.module,
			method: operation.method,
			path: operation.path,
			kind: operation.kind,
			permission: operation.permission,
			summary: operation.summary,
			enabled: switches.get(operation.operationId) ?? false,
		}));
	};
}

export class McpController {
	static plugin() {
		const settings = container.resolve(AUTOMATION_SETTINGS_SERVICE_TOKEN);
		const exposed = container.resolve(EXPOSED_API_SERVICE_TOKEN);

		return domainPlugin({ name: 'mcp-server', prefix: '/mcp', tags: ['Automation'], guards: 'erp' }).post(
			'',
			async ({ request, erp, set }) => {
				// A personal key only: a signed-in browser session never talks MCP.
				if (!erp.apiKeyId) {
					set.status = 401;
					return errorEnvelope(401, 'The MCP server needs a personal API key (Authorization: Bearer epk_…)', [{ message: 'Personal API key required' }]);
				}
				if (!(await settings.mcpEnabled())) {
					set.status = 503;
					return errorEnvelope(503, 'The MCP server is switched off', [{ message: 'MCP server disabled' }]);
				}
				const [operations, switches] = await Promise.all([exposed.operations(), settings.mcpToolSwitches()]);
				const enabled = operations.filter((operation) => switches.get(operation.operationId));
				const server = new Server({ name: 'erp', version: '1.0.0' }, { capabilities: { tools: {} }, instructions: EXPOSED_API_INSTRUCTIONS });
				server.setRequestHandler(ListToolsRequestSchema, async () => ({
					tools: enabled.map((operation) => ({
						name: operation.operationId,
						description: `${operation.summary}. ${operation.description}\n\n${EXPOSED_API_INSTRUCTIONS}`,
						inputSchema: ExposedApiService.inputSchema(operation) as never,
						annotations: operation.kind === 'read' ? { readOnlyHint: true } : { readOnlyHint: false, destructiveHint: true },
					})),
				}));
				server.setRequestHandler(CallToolRequestSchema, async (call) => {
					const operation = enabled.find((item) => item.operationId === call.params.name);
					if (!operation) return { isError: true, content: [{ type: 'text' as const, text: `Unknown or disabled tool: ${call.params.name}` }] };
					const result = await exposed.call(operation, (call.params.arguments ?? {}) as Record<string, unknown>, request.headers);
					return { isError: result.status >= 400, content: [{ type: 'text' as const, text: JSON.stringify(result.body) }] };
				});
				const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
				await server.connect(transport);
				return transport.handleRequest(request);
			},
			{
				parse: 'none',
				erp: {},
				detail: routeDoc({
					summary: 'MCP server',
					description:
						'Model Context Protocol (Streamable HTTP, stateless, JSON responses). Authenticate with a personal API key; tools are the exposed operations switched on in `/integrations/mcp`, and each call runs with your permissions and key scope. 503 while the server is switched off.',
					response: { raw: { status: 200, description: 'JSON-RPC response', contentType: 'application/json' } },
					errors: { 401: 'No personal API key', 503: 'The MCP server is switched off' },
				}),
			},
		);
	}
}

/** MCP settings and the exposed API document (WA-4-2, WA-4-3). */
export class McpSettingsController {
	static plugin() {
		const settings = container.resolve(AUTOMATION_SETTINGS_SERVICE_TOKEN);
		const exposed = container.resolve(EXPOSED_API_SERVICE_TOKEN);
		const toolList = toolLister();

		return domainPlugin({ name: 'integrations-mcp', prefix: '/integrations', tags: ['Automation'], guards: 'erp' })
			.get(
				'/mcp',
				async ({ request }) =>
					ok({ enabled: await settings.mcpEnabled(), url: `${new URL(request.url).origin}/mcp`, tools: await toolList() }),
				{
					erp: MANAGE,
					detail: routeDoc({
						summary: 'Read the MCP settings',
						description: 'The server switch, the URL to give an MCP client and every exposed operation with its switch.',
						permission: ['integration:manage'],
						response: mcpSettingsSchema,
					}),
				},
			)
			.put(
				'/mcp',
				async ({ body, erp, request }) => {
					await settings.setMcpEnabled(mcpServerBodySchema.parse(body).enabled, erp.session.user.id);
					return ok({ enabled: await settings.mcpEnabled(), url: `${new URL(request.url).origin}/mcp`, tools: await toolList() });
				},
				{
					erp: MANAGE,
					detail: routeDoc({
						summary: 'Switch the MCP server',
						description: 'Turns the MCP server on or off.',
						permission: ['integration:manage'],
						body: mcpServerBodySchema,
						response: mcpSettingsSchema,
					}),
				},
			)
			.put(
				'/mcp/tools/:name',
				async ({ params, body, erp }) => {
					const { name } = mcpToolParamSchema.parse(params);
					const known = (await exposed.operations()).some((operation) => operation.operationId === name);
					if (!known) return errorEnvelope(404, 'Unknown tool', [{ message: 'Unknown tool' }]);
					await settings.setMcpTool(name, mcpToolBodySchema.parse(body).enabled, erp.session.user.id);
					return ok((await toolList()).find((tool) => tool.name === name)!);
				},
				{
					erp: MANAGE,
					detail: routeDoc({
						summary: 'Switch one MCP tool',
						description: 'Offers or withdraws one exposed operation as an MCP tool. Write tools change data with the caller\'s permissions.',
						permission: ['integration:manage'],
						params: mcpToolParamSchema,
						body: mcpToolBodySchema,
						response: mcpToolSchema,
						errors: { 404: 'Not an exposed operation' },
					}),
				},
			)
			.get('/api-docs/openapi.json', async () => ok(await exposed.document()), {
				erp: { session: 'required', policy: requireStaff },
				detail: routeDoc({
					summary: 'Read the exposed API document',
					description: 'OpenAPI document of the operations offered to outside programs (`x-exposed`), each with its required permission (`x-permission`). The full `/docs` stays internal.',
					response: z.record(z.string(), z.unknown()).describe('OpenAPI 3 document'),
				}),
			});
	}
}
