import { container } from 'tsyringe';
import { z } from 'zod';
import { AppError } from '@http/errors';
import { renderDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { ok } from '@http/response';
import { QUOTATION_DELIVERY_SERVICE_TOKEN } from '../constants/di';

class RenderNotFoundError extends AppError {
	constructor() {
		super(404, 'common.notFound', 'Not found');
	}
}

/**
 * Data for the public SPH print view the PDF renderer opens
 * (`/public/v1/render/quotations/:id?token=…`, ERP-0067).
 *
 * @remarks
 * No session: the short-lived render token (2 minutes, one quotation, signed
 * with the app secret) is the only credential. A missing, wrong or expired
 * token answers 404.
 */
export class QuotationRenderController {
	/**
	 * @param prefix - The mount path: `/sales/public/v1/render/quotations`.
	 */
	static plugin(prefix = '/sales/public/v1/render/quotations') {
		const service = container.resolve(QUOTATION_DELIVERY_SERVICE_TOKEN);
		return domainPlugin({ name: `quotation-render:${prefix}`, prefix, tags: ['Sales'] }).get(
			'/:id',
			async ({ params, query }) => {
				const { id } = z.object({ id: z.uuid() }).parse(params);
				const { token } = z.object({ token: z.string().min(1).max(200) }).parse(query);
				const data = await service.renderData(id, token);
				if (!data) throw new RenderNotFoundError();
				return ok(data);
			},
			{
				detail: renderDoc('Quotation and company profile for the SPH print view (render token, no session); 404 for a missing, wrong or expired token', {
					quotation: 'The quotation with its sections (title, total, lines with notes) and summary (sectionsSubtotal, netDiscountRateBps, netDiscountAmount, totalAfterDiscount, taxTotal, grandTotal), as GET /sales/quotations/:id returns it',
					profile: 'Company profile: name, address, contacts, logo, tax id',
				}, undefined, 'Get the data of the quotation print view'),
			},
		);
	}
}
