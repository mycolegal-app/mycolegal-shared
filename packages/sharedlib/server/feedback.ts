// `POST /api/feedback` de cada app: valoración 1–5★ (+ comentario) de <FeedbackStars> del
// paquete ui. Extraído de mycolegal-consultor/src/app/api/feedback/route.ts el 28-nov-2026
// (piloto de notarios: la necesitan Notaría, Pólizas, LegiFirma, Archivo y Redactor).
//
// Proxy fino a platform `POST /internal/feedback` (tabla única, panel /feedback de Admin).
// Lo único que hace de verdad es poner `orgId` y `userId` DESDE LA SESIÓN: si vinieran en
// el cuerpo, cualquiera podría firmar una valoración con el nombre de otro.
//
// Sin permiso propio: valorar es de cualquiera que esté dentro. Un `feedback:write`
// obligaría a sincronizar el catálogo central de permisos y, mientras tanto, daría 403 a
// todo el mundo (lo que pasó con las plantillas de documento, #622).
//
// Uso (una línea por app):
//   // src/app/api/feedback/route.ts
//   import { feedbackPost } from '@mycolegal-app/sharedlib/server/feedback';
//   export const POST = feedbackPost({
//     platformUrl: PLATFORM_INTERNAL_URL, serviceKey: APPS_REGISTER_SECRET, app: 'notaria',
//     sesion: async () => { const a = await getAuthContext(); return { orgId: a.orgId, userId: a.authUserId }; },
//   });
//
// Solo server-side.

export interface FeedbackPostOpts {
  /** URL interna de platform. */
  platformUrl: string;
  /** X-Service-Key (APPS_REGISTER_SECRET). */
  serviceKey: string | undefined;
  /** Slug de la app que valora (columna `app`). */
  app: string;
  /** Sesión del usuario; lanza (o devuelve null) si no hay. */
  sesion: () => Promise<{ orgId: string; userId: string } | null>;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
const error = (status: number, code: string, message: string) => json(status, { error: { code, message } });

export function feedbackPost(opts: FeedbackPostOpts): (req: Request) => Promise<Response> {
  return async (req: Request) => {
    let quien: { orgId: string; userId: string } | null = null;
    try {
      quien = await opts.sesion();
    } catch {
      quien = null;
    }
    if (!quien?.orgId || !quien?.userId) return error(401, 'UNAUTHORIZED', 'Autenticación requerida');
    if (!opts.serviceKey) return error(500, 'INTERNAL_ERROR', 'Feedback no configurado');

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') return error(422, 'VALIDATION_ERROR', 'Cuerpo inválido');

    const rating = body.rating;
    if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      return error(422, 'VALIDATION_ERROR', 'rating debe ser un entero de 1 a 5');
    }
    const tipo = typeof body.tipo === 'string' ? body.tipo.trim().slice(0, 60) : '';
    if (!tipo) return error(422, 'VALIDATION_ERROR', 'Falta el tipo de lo que se valora');

    const comentario =
      typeof body.comentario === 'string' && body.comentario.trim() ? body.comentario.trim().slice(0, 4000) : null;
    const contexto =
      body.contexto && typeof body.contexto === 'object' && !Array.isArray(body.contexto) ? body.contexto : null;

    const res = await fetch(`${opts.platformUrl.replace(/\/$/, '')}/internal/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Service-Key': opts.serviceKey },
      body: JSON.stringify({
        orgId: quien.orgId,
        userId: quien.userId,
        app: opts.app,
        tipo,
        entidadId: typeof body.entidadId === 'string' ? body.entidadId.slice(0, 191) : null,
        rating,
        comentario,
        contexto,
      }),
    }).catch(() => null);

    if (!res || !res.ok) return error(502, 'INTERNAL_ERROR', 'No se pudo guardar la valoración');
    const out = (await res.json().catch(() => null)) as { data?: unknown } | null;
    return json(200, { data: out?.data ?? { ok: true } });
  };
}
