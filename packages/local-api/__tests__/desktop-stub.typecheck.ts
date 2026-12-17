// Compile-time guard: packages/desktop type-checks against a hand-written stub
// of this package (tsstubs/local-api.d.ts). Fails `tsc` if the two drift.
import type * as Stub from "../../desktop/tsstubs/local-api";
import type * as Real from "../src/index";

type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

export const stubInSync: [
  Equal<Stub.SqlDriver, Real.SqlDriver>,
  Equal<Stub.LocalApi, Real.LocalApi>,
  Equal<
    Parameters<typeof Stub.createSqliteStore>,
    Parameters<typeof Real.createSqliteStore>
  >,
  Equal<
    ReturnType<typeof Stub.createLocalApi>,
    ReturnType<typeof Real.createLocalApi>
  >,
] = [true, true, true, true];
