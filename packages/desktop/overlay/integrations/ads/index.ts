/** Desktop build: no ads, no consent popup. */
export async function checkAdblock(): Promise<void> {
  return;
}

export async function checkCookieblocker(): Promise<void> {
  return;
}

export async function reinstateAds(): Promise<boolean> {
  return false;
}

export async function renderResultAds(): Promise<void> {
  return;
}

export function showConsentPopup(): void {
  return;
}

export function destroyResultAds(): void {
  return;
}
