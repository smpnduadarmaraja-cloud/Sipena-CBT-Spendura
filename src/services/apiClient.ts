import { UserRole } from '../types/sipena';

// Token kept strictly in JS/React memory (never localStorage or sessionStorage)
let activeBearerToken: string | null = null;
let activeRoleHeader: UserRole | null = null;

export function setApiAuthContext(token: string | null, role: UserRole | null) {
  activeBearerToken = token;
  activeRoleHeader = role;
}

export function getApiAuthToken(): string | null {
  return activeBearerToken;
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (activeBearerToken) {
    headers.set('Authorization', `Bearer ${activeBearerToken}`);
  }
  if (activeRoleHeader) {
    headers.set('X-Sipena-Role', activeRoleHeader);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    let message = `Permintaan gagal (${res.status})`;
    if (contentType.includes('application/json')) {
      const errBody = (await res.json()) as { error?: string };
      if (errBody.error) message = errBody.error;
    }
    throw new Error(message);
  }

  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return (await res.text()) as unknown as T;
}
