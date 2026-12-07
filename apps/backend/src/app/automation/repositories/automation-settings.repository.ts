import { DRIZZLE_TOKEN } from '@di/provider';
import { automationSettings, mcpTools } from '@drizzle/schemas/automation.schema';
import { and, eq, isNull } from 'drizzle-orm';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';

/** Persistence port of `automation.settings` and `automation.mcp_tools` (ADR-0034, DB-5-3). */
export interface IAutomationSettingsRepository {
	/** Live values of a group, `key -> value`. */
	group(group: string): Promise<Map<string, string | null>>;
	put(group: string, key: string, value: string, valueType: 'boolean' | 'string', updatedBy: string | null): Promise<void>;
	/** `toolName -> isEnabled` for every stored switch. */
	mcpTools(): Promise<Map<string, boolean>>;
	putMcpTool(toolName: string, isEnabled: boolean, updatedBy: string | null): Promise<void>;
}

/** Drizzle implementation of {@link IAutomationSettingsRepository}. */
@injectable()
export class AutomationSettingsRepository implements IAutomationSettingsRepository {
	constructor(@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase) {}

	async group(group: string) {
		const rows = await this.database
			.select({ key: automationSettings.settingKey, value: automationSettings.settingValue })
			.from(automationSettings)
			.where(and(eq(automationSettings.settingGroup, group), isNull(automationSettings.deletedAt)));
		return new Map(rows.map((row) => [row.key, row.value]));
	}

	async put(group: string, key: string, value: string, valueType: 'boolean' | 'string', updatedBy: string | null) {
		const now = new Date();
		await this.database
			.insert(automationSettings)
			.values({ settingGroup: group, settingKey: key, settingValue: value, valueType, updatedBy, createdAt: now, updatedAt: now })
			.onConflictDoUpdate({
				target: [automationSettings.settingGroup, automationSettings.settingKey],
				set: { settingValue: value, updatedBy, updatedAt: now, deletedAt: null },
			});
	}

	async mcpTools() {
		const rows = await this.database
			.select({ name: mcpTools.toolName, enabled: mcpTools.isEnabled })
			.from(mcpTools)
			.where(isNull(mcpTools.deletedAt));
		return new Map(rows.map((row) => [row.name, row.enabled]));
	}

	async putMcpTool(toolName: string, isEnabled: boolean, updatedBy: string | null) {
		const now = new Date();
		await this.database
			.insert(mcpTools)
			.values({ toolName, isEnabled, updatedBy, createdAt: now, updatedAt: now })
			.onConflictDoUpdate({ target: mcpTools.toolName, set: { isEnabled, updatedBy, updatedAt: now, deletedAt: null } });
	}
}
