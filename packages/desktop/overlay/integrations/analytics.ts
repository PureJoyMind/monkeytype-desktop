/** Desktop build: analytics are disabled. */
export async function logAnalyticsEvent(
  // oxlint-disable-next-line no-unused-vars
  _eventName: string,
  // oxlint-disable-next-line no-unused-vars
  _params?: Record<string, string>,
): Promise<void> {
  return;
}

export async function activateAnalytics(): Promise<void> {
  return;
}
