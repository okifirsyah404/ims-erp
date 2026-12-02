import { createFileRoute, redirect } from '@tanstack/react-router';

/**
 * `/finance/investors` has no page of its own: it opens the investor
 * directory, whose nav leaf (`investor.read`) the route guard checks, so the
 * parent stays closed to roles without investor permissions.
 */
export const Route = createFileRoute('/_authed/finance/investors/')({
	beforeLoad: () => {
		throw redirect({ to: '/finance/investors/registry' });
	},
});
