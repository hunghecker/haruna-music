import { throwIfAborted } from './abort';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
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

// Native JSON requests avoid hosting OPTIONS/CORS restrictions; audio still streams directly.
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const url = apiUrl(path);
  if (!Capacitor.isNativePlatform()) return fetch(url, init);
  throwIfAborted(init.signal);
  const headers = Object.fromEntries(new Headers(init.headers).entries());
  const response = await CapacitorHttp.request({
    url, method: init.method || 'GET', headers,
    data: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    responseType: 'json', connectTimeout: 15000, readTimeout: 30000,
  });
  throwIfAborted(init.signal);
  return new Response(JSON.stringify(response.data), {
    status: response.status, headers: { 'Content-Type': 'application/json' },
  });
}
