import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useAuthFetchGuard } from './use-auth-fetch-guard';
import { _reiniciarRefrescoSesion } from '../lib/refresco-sesion';

// #1191 — ante un 401 se renueva la sesión y se repite UNA vez antes de mandar al login.
const r = (status: number) => new Response(status === 200 ? '{}' : null, { status });
let original: typeof window.fetch;
let loc: { pathname: string; search: string; origin: string; href: string };

beforeEach(() => {
  original = window.fetch;
  loc = { pathname: '/expedientes', search: '?q=1', origin: window.location.origin, href: '' };
  Object.defineProperty(window, 'location', { configurable: true, value: loc });
});
afterEach(() => {
  window.fetch = original;
  _reiniciarRefrescoSesion();
});

function instalar(responder: (url: string) => Response) {
  const llamadas: string[] = [];
  window.fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    llamadas.push(url);
    return responder(url);
  }) as typeof window.fetch;
  renderHook(() => useAuthFetchGuard('/login'));
  return llamadas;
}

describe('useAuthFetchGuard (#1191)', () => {
  it('401 → refresco OK → repite y devuelve 200, sin ir al login', async () => {
    let n = 0;
    const llamadas = instalar((url) => (url.includes('/api/auth/refresh') ? r(200) : n++ === 0 ? r(401) : r(200)));
    const res = await window.fetch('/api/datos');
    expect(res.status).toBe(200);
    expect(llamadas).toEqual(['/api/datos', '/api/auth/refresh', '/api/datos']);
    expect(loc.href).toBe('');
  });

  it('refresco que pierde la carrera (401) pero la repetición entra → sin login', async () => {
    let n = 0;
    instalar((url) => (url.includes('/api/auth/refresh') ? r(401) : n++ === 0 ? r(401) : r(200)));
    expect((await window.fetch('/api/datos')).status).toBe(200);
    expect(loc.href).toBe('');
  });

  it('sesión muerta: la repetición vuelve a dar 401 → login con returnTo', async () => {
    instalar(() => r(401));
    expect((await window.fetch('/api/datos')).status).toBe(401);
    expect(loc.href).toBe('/login?returnTo=' + encodeURIComponent('/expedientes?q=1'));
  });

  it('dos peticiones 401 a la vez → un solo refresco', async () => {
    const vistas = new Map<string, number>();
    const llamadas = instalar((url) => {
      if (url.includes('/api/auth/refresh')) return r(200);
      const k = (vistas.get(url) ?? 0) + 1;
      vistas.set(url, k);
      return k === 1 ? r(401) : r(200);
    });
    const [a, b] = await Promise.all([window.fetch('/api/a'), window.fetch('/api/b')]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(llamadas.filter((u) => u.includes('/api/auth/refresh'))).toHaveLength(1);
  });

  it('las rutas excluidas no se tocan (credits/balance 401 no refresca ni va al login)', async () => {
    const llamadas = instalar(() => r(401));
    expect((await window.fetch('/api/credits/balance')).status).toBe(401);
    expect(llamadas).toEqual(['/api/credits/balance']);
    expect(loc.href).toBe('');
  });
});
