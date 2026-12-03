/**
 * ⚠️  AUTO-GENERATED — DO NOT EDIT MANUALLY.
 *
 * Source: docfilling-syntax/docfilling_syntax/parser.py
 * Generator: scripts/gen-ts.py
 *
 * Re-generate with:  python scripts/gen-ts.py
 */

import {
  FIELD_PATTERN,
  SYSTEM_FIELDS,
  CONDITIONAL_PREFIXES,
  INCLUDE_PATTERN,
  HELP_SUFFIX_PATTERN,
} from "./constants";
// ⚠️ PARCHE A MANO — NO QUITAR AL REGENERAR CON gen-ts.py.
import { esPageBreak } from "./page-break";
import { esWordStyle, nombreDeEstilo } from "./word-style";
import { esDirectivaAnexo } from "./annex";
import { esSchemaAct, codigoDeSchemaAct } from "./schema-act";
import { pelarReqDoc, type ReqDecl } from "./req-doc";

// =============================================================================
// FieldType enum
// =============================================================================

export enum FieldType {
  SYSTEM = "system",
  CONDITIONAL = "conditional",
  INCLUDE = "include",
  DEPENDENCY = "dependency",
  MAP_IUI = "map_iui",
  DOCUBOT = "docubot",
  DECLARE = "declare",
  DECLARE_ARRAY = "declare_array",
  COMMENT = "comment",
  TAGS = "tags",
  SUMMARY = "summary",
  INPUT = "input",
  INPUT_FINAL = "input_final",
  EXTRACTED = "extracted",
  EXIT_INCLUDE = "exit_include",
  AUTO = "auto",
  FOR_EACH = "for_each",
  END_FOR = "end_for",
  COUNT = "count",
  LANG = "lang",
  SET = "set",
  ALLOW_UNDECLARED = "allow_undeclared",
  // ⚠️ PARCHE A MANO — NO QUITAR AL REGENERAR CON gen-ts.py.
  // `{{PAGEBREAK}}` (D23). Sin tipo propio caía en EXTRACTED y salía como
  // `[NO DISPONIBLE]`. Ver `src/syntax/page-break.ts`.
  PAGE_BREAK = "page_break",
  // ⚠️ PARCHE A MANO — NO QUITAR AL REGENERAR CON gen-ts.py.
  // `{{WORD_STYLE:Nombre}}`: el estilo de párrafo de la plantilla. Ver
  // `src/syntax/word-style.ts`.
  WORD_STYLE = "word_style",
  // ⚠️ PARCHE A MANO — NO QUITAR AL REGENERAR CON gen-ts.py.
  // `{{SCHEMA_ACT:1104}}` (F1.9): el acto IUI del esquema. Ver `src/syntax/schema-act.ts`.
  SCHEMA_ACT = "schema_act",
  // `{{SCHEMA:ACT=1103 ALIAS …}}` (declaración) y `{{SCHEMA:ACT}}` (lectura), 12-nov-2026. Ver `schema-meta.ts`.
  SCHEMA = "schema",
  // `{{BLOQUEO: texto}}`, 12-nov-2026: impide dar la escritura por buena si su rama está viva. Ver `compose/bloqueos.ts`.
  BLOQUEO = "bloqueo",
  // `{{ANNEX ID}}`, `{{ANNEX_END}}`, `{{WordTemplate: …}}`, `{{NewFile: …}}` (3-dic-2026): el anexo. Ver `annex.ts`.
  ANNEX = "annex",
  UNKNOWN = "unknown",
}

// =============================================================================
// ParsedField interface
// =============================================================================

export interface ParsedField {
  /** Full match including {{ }} */
  raw: string;
  /** Inner content (without {{ }}) */
  content: string;
  fieldType: FieldType;
  /** Field/directive name */
  name: string;
  /** Character offset in source text */
  offset: number;
  /** 1-based line number */
  line: number;
  /** 1-based column number */
  col: number;

  // Type-specific attributes
  /** For INCLUDE: paragraph name */
  includeTarget: string;
  /** For INCLUDE: optional FIELDS:_sfx renaming suffix */
  includeSuffix: string;
  /** For DECLARE :OPTIONS(...): closed value list the AI must pick from */
  extractionOptions: string[];
  /** For SET: the literal value being assigned */
  setValue: string;
  /** For INPUT: description text */
  inputDescription: string;
  /** For INPUT: option list */
  inputOptions: string[];
  /** For DEPENDENCY: law name */
  depName: string;
  /** For DEPENDENCY: URL */
  depUrl: string;
  /** :HELP(file) if present */
  helpFile: string;
  /** For IF_X / ENDIF_X: the "X" part */
  conditionName: string;
  /** For AUTO: list of options */
  autoOptions: string[];
  /** For AUTO: optional hint field name */
  autoHint: string;
  /** For DECLARE: fixed value if =value specified */
  declareValue: string;
  /** For DECLARE: AS TYPE if specified (BOOL/TEXT/NUM/DATE) */
  declareType: string;
  /** For DECLARE: bracketed AI extraction hint, captured from `:[…]`. Surfaced by the wizard as the AI instruction body. */
  declareInstruction: string;
  /** For DECLARE: escrito `DECLARE_UNDEF` — sólo declara si nadie ha dado valor antes (`resolverDeclarados`). El resto
   *  del nodo es el de un DECLARE: `content` llega normalizado a `DECLARE …` y `raw` conserva lo escrito. */
  declareSoloSiIndefinido: boolean;
  /** `:HUMAN_INPUT(…)` (26-nov-2026): como `:INPUT(…)`, pero el dato lo da SIEMPRE una persona; la IA no lo
   *  contesta ni lo propone. El resto del motor lo ve como `:INPUT(…)`. */
  soloPersona: boolean;
  /** For DECLARE / DECLARE ARRAY: lleva algún `:IUI(...)`, que está RETIRADO (W913): el IUI vive
   *  ahora en el catálogo universal y el campo enlaza con él por `:REQ` (plan REQ_CATALOGO_IUI,
   *  DC8). El parser lo sigue pelando para que no ensucie el resto del DECLARE. */
  iuiObsoleto: boolean;
  /** For INPUT/INPUT_FINAL: default value if =value suffix specified */
  inputDefault: string;
  langCode: string;
  tagsList: string[];
  summaryText: string;
  isArray: boolean;
  /** For DECLARE ARRAY: subfield specs (name, type, instruction). */
  arraySubfields: Record<string, string>[];
  forFieldName: string;
  countField: string;
  allowUndeclaredNames: string[];
  /** For DECLARE: leftover tail when the parser fell back to name-only (e.g. ';INPUT(' typo). Surfaced via W055. */
  malformedResidue: string;
  /** For DECLARE / DECLARE ARRAY: `:REQ(…)`, el enlace con el catálogo universal (ver `req-doc.ts`). */
  req: ReqDecl[];
  /** For DECLARE / DECLARE ARRAY: `:DOC(…)`, los tipos de documento de los que sale la respuesta. */
  doc: string[];
  /** `:REQ(…)` / `:DOC(…)` que no se han podido leer. Surfaced via E906. */
  reqDocErrores: string[];
  /** For DECLARE ARRAY: `:REQ` / `:DOC` de cada subcampo, por nombre (en mayúsculas). */
  arraySubfieldsReqDoc: Record<string, { req: ReqDecl[]; doc: string[] }>;
  /** Formatos de salida de una referencia, `{{PRECIO#amount}}` → `["amount"]` (ver `format/formats.ts`). */
  formatos: string[];
}

function createParsedField(partial: Partial<ParsedField> & Pick<ParsedField, "raw" | "content" | "fieldType" | "offset" | "line" | "col">): ParsedField {
  return {
    name: "",
    includeTarget: "",
    includeSuffix: "",
    extractionOptions: [],
    setValue: "",
    inputDescription: "",
    inputOptions: [],
    depName: "",
    depUrl: "",
    helpFile: "",
    conditionName: "",
    autoOptions: [],
    autoHint: "",
    declareValue: "",
    declareType: "",
    declareInstruction: "",
    declareSoloSiIndefinido: false,
    soloPersona: false,
    iuiObsoleto: false,
    inputDefault: "",
    langCode: "",
    tagsList: [],
    summaryText: "",
    isArray: false,
    arraySubfields: [],
    forFieldName: "",
    countField: "",
    allowUndeclaredNames: [],
    malformedResidue: "",
    formatos: [],
    req: [],
    doc: [],
    reqDocErrores: [],
    arraySubfieldsReqDoc: {},
    ...partial,
  };
}

// =============================================================================
// classifyField
// =============================================================================

export function classifyField(content: string): FieldType {
  const upper = content.toUpperCase().trim();

  if (upper.startsWith("SYSTEM:")) return FieldType.SYSTEM;
  if (upper in SYSTEM_FIELDS) return FieldType.SYSTEM;
  // ⚠️ PARCHE A MANO — NO QUITAR AL REGENERAR CON gen-ts.py. Ver lang-section.ts: las marcas no son campos.
  if (/^LANG-(SECTION\s|END$)/.test(upper)) return FieldType.LANG;
  // ⚠️ PARCHE A MANO — NO QUITAR AL REGENERAR CON gen-ts.py. Ver page-break.ts.
  if (esPageBreak(content)) return FieldType.PAGE_BREAK;
  // ⚠️ PARCHE A MANO — NO QUITAR AL REGENERAR CON gen-ts.py. Ver word-style.ts.
  if (esWordStyle(content)) return FieldType.WORD_STYLE;
  // ⚠️ PARCHE A MANO — NO QUITAR AL REGENERAR CON gen-ts.py. Ver annex.ts: las marcas del anexo no son campos.
  if (esDirectivaAnexo(content)) return FieldType.ANNEX;
  // ⚠️ PARCHE A MANO — NO QUITAR AL REGENERAR CON gen-ts.py. Ver schema-act.ts.
  if (esSchemaAct(content)) return FieldType.SCHEMA_ACT;
  // ⚠️ PARCHE A MANO — NO QUITAR AL REGENERAR CON gen-ts.py. Ver schema-meta.ts.
  if (/^SCHEMA\s*:/.test(upper)) return FieldType.SCHEMA;
  // ⚠️ PARCHE A MANO — NO QUITAR AL REGENERAR CON gen-ts.py. Ver bloqueos.ts: no es un campo.
  if (/^(?:ABORT|BLOQUEO)\s*:/.test(upper)) return FieldType.BLOQUEO;
  if (upper.startsWith("COMMENT:")) return FieldType.COMMENT;
  // DECLARE ARRAY must be checked before plain DECLARE (longer-prefix wins).
  if (upper.startsWith("DECLARE ARRAY ") || upper === "DECLARE ARRAY") return FieldType.DECLARE_ARRAY;
  if (upper.startsWith("DECLARE ")) return FieldType.DECLARE;
  if (upper.startsWith("SET ")) return FieldType.SET;
  if (upper === "EXIT_INCLUDE") return FieldType.EXIT_INCLUDE;
  if (upper.startsWith("DEPENDENCY:")) return FieldType.DEPENDENCY;
  if (upper.startsWith("MAP_IUI:")) return FieldType.MAP_IUI;
  if (upper.startsWith("DOCUBOT")) return FieldType.DOCUBOT;
  if (upper.startsWith("AUTO:") || upper.startsWith("AUTO(")) return FieldType.AUTO;

  // Conditionals: IF_FIELD, IF FIELD (space), ELSE, ENDIF, ENDIF_FIELD
  if (CONDITIONAL_PREFIXES.some((p) => upper.startsWith(p))) {
    return FieldType.CONDITIONAL;
  }
  if (/^IF\s+\w/.test(upper)) return FieldType.CONDITIONAL;
  // ⚠️ PARCHE A MANO — NO QUITAR AL REGENERAR CON gen-ts.py.
  // `{{END IF}}` y `{{END_IF}}`: el lenguaje ya aceptaba `{{END FOR}}` y
  // `{{END_FOR}}` junto al canónico `{{ENDFOR}}`, pero de los condicionales
  // sólo `{{ENDIF}}`. No tolerarlo era una asimetría, no una decisión: el
  // bloque no se cerraba y el texto protegido se emitía SIEMPRE (12 casos en
  // 6 ficheros de `_PROD`, medido el 3-oct-2026). Se avisa con W903.
  if (/^END[\s_]+IF$/.test(upper)) return FieldType.CONDITIONAL;

  // INCLUDE (before INPUT check)
  if (upper.startsWith("INCLUDE")) return FieldType.INCLUDE;

  // INPUT / INPUT_FINAL
  if (/:INPUT_FINAL\(/i.test(content)) return FieldType.INPUT_FINAL;
  if (/:INPUT\(/i.test(content)) return FieldType.INPUT;

  // TAGS / SUMMARY / DECLARE_ARRAY / FOR_EACH / END_FOR / COUNT
  if (upper.startsWith("TAGS:")) return FieldType.TAGS;
  if (upper.startsWith("SUMMARY:")) return FieldType.SUMMARY;
  if (upper.startsWith("DECLARE ARRAY ")) return FieldType.DECLARE_ARRAY;
  if (upper.startsWith("FOR EACH ") || upper === "FOR EACH") return FieldType.FOR_EACH;
  // Canonical: ENDFOR (mirrors ENDIF). Legacy END FOR / END_FOR
  // still recognised; validator emits W082 for the legacy forms.
  if (upper === "ENDFOR" || /^END[\s_]+FOR$/i.test(upper)) return FieldType.END_FOR;
  if (upper.startsWith("COUNT(")) return FieldType.COUNT;

  return FieldType.EXTRACTED;
}

// =============================================================================
// Helpers
// =============================================================================

/**
 * Línea y columna (1-based) de un desplazamiento.
 *
 * ⚠️ Con ÍNDICE de inicios de línea y búsqueda binaria, no recontando desde el principio:
 * `parseFields` la llama una vez por campo, y la versión que cortaba el texto y contaba los
 * `\n` en cada llamada era CUADRÁTICA. Medido el 6-oct-2026 con la compraventa 0501
 * expandida (2,7 MB, 1.341 campos): 7,4 s de los 7,6 s de `esquemaDeCampos`, con el
 * proceso de Redactor bloqueado entero mientras tanto (hasta 22 s sin atender a nadie
 * durante una generación). El índice se guarda para el último texto: las llamadas de un
 * mismo análisis comparten texto.
 *
 * ⚠️ Y la caché, a su vez, se quedaba con la cadena VIEJA. `===` entre dos cadenas que no son
 * el mismo objeto compara el contenido entero, así que cuando llegaba otra cadena con el mismo
 * texto (cada generación de Redactor vuelve a expandir el esquema) cada llamada comparaba los
 * megas otra vez: una vez por campo. Medido el 11-nov-2026: `esquemaDeCampos` del 0507,
 * 198 ms la primera vez y 6,4 s las siguientes; `parseFields` de la permuta 0503 (11 MB),
 * 210 ms → 45 s. Ahora `parseFields` calcula su índice por llamada, y la caché se queda con
 * la cadena más reciente: la siguiente comparación es por identidad, sin recorrer el texto.
 */
let indiceDe: { text: string; inicios: number[] } | null = null;
function iniciosDeLinea(text: string): number[] {
  if (indiceDe && indiceDe.text === text) {
    indiceDe.text = text;
    return indiceDe.inicios;
  }
  const inicios = calcularIniciosDeLinea(text);
  indiceDe = { text, inicios };
  return inicios;
}

function calcularIniciosDeLinea(text: string): number[] {
  const inicios = [0];
  for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) inicios.push(i + 1);
  return inicios;
}

export function offsetToLineCol(text: string, offset: number): [number, number] {
  return lineaYColumna(iniciosDeLinea(text), offset);
}

function lineaYColumna(inicios: number[], offset: number): [number, number] {
  // La última línea cuyo inicio es <= offset.
  let lo = 0, hi = inicios.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (inicios[mid] <= offset) lo = mid; else hi = mid - 1;
  }
  return [lo + 1, offset - inicios[lo] + 1];
}

function _scanParenBody(
  text: string,
  marker: string,
  searchFrom = 0,
): { start: number; end: number; body: string } | null {
  const idx = text.toLowerCase().indexOf(marker.toLowerCase(), searchFrom);
  if (idx < 0) return null;
  const openParen = idx + marker.length;
  if (openParen >= text.length || text[openParen] !== "(") return null;
  let depth = 1;
  let i = openParen + 1;
  for (; i < text.length && depth > 0; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")") depth--;
  }
  if (depth !== 0) return null;
  const body = text.slice(openParen + 1, i - 1).trim();
  return { start: idx, end: i, body };
}

function _maybeUnquote(s: string): string {
  const t = s.trim();
  if (
    t.length >= 2 &&
    t[0] === t[t.length - 1] &&
    (t[0] === '"' || t[0] === "'")
  ) {
    return t.slice(1, -1);
  }
  return t;
}

function _splitTopLevelCommas(body: string): string[] {
  const parts: string[] = [];
  let buf = "";
  let quote: string | null = null;
  let depth = 0;
  for (const ch of body) {
    if (quote !== null) {
      buf += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; buf += ch; continue; }
    if (ch === "(") { depth++; buf += ch; continue; }
    if (ch === ")") { if (depth > 0) depth--; buf += ch; continue; }
    if (ch === "," && depth === 0) {
      const chunk = buf.trim();
      if (chunk) parts.push(chunk);
      buf = "";
      continue;
    }
    buf += ch;
  }
  const tail = buf.trim();
  if (tail) parts.push(tail);
  return parts;
}

function _peelIui(
  text: string,
  peelAll = false,
): { text: string; body: string | null } {
  let first: string | null = null;
  for (;;) {
    const m = /:IUI\(/i.exec(text);
    if (!m) break;
    const scan = _scanParenBody(text, ":IUI", m.index);
    if (!scan) break;
    if (first === null) first = scan.body;
    text = text.slice(0, scan.start) + text.slice(scan.end);
    if (!peelAll) break;
  }
  return { text, body: first };
}

// First `:IUI(...)` outside any `(...)` / `[...]` group — the
// array-level path of a DECLARE ARRAY (subfield paths live inside
// the `NAME(...)` list). Mirrors Python `_find_top_level_iui`.
function _findTopLevelIui(
  text: string,
): { start: number; end: number; body: string } | null {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") {
      if (depth > 0) depth--;
    } else if (ch === ":" && depth === 0 && text.slice(i, i + 5).toUpperCase() === ":IUI(") {
      return _scanParenBody(text, ":IUI", i);
    }
  }
  return null;
}

// Mirrors Python `_parse_array_subfields`: comma split respecting
// `[...]` and `(...)`; each entry {name, type, instruction}. A
// subfield `:IUI(...)` (retired, W913) is peeled and dropped.
function _parseArraySubfields(
  body: string,
  reqDoc?: { porSubcampo: Record<string, { req: ReqDecl[]; doc: string[] }>; errores: string[] },
): Record<string, string>[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const c of body) {
    if (c === "[" || c === "(") {
      depth++;
      cur += c;
    } else if (c === "]" || c === ")") {
      depth--;
      cur += c;
    } else if (c === "," && depth === 0) {
      parts.push(cur.trim());
      cur = "";
    } else {
      cur += c;
    }
  }
  if (cur.trim()) parts.push(cur.trim());
  const out: Record<string, string>[] = [];
  for (const raw of parts) {
    if (!raw.trim()) continue;
    // `:REQ(…)` / `:DOC(…)` del subcampo, antes que nada (ver `req-doc.ts`).
    const rd = pelarReqDoc(raw.trim());
    const peel = _peelIui(rd.texto.trim(), true);
    const part = peel.text.trim();
    const m = part.match(/^([\w\u00C0-\u024F]+)(?:\s+AS\s+([\w\u00C0-\u024F]+))?(?:\s*:\[([^\]]*)\])?/i);
    if (!m) continue;
    const entry: Record<string, string> = {
      name: m[1].toUpperCase(),
      type: (m[2] || "TEXT").toUpperCase(),
      instruction: m[3] || "",
    };
    if (reqDoc) {
      if (rd.req.length || rd.doc.length) reqDoc.porSubcampo[entry.name] = { req: rd.req, doc: rd.doc };
      reqDoc.errores.push(...rd.errores);
    }
    out.push(entry);
  }
  return out;
}

// =============================================================================
// parseFields
// =============================================================================

/** Una referencia a un campo (con o sin `SYSTEM:`, con o sin `:[instrucción]`) seguida de `#formato…`. */
const REFERENCIA_CON_FORMATO = /^(?:SYSTEM:)?[\w.\u00C0-\u024F]+(?::\[[^\]]*\])?\s*#\s*[A-Za-z_]+(?:\s*#\s*[A-Za-z_]+)*$/i;

export function parseFields(text: string): ParsedField[] {
  const fields: ParsedField[] = [];
  // El índice de líneas, una vez por llamada y sin pasar por la caché global (ver
  // `iniciosDeLinea`): ese era el camino de los 6–45 s del 11-nov-2026.
  const inicios = calcularIniciosDeLinea(text);

  // Reset lastIndex for global regex
  const re = new RegExp(FIELD_PATTERN.source, "g");

  let m: RegExpExecArray | null;
  // CADA DIRECTIVA DISTINTA SE ANALIZA UNA VEZ (15-nov-2026). Un esquema expandido repite los mismos párrafos: la
  // compraventa 0501 tiene 29.684 directivas y sólo 5.563 distintas. Lo que sale de una directiva depende sólo de su
  // texto (`raw`), así que se analiza la primera vez y las demás son copias con su posición. Cada campo devuelto es un
  // objeto propio, como antes: quien llama puede modificarlo. En los 256 esquemas, el mismo resultado en la mitad de tiempo.
  const analizadas = new Map<string, ParsedField>();
  while ((m = re.exec(text)) !== null) {
    const raw = m[0];
    let modelo = analizadas.get(raw);
    if (!modelo) {
      modelo = analizarDirectiva(raw, m[1]);
      analizadas.set(raw, modelo);
    }
    const pf = copiaDeCampo(modelo);
    pf.offset = m.index;
    [pf.line, pf.col] = lineaYColumna(inicios, m.index);
    fields.push(pf);
  }

  return fields;
}

/** Copia propia de un campo analizado: sus listas y objetos no se comparten con el modelo. */
function copiaDeCampo(modelo: ParsedField): ParsedField {
  const pf = { ...modelo } as Record<string, unknown>;
  for (const k in pf) {
    const v = pf[k];
    if (v === null || typeof v !== "object") continue;
    // Casi todo son listas de textos (vacías la mayoría): se copian sin bajar por cada elemento.
    pf[k] = Array.isArray(v)
      ? v.length === 0 ? [] : v.map((e) => (e !== null && typeof e === "object" ? copiaProfunda(e) : e))
      : copiaProfunda(v);
  }
  return pf as unknown as ParsedField;
}

function copiaProfunda<T>(x: T): T {
  if (Array.isArray(x)) return x.map(copiaProfunda) as T;
  if (x !== null && typeof x === "object") {
    const o: Record<string, unknown> = {};
    for (const k of Object.keys(x)) o[k] = copiaProfunda((x as Record<string, unknown>)[k]);
    return o as T;
  }
  return x;
}

/** Una directiva `{{…}}` analizada, sin posición (`offset`, `line`, `col` a 0: los pone `parseFields`). */
function analizarDirectiva(raw: string, interior: string): ParsedField {
  let content = interior.trim();
  const offset = 0;
  // Formatos de salida: `{{PRECIO#amount}}`, `{{SYSTEM:FECHA#date_words}}`,
  // `{{PRECIO:[instrucción]#amount}}`. Sólo en una REFERENCIA a un campo: se clasifica y se
  // nombra sin ellos (el campo es PRECIO, no «PRECIO#amount»).
  let formatos: string[] = [];
  if (REFERENCIA_CON_FORMATO.test(content)) {
    const i = content.indexOf("#", content.lastIndexOf("]") + 1);
    formatos = content.slice(i + 1).split("#").map((x) => x.trim().toLowerCase()).filter(Boolean);
    content = content.slice(0, i).trim();
  }
  const line = 0, col = 0; // la posición la pone `parseFields` en cada copia
  // `DECLARE_UNDEF X…` es un DECLARE que sólo vale si X no tiene valor todavía: se lee como
  // DECLARE (mismas formas) y se marca. Ver `resolverDeclarados` en compose/engine.ts.
  const undef = /^DECLARE_UNDEF\s+/i.exec(content);
  if (undef) content = "DECLARE " + content.slice(undef[0].length);

  // `:HUMAN_INPUT(` se lee como `:INPUT(` y se marca: así el resto del parser, el validador y el compositor lo
  // tratan igual que un INPUT (opciones, tipo, E050, divergencias…) y sólo cambia quién lo contesta.
  const humano = /:HUMAN_INPUT\(/i.test(content);
  if (humano) content = content.replace(/:HUMAN_INPUT\(/gi, ":INPUT(");

  const ftype = classifyField(content);
  const pf = createParsedField({
    raw,
    content,
    fieldType: ftype,
    offset,
    line,
    col,
  });
  pf.formatos = formatos;
  pf.declareSoloSiIndefinido = !!undef;
  pf.soloPersona = humano;

  const upper = content.toUpperCase().trim();

  // --- :HELP suffix (can appear on any directive) ---
  const helpMatch = HELP_SUFFIX_PATTERN.exec(content);
  if (helpMatch) {
    pf.helpFile = helpMatch[1].trim();
  }

  // --- Populate type-specific attributes ---
  switch (ftype) {
    case FieldType.SYSTEM:
      pf.name = upper.startsWith("SYSTEM:")
        ? content.slice(7).trim()
        : content.trim();
      break;

    case FieldType.CONDITIONAL: {
      const condMatch = upper.match(/^(?:END)?IF[_ ]([\w\u00C0-\u024F]+)|^ELSE[_ ]([\w\u00C0-\u024F]+)/);
      if (condMatch) {
        pf.conditionName = (condMatch[1] || condMatch[2] || "").trim();
      }
      pf.name = content.trim();
      break;
    }

    case FieldType.SET: {
      // SET NAME=value  /  SET NAME="value with spaces"
      // Imperative assignment applied at compose time (see
      // composer.processSets). Position-sensitive: lives only
      // in IF branches that survive evaluation.
      const setMatch = content.match(/^SET\s+([\w\u00C0-\u024F]+)\s*=\s*(?:"([^"]*)"|(\S[\s\S]*?))\s*$/i);
      if (setMatch) {
        pf.name = setMatch[1];
        pf.setValue = setMatch[2] !== undefined
          ? setMatch[2]
          : (setMatch[3] || "").trim();
      } else {
        const nameOnly = content.match(/^SET\s+([\w\u00C0-\u024F]+)/i);
        pf.name = nameOnly ? nameOnly[1] : content.trim();
      }
      break;
    }

    // ⚠️ PARCHE A MANO — NO QUITAR AL REGENERAR CON gen-ts.py.
    case FieldType.WORD_STYLE: {
      pf.name = nombreDeEstilo(content) ?? "";
      break;
    }

    // ⚠️ PARCHE A MANO — NO QUITAR AL REGENERAR CON gen-ts.py.
    case FieldType.SCHEMA_ACT: {
      pf.name = codigoDeSchemaAct(content) ?? "";
      break;
    }

    // ⚠️ PARCHE A MANO — NO QUITAR AL REGENERAR CON gen-ts.py. `SCHEMA:ACT`, la clave (declarada o leída).
    case FieldType.SCHEMA: {
      pf.name = "SCHEMA:" + (upper.match(/^SCHEMA\s*:\s*([A-Z_]\w*)/)?.[1] ?? "");
      break;
    }

    // ⚠️ PARCHE A MANO — NO QUITAR AL REGENERAR CON gen-ts.py.
    case FieldType.BLOQUEO: {
      pf.name = /^\s*BLOQUEO/i.test(pf.content) ? "BLOQUEO" : "ABORT";
      break;
    }

    case FieldType.INCLUDE: {
      const incMatch = content.match(INCLUDE_PATTERN);
      if (incMatch) {
        pf.includeTarget = incMatch[1];
        if (incMatch[2]) pf.includeSuffix = incMatch[2];
        pf.name = `INCLUDE ${pf.includeTarget}`;
      } else {
        pf.name = content.trim();
      }
      break;
    }

    case FieldType.DEPENDENCY: {
      const parts = content.split(":");
      pf.depName = parts.length > 1 ? parts[1].trim() : "";
      pf.depUrl = parts.length > 2 ? parts.slice(2).join(":").trim() : "";
      pf.name = content.trim();
      break;
    }

    case FieldType.INPUT:
    case FieldType.INPUT_FINAL: {
      // Match the head only; scan forward with a paren counter to
      // find the matching close. The prompt may contain nested
      // parens (e.g. "¿Caso especial (firma fuera)?") and a naive
      // `[^)]+` stops at the first `)` and silently drops the
      // `|options` tail.
      const inpHead = content.match(/^([^:]+):(INPUT(?:_FINAL)?)\(/i);
      if (inpHead) {
        pf.name = inpHead[1].trim();
        const openIdx = inpHead.index! + inpHead[0].length;
        let depth = 1;
        let i = openIdx;
        for (; i < content.length && depth > 0; i++) {
          if (content[i] === "(") depth++;
          else if (content[i] === ")") depth--;
        }
        if (depth === 0) {
          const inpBody = content.slice(openIdx, i - 1).trim();
          const pipeIdx = inpBody.indexOf("|");
          if (pipeIdx >= 0) {
            pf.inputDescription = inpBody.slice(0, pipeIdx).trim();
            // Quote-aware split — commas inside `"…"` are part of
            // the option, not separators.
            pf.inputOptions = _splitTopLevelCommas(
              inpBody.slice(pipeIdx + 1),
            ).map(_maybeUnquote);
          } else {
            pf.inputDescription = inpBody;
          }
          // Optional default-value suffix after `)`. Two
          // equivalent forms accepted:
          //   • `=value`            — short (quoted or bare)
          //   • `:DEFAULT(value)`   — explicit (parens may
          //                          contain spaces / commas)
          // Either may precede a trailing `:HELP(...)`.
          const tail = content.slice(i);
          const defMatch = tail.match(/^\s*=\s*(?:"([^"]*)"|([^\s:]+))/);
          if (defMatch) {
            pf.inputDefault = defMatch[1] !== undefined ? defMatch[1] : defMatch[2];
          } else {
            // `:DEFAULT(value)` — paren-counted so values may
            // contain nested parens (e.g. "Obtenida (CCDG)").
            const lead = tail.match(/^\s*/)![0].length;
            const scan = _scanParenBody(tail, ":DEFAULT", lead);
            if (scan && scan.start === lead) {
              pf.inputDefault = _maybeUnquote(scan.body);
            }
          }
        } else {
          pf.name = content.trim();
        }
      } else {
        pf.name = content.trim();
      }
      break;
    }

    case FieldType.EXTRACTED: {
      // Strip operator suffixes like ==, !=, :
      const bare = content.split("==")[0].split("!=")[0].split(":")[0].trim();
      pf.name = bare;
      break;
    }

    case FieldType.DECLARE: {
      // Supports:
      //   DECLARE NAME
      //   DECLARE NAME=value  /  DECLARE NAME="value with spaces"
      //   DECLARE NAME AS TYPE
      //   DECLARE NAME AS TYPE=value  /  DECLARE NAME AS TYPE:[instruction]
      //   DECLARE NAME:INPUT(prompt|opts) [:HELP(...)]
      //   DECLARE NAME:INPUT_FINAL(...) [:HELP(...)]
      //     — inputDescription / inputOptions land on the DECLARE
      //       node so the wizard can pick them up at the field's
      //       first use site (placeholder or IF), keeping order
      //       aligned with the document body rather than the
      //       DECLARE block at the top of an include.
      let inputDeclHandled = false;
      // `:REQ(…)` / `:DOC(…)` — enlace con el catálogo universal. Se pelan
      // lo primero: el `=valor` genérico de abajo se comería el `=` de su
      // mapa (`Urbana=TRUE`) y el campo caería a W055. Ver `req-doc.ts`.
      const reqDoc = pelarReqDoc(content);
      pf.req = reqDoc.req;
      pf.doc = reqDoc.doc;
      pf.reqDocErrores = reqDoc.errores;
      // `:IUI(path)` — IU2007 mapping for the CTN XML. Peeled
      // off first (any position among the suffixes, INPUT form
      // included) so the rest of the parse never sees it.
      const iuiPeel = _peelIui(reqDoc.texto, true);
      let declContent = iuiPeel.text;
      if (iuiPeel.body !== null) pf.iuiObsoleto = true;
      // `:[instrucción]` y `:INPUT(…)` en CUALQUIER orden (9-oct-2026). La forma INPUT de abajo
      // exige `:INPUT(` justo tras el nombre, así que `DECLARE X:[instr]:INPUT(…)` —que la
      // biblioteca usa, p. ej. TIPO_FINCA_PH— perdía la pregunta y sus opciones (caía a W055), y
      // `DECLARE X:INPUT(…):[instr]` perdía la instrucción. Con `:INPUT(` presente, la
      // instrucción se pela antes (sólo fuera de paréntesis: la pregunta puede llevar corchetes).
      if (/:INPUT(?:_FINAL)?\(/i.test(declContent)) {
        let prof = 0;
        for (let i = 0; i < declContent.length; i++) {
          const ch = declContent[i];
          if (ch === "(") prof++;
          else if (ch === ")" && prof > 0) prof--;
          else if (ch === ":" && prof === 0 && declContent[i + 1] === "[") {
            const fin = declContent.indexOf("]", i + 2);
            if (fin < 0) break;
            pf.declareInstruction = declContent.slice(i + 2, fin).trim();
            declContent = declContent.slice(0, i) + declContent.slice(fin + 1);
            break;
          }
        }
      }
      // Allow optional `AS TYPE` before `:INPUT(...)`, e.g.
      //   DECLARE FOO AS BOOL:INPUT(prompt|opts)
      // The captured type is preserved on the node so the
      // wizard / writer can pick it up alongside the prompt
      // and options.
      const inputDeclHead = declContent.match(
        /^DECLARE\s+([\w\u00C0-\u024F]+)(?:\s+AS\s+([\w\u00C0-\u024F]+))?\s*:(INPUT(?:_FINAL)?)\(/i,
      );
      if (inputDeclHead) {
        const openIdx = inputDeclHead.index! + inputDeclHead[0].length;
        let depth = 1;
        let i = openIdx;
        for (; i < declContent.length && depth > 0; i++) {
          if (declContent[i] === "(") depth++;
          else if (declContent[i] === ")") depth--;
        }
        if (depth === 0) {
          pf.name = inputDeclHead[1];
          if (inputDeclHead[2]) pf.declareType = inputDeclHead[2].toUpperCase();
          const inpBody = declContent.slice(openIdx, i - 1).trim();
          const pipeIdx = inpBody.indexOf("|");
          if (pipeIdx >= 0) {
            pf.inputDescription = inpBody.slice(0, pipeIdx).trim();
            // Quote-aware split — commas inside `"…"` are part of
            // the option, not separators.
            pf.inputOptions = _splitTopLevelCommas(
              inpBody.slice(pipeIdx + 1),
            ).map(_maybeUnquote);
          } else {
            pf.inputDescription = inpBody;
          }
          // Optional default-value suffix after `)` — short
          // (`=value`) or explicit (`:DEFAULT(value)`).
          const tail = declContent.slice(i);
          const defMatch = tail.match(/^\s*=\s*(?:"([^"]*)"|([^\s:]+))/);
          if (defMatch) {
            pf.inputDefault = defMatch[1] !== undefined ? defMatch[1] : defMatch[2];
          } else {
            // `:DEFAULT(value)` — paren-counted so values may
            // contain nested parens (e.g. "Obtenida (CCDG)").
            const lead = tail.match(/^\s*/)![0].length;
            const scan = _scanParenBody(tail, ":DEFAULT", lead);
            if (scan && scan.start === lead) {
              pf.inputDefault = _maybeUnquote(scan.body);
            }
          }
          inputDeclHandled = true;
        }
      }
      if (!inputDeclHandled) {
        // DECLARE NAME [AS TYPE] supports any combination of
        // suffixes (peeled individually, any order):
        //   :[instruction]        — AI extraction hint
        //   :OPTIONS(a, b, c)     — closed value list (combo
        //                            in wizard, constraint for AI)
        //   =value | :DEFAULT(value)
        //                          — preselected default
        //
        // After peeling, the leftover must be exactly the head
        // (`DECLARE NAME [AS TYPE]`); anything else is malformed
        // and falls through to the name-only fallback.
        let scanContent = declContent;

        const optionsScan = _scanParenBody(scanContent, ":OPTIONS");
        if (optionsScan) {
          // Quote-aware split — commas inside `"…"` keep the
          // option intact instead of fragmenting it.
          pf.extractionOptions = _splitTopLevelCommas(
            optionsScan.body,
          ).map(_maybeUnquote);
          scanContent =
            scanContent.slice(0, optionsScan.start) +
            scanContent.slice(optionsScan.end);
        }

        const explicitDefaultScan = _scanParenBody(scanContent, ":DEFAULT");
        let explicitDefaultValue: string | undefined;
        if (explicitDefaultScan) {
          // Unquote so `:DEFAULT("Sí, foo")` matches its
          // corresponding (also unquoted) OPTIONS entry.
          explicitDefaultValue = _maybeUnquote(explicitDefaultScan.body);
          scanContent =
            scanContent.slice(0, explicitDefaultScan.start) +
            scanContent.slice(explicitDefaultScan.end);
        }

        // Unquoted value stops at `:` so a trailing
        // `:[instr]`/`:OPTIONS(...)`/`:HELP(...)` doesn't get
        // gobbled into the default. Quoted values may contain
        // `:` between the quotes.
        //
        // Special case: when `:OPTIONS(…)` was already extracted,
        // the `=value` may name a multi-word option (e.g.
        // `:OPTIONS(Persona Física Única,…)=Persona Física Única`).
        // The narrow regex captures only `Persona`, breaks
        // `headMatch`, and silently drops the default. Try
        // matching `=` against the parsed options first,
        // longest-first so an option that's a prefix of another
        // (`Persona` vs `Persona Física Única`) never wins wrongly.
        let eqValueMatch: RegExpMatchArray | null = null;
        let capturedEqValue: string | undefined;
        if (pf.extractionOptions.length > 0) {
          const sortedOpts = [...pf.extractionOptions].sort(
            (a, b) => b.length - a.length,
          );
          for (const opt of sortedOpts) {
            const optEsc = opt.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const m = scanContent.match(new RegExp("=\\s*" + optEsc));
            if (m) {
              eqValueMatch = m;
              capturedEqValue = opt;
              scanContent =
                scanContent.slice(0, m.index!) +
                scanContent.slice(m.index! + m[0].length);
              break;
            }
          }
        }
        if (eqValueMatch === null) {
          eqValueMatch = scanContent.match(/=\s*(?:"([^"]*)"|([^\s:]+))/);
          if (eqValueMatch) {
            capturedEqValue =
              eqValueMatch[1] !== undefined ? eqValueMatch[1] : eqValueMatch[2];
            scanContent =
              scanContent.slice(0, eqValueMatch.index!) +
              scanContent.slice(eqValueMatch.index! + eqValueMatch[0].length);
          }
        }

        const instrMatch = scanContent.match(/:\[([^\]]+)\]/);
        if (instrMatch) {
          // Stash the bracketed instruction so consumers don't
          // need to re-scan `content` with a regex that may
          // not anticipate trailing suffixes after `]`.
          pf.declareInstruction = instrMatch[1].trim();
          scanContent =
            scanContent.slice(0, instrMatch.index!) +
            scanContent.slice(instrMatch.index! + instrMatch[0].length);
        }

        const headMatch = scanContent.match(
          /^DECLARE\s+([\w\u00C0-\u024F]+)(?:\s+AS\s+([\w\u00C0-\u024F]+))?\s*$/i,
        );
        if (headMatch) {
          pf.name = headMatch[1];
          if (headMatch[2]) pf.declareType = headMatch[2].toUpperCase();
          let captured: string | undefined;
          if (capturedEqValue !== undefined) {
            captured = capturedEqValue;
          } else if (explicitDefaultValue !== undefined) {
            captured = explicitDefaultValue;
          }
          if (captured !== undefined) {
            // With OPTIONS → wizard-preselect (input_default).
            // Without → fixed value (composer-substituted).
            if (pf.extractionOptions.length > 0) {
              pf.inputDefault = captured;
            } else {
              pf.declareValue = captured;
            }
          }
          // instruction text remains accessible via `content`
        } else {
          // Malformed DECLARE — extract just the name so
          // downstream name-keyed bookkeeping (wizard scope,
          // required_fields, etc.) still matches. Without
          // this, `pf.name` would hold the whole malformed
          // content blob and silently mismatch references.
          // We also stash the leftover so the validator
          // (W055) can surface it as a warning.
          const nameOnly = declContent.match(/^DECLARE\s+([\w\u00C0-\u024F]+)/i);
          if (nameOnly) {
            pf.name = nameOnly[1];
            const tail = declContent.slice(nameOnly[0].length);
            const typeMatch = tail.match(/\bAS\s+([\w\u00C0-\u024F]+)\b/i);
            if (typeMatch) pf.declareType = typeMatch[1].toUpperCase();
          } else {
            pf.name = content.trim();
          }
          // Strip `DECLARE NAME [AS TYPE]` from `scanContent`
          // (which has had any successfully-peeled suffixes
          // already removed); the remainder is the unparseable
          // tail that surfaces to W055.
          const headStrip = scanContent.match(
            /^\s*DECLARE\s+[\w\u00C0-\u024F]+(?:\s+AS\s+[\w\u00C0-\u024F]+)?\s*/i,
          );
          const residue = headStrip
            ? scanContent.slice(headStrip[0].length)
            : scanContent;
          pf.malformedResidue = residue.trim();
        }
      }
      break;
    }

    case FieldType.MAP_IUI: {
      const parts = content.split(":");
      pf.name = parts.length > 1 ? parts[1].trim() : content.trim();
      break;
    }

    case FieldType.AUTO: {
      const autoMatch = content.match(/^AUTO(?:\(([^)]*)\))?:(.*)/i);
      if (autoMatch) {
        pf.autoHint = (autoMatch[1] || "").trim();
        pf.autoOptions = autoMatch[2].split("|");
        pf.name = content.trim();
      } else {
        pf.name = content.trim();
      }
      break;
    }

    case FieldType.FOR_EACH: {
      const feMatch = content.match(/^FOR\s+EACH\s+([\w\u00C0-\u024F]+)\s+IN\s+([\w\u00C0-\u024F]+)/i);
      if (feMatch) {
        pf.name = feMatch[1].toUpperCase();
        pf.forFieldName = feMatch[2].toUpperCase();
      } else {
        pf.name = content.trim();
      }
      break;
    }

    case FieldType.END_FOR:
      // Canonical name (mirrors ENDIF). Parser normalises legacy
      // "END FOR" / "END_FOR" to "ENDFOR" for consistency.
      pf.name = "ENDFOR";
      break;

    case FieldType.COUNT: {
      const countMatch = content.match(/^COUNT\s*\(\s*([\w\u00C0-\u024F]+)\s*\)/i);
      if (countMatch) {
        pf.countField = countMatch[1].toUpperCase();
        pf.name = `COUNT(${pf.countField})`;
      } else {
        pf.name = content.trim();
      }
      break;
    }

    case FieldType.DECLARE_ARRAY: {
      // `:IUI(...)` (FASE 32 / A9) — the array-level one points at
      // the repeated element (`…/SUJS/SUJ`); each subfield hangs
      // from it by name (`…/SUJ[n]/NOMBRE`) unless it declares its
      // own relative path (`NOMBRE:IUI(PER/NOM)`).
      let rest = content.replace(/^DECLARE\s+ARRAY\s+/i, "").trim();
      pf.isArray = true;
      // `:REQ(…)` / `:DOC(…)` de la lista (fuera de `NOMBRE(…)`); los de
      // cada subcampo los recoge `_parseArraySubfields`.
      const reqDocArray = pelarReqDoc(rest, { soloNivelSuperior: true });
      rest = reqDocArray.texto.trim();
      pf.req = reqDocArray.req;
      pf.doc = reqDocArray.doc;
      pf.reqDocErrores = reqDocArray.errores;
      const topIui = _findTopLevelIui(rest);
      if (topIui) {
        pf.iuiObsoleto = true;
        rest = (rest.slice(0, topIui.start) + rest.slice(topIui.end)).trim();
      }
      const nameMatch = rest.match(/^([\w\u00C0-\u024F]+)/);
      if (nameMatch) {
        pf.name = nameMatch[1].toUpperCase();
        let tail = rest.slice(nameMatch[0].length);
        // Subfield list NAME(...) — paren-counted so a subfield's
        // `:IUI(...)` doesn't close the list early.
        const sfOpen = tail.match(/^\s*\(/);
        if (sfOpen) {
          let depth = 1;
          let i = sfOpen[0].length;
          for (; i < tail.length && depth > 0; i++) {
            if (tail[i] === "(") depth++;
            else if (tail[i] === ")") depth--;
          }
          if (depth === 0) {
            const porSub = { porSubcampo: pf.arraySubfieldsReqDoc, errores: pf.reqDocErrores };
            const lista = tail.slice(sfOpen[0].length, i - 1);
            if (/:IUI\(/i.test(lista)) pf.iuiObsoleto = true;
            pf.arraySubfields = _parseArraySubfields(lista, porSub);
            tail = tail.slice(i);
          }
        }
        // Any `:IUI` left (e.g. inside `:[…]`) can't be applied.
        const stray = _peelIui(tail, true);
        tail = stray.text;
        if (stray.body !== null) pf.iuiObsoleto = true;
        // Optional AS TYPE / :[instr] / =value tail
        tail = tail.trim();
        const asTail = tail.match(/^AS\s+([\w\u00C0-\u024F]+)(.*)$/i);
        if (asTail) {
          pf.declareType = asTail[1].toUpperCase();
          tail = (asTail[2] || "").trim();
        }
        // Pull out :[instruction] before parsing =value so the
        // bracketed body doesn't get folded into the fixed value.
        const arrInstrMatch = tail.match(/:\[([^\]]+)\]/);
        if (arrInstrMatch) {
          pf.declareInstruction = arrInstrMatch[1].trim();
          tail = (
            tail.slice(0, arrInstrMatch.index!) +
            tail.slice(arrInstrMatch.index! + arrInstrMatch[0].length)
          ).trim();
        }
        const eqTail = tail.match(/^=\s*(.+)$/);
        if (eqTail) {
          pf.declareValue = eqTail[1].trim();
        }
      } else {
        pf.name = rest.toUpperCase();
      }
      break;
    }

    default:
      pf.name = content.trim();
  }

  return pf;
}
