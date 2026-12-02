import { currentLanguage } from '@/i18n';
import { API_URL } from '@/lib/api-url';

/**
 * Downloads a server-generated file with the session and device cookies.
 *
 * @remarks
 * A plain `<a href>` would be a cross-origin navigation to `VITE_API_URL`, so
 * the cookie policy - not our code - would decide whether the session travels.
 * Fetching with `credentials: 'include'` and saving the blob keeps the
 * permission check (and the export audit) on the server.
 */
export async function downloadFile(path: string, filename: string): Promise<void> {
	const response = await fetch(`${API_URL}${path}`, {
		credentials: 'include',
		headers: { 'Accept-Language': currentLanguage() },
	});
	if (!response.ok) {
		const body = (await response.json().catch(() => null)) as { errors?: Array<{ message?: string }>; message?: string } | null;
		throw new Error(body?.errors?.[0]?.message ?? body?.message ?? `Download failed (${response.status})`);
	}
	const blob = await response.blob();
	const url = URL.createObjectURL(blob);
	const anchor = document.createElement('a');
	anchor.href = url;
	anchor.download = filename;
	anchor.click();
	URL.revokeObjectURL(url);
}
