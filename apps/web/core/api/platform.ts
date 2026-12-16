import axios from 'axios';
import { API_BASE_URL } from '@/core/api/base-url';
import type {
  CreatePlatformAdminProfileInput,
  CreatePlatformTenantInput,
  PlatformLoginInput,
  UpdatePlatformProfileInput,
  UpdatePlatformTenantInput,
  SubscriptionStatus,
  TenantPlan,
} from '@tano/shared';

/**
 * Client for the Tano platform (superadmin) API. Kept apart from `apiClient` on purpose:
 * its 401 handling must never touch the POS store nor send the user to the POS /login.
 */
export const platformClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

export const PLATFORM_LOGIN_PATH = '/platform/login';
const LOGIN_ENDPOINT = '/api/platform/auth/login';

platformClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const url: string = error?.config?.url ?? '';
    if (
      typeof window !== 'undefined' &&
      status === 401 &&
      url !== LOGIN_ENDPOINT &&
      window.location.pathname !== PLATFORM_LOGIN_PATH
    ) {
      window.location.assign(PLATFORM_LOGIN_PATH);
    }
    return Promise.reject(error);
  },
);

export interface PlatformAdmin {
  id: number;
  name: string;
  email: string;
}

export interface PlatformTenantRow {
  id: number;
  businessName: string;
  email: string;
  slug: string;
  plan: TenantPlan;
  subscriptionStatus: SubscriptionStatus;
  maxCashRegisters: number;
  /** YYYY-MM-DD; informational, an expired date does not block the bar. */
  subscriptionEndsAt: string | null;
  createdAt: string;
  profilesCount: number;
}

export interface PlatformProfile {
  id: number;
  name: string;
  role: string;
  roleId: number;
  isActive: boolean;
}

export interface PlatformProfileRow extends PlatformProfile {
  locked: boolean;
  failedPinAttempts: number;
}

export interface PlatformTenantDetail {
  tenant: {
    id: number;
    businessName: string;
    email: string;
    slug: string;
    whatsappNumber: string | null;
    plan: TenantPlan;
    subscriptionStatus: SubscriptionStatus;
    maxCashRegisters: number;
    subscriptionStartsAt: string | null;
    subscriptionEndsAt: string | null;
    internalNotes: string | null;
    createdAt: string;
    cashRegistersCount: number;
    /** Profiles with the Administrador role, active or not. */
    adminCount: number;
    /** How many administrators the plan allows. */
    maxAdmins: number;
  };
  roles: Array<{ id: number; name: string; isSystem: boolean }>;
  profiles: PlatformProfileRow[];
}

interface Envelope<T> {
  data: T;
}

export async function platformLogin(input: PlatformLoginInput): Promise<PlatformAdmin> {
  const res = await platformClient.post<Envelope<PlatformAdmin>>(LOGIN_ENDPOINT, input);
  return res.data.data;
}

export async function platformLogout(): Promise<void> {
  await platformClient.post('/api/platform/auth/logout');
}

export async function fetchPlatformMe(): Promise<PlatformAdmin> {
  const res = await platformClient.get<Envelope<PlatformAdmin>>('/api/platform/auth/me');
  return res.data.data;
}

export async function fetchPlatformTenants(): Promise<PlatformTenantRow[]> {
  const res = await platformClient.get<Envelope<PlatformTenantRow[]>>('/api/platform/tenants');
  return res.data.data;
}

export async function createPlatformTenant(
  input: CreatePlatformTenantInput,
): Promise<{ tenant: { id: number; businessName: string; slug: string }; admin: PlatformProfile }> {
  const res = await platformClient.post<
    Envelope<{ tenant: { id: number; businessName: string; slug: string }; admin: PlatformProfile }>
  >('/api/platform/tenants', input);
  return res.data.data;
}

export async function fetchPlatformTenant(id: number): Promise<PlatformTenantDetail> {
  const res = await platformClient.get<Envelope<PlatformTenantDetail>>(`/api/platform/tenants/${id}`);
  return res.data.data;
}

export async function createPlatformTenantAdmin(
  tenantId: number,
  input: CreatePlatformAdminProfileInput,
): Promise<PlatformProfile> {
  const res = await platformClient.post<Envelope<PlatformProfile>>(
    `/api/platform/tenants/${tenantId}/admins`,
    input,
  );
  return res.data.data;
}

export async function resetPlatformProfilePin(tenantId: number, profileId: number, pin: string): Promise<void> {
  await platformClient.post(`/api/platform/tenants/${tenantId}/profiles/${profileId}/reset-pin`, { pin });
}

/** API error text (`{ error }`) and field details (`{ details }`) from a failed platform call. */
export function platformErrorInfo(err: unknown): {
  status?: number;
  code?: string;
  message?: string;
  details?: Record<string, string[] | undefined>;
} {
  const res = (
    err as { response?: { status?: number; data?: { error?: string; code?: string; details?: Record<string, string[]> } } }
  )?.response;
  return { status: res?.status, code: res?.data?.code, message: res?.data?.error, details: res?.data?.details };
}

export async function updatePlatformTenant(id: number, input: UpdatePlatformTenantInput): Promise<PlatformTenantDetail> {
  const res = await platformClient.patch<Envelope<PlatformTenantDetail>>(`/api/platform/tenants/${id}`, input);
  return res.data.data;
}

export async function updatePlatformProfile(
  tenantId: number,
  profileId: number,
  input: UpdatePlatformProfileInput,
): Promise<PlatformProfile> {
  const res = await platformClient.patch<Envelope<PlatformProfile>>(
    `/api/platform/tenants/${tenantId}/profiles/${profileId}`,
    input,
  );
  return res.data.data;
}
