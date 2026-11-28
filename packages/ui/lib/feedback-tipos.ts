// Catálogo de lo que se puede valorar con <FeedbackStars> (28-nov-2026). El esquema de
// platform acepta cualquier cadena a propósito (añadir algo valorable no cuesta una
// migración), así que la disciplina vive aquí: las apps usan estas claves y Admin
// (panel /feedback) pinta estas etiquetas. Una clave nueva sin etiqueta se ve en crudo.

export const FEEDBACK_TIPOS = {
  /** La app entera: «Valorar la aplicación» del menú de ayuda (piloto de notarios). */
  APP: "app",
  /** Consultor · informe del Revisor. */
  REVISOR_INFORME: "revisor_informe",
  /** Consultor · descripción registral de una finca. */
  DESCRIPCION_FINCA: "descripcion_finca",
  /** Redactor · cada escritura generada (entidadId = id de la tarea). */
  ESCRITURA_GENERADA: "escritura_generada",
} as const;

export type FeedbackTipo = (typeof FEEDBACK_TIPOS)[keyof typeof FEEDBACK_TIPOS];

/** Etiqueta (castellano, para Admin) de cada tipo conocido. */
export const FEEDBACK_TIPO_ETIQUETA: Record<string, string> = {
  [FEEDBACK_TIPOS.APP]: "Valoración de la aplicación",
  [FEEDBACK_TIPOS.REVISOR_INFORME]: "Informe del Revisor",
  [FEEDBACK_TIPOS.DESCRIPCION_FINCA]: "Descripción de finca",
  [FEEDBACK_TIPOS.ESCRITURA_GENERADA]: "Redactor · escritura generada",
};
