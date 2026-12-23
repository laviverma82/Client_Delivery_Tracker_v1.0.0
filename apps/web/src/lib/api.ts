import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type {
  AuditLog,
  Candidate,
  Client,
  DashboardSummaryRaw,
  DashboardKpiDetail,
  DeliveryReview,
  FinanceClientRow,
  FinanceDashboard,
  FinanceEmployeeRow,
  Invoice,
  Leave,
  LookupValue,
  LookupType,
  OverdueReviewsResult,
  PaginationMeta,
  SearchHit,
  TimelineEvent,
  Timesheet,
  UserRow,
} from './types';
import { normalizeDashboardSummary } from './dashboard';
import {
  clearSession,
  readAccessToken,
  readRefreshToken,
  writeSession,
  type AuthSession,
} from './authStorage';

const baseURL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') || '/api/v1';

export const api = axios.create({
  baseURL,
  headers: { 'Content-Type': 'application/json' },
});

export function setAuthToken(token: string | null) {
  if (token) {
    api.defaults.headers.common.Authorization = `Bearer ${token}`;
  } else {
    delete api.defaults.headers.common.Authorization;
  }
}

type AuthCallbacks = {
  onTokensRefreshed?: (session: AuthSession) => void;
  onSessionExpired?: () => void;
};

let authCallbacks: AuthCallbacks = {};

export function registerAuthCallbacks(callbacks: AuthCallbacks) {
  authCallbacks = callbacks;
  return () => {
    if (authCallbacks === callbacks) {
      authCallbacks = {};
    }
  };
}

type RetryableConfig = InternalAxiosRequestConfig & { _retry?: boolean };

function isAuthEndpoint(url?: string): boolean {
  if (!url) return false;
  return (
    url.includes('/auth/login') ||
    url.includes('/auth/refresh') ||
    url.includes('/auth/logout')
  );
}

function extractBearerToken(
  headers?: InternalAxiosRequestConfig['headers'],
): string | null {
  if (!headers) return null;
  const raw =
    typeof headers.get === 'function'
      ? headers.get('Authorization')
      : (headers as Record<string, unknown>).Authorization ??
        (headers as Record<string, unknown>).authorization;
  if (typeof raw !== 'string') return null;
  return raw.startsWith('Bearer ') ? raw.slice(7) : null;
}

// Synchronously attach the latest access token from localStorage so initial
// queries on page reload and across tabs always use the freshest token.
api.interceptors.request.use((config) => {
  const retryConfig = config as RetryableConfig;
  if (!isAuthEndpoint(config.url) && !retryConfig._retry) {
    const token = readAccessToken();
    if (token) {
      config.headers.set('Authorization', `Bearer ${token}`);
    }
  }
  return config;
});

let refreshPromise: Promise<string> | null = null;

async function refreshAccessToken(): Promise<string> {
  if (refreshPromise) return refreshPromise;

  const rt = readRefreshToken();
  if (!rt) {
    clearSession();
    setAuthToken(null);
    authCallbacks.onSessionExpired?.();
    throw new Error('No refresh token available');
  }

  refreshPromise = axios
    .post(`${baseURL}/auth/refresh`, { refreshToken: rt }, {
      headers: { 'Content-Type': 'application/json' },
    })
    .then(({ data }) => {
      const session = unwrapData<AuthSession>(data);
      if (!session?.accessToken || !session?.refreshToken) {
        throw new Error('Invalid refresh response');
      }
      writeSession(session);
      setAuthToken(session.accessToken);
      authCallbacks.onTokensRefreshed?.(session);
      return session.accessToken;
    })
    .catch((err) => {
      clearSession();
      setAuthToken(null);
      authCallbacks.onSessionExpired?.();
      throw err;
    })
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalConfig = error.config as RetryableConfig | undefined;
    if (
      error.response?.status !== 401 ||
      !originalConfig ||
      originalConfig._retry ||
      isAuthEndpoint(originalConfig.url)
    ) {
      return Promise.reject(error);
    }

    originalConfig._retry = true;

    // If another tab or earlier request already rotated the access token,
    // retry immediately with the newer token instead of sending a revoked RT.
    const sentToken = extractBearerToken(originalConfig.headers);
    const latestToken = readAccessToken();
    if (latestToken && sentToken && latestToken !== sentToken) {
      originalConfig.headers.set('Authorization', `Bearer ${latestToken}`);
      return api(originalConfig);
    }

    try {
      const newToken = await refreshAccessToken();
      originalConfig.headers.set('Authorization', `Bearer ${newToken}`);
      return api(originalConfig);
    } catch {
      return Promise.reject(error);
    }
  },
);

/** Unwrap `{ success, data }` envelopes or return raw payload. */
export function unwrapData<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in payload) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

export function unwrapList<T>(payload: unknown): {
  items: T[];
  meta?: PaginationMeta;
} {
  if (Array.isArray(payload)) return { items: payload as T[] };
  if (payload && typeof payload === 'object') {
    const p = payload as Record<string, unknown>;
    if (Array.isArray(p.data)) {
      return { items: p.data as T[], meta: p.meta as PaginationMeta | undefined };
    }
    if (Array.isArray(p.items)) {
      return {
        items: p.items as T[],
        meta: p.meta as PaginationMeta | undefined,
      };
    }
  }
  return { items: [] };
}

export function apiErrorMessage(err: unknown, fallback = 'Request failed') {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as
      | { error?: { message?: string }; message?: string }
      | undefined;
    return data?.error?.message || data?.message || err.message || fallback;
  }
  if (err instanceof Error) return err.message;
  return fallback;
}

export async function getList<T>(
  path: string,
  params?: Record<string, unknown>,
): Promise<{ items: T[]; meta?: PaginationMeta }> {
  const { data } = await api.get(path, { params });
  return unwrapList<T>(data);
}

export async function getOne<T>(
  path: string,
  params?: Record<string, unknown>,
): Promise<T> {
  const { data } = await api.get(path, { params });
  return unwrapData<T>(data);
}

export async function postOne<T>(path: string, body?: unknown): Promise<T> {
  const { data } = await api.post(path, body);
  return unwrapData<T>(data);
}

export async function putOne<T>(path: string, body?: unknown): Promise<T> {
  const { data } = await api.put(path, body);
  return unwrapData<T>(data);
}

export async function patchOne<T>(path: string, body?: unknown): Promise<T> {
  const { data } = await api.patch(path, body);
  return unwrapData<T>(data);
}

export async function deleteOne<T = unknown>(path: string): Promise<T> {
  const { data } = await api.delete(path);
  return unwrapData<T>(data);
}

/* ---- Domain helpers ---- */

type CostCenterParams = { costCenter?: string };

export const dashboardApi = {
  summary: async (params?: Record<string, unknown> & CostCenterParams) => {
    const raw = await getOne<DashboardSummaryRaw>('/dashboard/summary', params);
    return normalizeDashboardSummary(raw);
  },
  overdueReviews: (params?: Record<string, unknown> & CostCenterParams) =>
    getOne<OverdueReviewsResult>('/dashboard/overdue-reviews', params),
  kpiDetail: (params: Record<string, unknown> & CostCenterParams) =>
    getOne<DashboardKpiDetail>('/dashboard/kpi-detail', params),
};

export const clientsApi = {
  list: (params?: Record<string, unknown> & CostCenterParams) =>
    getList<Client>('/clients', params),
  create: (body: Partial<Client>) => postOne<Client>('/clients', body),
  update: (id: string, body: Partial<Client>) =>
    patchOne<Client>(`/clients/${id}`, body),
  remove: (id: string) => deleteOne(`/clients/${id}`),
};

export const candidatesApi = {
  list: (params?: Record<string, unknown> & CostCenterParams) =>
    getList<Candidate>('/candidates', params),
  get: (id: string) => getOne<Candidate>(`/candidates/${id}`),
  create: (body: Record<string, unknown>) =>
    postOne<Candidate>('/candidates', body),
  update: (id: string, body: Record<string, unknown>) =>
    patchOne<Candidate>(`/candidates/${id}`, body),
  endPlacement: (
    id: string,
    body?: { contractEndDate?: string; reason?: string },
  ) => postOne<Candidate>(`/candidates/${id}/end-placement`, body ?? {}),
  /** @deprecated Prefer endPlacement — moves to Active + Bench. */
  release: (
    id: string,
    body?: { contractEndDate?: string; releaseReason?: string; reason?: string },
  ) => postOne<Candidate>(`/candidates/${id}/release`, body ?? {}),
  markInactive: (id: string, body?: { reason?: string }) =>
    postOne<Candidate>(`/candidates/${id}/mark-inactive`, body ?? {}),
  reactivate: (id: string, body?: { reason?: string }) =>
    postOne<Candidate>(`/candidates/${id}/reactivate`, body ?? {}),
  remove: (id: string) => deleteOne(`/candidates/${id}`),
  addBenchFeedback: (
    id: string,
    body: {
      kind: 'DELIVERY_MANAGER' | 'ACCOUNT_OWNER';
      feedbackDate: string;
      body: string;
    },
  ) => postOne<Candidate>(`/candidates/${id}/bench-feedback`, body),
  timeline: (id: string) =>
    getList<TimelineEvent>(`/candidates/${id}/timeline`).catch(() => ({
      items: [] as TimelineEvent[],
    })),
};

export const leavesApi = {
  list: (params?: Record<string, unknown> & CostCenterParams) =>
    getList<Leave>('/leaves', params),
  create: (body: Record<string, unknown>) => postOne<Leave>('/leaves', body),
  approve: (id: string) => postOne<Leave>(`/leaves/${id}/approve`),
  reject: (id: string, reason?: string) =>
    postOne<Leave>(`/leaves/${id}/reject`, { rejectionReason: reason }),
  revertStatus: (id: string, body: { status: string; reason?: string }) =>
    postOne<Leave>(`/leaves/${id}/revert-status`, body),
};

export const timesheetsApi = {
  list: (params?: Record<string, unknown> & CostCenterParams) =>
    getList<Timesheet>('/timesheets', params),
  upsert: (body: Record<string, unknown>) =>
    putOne<Timesheet>('/timesheets', body),
  approve: (id: string) => postOne<Timesheet>(`/timesheets/${id}/approve`),
  reject: (id: string, reason?: string) =>
    postOne<Timesheet>(`/timesheets/${id}/reject`, { remarks: reason }),
  revertStatus: (id: string, body: { status: string; reason?: string }) =>
    postOne<Timesheet>(`/timesheets/${id}/revert-status`, body),
};

export const invoicesApi = {
  list: (params?: Record<string, unknown> & CostCenterParams) =>
    getList<Invoice>('/invoices', params),
  get: (id: string) => getOne<Invoice>(`/invoices/${id}`),
  generate: (timesheetId: string) =>
    postOne<Invoice>('/invoices/generate', { timesheetId }),
  approve: (id: string) => postOne<Invoice>(`/invoices/${id}/approve`),
  send: (id: string) => postOne<Invoice>(`/invoices/${id}/send`),
  markPaid: (id: string) => postOne<Invoice>(`/invoices/${id}/mark-paid`),
  reject: (id: string, reason?: string) =>
    postOne<Invoice>(`/invoices/${id}/reject`, {
      rejectionReason: reason,
    }),
  revertStatus: (id: string, body: { status: string; reason?: string }) =>
    postOne<Invoice>(`/invoices/${id}/revert-status`, body),
};

export const financeApi = {
  dashboard: (
    params?: CostCenterParams & { category?: string; status?: string },
  ) => getOne<FinanceDashboard>('/finance/dashboard', params),
  listEmployees: (params?: Record<string, unknown> & CostCenterParams) =>
    getList<FinanceEmployeeRow>('/finance/employees', params),
  getEmployee: (id: string) =>
    getOne<FinanceEmployeeRow>(`/finance/employees/${id}`),
  upsertEmployeeCost: (
    id: string,
    body: {
      monthlySalary?: number;
      operatingCost?: number;
      currency?: string;
      effectiveFrom: string;
      notes?: string | null;
    },
  ) => putOne<FinanceEmployeeRow>(`/finance/employees/${id}/cost`, body),
  listClients: (params?: Record<string, unknown> & CostCenterParams) =>
    getList<FinanceClientRow>('/finance/clients', params),
  getClient: (id: string) =>
    getOne<FinanceClientRow>(`/finance/clients/${id}`),
  upsertClientFinance: (
    id: string,
    body: {
      legalBillingName?: string | null;
      taxes?: number;
      otherExpenses?: number;
      notes?: string | null;
    },
  ) => putOne<FinanceClientRow>(`/finance/clients/${id}/finance`, body),
};

export const deliveryReviewsApi = {
  list: (params?: Record<string, unknown> & CostCenterParams) =>
    getList<DeliveryReview>('/delivery-reviews', params),
  get: (id: string) => getOne<DeliveryReview>(`/delivery-reviews/${id}`),
  upsert: (body: Record<string, unknown>) =>
    putOne<DeliveryReview>('/delivery-reviews', body),
}

export const usersApi = {
  list: (params?: Record<string, unknown>) => getList<UserRow>('/users', params),
  options: () =>
    getOne<Array<{ id: string; fullName: string; email: string }>>(
      '/users/options',
    ),
  create: (body: Record<string, unknown>) => postOne<UserRow>('/users', body),
  update: (id: string, body: Record<string, unknown>) =>
    patchOne<UserRow>(`/users/${id}`, body),
  resetPassword: (id: string, password: string) =>
    postOne<{ success: boolean }>(`/users/${id}/reset-password`, { password }),
  remove: (id: string) => deleteOne(`/users/${id}`),
};

export const lookupsApi = {
  list: (type: string) => getList<LookupValue>(`/lookups/${type}`),
  listTypes: () => getOne<LookupType[]>('/lookups'),
  listAll: async () => {
    const types = await getOne<LookupType[]>('/lookups');
    return (types ?? []).flatMap((t) =>
      (t.values ?? []).map((v) => ({
        ...v,
        type: t.code,
        typeId: t.id,
      })),
    );
  },
  createValue: (body: {
    typeId: string;
    code: string;
    label: string;
    sortOrder?: number;
    isActive?: boolean;
  }) => postOne<LookupValue>('/lookups/values', body),
  updateValue: (
    id: string,
    body: { label?: string; sortOrder?: number; isActive?: boolean },
  ) => patchOne<LookupValue>(`/lookups/values/${id}`, body),
};

export const auditApi = {
  list: (params?: Record<string, unknown>) =>
    getList<AuditLog>('/audit-logs', params).catch(() =>
      getList<AuditLog>('/audit', params),
    ),
};

export const importApi = {
  dryRun: (body: unknown) => postOne<unknown>('/import/dry-run', body),
  commit: (body: unknown) => postOne<unknown>('/import/commit', body),
};

export const searchApi = {
  query: async (q: string, params?: CostCenterParams) => {
    const raw = await getOne<{
      candidates?: Array<{
        id: string;
        publicId?: string;
        fullName: string;
        status?: string;
        client?: { id: string; name: string } | null;
      }>;
      clients?: Array<{
        id: string;
        name: string;
        code?: string | null;
        isActive?: boolean;
      }>;
      items?: SearchHit[];
      results?: SearchHit[];
    }>('/search', { q, costCenter: params?.costCenter });

    if (Array.isArray(raw)) {
      return { items: raw as SearchHit[] };
    }
    if (raw && typeof raw === 'object' && Array.isArray(raw.items)) {
      return { items: raw.items };
    }
    if (raw && typeof raw === 'object' && Array.isArray(raw.results)) {
      return { items: raw.results };
    }

    const candidates = (raw?.candidates ?? []).map(
      (c): SearchHit => ({
        type: 'candidate',
        id: c.id,
        publicId: c.publicId,
        label: c.fullName,
        subtitle: [c.status, c.client?.name].filter(Boolean).join(' · ') || null,
        href: `/employees/${c.publicId || c.id}`,
      }),
    );
    const clients = (raw?.clients ?? []).map(
      (c): SearchHit => ({
        type: 'client',
        id: c.id,
        label: c.name,
        subtitle: c.code ?? null,
        href: '/clients',
      }),
    );

    return { items: [...candidates, ...clients] };
  },
};
