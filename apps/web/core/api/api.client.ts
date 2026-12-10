import axios from 'axios';
import { usePosStore } from '@/core/store/pos.store';

// The session lives in an httpOnly cookie set by the API; the tenant is never sent from the client.
export const apiClient = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

const LOGIN_ENDPOINTS = ['/api/tenants/login', '/api/profiles/pin-login'];

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const url: string = error?.config?.url ?? '';
    if (typeof window !== 'undefined' && status === 401 && !LOGIN_ENDPOINTS.includes(url)) {
      const store = usePosStore.getState();
      const message: string = error.response?.data?.error ?? '';
      // Business session gone: forget the tenant. Only the operator is missing: back to the PIN screen.
      if (message === 'Authentication required') store.disconnectTenant();
      else store.logout();
      if (window.location.pathname !== '/login') window.location.assign('/login');
    }
    return Promise.reject(error);
  },
);
