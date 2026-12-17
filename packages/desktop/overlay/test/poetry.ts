import { Section } from "../../../../frontend/src/ts/utils/json-data";

const bannedChars = new Set(["—", "_", " "]);
const maxWords = 100;

export class Poem extends Section {
  constructor(title: string, author: string, words: string[]) {
    super(title, author, words);
    this.title = title;
    this.author = author;
    this.words = words;

    this.cleanUpText();
  }

  cleanUpText(): void {
    let count = 0;
    const scrubbedWords = [];

    for (const word of this.words) {
      let scrubbed = "";
      for (const char of word) {
        if (!bannedChars.has(char)) {
          scrubbed += char;
        }
      }
      if (scrubbed === "") continue;
      scrubbedWords.push(scrubbed);
      count++;
      if (count === maxWords) break;
    }

    this.words = scrubbedWords;
  }
}

/** Desktop build: poetrydb needs the network. `false` is the "failed" result
 * the funbox caller already handles (it turns the funbox off). */
export async function getPoem(): Promise<Section | false> {
  console.warn("The poetry funbox is not available offline");
  return false;
}
