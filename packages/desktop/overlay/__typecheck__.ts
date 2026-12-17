/**
 * Compile-time guard against upstream drift: every overlay module must be
 * assignable to the upstream module it replaces. Never imported at runtime.
 */
import * as O_adapter from "./ape/adapters/ts-rest-adapter";
import * as O_firebase from "./auth/providers/firebase";
import * as O_firebaseApp from "./integrations/firebase-app";
import * as O_analytics from "./integrations/analytics";
import * as O_sentry from "./integrations/sentry";
import * as O_ads from "./integrations/ads/index";
import * as O_psa from "./elements/psa";
import * as O_version from "./utils/version";
import * as O_wikipedia from "./test/wikipedia";
import * as O_poetry from "./test/poetry";
import * as O_cookies from "./cookies";

import type * as U_adapter from "../../../frontend/src/ts/ape/adapters/ts-rest-adapter";
import type * as U_firebase from "../../../frontend/src/ts/auth/providers/firebase";
import type * as U_firebaseApp from "../../../frontend/src/ts/integrations/firebase-app";
import type * as U_analytics from "../../../frontend/src/ts/integrations/analytics";
import type * as U_sentry from "../../../frontend/src/ts/integrations/sentry";
import type * as U_ads from "../../../frontend/src/ts/integrations/ads/index";
import type * as U_psa from "../../../frontend/src/ts/elements/psa";
import type * as U_version from "../../../frontend/src/ts/utils/version";
import type * as U_wikipedia from "../../../frontend/src/ts/test/wikipedia";
import type * as U_poetry from "../../../frontend/src/ts/test/poetry";
import type * as U_cookies from "../../../frontend/src/ts/cookies";

/** both directions: no missing and no extra exports */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

export const checks = [
  [
    O_adapter satisfies typeof U_adapter,
    true satisfies Same<keyof typeof O_adapter, keyof typeof U_adapter>,
  ],
  [
    O_firebase satisfies typeof U_firebase,
    true satisfies Same<keyof typeof O_firebase, keyof typeof U_firebase>,
  ],
  [
    O_firebaseApp satisfies typeof U_firebaseApp,
    true satisfies Same<keyof typeof O_firebaseApp, keyof typeof U_firebaseApp>,
  ],
  [
    O_analytics satisfies typeof U_analytics,
    true satisfies Same<keyof typeof O_analytics, keyof typeof U_analytics>,
  ],
  [
    O_sentry satisfies typeof U_sentry,
    true satisfies Same<keyof typeof O_sentry, keyof typeof U_sentry>,
  ],
  [
    O_ads satisfies typeof U_ads,
    true satisfies Same<keyof typeof O_ads, keyof typeof U_ads>,
  ],
  [
    O_psa satisfies typeof U_psa,
    true satisfies Same<keyof typeof O_psa, keyof typeof U_psa>,
  ],
  [
    O_version satisfies typeof U_version,
    true satisfies Same<keyof typeof O_version, keyof typeof U_version>,
  ],
  [
    O_wikipedia satisfies typeof U_wikipedia,
    true satisfies Same<keyof typeof O_wikipedia, keyof typeof U_wikipedia>,
  ],
  [
    O_poetry satisfies typeof U_poetry,
    true satisfies Same<keyof typeof O_poetry, keyof typeof U_poetry>,
  ],
  [
    O_cookies satisfies typeof U_cookies,
    true satisfies Same<keyof typeof O_cookies, keyof typeof U_cookies>,
  ],
];
