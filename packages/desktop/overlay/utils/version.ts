import { envConfig } from "virtual:env-config";

/** Desktop build: report the bundled version, never ask GitHub. */
export async function fetchLatestVersion(): Promise<{
  text: string;
  isNew: boolean;
} | null> {
  return { text: envConfig.clientVersion, isNew: false };
}
