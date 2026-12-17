import type { Language } from "@monkeytype/schemas/languages";
import type { Section } from "../../../../frontend/src/ts/utils/json-data";

/** Desktop build: Wikipedia needs the network, which the app never uses. */
export async function getSection(
  // oxlint-disable-next-line no-unused-vars
  _language: Language,
): Promise<Section> {
  throw new Error("The wikipedia funbox is not available offline");
}
