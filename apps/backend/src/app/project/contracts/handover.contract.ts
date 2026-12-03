import { z } from 'zod';

/**
 * Request schema for BAST documents (`/projects/:id/basts`, ADR-0011 step
 * 6b). Business dates are Jakarta `YYYY-MM-DD` strings.
 */

const name = (max: number, description?: string) => {
	const text = z.string().trim().min(1).max(max);
	return description ? text.describe(description) : text;
};
const optionalText = (max: number, description?: string) => {
	const text = z.string().trim().max(max);
	return (description ? text.describe(description) : text).nullish().transform((value) => (value ? value : null));
};

export const documentItemSchema = z.object({
	description: z.string().trim().min(1).max(500).describe('What was handed over'),
	volume: z.string().trim().max(60).describe('Quantity with its unit, as printed (e.g. `2 Unit`)'),
	remarks: z.string().trim().max(300).describe('Remark printed beside the row'),
});

export const bastBodySchema = z.object({
	bastDate: z.iso.date().describe('Handover date, `YYYY-MM-DD`; the BAST number is issued from this date and a warranty starts at it'),
	firstPartyCompany: name(200, 'First party (the customer): company'),
	firstPartyName: name(120, 'First party: signer name'),
	firstPartyTitle: name(120, 'First party: signer title'),
	secondPartyCompany: name(200, 'Second party (us): company'),
	secondPartyName: name(120, 'Second party: signer name'),
	secondPartyTitle: name(120, 'Second party: signer title'),
	contractNumber: optionalText(120, 'Contract or PO number of the customer'),
	workTitle: name(300, 'Title of the work handed over'),
	projectName: optionalText(200, 'Project name as printed'),
	items: z.array(documentItemSchema).min(1).max(100).describe('Handed-over rows (1 to 100)'),
	scope: z.array(name(300)).max(20).describe('Scope-of-work lines (up to 20)'),
});

export const bastParamSchema = z.object({ id: z.uuid().describe('Project id'), handoverId: z.uuid().describe('BAST id') });

export type TBastBodyRequest = z.output<typeof bastBodySchema>;