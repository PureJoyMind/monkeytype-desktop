export type AcceptedCookies = {
  security: boolean;
  analytics: boolean;
  sentry: boolean;
} | null;

// Desktop build: consent is pre-answered, so the cookie modal never shows and
// analytics/sentry are never activated.
const ACCEPTED: AcceptedCookies = {
  security: true,
  analytics: false,
  sentry: false,
};

export function getAcceptedCookies(): AcceptedCookies {
  return ACCEPTED;
}

// oxlint-disable-next-line no-unused-vars
export function setAcceptedCookies(_accepted: AcceptedCookies): void {
  return;
}

export function activateWhatsAccepted(): void {
  return;
}
