import { createFileRoute, redirect } from '@tanstack/react-router';
/** Ops Fix 3: Direct Bookings is the one place for booking requests. Email leads show there. */
export const Route = createFileRoute('/_authenticated/leads/options-sent')({
  beforeLoad: () => { throw redirect({ to: '/direct-bookings', replace: true }); },
});
