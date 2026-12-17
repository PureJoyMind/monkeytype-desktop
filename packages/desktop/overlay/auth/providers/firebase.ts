import type {
  AuthMethodInfo,
  AuthProvider,
  AuthUser,
} from "../../../../../frontend/src/ts/auth/providers/types";

/**
 * Desktop replacement for the Firebase provider: a single local user that is
 * always signed in. No network, no accounts.
 */
const LOCAL_USER: AuthUser = {
  uid: "local",
  email: "local@monkeytype.local",
  emailVerified: true,
  methods: [{ id: "password", email: "local@monkeytype.local" }],
};

const methods: readonly AuthMethodInfo[] = [
  { id: "password", display: "Password", fa: { icon: "fa-lock" } },
];

export const firebaseAuthProvider: AuthProvider = {
  methods,
  async init(onUserChange) {
    queueMicrotask(() => {
      onUserChange(LOCAL_USER);
    });
  },
  getUser() {
    return LOCAL_USER;
  },
  async getToken() {
    return null;
  },
  async signIn() {
    return { user: LOCAL_USER, isNewUser: false };
  },
  async createUser() {
    return LOCAL_USER;
  },
  async deleteUser() {
    // the local profile cannot be deleted here
  },
  async signOut() {
    // the local profile cannot be signed out
  },
  async reauthenticate() {
    // the local user is always present
  },
  async addMethod() {
    // no-op
  },
  async removeMethod() {
    // no-op
  },
};
