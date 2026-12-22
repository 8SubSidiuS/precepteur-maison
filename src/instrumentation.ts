/** Optional closed server preparation. No child route, key, provider or payment is enabled here. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    if (process.env.NEXT_PHASE === 'phase-production-build') return;
    const { bootstrapServerClosedDelegation } = await import('./server/agent/auth-safety-http');
    await bootstrapServerClosedDelegation();
    if (process.env.PRECEPTEUR_NOTIFICATIONS === '1') {
      const { startReminders } = await import('./server/reminders/delivery');
      startReminders();
    }
  }
}
