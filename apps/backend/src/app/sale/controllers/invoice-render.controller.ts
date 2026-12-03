import { container } from 'tsyringe';
import { z } from 'zod';
import { AppError } from '@http/errors';
import { renderDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { ok } from '@http/response';
import { INVOICE_DELIVERY_SERVICE_TOKEN } from '../constants/ar-di';

class RenderNotFoundError extends AppError {
	constructor() {
		super(404, 'common.notFound', 'Not found');
	}
}

/**
 * Data for the public invoice print view the PDF renderer opens
 * (`/sales/public/v1/render/invoices/:id?org=…&token=…`, B-41).
 *
 * @remarks
 * No session: the short-lived render token (2 minutes, minted for one
 * organization and invoice, signed with the app secret) is the only
 * credential. A missing, wrong or expired token answers 404.
 */
export class InvoiceRenderController {
	/**
	 * @param prefix - The mount path: `/sales/public/v1/render/invoices`.
	 */
	static plugin(prefix = '/sales/public/v1/render/invoices') {
		const service = container.resolve(INVOICE_DELIVERY_SERVICE_TOKEN);
		return domainPlugin({ name: `invoice-render:${prefix}`, prefix, tags: ['Sales'] }).get(
			'/:id',
			async ({ params, query }) => {
				const { id } = z.object({ id: z.uuid() }).parse(params);
				const { org, token } = z.object({ org: z.string().min(1).max(64), token: z.string().min(1).max(200) }).parse(query);
				const data = await service.renderData(id, org, token);
				if (!data) throw new RenderNotFoundError();
				return ok(data);
			},
			{
				detail: renderDoc(
					'Invoice and company profile for the invoice print view (render token, no session); 404 for a missing, wrong or expired token',
					{
						invoice: 'The invoice with its lines, receipts and totals, as GET /sales/invoices/:id returns it',
						profile: 'Company profile: name, address, contacts, logo, tax id',
						banks: 'Bank accounts printed on the invoice: `vat` and `nonVat` (each null when not set)',
					},
					z.object({ org: z.string().describe('Organization of the invoice') }),
					'Get the data of the invoice print view',
				),
			},
		);
	}
}
