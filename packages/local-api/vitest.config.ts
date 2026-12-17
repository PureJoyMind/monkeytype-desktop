import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const pkg = (name: string): string =>
  fileURLToPath(new URL(`../${name}/src`, import.meta.url));

// workspace packages ship their sources via the "types" condition only; point
// vitest straight at the sources so no build step is needed.
export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@monkeytype\/contracts$/,
        replacement: `${pkg("contracts")}/index.ts`,
      },
      {
        find: /^@monkeytype\/contracts\/(.*)$/,
        replacement: `${pkg("contracts")}/$1.ts`,
      },
      {
        find: /^@monkeytype\/schemas$/,
        replacement: `${pkg("schemas")}/index.ts`,
      },
      {
        find: /^@monkeytype\/schemas\/(.*)$/,
        replacement: `${pkg("schemas")}/$1.ts`,
      },
      {
        find: /^@monkeytype\/funbox$/,
        replacement: `${pkg("funbox")}/index.ts`,
      },
      {
        find: /^@monkeytype\/util\/(.*)$/,
        replacement: `${pkg("util")}/$1.ts`,
      },
    ],
  },
  test: {
    environment: "node",
    include: ["__tests__/**/*.spec.ts"],
  },
});
