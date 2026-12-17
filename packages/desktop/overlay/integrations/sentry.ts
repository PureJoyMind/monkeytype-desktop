/** Desktop build: error reporting is disabled. */
export async function activateSentry(): Promise<void> {
  return;
}

// oxlint-disable-next-line no-unused-vars
export async function setSentryUser(
  _uid: string,
  _name: string,
): Promise<void> {
  return;
}

export async function clearSentryUser(): Promise<void> {
  return;
}

// oxlint-disable-next-line no-unused-vars
export async function captureSentryException(_error: Error): Promise<void> {
  return;
}

export function toggleSentryDebug(): void {
  return;
}
