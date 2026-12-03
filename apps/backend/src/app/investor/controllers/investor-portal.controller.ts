import { appRolesAllow, type InvestorPortalContext } from '@authorization/investor-portal-guard';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { ok, okPaginated } from '@http/response';
import type { ErpPermissionRequest } from '@ims-erp/common';
import { sniffImageType, UnsupportedImageError } from '@utils/image.util';
import { container } from 'tsyringe';
import { z } from 'zod';
import {
	INVESTOR_PORTAL_ACCOUNT_SERVICE_TOKEN,
	INVESTOR_PORTAL_EXPORT_SERVICE_TOKEN,
	INVESTOR_PORTAL_SERVICE_TOKEN,
} from '../constants/di';
import {
	portalAccountSchema,
	portalDashboardSchema,
	portalFundSchema,
	portalMeSchema,
	portalReportSchema,
	portalStatusSchema,
} from '../contracts/investor-portal-response.contract';
import {
	portalFundRequestSchema,
	portalFundsQuerySchema,
	portalIdParamSchema,
	portalYearQuerySchema,
	type TPortalAccount,
	type TPortalDashboard,
	type TPortalFund,
	type TPortalMe,
	type TPortalReport,
	type TPortalStatus,
} from '../contracts/portal.contract';
import { InvestorPhotoInvalidError, InvestorPortalPermissionError } from '../errors/portal.errors';
import type { TPortalExportFormat } from '../services/investor-portal-export.service';

/** Drift guards: the documented responses equal what the portal views really are. */
export type TInvestorPortalDocs = [
	AssertDoc<DocFits<TPortalStatus, typeof portalStatusSchema>>,
	AssertDoc<DocFits<TPortalAccount, typeof portalAccountSchema>>,
	AssertDoc<DocFits<TPortalMe, typeof portalMeSchema>>,
	AssertDoc<DocFits<TPortalDashboard, typeof portalDashboardSchema>>,
	AssertDoc<DocFits<TPortalFund, typeof portalFundSchema>>,
	AssertDoc<DocFits<TPortalReport, typeof portalReportSchema>>,
];

/** Who may call: an active investor account (app role `investor`); the permission is checked per route. */
const WHO = 'Called by an active investor account (app role `investor` with a live, active investor record); it only ever sees its own data.';
const PHOTO_ERRORS = {
	400: 'The multipart `file` field is missing (`investor.portal.photoInvalid`)',
	413: 'The photo is larger than 2 MiB (`investor.portal.photoInvalid`)',
	415: 'The file is not a decodable image (`investor.portal.photoInvalid`)',
} as const;
const EXPORT_NOT_FOUND = { 404: 'The investor record no longer exists (`investor.notFound.investor`)' } as const;

/** Same cap as the web-admin self avatar (`AVATAR_MAX_BYTES`). */
const PHOTO_MAX_BYTES = 2 * 1024 * 1024;

/** The multipart `file` field; the parsed body is the only safe source. */
function photoFileFrom(body: unknown): File | null {
	const file = body && typeof body === 'object' ? (body as { file?: unknown }).file : undefined;
	return file instanceof File ? file : null;
}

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
 * the login (no trusted-device step since ERP-0256). Every route is scoped to
 * `ctx.investor.id`; no route takes an investor id.
 *
 * Mounted in `investorModule()` before the B1 admin controller, whose
 * `/investors/:id` would otherwise answer `/investors/portal/...`.
 */
export class InvestorPortalController {
	static plugin() {
		const portal = container.resolve(INVESTOR_PORTAL_SERVICE_TOKEN);
		const accounts = container.resolve(INVESTOR_PORTAL_ACCOUNT_SERVICE_TOKEN);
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
				.get('/me/status', ({ investor }) => ok(portal.status(investor)), {
					investorPortal: {},
					detail: routeDoc({
						summary: 'Check portal access',
						description: `The portal access probe: returns the investor (id, code, name) the session resolves to. The web app calls it to decide whether to show the portal. ${WHO}`,
						response: portalStatusSchema,
					}),
				})
				.get('/me/account', async ({ investor }) => ok(await accounts.account(investor.userId)), {
					investorPortal: {},
					detail: routeDoc({
						summary: 'Get my login account',
						description: `The caller's own login: name, username, email, whether the email is verified and the profile photo. \`image\` is a presigned, time-limited URL, never the storage key. ${WHO}`,
						response: portalAccountSchema,
					}),
				})
				.post(
					'/me/photo',
					async ({ investor, body }) => {
						const file = photoFileFrom(body);
						if (!file) throw new InvestorPhotoInvalidError(400);
						if (file.size > PHOTO_MAX_BYTES) throw new InvestorPhotoInvalidError(413);
						const bytes = new Uint8Array(await file.arrayBuffer());
						if (!sniffImageType(bytes.subarray(0, 16))) throw new InvestorPhotoInvalidError();
						try {
							return ok(await accounts.setPhoto(investor.userId, bytes));
						} catch (error) {
							if (error instanceof UnsupportedImageError) throw new InvestorPhotoInvalidError();
							throw error;
						}
					},
					{
						investorPortal: {},
						detail: routeDoc({
							summary: 'Upload my profile photo',
							description: `Replaces the caller's profile photo. Multipart form with the image in \`file\` (up to 2 MiB; any decodable image, re-encoded and stored as WebP). Returns the account with \`image\` as a presigned URL. ${WHO}`,
							upload: { field: 'file', description: 'The image, up to 2 MiB' },
							response: portalAccountSchema,
							errors: PHOTO_ERRORS,
						}),
					},
				)
				.delete('/me/photo', async ({ investor }) => ok(await accounts.clearPhoto(investor.userId)), {
					investorPortal: {},
					detail: routeDoc({
						summary: 'Remove my profile photo',
						description: `Clears the caller's profile photo reference (the stored object stays, as for every avatar). Returns the account with \`image\` null. ${WHO}`,
						response: portalAccountSchema,
					}),
				})
				.get('/me', async ({ investor }) => ok(await portal.me(investor.id)), {
					investorPortal: {},
					detail: routeDoc({
						summary: 'Get my investor profile',
						description: `The caller's investor profile (contact and bank data, read only in the portal), the headline figures and \`withdrawable\`, the capital free to withdraw (capital balance minus pending withdrawals, never below zero). Figures count published profit-sharing periods only. ${WHO}`,
						response: portalMeSchema,
						errors: EXPORT_NOT_FOUND,
					}),
				})
				.get('/me/dashboard', async ({ investor, query }) => ok(await portal.dashboard(investor.id, portalYearQuerySchema.parse(query).year)), {
					investorPortal: { permission: READ_DASHBOARD },
					detail: routeDoc({
						summary: 'Get my dashboard of a year',
						description: `The whole dashboard of a year: headline figures, yearly and cumulative returns, capital composition, profit-sharing periods with the caller's line (published periods only), loans with installments, project funds with settlements, published reports of the year and the fund movements of the year. ${WHO} The app role must grant \`investor_portal\` \`read_commitment\` and \`read_distribution\`.`,
						permission: ['investor_portal:read_commitment', 'investor_portal:read_distribution'],
						query: portalYearQuerySchema,
						response: portalDashboardSchema,
						errors: EXPORT_NOT_FOUND,
					}),
				})
				.get('/me/funds', async ({ investor, query }) => okPaginated(await portal.fundList(investor.id, portalFundsQuerySchema.parse(query))), {
					investorPortal: { permission: READ_DEPOSITS },
					detail: routeDoc({
						summary: 'List my deposits and withdrawals',
						description: `The caller's fund movements (initial capital, portal requests and owner entries), newest first, paginated. ${WHO} The app role must grant \`investor_portal\` \`read_deposit\`.`,
						permission: ['investor_portal:read_deposit'],
						query: portalFundsQuerySchema,
						response: portalFundSchema,
						paginated: true,
					}),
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
						detail: routeDoc({
							summary: 'Request a deposit or withdrawal',
							description: `Files a deposit (\`in\`) or withdrawal (\`out\`) request as a multipart form; the owner decides later. The request starts as \`submitted\` and the owner is notified in the app. A deposit needs the transfer proof file in \`proof\` (registered as a company document, voided again if the request fails); a withdrawal may not exceed the capital balance minus pending withdrawals. ${WHO} The app role must grant \`investor_portal\` \`request_deposit\` (deposit) or \`request_withdrawal\` (withdrawal); this is checked in the handler after the form is parsed.`,
							upload: { field: 'proof', description: 'Transfer proof (required for a deposit, ignored for a withdrawal)', fields: portalFundRequestSchema.omit({ proof: true }), optional: true },
							response: portalFundSchema,
							status: 201,
							successDescription: 'The request was filed',
							errors: {
								403: 'The app role lacks `request_deposit` / `request_withdrawal` for this direction (`investor.portal.forbidden`)',
								404: 'The investor record no longer exists (`investor.notFound.investor`)',
								409: 'The investor is inactive (`investor.state.inactive`) or has no active capital agreement (`investor.state.capitalMissing`)',
								422: 'A deposit has no proof file (`investor.fund.proofRequired`), or a withdrawal exceeds the capital still free (`investor.fund.exceedsAvailable`, with `available` in the error meta)',
							},
						}),
					},
				)
				.post('/me/funds/:id/cancel', async ({ investor, params }) => ok(await portal.cancelFund(investor, portalIdParamSchema.parse(params).id)), {
					investorPortal: { permission: READ_DEPOSITS },
					detail: routeDoc({
						summary: 'Cancel my fund request',
						description: `Cancels one of the caller's own portal requests while it is still \`submitted\` (status becomes \`cancelled\`, audited). Owner entries and other investors' requests cannot be cancelled here. ${WHO} The app role must grant \`investor_portal\` \`read_deposit\`.`,
						permission: ['investor_portal:read_deposit'],
						params: portalIdParamSchema,
						response: portalFundSchema,
						errors: {
							404: 'The request does not exist, is not the caller\'s, or was not made from the portal (`investor.fund.notOwnRequest`)',
							409: 'The request is no longer `submitted` (`investor.fund.state`)',
						},
					}),
				})
				.get('/me/reports', async () => ok(await portal.reports()), {
					investorPortal: { permission: READ_REPORTS },
					detail: routeDoc({
						summary: 'List published yearly reports',
						description: `The yearly reports the owner published, newest year first. The same company-wide list is shown to every investor. ${WHO} The app role must grant \`investor_portal\` \`read_report\`.`,
						permission: ['investor_portal:read_report'],
						response: z.array(portalReportSchema),
					}),
				})
				.get('/me/export.pdf', ({ investor, query, request }) => download('pdf', investor, query, request), {
					investorPortal: { permission: READ_DASHBOARD },
					detail: routeDoc({
						summary: 'Download my dashboard as PDF',
						description: `The dashboard of a year as a PDF statement headed by the company letterhead, labels in the request language (\`Accept-Language\`). Every download is audited (\`investor_export.performed\`); a failed audit write fails the download. ${WHO} The app role must grant \`investor_portal\` \`read_commitment\` and \`read_distribution\`.`,
						permission: ['investor_portal:read_commitment', 'investor_portal:read_distribution'],
						query: portalYearQuerySchema,
						response: { raw: { status: 200, description: 'The PDF statement (attachment)', contentType: 'application/pdf' } },
						errors: {
							...EXPORT_NOT_FOUND,
							503: 'This server has no PDF renderer configured (`investor.export.unavailable`)',
						},
					}),
				})
				.get('/me/export.xlsx', ({ investor, query, request }) => download('xlsx', investor, query, request), {
					investorPortal: { permission: READ_DASHBOARD },
					detail: routeDoc({
						summary: 'Download my dashboard as Excel',
						description: `The dashboard of a year as an Excel workbook (summary, funds, profit sharing, installments, projects), labels in the request language, money in whole rupiah. Every download is audited (\`investor_export.performed\`). ${WHO} The app role must grant \`investor_portal\` \`read_commitment\` and \`read_distribution\`.`,
						permission: ['investor_portal:read_commitment', 'investor_portal:read_distribution'],
						query: portalYearQuerySchema,
						response: {
							raw: {
								status: 200,
								description: 'The Excel workbook (attachment)',
								contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
							},
						},
						errors: EXPORT_NOT_FOUND,
					}),
				})
		);
	}
}
