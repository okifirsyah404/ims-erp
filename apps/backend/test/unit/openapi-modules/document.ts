import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 19: documents, public share links, signatures and employee documents. */
export const document: TOpenApiModule = {
	name: 'document',
	load: async () => {
		const { DocumentController, PublicDocumentController } = await import('../../../src/app/document/controllers/document.controller');
		const { EmployeeDocumentController } = await import('../../../src/app/document/controllers/employee-document.controller');
		const { SignatureController, DocumentSignatureController } = await import('../../../src/app/document/controllers/signature.controller');
		const { DocumentCodeNumberingController } = await import('../../../src/app/document/controllers/code-numbering.controller');
		return [
			DocumentController.plugin(),
			PublicDocumentController.plugin(),
			EmployeeDocumentController.plugin(),
			SignatureController.plugin(),
			DocumentSignatureController.plugin(),
			DocumentCodeNumberingController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [
		'post /documents/{id}/void',
		'post /documents/signatures/requests/{id}/cancel',
		'post /documents/me/signature-requests/{id}/sign',
	],
};
