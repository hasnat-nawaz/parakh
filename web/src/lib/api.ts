// Small fetch wrapper for the Parakh API. Admin login is kept in localStorage (try/catch:
// some browsers block storage in private mode; then we keep it in memory for this tab).
const KEY = 'parakh_admin_auth';
let memoryAuth: string | null = null;

export function getAuth(): string | null {
  try {
    return localStorage.getItem(KEY) ?? memoryAuth;
  } catch {
    return memoryAuth;
  }
}

export function setAuth(username: string, password: string) {
  const token = btoa(unescape(encodeURIComponent(`${username}:${password}`)));
  memoryAuth = token;
  try {
    localStorage.setItem(KEY, token);
  } catch {
    /* memory only */
  }
}

export function clearAuth() {
  memoryAuth = null;
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

interface Opts {
  method?: string;
  body?: unknown;
  admin?: boolean;
  timeoutMs?: number;
}

async function request(path: string, opts: Opts): Promise<Response> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const auth = getAuth();
  if (opts.admin && auth) headers['x-admin-auth'] = auth;
  let res: Response;
  try {
    res = await fetch(path, {
      method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: AbortSignal.timeout(opts.timeoutMs ?? 30_000),
    });
  } catch (err) {
    const name = (err as Error)?.name;
    throw new ApiError(0, name === 'TimeoutError' ? 'Server took too long. Try again.' : 'No internet connection or server is down.');
  }
  if (!res.ok) {
    if (res.status === 401 && opts.admin) {
      clearAuth();
      if (!location.pathname.startsWith('/admin/login')) location.href = '/admin/login?next=' + encodeURIComponent(location.pathname);
    }
    const data = await res.json().catch(() => null) as { error?: string } | null;
    const msg = data?.error ?? `Request failed (${res.status})`;
    throw new ApiError(res.status, msg);
  }
  return res;
}

export async function api<T>(path: string, opts: Opts = {}): Promise<T> {
  const res = await request(path, opts);
  return res.json().catch(() => null) as Promise<T>;
}

export async function downloadProbe(): Promise<Blob> {
  const res = await request('/api/admin/download-probe', { admin: true });
  return res.blob();
}

/** Upload a prepared JPEG straight to S3 with the presigned URL. */
export async function putToS3(url: string, blob: Blob): Promise<void> {
  let res: Response;
  try {
    res = await fetch(url, { method: 'PUT', headers: { 'content-type': 'image/jpeg' }, body: blob, signal: AbortSignal.timeout(60_000) });
  } catch {
    throw new Error('Upload failed (network or S3 CORS). Check internet, then the S3 CORS settings in the setup guide.');
  }
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    const code = t.match(/<Code>([^<]+)<\/Code>/)?.[1];
    throw new Error(`S3 upload failed (${res.status}${code ? ' ' + code : ''}).`);
  }
}
