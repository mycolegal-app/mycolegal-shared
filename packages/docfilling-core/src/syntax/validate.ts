// Punto de entrada del validador.
//
// Envuelve el `validateText` GENERADO (`validator.ts`) y le añade las
// comprobaciones que el generador no emite (`checks-pendientes.ts`). La
// envoltura vive aquí, fuera de los ficheros generados, para que regenerar con
// `gen-ts.py` no borre nada.

import { parseFields, offsetToLineCol } from './parser';
import { sustituirHerramientas, diagnosticosHerramientas } from './herramientas';
import { getSystemFields } from '../compose/engine';
import {
  validateText as validateTextGenerado,
  Severity,
  type IncludeResolver,
  type ValidationResult,
} from './validator';
import {
  checkDeclareArraySyntax,
  checkDosPuntosEnPalabraClave,
  checkElseIf,
  checkEndIfNoCanonico,
  checkPageBreakHeredado,
  checkForEachBalance,
  checkIncludeConRuta,
  checkInputConOptions,
  checkIuiObsoleto,
  checkReqCatalogo,
  checkReqDocSintaxis,
  checkSetDirectives,
  checkFormatos,
  checkSetYDeclareEnOrden,
  checkSchema,
  checkNombresRetirados,
  checkBloqueos,
  checkAnexos,
} from './checks-pendientes';
import type { CatalogoReq } from '../ports/catalogo';

/**
 * Valida un texto de plantilla o de párrafo. Mismos diagnósticos por fichero que
 * `validate_template` del Python, salvo los que necesitan la biblioteca de
 * párrafos (E030 INCLUDE sin resolver, E031 ciclos) o varios ficheros
 * (W050/W051), que no se pueden decidir con un texto suelto.
 */
export interface OpcionesValidacion {
  /** Con catálogo, se comprueban los `:REQ`/`:DOC` contra él (W907, W908, W909, W912). */
  catalogo?: CatalogoReq;
  /** Qué es el texto. Con `'parrafo'`, declarar `SCHEMA:` es error (E921); sin tipo no se sabe y no se mira. */
  tipo?: 'esquema' | 'parrafo';
  /** Las funciones de `SYSTEM:COMPUTE<…>` que declara el catálogo (nombre → nº de parámetros). Sin ellas, no se miran. */
  funcionesCompute?: ReadonlyMap<string, { parametros: number; admitidos?: (readonly string[] | null)[] }>;
}

export function validateText(
  text: string,
  resolver?: IncludeResolver,
  extraDeclared?: Iterable<string>,
  opciones: OpcionesValidacion = {},
): ValidationResult {
  // Herramientas del motor (`SYSTEM:HERRAMIENTA<…>`): se diagnostican sobre el texto tal cual y, para el resto de
  // comprobaciones, cada una se ve como un campo más (sus `< >` no son operadores; ver `herramientas.ts`).
  const deHerramientas = diagnosticosHerramientas(text, opciones.funcionesCompute ?? null);
  const original = text;
  text = sustituirHerramientas(text).texto;
  const result = validateTextGenerado(text, resolver, extraDeclared);
  // Una herramienta se ve como un campo `__SYS_…` (su identificador neutro): no es un campo sin DECLARE (W056).
  result.diagnostics = result.diagnostics.filter((d) => !(d.code === 'W056' && d.message.includes("'__SYS_")));
  const fields = parseFields(text);
  for (const d of deHerramientas) {
    const [line, col] = offsetToLineCol(original, d.inicio);
    const [endLine, endCol] = offsetToLineCol(original, d.fin);
    result.diagnostics.push({ line, col, endLine, endCol, severity: Severity.ERROR, code: d.codigo, message: d.mensaje });
  }
  const clavesDeSistema = new Set(Object.keys(getSystemFields()).map((k) => k.toUpperCase()));

  result.diagnostics.push(
    ...checkSetDirectives(fields, clavesDeSistema),
    ...checkForEachBalance(fields),
    ...checkDeclareArraySyntax(fields),
    ...checkInputConOptions(fields),
    ...checkIncludeConRuta(fields),
    ...checkDosPuntosEnPalabraClave(fields),
    ...checkElseIf(fields),
    ...checkEndIfNoCanonico(fields),
    ...checkPageBreakHeredado(fields),
    ...checkReqDocSintaxis(fields),
    ...checkIuiObsoleto(fields),
    ...checkFormatos(fields),
    ...checkSetYDeclareEnOrden(fields),
    ...checkSchema(text, fields, opciones.tipo, opciones.catalogo),
    ...checkNombresRetirados(fields),
    ...checkBloqueos(fields, opciones.tipo),
    ...checkAnexos(fields),
    ...(opciones.catalogo ? checkReqCatalogo(fields, opciones.catalogo) : []),
  );

  // Orden estable por posición y código: el margen del editor lo necesita, y
  // hace que dos ejecuciones sean comparables.
  result.diagnostics.sort(
    (a, b) => a.line - b.line || a.col - b.col || a.code.localeCompare(b.code),
  );
  return result;
}
