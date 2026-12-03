// `{{ANNEX ID}} … {{ANNEX_END}}` — un ANEXO de la escritura (Carles, 3-dic-2026; #59, la certificación de acuerdos).
//
// QUÉ RESUELVE
//
// Hay documentos que van con la escritura y no son la escritura: la certificación de acuerdos que firma el
// administrador y se une a la matriz, un cuadro de adjudicaciones, una relación de fincas o de socios. Salen de los
// MISMOS datos que la escritura —las cifras, la fecha de la junta, el artículo modificado— y por eso viven en el mismo
// esquema: una sola lectura, unas solas preguntas, y es imposible que digan cosas distintas.
//
//     {{ANNEX CERT_ACUERDOS}}
//     {{WordTemplate: CERTIFICACION_ACUERDOS}}
//     {{NewFile: Certificación de acuerdos}}
//     CERTIFICACIÓN …
//     {{ANNEX_END}}
//
// LAS TRES PIEZAS
//
// - `ANNEX ID … ANNEX_END`: delimita el anexo. Dentro vale todo el lenguaje (campos, IF, FOR, INCLUDE, AUTO,
//   formatos). Puede ir dentro de un IF: el anexo sólo sale cuando toca.
// - `WordTemplate: CLAVE`: la plantilla Word de la que salen sus ESTILOS (la firma y el texto los pone el esquema).
//   Sin ella, la del esquema.
// - `NewFile: nombre`: el anexo sale en un .docx APARTE con ese nombre (lo que se firma por separado y se une, como
//   la certificación). Sin `NewFile` se INCRUSTA al final de la escritura, en una sección nueva y con sus propios
//   estilos —nunca con los de la escritura: lo unido no lleva la letra ni el matado de la matriz— y sus páginas no
//   cuentan como folios.
//
// DÓNDE SE RESUELVE
//
// Las cuatro directivas SOBREVIVEN a `compose` —como `{{PAGEBREAK}}` y `{{WORD_STYLE}}`—, así que lo que decide si
// el anexo sale (su IF) ya lo ha decidido el motor. Después, `separarAnexos()` parte el texto compuesto en el cuerpo
// y los anexos, y Redactor fusiona cada uno con su plantilla.
//
// El nombre del fichero no admite campos (`{{…}}` dentro de una directiva no se puede anidar): Redactor le antepone
// la referencia del caso, como a la escritura.

/** ¿El cuerpo de un `{{…}}` es una de las directivas de anexo? Recibe el interior sin llaves. */
export function esDirectivaAnexo(cuerpo: string): boolean {
  return RE_ABRE.test(cuerpo.trim()) || RE_CIERRA.test(cuerpo.trim()) || RE_PLANTILLA.test(cuerpo.trim()) || RE_FICHERO.test(cuerpo.trim());
}

/** Qué directiva es (para el validador), o `null`. */
export function directivaAnexo(cuerpo: string): { tipo: 'abre'; id: string } | { tipo: 'cierra' } | { tipo: 'plantilla'; valor: string } | { tipo: 'fichero'; valor: string } | null {
  const c = cuerpo.trim();
  let m: RegExpExecArray | null;
  if (RE_CIERRA.test(c)) return { tipo: 'cierra' };
  if ((m = RE_ABRE.exec(c))) return { tipo: 'abre', id: (m[1] ?? '').trim() };
  if ((m = RE_PLANTILLA.exec(c))) return { tipo: 'plantilla', valor: m[1].trim() };
  if ((m = RE_FICHERO.exec(c))) return { tipo: 'fichero', valor: m[1].trim() };
  return null;
}

// `ANNEX` seguido de espacio y el id (o solo, para poder decir «sin identificador»); nunca `ANNEX_END`.
const RE_ABRE = /^ANNEX(?:\s+(.*))?$/i;
const RE_CIERRA = /^ANNEX_END$/i;
const RE_PLANTILLA = /^WordTemplate\s*:\s*(.*)$/i;
const RE_FICHERO = /^NewFile\s*:\s*(.*)$/i;

/** Un identificador de anexo válido: como el de un campo. */
export const RE_ID_ANEXO = /^[A-Z][A-Z0-9_]*$/i;

export interface Anexo {
  id: string;
  /** La clave de `WordTemplate`, o `null` = la plantilla del esquema. */
  plantilla: string | null;
  /** El nombre de `NewFile`, o `null` = se incrusta al final de la escritura. */
  archivo: string | null;
  /** Su texto ya compuesto, sin sus directivas. */
  texto: string;
}

const RE_BLOQUE = /\{\{\s*ANNEX\s+([^}]*?)\s*\}\}([\s\S]*?)\{\{\s*ANNEX_END\s*\}\}/gi;
const RE_PLANTILLA_EN_TEXTO = /\{\{\s*WordTemplate\s*:\s*([^}]*?)\s*\}\}/i;
const RE_FICHERO_EN_TEXTO = /\{\{\s*NewFile\s*:\s*([^}]*?)\s*\}\}/i;

/** Quita una directiva y, si ocupaba ella sola su línea, la línea entera. */
function quitar(texto: string, re: RegExp): string {
  const linea = new RegExp(`^[ \\t]*${re.source}[ \\t]*(?:\\r?\\n|$)`, 'gim');
  return texto.replace(linea, '').replace(new RegExp(re.source, 'gi'), '');
}

/** Sin líneas en blanco al principio ni al final. */
const recortar = (t: string) => t.replace(/^(?:[ \t]*\r?\n)+/, '').replace(/(?:\r?\n[ \t]*)+$/, '');

/**
 * Parte un texto YA COMPUESTO en el cuerpo (la escritura) y sus anexos, en orden de aparición. Un anexo cuyo IF no
 * se cumplió ya no está en el texto, así que no sale. Lo que no tiene anexos se devuelve igual.
 *
 * Un id repetido (el mismo anexo dentro de un FOR, que el validador ya rechaza con E943) se queda con el primero.
 */
export function separarAnexos(texto: string): { cuerpo: string; anexos: Anexo[] } {
  if (!/\{\{\s*ANNEX\s/i.test(texto)) return { cuerpo: texto, anexos: [] };
  const anexos: Anexo[] = [];
  const vistos = new Set<string>();
  const linea = new RegExp(`^[ \\t]*${RE_BLOQUE.source}[ \\t]*(?:\\r?\\n|$)`, 'gim');
  const extraer = (_m: string, idRaw: string, dentro: string) => {
    const id = idRaw.trim().toUpperCase();
    if (vistos.has(id)) return '';
    vistos.add(id);
    const plantilla = RE_PLANTILLA_EN_TEXTO.exec(dentro)?.[1].trim() || null;
    const archivo = RE_FICHERO_EN_TEXTO.exec(dentro)?.[1].trim() || null;
    const limpio = quitar(quitar(dentro, RE_PLANTILLA_EN_TEXTO), RE_FICHERO_EN_TEXTO);
    anexos.push({ id, plantilla, archivo, texto: recortar(limpio) });
    return '';
  };
  let cuerpo = texto.replace(linea, extraer as never);
  cuerpo = cuerpo.replace(new RegExp(RE_BLOQUE.source, 'gi'), extraer as never);
  return { cuerpo: cuerpo.replace(/(?:\r?\n[ \t]*){3,}$/, '\n'), anexos };
}

/** Los anexos que DECLARA un texto sin componer (para la ficha del esquema): id, plantilla y fichero. */
export function anexosDeclarados(texto: string): Omit<Anexo, 'texto'>[] {
  return separarAnexos(texto).anexos.map(({ id, plantilla, archivo }) => ({ id, plantilla, archivo }));
}
