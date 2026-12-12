export class RequestError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message);
  }
}

export async function api<T>(path: string, token?: string | null, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = body.error as { code?: string; message?: string } | undefined;
    throw new RequestError(response.status, error?.code ?? 'REQUEST_FAILED', error?.message ?? 'Please try again.');
  }
  return body as T;
}
