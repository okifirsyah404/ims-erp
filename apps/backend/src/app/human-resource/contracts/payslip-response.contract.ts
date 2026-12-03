import { z } from 'zod';
import { docId, docMoney } from '@http/openapi-fields';

/** Response bodies of the payslip routes as `/docs` publishes them (checked against the service return types by the controller). */

/** One payslip in the signed-in user’s own list. */
export const myPayslipSchema = z
	.object({
		recordId: docId('Salary record the payslip belongs to; the id the download route takes'),
		period: z.string().describe('Payroll month, `YYYY-MM`'),
		netPay: docMoney('Take-home pay'),
		ready: z.boolean().describe('`false` until the PDF exists (still rendering, or the render failed)'),
	})
	.meta({ id: 'PayslipMine' })
	.describe('One of the caller’s own payslips');

/** `data` of the payslip download routes. */
export const payslipDownloadSchema = z
	.object({
		url: z.string().describe('Short-lived signed URL of the PDF'),
		fileName: z.string(),
		mimeType: z.string().nullable().describe('`application/pdf`'),
	})
	.describe('A short-lived download link of a payslip PDF');

/** `data` of `POST .../:id/payslip/regenerate`. */
export const payslipQueuedSchema = z.object({ queued: z.literal(true) }).describe('The render job was queued');
