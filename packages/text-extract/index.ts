// @mycolegal-app/text-extract — extracción de texto de documentos (fuente única).
//
// Punto de entrada de alto nivel: `extraerTexto(bytes, opts)` despacha por
// formato y devuelve el texto plano + el método usado:
//   · Word (.doc/.docx) → word-extractor (texto embebido; sin coste IA)
//   · PDF               → capa de texto (unpdf); si es escaneo y hay `ocr` → OCR
//   · imagen / otros     → OCR (si se provee config)
//
// También reexporta las piezas de bajo nivel por si una app quiere una sola:
//   extractText / extractPdfText (PDF), extractWordText (Word), ocrViaPlatform.
export * from './pdf';
export * from './ocr-client';
export { extractWordText, esWord } from './word';
export { imagenesIncrustadas, type ImagenIncrustada } from './word-imagenes';
export { extractXlsxText, extractXlsx, esXlsx, XLSX_MAX_CHARS } from './xlsx';
export type { XlsxExtraccion, XlsxHoja } from './xlsx';

import { extractText as extractPdfLayer, pdfConPaginas } from './pdf';
import { extractWordText, esWord } from './word';
import { imagenesIncrustadas, MINIMO_BYTES_ESCANEO_CON_TEXTO } from './word-imagenes';
import { extractXlsx, esXlsx } from './xlsx';
import { ocrViaPlatform, type OcrCobro } from './ocr-client';

/** Config para el fallback OCR (PDF escaneado / imágenes). Los mismos valores
 *  que la app usa para otros inter de platform. Omitir = sin fallback OCR. */
export interface OcrConfig {
  platformUrl: string;
  serviceKey: string;
  /** 0.3.2 — Org del documento: se le imputa (y, con `cobrarComo`, se le cobra) el OCR. */
  orgId?: string | null;
  /** 0.3.2 — Acción medida por tokens con la que cobrar el OCR a `orgId` (ver `OcrViaPlatformArgs`). */
  cobrarComo?: OcrCobro | null;
}

/** Lo que de `OcrConfig` viaja a `/internal/ocr` en cada tramo. */
function destinoOcr(ocr: OcrConfig) {
  return { platformUrl: ocr.platformUrl, serviceKey: ocr.serviceKey, orgId: ocr.orgId, cobrarComo: ocr.cobrarComo };
}

export type ExtraerMetodo = 'word' | 'xlsx' | 'pdf-text-layer' | 'ocr' | 'empty';

export interface ExtraerTextoResult {
  texto: string;
  chars: number; // caracteres no-espacio
  metodo: ExtraerMetodo;
  /** 0.2.0 — El texto no cabía y se ha recortado (el propio texto lo dice al final). */
  recortado?: boolean;
  /** 0.2.0 — Avisos legibles para el usuario (recorte, fórmulas sin valor, formato…). */
  avisos?: string[];
}

export interface ExtraerTextoOpts {
  /** MIME del documento (del navegador / almacenamiento). */
  mime?: string | null;
  /** Nombre de fichero (para decidir por extensión si el MIME es ambiguo). */
  fileName?: string | null;
  /** Config OCR para escaneos/imágenes. Sin ella no hay fallback OCR. */
  ocr?: OcrConfig;
  /**
   * 0.3.0 — OCR también de lo escaneado DENTRO de un documento con texto: las páginas escaneadas de un PDF que tiene
   * capa de texto (la FEIN unida a una copia simple del acta de transparencia) y las imágenes grandes de un Word con
   * texto (un certificado de la junta pegado como imagen). Sin esto, sólo va al OCR un documento sin nada de texto.
   * Opt-in: cuesta llamadas al OCR, y lo enciende quien revisa documentos del cliente (Revisor), no las ingestas.
   */
  ocrParcial?: boolean;
}

const noEspacios = (s: string) => s.replace(/\s/g, '').length;

/** MIME que no dice NADA del formato: hay que mirar los bytes. */
const MIME_GENERICO = /^(?:application|binary)\/octet-stream$/i;

/**
 * MIME real por número mágico, para cuando el declarado no sirve.
 *
 * Importa por dos motivos, los dos vistos en producción (oct-2026):
 * (1) el navegador manda a veces `application/octet-stream`, y Vertex RECHAZA
 *     ese valor de `mimeType` — el OCR devolvía 502 y subía como 500 al usuario;
 * (2) mejora el ENRUTADO: un PDF declarado octet-stream pasa por su capa de
 *     texto (gratis) en vez de irse directo al OCR.
 *
 * (3) los contenedores de Office (ZIP de un .docx/.xlsx, OLE de un .doc): un Word
 *     llamado «CV RESTING RIOJA, S.L», sin extensión y octet-stream, se tomaba
 *     por PDF y se mandaba al OCR como `application/pdf`; Vertex lo rechazaba y
 *     el Revisor contestaba «no se pudo extraer texto» (PROD, 12-nov-2026).
 *
 * Devuelve `null` si no reconoce la firma.
 */
function sniffMime(bytes: Uint8Array): string | null {
  const empieza = (...sig: number[]) => sig.every((v, i) => bytes[i] === v);
  if (empieza(0x50, 0x4b, 0x03, 0x04)) return mimeDeZip(bytes); // PK
  // OLE2: .doc, pero también .xls o .ppt antiguos. Se prueba como Word; si no lo es, sale vacío.
  if (empieza(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)) return MIME_OLE;
  if (empieza(0x25, 0x50, 0x44, 0x46)) return 'application/pdf'; // %PDF
  if (empieza(0x89, 0x50, 0x4e, 0x47)) return 'image/png'; // \x89PNG
  if (empieza(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (empieza(0x47, 0x49, 0x46, 0x38)) return 'image/gif'; // GIF8
  if (empieza(0x49, 0x49, 0x2a, 0x00) || empieza(0x4d, 0x4d, 0x00, 0x2a)) return 'image/tiff';
  // RIFF????WEBP: los bytes 4-7 son el tamaño, se saltan.
  const enPos = (pos: number, ...sig: number[]) => sig.every((v, i) => bytes[pos + i] === v);
  if (empieza(0x52, 0x49, 0x46, 0x46) && enPos(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  return null;
}

const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const MIME_OLE = 'application/msword';
const MIME_ZIP = 'application/zip';

/** Un ZIP o un OLE: lo que tenga dentro no lo lee el OCR, y Vertex rechaza el fichero entero. */
const esContenedor = (bytes: Uint8Array) =>
  (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) ||
  (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0);

/** Qué documento de Office es un ZIP, por la pieza principal de su directorio central. Se miran los NOMBRES
 *  del directorio, no los bytes: un .docx con un Excel incrustado lleva `xl/workbook.xml` dentro, pero comprimido
 *  en `word/embeddings/`, no como entrada propia. */
function mimeDeZip(b: Uint8Array): string {
  const u16 = (p: number) => b[p] | (b[p + 1] << 8);
  const u32 = (p: number) => (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0;
  let fin = -1;
  for (let p = b.length - 22; p >= Math.max(0, b.length - 22 - 65_535); p--) if (u32(p) === 0x06054b50) { fin = p; break; }
  if (fin < 0) return MIME_ZIP;
  const entradas = u16(fin + 10);
  let p = u32(fin + 16);
  for (let k = 0; k < entradas && p + 46 <= b.length && u32(p) === 0x02014b50; k++) {
    const largo = u16(p + 28);
    const nombre = new TextDecoder().decode(b.subarray(p + 46, p + 46 + largo));
    if (nombre === 'word/document.xml') return MIME_DOCX;
    if (nombre === 'xl/workbook.xml') return MIME_XLSX;
    p += 46 + largo + u16(p + 30) + u16(p + 32);
  }
  return MIME_ZIP;
}

/**
 * OCR que NO lanza. `/internal/ocr` de platform traduce CUALQUIER fallo del OCR
 * a un 502 genérico —incluido un 400 de Vertex por entrada inválida: PDF de cero
 * páginas, `mimeType` no soportado…— y `ocrViaPlatform` lo lanza. Si eso escapa
 * de aquí, rompe el contrato de `extraerTexto` ("nunca lanza") y el llamante
 * responde un 500 en vez del 422 legible que ya tiene previsto para "no se pudo
 * extraer texto". Pasó en producción con `/api/revisor` y
 * `/api/resoluciones/doc-context` (sep-2026).
 */
async function ocrTolerante(args: Parameters<typeof ocrViaPlatform>[0]): Promise<string | null> {
  try {
    const o = await ocrViaPlatform(args);
    const t = o?.texto?.trim();
    return t ? t : null;
  } catch (e) {
    console.warn('[text-extract] OCR descartado:', e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * Extrae el texto de un documento eligiendo el procedimiento según su formato.
 * Nunca lanza por formato no soportado ni por un fallo del OCR: devuelve
 * `{ metodo: 'empty', texto: '' }` y el llamante decide qué contestar.
 */
/**
 * El texto de un documento, LIMPIO de caracteres NUL (`\u0000`): PostgreSQL no admite NUL en un `text` («invalid byte
 * sequence for encoding UTF8: 0x00»), y un PDF firmado con Viafirma los traía en la capa de texto; la subida a Redactor
 * fallaba con un 500 (garaje de Sabadell en TEST, 10-nov-2026). Se limpia aquí, a la salida de todos los caminos (capa de
 * texto, Word, OCR), para que ninguna app tenga que acordarse.
 */
export async function extraerTexto(bytes: Uint8Array, opts: ExtraerTextoOpts = {}): Promise<ExtraerTextoResult> {
  return sinNul(await extraerTextoCrudo(bytes, opts));
}

/** El resultado sin caracteres NUL (y con `chars` recontado). */
export function sinNul(r: ExtraerTextoResult): ExtraerTextoResult {
  if (!r.texto.includes('\u0000')) return r;
  const texto = r.texto.replace(/\u0000/g, '');
  return { ...r, texto, chars: noEspacios(texto) };
}

async function extraerTextoCrudo(bytes: Uint8Array, opts: ExtraerTextoOpts = {}): Promise<ExtraerTextoResult> {
  const fileName = opts.fileName ?? '';
  const ocr = opts.ocr;

  // MIME de confianza: el declarado solo si dice algo; si no, el de los bytes. Un contenedor de Office
  // gana además a un declarado que no sea de Office (un Word con nombre de PDF, o «application/pdf» a secas).
  // Puede quedar en `null` (→ se trata como PDF, el caso dominante).
  const crudo = opts.mime?.trim() || null;
  const declarado = crudo && !MIME_GENERICO.test(crudo) ? crudo : null;
  const contenedor = esContenedor(bytes);
  const deOffice = declarado !== null && (esWord(declarado, '') || esXlsx(declarado, ''));
  const mime = contenedor && !deOffice ? sniffMime(bytes) : declarado ?? sniffMime(bytes);

  // 0) XLSX → texto etiquetado por columna (sin OCR).
  if (esXlsx(mime, fileName)) {
    const x = await extractXlsx(bytes);
    return {
      texto: x.texto,
      chars: noEspacios(x.texto),
      metodo: x.texto ? 'xlsx' : 'empty',
      recortado: x.recortado,
      avisos: x.avisos,
    };
  }

  // 1) Word → texto embebido. Si no trae texto y hay OCR, sus imágenes (0.2.2): un .doc con notas simples o
  //    certificaciones escaneadas y pegadas salía vacío (PROD, notaría Micó, nov-2026).
  if (esWord(mime, fileName)) {
    const texto = await extractWordText(bytes);
    if (noEspacios(texto) > 0 && ocr && opts.ocrParcial) {
      const extra = await ocrDeImagenesConTexto(bytes, ocr);
      if (extra) {
        const todo = `${texto}\n\n${extra}`;
        return { texto: todo, chars: noEspacios(todo), metodo: 'word', avisos: ['Se han leído por OCR las imágenes incrustadas en el documento.'] };
      }
    }
    if (noEspacios(texto) > 0 || !ocr) return { texto, chars: noEspacios(texto), metodo: texto ? 'word' : 'empty' };
    const partes: string[] = [];
    const imagenes = imagenesIncrustadas(bytes);
    for (const [k, im] of imagenes.entries()) {
      const t = await ocrTolerante({ ...destinoOcr(ocr), bytes: im.bytes, mimeType: im.mime });
      if (t) partes.push(imagenes.length > 1 ? `[Imagen ${k + 1} de ${imagenes.length}]\n${t}` : t);
    }
    const leido = partes.join('\n\n');
    return leido ? { texto: leido, chars: noEspacios(leido), metodo: 'ocr' } : { texto, chars: noEspacios(texto), metodo: 'empty' };
  }

  // 2) PDF → capa de texto; si es escaneo (needsOcr) y hay config OCR, se OCR-iza.
  const esPdf = !contenedor && (!mime || /pdf/i.test(mime) || /\.pdf$/i.test(fileName));
  if (esPdf) {
    const r = await extractPdfLayer(bytes, mime);
    if (!r.needsOcr) {
      if (ocr && opts.ocrParcial && r.paginas && r.escaneadas?.length) {
        const mixto = await completarPaginasEscaneadas(bytes, r.paginas, r.escaneadas, ocr);
        if (mixto) return { texto: mixto.texto, chars: noEspacios(mixto.texto), metodo: 'pdf-text-layer', avisos: [mixto.aviso] };
      }
      return { texto: r.texto, chars: r.chars, metodo: 'pdf-text-layer' };
    }
    if (ocr) {
      const t = await ocrTolerante({ ...destinoOcr(ocr), bytes, mimeType: mime ?? 'application/pdf' });
      if (t) return { texto: t, chars: noEspacios(t), metodo: 'ocr' };
    }
    return { texto: r.texto, chars: r.chars, metodo: r.texto ? 'pdf-text-layer' : 'empty' };
  }

  // 3) Imagen / otros formatos → OCR (si se provee config). Aquí `mime` siempre
  //    tiene valor (sin MIME se habría tratado como PDF arriba) y nunca es
  //    octet-stream: se manda tal cual, sin inventar un valor que Vertex rechace.
  if (ocr && mime && !contenedor) {
    const t = await ocrTolerante({ ...destinoOcr(ocr), bytes, mimeType: mime });
    if (t) return { texto: t, chars: noEspacios(t), metodo: 'ocr' };
  }
  return { texto: '', chars: 0, metodo: 'empty' };
}

/** Páginas escaneadas que se mandan al OCR como mucho, por documento (coste acotado). */
export const MAX_PAGINAS_OCR_PARCIAL = 200;
/** Llamadas al OCR a la vez, como mucho. */
const OCR_EN_PARALELO = 4;

/** `fn` sobre cada elemento, como mucho `n` a la vez; los resultados en el orden de entrada. */
async function enParalelo<T, R>(xs: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(xs.length);
  let siguiente = 0;
  const trabajador = async () => { while (siguiente < xs.length) { const k = siguiente++; out[k] = await fn(xs[k]); } };
  await Promise.all(Array.from({ length: Math.min(n, xs.length) }, trabajador));
  return out;
}

/** Páginas por llamada al OCR: un trozo así no pasa del tope de bytes de platform aunque cada hoja sea una foto. */
const PAGINAS_POR_LLAMADA = 25;

const rotulo = (desde: number, hasta: number) =>
  desde === hasta ? `[Página ${desde + 1}: escaneada, transcrita por OCR]` : `[Páginas ${desde + 1} a ${hasta + 1}: escaneadas, transcritas por OCR]`;

/** Tramos de páginas seguidas, partidos en trozos de como mucho `max`. */
export function tramosDePaginas(indices: number[], max = PAGINAS_POR_LLAMADA): number[][] {
  const tramos: number[][] = [];
  for (const i of [...indices].sort((a, b) => a - b)) {
    const ultimo = tramos[tramos.length - 1];
    if (ultimo && i === ultimo[ultimo.length - 1] + 1 && ultimo.length < max) ultimo.push(i);
    else tramos.push([i]);
  }
  return tramos;
}

/**
 * PDF con capa de texto y páginas escaneadas (0.3.0). PROD, Revisor (9-dic-2026, #61): la copia simple de un acta de
 * transparencia con la FEIN unida como documento digitalizado (págs. 10 a 63) llegaba con el texto de las 9 primeras
 * páginas y nada de la FEIN, y el Revisor contestaba que no constaban sus condiciones. Las páginas escaneadas se pasan
 * por el OCR en tramos y su transcripción ocupa su sitio, rotulada. Si no se pueden separar (PDF cifrado, como muchas
 * copias firmadas), va el PDF entero al OCR: la transcripción incluye también las páginas de texto.
 */
async function completarPaginasEscaneadas(
  bytes: Uint8Array, paginas: string[], escaneadas: number[], ocr: OcrConfig,
): Promise<{ texto: string; aviso: string } | null> {
  const elegidas = escaneadas.slice(0, MAX_PAGINAS_OCR_PARCIAL);
  const tramos = tramosDePaginas(elegidas);
  const leidas = new Map<number, string>(); // primera página del tramo → texto rotulado
  const cubiertas = new Set<number>();
  // Se separan todos antes de llamar a nadie: si uno no se puede, va el PDF entero (una sola llamada).
  const subs: Uint8Array[] = [];
  for (const tramo of tramos) {
    const sub = await pdfConPaginas(bytes, tramo);
    if (!sub) break;
    subs.push(sub);
  }
  const separable = subs.length === tramos.length;
  if (separable) {
    // Varios tramos a la vez: 54 páginas en 3 tramos seguidos eran 90 s dentro de la subida (límite de Cloud Run: 300 s).
    const textos = await enParalelo(subs, OCR_EN_PARALELO, (sub) =>
      ocrTolerante({ ...destinoOcr(ocr), bytes: sub, mimeType: 'application/pdf' }));
    textos.forEach((t, k) => {
      const tramo = tramos[k];
      if (!t) return; // ese tramo se queda con lo que tuviera de capa de texto
      leidas.set(tramo[0], `${rotulo(tramo[0], tramo[tramo.length - 1])}\n${t}`);
      for (const i of tramo) cubiertas.add(i);
    });
  }
  if (!separable) {
    const t = await ocrTolerante({ ...destinoOcr(ocr), bytes, mimeType: 'application/pdf' });
    return t ? { texto: t, aviso: 'El documento tiene páginas escaneadas y se ha transcrito entero por OCR.' } : null;
  }
  if (!cubiertas.size) return null;
  const partes: string[] = [];
  paginas.forEach((p, i) => {
    if (leidas.has(i)) partes.push(leidas.get(i)!);
    else if (!cubiertas.has(i) && p) partes.push(p);
  });
  const n = cubiertas.size;
  const resto = escaneadas.length - elegidas.length;
  const aviso = `${n === 1 ? 'Una página escaneada se ha' : `${n} páginas escaneadas se han`} transcrito por OCR.` +
    (resto > 0 ? ` Otras ${resto} no, por superar el máximo de ${MAX_PAGINAS_OCR_PARCIAL}.` : '');
  return { texto: partes.join('\n').trim(), aviso };
}

/**
 * Las imágenes grandes de un Word que SÍ tiene texto (0.3.0). PROD, Revisor (9-dic-2026, #60): el certificado de la
 * junta pegado como imagen en el borrador no se leía, y el Revisor pedía una mención que el certificado ya cubría. Van
 * al final, rotuladas: el extractor de Word no dice dónde estaba cada imagen. Los logos y membretes se descartan por
 * tamaño (`MINIMO_BYTES_ESCANEO_CON_TEXTO`).
 */
async function ocrDeImagenesConTexto(bytes: Uint8Array, ocr: OcrConfig): Promise<string | null> {
  const imagenes = imagenesIncrustadas(bytes).filter((im) => im.bytes.length >= MINIMO_BYTES_ESCANEO_CON_TEXTO);
  const partes: string[] = [];
  for (const [k, im] of imagenes.entries()) {
    const t = await ocrTolerante({ ...destinoOcr(ocr), bytes: im.bytes, mimeType: im.mime });
    if (t) partes.push(`[Imagen ${k + 1} de ${imagenes.length} incrustada en el documento, transcrita por OCR]\n${t}`);
  }
  return partes.length ? partes.join('\n\n') : null;
}
