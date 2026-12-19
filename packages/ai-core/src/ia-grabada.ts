// RESPUESTAS DE IA GRABADAS para los e2e, compartidas por la flota (14-dic-2026; Carles: «debería estar en ai-core»).
// Es la lógica que Redactor validó en TEST (redactor 833ad49) sin nada propio de ninguna app. Plan:
// mycolegal-shared/PLAN_TECNICO_IA_GRABADA_COMPARTIDA.md.
//
// LA REGLA (Carles, 14-dic). En un entorno CON ALMACÉN (`IA_GRABADA_DIR` en LOCAL, una carpeta; `IA_GRABADA_GCS` en
// TEST, un prefijo dentro de `GCS_BUCKET` o `gs://bucket/prefijo`), cuando la petición es de un usuario de los e2e:
//   - sin `x-e2e-con-ia: 1` → la grabada; si no la hay, Gemini, se graba y se escribe `[ia-grabada] grabada nueva`;
//   - con la cabecera (run-e2e.sh --con-ia) → Gemini en todo y se regraba.
// PROD no tiene almacén ⇒ INERTE POR CONSTRUCCIÓN: no hay contexto, no se lee ni se escribe nada y no hay log.
// `x-ia-grabada: no` salta la grabación en una petición concreta (runners de validación lanzados a mano).
//
// Cómo se engancha: la app llama a `crearIaGrabada({ leerContexto })` y a `.instalar()` al arrancar; desde ahí
// `vertexRequest` (sharedlib) consulta el interceptor en cada POST grabable. Lo que el transporte no ve (streaming,
// cachés de contexto) pregunta a `modoIaGrabada()` de sharedlib/vertex.
//
// LECCIÓN de Redactor (fuga del 14-dic, ~265 de ~323 llamadas sin grabar): NO usar `AsyncLocalStorage.enterWith`
// dentro de funciones async, porque no llega a quien la espera. El contexto se lee de la petición en curso y, en las
// llamadas de la app a sí misma, se propaga por cabecera (`cabecerasIa`).
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { registrarInterceptorIa, type InterceptorIa, type ModoIa } from '@mycolegal-app/sharedlib/vertex';

export type { ModoIa };

/** La señal del pase con IA real (`run-e2e.sh --con-ia` → `E2E_CON_IA=1` → extraHTTPHeaders). */
export const CABECERA_CON_IA = 'x-e2e-con-ia';
/** Que la petición es de un usuario de los e2e, en las llamadas de una app a sí misma (trabajos de fondo). */
export const CABECERA_E2E = 'x-e2e-usuario';
/** `x-ia-grabada: no`: esta petición va a Gemini sin leer ni grabar. */
export const CABECERA_SALTAR = 'x-ia-grabada';
/**
 * `x-ia-grabada-fecha: 1`: la marca de los specs cuya respuesta depende del DÍA («esta semana», «el mes pasado»).
 * Sin ella, lo que la app declara en `variablesDelDia` (la fecha de hoy del prompt) se quita de la clave y la
 * grabación vale cualquier día; con ella, la fecha cuenta y cada día se graba de nuevo (Carles, 19-dic-2026).
 */
export const CABECERA_FECHA = 'x-ia-grabada-fecha';

/** Quién pide y cómo: lo que decide si una llamada de IA va a Gemini. */
export interface ContextoIa { e2e: boolean; conIa: boolean; saltar?: boolean; conFecha?: boolean }

const DOMINIOS_POR_DEFECTO = '@e2e-shared.local,@e2e-cat.local';
const dominios = (env: NodeJS.ProcessEnv) => (env.IA_GRABADA_DOMINIO || DOMINIOS_POR_DEFECTO)
  .split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);

/** ¿Es un usuario de los e2e? (`@e2e-shared.local`, `@e2e-cat.local` o lo que diga `IA_GRABADA_DOMINIO`). */
export function esUsuarioE2e(email: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const e = email.toLowerCase();
  return dominios(env).some((d) => e.endsWith(d));
}

/** El email de un JWT SIN verificar: solo decide si se reutiliza una respuesta de los e2e, nada de acceso. */
export function emailDelToken(token: string | null | undefined): string | null {
  if (!token) return null;
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')) as { email?: unknown };
    return typeof payload.email === 'string' ? payload.email : null;
  } catch {
    return null;
  }
}

/** `x-e2e-con-ia: 1` (o `si`, `true`, `yes`). */
export function conIaEnCabecera(v: string | null | undefined): boolean {
  return !!v && ['1', 'si', 'sí', 'true', 'yes'].includes(v.trim().toLowerCase());
}

/** `x-ia-grabada: no` (o `0`, `off`, `false`). */
export function saltarGrabacion(v: string | null | undefined): boolean {
  return !!v && ['no', '0', 'off', 'false'].includes(v.trim().toLowerCase());
}

/**
 * Lo que cambia entre pasadas sin cambiar lo que se pregunta. Se quita SOLO al calcular la clave: a Gemini le llega
 * la petición tal cual. Cada app puede añadir lo suyo (`variables` de `crearIaGrabada`).
 */
export const VARIABLES_DE_EJECUCION: [RegExp, string][] = [
  [/GEN-\d{4}-\d+/g, 'GEN-#'],
  [/\[\d{2}\/\d{2}\/\d{2}, \d{1,2}:\d{2}\]/g, '[#]'],
];

/** Clave estable: mismo modelo y mismo cuerpo (salvo lo de cada ejecución) ⇒ misma clave. */
export function claveDePeticion(model: string, cuerpo: unknown, variables: [RegExp, string][] = VARIABLES_DE_EJECUCION): string {
  let texto = JSON.stringify(cuerpo);
  for (const [re, por] of variables) texto = texto.replace(re, por);
  return createHash('sha256').update(model).update('\n').update(texto).digest('hex');
}

export function decidirModo(c: ContextoIa | null, hayAlmacen: boolean): ModoIa {
  if (!hayAlmacen || !c?.e2e || c.saltar) return 'real';
  return c.conIa ? 'grabar' : 'grabada';
}

/** Lo que la app sabe leer de la petición en curso (cookie, Bearer, cabeceras). */
export interface PeticionIa {
  cabecera(nombre: string): string | null | undefined;
  /** El JWT de la sesión (cookie o `Authorization: Bearer`), si lo hay. */
  token?: string | null;
}

/**
 * El contexto de una petición, en este orden: el usuario de su JWT (cookie o Bearer); la cabecera `x-e2e-usuario` de
 * una llamada de la app a sí misma; el usuario de `X-User-Id` en la org de `X-Org-Id` (rutas inter, otra app), que
 * la app resuelve con `buscarEmail`. Null si nada lo dice.
 */
export async function contextoDePeticion(
  p: PeticionIa,
  opts: { buscarEmail?: (orgId: string, userId: string) => Promise<string | null>; env?: NodeJS.ProcessEnv } = {},
): Promise<ContextoIa | null> {
  const env = opts.env ?? process.env;
  const conIa = conIaEnCabecera(p.cabecera(CABECERA_CON_IA));
  const saltar = saltarGrabacion(p.cabecera(CABECERA_SALTAR));
  const conFecha = conIaEnCabecera(p.cabecera(CABECERA_FECHA));
  const email = emailDelToken(p.token);
  if (email) return { e2e: esUsuarioE2e(email, env), conIa, saltar, conFecha };
  if (p.cabecera(CABECERA_E2E) === '1') return { e2e: true, conIa, saltar, conFecha };
  const orgId = p.cabecera('x-org-id');
  const userId = p.cabecera('x-user-id');
  if (orgId && userId && opts.buscarEmail) {
    const e = await opts.buscarEmail(orgId, userId).catch(() => null);
    return { e2e: !!e && esUsuarioE2e(e, env), conIa, saltar, conFecha };
  }
  return null;
}

/** Cache de unos minutos para `buscarEmail` (cada llamada de IA de un trabajo lo pregunta). */
export function conCacheDeEmail(buscar: (orgId: string, userId: string) => Promise<string | null>, ms = 5 * 60_000) {
  const cache = new Map<string, { email: string | null; hasta: number }>();
  return async (orgId: string, userId: string) => {
    const k = `${orgId}:${userId}`;
    const ya = cache.get(k);
    if (ya && ya.hasta > Date.now()) return ya.email;
    const email = await buscar(orgId, userId);
    cache.set(k, { email, hasta: Date.now() + ms });
    return email;
  };
}

/** Lo mínimo del cliente de GCS de sharedlib que se usa (para inyectarlo en tests). */
export interface AlmacenGcs {
  download(path: string): Promise<{ ok: boolean; body?: Buffer | null }>;
  uploadBuffer(opts: { path: string; buffer: Buffer; contentType?: string }): Promise<{ ok: boolean; error?: string }>;
}

export interface OpcionesIaGrabada {
  /** El contexto de la petición en curso (ver `contextoDePeticion`). */
  leerContexto: () => Promise<ContextoIa | null>;
  /** Variables de ejecución propias de la app, además de las comunes. */
  variables?: [RegExp, string][];
  /**
   * Lo que depende del DÍA (la fecha de hoy que el prompt le da al modelo). Se evalúa en cada clave (el día cambia
   * con el proceso vivo) y se quita de ella salvo en las peticiones con la marca `x-ia-grabada-fecha`.
   */
  variablesDelDia?: () => [RegExp, string][];
  env?: NodeJS.ProcessEnv;
  /** Cliente GCS (por defecto, `createStorageClient` de sharedlib con `GCS_*` del entorno). */
  gcs?: (bucket: string) => Promise<AlmacenGcs>;
  log?: Pick<Console, 'info' | 'warn'>;
}

export interface IaGrabada extends InterceptorIa {
  /** La clave de la petición EN CURSO: como `clave`, y además sin la fecha del día salvo con la marca (ver `variablesDelDia`). */
  claveEnContexto(model: string, cuerpo: unknown): Promise<string>;
  /** ¿Hay almacén en este entorno? Sin él todo es `real` (PROD). */
  readonly hayAlmacen: boolean;
  /** Cabeceras para las llamadas de la app a sí misma, para que su IA se decida igual. Vacío fuera de los e2e. */
  cabecerasIa(): Promise<Record<string, string>>;
  /** ¿Puede esta petición usar IA real que no se puede grabar (OCR, voz)? Todos menos los e2e sin el pase con IA. */
  iaRealPermitida(): Promise<boolean>;
  /** Instala el interceptor en `vertexRequest` (solo si hay almacén). */
  instalar(): void;
}

const nombreObjeto = (clave: string) => `${clave.slice(0, 2)}/${clave}.json`;

export function crearIaGrabada(o: OpcionesIaGrabada): IaGrabada {
  const env = o.env ?? process.env;
  const log = o.log ?? console;
  const dir = env.IA_GRABADA_DIR || '';
  const gcsCfg = ((v: string): { bucket: string; prefijo: string } | null => {
    if (!v) return null;
    const m = /^gs:\/\/([^/]+)\/?(.*)$/.exec(v);
    if (m) return { bucket: m[1], prefijo: m[2] };
    return env.GCS_BUCKET ? { bucket: env.GCS_BUCKET, prefijo: v.replace(/^\/+/, '') } : null;
  })(env.IA_GRABADA_GCS || '');
  const hayAlmacen = !!dir || !!gcsCfg;
  const variables = [...VARIABLES_DE_EJECUCION, ...(o.variables ?? [])];

  let clienteGcs: Promise<AlmacenGcs> | null = null;
  const gcs = () => {
    if (!clienteGcs) {
      clienteGcs = o.gcs
        ? o.gcs(gcsCfg!.bucket)
        : import('@mycolegal-app/sharedlib/storage').then(({ createStorageClient }) => createStorageClient({
          bucket: gcsCfg!.bucket,
          projectId: env.GCS_PROJECT_ID || undefined,
          keyFilename: env.GCS_KEY_FILENAME || undefined,
          apiEndpoint: env.GCS_API_ENDPOINT || undefined,
        }) as unknown as AlmacenGcs);
    }
    return clienteGcs;
  };
  const rutaGcs = (clave: string) => [gcsCfg!.prefijo.replace(/\/+$/, ''), nombreObjeto(clave)].filter(Boolean).join('/');

  async function leerTexto(clave: string): Promise<string | null> {
    if (gcsCfg) {
      const r = await (await gcs()).download(rutaGcs(clave));
      return r.ok && r.body ? r.body.toString('utf8') : null;
    }
    return fs.readFile(path.join(dir, nombreObjeto(clave)), 'utf8');
  }
  async function escribirTexto(clave: string, texto: string): Promise<void> {
    if (gcsCfg) {
      const r = await (await gcs()).uploadBuffer({ path: rutaGcs(clave), buffer: Buffer.from(texto, 'utf8'), contentType: 'application/json' });
      if (!r.ok) throw new Error(r.error ?? 'no se pudo subir');
      return;
    }
    const destino = path.join(dir, nombreObjeto(clave));
    await fs.mkdir(path.dirname(destino), { recursive: true });
    const tmp = `${destino}.${process.pid}.tmp`;
    await fs.writeFile(tmp, texto);
    await fs.rename(tmp, destino);
  }

  async function contexto(): Promise<ContextoIa | null> {
    if (!hayAlmacen) return null;
    try {
      return await o.leerContexto();
    } catch {
      return null;
    }
  }

  async function modo(): Promise<ModoIa> {
    if (!hayAlmacen) return 'real';
    const c = await contexto();
    const m = decidirModo(c, true);
    // Cada llamada que va a Gemini sin grabar donde hay almacén, con quién la hizo: así se cuentan las fugas.
    if (m === 'real' && !c?.saltar) {
      const quien = (new Error().stack ?? '').split('\n').slice(2).map((l) => l.trim())
        .find((l) => !/ia-grabada|vertex|node:internal|node_modules/.test(l)) ?? '?';
      log.info('[ia-grabada] sin-contexto', JSON.stringify({ contexto: c ? 'no-e2e' : 'ninguno', quien: quien.slice(0, 160) }));
    }
    return m;
  }

  const ia: IaGrabada = {
    hayAlmacen,
    modo,
    clave: (model, cuerpo) => claveDePeticion(model, cuerpo, variables),
    async claveEnContexto(model, cuerpo) {
      if (!o.variablesDelDia) return claveDePeticion(model, cuerpo, variables);
      const c = await contexto();
      return claveDePeticion(model, cuerpo, c?.conFecha ? variables : [...variables, ...o.variablesDelDia()]);
    },
    async leer(clave) {
      if (!hayAlmacen) return null;
      try {
        const texto = await leerTexto(clave);
        if (!texto) return null;
        const r = JSON.parse(texto) as { respuesta?: unknown };
        if (r.respuesta) log.info('[ia-grabada] reutilizada', clave.slice(0, 12));
        return r.respuesta ?? null;
      } catch {
        return null;
      }
    },
    async guardar(clave, model, respuesta, cuerpo) {
      if (!hayAlmacen || respuesta == null) return;
      // Gemini: solo respuestas con candidatos. Embeddings (`predictions`) y otros formatos, si traen algo.
      const r = respuesta as { candidates?: unknown[]; predictions?: unknown[] };
      if (Array.isArray(r.candidates) ? r.candidates.length === 0 : Array.isArray(r.predictions) && r.predictions.length === 0) return;
      try {
        await escribirTexto(clave, JSON.stringify({ model, grabadaEn: new Date().toISOString(), cuerpo, respuesta }));
        log.info('[ia-grabada] grabada nueva', clave.slice(0, 12));
      } catch (err) {
        log.warn('[ia-grabada] no se pudo guardar', { err: (err as Error).message });
      }
    },
    async cabecerasIa() {
      const c = await contexto();
      if (!c?.e2e) return {};
      return { [CABECERA_E2E]: '1', ...(c.conIa ? { [CABECERA_CON_IA]: '1' } : {}), ...(c.conFecha ? { [CABECERA_FECHA]: '1' } : {}) };
    },
    async iaRealPermitida() {
      return (await modo()) !== 'grabada';
    },
    instalar() {
      if (hayAlmacen) registrarInterceptorIa(ia);
    },
  };
  return ia;
}
