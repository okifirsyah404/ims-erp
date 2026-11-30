import { AppError } from '@http/errors';

/**
 * The uploaded import file cannot be read (L-12-D, shared by every module's
 * import; was the HR-only `hr.import.*` error).
 */
export class ImportFileError extends AppError {
	constructor(kind: 'type' | 'size' | 'empty' | 'tooMany') {
		const messages = {
			type: 'Upload an .xlsx or .csv file',
			size: 'The file is larger than 2 MB',
			empty: 'The file has no data rows',
			tooMany: 'The file has more than 2000 rows',
		};
		super(422, `import.${kind}` as const, messages[kind]);
	}
}
