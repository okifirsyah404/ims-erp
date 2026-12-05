'use client';

import { useEffect, useRef } from 'react';
import { useSession } from '@/lib/auth-client';
import { useListStateStore } from '@/lib/list-state-store';
import { useOrganizationStore } from '@/lib/organization-store';

/**
 * Mirrors the session's active organization into the client store.
 *
 * @remarks
 * Mounted once in the authenticated shell. It writes **only when the session
 * value changes**, so an optimistic switch is not clobbered by a re-render, and
 * a server-side change (another tab, revoked membership, fresh login) still
 * reaches every consumer.
 *
 * A sign-out or an organization switch also clears the persisted list states:
 * a list opened in another organization must not come back on the next login.
 *
 * Renders nothing.
 */
export function OrganizationContextSync() {
	const { data: session } = useSession();
	const userId = session?.user?.id ?? null;
	const activeOrganizationId = session?.session?.activeOrganizationId ?? null;
	const setActive = useOrganizationStore((state) => state.setActive);
	const reset = useOrganizationStore((state) => state.reset);
	const resetLists = useListStateStore((state) => state.resetAll);
	// `undefined` = no sync yet; a later different id is a real switch.
	const previousOrganization = useRef<string | null | undefined>(undefined);

	useEffect(() => {
		if (!userId) {
			reset();
			resetLists();
			previousOrganization.current = undefined;
			return;
		}
		if (
			previousOrganization.current !== undefined &&
			previousOrganization.current !== activeOrganizationId
		) {
			resetLists();
		}
		previousOrganization.current = activeOrganizationId;
		setActive(activeOrganizationId);
	}, [activeOrganizationId, userId, setActive, reset, resetLists]);

	return null;
}
