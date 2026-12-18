import { type OrganizationId } from './organizations';

export type AuthUser = {
  id: string;
  email: string;
  fullName: string;
  role: string;
  organizationId?: string;
  organizationSlug?: OrganizationId;
  /** null = ADMIN (all clients); string[] = owned client IDs */
  ownedClientIds?: string[] | null;
};

export type AuthSession = {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
};

export const ACCESS_KEY = 'cdt_access_token';
export const REFRESH_KEY = 'cdt_refresh_token';
export const USER_KEY = 'cdt_user';
export const ORG_KEY = 'cdt_organization';

let migrated = false;

/** One-time migration from legacy sessionStorage tabs into localStorage. */
function migrateFromSessionStorage() {
  if (migrated || typeof window === 'undefined') return;
  migrated = true;
  try {
    if (!localStorage.getItem(ACCESS_KEY)) {
      const legacyAccess = sessionStorage.getItem(ACCESS_KEY);
      const legacyRefresh = sessionStorage.getItem(REFRESH_KEY);
      const legacyUser = sessionStorage.getItem(USER_KEY);
      if (legacyAccess) localStorage.setItem(ACCESS_KEY, legacyAccess);
      if (legacyRefresh) localStorage.setItem(REFRESH_KEY, legacyRefresh);
      if (legacyUser) localStorage.setItem(USER_KEY, legacyUser);
    }
    sessionStorage.removeItem(ACCESS_KEY);
    sessionStorage.removeItem(REFRESH_KEY);
    sessionStorage.removeItem(USER_KEY);
    sessionStorage.removeItem(ORG_KEY);
  } catch {
    // Ignore storage access errors (e.g. private browsing restrictions).
  }
}

export function readAccessToken(): string | null {
  migrateFromSessionStorage();
  try {
    return localStorage.getItem(ACCESS_KEY);
  } catch {
    return null;
  }
}

export function readRefreshToken(): string | null {
  migrateFromSessionStorage();
  try {
    return localStorage.getItem(REFRESH_KEY);
  } catch {
    return null;
  }
}

export function readStoredUser(): AuthUser | null {
  migrateFromSessionStorage();
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

export function writeSession(session: AuthSession) {
  try {
    localStorage.setItem(ACCESS_KEY, session.accessToken);
    localStorage.setItem(REFRESH_KEY, session.refreshToken);
    localStorage.setItem(USER_KEY, JSON.stringify(session.user));
  } catch {
    // Ignore quota/storage errors.
  }
}

export function writeStoredUser(user: AuthUser) {
  try {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    // Ignore quota/storage errors.
  }
}

export function clearSession() {
  try {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(ORG_KEY);
    sessionStorage.removeItem(ACCESS_KEY);
    sessionStorage.removeItem(REFRESH_KEY);
    sessionStorage.removeItem(USER_KEY);
    sessionStorage.removeItem(ORG_KEY);
  } catch {
    // Ignore storage errors.
  }
}
