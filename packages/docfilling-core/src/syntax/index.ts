// Capa de LENGUAJE: reconocer, clasificar y validar.
export { parseFields, classifyField, offsetToLineCol, FieldType } from './parser';
export type { ParsedField } from './parser';
export { pelarReqDoc, leerReq, leerDoc, quitarReqDoc, ordinalDeComodin } from './req-doc';
export type { ReqDecl, ReqDoc } from './req-doc';
export { validateText } from './validate';
export type { OpcionesValidacion } from './validate';
export { collectAllDeclares, extractIfFieldRefs } from './validator';
export type { Diagnostic, DiagnosticFix, ValidationResult, IncludeResolver } from './validator';
export { TIPOS_CANONICOS, SINONIMOS_DE_TIPO, tipoAceptado, tipoCanonico } from './declare-types';
export type { TipoCanonico } from './declare-types';
export {
  PAGEBREAK, PAGEBREAK_HEREDADO, PAGEBREAK_DIRECTIVA, PAGEBREAK_PATTERN_G,
  esPageBreak, esPageBreakHeredado,
} from './page-break';
export { separarAnexos, anexosDeclarados, esDirectivaAnexo } from './annex';
export type { Anexo } from './annex';
export { idiomaDePlantilla, IDIOMA_POR_DEFECTO, cambiarIdiomaDePlantilla, DECLARACION_DE_IDIOMA } from './template-lang';
export * from './schema-meta';
export { checkInputConOptions, checkIncludeConRuta, NOMBRES_RETIRADOS, nombresRetiradosEn } from './checks-pendientes';
export * from './constants';
