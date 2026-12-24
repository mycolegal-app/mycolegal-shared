/**
 * #1191 (Lourdes, Archivo, 23-dic-2026) — «se me cierra la sesión a menudo mientras trabajo».
 *
 * Dos fallos que juntos echaban al usuario al login con la sesión viva:
 *  1. El guardián de `fetch` (use-auth-fetch-guard) mandaba al login ante CUALQUIER 401 de `/api/…`, sin intentar
 *     renovar. El JWT de acceso caduca antes que la inactividad (Micó: 45 min) y el refresco silencioso solo corre
 *     con actividad; al volver tras un rato, el primer clic dispara a la vez el refresco y la petición de datos, y si
 *     la petición llega antes con el JWT viejo → 401 → login.
 *  2. El refresh token ROTA y auth solo acepta el primero de dos refrescos simultáneos con la misma cookie (el otro
 *     recibe 401). Con el refresco silencioso, el de «Continuar» y otra pestaña, dos refrescos a la vez eran normales.
 *
 * Aquí: UN solo refresco en vuelo por pestaña (lo comparten el guardián y el AppShell), y una función para decidir si
 * reintentar la petición tras el refresco. Si el refresco «pierde» (401) porque otro acaba de rotar la cookie, la
 * cookie nueva ya está puesta y el reintento funciona; por eso se reintenta aunque el refresco falle.
 */

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

const CLAVE = '__mycolegalRefrescoSesion';

type Global = typeof globalThis & { [CLAVE]?: Promise<boolean> | null };

/**
 * Pide `POST /api/auth/refresh` una sola vez aunque lo llamen varios a la vez: los que llegan mientras hay uno en
 * vuelo reciben la misma promesa. `true` si el refresco respondió 2xx. Nunca lanza.
 * El estado vive en `globalThis` para que lo compartan copias distintas del paquete en el mismo bundle.
 */
export function refrescarSesion(fetchFn: Fetch = (i, o) => fetch(i, o)): Promise<boolean> {
  const g = globalThis as Global;
  const enVuelo = g[CLAVE];
  if (enVuelo) return enVuelo;
  const p = fetchFn('/api/auth/refresh', { method: 'POST', credentials: 'same-origin' })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      g[CLAVE] = null;
    });
  g[CLAVE] = p;
  return p;
}

/** Solo para tests. */
export function _reiniciarRefrescoSesion(): void {
  (globalThis as Global)[CLAVE] = null;
}

/**
 * ¿Se puede repetir la petición? Un cuerpo de tipo stream ya se ha consumido; el resto (string, FormData, Blob,
 * URLSearchParams, ArrayBuffer, sin cuerpo) se puede volver a enviar. Una `Request` se clona ANTES del primer envío.
 */
export function cuerpoReenviable(init?: RequestInit): boolean {
  const b = init?.body;
  if (b == null) return true;
  return !(typeof ReadableStream !== 'undefined' && b instanceof ReadableStream);
}
