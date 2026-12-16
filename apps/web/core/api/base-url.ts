/**
 * Resolves the API origin for browser requests.
 * - Unset in local dev -> defaults to "http://localhost:4000".
 * - Empty string "" in Coolify / sslip.io -> same-origin relative paths ("/api/...").
 * - Explicit URL -> strips trailing slashes so `${API_BASE_URL}/api/...` never produces "//api/...".
 */
export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/+$/, '');
