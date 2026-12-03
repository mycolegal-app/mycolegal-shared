// Comprobaciones del validador que el generador NO emite.
//
// POR QUÉ ESTE FICHERO EXISTE
//
// `src/syntax/validator.ts` se genera desde `docfilling_syntax/validator.py` con
// `gen-ts.py`, pero el generador no cubre todas sus comprobaciones: el Python
// conoce 51 códigos de diagnóstico y el TS generado 37. Verificado el 2-oct-2026
// contra los 1.727 markdown de producción: de ahí salían 72 de las 77
// divergencias, y `gen-ts.py --check` daba verde — el guardia comprueba que lo
// generado coincida con lo que el generador produciría, NO que el generador
// cubra todo lo que hace el Python.
//
// Estas tres funciones son el port fiel de las que faltaban. Van APARTE y no
// dentro de `validator.ts` precisamente para que una regeneración no se las
// lleve por delante. El punto de entrada público es `validate.ts`.
//
// Lo que NO está aquí, a propósito, porque no es de un solo fichero y
// `validateText(texto)` no puede decidirlo: `E000`/`W000` (lectura de fichero),
// `E030` (INCLUDE que no resuelve) y `E031` (ciclos) necesitan la biblioteca; y
// `W050`/`W051` (mismo campo con tipos u opciones distintas) son cross-file —
// comparan ocurrencias del MISMO nombre en VARIOS ficheros.

// RANGO DE CÓDIGOS PROPIO: `W9xx` / `E9xx`.
//
// Desde el 2-oct-2026 este paquete evoluciona libre del motor Python (D25 del
// plan), así que puede añadir comprobaciones que allí no existen. Para que
// nunca choquen con su numeración —que usa W0xx–W1xx y E0xx–E1xx— las nuestras
// viven en el rango 900+. El Python no tiene ningún W9xx/E9xx (comprobado).

import { esFormato, FORMATOS } from '../format/formats';
import { FieldType, offsetToLineCol, parseFields, type ParsedField } from './parser';
import {
  CLAVES_SCHEMA, clavesLeidas, comparacionesSchema, declaracionesSchema, elementosNoPedidos, problemaDeLiteral, problemaDeValor,
  type DeclaracionSchema,
} from './schema-meta';
import { Severity, extractIfFieldRefs, type Diagnostic } from './validator';

// Los tipos y sus sinónimos viven en `declare-types.ts`.
import { tipoAceptado, tipoCanonico, TIPOS_CANONICOS } from './declare-types';
import { esPageBreakHeredado, PAGEBREAK_DIRECTIVA } from './page-break';
import { directivaAnexo, RE_ID_ANEXO } from './annex';
import type { ReqDecl } from './req-doc';
import type { CatalogoReq } from '../ports/catalogo';
import { normalizarValor } from '../fields/req';

/** @deprecated Usa `TIPOS_CANONICOS` de `declare-types.ts`. */
export const DECLARE_TYPES = TIPOS_CANONICOS;

function diag(
  line: number,
  col: number,
  length: number,
  severity: Severity,
  code: string,
  message: string,
): Diagnostic {
  return { line, col, endLine: line, endCol: col + length, severity, code, message };
}

/**
 * `{{SET NOMBRE=valor}}`.
 *
 * - **E110** SET malformado (sin `=`, sin nombre…).
 * - **W110** SET sobre un campo de sistema: el composer sólo honra la asignación
 *   dentro del ámbito de su propia plantilla; fuera, los valores auto-calculados
 *   (DIA/MES/FECHA…) se reinyectan y ganan.
 */
export function checkSetDirectives(
  fields: ParsedField[],
  clavesDeSistema: Set<string>,
): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const f of fields) {
    if (f.fieldType !== FieldType.SET) continue;
    const contenido = f.content.trim();
    if (!/^SET\s+\w+\s*=/i.test(contenido)) {
      out.push(
        diag(f.line, f.col, f.raw.length, Severity.ERROR, 'E110',
          'SET malformado — sintaxis: {{SET NOMBRE=valor}} o {{SET NOMBRE="valor con espacios"}}'),
      );
      continue;
    }
    if (f.name && clavesDeSistema.has(f.name.toUpperCase())) {
      out.push(
        diag(f.line, f.col, f.raw.length, Severity.WARNING, 'W110',
          `SET sobre campo de sistema '${f.name}' — los valores auto-computados (DIA/MES/FECHA/...) se reinyectan al componer`),
      );
    }
  }
  return out;
}

/**
 * Equilibrio `FOR EACH` / `ENDFOR`, con pila para soportar anidamiento.
 *
 * - **E060** FOR EACH sin ENDFOR · **E061** ENDFOR sin FOR EACH
 * - **W082** forma de cierre no canónica (`{{END FOR}}`, `{{END_FOR}}`): el
 *   parser normaliza `name` a `ENDFOR`, así que se mira el contenido crudo.
 */
export function checkForEachBalance(fields: ParsedField[]): Diagnostic[] {
  const out: Diagnostic[] = [];
  const pila: ParsedField[] = [];
  for (const f of fields) {
    if (f.fieldType === FieldType.FOR_EACH) {
      pila.push(f);
    } else if (f.fieldType === FieldType.END_FOR) {
      if (f.content.toUpperCase().trim() !== 'ENDFOR') {
        const d = diag(f.line, f.col, f.raw.length, Severity.WARNING, 'W082',
          'Forma no canónica de cierre de bucle — prefiera {{ENDFOR}}');
        d.fix = { title: 'Migrar a {{ENDFOR}}', replacement: '{{ENDFOR}}' };
        out.push(d);
      }
      if (pila.length) pila.pop();
      else {
        out.push(diag(f.line, f.col, f.raw.length, Severity.ERROR, 'E061',
          'ENDFOR sin FOR EACH correspondiente'));
      }
    }
  }
  for (const f of pila) {
    out.push(diag(f.line, f.col, f.raw.length, Severity.ERROR, 'E060',
      `FOR EACH IN ${f.forFieldName} sin ENDFOR correspondiente`));
  }
  return out;
}

/**
 * Sintaxis de `DECLARE ARRAY` y referencias de `FOR EACH`.
 *
 * - **E070** tipo principal inválido · **E071** subcampo con tipo inválido
 * - **W070** DECLARE ARRAY sin instrucción de extracción, valor fijo ni subcampos
 * - **W071** FOR EACH que apunta a algo que no está declarado como DECLARE ARRAY
 *
 * (El Python calcula aquí un conjunto `plain_declares` que no usa; no se porta.)
 */
export function checkDeclareArraySyntax(fields: ParsedField[]): Diagnostic[] {
  const out: Diagnostic[] = [];
  const arraysDeclarados = new Set<string>();

  for (const f of fields) {
    if (f.fieldType !== FieldType.DECLARE_ARRAY) continue;
    arraysDeclarados.add(f.name.toUpperCase());

    if (f.declareType && !tipoAceptado(f.declareType)) {
      out.push(diag(f.line, f.col, f.raw.length, Severity.ERROR, 'E070',
        `DECLARE ARRAY ${f.name}: tipo '${f.declareType}' inválido. Válidos: ${[...TIPOS_CANONICOS].sort().join(', ')}`));
    }
    for (const sf of f.arraySubfields) {
      if (sf.type && !tipoAceptado(sf.type)) {
        out.push(diag(f.line, f.col, f.raw.length, Severity.ERROR, 'E071',
          `DECLARE ARRAY ${f.name}: subcampo '${sf.name}' tiene tipo inválido '${sf.type}'`));
      }
    }
    const tieneInstruccion = f.content.includes(':[');
    const tieneValorFijo = Boolean(f.declareValue);
    const tieneSubcampos = f.arraySubfields.length > 0;
    if (!tieneInstruccion && !tieneValorFijo && !tieneSubcampos) {
      out.push(diag(f.line, f.col, f.raw.length, Severity.WARNING, 'W070',
        `DECLARE ARRAY ${f.name} sin instrucción de extracción ni valor fijo`));
    }
  }

  for (const f of fields) {
    if (f.fieldType === FieldType.FOR_EACH && f.forFieldName) {
      if (!arraysDeclarados.has(f.forFieldName.toUpperCase())) {
        out.push(diag(f.line, f.col, f.raw.length, Severity.WARNING, 'W071',
          `FOR EACH IN ${f.forFieldName}: '${f.forFieldName}' no está declarado como DECLARE ARRAY`));
      }
    }
  }
  return out;
}

/**
 * **W900** — un `DECLARE` que lleva a la vez `:INPUT(...)` y `:OPTIONS(...)`.
 *
 * El parser de referencia, con las dos cosas en el mismo DECLARE, **pierde en
 * silencio la lista de opciones Y el valor por defecto** (comprobado en los dos
 * motores el 2-oct-2026; afecta a 4 declaraciones en 2 ficheros de la biblioteca, y
 * su `W053` —«:OPTIONS está vacío»— es el síntoma, no la causa).
 *
 * No hace falta escribirlo dos veces: `:INPUT(pregunta|a,b,c)` ya dice
 * «pregúntalo a una persona y que elija de esta lista». Ésa es la forma buena.
 */
export function checkInputConOptions(fields: ParsedField[]): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const f of fields) {
    if (f.fieldType !== FieldType.DECLARE && f.fieldType !== FieldType.DECLARE_ARRAY) continue;
    const c = f.content.toUpperCase();
    if (!/:(?:HUMAN_)?INPUT\(/.test(c) || !c.includes(':OPTIONS(')) continue;
    const d = diag(f.line, f.col, f.raw.length, Severity.ERROR, 'W900',
      `DECLARE ${f.name}: lleva :INPUT(...) y :OPTIONS(...) a la vez, y así el motor ` +
      'pierde las opciones y el valor por defecto. Usa una sola forma: ' +
      ':INPUT(pregunta|opción 1,opción 2) ya expresa las dos cosas.');
    d.fix = {
      title: 'Fundir :OPTIONS en :INPUT(pregunta|opciones)',
      replacement: '',
    };
    out.push(d);
  }
  return out;
}

/**
 * `E901` — `{{INCLUDE}}` escrito con RUTA, que el lenguaje no admite.
 *
 * **El lenguaje no tiene rutas.** La clase de caracteres del nombre en
 * `INCLUDE_PATTERN` es `[\p{L}\p{N}_]`, que no incluye `/`. Así que
 *
 *     {{INCLUDE FISCALIDAD_CCAA/09_CATALUNA/PARR_EXENCIONES_CATALUNA_EMPRESA}}
 *
 * **no** referencia a `PARR_EXENCIONES_CATALUNA_EMPRESA`: el parser lee el
 * nombre `FISCALIDAD_CCAA`, no lo encuentra, y **el texto de la cláusula
 * desaparece**. Y no da ningún error, porque `{{INCLUDE FISCALIDAD_CCAA}}` es
 * una directiva perfectamente válida — el fallo es de omisión.
 *
 * Tampoco funcionaba en el SaaS: el Python resuelve con `Paragraph.name == name`,
 * coincidencia exacta, sin tocar la ruta.
 *
 * Medido el 2-oct-2026 en `_PROD`: **219 directivas en 40 ficheros**, 211 de
 * ellas con el prefijo `FISCALIDAD_CCAA`, todas colapsando al mismo nombre
 * inexistente. Se corrigieron 428 (contando `_DEV`); esta comprobación existe
 * para que no vuelvan a entrar.
 *
 * Es `E901` y no un aviso porque **siempre** es una errata: no hay ningún caso
 * en que escribir una ruta ahí signifique algo. El arreglo es mecánico —el
 * último segmento, sin `.md`—, así que el editor puede ofrecerlo.
 */
export function checkIncludeConRuta(fields: ParsedField[]): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const f of fields) {
    if (f.fieldType !== FieldType.INCLUDE) continue;
    // Sobre el CONTENIDO crudo, no sobre `includeTarget`: el parser ya ha
    // cortado el nombre en la primera barra, que es justo el problema.
    // Cualquier cosa con una barra: también las rutas RELATIVAS (`../..`), que
    // la primera versión de esta comprobación no cazaba porque exigía que el
    // primer segmento empezara por letra. Son 8 ficheros de `_PROD`, y encima
    // apuntan fuera del árbol, a carpetas del legado.
    // ⚠️ La clase del segmento es UNICODE (`\w` de JS es ASCII, §4.8). La
    // primera versión usaba `[A-Za-z0-9_.]` y se le escapaba
    // `05_Borradores_Párrafos/…` por la **á** — el mismo fallo que ya nos costó
    // los nombres con Ñ, cometido otra vez.
    const m = f.content.match(/^INCLUDE:?\s+((?:\.{1,2}\/|[\w\u00C0-\u024F.]+\/)[^\s}]*)/iu);
    if (!m) continue;
    const ruta = m[1];
    const ultimo = ruta.slice(ruta.lastIndexOf('/') + 1).replace(/\.md$/i, '');
    // Con una ruta relativa el parser no lee ni eso: `..` no es un nombre
    // válido, así que la directiva no referencia nada en absoluto.
    const primer = ruta.slice(0, ruta.indexOf('/'));
    const leido = /^\.{1,2}$/.test(primer) ? '(nada: `..` no es un nombre)' : primer;
    const canonica = `{{INCLUDE ${ultimo}}}`;
    const d = diag(f.line, f.col, f.raw.length, Severity.ERROR, 'E901',
      `INCLUDE con ruta: el lenguaje no admite rutas, así que esto NO incluye ` +
      `'${ultimo}' — el motor lee ${leido === '(nada: \`..\` no es un nombre)' ? leido : `el nombre '${leido}'`}, ` +
      `no lo encuentra, y la cláusula desaparece sin avisar. Escribe ${canonica}.`);
    d.fix = { title: `Dejar sólo el nombre: ${canonica}`, replacement: canonica };
    out.push(d);
  }
  return out;
}

/** Palabras del lenguaje que van seguidas de ESPACIO, nunca de dos puntos, con
 *  la forma correcta para el `fix`. No están aquí las que sí llevan dos puntos
 *  —`COMMENT:`, `DEPENDENCY:`, `MAP_IUI:`, `TAGS:`, `SUMMARY:`, `SYSTEM:`,
 *  `AUTO:`, `HUMAN_ACTION:`— ni `INCLUDE:`, que se tolera y ya avisa con W081. */
const CON_ESPACIO: ReadonlyArray<readonly [RegExp, string]> = [
  [/^DECLARE\s+ARRAY\s*:/i, 'DECLARE ARRAY'],
  [/^DECLARE\s*:/i, 'DECLARE'],
  [/^IF\s*:/i, 'IF'],
  [/^SET\s*:/i, 'SET'],
  [/^FOR\s+EACH\s*:/i, 'FOR EACH'],
];

/**
 * `E902` — palabra del lenguaje escrita con **dos puntos** donde va un espacio.
 *
 * `{{IF: CAMPO}}` **no es un condicional**. `classifyField` exige
 * `/^IF\s+\w/`, así que con los dos puntos la directiva cae en `EXTRACTED` y se
 * trata como un campo de datos llamado «IF: CAMPO». Las consecuencias, las tres
 * silenciosas:
 *
 *   · **la cláusula se emite SIEMPRE**, porque la condición que debía
 *     protegerla no es una condición;
 *   · donde iba la directiva aparece **`[NO DISPONIBLE]`**, porque el campo no
 *     tiene valor;
 *   · el `{{ENDIF}}` de abajo queda huérfano (`E011`).
 *
 * Medido el 3-oct-2026 en `_PROD`: **10 apariciones en 6 ficheros**, de los
 * cuales **5 son los párrafos de reducciones de donación de Cantabria, y están
 * enrutados** — así que toda donación cántabra reclamaba esas reducciones
 * cumpliera o no los requisitos. Lo mismo con `{{DECLARE: X}}` (11 en 2
 * ficheros): el campo nunca se declara y aparece otro fantasma.
 *
 * El validador ya daba pistas —`W056` por el campo sin DECLARE y `E011` por el
 * ENDIF huérfano—, pero ninguna decía lo que pasa de verdad. Esta sí, y trae el
 * arreglo hecho.
 */
export function checkDosPuntosEnPalabraClave(fields: ParsedField[]): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const f of fields) {
    const c = f.content.trim();
    for (const [re, canonica] of CON_ESPACIO) {
      if (!re.test(c)) continue;
      const resto = c.replace(re, '').trim();
      const arreglo = `{{${canonica} ${resto}}}`;
      const d = diag(f.line, f.col, f.raw.length, Severity.ERROR, 'E902',
        `'${canonica}' va seguido de un ESPACIO, no de dos puntos. Así escrito no es ` +
        `una directiva: el motor lo trata como un campo de datos, de modo que ` +
        (canonica === 'IF'
          ? 'el texto que debía proteger se emite SIEMPRE y además sale «[NO DISPONIBLE]». '
          : 'el campo nunca se declara y sale «[NO DISPONIBLE]». ') +
        `Escribe ${arreglo}.`);
      d.fix = { title: `Quitar los dos puntos: ${arreglo}`, replacement: arreglo };
      out.push(d);
      break;
    }
  }
  return out;
}

/**
 * `W903` — cierre de condicional en forma heredada: `{{END IF}}` / `{{END_IF}}`.
 *
 * El lenguaje **las acepta** desde el 3-oct-2026, por simetría con
 * `{{END FOR}}` y `{{END_FOR}}`, que ya se aceptaban junto al canónico. Antes
 * no, y el daño era mudo: `{{END IF}}` no cerraba el bloque, así que el texto
 * que debía proteger el `{{IF}}` **se emitía siempre** y además salía un
 * `[NO DISPONIBLE]`. 12 casos en 6 ficheros de `_PROD`, tres de ellos
 * enrutados.
 *
 * Es aviso y no error porque ya funciona; sólo empuja a la forma canónica, como
 * hace `W082` con el `{{END FOR}}`.
 */
export function checkEndIfNoCanonico(fields: ParsedField[]): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const f of fields) {
    if (f.fieldType !== FieldType.CONDITIONAL) continue;
    if (!/^END[\s_]+IF$/i.test(f.content.trim())) continue;
    const d = diag(f.line, f.col, f.raw.length, Severity.WARNING, 'W903',
      'Forma de cierre no canónica — prefiera {{ENDIF}}. Funciona, pero conviene ' +
      'unificar: la forma con espacio se aceptó por simetría con {{END FOR}}.');
    d.fix = { title: 'Migrar a {{ENDIF}}', replacement: '{{ENDIF}}' };
    out.push(d);
  }
  return out;
}

/**
 * `E904` — `{{ELSEIF …}}` / `{{ELSE IF …}}`: NO EXISTE en el lenguaje.
 *
 * La forma canónica es `{{IF}} … {{ELSE}} … {{ENDIF}}` y nada más (SYNTAX_BOOST §4.1; §4.3 sacó
 * `ELSEIF` como código muerto: «no lo soporta nada»). El motor no lo entiende y el daño es mudo: con
 * la primera condición cierta se emiten su rama Y la del ELSEIF, y con la del ELSEIF cierta, la del
 * ELSE («tiene construida****está construyendo», obra nueva 0405; certificación de los esquemas
 * base, 10-oct-2026). Se reescribe anidando: `{{IF a}}A{{ELSE}}{{IF b}}B{{ELSE}}C{{ENDIF}}{{ENDIF}}`.
 * Sin `fix`: el arreglo toca también el `{{ENDIF}}` del bloque, no sólo esta directiva.
 */
export function checkElseIf(fields: ParsedField[]): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const f of fields) {
    if (!/^ELSE[\s_]*IF\b/i.test(f.content.trim())) continue;
    out.push(diag(f.line, f.col, f.raw.length, Severity.ERROR, 'E904',
      'ELSEIF no existe en el lenguaje: el motor emite a la vez la rama del IF y la de esta directiva. ' +
      'Anídalo: {{IF a}}…{{ELSE}}{{IF b}}…{{ELSE}}…{{ENDIF}}{{ENDIF}} (un {{ENDIF}} más por cada ELSEIF).'));
  }
  return out;
}

/**
 * `W905` — salto de página con la grafía heredada `{{SALTO_PAGINA}}`.
 *
 * La directiva nació así el 2-oct-2026 y se renombró a `{{PAGEBREAK}}` el 3-oct
 * (D38), para que no fuese la única palabra clave del lenguaje en castellano.
 * El renombrado no migró nada —la biblioteca no la usaba ni una vez— pero el manual
 * ya estaba publicado con el nombre viejo.
 *
 * Se sigue **aceptando y haciendo su trabajo**, y es aviso y no error por la
 * razón que justifica que la directiva exista: una directiva que el motor no
 * reconoce **no falla**, sale `[NO DISPONIBLE]` en medio de la escritura.
 * Rechazar la grafía vieja reintroduciría ese defecto exacto.
 */
export function checkPageBreakHeredado(fields: ParsedField[]): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const f of fields) {
    if (f.fieldType !== FieldType.PAGE_BREAK) continue;
    if (!esPageBreakHeredado(f.content)) continue;
    const d = diag(f.line, f.col, f.raw.length, Severity.WARNING, 'W905',
      'Grafía heredada del salto de página — prefiera {{PAGEBREAK}}. Funciona, pero ' +
      'el resto de palabras clave del lenguaje están en inglés.');
    d.fix = { title: 'Migrar a {{PAGEBREAK}}', replacement: PAGEBREAK_DIRECTIVA };
    out.push(d);
  }
  return out;
}

/**
 * `E906` — `:REQ(…)` o `:DOC(…)` que no se puede leer.
 *
 * Son el enlace del campo con el catálogo universal (ver `req-doc.ts`): a qué hecho o dato
 * equivale y de qué documento sale. Mal escritos no enlazan nada, y Redactor volvería a
 * preguntar por separado lo que el campo ya responde. Es error y no aviso porque nunca
 * significa otra cosa: la forma es `:REQ(AMBITO.CODIGO[@ROL][; valor=valor]…)` y
 * `:DOC(TIPO[ | TIPO]…)`.
 *
 * Las comprobaciones contra el catálogo (hecho que no existe, valor fuera de opciones,
 * documento desconocido…) necesitan el catálogo y van aparte.
 */
export function checkReqDocSintaxis(fields: ParsedField[]): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const f of fields) {
    for (const malo of f.reqDocErrores ?? []) {
      out.push(diag(f.line, f.col, f.raw.length, Severity.ERROR, 'E906',
        `${f.fieldType === FieldType.DECLARE_ARRAY ? 'DECLARE ARRAY' : 'DECLARE'} ${f.name}: ` +
        `'${malo.length > 80 ? malo.slice(0, 77) + '…' : malo}' no se puede leer. ` +
        'La forma es :REQ(AMBITO.CODIGO[@ROL][; valor del campo=valor del catálogo]…) ' +
        'y :DOC(TIPO[ | TIPO]…); sin eso el campo no queda enlazado con el catálogo.'));
    }
  }
  return out;
}

/**
 * Los `:REQ(…)` y `:DOC(…)` contra el catálogo universal. Sólo con catálogo: sin él no hay
 * nada que comparar y no se emite nada.
 *
 * - **W907** `:REQ` a un hecho o dato que no existe. Suele ser un renombrado del catálogo: el
 *   campo deja de responder al hecho y Redactor vuelve a preguntarlo aparte.
 * - **W908** valor del mapa que no está en las opciones del campo o en las del hecho (o, sin
 *   mapa, una opción del campo que el hecho no tiene). Ese valor no implica nada.
 * - **W909** `@ROL` que no es un rol del catálogo.
 * - **W912** `:DOC` a un tipo de documento que no existe: la condición esperaría a un
 *   documento que nadie puede aportar.
 *
 * Son avisos y no errores: el texto de la escritura sale igual, lo que se pierde es el enlace.
 */
export function checkReqCatalogo(fields: ParsedField[], catalogo: CatalogoReq): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const f of fields) {
    if (f.fieldType !== FieldType.DECLARE && f.fieldType !== FieldType.DECLARE_ARRAY) continue;
    const kind = f.fieldType === FieldType.DECLARE_ARRAY ? 'DECLARE ARRAY' : 'DECLARE';
    const avisar = (code: string, msg: string) =>
      out.push(diag(f.line, f.col, f.raw.length, Severity.WARNING, code, `${kind} ${f.name}: ${msg}`));

    const opcionesCampo = f.inputOptions.length ? f.inputOptions : f.extractionOptions;
    const esBool = tipoCanonico(f.declareType) === 'BOOL';
    const enlaces: Array<{ donde: string; req: ReqDecl[]; doc: string[]; opciones: string[]; bool: boolean }> = [
      { donde: '', req: f.req, doc: f.doc, opciones: opcionesCampo, bool: esBool },
      ...f.arraySubfields.map((s) => ({
        donde: ` (subcampo ${s.name})`,
        req: f.arraySubfieldsReqDoc[s.name]?.req ?? [],
        doc: f.arraySubfieldsReqDoc[s.name]?.doc ?? [],
        opciones: [] as string[],
        bool: tipoCanonico(s.type) === 'BOOL',
      })),
    ];

    for (const e of enlaces) {
      for (const r of e.req) {
        if (r.rol && r.rol !== '*' && r.rol !== 'TODOS' && !/^\*~\d+$/.test(r.rol) && !catalogo.rol(r.rol)) {
          avisar('W909', `@${r.rol}${e.donde} no es un rol del catálogo.`);
        }
        if (!r.ref) continue;
        const hecho = catalogo.atributo(r.ref);
        if (!hecho) {
          avisar('W907', `:REQ(${r.ref})${e.donde} apunta a un hecho o dato que no existe en el catálogo.`);
          continue;
        }
        const delHecho = hecho.tipoDato === 'BOOL'
          ? ['TRUE', 'FALSE']
          : hecho.tipoDato === 'ENUM' && hecho.opciones?.length ? hecho.opciones.map(normalizarValor) : null;
        const delCampo = e.bool ? ['TRUE', 'FALSE'] : e.opciones.length ? e.opciones.map(normalizarValor) : null;
        if (r.mapa) {
          for (const [campo, cat] of r.mapa) {
            if (delCampo && !delCampo.includes(normalizarValor(campo))) {
              avisar('W908', `:REQ(${r.ref})${e.donde}: '${campo}' no es un valor del campo ` +
                `(${e.bool ? 'TRUE/FALSE' : e.opciones.join(', ')}).`);
            }
            if (delHecho && !delHecho.includes(normalizarValor(cat))) {
              avisar('W908', `:REQ(${r.ref})${e.donde}: '${cat}' no es un valor de ${r.ref} ` +
                `(${hecho.tipoDato === 'BOOL' ? 'TRUE/FALSE' : (hecho.opciones ?? []).join(', ')}).`);
            }
          }
        } else if (delCampo && delHecho) {
          const sobran = (e.bool ? ['TRUE', 'FALSE'] : e.opciones).filter((o) => !delHecho.includes(normalizarValor(o)));
          if (sobran.length) {
            avisar('W908', `:REQ(${r.ref})${e.donde} sin mapa, y ${sobran.map((s) => `'${s}'`).join(', ')} ` +
              `no ${sobran.length === 1 ? 'es valor' : 'son valores'} de ${r.ref}: hace falta un mapa (valor=valor).`);
          }
        }
      }
      for (const d of e.doc) {
        if (!catalogo.documento(d)) {
          avisar('W912', `:DOC(${d})${e.donde} no es un tipo de documento del catálogo.`);
        }
      }
    }
  }
  return out;
}

/**
 * `W913` — `:IUI(…)` o `{{MAP_IUI:…}}`, retirados.
 *
 * El IUI ya no se declara en el esquema: vive en el catálogo universal (cada hecho o dato
 * sabe su ruta y sus códigos en el XML del CTN), y el campo enlaza con él por `:REQ`. Plan
 * REQ_CATALOGO_IUI, DC8. Cuando se retiraron, ningún esquema ni párrafo de `_PROD` los usaba
 * (105 esquemas, 1.696 párrafos); el único mapeo (`IUI_0501_COMPRAVENTA_MAP.md`, en
 * `_PROD_old`) tenía rutas que no existen en el XSD.
 *
 * Es aviso: el texto de la escritura sale igual, pero esa ruta ya no la usa nadie.
 */
export function checkIuiObsoleto(fields: ParsedField[]): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const f of fields) {
    const mapIui = f.fieldType === FieldType.MAP_IUI;
    if (!mapIui && !f.iuiObsoleto) continue;
    out.push(diag(f.line, f.col, f.raw.length, Severity.WARNING, 'W913',
      `${mapIui ? 'MAP_IUI' : `:IUI(…) en ${f.name}`} está retirado: el IUI vive en el catálogo universal. ` +
      'Enlaza el campo con su hecho o dato con :REQ(AMBITO.CODIGO) y la ruta del XML la pone el catálogo.'));
  }
  return out;
}

/**
 * `E907` — formato de salida que no existe (`{{PRECIO#amont}}`).
 *
 * El motor deja el valor sin formatear y lo avisa al componer (W110), pero la escritura sale con
 * la cifra cruda y nadie lo ve: se para aquí, al escribir la plantilla. Ver `format/formats.ts`.
 */
export function checkFormatos(fields: ParsedField[]): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const f of fields) {
    for (const fmt of f.formatos ?? []) {
      if (esFormato(fmt)) continue;
      out.push(diag(f.line, f.col, f.raw.length, Severity.ERROR, 'E907',
        `Formato de salida desconocido «${fmt}». Los que hay: ${Object.keys(FORMATOS).join(', ')}.`));
    }
  }
  return out;
}

/**
 * SET y DECLARE en orden de documento (0.1.42, 10-nov-2026): un IF sólo ve los SET que van ANTES, y un DECLARE fijo
 * dentro de un IF sólo vale si se toma esa rama.
 *
 * - **W915** `{{SET X=…}}` con un `{{IF}}` que lee X antes en el texto: ese IF no ve el valor del SET.
 * - **W916** `{{DECLARE X=v}}` dentro de un IF, con X leído fuera de ese IF y sin otro DECLARE fijo de X fuera de
 *   condiciones: donde no se toma la rama, X queda sin valor.
 */
export function checkSetYDeclareEnOrden(fields: ParsedField[]): Diagnostic[] {
  const out: Diagnostic[] = [];
  const esIf = (f: ParsedField) => f.fieldType === FieldType.CONDITIONAL && /^IF[\s_]/i.test(f.content.trim());
  const esEndif = (f: ParsedField) => f.fieldType === FieldType.CONDITIONAL && /^END[\s_]?IF\b/i.test(f.content.trim());
  const refsDeIf = (f: ParsedField) => new Set(extractIfFieldRefs(f.content).map((r) => r.toUpperCase()));

  // Los bloques IF (índices de campo de apertura y cierre) y el más interior que envuelve cada campo.
  const bloqueDe: ([number, number] | null)[] = new Array(fields.length).fill(null);
  const pila: number[] = [];
  const abiertos: number[][] = [];
  fields.forEach((f, i) => {
    if (esIf(f)) { pila.push(i); abiertos.push([]); return; }
    if (esEndif(f)) {
      const a = pila.pop();
      const dentro = abiertos.pop();
      if (a !== undefined && dentro) for (const k of dentro) bloqueDe[k] ??= [a, i];
      return;
    }
    if (abiertos.length) abiertos[abiertos.length - 1].push(i);
  });
  // Lo que no se cierra en este texto no se juzga.
  const sinCerrar = new Set(abiertos.flat());

  const leidoPor = new Map<string, number[]>(); // campo → índices de IF que lo leen
  fields.forEach((f, i) => {
    if (!esIf(f)) return;
    for (const r of refsDeIf(f)) leidoPor.set(r, [...(leidoPor.get(r) ?? []), i]);
  });

  fields.forEach((f, i) => {
    if (f.fieldType !== FieldType.SET || !f.name) return;
    const antes = (leidoPor.get(f.name.toUpperCase()) ?? []).filter((k) => k < i);
    if (!antes.length) return;
    const g = fields[antes[0]];
    out.push(diag(f.line, f.col, f.raw.length, Severity.WARNING, 'W915',
      `SET ${f.name}: el IF de la línea ${g.line} lee ${f.name} antes de este SET y no ve su valor (un IF sólo ve los SET que van antes)`));
  });

  const fijos = new Map<string, number[]>();
  fields.forEach((f, i) => {
    if (f.fieldType === FieldType.DECLARE && f.name && f.declareValue !== '' && !f.declareSoloSiIndefinido) {
      fijos.set(f.name.toUpperCase(), [...(fijos.get(f.name.toUpperCase()) ?? []), i]);
    }
  });
  for (const [n, ks] of fijos) {
    if (ks.some((k) => !bloqueDe[k] && !sinCerrar.has(k))) continue; // hay uno incondicional
    const condicionales = ks.filter((k) => bloqueDe[k]);
    if (!condicionales.length) continue;
    const dentroDeAlguno = (i: number) => condicionales.some((k) => bloqueDe[k]![0] < i && i < bloqueDe[k]![1]);
    const fuera = fields.findIndex((f, i) =>
      !dentroDeAlguno(i) &&
      ((esIf(f) && refsDeIf(f).has(n)) || (f.fieldType === FieldType.EXTRACTED && f.name?.toUpperCase() === n)));
    if (fuera < 0) continue;
    const d = fields[condicionales[0]];
    const c = fields[bloqueDe[condicionales[0]]![0]];
    out.push(diag(d.line, d.col, d.raw.length, Severity.WARNING, 'W916',
      `DECLARE ${d.name}: está dentro de {{${c.content.trim()}}} (línea ${c.line}) y sólo vale si se cumple; en la línea ${fields[fuera].line} se lee fuera de ese IF, donde puede quedar sin valor`));
  }
  return out;
}

/**
 * Los metadatos del esquema, `{{SCHEMA:CLAVE=valor}}` (12-nov-2026, ver `schema-meta.ts`).
 *
 * - **E920** clave desconocida (`SCHEMA:FOO`), declarada o leída.
 * - **E921** un párrafo declara `SCHEMA:` (sólo con `tipo: 'parrafo'`; un texto sin tipo no se sabe qué es).
 * - **E922** clave declarada más de una vez (la forma antigua repetida con el mismo valor se sigue tolerando).
 * - **E923** valor mal formado (ACT no son cuatro cifras, FAMILY no es F+2, alias o grupo con minúsculas o tildes…).
 * - **E924** una condición compara con un literal que la clave no puede valer.
 * - **E925** `DECLARE` o `SET` sobre `SCHEMA:…`: son constantes del esquema.
 * - **E926** forma retirada (`{{SCHEMA_ACT:…}}`, `{{LANG=…}}`): no da valor a nada (sin compatibilidad, 12-nov-2026).
 *
 * Leer `SCHEMA:` en un párrafo suelto, sin esquema que le dé valor, NO es un error.
 */
export function checkSchema(text: string, fields: ParsedField[], tipo?: 'esquema' | 'parrafo', catalogo?: CatalogoReq): Diagnostic[] {
  const out: Diagnostic[] = [];
  if (!/SCHEMA|LANG/i.test(text)) return out;
  const claves = new Set<string>(CLAVES_SCHEMA);
  const largo = (desde: number) => Math.max(1, text.indexOf('}}', desde) + 2 - desde);

  const porClave = new Map<string, DeclaracionSchema[]>();
  for (const d of declaracionesSchema(text)) {
    const [line, col] = offsetToLineCol(text, d.desde);
    const n = largo(d.desde);
    if (d.legado) {
      out.push(diag(line, col, n, Severity.ERROR, 'E926', d.clave === 'ACT'
        ? `Forma retirada: no declara nada. Escriba {{SCHEMA:ACT=${d.valor}}} en vez de {{SCHEMA_ACT:${d.valor}}}`
        : `Forma retirada: no declara nada. Escriba {{SCHEMA:LANG=${d.valor}}} en vez de {{LANG=${d.valor}}}`));
      continue;
    } else if (!claves.has(d.clave)) {
      out.push(diag(line, col, n, Severity.ERROR, 'E920', `SCHEMA:${d.clave} no existe: las claves son ${CLAVES_SCHEMA.join(', ')}`));
      continue;
    } else {
      const p = problemaDeValor(d.clave, d.valor);
      if (p) out.push(diag(line, col, n, Severity.ERROR, 'E923', p));
      // NOT_REQUESTED: cada documento ha de existir en el catálogo (E935) y su @PAPEL en los roles (E936). Sin
      // catálogo no se mira (como los :REQ/:DOC).
      else if (d.clave === 'NOT_REQUESTED' && catalogo) {
        for (const e of elementosNoPedidos(d.valor)) {
          const [doc, papel] = e.split('@');
          if (!catalogo.documento(doc)) {
            out.push(diag(line, col, n, Severity.ERROR, 'E935', `SCHEMA:NOT_REQUESTED: «${doc}» no es un documento del catálogo`));
          }
          if (papel && !catalogo.rol(papel)) {
            out.push(diag(line, col, n, Severity.ERROR, 'E936', `SCHEMA:NOT_REQUESTED: el papel «${papel}» (en «${e}») no existe en los roles del catálogo`));
          }
        }
      }
    }
    if (tipo === 'parrafo') {
      out.push(diag(line, col, n, Severity.ERROR, 'E921', `SCHEMA:${d.clave} sólo se declara en un esquema: un párrafo lo lee del esquema que lo incluye`));
    }
    const l = porClave.get(d.clave) ?? [];
    l.push(d);
    porClave.set(d.clave, l);
  }
  for (const [clave, ds] of porClave) {
    if (ds.length < 2) continue;
    for (const d of ds.slice(1)) {
      const [line, col] = offsetToLineCol(text, d.desde);
      const [l0] = offsetToLineCol(text, ds[0].desde);
      out.push(diag(line, col, largo(d.desde), Severity.ERROR, 'E922', `SCHEMA:${clave} repetido: ya se declara en la línea ${l0}; una sola declaración por clave`));
    }
  }

  for (const f of fields) {
    if (/^(?:DECLARE(?:_UNDEF)?|SET)\s+SCHEMA\s*:/i.test(f.content)) {
      out.push(diag(f.line, f.col, f.raw.length, Severity.ERROR, 'E925', 'Los metadatos SCHEMA: son constantes del esquema: no se les da valor con DECLARE ni con SET, se declaran con {{SCHEMA:CLAVE=valor}}'));
      continue;
    }
    const lectura = f.fieldType === FieldType.SCHEMA && !/^SCHEMA\s*:\s*\w+\s*=/i.test(f.content);
    if (f.fieldType !== FieldType.CONDITIONAL && !lectura) continue;
    for (const k of new Set(clavesLeidas(f.raw))) {
      if (!claves.has(k)) out.push(diag(f.line, f.col, f.raw.length, Severity.ERROR, 'E920', `SCHEMA:${k} no existe: las claves son ${CLAVES_SCHEMA.join(', ')}`));
    }
    if (f.fieldType !== FieldType.CONDITIONAL) continue;
    for (const c of comparacionesSchema(f.raw)) {
      if (!claves.has(c.clave)) continue;
      const p = problemaDeLiteral(c.clave, c.literal);
      if (p) out.push(diag(f.line, f.col, f.raw.length, Severity.ERROR, 'E924', p));
    }
  }
  return out;
}

/**
 * Nombres RETIRADOS (Carles, 12-nov-2026): lo que es el documento lo declara el esquema con `SCHEMA:`, no un campo.
 * `TIPO_ACTO` y compañía no pueden volver a usarse: ni declararse (`DECLARE`, `DECLARE_UNDEF`), ni asignarse (`SET`),
 * ni compararse en un `IF`, ni imprimirse.
 */
export const NOMBRES_RETIRADOS: Readonly<Record<string, string>> = {
  TIPO_ACTO: 'SCHEMA:ACT (o SCHEMA:VARIANT)',
  ACTO_JURIDICO: 'SCHEMA:ACT (o SCHEMA:FAMILY)',
  ES_TRANSMISION_GRATUITA: 'SCHEMA:GROUP == "TRANSMISION_GRATUITA"',
  ES_MORTIS_CAUSA: 'SCHEMA:GROUP == "MORTIS_CAUSA"',
  ES_ACTO_SUCESORIO: 'SCHEMA:GROUP == "SUCESORIO"',
  // 13-nov-2026 (Catálogo): la unidad de acto del 0201–0204 la decide el grupo TESTAMENTO del esquema.
  ES_TESTAMENTO: 'SCHEMA:GROUP == "TESTAMENTO"',
};

/** Los usos de un nombre retirado, por directiva. */
function usosRetirados(fields: ParsedField[]): { f: ParsedField; nombre: string }[] {
  const out: { f: ParsedField; nombre: string }[] = [];
  const retirado = (n: string) => Object.prototype.hasOwnProperty.call(NOMBRES_RETIRADOS, n.toUpperCase()) ? n.toUpperCase() : null;
  for (const f of fields) {
    const nombres: string[] = [];
    if (f.fieldType === FieldType.CONDITIONAL) nombres.push(...extractIfFieldRefs(f.content));
    else if (f.name) nombres.push(f.name.replace(/^SYSTEM:/i, '').split(/[.\s=:#]/)[0]);
    const m = f.content.match(/^(?:DECLARE(?:_UNDEF)?(?:\s+ARRAY)?|SET)\s+([\wÀ-ɏ]+)/i);
    if (m) nombres.push(m[1]);
    for (const n of new Set(nombres.map((x) => retirado(x)).filter((x): x is string => !!x))) out.push({ f, nombre: n });
  }
  return out;
}

/** **E927** nombre retirado (`TIPO_ACTO`, `ACTO_JURIDICO`, `ES_TRANSMISION_GRATUITA`, `ES_MORTIS_CAUSA`, `ES_ACTO_SUCESORIO`). */
export function checkNombresRetirados(fields: ParsedField[]): Diagnostic[] {
  return usosRetirados(fields).map(({ f, nombre }) =>
    diag(f.line, f.col, f.raw.length, Severity.ERROR, 'E927',
      `${nombre} está retirado: lo que es el documento lo declara el esquema. Use ${NOMBRES_RETIRADOS[nombre]}`));
}

/**
 * `{{ABORT: texto}}` (antes `{{BLOQUEO: …}}`; 12-nov-2026, renombrada el 25-nov, ver `compose/bloqueos.ts`):
 * - `W929` escrita aún como BLOQUEO: vale igual, pero el nombre es ABORT.
 * - `E929` sin texto: el oficial no sabría qué tiene que arreglar.
 * - `W928` fuera de todo IF, en un esquema: bloquearía SIEMPRE, y la escritura no se podría dar nunca por buena. En
 *   un párrafo no se avisa: su INCLUDE puede estar dentro de un IF del esquema.
 */
export function checkBloqueos(fields: ParsedField[], tipo?: 'esquema' | 'parrafo'): Diagnostic[] {
  const out: Diagnostic[] = [];
  let ifs = 0;
  for (const f of fields) {
    if (f.fieldType === FieldType.CONDITIONAL) {
      const c = f.content.trim().toUpperCase();
      if (/^IF[_\s]/.test(c)) ifs++;
      else if (/^END[\s_]?IF/.test(c)) ifs = Math.max(0, ifs - 1);
      continue;
    }
    if (f.fieldType !== FieldType.BLOQUEO) continue;
    if (/^\s*BLOQUEO\s*:/i.test(f.content)) {
      out.push(diag(f.line, f.col, f.raw.length, Severity.WARNING, 'W929', 'BLOQUEO es el nombre antiguo: escriba {{ABORT: …}} (funciona igual)'));
    }
    if (!f.content.replace(/^\s*(?:ABORT|BLOQUEO)\s*:/i, '').trim()) {
      out.push(diag(f.line, f.col, f.raw.length, Severity.ERROR, 'E929', 'ABORT sin texto: diga qué impide dar la escritura por buena y cómo se resuelve'));
    } else if (ifs === 0 && tipo !== 'parrafo') {
      out.push(diag(f.line, f.col, f.raw.length, Severity.WARNING, 'W928', 'ABORT fuera de todo IF: impide siempre dar la escritura por buena'));
    }
  }
  return out;
}

/** Los nombres retirados que usa un texto, para la carga de la biblioteca (que lo rechaza). */
export function nombresRetiradosEn(texto: string): string[] {
  if (!/TIPO_ACTO|ACTO_JURIDICO|ES_TRANSMISION_GRATUITA|ES_MORTIS_CAUSA|ES_ACTO_SUCESORIO/i.test(texto)) return [];
  return [...new Set(usosRetirados(parseFields(texto)).map((u) => u.nombre))];
}

/**
 * `{{ANNEX ID}} … {{ANNEX_END}}` con `{{WordTemplate: …}}` y `{{NewFile: …}}` (3-dic-2026, ver `annex.ts`):
 * - `E940` ANNEX sin su ANNEX_END, o ANNEX_END sin ANNEX.
 * - `E941` un ANNEX dentro de otro.
 * - `E942` ANNEX sin identificador, o con uno que no es como el de un campo.
 * - `E943` el mismo identificador dos veces, o el anexo dentro de un FOR EACH (saldría una vez por elemento).
 * - `E944` ANNEX y su ANNEX_END a distinto nivel de IF: la rama que se cae se llevaría media marca.
 * - `E945` WordTemplate o NewFile fuera de un anexo, repetidas en el mismo, o sin valor.
 */
export function checkAnexos(fields: ParsedField[]): Diagnostic[] {
  const out: Diagnostic[] = [];
  let ifs = 0;
  let fors = 0;
  let abierto: { f: ParsedField; ifs: number; plantilla: boolean; fichero: boolean } | null = null;
  const ids = new Set<string>();
  for (const f of fields) {
    if (f.fieldType === FieldType.CONDITIONAL) {
      const c = f.content.trim().toUpperCase();
      if (/^IF[_\s]/.test(c)) ifs++;
      else if (/^END[\s_]?IF/.test(c)) ifs = Math.max(0, ifs - 1);
      continue;
    }
    if (f.fieldType === FieldType.FOR_EACH) { fors++; continue; }
    if (f.fieldType === FieldType.END_FOR) { fors = Math.max(0, fors - 1); continue; }
    if (f.fieldType !== FieldType.ANNEX) continue;
    const d = directivaAnexo(f.content);
    if (!d) continue;
    const e = (sev: Severity, code: string, msg: string) => out.push(diag(f.line, f.col, f.raw.length, sev, code, msg));
    if (d.tipo === 'abre') {
      if (abierto) { e(Severity.ERROR, 'E941', 'Un ANNEX dentro de otro: cierre el anterior con {{ANNEX_END}}'); continue; }
      if (!d.id) e(Severity.ERROR, 'E942', 'ANNEX sin identificador: escriba {{ANNEX NOMBRE}}, por ejemplo {{ANNEX CERT_ACUERDOS}}');
      else if (!RE_ID_ANEXO.test(d.id)) e(Severity.ERROR, 'E942', `«${d.id}» no vale como identificador de anexo: letras, números y _, empezando por letra`);
      else if (ids.has(d.id.toUpperCase())) e(Severity.ERROR, 'E943', `El anexo ${d.id} ya está declarado: cada anexo, un identificador`);
      if (fors > 0) e(Severity.ERROR, 'E943', 'ANNEX dentro de un FOR EACH: saldría un anexo por elemento; ponga el FOR dentro del anexo');
      if (d.id) ids.add(d.id.toUpperCase());
      abierto = { f, ifs, plantilla: false, fichero: false };
    } else if (d.tipo === 'cierra') {
      if (!abierto) { e(Severity.ERROR, 'E940', 'ANNEX_END sin un {{ANNEX …}} que cerrar'); continue; }
      if (abierto.ifs !== ifs) e(Severity.ERROR, 'E944', 'ANNEX y ANNEX_END a distinto nivel de IF: ponga el IF entero dentro del anexo, o el anexo entero dentro del IF');
      abierto = null;
    } else {
      const nombre = d.tipo === 'plantilla' ? 'WordTemplate' : 'NewFile';
      if (!abierto) { e(Severity.ERROR, 'E945', `${nombre} fuera de un anexo: va entre {{ANNEX …}} y {{ANNEX_END}}`); continue; }
      if (!d.valor) e(Severity.ERROR, 'E945', d.tipo === 'plantilla' ? 'WordTemplate sin plantilla: escriba la clave de la plantilla Word' : 'NewFile sin nombre: escriba el nombre del fichero');
      const ya = d.tipo === 'plantilla' ? abierto.plantilla : abierto.fichero;
      if (ya) e(Severity.ERROR, 'E945', `${nombre} repetido en el mismo anexo`);
      if (d.tipo === 'plantilla') abierto.plantilla = true; else abierto.fichero = true;
    }
  }
  if (abierto) {
    const f = abierto.f;
    out.push(diag(f.line, f.col, f.raw.length, Severity.ERROR, 'E940', 'ANNEX sin cerrar: falta su {{ANNEX_END}}'));
  }
  return out;
}
