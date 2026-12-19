import { describe, it, expect, vi, afterEach } from 'vitest';
import { vertexUsage, anotarLlamadaIa } from './vertex';
import { runWithUsageScope } from './server/llm-usage';

describe('tokens de una respuesta de Vertex', () => {
  it('los tokens de razonamiento cuentan como salida (se facturan así)', () => {
    expect(vertexUsage({ usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 200, thoughtsTokenCount: 1800 } }))
      .toEqual({ tokensIn: 1000, tokensOut: 2000 });
  });
  it('sin razonamiento, como siempre; Claude y embeddings igual que antes', () => {
    expect(vertexUsage({ usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } })).toEqual({ tokensIn: 10, tokensOut: 5 });
    expect(vertexUsage({ usage: { input_tokens: 7, output_tokens: 3 } })).toEqual({ tokensIn: 7, tokensOut: 3 });
    expect(vertexUsage({ predictions: [] })).toEqual({ tokensIn: 0, tokensOut: 0 });
  });
});

describe('atribución del gasto de IA (evento ia_llamada)', () => {
  const env = { ...process.env };
  afterEach(() => { process.env = { ...env }; vi.restoreAllMocks(); });
  const lineas = () => (console.log as unknown as { mock: { calls: unknown[][] } }).mock.calls.map((c) => JSON.parse(String(c[0])));

  it('una línea JSON con app, entorno, acción, modelo y tokens; sin contenido', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    delete process.env.APP_SLUG; delete process.env.CLOUD_RUN_JOB;
    process.env.K_SERVICE = 'mycolegal-redactor-test';
    await runWithUsageScope(async () => {
      anotarLlamadaIa('gemini-3.8-flash', {
        usageMetadata: { promptTokenCount: 1000, cachedContentTokenCount: 800, candidatesTokenCount: 50, thoughtsTokenCount: 30 },
        candidates: [{ content: { parts: [{ text: 'SECRETO' }] } }],
      }, { origen: 'real', ms: 1200, intentos: 1 });
    }, 'redactor:extraer_campos');
    const [l] = lineas();
    expect(l).toEqual({
      severity: 'INFO', message: '[vertex] llamada', evento: 'ia_llamada', app: 'redactor', entorno: 'test',
      accion: 'redactor:extraer_campos', model: 'gemini-3.8-flash', tokensIn: 1000, cacheIn: 800, tokensOut: 80, pensando: 30,
      origen: 'real', ms: 1200, intentos: 1,
    });
    expect(JSON.stringify(l)).not.toContain('SECRETO');
  });

  it('PROD, LOCAL y trabajos; sin ámbito la acción es null; embeddings no se anotan', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    delete process.env.APP_SLUG; delete process.env.CLOUD_RUN_JOB;
    const u = { usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } };
    process.env.K_SERVICE = 'mycolegal-consultor';
    anotarLlamadaIa('m', u, { origen: 'grabada' });
    delete process.env.K_SERVICE; process.env.CLOUD_RUN_JOB = 'consultor-legacy-migration';
    anotarLlamadaIa('m', u, { origen: 'real' });
    delete process.env.CLOUD_RUN_JOB; process.env.APP_SLUG = 'notaria';
    anotarLlamadaIa('m', u, { origen: 'real' });
    anotarLlamadaIa('text-multilingual-embedding-002', { predictions: [] }, { origen: 'real' });
    anotarLlamadaIa(null, u, { origen: 'real' });
    expect(lineas().map((l) => [l.app, l.entorno, l.accion, l.origen])).toEqual([
      ['consultor', 'prod', null, 'grabada'],
      ['consultor-legacy-migration', 'prod', null, 'real'],
      ['notaria', 'local', null, 'real'],
    ]);
  });
});
