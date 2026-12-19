import { Platform } from 'react-native';

function normalizeUrl(url?: string | null): string {
  return String(url || '').trim().replace(/\/+$/, '');
}

// EXPO_PUBLIC_API_URL is automatically inlined by Expo / EAS at build time.
// Set it to your deployed HTTPS backend URL (e.g., https://nemo-ai-backend.onrender.com)
// so installed APKs work for every user from anywhere.
const ENV_API_URL = normalizeUrl(process.env.EXPO_PUBLIC_API_URL);

const FALLBACK_DEV_URL = Platform.select({
  web: 'http://localhost:4000',
  android: 'http://10.0.2.2:4000',
  default: 'http://localhost:4000',
}) || 'http://localhost:4000';

const DEFAULT_BASE_URL = ENV_API_URL || FALLBACK_DEV_URL;

let apiBaseUrl = DEFAULT_BASE_URL;
let authToken: string | null = null;

export class ApiError extends Error {
  status?: number;
  isNetworkError: boolean;
  isTimeout: boolean;

  constructor(message: string, opts?: { status?: number; isNetworkError?: boolean; isTimeout?: boolean }) {
    super(message);
    this.name = 'ApiError';
    this.status = opts?.status;
    this.isNetworkError = Boolean(opts?.isNetworkError);
    this.isTimeout = Boolean(opts?.isTimeout);
  }
}

export function isAuthFailureError(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 401 || err.status === 403);
}

export function getEnvApiUrl() {
  return ENV_API_URL;
}

export function getDefaultApiUrl() {
  return DEFAULT_BASE_URL;
}

export function setApiBaseUrl(url: string) {
  const cleaned = normalizeUrl(url);
  apiBaseUrl = cleaned || DEFAULT_BASE_URL;
}

export function getApiBaseUrl() {
  return apiBaseUrl;
}

export function setAuthToken(token: string | null) {
  authToken = token;
}

export async function apiRequest<T = any>(
  path: string,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<T> {
  const { timeoutMs = 45000, ...fetchOpts } = options;
  const headers: Record<string, string> = {
    ...(fetchOpts.headers as Record<string, string> || {}),
  };

  if (!(fetchOpts.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  let res: Response;
  try {
    res = await fetch(`${apiBaseUrl}${path}`, {
      ...fetchOpts,
      headers,
      ...(controller ? { signal: controller.signal } : {}),
    });
  } catch (err: any) {
    const isTimeout = err?.name === 'AbortError';
    throw new ApiError(
      isTimeout
        ? 'Nemo server is taking a moment to wake up. Please try again in a few seconds.'
        : `Unable to reach Nemo server (${apiBaseUrl}). Check your internet connection or wait a moment if the server is waking up.`,
      { isNetworkError: !isTimeout, isTimeout }
    );
  } finally {
    if (timer) clearTimeout(timer);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data?.error || `Request failed (${res.status})`, { status: res.status });
  }
  return data as T;
}

function inferStatementFileMeta(file: { name?: string; mimeType?: string }) {
  const rawName = String(file.name || 'statement').trim() || 'statement';
  const rawMime = String(file.mimeType || '').trim().toLowerCase();
  const lowerName = rawName.toLowerCase();

  let name = rawName;
  let type = rawMime;

  const isPdfExt = lowerName.endsWith('.pdf');
  const isCsvExt = lowerName.endsWith('.csv');
  const isTxtExt = lowerName.endsWith('.txt');

  if (isPdfExt || (!isCsvExt && !isTxtExt && rawMime === 'application/pdf')) {
    if (!isPdfExt) name = `${name}.pdf`;
    // Android often reports missing or application/octet-stream for PDFs
    if (!type || type === 'application/octet-stream' || type === '*/*') {
      type = 'application/pdf';
    }
  } else if (isCsvExt || rawMime === 'text/csv' || rawMime === 'text/comma-separated-values' || rawMime === 'application/csv') {
    if (!isCsvExt) name = `${name}.csv`;
    if (!type || type === 'application/octet-stream' || type === '*/*') {
      type = 'text/csv';
    }
  } else if (!type || type === 'application/octet-stream') {
    type = 'application/pdf';
  }

  return { name, type };
}

export async function uploadStatementFile(file: {
  uri: string;
  name: string;
  mimeType?: string;
  webFile?: File;
}) {
  const { name, type } = inferStatementFileMeta(file);
  const form = new FormData();

  if (Platform.OS === 'web' && file.webFile) {
    form.append('file', file.webFile, name);
  } else if (Platform.OS === 'web') {
    const resp = await fetch(file.uri);
    const blob = await resp.blob();
    form.append('file', new File([blob], name, { type }), name);
  } else {
    // Do NOT set Content-Type header manually so React Native attaches the multipart boundary
    form.append('file', {
      uri: file.uri,
      name,
      type,
    } as any);
  }

  return apiRequest('/api/statements/upload', {
    method: 'POST',
    body: form,
    timeoutMs: 60000,
  });
}
