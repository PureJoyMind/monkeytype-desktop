/** Thrown by handlers, turned into `{ message }` responses with the given status. */
export class LocalApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "LocalApiError";
  }
}

export const OFFLINE_MESSAGE = "Not available offline";

/** Handler for routes that need a server. Assignable to every route handler. */
export async function notAvailableOffline(): Promise<never> {
  throw new LocalApiError(503, OFFLINE_MESSAGE);
}
