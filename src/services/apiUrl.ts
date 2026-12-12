import { throwIfAborted } from './abort';
import { Capacitor, CapacitorHttp, type HttpOptions, type HttpResponse } from '@capacitor/core';
// Web/Electron use their local API; native mobile bundles call the hosted API.
const configured = import.meta.env.VITE_MOBILE_API_ORIGIN || 'https://qhung.id.vn';
const mobileOrigin = import.meta.env.MODE === 'mobile' ? new URL(configured).origin : '';
if (mobileOrigin && !mobileOrigin.startsWith('https://')) throw new Error('Mobile API requires HTTPS');

export function apiUrl(path: string): string {
  if (!path.startsWith('/api/')) throw new Error('Expected an API path');
  return mobileOrigin + path;
}

export function isAudioStream(url: string): boolean {
  const parsed = new URL(url, location.origin);
  return parsed.origin === (mobileOrigin || location.origin) && parsed.pathname === '/api/stream.php';
}

// Cancellation stops waiting for native HTTP. The socket itself has separate time limits.
export async function nativeJson(options: HttpOptions, signal?: AbortSignal | null): Promise<HttpResponse> {
  throwIfAborted(signal);
  const request = CapacitorHttp.request({ responseType: 'json', connectTimeout: 4000, readTimeout: 6000, ...options });
  if (!signal) return request;
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason ?? new DOMException('Request aborted', 'AbortError'));
    signal.addEventListener('abort', abort, { once: true });
    request.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

const catalogEndpoints = ['browse', 'search', 'next', 'music/get_search_suggestions'];

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const url = apiUrl(path);
  if (!Capacitor.isNativePlatform()) return fetch(url, init);
  const headers = Object.fromEntries(new Headers(init.headers).entries());
  const data = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
  const catalog = mobileOrigin && path === '/api/innertube.php' && init.method === 'POST'
    && catalogEndpoints.includes(data?.endpoint);
  let response: HttpResponse;
  try {
    response = await nativeJson({
      url, method: init.method || 'GET', headers, data,
      ...(catalog ? {} : { connectTimeout: 15000, readTimeout: 30000 }),
    }, init.signal);
    if (catalog && (response.status >= 500 || response.status === 408 || response.status === 404
      || (response.status === 200 && (!response.data || typeof response.data !== 'object' || response.data.error)))) {
      throw new Error('Catalog unavailable');
    }
  } catch (error) {
    throwIfAborted(init.signal);
    if (!catalog || navigator.onLine === false) throw error;
    const client = { clientName: 'WEB_REMIX', clientVersion: '1.20250101.01.00', hl: data.hl || 'vi', gl: data.gl || 'VN' };
    response = await nativeJson({
      url: `https://music.youtube.com/youtubei/v1/${data.endpoint}?prettyPrint=false`,
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      data: { ...data.body, context: { client } },
    }, init.signal);
  }
  throwIfAborted(init.signal);
  return new Response(JSON.stringify(response.data), {
    status: response.status, headers: { 'Content-Type': 'application/json' },
  });
}
