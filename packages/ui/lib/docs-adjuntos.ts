/**
 * #34 — Documentos adjuntos a una conversación de MycoBot, tal como los devuelve `{baseUrl}/doc-context`.
 *
 * 4-dic-2026 — Cada app expone su `/doc-context`, y no todas lo hacen igual: la Librería de Redactor
 * respondía `{ data: [] }` y el rail leía `[].docs.length`, que tumbaba la pantalla entera en la primera
 * pregunta de cada conversación (Javier Micó). Lo que llegue se valida aquí: o es un objeto con `docs`,
 * o no hay adjuntos. Una app con una ruta de relleno ya no rompe MycoBot.
 */
export interface DocsAdjuntos {
  docs: { id: string; fileName: string; chars: number }[];
  totalChars: number;
  maxChars: number;
  tokensEstimados: number;
  creditosPorPregunta: number | null;
}

const num = (v: unknown, defecto: number) => (typeof v === 'number' && Number.isFinite(v) ? v : defecto);

export function normalizarDocsAdjuntos(x: unknown): DocsAdjuntos | null {
  const o = x as Partial<Record<keyof DocsAdjuntos, unknown>> | null;
  if (!o || typeof o !== 'object' || !Array.isArray(o.docs)) return null;
  const docs = (o.docs as unknown[])
    .filter((d): d is Record<string, unknown> => !!d && typeof d === 'object' && typeof (d as { id?: unknown }).id === 'string')
    .map((d) => ({ id: d.id as string, fileName: typeof d.fileName === 'string' ? d.fileName : '', chars: num(d.chars, 0) }));
  return {
    docs,
    totalChars: num(o.totalChars, 0),
    // Divisor del porcentaje de uso: nunca 0.
    maxChars: Math.max(1, num(o.maxChars, 1)),
    tokensEstimados: num(o.tokensEstimados, 0),
    creditosPorPregunta: typeof o.creditosPorPregunta === 'number' && Number.isFinite(o.creditosPorPregunta) ? o.creditosPorPregunta : null,
  };
}
