import { describe, it, expect } from 'vitest';
import { concederTrasAlta } from './usuarios-routes';
import type { FetchFromAuthFn } from './types';

/**
 * 17-dic — Peticiones › Mi gestoría › Usuarios: el rol elegido al invitar se
 * aplica en auth con un PUT; si auth lo rechaza, la ruta NO debe contestar 200.
 */
function authFalso(status: number, data: unknown = {}) {
  const llamadas: Array<{ path: string; body: unknown }> = [];
  const fetchFromAuth: FetchFromAuthFn = async (path, _token, options) => {
    llamadas.push({ path, body: options?.body });
    return { status, data };
  };
  return { fetchFromAuth, llamadas };
}

const args = (appRole: string) => ({
  orgId: 'org-gestoria-prueba',
  authUserId: 'user-invitado-prueba',
  token: 't',
  appRole,
  apps: [],
});

describe('concederTrasAlta (panel de una app)', () => {
  for (const rol of ['GESTOR', 'USUARIO_EXTERNO', 'AYUDANTE_GESTOR']) {
    it(`pide a auth exactamente el rol ${rol} en peticiones`, async () => {
      const { fetchFromAuth, llamadas } = authFalso(200);
      const r = await concederTrasAlta({ appSlug: 'peticiones', fetchFromAuth }, args(rol));
      expect(r).toEqual({ ok: true });
      expect(llamadas).toEqual([
        {
          path: '/orgs/org-gestoria-prueba/users/user-invitado-prueba/permissions/peticiones',
          body: { appRoleKey: rol },
        },
      ]);
    });
  }

  it('si auth rechaza el rol (403), devuelve el fallo con el status de auth', async () => {
    const { fetchFromAuth } = authFalso(403, { error: 'Insufficient permissions' });
    const r = await concederTrasAlta({ appSlug: 'peticiones', fetchFromAuth }, args('GESTOR'));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.status).toBe(403);
      expect(r.message).toContain('GESTOR');
      expect(r.message).toContain('Insufficient permissions');
    }
  });

  it('un 5xx de auth se devuelve como 502', async () => {
    const { fetchFromAuth } = authFalso(500);
    const r = await concederTrasAlta({ appSlug: 'peticiones', fetchFromAuth }, args('USUARIO_EXTERNO'));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.status).toBe(502);
  });
});
