/**
 * Extracción de la CAPA DE TEXTO de un PDF (sin OCR). Si el PDF es un escaneo
 * sin capa de texto, `needsOcr=true` → el caller decide caer a OCR (ver el
 * `extraerTexto` del index, que orquesta capa-de-texto → OCR).
 *
 * Usa `unpdf` (pdfjs empaquetado, JS puro, apto serverless/Cloud Run — sin deps
 * nativas ni el landmine de import de `pdf-parse`).
 *
 * (Movido desde @mycolegal-app/sharedlib/text-extract al consolidar toda la
 * extracción de texto en @mycolegal-app/text-extract.)
 */

export type ExtractMethod = 'text-layer' | 'ocr-documentai' | 'empty';

export interface ExtractResult {
  texto: string;
  chars: number; // nº de caracteres NO-espacio (heurística de "tiene texto")
  metodo: ExtractMethod;
  needsOcr: boolean;
  /** 0.3.0 — Texto de cada página (capa de texto), en orden. */
  paginas?: string[];
  /** 0.3.0 — Índices (desde 0) de las páginas que parecen escaneadas: sin texto, o con poco texto y una imagen. */
  escaneadas?: number[];
}

const MIN_CHARS = 40; // por debajo → se considera escaneo sin capa de texto

/**
 * Una página con menos caracteres que esto Y una imagen pintada es un escaneo, aunque traiga algo de texto: el pie o
 * la numeración que el programa notarial estampa en cada hoja de una copia simple («Copia simple… Página 12 de 63»).
 * Una página de texto de verdad lleva miles de caracteres.
 */
export const MAX_CHARS_PAGINA_ESCANEADA = 250;

/** Extrae el texto de un PDF (capa de texto), página a página. No hace OCR. */
export async function extractPdfText(buffer: Uint8Array): Promise<ExtractResult> {
  const { getDocumentProxy, extractText, getResolvedPDFJS } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { text } = await extractText(pdf, { mergePages: false });
  const paginas = (Array.isArray(text) ? text : [text]).map((p) => (p ?? '').trim());
  const texto = paginas.join('\n').trim();
  const chars = texto.replace(/\s/g, '').length;
  const needsOcr = chars < MIN_CHARS;
  let escaneadas: number[] = [];
  if (!needsOcr) {
    // Sólo hace falta mirarlo si el PDF tiene texto: si no lo tiene, va entero al OCR.
    let OPS: Record<string, number> | null = null;
    try { OPS = ((await getResolvedPDFJS()) as unknown as { OPS: Record<string, number> }).OPS; } catch { OPS = null; }
    const pinta = OPS ? new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageXObjectRepeat, OPS.paintJpegXObject].filter((x) => typeof x === 'number')) : null;
    for (let i = 0; i < paginas.length; i++) {
      const n = paginas[i].replace(/\s/g, '').length;
      if (n < MIN_CHARS) { escaneadas.push(i); continue; }
      if (n >= MAX_CHARS_PAGINA_ESCANEADA || !pinta) continue;
      try {
        const ops = await (await pdf.getPage(i + 1)).getOperatorList();
        if (ops.fnArray.some((f: number) => pinta.has(f))) escaneadas.push(i);
      } catch { /* sin lista de operaciones: se queda con su texto */ }
    }
  }
  return { texto, chars, metodo: needsOcr ? 'empty' : 'text-layer', needsOcr, paginas, escaneadas };
}

/**
 * Un PDF nuevo con sólo esas páginas (índices desde 0), para mandar al OCR lo escaneado y no el documento entero.
 * `null` si no se puede (PDF cifrado o que pdf-lib no entiende): el llamante decide.
 */
export async function pdfConPaginas(buffer: Uint8Array, indices: number[]): Promise<Uint8Array | null> {
  try {
    const { PDFDocument } = await import('pdf-lib');
    const origen = await PDFDocument.load(buffer, { updateMetadata: false });
    if (origen.isEncrypted) return null;
    const nuevo = await PDFDocument.create();
    const copiadas = await nuevo.copyPages(origen, indices);
    for (const p of copiadas) nuevo.addPage(p);
    return await nuevo.save();
  } catch {
    return null;
  }
}

/**
 * Extrae la capa de texto según el mime. Hoy solo PDF; otros formatos →
 * needsOcr / vacío. El orquestador (`extraerTexto`) enruta Word y OCR.
 */
export async function extractText(buffer: Uint8Array, mime?: string | null): Promise<ExtractResult> {
  if (!mime || mime.includes('pdf')) {
    try {
      return await extractPdfText(buffer);
    } catch {
      return { texto: '', chars: 0, metodo: 'empty', needsOcr: true };
    }
  }
  return { texto: '', chars: 0, metodo: 'empty', needsOcr: true };
}
