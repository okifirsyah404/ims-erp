/** Colour intent of a status; the label is always translated by the caller. */
export type TStatusTone = 'success' | 'warning' | 'danger' | 'info' | 'muted';

/** Tone of a fund request status. */
export function fundStatusTone(status: string): TStatusTone {
	switch (status) {
		case 'received':
		case 'paid':
			return 'success';
		case 'approved':
			return 'info';
		case 'submitted':
			return 'warning';
		case 'rejected':
			return 'danger';
		default:
			return 'muted';
	}
}

/** Tone of a profit-sharing period, line or settlement status. */
export function payoutStatusTone(status: string): TStatusTone {
	switch (status) {
		case 'paid':
			return 'success';
		case 'approved':
			return 'info';
		case 'pending':
		case 'draft':
			return 'warning';
		default:
			return 'muted';
	}
}
