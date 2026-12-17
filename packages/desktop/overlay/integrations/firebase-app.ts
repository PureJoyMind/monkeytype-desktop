/** Desktop build: there is no Firebase app. */
export async function getFirebaseApp(): Promise<never> {
  throw new Error("Firebase is not available in the desktop build");
}
