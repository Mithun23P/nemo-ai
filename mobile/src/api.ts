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
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> || {}),
  };

  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  let res: Response;
  try {
    res = await fetch(`${apiBaseUrl}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new Error(
      `Unable to reach Nemo server (${apiBaseUrl}). Check your internet connection or wait a moment if the server is waking up.`
    );
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function uploadStatementFile(file: {
  uri: string;
  name: string;
  mimeType?: string;
  webFile?: File;
}) {
  const form = new FormData();
  if (Platform.OS === 'web' && file.webFile) {
    form.append('file', file.webFile, file.name);
  } else if (Platform.OS === 'web') {
    const resp = await fetch(file.uri);
    const blob = await resp.blob();
    form.append('file', blob, file.name);
  } else {
    form.append('file', {
      uri: file.uri,
      name: file.name,
      type: file.mimeType || 'application/pdf',
    } as any);
  }

  return apiRequest('/api/statements/upload', {
    method: 'POST',
    body: form,
  });
}
