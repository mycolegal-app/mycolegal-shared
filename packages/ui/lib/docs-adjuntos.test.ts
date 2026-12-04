import { describe, it, expect } from 'vitest';
import { normalizarDocsAdjuntos } from './docs-adjuntos';

describe('MycoBot · adjuntos de la conversación', () => {
  it('una respuesta de relleno ({data: []} → []) es «sin adjuntos», no un objeto roto', () => {
    expect(normalizarDocsAdjuntos([])).toBeNull();
    expect(normalizarDocsAdjuntos(null)).toBeNull();
    expect(normalizarDocsAdjuntos({})).toBeNull();
    expect(normalizarDocsAdjuntos({ docs: 'x' })).toBeNull();
  });
  it('la respuesta buena pasa tal cual', () => {
    const r = normalizarDocsAdjuntos({ docs: [{ id: 'a', fileName: 'f.pdf', chars: 10 }], totalChars: 10, maxChars: 100, tokensEstimados: 3, creditosPorPregunta: 2 });
    expect(r).toEqual({ docs: [{ id: 'a', fileName: 'f.pdf', chars: 10 }], totalChars: 10, maxChars: 100, tokensEstimados: 3, creditosPorPregunta: 2 });
  });
  it('rellena lo que falte sin romper el porcentaje', () => {
    const r = normalizarDocsAdjuntos({ docs: [] });
    expect(r).toEqual({ docs: [], totalChars: 0, maxChars: 1, tokensEstimados: 0, creditosPorPregunta: null });
  });
});
