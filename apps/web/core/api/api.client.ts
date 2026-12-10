import axios from 'axios';
import { usePosStore } from '@/core/store/pos.store';

export const apiClient = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const tenantId = usePosStore.getState().tenant?.id;
    if (tenantId) {
      config.headers['x-tenant-id'] = String(tenantId);
    }
  }
  return config;
});
