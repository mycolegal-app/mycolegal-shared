// Visibilidad de las carpetas de cada app en la Unidad de Red (Carles, 1-dic-2026; Can Marcet pág. 30).
//
// «Tener acceso a una app» = que el administrador de la organización se la haya CONCEDIDO al usuario (fila en
// `user_app_permissions` de auth). La Unidad enseña desde cualquier app las carpetas gestionadas por todas las apps
// de la org; con esto, la carpeta de la app X (p. ej. los expedientes de Notaría) sólo la ve quien tiene X concedida.
// El administrador de la org y el superadmin lo ven todo: son quienes conceden.
//
// Fallo de auth ⇒ sin apps (se cierra): sólo se ven las carpetas que no son de ninguna app (Compartido, Mi espacio).
import { cookies } from 'next/headers';
import { AUTH_INTERNAL_URL, JWT_COOKIE_NAME } from '../config';

const TTL_MS = 60_000;

// `managedBy` no siempre es el slug de una app: Tramitación guarda sus carpetas por área (copias, actas,
// cancelaciones). Quien tiene la app concedida ve también las carpetas de sus áreas.
const AREAS_DE_APP: Record<string, readonly string[]> = {
  tramitacion: ['copias', 'actas', 'cancelaciones'],
};

/** Las apps concedidas más las áreas de `managedBy` que gestiona cada una. */
export function conAreas(apps: Iterable<string>): ReadonlySet<string> {
  const r = new Set<string>();
  for (const a of apps) {
    r.add(a);
    for (const area of AREAS_DE_APP[a] ?? []) r.add(area);
  }
  return r;
}
const cache = new Map<string, { apps: ReadonlySet<string> | null; expira: number }>();

/** Rol del JWT sin verificar la firma: el token ya lo ha verificado el wrapper de permisos de la app. */
function rolDelToken(token: string): string | null {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'));
    return typeof payload?.role === 'string' ? payload.role : null;
  } catch {
    return null;
  }
}

/**
 * Apps concedidas al usuario de la sesión, o `null` si no hay que filtrar (administrador de la org o superadmin, o
 * sin cookie: llamadas internas, que ya vienen acotadas por quien llama).
 */
export async function appsConcedidas(): Promise<ReadonlySet<string> | null> {
  let token: string | undefined;
  try {
    token = (await cookies()).get(JWT_COOKIE_NAME)?.value;
  } catch {
    return null;
  }
  if (!token) return null;
  const rol = rolDelToken(token);
  if (rol === 'org_admin' || rol === 'superadmin') return null;
  const ahora = Date.now();
  const c = cache.get(token);
  if (c && c.expira > ahora) return c.apps;
  let apps: ReadonlySet<string> = new Set();
  try {
    const r = await fetch(`${AUTH_INTERNAL_URL}/auth/me/permissions`, { headers: { Authorization: `Bearer ${token}` } });
    if (r.ok) {
      const j = (await r.json()) as { data?: { appSlug?: string; app?: { slug?: string } }[] };
      apps = conAreas((j.data ?? []).map((p) => p.appSlug ?? p.app?.slug).filter((s): s is string => !!s));
    } else {
      console.warn('[unidad] /auth/me/permissions', r.status);
    }
  } catch (e) {
    console.warn('[unidad] /auth/me/permissions', e instanceof Error ? e.message : e);
  }
  for (const [k, v] of cache) if (v.expira <= ahora) cache.delete(k);
  cache.set(token, { apps, expira: ahora + TTL_MS });
  return apps;
}
