// El interceptor de IA grabada en `vertexRequest`: una grabación se devuelve sin ir a Vertex (ni pedir credenciales);
// sin interceptor, o para lo que no es grabable, no se consulta.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { registrarInterceptorIa, vertexRequest, modoIaGrabada, type InterceptorIa } from './vertex';

const url = 'https://aiplatform.eu.rep.googleapis.com/v1/projects/p/locations/eu/publishers/google/models/gemini-x:generateContent';

function interceptor(modo: 'real' | 'grabar' | 'grabada', grabada: unknown): InterceptorIa & { leer: ReturnType<typeof vi.fn> } {
  return { modo: vi.fn(async () => modo), clave: vi.fn(() => 'k'), leer: vi.fn(async () => grabada), guardar: vi.fn(async () => {}) };
}

afterEach(() => registrarInterceptorIa(null));

describe('vertexRequest con interceptor de IA grabada', () => {
  it('en modo grabada, con grabación, la devuelve sin llamar a Vertex', async () => {
    const r = { candidates: [{ content: { parts: [{ text: 'grabado' }] } }] };
    const i = interceptor('grabada', r);
    registrarInterceptorIa(i);
    expect(await vertexRequest({ url, method: 'POST', data: { a: 1 } })).toEqual({ data: r });
    expect(i.clave).toHaveBeenCalledWith('gemini-x', { a: 1 });
  });

  it('si el interceptor da claveEnContexto, manda sobre clave (fecha del día según la marca del spec)', async () => {
    const r = { candidates: [{ content: { parts: [{ text: 'grabado' }] } }] };
    const i = { ...interceptor('grabada', r), claveEnContexto: vi.fn(async () => 'kc') };
    registrarInterceptorIa(i);
    expect(await vertexRequest({ url, method: 'POST', data: { a: 1 } })).toEqual({ data: r });
    expect(i.claveEnContexto).toHaveBeenCalledWith('gemini-x', { a: 1 });
    expect(i.clave).not.toHaveBeenCalled();
    expect(i.leer).toHaveBeenCalledWith('kc');
  });

  it('no consulta el interceptor para streaming, cachés de contexto ni GET', async () => {
    const i = interceptor('grabada', { candidates: [{}] });
    registrarInterceptorIa(i);
    const fallar = { attempts: 1, deadlineMs: 1 };
    for (const config of [
      { url, method: 'POST' as const, data: {}, responseType: 'stream' as const },
      { url: url.replace(/publishers.*/, 'cachedContents'), method: 'POST' as const, data: {} },
      { url, method: 'GET' as const },
    ]) {
      await vertexRequest(config, fallar).catch(() => null);
    }
    expect(i.modo).not.toHaveBeenCalled();
  });

  it('modoIaGrabada es real sin interceptor y el del interceptor con él', async () => {
    expect(await modoIaGrabada()).toBe('real');
    registrarInterceptorIa(interceptor('grabar', null));
    expect(await modoIaGrabada()).toBe('grabar');
  });
});
