// IA grabada compartida: inerte sin almacén, la regla de los e2e y el interceptor de `vertexRequest`.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  crearIaGrabada, contextoDePeticion, claveDePeticion, decidirModo, emailDelToken, esUsuarioE2e, type ContextoIa,
} from '../src/ia-grabada';
import { interceptorIa, registrarInterceptorIa } from '@mycolegal-app/sharedlib/vertex';

const jwt = (email: string) => `x.${Buffer.from(JSON.stringify({ email })).toString('base64url')}.y`;
const log = { info: vi.fn(), warn: vi.fn() };
const e2e: ContextoIa = { e2e: true, conIa: false };

afterEach(() => { registrarInterceptorIa(null); log.info.mockReset(); });

describe('sin almacén (PROD): inerte por construcción', () => {
  const ia = crearIaGrabada({ leerContexto: async () => e2e, env: {}, log });
  it('todo es real, aunque el usuario sea de los e2e', async () => {
    expect(ia.hayAlmacen).toBe(false);
    expect(await ia.modo()).toBe('real');
    expect(await ia.cabecerasIa()).toEqual({});
    expect(await ia.iaRealPermitida()).toBe(true);
  });
  it('no lee, no escribe, no instala ni deja log', async () => {
    expect(await ia.leer('ab')).toBeNull();
    await ia.guardar('ab', 'm', { candidates: [{}] }, {});
    ia.instalar();
    expect(interceptorIa()).toBeNull();
    expect(log.info).not.toHaveBeenCalled();
  });
});

describe('con almacén en carpeta (LOCAL)', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ia-grabada-'));
  let ctx: ContextoIa | null = e2e;
  const ia = crearIaGrabada({ leerContexto: async () => ctx, env: { IA_GRABADA_DIR: dir }, log });

  it('e2e sin señal → grabada; con señal → grabar; otro usuario → real con «sin-contexto»', async () => {
    ctx = e2e; expect(await ia.modo()).toBe('grabada');
    ctx = { e2e: true, conIa: true }; expect(await ia.modo()).toBe('grabar');
    ctx = { e2e: true, conIa: false, saltar: true }; expect(await ia.modo()).toBe('real');
    ctx = null; expect(await ia.modo()).toBe('real');
    expect(log.info).toHaveBeenCalledWith('[ia-grabada] sin-contexto', expect.stringContaining('ninguno'));
  });

  it('graba y reutiliza; no graba respuestas vacías', async () => {
    const clave = ia.clave('gemini-x', { pide: 'algo' });
    expect(await ia.leer(clave)).toBeNull();
    await ia.guardar(clave, 'gemini-x', { candidates: [] }, {});
    expect(await ia.leer(clave)).toBeNull();
    await ia.guardar(clave, 'gemini-x', { candidates: [{ content: { parts: [{ text: 'hola' }] } }] }, { pide: 'algo' });
    expect(await ia.leer(clave)).toEqual({ candidates: [{ content: { parts: [{ text: 'hola' }] } }] });
    expect(readdirSync(path.join(dir, clave.slice(0, 2)))).toEqual([`${clave}.json`]);
  });

  it('las cabeceras para llamarse a sí misma propagan e2e y la señal', async () => {
    ctx = { e2e: true, conIa: true };
    expect(await ia.cabecerasIa()).toEqual({ 'x-e2e-usuario': '1', 'x-e2e-con-ia': '1' });
  });

  it('instalar() registra el interceptor en globalThis (lo ve vertexRequest de cualquier copia de sharedlib)', () => {
    ia.instalar();
    expect(interceptorIa()).toBe(ia);
  });
});

describe('almacén GCS (TEST): prefijo dentro de GCS_BUCKET', () => {
  it('lee y escribe bajo el prefijo', async () => {
    const objetos = new Map<string, Buffer>();
    const gcs = vi.fn(async (bucket: string) => {
      expect(bucket).toBe('bucket-stg');
      return {
        download: async (p: string) => ({ ok: objetos.has(p), body: objetos.get(p) ?? null }),
        uploadBuffer: async (o: { path: string; buffer: Buffer }) => { objetos.set(o.path, o.buffer); return { ok: true }; },
      };
    });
    const ia = crearIaGrabada({ leerContexto: async () => e2e, env: { IA_GRABADA_GCS: '_e2e/ia-grabada/consultor', GCS_BUCKET: 'bucket-stg' }, gcs, log });
    const clave = ia.clave('m', {});
    await ia.guardar(clave, 'm', { predictions: [{ embeddings: { values: [1] } }] }, {});
    expect([...objetos.keys()]).toEqual([`_e2e/ia-grabada/consultor/${clave.slice(0, 2)}/${clave}.json`]);
    expect(await ia.leer(clave)).toEqual({ predictions: [{ embeddings: { values: [1] } }] });
  });
  it('sin GCS_BUCKET un prefijo suelto no es almacén', () => {
    expect(crearIaGrabada({ leerContexto: async () => e2e, env: { IA_GRABADA_GCS: '_e2e/x' } }).hayAlmacen).toBe(false);
  });
});

describe('contextoDePeticion', () => {
  const cab = (h: Record<string, string>) => (n: string) => h[n] ?? null;
  it('por el JWT (cookie o Bearer)', async () => {
    expect(await contextoDePeticion({ cabecera: cab({ 'x-e2e-con-ia': '1' }), token: jwt('a.consultor@e2e-shared.local') }))
      .toEqual({ e2e: true, conIa: true, saltar: false, conFecha: false });
    expect(await contextoDePeticion({ cabecera: cab({}), token: jwt('notario@notaria.es') }))
      .toEqual({ e2e: false, conIa: false, saltar: false, conFecha: false });
  });
  it('por la cabecera de una llamada a sí misma', async () => {
    expect((await contextoDePeticion({ cabecera: cab({ 'x-e2e-usuario': '1' }) }))?.e2e).toBe(true);
  });
  it('por X-User-Id en la org (rutas inter)', async () => {
    const buscarEmail = vi.fn(async () => 'x@e2e-cat.local');
    expect((await contextoDePeticion({ cabecera: cab({ 'x-org-id': 'o', 'x-user-id': 'u' }) }, { buscarEmail }))?.e2e).toBe(true);
    expect(buscarEmail).toHaveBeenCalledWith('o', 'u');
  });
  it('sin nada, null', async () => {
    expect(await contextoDePeticion({ cabecera: cab({}) })).toBeNull();
  });
});

describe('piezas', () => {
  it('la clave ignora lo que cambia entre pasadas', () => {
    expect(claveDePeticion('m', { t: 'GEN-2026-1 [14/12/26, 9:05]' })).toBe(claveDePeticion('m', { t: 'GEN-2026-77 [15/12/26, 10:30]' }));
    expect(claveDePeticion('m', { t: 'a' })).not.toBe(claveDePeticion('n', { t: 'a' }));
  });
  it('decidirModo', () => {
    expect(decidirModo(e2e, false)).toBe('real');
    expect(decidirModo({ e2e: false, conIa: true }, true)).toBe('real');
  });
  it('emailDelToken y esUsuarioE2e', () => {
    expect(emailDelToken(jwt('a@b.c'))).toBe('a@b.c');
    expect(emailDelToken('basura')).toBeNull();
    expect(esUsuarioE2e('X@E2E-SHARED.LOCAL', {})).toBe(true);
    expect(esUsuarioE2e('x@e2e-shared.local.evil.com', {})).toBe(false);
  });
});

describe('fecha del día en la clave (marca por spec, 19-dic-2026)', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ia-grabada-fecha-'));
  let ctx: ContextoIa | null = e2e;
  let hoy = 'sábado, 19 de diciembre de 2026 (2026-12-19)';
  const ia = crearIaGrabada({
    leerContexto: async () => ctx,
    env: { IA_GRABADA_DIR: dir },
    log,
    variablesDelDia: () => [[new RegExp(hoy.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '#HOY#']],
  });
  const cuerpo = (d: string) => ({ contents: [{ parts: [{ text: `FECHA: hoy es ${d}. Pregunta X` }] }] });

  it('sin marca, la fecha de hoy no cuenta: la grabación de ayer vale hoy', async () => {
    ctx = e2e;
    hoy = 'viernes, 18 de diciembre de 2026 (2026-12-18)';
    const ayer = await ia.claveEnContexto('m', cuerpo(hoy));
    hoy = 'sábado, 19 de diciembre de 2026 (2026-12-19)';
    expect(await ia.claveEnContexto('m', cuerpo(hoy))).toBe(ayer);
  });
  it('con la marca, la fecha cuenta (cada día, grabación nueva)', async () => {
    ctx = { ...e2e, conFecha: true };
    const a = await ia.claveEnContexto('m', cuerpo('viernes, 18 de diciembre de 2026 (2026-12-18)'));
    const b = await ia.claveEnContexto('m', cuerpo('sábado, 19 de diciembre de 2026 (2026-12-19)'));
    expect(a).not.toBe(b);
  });
  it('solo quita la fecha de HOY, no otras fechas del cuerpo', async () => {
    ctx = e2e;
    const a = await ia.claveEnContexto('m', cuerpo('lo firmado el 2026-01-05'));
    const b = await ia.claveEnContexto('m', cuerpo('lo firmado el 2026-01-06'));
    expect(a).not.toBe(b);
  });
  it('sin variablesDelDia, claveEnContexto = clave', async () => {
    const simple = crearIaGrabada({ leerContexto: async () => e2e, env: { IA_GRABADA_DIR: dir }, log });
    expect(await simple.claveEnContexto('m', cuerpo('x'))).toBe(simple.clave('m', cuerpo('x')));
  });
  it('la marca viaja en la cabecera y en las llamadas a sí misma', async () => {
    expect((await contextoDePeticion({ cabecera: (n) => ({ 'x-e2e-usuario': '1', 'x-ia-grabada-fecha': '1' } as Record<string, string>)[n] }))?.conFecha).toBe(true);
    ctx = { ...e2e, conFecha: true };
    expect(await ia.cabecerasIa()).toEqual({ 'x-e2e-usuario': '1', 'x-ia-grabada-fecha': '1' });
  });
});
