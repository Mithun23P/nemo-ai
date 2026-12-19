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

function isFormDataBody(body: any): boolean {
  if (!body) return false;
  if (typeof FormData !== 'undefined' && body instanceof FormData) return true;
  // React Native Hermes FormData polyfill check
  return typeof body === 'object' && Array.isArray(body._parts);
}

export async function apiRequest<T = any>(
  path: string,
  options: RequestInit & { timeoutMs?: number; isFormData?: boolean } = {}
): Promise<T> {
  const { timeoutMs = 45000, isFormData = false, ...fetchOpts } = options;
  const headers: Record<string, string> = {
    ...(fetchOpts.headers as Record<string, string> || {}),
  };

  if (!isFormData && !isFormDataBody(fetchOpts.body)) {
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
  const isImgExt = /\.(png|jpe?g|webp)$/i.test(lowerName);

  if (isImgExt || rawMime.startsWith('image/')) {
    if (!isImgExt) {
      const ext = rawMime.includes('png') ? '.png' : rawMime.includes('webp') ? '.webp' : '.jpg';
      name = `${name}${ext}`;
    }
    if (!type || type === 'application/octet-stream' || type === '*/*') {
      type = lowerName.endsWith('.png') ? 'image/png' : lowerName.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
    }
  } else if (isPdfExt || (!isCsvExt && !isTxtExt && rawMime === 'application/pdf')) {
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

async function readUriAsBase64(uri: string): Promise<string> {
  const resp = await fetch(uri);
  const blob = await resp.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx >= 0) {
        resolve(result.slice(commaIdx + 1));
      } else if (result) {
        resolve(result);
      } else {
        reject(new Error('Could not read file contents.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(blob);
  });
}

function uploadViaXhr(form: FormData, timeoutMs = 60000): Promise<any> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${apiBaseUrl}/api/statements/upload`);
    xhr.timeout = timeoutMs;
    if (authToken) xhr.setRequestHeader('Authorization', `Bearer ${authToken}`);
    xhr.onload = () => {
      let data: any = {};
      try {
        data = JSON.parse(xhr.responseText || '{}');
      } catch {
        data = {};
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data);
      } else {
        reject(new ApiError(data?.error || `Upload failed (${xhr.status})`, { status: xhr.status }));
      }
    };
    xhr.onerror = () => {
      reject(new ApiError(`Unable to reach Nemo server (${apiBaseUrl}).`, { isNetworkError: true }));
    };
    xhr.ontimeout = () => {
      reject(new ApiError('Upload timed out. Please try again.', { isTimeout: true }));
    };
    xhr.send(form);
  });
}

export async function uploadStatementFile(file: {
  uri: string;
  name: string;
  mimeType?: string;
  webFile?: File;
}) {
  const { name, type } = inferStatementFileMeta(file);

  // Web: multipart FormData using the actual File object
  if (Platform.OS === 'web' && file.webFile) {
    const form = new FormData();
    form.append('file', file.webFile, name);
    return apiRequest('/api/statements/upload', {
      method: 'POST',
      body: form,
      isFormData: true,
      timeoutMs: 90000,
    });
  }

  // Native (Android / iOS): try reliable base64 JSON upload first so OkHttp/Hermes
  // multipart boundary bugs can never cause "No file received"
  try {
    const base64 = await readUriAsBase64(file.uri);
    if (base64 && base64.length > 0) {
      return await apiRequest('/api/statements/upload', {
        method: 'POST',
        body: JSON.stringify({ filename: name, mimeType: type, base64 }),
        timeoutMs: 90000,
      });
    }
  } catch (err: any) {
    // Only rethrow real validation/auth errors; fall back to multipart XHR on older servers or read glitches.
    if (err instanceof ApiError && (err.status === 422 || err.status === 401 || err.status === 403)) {
      throw err;
    }
  }

  // Fallback: XMLHttpRequest multipart FormData (no manual Content-Type header)
  const form = new FormData();
  form.append('file', {
    uri: file.uri,
    name,
    type,
  } as any);
  return uploadViaXhr(form, 90000);
}
