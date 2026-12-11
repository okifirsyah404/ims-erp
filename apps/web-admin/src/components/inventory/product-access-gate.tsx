import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldAlert } from 'lucide-react';

import { EmptyState } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';
import type { Permission } from '@/lib/permissions';
import { usePermissionState } from '@/lib/use-permission';

/**
 * Renders its children only when the caller holds `permission` on the item
 * master (products, components, materials).
 *
 * @remarks
 * UX only — never a security boundary. The product routes ride `erpGuard` on
 * `product:*` (owner and purchasing hold them), so this mirrors that check
 * instead of the platform `admin` role it used to require (ERP-0332, K2c
 * revised 2026-12-11: Bilal adds items through the purchasing role).
 */
export function ProductAccessGate({
	permission = 'product.read',
	children,
}: {
	permission?: Permission;
	children: ReactNode;
}) {
	const { t } = useTranslation(['inventory']);
	const { allowed, isPending } = usePermissionState(permission);

	if (isPending) return <PageSkeleton />;
	if (!allowed) {
		return <EmptyState icon={ShieldAlert} title={t('inventory:productNoAccess')} bordered />;
	}
	return <>{children}</>;
}
