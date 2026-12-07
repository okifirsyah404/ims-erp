import { inject, injectable } from 'tsyringe';
import { z } from 'zod';
import { AUTOMATION_SETTINGS_REPOSITORY_TOKEN } from '../constants/di';
import type { IAutomationSettingsRepository } from '../repositories/automation-settings.repository';

/** Topics that send the ERP's own customer email (BE-6-1). */
export const CUSTOMER_EMAIL_TOPICS = ['quotation.sent', 'invoice.issued', 'receipt.recorded'] as const;
export type CustomerEmailTopic = (typeof CUSTOMER_EMAIL_TOPICS)[number];

export const customerEmailSwitchesSchema = z
	.object({
		'quotation.sent': z.boolean().describe('Email the customer when a quotation is sent (share link)'),
		'invoice.issued': z.boolean().describe('Email the customer when an invoice is issued'),
		'receipt.recorded': z.boolean().describe('Email the customer when a payment is recorded'),
	})
	.meta({ id: 'CustomerEmailSwitches' });
export type TCustomerEmailSwitches = z.output<typeof customerEmailSwitchesSchema>;

export const updateCustomerEmailSwitchesSchema = customerEmailSwitchesSchema.partial();

const CUSTOMER_EMAIL_GROUP = 'customer_email';
const MCP_GROUP = 'mcp';

/**
 * Automation switches (ADR-0034, DB-5-3): the customer email switch per topic
 * (default on) and the MCP server switch (default off). A missing row is the
 * default.
 */
@injectable()
export class AutomationSettingsService {
	constructor(@inject(AUTOMATION_SETTINGS_REPOSITORY_TOKEN) private readonly repository: IAutomationSettingsRepository) {}

	async customerEmailSwitches(): Promise<TCustomerEmailSwitches> {
		const stored = await this.repository.group(CUSTOMER_EMAIL_GROUP);
		return Object.fromEntries(CUSTOMER_EMAIL_TOPICS.map((topic) => [topic, stored.get(topic) !== 'false'])) as TCustomerEmailSwitches;
	}

	async isCustomerEmailOn(topic: CustomerEmailTopic): Promise<boolean> {
		return (await this.customerEmailSwitches())[topic];
	}

	async updateCustomerEmailSwitches(patch: Partial<TCustomerEmailSwitches>, updatedBy: string): Promise<TCustomerEmailSwitches> {
		for (const topic of CUSTOMER_EMAIL_TOPICS) {
			const value = patch[topic];
			if (value !== undefined) await this.repository.put(CUSTOMER_EMAIL_GROUP, topic, String(value), 'boolean', updatedBy);
		}
		return this.customerEmailSwitches();
	}

	async mcpEnabled(): Promise<boolean> {
		return (await this.repository.group(MCP_GROUP)).get('enabled') === 'true';
	}

	async setMcpEnabled(enabled: boolean, updatedBy: string): Promise<void> {
		await this.repository.put(MCP_GROUP, 'enabled', String(enabled), 'boolean', updatedBy);
	}

	mcpToolSwitches(): Promise<Map<string, boolean>> {
		return this.repository.mcpTools();
	}

	async setMcpTool(toolName: string, enabled: boolean, updatedBy: string): Promise<void> {
		await this.repository.putMcpTool(toolName, enabled, updatedBy);
	}
}
