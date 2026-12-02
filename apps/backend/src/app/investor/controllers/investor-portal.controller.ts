import { clearDeviceCookieHeader, deviceCookieHeader } from '@authorization/investor-device-cookie';
import { appRolesAllow, type InvestorPortalContext } from '@authorization/investor-portal-guard';
import { domainPlugin } from '@http/plugin';
import { ok, okPaginated } from '@http/response';
import type { ErpPermissionRequest } from '@ims-erp/common';
import { resolveLanguage } from '@providers/i18n/translator';
import { container } from 'tsyringe';
import {
	INVESTOR_DEVICE_SERVICE_TOKEN,
	INVESTOR_PORTAL_EXPORT_SERVICE_TOKEN,
	INVESTOR_PORTAL_SERVICE_TOKEN,
} from '../constants/di';
import {
	deviceVerifySchema,
	portalFundRequestSchema,
	portalFundsQuerySchema,
	portalIdParamSchema,
	portalYearQuerySchema,
} from '../contracts/portal.contract';
import { InvestorPortalPermissionError } from '../errors/portal.errors';
import type { TPortalExportFormat } from '../services/investor-portal-export.service';

/** Portal permissions of the investor app role (`appRoleGrants.investor.investor_portal`). */
const READ_DASHBOARD: ErpPermissionRequest = { investor_portal: ['read_commitment', 'read_distribution'] };
const READ_DEPOSITS: ErpPermissionRequest = { investor_portal: ['read_deposit'] };
const READ_REPORTS: ErpPermissionRequest = { investor_portal: ['read_report'] };

/**
 * Investor portal (`/investors/portal/v1`, ERP-0254 part B3, decisions 3,
 * 13-15).
 *
 * @remarks
 * Guard `investor-portal`: session → app role `investor` → active investor of
 * the login → trusted device (IV-9). `GET /me/status` and `/device/*` skip
 * only the device check, so a new device can ask for and enter its code. Every
 * route is scoped to `ctx.investor.id`; no route takes an investor id.
 *
 * Mounted in `investorModule()` before the B1 admin controller, whose
 * `/investors/:id` would otherwise answer `/investors/portal/...`.
 */
export class InvestorPortalController {
	static plugin() {
		const portal = container.resolve(INVESTOR_PORTAL_SERVICE_TOKEN);
		const devices = container.resolve(INVESTOR_DEVICE_SERVICE_TOKEN);
		const exports = container.resolve(INVESTOR_PORTAL_EXPORT_SERVICE_TOKEN);

		const actorOf = (investor: InvestorPortalContext, request: Request) => ({
			userId: investor.userId,
			email: investor.userEmail,
			ip: request.headers.get('x-forwarded-for'),
			userAgent: request.headers.get('user-agent'),
		});
		const download = async (format: TPortalExportFormat, investor: InvestorPortalContext, query: unknown, request: Request) => {
			const { year } = portalYearQuerySchema.parse(query);
			const file = await exports.export(actorOf(investor, request), investor.id, format, year, request.headers);
			return new Response(new Blob([file.bytes as BlobPart]), {
				headers: {
					'Content-Type': file.contentType,
					'Content-Disposition': `attachment; filename="${file.fileName}"`,
				},
			});
		};

		return (
			domainPlugin({
				name: 'investor-portal',
				prefix: '/investors/portal/v1',
				tags: ['Investor portal'],
				guards: 'investor-portal',
			})
				/* ------------------------------------------- without a trusted device */
				.get('/me/status', ({ investor }) => ok(portal.status(investor)), {
					investorPortal: { device: false },
					detail: { description: 'The caller investor and whether this device is trusted (the portal access probe)' },
				})
				.post(
					'/device/challenge',
					async ({ investor, request }) =>
						ok(await devices.challenge(investor, resolveLanguage(request.headers.get('accept-language')))),
					{
						investorPortal: { device: false },
						detail: { description: 'Emails an 8-digit device code (valid 5 minutes; one per minute)' },
					},
				)
				.post(
					'/device/verify',
					async ({ investor, body, set, request }) => {
						const { cookieValue } = await devices.verify(investor.id, deviceVerifySchema.parse(body), actorOf(investor, request));
						set.headers['set-cookie'] = deviceCookieHeader(cookieValue);
						return ok({ verified: true as const });
					},
					{
						investorPortal: { device: false },
						detail: { description: 'Checks the code (5 attempts) and trusts this device for 30 days (httpOnly cookie)' },
					},
				)
				/* ----------------------------------------------- trusted device only */
				.get('/me', async ({ investor }) => ok(await portal.me(investor.id)), {
					investorPortal: {},
					detail: { description: 'The caller investor profile, headline figures and the capital free to withdraw' },
				})
				.get('/me/dashboard', async ({ investor, query }) => ok(await portal.dashboard(investor.id, portalYearQuerySchema.parse(query).year)), {
					investorPortal: { permission: READ_DASHBOARD },
					detail: { description: 'The whole dashboard of a year (published profit-sharing periods only)' },
				})
				.get('/me/funds', async ({ investor, query }) => okPaginated(await portal.fundList(investor.id, portalFundsQuerySchema.parse(query))), {
					investorPortal: { permission: READ_DEPOSITS },
					detail: { description: "The caller's deposits and withdrawals, newest first" },
				})
				.post(
					'/me/funds',
					async ({ investor, body, status }) => {
						const input = portalFundRequestSchema.parse(body);
						const needed: ErpPermissionRequest = {
							investor_portal: [input.direction === 'in' ? 'request_deposit' : 'request_withdrawal'],
						};
						if (!appRolesAllow(investor.userRole, needed)) throw new InvestorPortalPermissionError();
						return status(201, ok(await portal.requestFund(investor, input)));
					},
					{
						investorPortal: {},
						detail: {
							description:
								'Multipart deposit (proof file required) or withdrawal request (≤ capital balance − pending withdrawals); the owner decides',
						},
					},
				)
				.post('/me/funds/:id/cancel', async ({ investor, params }) => ok(await portal.cancelFund(investor, portalIdParamSchema.parse(params).id)), {
					investorPortal: { permission: READ_DEPOSITS },
					detail: { description: "Cancels one of the caller's own requests while it is still submitted" },
				})
				.get('/me/reports', async () => ok(await portal.reports()), {
					investorPortal: { permission: READ_REPORTS },
					detail: { description: 'Yearly reports the owner published' },
				})
				.get('/me/devices', async ({ investor }) => ok(await devices.list(investor.id, investor.deviceId)), {
					investorPortal: {},
					detail: { description: "The caller's trusted devices (`current` marks this one)" },
				})
				.delete(
					'/me/devices/:id',
					async ({ investor, params, set, request }) => {
						const result = await devices.revoke(
							investor.id,
							portalIdParamSchema.parse(params).id,
							investor.deviceId,
							actorOf(investor, request),
						);
						if (result.current) set.headers['set-cookie'] = clearDeviceCookieHeader();
						return ok(result);
					},
					{
						investorPortal: {},
						detail: { description: 'Revokes one trusted device; it needs a new email code next time' },
					},
				)
				.get('/me/export.pdf', ({ investor, query, request }) => download('pdf', investor, query, request), {
					investorPortal: { permission: READ_DASHBOARD },
					detail: { description: 'The dashboard of a year as a PDF with the company letterhead (audited)' },
				})
				.get('/me/export.xlsx', ({ investor, query, request }) => download('xlsx', investor, query, request), {
					investorPortal: { permission: READ_DASHBOARD },
					detail: { description: 'The dashboard of a year as an Excel workbook (audited)' },
				})
		);
	}
}
