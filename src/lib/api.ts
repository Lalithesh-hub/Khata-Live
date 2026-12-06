export class ApiClientError extends Error {
  code: string;
  status: number;
  extra: Record<string, unknown>;

  constructor(code: string, status: number, extra: Record<string, unknown> = {}) {
    super(code);
    this.code = code;
    this.status = status;
    this.extra = extra;
  }
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'KhataLive');

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  let data: Record<string, unknown> = {};
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = (await res.json()) as Record<string, unknown>;
  }

  if (!res.ok) {
    throw new ApiClientError(
      typeof data.code === 'string' ? data.code : 'ERR_INTERNAL',
      res.status,
      data,
    );
  }

  return data as T;
}
