// @mycolegal-app/requisitos-core — el motor de requisitos notariales, sin base de datos.
//
// Qué hay aquí y qué NO:
//
//   · `puerto.ts`   — lo que el motor necesita que alguien le sirva: cuatro métodos y
//                     las filas campo a campo. Quien lo implemente decide con qué
//                     (Prisma, una caché, un fichero, un `fake` de test).
//   · `motor.ts`    — la resolución: jurisdicción → deltas → condiciones ternarias →
//                     tipos is-a → instancias. Tres bloques de salida y las preguntas.
//   · `capa.ts`     — las tres capas (golden, libro, heredada) y el `auto` que elige.
//   · `menciones.ts`— qué reglas tiene que comprobar el Revisor EN EL TEXTO (D2).
//
// NO hay `whereCapa`/`whereCapaActo`: devuelven `Prisma.…WhereInput` y por tanto son del
// adaptador, no del motor. Cada consumidora las conserva junto a su cliente.
export {
  resolverRequisitos,
  evaluar,
  derivar,
  derivarHechos,
  FACT_TIPO_OBJETO,
  FACT_TIPO_SUJETO,
  TIPO_NINGUNO,
  FACT_MEDIO_PAGO,
  FACT_CAUSA,
  NO_APLICA,
  FACT_FECHA_AUTORIZACION,
  aFechaIso,
  reglaVigente,
  existePara,
  type Existencias,
  type Hechos,
  type Pregunta,
  type RequisitoResuelto,
  type Resultado,
  type OpcionesMotor,
  type Ternario,
  type Cond,
  type Derivado,
} from './src/motor';

export {
  type RepositorioRequisitos,
  type ReglaGolden,
  type NodoTipo,
  type FilaEscenario,
  type FilaTransversal,
  type AjustePresuncion,
  type DerivadoDef,
  type PreguntaPor,
  type ExisteSiDef,
} from './src/puerto';

// Escenarios base (0.3.3): cuál toca y qué presume, con lo heredado de GLOBAL, familia y subfamilia.
export {
  escenarioPara,
  escenariosDelActo,
  elegirEscenario,
  componerTransversales,
  aplicarAjustes,
  presuncionesDe,
  distanciaEsUn,
  casoGeneral,
  escenarioDeFila,
  type Escenario,
  type EscenarioResuelto,
  type Presuncion,
  type ComoSeEligio,
  type OpcionesEscenario,
} from './src/escenario';

export { decidirCapa, enCapaQueManda, capaDeFila, ORIGEN_GOLDEN, ORIGENES_UNIVERSAL, type Capa, type CapaResuelta } from './src/capa';

export { esMencion, MODOS_MENCION, type ReglaMencionable } from './src/menciones';

export {
  evaluarCaso,
  evaluarRequisitos,
  anadirDatos,
  numerarFuentes,
  normalizarRespuesta,
  citaEnFuente,
  citaSoloIdentificador,
  huellaContexto,
  cabeceraDelMensaje,
  loteDelMensaje,
  PROMPT_EVALUAR_REQUISITOS,
  CODIGO_DATOS,
  mensajeDeDatos,
  type ModoEvaluacion,
  type FuenteCaso,
  type ContextoEvaluacion,
  type CatalogoDatos,
  type RequisitoAEvaluar,
  type EvaluacionRequisito,
  type EvaluacionDelCaso,
  type DatoLeido,
  type Prueba,
  type Veredicto,
  type Confianza,
  type Llm,
  type OpcionesEvaluacion,
} from './src/evaluador';

// Plazos de presentación por comunidad (plan PLAZOS_PRESENTACION_CCAA): sin criterio propio, todo del catálogo.
export { plazoDeImpuesto, type TablaPlazos, type PlazoResuelto, type FilaPlazo, type ResolucionPlazos, type TramoConexion, type CasoPlazo, type UnidadPlazo } from './src/plazos';
