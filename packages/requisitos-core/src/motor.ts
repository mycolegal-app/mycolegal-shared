/**
 * F4 de `PLAN_TECNICO_REQUISITOS_DOCUMENTALES_V03.md` — motor de evaluación de requisitos
 * documentales.
 *
 * QUÉ RESUELVE. Dado un acto, una jurisdicción y los hechos que se conocen del expediente,
 * decide qué documentos hacen falta. Lo que NO hace es decidir por conocimiento propio: solo
 * evalúa las reglas curadas. Esa separación es del modelo (§11) y es lo que permite explicar
 * cada requisito con su fundamento.
 *
 * LÓGICA TERNARIA, Y ES EL PUNTO ENTERO. Un hecho que no se conoce NO es falso:
 *
 *     AND(TRUE, UNKNOWN)  = UNKNOWN        OR(FALSE, UNKNOWN) = UNKNOWN
 *     AND(FALSE, UNKNOWN) = FALSE          OR(TRUE, UNKNOWN)  = TRUE
 *
 * Tratar lo desconocido como falso escondería requisitos que quizá aplican, que es
 * exactamente el fallo que este trabajo existe para evitar. Cuando una regla sale UNKNOWN no
 * se descarta: se devuelve como **pendiente**, con los hechos que faltan, y esos hechos son
 * las preguntas que se le hacen al operador.
 *
 * Salida en tres bloques, que es el contrato acordado para el expediente:
 *
 *   · firmes       — aplican pase lo que pase; van a la lista inicial
 *   · condicionados— dependen de algo que no se sabe; se revelan al contestar
 *   · preguntas    — el hecho que bloquea, con su enunciado, tipo y opciones
 */
import { decidirCapa, type Capa } from './capa';
import { conHechosFijos, mezclarReglas, sinFijos, varianteDe } from './variante';
import type { RepositorioRequisitos, DerivadoDef, ExisteSiDef } from './puerto';

/** TRUE / FALSE / UNKNOWN. `null` es UNKNOWN: no se conoce, que no es lo mismo que falso. */
export type Ternario = true | false | null;

export interface Hechos {
  /** Hechos de ámbito ACTO: `{ VIA_REGISTRAL_OBRA_NUEVA: 'LICENCIA_28_1' }`. */
  acto?: Record<string, unknown>;
  /** Por sujeto del expediente, con su rol: permite acotar «casado, pero el VENDEDOR». */
  sujetos?: { id: string; rol?: string | null; tipo?: string | null; hechos: Record<string, unknown> }[];
  objetos?: { id: string; tipo?: string | null; hechos: Record<string, unknown> }[];
}

export interface Pregunta {
  fact: string;
  label: string;
  tipoDato: string;
  opciones: unknown;
  fuentePreferente: string | null;
  /** Qué requisitos desbloquea contestarla. Ordenar por esto pone primero lo que más rinde. */
  bloquea: string[];
  /**
   * Papeles para los que falta el hecho, según el `scopeRolCodigo` de las condiciones que
   * bloquean («el VENDEDOR casado» → `VENDEDOR`). Vacío = sin acotar a ningún papel.
   */
  roles: string[];
  /**
   * Sólo con `preguntasPorRol`: el papel de ESTA pregunta (`null` = sin acotar). Entonces hay
   * una pregunta por (hecho, papel) y `bloquea` es lo que desbloquea contestarla para ése.
   */
  rol?: string | null;
  /**
   * Sólo con `preguntasPorSujeto`: el interviniente (o el bien) del que se pregunta. Hay una
   * pregunta por (hecho, interviniente): dos vendedores, dos estados civiles.
   */
  sujetoId?: string;
  objetoId?: string;
  /**
   * De un hecho de PERSONA: los tipos de interviniente a los que se aplican las reglas que bloquea (`condSujeto`/
   * `sujetoTipoCodigo` de sus roles). `null` = alguna no acota (vale para cualquiera); ausente en los demás. Quien
   * reparta una pregunta sin interviniente entre todos no debe hacerla a uno cuyo tipo conocido no encaja: GLOBAL-R48
   * («de persona física») preguntaba el tipo de documento al banco acreedor (#1101/#1102, 23-nov-2026).
   */
  paraTipos?: string[] | null;
}

export interface RequisitoResuelto {
  /** Id de la fila del catálogo global. Lo necesita quien aplique encima la capa por-org,
   *  que engancha sus overrides por `globalId`. */
  id: string;
  codigo: string;
  /**
   * De dónde le llega la regla al acto: la suya propia (`ACTO`) o una transversal de su
   * SUBFAMILIA, su FAMILIA o de TODOS los actos.
   */
  ambito: string;
  descripcion: string | null;
  tipo: 'OBLIGATORIO' | 'RECOMENDADO';
  momento: string;
  scopeGeneracion: string;
  ccaaCodigo: string;
  /** Documento concreto, o el grupo con sus alternativas. */
  documentoCodigo: string | null;
  evidenciaGrupo: { codigo: string; minRequerido: number; documentos: string[] } | null;
  responsable: string | null;
  metodo: string | null;
  comoObtener: string | null;
  estado: string;
  revisadoPor: string | null;
  /**
   * Qué hace el instrumento con el documento: NINGUNO (solo se recaba) o se RESEÑA,
   * INCORPORA, TESTIMONIA o PROTOCOLIZA. Lo que no es NINGUNO tiene que constar en la
   * escritura, y por eso el Revisor lo comprueba en el texto.
   */
  tratamientoInstrumento: string;
  fundamento: { norma: string | null; articulo: string | null; nota: string | null }[];
  /** Qué hechos faltan para decidir. Vacío en los firmes. */
  faltan: string[];
  /**
   * La regla está acotada a un caso —por condición o por tipo de objeto más estrecho que el
   * del acto— y no sale entera para cualquier expediente. Es lo que distingue un catálogo
   * curado de la lista heredada, que lo pedía todo siempre.
   */
  condicionada: boolean;
  /**
   * Todos los hechos que la regla mira, se conozcan o no. `faltan` es lo que bloquea HOY;
   * esto es lo que la decide siempre, y es lo que una pantalla necesita para seguir
   * enseñando el hecho después de contestarlo.
   */
  hechosQueDecide: string[];
  /**
   * Las condiciones de la regla en palabras, con el identificador exacto de cada dato entre
   * corchetes: «Estado civil [SUJETO.ESTADO_CIVIL] (rol VENDEDOR) = CASADO». Grupos alternativos
   * separados por « O ». Es lo que el evaluador por IA necesita para saber QUÉ buscar en las
   * fuentes (el motor sabe qué falta; sin esto, la IA no sabría qué significa).
   */
  condicionesTexto: string[];
  /**
   * Hechos que se han decidido con una PRESUNCIÓN del escenario base, no con un dato del
   * expediente. Vacío si no se pasaron presunciones o si todo lo que mira la regla se
   * sabía. La pantalla lo enseña («según el escenario base: …») porque una presunción
   * calla o impone documentos y quien lee la lista tiene que poder verlo y cambiarlo.
   */
  porPresuncion: string[];
  /** Roles a los que se pide (VENDEDOR, COMPRADOR…). Vacío = a cualquiera. */
  roles: string[];
  /** Instancias que genera: una por sujeto/objeto que haga match, según el scope. */
  instancias: { sujetoId?: string; objetoId?: string }[];
}

/** Hecho sintético: el tipo del objeto no es un atributo, pero se pregunta igual. */
export const FACT_TIPO_OBJETO = 'OBJETO.TIPO';
/** Hecho sintético gemelo para el interviniente: persona física, jurídica, sociedad de capital… */
export const FACT_TIPO_SUJETO = 'SUJETO.TIPO';
/** Respuesta a la pregunta de tipo: «ninguno de los tipos ofrecidos». Descarta sus reglas. */
export const TIPO_NINGUNO = 'NINGUNO_DE_ESTOS';
/**
 * Los otros dos ejes de condición del catálogo que no son hechos de `atributo_defs_global`:
 * `condMedioPago` (cheque, transferencia, efectivo…) y `condCausa` (renuncia de herencia,
 * codicilo…). Viven en columnas propias de la regla y el motor NO los miraba, así que una regla
 * «sólo si se paga con cheque» o «sólo si la causa es la renuncia» salía FIRME siempre: 297
 * reglas de acto y 8 transversales. El medio de pago reutiliza el hecho `ACTO.MEDIO_PAGO`, que
 * admite una lista (se puede pagar parte por transferencia y parte con cheque).
 */
export const FACT_MEDIO_PAGO = 'ACTO.MEDIO_PAGO';
export const FACT_CAUSA = 'ACTO.CAUSA';

export interface Resultado {
  firmes: RequisitoResuelto[];
  condicionados: RequisitoResuelto[];
  /**
   * Lo que un hecho conocido ha DESCARTADO. Se devuelve, no se calla: quien contesta «es
   * una finca rústica» tiene que poder ver que la cédula de habitabilidad se ha ido por eso,
   * o no se fía de la lista.
   */
  descartados: RequisitoResuelto[];
  preguntas: Pregunta[];
  diagnostico: {
    reglasConsideradas: number;
    descartadasPorJurisdiccion: number;
    sustituidasPorDelta: number;
    descartadasPorCondicion: number;
    descartadasPorObjeto: number;
    descartadasPorSujeto: number;
    sinRevisionNotarial: number;
    /** De las consideradas, cuántas son transversales (TODOS, FAMILIA o SUBFAMILIA). */
    transversales: number;
    /** Desplazadas por una regla más específica que pide lo mismo bajo las mismas condiciones. */
    desplazadasPorEspecificidad: number;
    /** Fuera de su vigencia a la fecha de referencia (0.3.32): aún no rige o ya no rige. */
    descartadasPorVigencia?: number;
    /** La fecha (AAAA-MM-DD) con que se ha decidido la vigencia, y de dónde sale. */
    fechaReferencia?: string;
    fechaReferenciaOrigen?: 'autorizacion' | 'opcion' | 'hoy';
  };
  /** Los datos derivados (`derivar`) con que se ha resuelto, para enseñarlos con su porqué. Lo que
   *  decidieron sale además en `porPresuncion` de cada regla, como cualquier supuesto. */
  derivados?: Derivado[];
}

/** Un dato derivado ya resuelto: el valor del tramo que se cumplió y su porqué. */
export interface Derivado {
  fact: string; valor: unknown; porQue: string | null;
  /** De qué interviniente es, si el dato es de SUJETO (`derivarPorSujeto`, 0.3.19). */
  sujetoId?: string;
  /** Sólo una PROPUESTA (el tramo `propone`): no cuenta como sabido; quien lo usa la enseña para confirmar. */
  propone?: boolean;
}

// ── evaluación ───────────────────────────────────────────────────────────────

const OPERADOR_TEXTO: Record<string, string> = {
  EQ: '=', NE: '≠', IN: 'es uno de', NOT_IN: 'no es ninguno de', GT: '>', GTE: '≥', LT: '<', LTE: '≤',
  INCLUYE: 'incluye', EXISTS: 'consta', NOT_EXISTS: 'no consta', IS_A: 'es un', MATCHES: 'tiene el formato',
};
function valorTexto(v: unknown): string {
  if (v === true) return 'SÍ';
  if (v === false) return 'NO';
  if (Array.isArray(v)) return v.map(valorTexto).join(', ');
  return v === null || v === undefined ? '' : String(v);
}
/** Una condición en palabras, con su dato entre corchetes (ver `condicionesTexto`). */
function condicionTexto(c: Cond, label: string): string {
  const op = OPERADOR_TEXTO[c.operador] ?? c.operador;
  const rol = c.scopeRolCodigo ? ` (rol ${c.scopeRolCodigo})` : '';
  const valor = c.operador === 'EXISTS' || c.operador === 'NOT_EXISTS' ? '' : ` ${valorTexto(c.valor)}`;
  return `${label} [${c.fact}]${rol} ${op}${valor}`.trim();
}

const y = (a: Ternario, b: Ternario): Ternario =>
  a === false || b === false ? false : a === null || b === null ? null : true;

const o = (a: Ternario, b: Ternario): Ternario =>
  a === true || b === true ? true : a === null || b === null ? null : false;

/**
 * Valor de un dato que NO EXISTE para ese interviniente o ese bien: el régimen económico de un
 * soltero, el estado civil de una sociedad. No es desconocido —se sabe que no hay—, y tratarlo
 * como UNKNOWN dejaba en duda toda condición «algún interviniente…» en cuanto uno de ellos no
 * tenía el dato (medido en PROD el 8-oct-2026: 60 de 141 informes con «falta régimen» lo
 * tenían leído de los casados).
 *
 * Un interviniente o bien para quien el dato no existe **no cumple la condición, con
 * cualquier operador**: la condición habla de quienes pueden tenerlo. Primero lo hice
 * casar con NE/NOT_IN/NOT_EXISTS y la foto del motor lo cazó: GLOBAL-R50 («activo esencial = NO
 * o no consta», de la SOCIEDAD que interviene) pasaba a firme en 678 casos porque el vendedor
 * persona física «no tenía activo esencial».
 */
export const NO_APLICA = 'NO_APLICA';

function comparar(op: string, valor: unknown, esperado: unknown): Ternario {
  if (valor === undefined) return null;
  // Una referencia a otro dato sólo se resuelve en `evaluar` (con los hechos); aquí no se sabe.
  if (esReferenciaDato(esperado)) return null;
  if (valor === NO_APLICA) return false;
  const lista = Array.isArray(esperado) ? esperado : [esperado];
  switch (op) {
    case 'EQ': return valor === esperado;
    case 'NE': return valor !== esperado;
    case 'IN': return lista.includes(valor as never);
    case 'NOT_IN': return !lista.includes(valor as never);
    case 'GT': case 'GTE': case 'LT': case 'LTE': {
      // FECHAS (0.3.32): dos fechas se comparan como fechas («2027-01-15», «15/01/2027»). Antes Number() daba NaN y la
      // condición salía siempre falsa. Si solo una de las dos es fecha, no se sabe.
      const fv = aFechaIso(valor), fe = aFechaIso(esperado);
      if (fv || fe) {
        if (!fv || !fe) return null;
        return op === 'GT' ? fv > fe : op === 'GTE' ? fv >= fe : op === 'LT' ? fv < fe : fv <= fe;
      }
      const a = Number(valor), b = Number(esperado);
      return op === 'GT' ? a > b : op === 'GTE' ? a >= b : op === 'LT' ? a < b : a <= b;
    }
    // El hecho puede ser un valor o una lista de valores: «¿se paga, entre otros, con cheque?».
    case 'INCLUYE': return Array.isArray(valor) ? valor.includes(esperado) : valor === esperado;
    // El FORMATO de un dato de texto (0.3.19): el número de un DNI («8 cifras y letra»). `esperado` es una expresión
    // regular; una mal escrita no se cumple ni se finge sabida: UNKNOWN.
    case 'MATCHES': {
      if (valor === null || valor === '') return false;
      try { return new RegExp(String(esperado)).test(String(valor)); } catch { return null; }
    }
    case 'EXISTS': return valor !== null && valor !== '';
    case 'NOT_EXISTS': return valor === null || valor === '';
    // IS_A necesita la jerarquía de tipos; hasta que se implemente NO se finge que se
    // sabe: devolver `false` escondería la regla y `true` la impondría. UNKNOWN la deja
    // pendiente, que es lo honesto.
    case 'IS_A': return null;
    default: return null;
  }
}

/**
 * COMPARAR CON OTRO DATO (0.3.29, 15-dic-2026; RDL 29/2026 art. 1: el precio no baja del 70 % de la tasación). El
 * `valor` de una condición puede ser una referencia a otro dato, multiplicado por un factor:
 *   `{ "fact": "ACTO.PRECIO", "op": "GTE", "valor": { "fact": "OBJETO.VALOR_TASACION_MERCADO", "factor": 0.7 } }`
 * (`dato` vale igual que `fact` dentro de la referencia). Va en `valor` y no en un campo nuevo para que pase tal cual
 * por las cargas del catálogo y el repositorio de sharedlib, sin publicar nada más.
 * Sólo con GT, GTE, LT, LTE, EQ y NE, y en números (también «250.000,50»). El otro dato se lee del acto, del mismo
 * interviniente o bien si es de su ámbito, o del único bien/interviniente que lo tiene (con la instancia fijada, de
 * ésa). Si falta cualquiera de los dos, la condición NO SE SABE y se pregunta lo que falta: nunca un «cumple» por
 * defecto. Varios bienes con valores distintos: tampoco se sabe (no hay un único «el valor de tasación»).
 */
export interface ReferenciaDato { dato?: string; fact?: string; factor?: number }

export function esReferenciaDato(v: unknown): v is ReferenciaDato {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const r = v as { dato?: unknown; fact?: unknown };
  return typeof r.dato === 'string' || typeof r.fact === 'string';
}

/** El dato al que apunta una referencia. */
const datoDe = (r: ReferenciaDato): string => (r.fact ?? r.dato) as string;

/**
 * Una fecha como «AAAA-MM-DD» (0.3.32): ISO (también con hora, «2027-01-15T10:00:00Z», o un Date) o española
 * («15/01/2027», «15-01-2027»). Lo que no es una fecha válida, `null`. Las cadenas ISO ordenan como fechas.
 */
export function aFechaIso(v: unknown): string | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  if (typeof v !== 'string') return null;
  const t = v.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(t);
  let y: number, mo: number, d: number;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if ((m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(t))) { d = +m[1]; mo = +m[2]; y = +m[3]; }
  else return null;
  const f = new Date(Date.UTC(y, mo - 1, d));
  if (f.getUTCFullYear() !== y || f.getUTCMonth() !== mo - 1 || f.getUTCDate() !== d) return null;
  return f.toISOString().slice(0, 10);
}

/** Dato del acto que fija la fecha de referencia de la vigencia, si se conoce. */
export const FACT_FECHA_AUTORIZACION = 'ACTO.FECHA_AUTORIZACION';

/**
 * ¿Rige la regla en `fecha` (AAAA-MM-DD)? `vigenteDesde` y `vigenteHasta` son los dos días INCLUIDOS (el catálogo
 * escribe `vigencia: {desde: "2026-10-08", hasta: "2030-12-31"}`: el 31-dic aún rige). Sin fechas, siempre.
 */
export function reglaVigente(r: { vigenteDesde?: unknown; vigenteHasta?: unknown }, fecha: string): boolean {
  const desde = aFechaIso(r.vigenteDesde ?? null);
  const hasta = aFechaIso(r.vigenteHasta ?? null);
  if (desde && fecha < desde) return false;
  if (hasta && fecha > hasta) return false;
  return true;
}

/** Un importe como número: 250000, «250000.5», «250.000,50». Lo que no es un número, `null`. */
export function aNumero(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  let t = v.trim().replace(/\s|€/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** La comparación con un dato de referencia ya leído (`otro` = su valor × factor). */
function compararConDato(op: string, valor: unknown, otro: number): Ternario {
  if (valor === undefined) return null;
  if (valor === NO_APLICA) return false;
  const n = aNumero(valor);
  if (n === null) return null;
  switch (op) {
    case 'GT': return n > otro;
    case 'GTE': return n >= otro;
    case 'LT': return n < otro;
    case 'LTE': return n <= otro;
    // Importes: al céntimo.
    case 'EQ': return Math.abs(n - otro) < 0.005;
    case 'NE': return Math.abs(n - otro) >= 0.005;
    default: return null;
  }
}

export type Cond = {
  fact: string; operador: string; valor: unknown; scopeRolCodigo: string | null; grupo: number;
  /** Para qué tipo de interviniente o de bien existe el dato (`atributo_defs_global`
   *  `sujetoTipoCodigo`/`objetoTipoCodigo`): el estado civil, de persona física. En uno de otro
   *  tipo el dato vale NO_APLICA. Nulo = existe para todos. */
  paraTipo?: string | null;
};

/**
 * CUÁNDO EXISTE UN DATO (`atributo_defs_global.existeSi`, 0.3.16; antes, la tabla `DEPENDE_DE` escrita
 * aquí y otra vez en Redactor): sólo si otros datos del MISMO interviniente o bien cumplen sus
 * condiciones. El régimen económico, si está casada.
 *
 * `preguntable`: todas sus condiciones traen cómo preguntarlas (`def`). Sólo entonces, si una no se
 * sabe, se pregunta ésa en lugar del dependiente (garaje de Sabadell en LOCAL, 14-nov-2026: a dos
 * solteros se les preguntó el régimen antes que el estado civil, se contestó «Gananciales» y la
 * escritura salió «para su sociedad de gananciales»).
 */
export type Existencias = Map<string, { si: ExisteSiDef['si']; preguntable: boolean }>;

/** ¿Existe el dato `fact` para quien tiene estos `hechos`? `true`, `false` o los datos de su condición que faltan. */
export function existePara(
  existencias: Existencias, fact: string, hechos: Record<string, unknown>, presunciones: Record<string, unknown> = {},
): true | false | string[] {
  const e = existencias.get(fact);
  if (!e) return true;
  const faltan: string[] = [];
  for (const c of e.si) {
    if (c.fact === fact) continue;
    const nombre = c.fact.split('.').slice(1).join('.');
    const v = hechos[nombre] !== undefined ? hechos[nombre] : presunciones[c.fact];
    const r = comparar(c.op, v, c.valor);
    if (r === false) return false;
    if (r === null) faltan.push(c.fact);
  }
  return faltan.length ? faltan : true;
}

/** Las existencias del repositorio, como mapa. Sin el método, ninguna: todo dato existe. */
async function cargarExistencias(repo: RepositorioRequisitos): Promise<Existencias> {
  const defs = repo.existencias ? await repo.existencias() : [];
  return new Map(defs.map((d) => [d.fact, { si: d.si, preguntable: d.si.length > 0 && d.si.every((c) => c.def) }]));
}

/**
 * Datos que se DEDUCEN DEL ROL del interviniente cuando el expediente no los trae (8-oct-2026).
 * No se pueden presumir: una presunción vale igual para todos los intervinientes, y
 * `DISPONE_DE_SUS_BIENES` es cierto para el vendedor y falso para el comprador. Presumirlo
 * `false` callaba la autorización judicial cuando vende un menor; presumirlo `true` la pedía
 * cuando compra. El rol lo dice: lo que cuelga de DISPONENTE dispone y lo que cuelga de
 * ADQUIRENTE no. Un rol fuera de las dos ramas, o un interviniente sin rol, sigue sin saberse
 * (se pregunta). Un dato del expediente manda siempre sobre lo deducido.
 */
const DEDUCIDO_DEL_ROL: Record<string, [rolBase: string, valor: unknown][]> = {
  'SUJETO.DISPONE_DE_SUS_BIENES': [['DISPONENTE', true], ['ADQUIRENTE', false]],
};

/**
 * Datos del estado civil y familiar de una PARTE del negocio. Los de quien acompaña a otro
 * (representante, asistente, intérprete: `NodoTipo.acompana`) no cuentan en una condición
 * sin rol («algún interviniente casado en gananciales»): el que comparece por otro no es
 * quien vende ni quien compra.
 */
const DE_LA_PARTE = new Set([
  'SUJETO.ESTADO_CIVIL', 'SUJETO.REGIMEN_ECONOMICO', 'SUJETO.REGIMEN_ECONOMICO_MATRIMONIAL',
  'SUJETO.REGIMEN_ES_CAPITULADO', 'SUJETO.CONYUGE_NO_SEPARADO', 'SUJETO.VECINDAD_CIVIL',
  'SUJETO.PAREJA_ESTABLE', 'SUJETO.PAREJA_ESTABLE_INSCRITA',
]);
const RAICES_TIPO = new Set(['SUJETO', 'OBJETO']);

/**
 * Evalúa las condiciones de una regla contra los hechos. Devuelve el ternario y los hechos
 * que faltaron, que son las preguntas. Exportada para que las reglas PROPIAS de una
 * notaría (override con condiciones) se evalúen exactamente igual que las del golden.
 */
export function evaluar(
  condiciones: Cond[],
  hechos: Hechos,
  ambitoDe: (fact: string) => string,
  presunciones: Record<string, unknown> = {},
  /**
   * Cómo se decide que un rol cumple el `scopeRolCodigo` de una condición. Opcional y con
   * igualdad por defecto para no romper a quien ya llama a `evaluar` con cuatro argumentos;
   * el motor le pasa el recorrido por la jerarquía.
   */
  esUnRol: (rol: string | null | undefined, exigido: string) => boolean = (rol, exigido) => rol === exigido,
  /** La jerarquía de tipos de interviniente y de bien, para saber si un dato existe para él. */
  esUnTipo: (tipo: string | null | undefined, exigido: string) => boolean = (tipo, exigido) => tipo === exigido,
  /**
   * Evaluar para UNA instancia (10-oct-2026): en las condiciones que le alcanzan, sólo cuenta ese
   * interviniente o ese bien; las que hablan de otros (otro papel) siguen mirando a los suyos.
   */
  fijar: { sujetoId?: string; objetoId?: string } = {},
  /**
   * ¿El rol acompaña a otra persona (representante, asistente…)? Sus datos de estado civil no
   * cuentan en una condición sin rol. Lo decide el catálogo de roles (`NodoTipo.acompana`); sin
   * él, nadie acompaña.
   */
  acompana: (rol: string | null | undefined) => boolean = () => false,
  /** Cuándo existe cada dato (`existeSi`, 0.3.16). Sin ellas, todo dato existe. */
  existencias: Existencias = new Map(),
): { valor: Ternario; faltan: string[]; presumidos: string[]; faltanPorRol: string[]; faltanPorSujeto: string[] } {
  if (condiciones.length === 0) return { valor: true, faltan: [], presumidos: [], faltanPorRol: [], faltanPorSujeto: [] };
  // Tercera fuente de valor, después del dato: lo que el escenario base presume. Solo
  // entra donde el dato falta, y se deja rastro de dónde entró.
  const presumidos = new Set<string>();
  const conPresuncion = (fact: string, v: unknown): unknown => {
    if (v !== undefined) return v;
    if (!(fact in presunciones)) return undefined;
    presumidos.add(fact);
    return presunciones[fact];
  };

  /**
   * El otro dato de una condición con referencia (`esReferenciaDato`), × factor. `undefined` = falta (se pregunta
   * el dato referenciado); `null` = no se puede saber (varios valores, o no es un número).
   */
  const leerReferencia = (ref: ReferenciaDato, propio?: { ambito: string; hechos: Record<string, unknown> }): number | null | undefined => {
    const ambitoRef = ambitoDe(datoDe(ref));
    const nombreRef = datoDe(ref).split('.').slice(1).join('.');
    let v: unknown;
    if (propio && propio.ambito === ambitoRef) v = conPresuncion(datoDe(ref), propio.hechos[nombreRef]);
    else if (ambitoRef === 'ACTO') v = conPresuncion(datoDe(ref), hechos.acto?.[nombreRef]);
    else {
      let lista: { id: string; hechos: Record<string, unknown> }[] = ambitoRef === 'SUJETO' ? (hechos.sujetos ?? []) : (hechos.objetos ?? []);
      const fijo = ambitoRef === 'SUJETO' ? fijar.sujetoId : fijar.objetoId;
      if (fijo && lista.some((x) => x.id === fijo)) lista = lista.filter((x) => x.id === fijo);
      if (lista.length === 0) v = conPresuncion(datoDe(ref), undefined);
      else {
        const valores = lista.map((x) => x.hechos[nombreRef]);
        if (valores.some((x) => x === undefined || x === null || x === '')) return undefined;
        const nums = valores.map(aNumero);
        if (nums.some((x) => x === null) || new Set(nums).size > 1) return null;
        v = nums[0];
      }
    }
    if (v === undefined || v === null || v === '') return undefined;
    const n = aNumero(v);
    return n === null ? null : n * (typeof ref.factor === 'number' ? ref.factor : 1);
  };
  /** `comparar`, o con el otro dato si la condición lo referencia; lo que falta de él, a `faltaRef`. */
  let faltaRef: string | null = null;
  const compararCond = (c: Cond, valor: unknown, propio?: { ambito: string; hechos: Record<string, unknown> }): Ternario => {
    if (!esReferenciaDato(c.valor)) return comparar(c.operador, valor, c.valor);
    const otro = leerReferencia(c.valor, propio);
    if (otro === undefined) {
      if (valor === NO_APLICA) return false;
      faltaRef = datoDe(c.valor);
      return null;
    }
    if (otro === null) return valor === NO_APLICA ? false : null;
    return compararConDato(c.operador, valor, otro);
  };

  const porGrupo = new Map<number, Cond[]>();
  for (const c of condiciones) {
    const g = porGrupo.get(c.grupo) ?? [];
    g.push(c);
    porGrupo.set(c.grupo, g);
  }

  const faltan = new Set<string>();
  // Lo mismo, con el papel al que acota la condición (`fact@ROL`, `fact@` sin acotar): un
  // estado civil puede faltar para el vendedor y estar contestado para el comprador.
  const faltanPorRol = new Set<string>();
  // Y con el interviniente o el bien concreto que no lo tiene (`fact@ROL#id`).
  const faltanPorSujeto = new Set<string>();
  let total: Ternario = false;             // OR entre grupos: el neutro es FALSE
  for (const grupo of porGrupo.values()) {
    let acum: Ternario = true;             // AND dentro del grupo: el neutro es TRUE
    for (const c of grupo) {
      const ambito = ambitoDe(c.fact);
      const nombre = c.fact.split('.').slice(1).join('.');
      let v: Ternario;
      if (ambito === 'ACTO') {
        faltaRef = null;
        v = compararCond(c, conPresuncion(c.fact, hechos.acto?.[nombre]));
      } else {
        // Sujetos y objetos: basta que UNO haga match. Con `scopeRolCodigo` se acota a
        // los que tienen ese rol -«casado, pero el VENDEDOR»-.
        let cands = ambito === 'SUJETO'
          ? (hechos.sujetos ?? []).filter((s) => c.scopeRolCodigo
            ? esUnRol(s.rol, c.scopeRolCodigo)
            : !(DE_LA_PARTE.has(c.fact) && acompana(s.rol)))
          : (hechos.objetos ?? []);
        const fijo = ambito === 'SUJETO' ? fijar.sujetoId : fijar.objetoId;
        // La instancia de una persona que NO tiene el papel al que acota la condición: la condición no es suya y no se
        // lee de otro de ese papel (Catálogo, 10-dic-2026: la del COMPRADOR tomaba el ACTIVO_ESENCIAL del DISPONENTE y
        // le pedía la certificación de la junta de la vendedora; GLOBAL-R49/R50/R152, 0501-R18).
        const todos = ambito === 'SUJETO' ? (hechos.sujetos ?? []) : (hechos.objetos ?? []);
        const fueraDeSuPapel = !!fijo && !!c.scopeRolCodigo && !cands.some((x) => x.id === fijo) && todos.some((x) => x.id === fijo);
        if (fijo && cands.some((x) => x.id === fijo)) cands = cands.filter((x) => x.id === fijo);
        // Sin intervinientes u objetos, la presunción hace de interviniente u objeto virtual.
        // El tipo de bien o de interviniente no es un atributo: vive en `tipo`, no en
        // `hechos`. Una condición sobre OBJETO.TIPO / SUJETO.TIPO (reglas propias de una
        // notaría) lo lee de ahí.
        // Los datos de su `existeSi` que faltan para el candidato que se está leyendo (ver abajo).
        let pendiente: string[] | null = null;
        const leer = (x: { tipo?: string | null; rol?: string | null; hechos: Record<string, unknown> }): unknown => {
          if (nombre === 'TIPO') return x.tipo ?? undefined;
          // ¿Existe el dato para éste? Si no, NO_APLICA aunque haya respuesta: un «Gananciales» contestado
          // antes de saber que es soltero se aparta (no se borra: si resulta casado, vuelve a valer).
          const ex = existePara(existencias, c.fact, x.hechos, presunciones);
          if (ex === false) return NO_APLICA;
          const v = x.hechos[nombre];
          if (v !== undefined) return v;
          // ¿Lo dice su rol? (DISPONE_DE_SUS_BIENES: vendedor sí, comprador no). Sólo con un rol
          // declarado: sin rol, el comodín de Redactor lo haría a la vez disponente y adquirente.
          if (x.rol) for (const [base, valor] of DEDUCIDO_DEL_ROL[c.fact] ?? []) if (esUnRol(x.rol, base)) return valor;
          // El dato no está: ¿es que no existe para éste, por su tipo?
          if (c.paraTipo && !RAICES_TIPO.has(c.paraTipo) && x.tipo && !esUnTipo(x.tipo, c.paraTipo)) return NO_APLICA;
          // ¿O es que aún no se sabe si existe? Entonces lo que falta es el dato del que depende.
          if (Array.isArray(ex) && existencias.get(c.fact)?.preguntable) pendiente = ex;
          return undefined;
        };
        if (fueraDeSuPapel) {
          v = false;
        } else if (cands.length === 0) {
          // Sin intervinientes con datos (Redactor, antes de que los tengan): también aquí cuenta si el dato existe,
          // con lo que presume el caso. Si no se sabe, se pide el dato del que depende (garaje de Sabadell, 2.ª pasada
          // del 14-nov-2026: las tarjetas del régimen salían antes que las del estado civil).
          const ex = existePara(existencias, c.fact, {}, presunciones);
          const pend = Array.isArray(ex) && existencias.get(c.fact)?.preguntable && !(c.fact in presunciones) ? ex : null;
          faltaRef = null;
          v = ex === false ? false : compararCond(c, conPresuncion(c.fact, undefined), { ambito, hechos: {} });
          // Si lo que falta es el otro dato (y éste se sabe), se pregunta ése.
          // Lectura SIN anotar la presunción (0.3.30): `conPresuncion` la marca como usada y, con `ex === false`, la
          // condición ya está decidida sin ella; anotarla llenaba `porPresuncion` (traza) sin cambiar el resultado.
          const valorPropio = c.fact in presunciones ? presunciones[c.fact] : undefined;
          if (v === null) for (const f of pend ?? (faltaRef && valorPropio !== undefined ? [faltaRef] : [c.fact, ...(faltaRef ? [faltaRef] : [])])) { faltan.add(f); faltanPorRol.add(`${f}@${c.scopeRolCodigo ?? ''}`); }
        } else {
          const porCand = cands.map((x) => {
            pendiente = null;
            faltaRef = null;
            const propio = conPresuncion(c.fact, leer(x));
            const r = compararCond(c, propio, { ambito, hechos: x.hechos });
            const delOtro: string[] | null = r === null && faltaRef ? (propio === undefined ? [c.fact, faltaRef] : [faltaRef]) : null;
            return { r, pend: r === null ? (pendiente as string[] | null) ?? delOtro : null };
          });
          v = porCand.reduce<Ternario>((a, b) => o(a, b.r), false);
          if (v === null) cands.forEach((x, i) => {
            const { r, pend } = porCand[i];
            if (r !== null) return;
            // Falta el dato del que depende: se pide ése, de este mismo interviniente o bien, y el
            // dependiente espera a la vuelta siguiente.
            for (const f of pend ?? [c.fact]) {
              faltan.add(f);
              faltanPorRol.add(`${f}@${c.scopeRolCodigo ?? ''}`);
              faltanPorSujeto.add(`${f}@${c.scopeRolCodigo ?? ''}#${x.id}`);
            }
          });
        }
      }
      if (v === null && ambito === 'ACTO') {
        const propioActo = conPresuncion(c.fact, hechos.acto?.[nombre]);
        for (const f of faltaRef && propioActo !== undefined ? [faltaRef] : [c.fact, ...(faltaRef ? [faltaRef] : [])]) {
          faltan.add(f);
          faltanPorRol.add(`${f}@${c.scopeRolCodigo ?? ''}`);
        }
      }
      acum = y(acum, v);
    }
    total = o(total, acum);
  }
  // Si el conjunto resuelve a TRUE o FALSE, lo que faltó por el camino ya no bloquea.
  return {
    valor: total,
    faltan: total === null ? [...faltan] : [],
    presumidos: [...presumidos],
    faltanPorRol: total === null ? [...faltanPorRol] : [],
    faltanPorSujeto: total === null ? [...faltanPorSujeto] : [],
  };
}

/**
 * ¿Aplica la regla por el TIPO de objeto que declara? Misma lógica ternaria que las
 * condiciones, porque es una condición: «solo viviendas», «solo rústicas».
 *
 * El golden lo expresa con `objetos: [VIVIENDA]` en la regla, no con un hecho, y el
 * contrato (§7 paso 4) dice que esas tablas «filtran matches». Filtrar solo las instancias
 * dejaba la regla viva con cero instancias, y para quien lee la lista —el Revisor, que no
 * tiene expediente— eso era una regla FIRME: la advertencia de retracto de colindantes
 * sobre fincas rústicas salía en la venta de un piso, y la cédula de habitabilidad en la
 * de una finca rústica. Justo el defecto que el modelo v0.3 existe para no cometer.
 *
 *   sin objetos en los hechos   → no se sabe (null), salvo que el tipo declarado sea el
 *                                 del acto entero (INMUEBLE en una compraventa), que
 *                                 entonces no acota nada y la regla aplica.
 *   algún objeto hace match     → aplica.
 *   ninguno, pero el tipo del objeto es un ANCESTRO del que pide la regla
 *                               → no se sabe: «urbano» aún puede ser «vivienda».
 *   ninguno, y todos con tipo   → no aplica: se descarta.
 *   ninguno, y alguno sin tipo  → no se sabe.
 */
function aplicaPorObjeto(
  tiposRegla: string[],
  hechos: Hechos,
  esUn: (tipo: string | null | undefined, exigido: string) => boolean,
  estrecha: boolean,
  tipoPresumido?: string,
): Ternario {
  if (tiposRegla.length === 0) return true;
  // El tipo presumido rellena los objetos sin tipo, o hace de objeto virtual si no hay.
  const objs = (hechos.objetos ?? []).map((ob) => ({ ...ob, tipo: ob.tipo ?? tipoPresumido ?? null, presumido: !ob.tipo && !!tipoPresumido }));
  if (objs.length === 0) {
    if (tipoPresumido) return aplicaPorObjeto(tiposRegla, { objetos: [{ id: '*', tipo: null, hechos: {} }] }, esUn, estrecha, tipoPresumido);
    return estrecha ? null : true;
  }
  const conTipo = objs.filter((o) => o.tipo);
  if (conTipo.some((o) => tiposRegla.some((t) => esUn(o.tipo, t)))) return true;
  // Un tipo PADRE del que pide la regla —«es urbano, no sé si vivienda»— no la descarta:
  // el bien podría ser ese subtipo. Solo un tipo ajeno (rústica frente a vivienda) descarta.
  // Salvo que el tipo sea PRESUNCIÓN: el escenario base presume el caso ordinario, y lo
  // excepcional se presume falso. Ver `aplicaPorSujeto`.
  if (conTipo.some((o) => !o.presumido && tiposRegla.some((t) => esUn(t, o.tipo as string)))) return null;
  return conTipo.length < objs.length ? null : false;
}

/**
 * Lo mismo para el TIPO DE SUJETO que declaran los roles de la regla («el VENDEDOR, si es
 * persona jurídica»). Aquí la base es implícita: una regla sin tipo vale para cualquier
 * interviniente, así que cualquier tipo declarado acota, sin necesidad de deducirlo. Sin
 * esto, la escritura de nombramiento de administrador salía en toda compraventa entre
 * particulares: el golden lo decía y nadie lo leía.
 */
function aplicaPorSujeto(
  tiposRegla: string[],
  hechos: Hechos,
  esUn: (tipo: string | null | undefined, exigido: string) => boolean,
  tipoPresumido?: string,
): Ternario {
  if (tiposRegla.length === 0) return true;
  const sujetos = (hechos.sujetos ?? []).map((su) => ({ ...su, tipo: su.tipo ?? tipoPresumido ?? null, presumido: !su.tipo && !!tipoPresumido }));
  if (sujetos.length === 0) {
    if (tipoPresumido) return aplicaPorSujeto(tiposRegla, { sujetos: [{ id: '*', tipo: null, hechos: {} }] }, esUn, tipoPresumido);
    return null;
  }
  const conTipo = sujetos.filter((s) => s.tipo);
  if (conTipo.some((s) => tiposRegla.some((t) => esUn(s.tipo, t)))) return true;
  // Un tipo conocido PADRE del que pide la regla no la descarta: una persona física puede ser
  // apoderado, menor o tener medidas de apoyo, y eso no se sabe. Pero un tipo PRESUMIDO es el
  // caso ordinario del escenario base —«persona física» que actúa por sí, mayor y sin apoyos—,
  // y ahí lo excepcional se presume falso, igual que las reglas del acto presumen
  // `SUJETO.ACTUA_POR_REPRESENTANTE = false`. Las transversales lo expresan con subtipos
  // (PF_APODERADO, PF_MENOR_*…): sin esto quedaban todas pendientes con el escenario puesto.
  if (conTipo.some((s) => !s.presumido && tiposRegla.some((t) => esUn(t, s.tipo as string)))) return null;
  return conTipo.length < sujetos.length ? null : false;
}

// ── resolución ───────────────────────────────────────────────────────────────

export interface OpcionesMotor {
  /** `''` = solo estatal. Si se pasa una CCAA, sus deltas sustituyen o complementan. */
  ccaaCodigo?: string;
  /**
   * VIGENCIA (0.3.32): fecha (AAAA-MM-DD) a la que se decide qué reglas rigen cuando el acto no trae
   * `ACTO.FECHA_AUTORIZACION`. Manda la de autorización si se conoce; si no, ésta; si no, hoy. Una regla fuera de su
   * vigencia no se sirve (sale en `diagnostico.descartadasPorVigencia`).
   */
  fechaReferencia?: string;
  /** Estados que se sirven. Por defecto TODOS: se despliega lo no revisado con aviso. */
  estados?: string[];
  /**
   * Escenario base: valor que se da por cierto para cada hecho que el expediente no
   * conoce (`{ 'SUJETO.ES_MENOR': false, 'OBJETO.TIPO': 'VIVIENDA' }`). Nunca pisa un dato
   * conocido. Lo decidido con ellas sale en `porPresuncion` de cada regla.
   */
  presunciones?: Record<string, unknown>;
  /**
   * Capa del catálogo (`capa.ts`): `auto` (por defecto) = el golden si el acto lo tiene, si no
   * la lista básica; `basica` = siempre la lista de siempre (Lista básica de Consultor).
   */
  capa?: Capa;
  /**
   * Un interviniente SIN rol cuenta para cualquier rol (menos el de representante). Es el caso
   * de Redactor: el operador contesta sobre «el interviniente» sin decir cuál, y las 175
   * condiciones acotadas a un rol («el VENDEDOR casado») no se resolvían nunca aunque se
   * contestaran (medido el 8-oct-2026: 9 preguntas en 0501, 8 en 1103). Los intervinientes con
   * rol —los que lee la IA— siguen acotando como siempre.
   */
  rolComodin?: boolean;
  /**
   * Derivar también los datos de INTERVINIENTE (`SUJETO.*`), uno por cada uno (0.3.19, Redactor): la nacionalidad de
   * quien se identifica con DNI. Sin esto, como siempre: sólo datos del ACTO.
   */
  derivarPorSujeto?: boolean;
  /**
   * Una pregunta por (hecho, papel) en vez de una por hecho: `ESTADO_CIVIL` del VENDEDOR y del
   * COMPRADOR son dos preguntas, cada una con su `bloquea`. Para quien guarda los hechos por
   * papel (Redactor con `:REQ(…@ROL)`, plan REQ_CATALOGO_IUI). Por defecto, una por hecho, como
   * siempre, con los papeles en `roles`.
   */
  preguntasPorRol?: boolean;
  /**
   * Una pregunta por (hecho, interviniente o bien) cuando el expediente los trae: con dos
   * vendedores, el estado civil se pregunta de cada uno (`sujetoId`, `objetoId`). Donde no hay a
   * quién preguntar (ningún interviniente con ese papel), se cae a `preguntasPorRol`.
   */
  preguntasPorSujeto?: boolean;
}

/**
 * LOS DATOS DERIVADOS (catálogo 1.1.63, 7-nov-2026). El catálogo declara que un dato sale de otros
 * (`atributo_defs_global.deriva`): tramos en orden, cada uno con sus condiciones, escritas y
 * evaluadas como las de una regla de acto (`evaluar`: «algún bien», «algún interviniente», con su
 * papel; NO_APLICA es falso). Así una regla jurídica —los diez años del seguro decenal— vive en el
 * catálogo y la calculan igual Redactor, Consultor y Notaría, en vez de estar escrita en una app.
 *
 *   · el primer tramo que sale TRUE da el valor;
 *   · uno que sale FALSE deja pasar al siguiente;
 *   · uno que sale NULL (falta un dato) PARA: no se deriva nada y el dato se pregunta. Saltarlo
 *     daría el valor de un tramo posterior cuando el anterior quizá se cumplía.
 *
 * Lo contestado manda: un dato con respuesta no se deriva. Un dato no se deriva de sí mismo (esa
 * condición se ignora). Las condiciones ven lo contestado y, donde falta, lo que presume el caso;
 * y lo ya derivado antes en la lista, en su orden.
 */
export function derivar(
  defs: DerivadoDef[],
  hechos: Hechos,
  presunciones: Record<string, unknown>,
  ctx: CtxDerivar = {},
): Derivado[] {
  return derivarConDudas(defs, hechos, presunciones, ctx).derivados;
}

type CtxDerivar = {
  porSujeto?: boolean;
  esUn?: (tipo: string | null | undefined, exigido: string) => boolean;
  esUnRol?: (rol: string | null | undefined, exigido: string) => boolean;
  acompana?: (rol: string | null | undefined) => boolean;
};

/**
 * El tramo en el que PARÓ un derivado: lo que falta en él es lo que hay que preguntar (Catálogo,
 * 7-nov-2026: «que se pregunte lo que falta en ese tramo, no el dato derivado»). Si el oficial
 * contesta directamente el derivado, manda lo contestado, como siempre.
 */
interface DudaDerivado {
  si: DerivadoDef['tramos'][number]['si'];
  faltan: string[];
  faltanPorRol: string[];
  faltanPorSujeto: string[];
}

/** El tipo deducido de un interviniente pasa a ser el suyo si no traía uno, o si traía uno más general
 *  (PERSONA_JURIDICA y se deduce SL): el más concreto. Si no, null. */
function tipoDeducido(
  actual: string | null | undefined,
  deducido: unknown,
  esUn?: (tipo: string | null | undefined, exigido: string) => boolean,
): string | null {
  if (deducido === undefined || deducido === null || deducido === '') return null;
  const d = String(deducido);
  if (!actual) return d;
  return d !== actual && !!esUn?.(d, actual) ? d : null;
}

function derivarConDudas(
  defs: DerivadoDef[],
  hechos: Hechos,
  presunciones: Record<string, unknown>,
  ctx: CtxDerivar = {},
): { derivados: Derivado[]; dudas: Map<string, DudaDerivado> } {
  const out: Derivado[] = [];
  const dudas = new Map<string, DudaDerivado>();
  let pres = presunciones;
  const ambitoDe = (fact: string) => fact.split('.')[0];
  // Los intervinientes, con lo que se les va derivando: un derivado puede salir de otro anterior en la lista.
  const sujetos = (hechos.sujetos ?? []).map((s) => ({ ...s, hechos: { ...s.hechos } }));
  const conSujetos = (): Hechos => ({ ...hechos, sujetos });
  // Primero los de interviniente y después los del acto (0.3.31, 17-dic-2026): un dato del acto puede salir de uno
  // del interviniente (ADQUIRENTE_ES_ENTIDAD de su TIPO deducido del NIF) y el orden de las filas no está garantizado.
  // Dentro de cada ámbito se conserva el orden de la lista.
  const orden = (d: DerivadoDef) => (ambitoDe(d.fact) === 'SUJETO' ? 0 : 1);
  for (const d of [...defs].sort((a, b) => orden(a) - orden(b))) {
    // LOS DE INTERVINIENTE (0.3.19, con `porSujeto`): un valor por cada uno, con las condiciones de SUJETO mirando
    // sólo a ése (`fijar`). Lo contestado de esa persona manda. Sin dudas: lo que falta se pregunta de esa persona,
    // como cualquier dato suyo.
    if (ambitoDe(d.fact) === 'SUJETO' && ctx.porSujeto) {
      const nombre = d.fact.split('.').slice(1).join('.');
      for (const s of sujetos) {
        if (s.hechos[nombre] !== undefined) continue;
        for (const t of d.tramos) {
          const conds: Cond[] = t.si.filter((c) => c.fact !== d.fact).map((c) => ({
            fact: c.fact, operador: c.op, valor: c.valor, scopeRolCodigo: c.scopeRol ?? null, grupo: 0, paraTipo: c.paraTipo ?? null,
          }));
          const r = evaluar(conds, conSujetos(), ambitoDe, pres, ctx.esUnRol, ctx.esUn, { sujetoId: s.id }, ctx.acompana);
          if (r.valor === null) break;
          if (r.valor === true) {
            out.push({ fact: d.fact, valor: t.valor, porQue: t.porQue ?? null, sujetoId: s.id, ...(t.propone ? { propone: true } : {}) });
            if (!t.propone) {
              s.hechos[nombre] = t.valor;
              // Su TIPO deducido es también SU tipo, que es de donde lo leen las condiciones sobre SUJETO.TIPO (`leer`):
              // sin esto, un dato del acto derivado después veía la presunción del caso (persona física) y no la S.L.
              // del NIF (Catálogo, 17-dic-2026). Misma regla que al cerrar (`resolver`): si no traía tipo, o traía uno
              // más general.
              const tipo = d.fact === FACT_TIPO_SUJETO ? tipoDeducido(s.tipo, t.valor, ctx.esUn) : null;
              if (tipo) s.tipo = tipo;
            }
            break;
          }
        }
      }
      continue;
    }
    // Sólo datos del ACTO: uno de interviniente o de bien sería un valor por cada uno, y las
    // presunciones valen para todos.
    if (ambitoDe(d.fact) !== 'ACTO') continue;
    if (hechos.acto?.[d.fact.split('.').slice(1).join('.')] !== undefined) continue;
    for (const t of d.tramos) {
      const conds: Cond[] = t.si.filter((c) => c.fact !== d.fact).map((c) => ({
        fact: c.fact, operador: c.op, valor: c.valor, scopeRolCodigo: c.scopeRol ?? null, grupo: 0, paraTipo: c.paraTipo ?? null,
      }));
      const r = evaluar(conds, conSujetos(), ambitoDe, pres, ctx.esUnRol, ctx.esUn, {}, ctx.acompana);
      if (r.valor === null) {
        dudas.set(d.fact, { si: t.si.filter((c) => c.fact !== d.fact), faltan: r.faltan, faltanPorRol: r.faltanPorRol, faltanPorSujeto: r.faltanPorSujeto });
        break;
      }
      if (r.valor === true) {
        out.push({ fact: d.fact, valor: t.valor, porQue: t.porQue ?? null, ...(t.propone ? { propone: true } : {}) });
        if (!t.propone) pres = { ...pres, [d.fact]: t.valor };
        break;
      }
    }
  }
  return { derivados: out, dudas };
}

/** `derivar` con las jerarquías del repositorio: para quien necesita lo derivado sin resolver el acto
 *  (Redactor, para contestar con ello las casillas del esquema). */
export async function derivarHechos(
  repo: RepositorioRequisitos,
  hechos: Hechos,
  opciones: Pick<OpcionesMotor, 'presunciones' | 'rolComodin' | 'derivarPorSujeto'> = {},
): Promise<Derivado[]> {
  if (!repo.derivados) return [];
  const defs = await repo.derivados();
  if (!defs.length) return [];
  return derivar(defs, hechos, opciones.presunciones ?? {}, { ...await jerarquias(repo, opciones.rolComodin), porSujeto: opciones.derivarPorSujeto });
}

/**
 * Las jerarquías de tipos y de roles, ya como funciones: `esUn` (una VIVIENDA es un INMUEBLE),
 * `subeRol` (un VENDEDOR es un DISPONENTE), `acompana` y el `esUnRol` que usan las condiciones. Las
 * comparten la resolución y la derivación (`derivarHechos`), para que evalúen exactamente igual.
 */
async function jerarquias(repo: RepositorioRequisitos, rolComodin?: boolean) {
  // La jerarquía is-a de los tipos de objeto y sujeto. Sin ella, una regla que pide
  // INMUEBLE no encuentra una VIVIENDA, y los requisitos MÁS BÁSICOS -la nota simple, la
  // referencia catastral- generan CERO instancias. Se ve solo al contar instancias, no al
  // contar requisitos: la regla aparece en la lista y no materializa nada.
  const [tiposObj, tiposSuj, tiposRol] = await Promise.all([
    repo.tiposDeObjeto(),
    repo.tiposDeSujeto(),
    repo.tiposDeRol(),
  ]);
  const padres = new Map<string, string | null>();
  for (const t of [...tiposObj, ...tiposSuj]) padres.set(t.codigo, t.parentCodigo);
  // Mapa APARTE para los roles. Hoy no hay ni un código repetido entre los tres catálogos
  // —comprobado—, así que cabrían en el mismo; pero una colisión futura entre, digamos, un
  // tipo de sujeto y un rol homónimos daría un padre equivocado sin avisar de nada.
  const padresRol = new Map<string, string | null>();
  for (const t of tiposRol) padresRol.set(t.codigo, t.parentCodigo);
  // Los roles que acompañan a otra persona, del catálogo (sin códigos fijos aquí).
  const rolesQueAcompanan = tiposRol.filter((t) => t.acompana).map((t) => t.codigo);
  const sube = (mapa: Map<string, string | null>) =>
    (tipo: string | null | undefined, exigido: string): boolean => {
      let t: string | null | undefined = tipo;
      const visto = new Set<string>();
      while (t && !visto.has(t)) {
        if (t === exigido) return true;
        visto.add(t);
        t = mapa.get(t) ?? null;
      }
      return false;
    };
  /** `VIVIENDA` cumple una regla que pide `URBANO`, `INMUEBLE` u `OBJETO`. */
  const esUn = sube(padres);
  /** Y un `VENDEDOR` cumple una regla escrita para `DISPONENTE`. Mismo recorrido, otro mapa. */
  const subeRol = sube(padresRol);
  /** ¿El rol (o uno de sus padres) acompaña a otra persona? */
  const acompana = (rol: string | null | undefined) => !!rol && rolesQueAcompanan.some((r) => subeRol(rol, r));
  const esUnRol = rolComodin
    ? (rol: string | null | undefined, exigido: string) => (rol ? subeRol(rol, exigido) : !acompana(exigido))
    : subeRol;

  /** Los tipos de objeto por debajo de `tipo` en su árbol (sin él): LOCAL, VIVIENDA… bajo URBANO o INMUEBLE. */
  const hijosObj = new Map<string, string[]>();
  for (const t of tiposObj) if (t.parentCodigo) hijosObj.set(t.parentCodigo, [...(hijosObj.get(t.parentCodigo) ?? []), t.codigo]);
  const descendientesObjeto = (tipo: string): string[] => {
    const out: string[] = [];
    const pila = [...(hijosObj.get(tipo) ?? [])];
    while (pila.length && out.length < 500) { const t = pila.pop()!; if (out.includes(t)) continue; out.push(t); pila.push(...(hijosObj.get(t) ?? [])); }
    return out;
  };

  return { esUn, subeRol, acompana, esUnRol, descendientesObjeto };
}

export async function resolverRequisitos(
  repo: RepositorioRequisitos,
  actoCodigo: string,
  hechosEntrada: Hechos,
  opciones: OpcionesMotor = {},
): Promise<Resultado> {
  let hechos = hechosEntrada;
  const ccaa = opciones.ccaaCodigo ?? '';
  // Lo del caso; lo derivado se le suma más abajo (`derivar`).
  let presunciones = opciones.presunciones ?? {};
  // 26-nov-2026 — Acto VARIANTE (0405-4): reglas del base + las suyas, y sus hechos fijos como hechos conocidos.
  const variante = await varianteDe(repo, actoCodigo);
  if (variante) {
    hechos = conHechosFijos(hechos, variante.hechosFijos);
    presunciones = sinFijos(presunciones, variante.hechosFijos);
  }
  const porRol = Boolean(opciones.preguntasPorRol);
  const porInterviniente = Boolean(opciones.preguntasPorSujeto);
  const { esUn, subeRol, acompana, esUnRol, descendientesObjeto } = await jerarquias(repo, opciones.rolComodin);
  /**
   * Las opciones de la pregunta «¿qué tipo es?»: los tipos que piden las reglas en duda y
   * «Ninguno de estos». Sólo con los pedidos la pregunta podía no tener respuesta —un aumento
   * de capital (1936) de una SL preguntaba el tipo de interviniente con una única opción, «SA»
   * (8-oct-2026)—. Ofrecer además los tipos hermanos llenaba el panel de opciones que ninguna
   * regla pide; decisión de Carles: los pedidos y «Ninguno de estos». Ese valor no está en la
   * jerarquía, así que el motor lo trata como un tipo conocido que no es ninguno de los pedidos
   * y descarta esas reglas, sin lógica aparte.
   */
  const opcionesDeTipo = (pedidos: string[]): string[] => [...new Set(pedidos)].sort().concat(TIPO_NINGUNO);
  // Qué reglas alcanzan al acto: las suyas y, si lo sirve el catálogo universal, también
  // las TRANSVERSALES —las de TODOS los actos, las de su FAMILIA y las de su SUBFAMILIA—. La
  // consulta la hace el adaptador (`puerto.ts` dice qué debe devolver): el filtro de capa,
  // los `include` y los `orderBy` son suyos, y es lo que permite que este motor no sepa de
  // Prisma (D30). La legacy no tiene transversales: todas sus filas llevan acto.
  const capaBase = variante ? await decidirCapa(repo, variante.base, opciones.capa) : false;
  const reglas = variante
    ? mezclarReglas(
        await repo.reglasDeActo({ actoCodigo: variante.base, estados: opciones.estados ?? null, soloGolden: capaBase }),
        // La capa de las reglas propias de una variante es la de su BASE: con 0 reglas propias en el universal,
        // decidirla por la variante caía en la HEREDADA y metía sus filas MIG: (Catálogo, 26-nov-2026).
        await repo.reglasDeActo({ actoCodigo, estados: opciones.estados ?? null, soloGolden: capaBase }),
      )
    : await repo.reglasDeActo({
        actoCodigo,
        estados: opciones.estados ?? null,
        soloGolden: await decidirCapa(repo, actoCodigo, opciones.capa),
      });

  const diag = {
    reglasConsideradas: reglas.length,
    descartadasPorJurisdiccion: 0,
    sustituidasPorDelta: 0,
    descartadasPorCondicion: 0,
    descartadasPorObjeto: 0,
    descartadasPorSujeto: 0,
    sinRevisionNotarial: 0,
    transversales: reglas.filter((r) => r.ambito !== 'ACTO').length,
    desplazadasPorEspecificidad: 0,
    descartadasPorVigencia: 0,
    fechaReferencia: '',
    fechaReferenciaOrigen: 'hoy' as 'autorizacion' | 'opcion' | 'hoy',
  };

  // 0. Vigencia (0.3.32): la fecha de autorización del acto si se conoce; si no, la que pase la app; si no, hoy. Una
  //    regla que aún no rige (la Ley 6/2026 del suelo valenciano, desde el 15-ene-2027) o que ya no rige no se sirve.
  const fechaAut = aFechaIso(hechos.acto?.[FACT_FECHA_AUTORIZACION.slice(5)] ?? null);
  const fechaOpc = aFechaIso(opciones.fechaReferencia ?? null);
  diag.fechaReferencia = fechaAut ?? fechaOpc ?? new Date().toISOString().slice(0, 10);
  diag.fechaReferenciaOrigen = fechaAut ? 'autorizacion' : fechaOpc ? 'opcion' : 'hoy';

  // 1. Jurisdicción: se sirve lo estatal más lo de la comunidad del expediente.
  const aplicables = reglas.filter((r) => {
    if (!reglaVigente(r, diag.fechaReferencia)) { diag.descartadasPorVigencia++; return false; }
    const vale = r.ccaaCodigo === '' || r.ccaaCodigo === ccaa;
    if (!vale) diag.descartadasPorJurisdiccion++;
    return vale;
  });

  // 2. Deltas: un delta de ESTA comunidad con `sustituye` desplaza a su padre. Sin este
  //    paso el expediente pediría la regla estatal y su delta, dos veces lo mismo con dos
  //    fundamentos distintos.
  const sustituidos = new Set<string>();
  for (const r of aplicables) {
    if (r.ccaaCodigo && r.ccaaCodigo === ccaa && r.modificaCodigo && r.sustituye !== false) {
      sustituidos.add(r.modificaCodigo);
    }
  }
  const supervivientes = aplicables.filter((r) => {
    if (sustituidos.has(r.codigo)) { diag.sustituidasPorDelta++; return false; }
    return true;
  });

  // 2 bis. Precedencia: GANA LA MÁS ESPECÍFICA, no la más estricta (decisión de Carles,
  //    3-oct-2026; la misma regla que `matrizEfectiva`). Dos reglas compiten si piden LO MISMO
  //    BAJO LAS MISMAS CONDICIONES —misma coordenada—; entonces la del acto desplaza a la de su
  //    subfamilia, ésta a la de la familia y ésta a la de TODOS. Es lex specialis: la familia
  //    puede reforzar el default transversal o relajarlo. Dentro de un mismo ámbito no compiten:
  //    son hermanas y salen las dos.
  const ESPECIFICIDAD: Record<string, number> = { ACTO: 3, SUBFAMILIA: 2, FAMILIA: 1, TODOS: 0 };
  const coordenada = (r: (typeof reglas)[number]) =>
    [r.documentoCodigo ?? `GE:${r.evidenciaGrupoCodigo ?? ''}`, r.ccaaCodigo,
     r.condObjeto ?? '', r.condSujeto ?? '', r.condMedioPago ?? '', r.condCausa ?? ''].join('\u0001');
  //
  //    ⚠️ Y SÓLO SI LA CUBRE (8-oct-2026). La coordenada no mira condiciones, roles ni objetos, así
  //    que una regla del acto MÁS ESTRECHA desplazaba a la transversal más ancha y se perdía un
  //    requisito: 0507-R03 (sólo si el comunero está casado) se llevaba por delante el título
  //    previo de 05C-R02 en una extinción entre solteros; 0701-R12 (sólo el DONATARIO) el poder del
  //    donante de GLOBAL-R04. Ahora la específica desplaza a la general sólo si se aplica, como
  //    mínimo, en todos los casos de la general: sin condiciones o con las mismas, con roles que
  //    abarcan los suyos y con tipos de bien que abarcan los suyos (el tipo base del acto —INMUEBLE
  //    en una compraventa— no estrecha nada). Si no la cubre, salen las dos: mejor un documento
  //    repetido, que se agrupa al presentarlo, que uno perdido.
  const declaradosActo = new Set(supervivientes.filter((r) => r.ambito === 'ACTO').flatMap((r) => r.objetos.map((o) => o.objetoTipoCodigo)));
  const estrechaTipo = (t: string) => [...declaradosActo].some((d) => d !== t && esUn(t, d));
  const firmaConds = (r: (typeof reglas)[number]) => r.condiciones
    .map((c) => `${c.grupo}|${c.atributoDef.ambito}.${c.atributoDef.codigo}|${c.operador}|${JSON.stringify(c.valor)}|${c.scopeRolCodigo ?? ''}`)
    .sort().join('\u0002');
  /** ¿Cada elemento de `estrecha` es-un alguno de `ancha`? `ancha` vacía abarca todo. */
  const abarca = (ancha: string[], estrecha: string[], es: (a: string, b: string) => boolean) =>
    ancha.length === 0 || (estrecha.length > 0 && estrecha.every((e) => ancha.some((a) => es(e, a))));
  const cubre = (w: (typeof reglas)[number], r: (typeof reglas)[number]): boolean => {
    const cw = firmaConds(w);
    if (cw && cw !== firmaConds(r)) return false;
    const rolesW = w.roles.map((x) => x.rolCodigo).filter(Boolean) as string[];
    const rolesR = r.roles.map((x) => x.rolCodigo).filter(Boolean) as string[];
    if (!abarca(rolesW, rolesR, (a, b) => subeRol(a, b))) return false;
    const tiposW = w.roles.map((x) => x.sujetoTipoCodigo).filter(Boolean) as string[];
    const tiposR = r.roles.map((x) => x.sujetoTipoCodigo).filter(Boolean) as string[];
    if (!abarca(tiposW, tiposR, (a, b) => esUn(a, b))) return false;
    const objW = w.objetos.map((o) => o.objetoTipoCodigo).filter(estrechaTipo);
    const objR = r.objetos.map((o) => o.objetoTipoCodigo);
    return abarca(objW, objR, (a, b) => esUn(a, b));
  };
  const porCoordenada = new Map<string, (typeof reglas)[number][]>();
  for (const r of supervivientes) (porCoordenada.get(coordenada(r)) ?? porCoordenada.set(coordenada(r), []).get(coordenada(r))!).push(r);
  const vivas = supervivientes.filter((r) => {
    const nivel = ESPECIFICIDAD[r.ambito] ?? 3;
    const desplaza = porCoordenada.get(coordenada(r))!.some((w) => (ESPECIFICIDAD[w.ambito] ?? 3) > nivel && cubre(w, r));
    if (desplaza) { diag.desplazadasPorEspecificidad++; return false; }
    return true;
  });

  // 3. Evaluación
  const ambitoPorFact = new Map<string, string>();
  for (const r of vivas) {
    for (const c of r.condiciones) {
      ambitoPorFact.set(`${c.atributoDef.ambito}.${c.atributoDef.codigo}`, c.atributoDef.ambito);
    }
  }
  const ambitoDe = (fact: string) => fact.split('.')[0];

  // 2 ter. Los datos DERIVADOS (catálogo 1.1.63): pesan más que el caso y menos que lo contestado.
  const { derivados, dudas } = repo.derivados
    ? derivarConDudas(await repo.derivados(), hechos, presunciones, { esUn, esUnRol, acompana, porSujeto: opciones.derivarPorSujeto })
    : { derivados: [] as Derivado[], dudas: new Map<string, DudaDerivado>() };
  // Los de cada interviniente, como lo suyo (no como presunción, que valdría para todos): su pregunta desaparece.
  const deSujeto = derivados.filter((d) => d.sujetoId && !d.propone);
  if (deSujeto.length) {
    hechos = { ...hechos, sujetos: (hechos.sujetos ?? []).map((s) => {
      const suyos = deSujeto.filter((d) => d.sujetoId === s.id);
      if (!suyos.length) return s;
      // Su TIPO deducido (la letra del NIF: B → SL; catálogo 1.3.25) es también SU tipo, el que miran las reglas de un
      // papel con tipo (`aplicaPorSujeto`), si no traía uno: sin esto la certificación de junta de una S.L. no se pedía.
      const deducido = suyos.find((d) => d.fact === FACT_TIPO_SUJETO)?.valor;
      // También si traía uno más general (PERSONA_JURIDICA y se deduce SL): el más concreto.
      const tipo = tipoDeducido(s.tipo, deducido, esUn);
      return { ...s, ...(tipo ? { tipo: String(tipo) } : {}), hechos: { ...Object.fromEntries(suyos.map((d) => [d.fact.split('.').slice(1).join('.'), d.valor])), ...s.hechos } };
    }) };
  }
  // Datos que se preguntan por otro (catálogo 1.1.64): la antigüedad, por el año de terminación.
  const preguntaPor = new Map((repo.preguntasPor ? await repo.preguntasPor() : []).map((p) => [p.fact, p]));
  /** El dato que se pregunta de verdad por uno que falta. */
  const porQuien = (fact: string) => preguntaPor.get(fact)?.por ?? fact;
  /** Un derivado en duda falta por lo que falta en su tramo (si se sabe cómo preguntarlo). */
  const enDuda = (fact: string) => { const d = dudas.get(fact); return d && d.si.every((c) => c.def) ? d : undefined; };
  const deActo = derivados.filter((d) => !d.sujetoId && !d.propone);
  if (deActo.length) presunciones = { ...presunciones, ...Object.fromEntries(deActo.map((d) => [d.fact, d.valor])) };
  // Cuándo existe cada dato (`existeSi`, 0.3.16), y cómo se pregunta el dato del que depende.
  const existencias = await cargarExistencias(repo);
  const comoPreguntarBase = new Map<string, NonNullable<ExisteSiDef['si'][number]['def']>>();
  for (const e of existencias.values()) for (const c of e.si) if (c.def && !comoPreguntarBase.has(c.fact)) comoPreguntarBase.set(c.fact, c.def);

  // Qué tipos de objeto declara el acto en conjunto. Un tipo «estrecha» si alguna otra
  // regla del acto declara un ancestro suyo: RUSTICA estrecha en una compraventa porque
  // hay reglas para INMUEBLE; INMUEBLE no estrecha porque ninguna regla pide OBJETO. Así
  // no hace falta que el acto lleve su tipo base en la base de datos: se deduce.
  // ⚠️ Sólo con las reglas PROPIAS del acto: las transversales declaran tipos de cualquier
  // acto (VEHICULO, VALORES, EMPRESA_NEGOCIO…) y no dicen nada de cuál es el bien de éste.
  const declarados = new Set(vivas.filter((r) => r.ambito === 'ACTO').flatMap((r) => r.objetos.map((o) => o.objetoTipoCodigo)));
  const estrecha = (t: string) => [...declarados].some((d) => d !== t && esUn(t, d));

  const firmes: RequisitoResuelto[] = [];
  const condicionados: RequisitoResuelto[] = [];
  const descartados: RequisitoResuelto[] = [];
  const preguntas = new Map<string, Pregunta>();

  for (const r of vivas) {
    const conds: Cond[] = r.condiciones.map((c) => ({
      fact: `${c.atributoDef.ambito}.${c.atributoDef.codigo}`,
      operador: c.operador, valor: c.valor, scopeRolCodigo: c.scopeRolCodigo, grupo: c.grupo,
      paraTipo: c.atributoDef.ambito === 'SUJETO' ? c.atributoDef.sujetoTipoCodigo ?? null
        : c.atributoDef.ambito === 'OBJETO' ? c.atributoDef.objetoTipoCodigo ?? null : null,
    }));
    // Medio de pago y causa van APARTE y se combinan con AND: `conds` se agrupan con OR entre
    // grupos, y meterlas como un grupo más las convertiría en alternativas en vez de requisitos.
    const ejes: Cond[] = [
      ...(r.condMedioPago ? [{ fact: FACT_MEDIO_PAGO, operador: 'INCLUYE', valor: r.condMedioPago, scopeRolCodigo: null, grupo: 0 }] : []),
      ...(r.condCausa ? [{ fact: FACT_CAUSA, operador: 'EQ', valor: r.condCausa, scopeRolCodigo: null, grupo: 0 }] : []),
    ];
    const labelDe = new Map(r.condiciones.map((c) => [`${c.atributoDef.ambito}.${c.atributoDef.codigo}`, c.atributoDef.label]));
    const grupos = new Map<number, string[]>();
    for (const c of conds) (grupos.get(c.grupo) ?? grupos.set(c.grupo, []).get(c.grupo)!).push(condicionTexto(c, labelDe.get(c.fact) ?? c.fact));
    const condicionesTexto: string[] = [];
    if (grupos.size) condicionesTexto.push([...grupos.values()].map((g) => g.join(' y ')).join(' O '));
    if (r.condMedioPago) condicionesTexto.push(`Medio de pago [${FACT_MEDIO_PAGO}] incluye ${r.condMedioPago}`);
    if (r.condCausa) condicionesTexto.push(`Causa o modalidad del acto [${FACT_CAUSA}] = ${r.condCausa}`);
    const porCuerpo = evaluar(conds, hechos, ambitoDe, presunciones, esUnRol, esUn, {}, acompana, existencias);
    const porEjes = evaluar(ejes, hechos, ambitoDe, presunciones, esUnRol, esUn, {}, acompana, existencias);
    const valorCond = y(porCuerpo.valor, porEjes.valor);
    const porCondicion = {
      valor: valorCond,
      faltan: valorCond === null ? [...porCuerpo.faltan, ...porEjes.faltan] : [],
      presumidos: [...porCuerpo.presumidos, ...porEjes.presumidos],
      faltanPorRol: valorCond === null ? porCuerpo.faltanPorRol : [],
      faltanPorSujeto: valorCond === null ? porCuerpo.faltanPorSujeto : [],
    };
    const tiposRegla = r.objetos.map((o) => o.objetoTipoCodigo);
    // Una transversal que pide un tipo que el acto no declara SIEMPRE acota: la tarjeta ITV
    // es de vehículos, y en una compraventa de inmuebles sin saber el bien queda pendiente,
    // no firme. Si pide el tipo base del acto (INMUEBLE en 0501) se comporta como las suyas.
    const transversal = r.ambito !== 'ACTO';
    const acotaPorObjeto = tiposRegla.length > 0 && tiposRegla.every((t) => estrecha(t) || (transversal && !declarados.has(t)));
    const tipoObjPres = typeof presunciones[FACT_TIPO_OBJETO] === 'string' ? (presunciones[FACT_TIPO_OBJETO] as string) : undefined;
    const porObjeto = aplicaPorObjeto(tiposRegla, hechos, esUn, acotaPorObjeto, tipoObjPres);
    const tiposSujeto = [...new Set(r.roles.map((x) => x.sujetoTipoCodigo).filter(Boolean) as string[])];
    const tipoSujPres = typeof presunciones[FACT_TIPO_SUJETO] === 'string' ? (presunciones[FACT_TIPO_SUJETO] as string) : undefined;
    const porSujeto = aplicaPorSujeto(tiposSujeto, hechos, esUn, tipoSujPres);
    // Tipo presumido usado: hubo que acotar y ningún objeto/sujeto del expediente traía tipo.
    const presumidosTipo: string[] = [];
    if (acotaPorObjeto && tipoObjPres && !(hechos.objetos ?? []).some((ob) => ob.tipo)) presumidosTipo.push(FACT_TIPO_OBJETO);
    if (tiposSujeto.length && tipoSujPres && !(hechos.sujetos ?? []).some((su) => su.tipo)) presumidosTipo.push(FACT_TIPO_SUJETO);
    if (porCondicion.valor === false) diag.descartadasPorCondicion++;
    else if (porObjeto === false) diag.descartadasPorObjeto++;
    else if (porSujeto === false) diag.descartadasPorSujeto++;
    let valor = y(y(porCondicion.valor, porObjeto), porSujeto);
    // Cada instancia mira a su interviniente o su bien (10-oct-2026): de quien no cumple, no se pide.
    const porCadaUno = { cumple: (fijar: { sujetoId?: string; objetoId?: string }) => evaluar(conds, hechos, ambitoDe, presunciones, esUnRol, esUn, fijar, acompana, existencias).valor !== false, tipoSujetoPresumido: tipoSujPres };
    let instancias = valor === false ? [] : expandir(r.scopeGeneracion, r.roles, r.objetos, hechos, esUn, esUnRol, porCadaUno);
    // Una regla POR persona o POR bien que no se cumple para NINGUNO de los suyos no aplica, aunque la evaluación de
    // conjunto se cumpla con otro: sin `scopeRol`, «menor» es la persona de la instancia (convención del catálogo), y en
    // la donación a un nieto menor se pedía a la donante la autorización judicial de un menor (0701-R07, 25-nov-2026).
    // Sin nadie de su papel todavía, sigue como estaba: no hay a quién mirar.
    if (valor !== false && !instancias.length && /^POR_(SUJETO|OBJETO)/.test(r.scopeGeneracion)
      && expandir(r.scopeGeneracion, r.roles, r.objetos, hechos, esUn, esUnRol, { tipoSujetoPresumido: tipoSujPres }).length) {
      valor = false;
      instancias = [];
      diag.descartadasPorCondicion++;
    }
    const faltan = valor === null
      ? [...new Set([...porCondicion.faltan.flatMap((f) => enDuda(f)?.faltan ?? [f]).map(porQuien), ...(porObjeto === null ? [FACT_TIPO_OBJETO] : []), ...(porSujeto === null ? [FACT_TIPO_SUJETO] : [])])]
      : [];
    if (valor !== false && r.estado !== 'VALIDADA') diag.sinRevisionNotarial++;

    const resuelto: RequisitoResuelto = {
      id: r.id,
      codigo: r.codigo,
      ambito: r.ambito,
      descripcion: r.descripcion,
      tipo: r.tipo as 'OBLIGATORIO' | 'RECOMENDADO',
      momento: r.momento,
      scopeGeneracion: r.scopeGeneracion,
      ccaaCodigo: r.ccaaCodigo,
      documentoCodigo: r.documentoCodigo,
      evidenciaGrupo: r.evidenciaGrupo
        ? {
            codigo: r.evidenciaGrupo.codigo,
            minRequerido: r.evidenciaGrupo.minRequerido,
            documentos: r.evidenciaGrupo.documentos.map((d) => d.documentTypeCodigo),
          }
        : null,
      responsable: r.obtencion?.responsable ?? null,
      metodo: r.obtencion?.metodo ?? null,
      comoObtener: r.obtencion?.comoObtener ?? null,
      estado: r.estado,
      revisadoPor: r.revisadoPor,
      tratamientoInstrumento: r.tratamientoInstrumento,
      fundamento: r.fundamentos.map((f) => ({
        norma: f.normaBoeId, articulo: f.articulo, nota: f.nota,
      })),
      faltan,
      condicionada: conds.length > 0 || ejes.length > 0 || acotaPorObjeto || tiposSujeto.length > 0,
      porPresuncion: valor === null ? [] : [...new Set([...porCondicion.presumidos, ...presumidosTipo])],
      roles: [...new Set(r.roles.map((x) => x.rolCodigo).filter(Boolean) as string[])],
      hechosQueDecide: [...new Set([...conds.map((c) => c.fact), ...ejes.map((c) => c.fact), ...(acotaPorObjeto ? [FACT_TIPO_OBJETO] : []), ...(tiposSujeto.length ? [FACT_TIPO_SUJETO] : [])])],
      condicionesTexto: [
        ...condicionesTexto,
        ...(acotaPorObjeto ? [`El bien es de tipo [${FACT_TIPO_OBJETO}] ${tiposRegla.join(' o ')}`] : []),
        ...(tiposSujeto.length ? [`Algún interviniente es de tipo [${FACT_TIPO_SUJETO}] ${tiposSujeto.join(' o ')}`] : []),
      ],
      instancias,
    };

    if (valor === false) descartados.push(resuelto);
    else if (valor === true) firmes.push(resuelto);
    else {
      condicionados.push(resuelto);
      // Una pregunta por condición que falta: la del hecho con su papel, o una por interviniente o bien.
      const preguntar = (
        fact: string, rol: string | null, ambito: string,
        def: { label: string; tipoDato: string; opciones: unknown; fuentePreferente: string | null },
        faltanPorRol: string[], faltanPorSujeto: string[],
      ) => {
        // Esta condición en concreto (su hecho con su papel) es la que falta.
        if (!faltanPorRol.includes(`${fact}@${rol ?? ''}`)) return;
        // Si el dato se pregunta por otro, se pregunta ése, del mismo interviniente o bien.
        const por = preguntaPor.get(fact);
        const preguntado = por?.por ?? fact;
        const como = por?.def ?? def;
        const nueva = (extra: Partial<Pregunta>): Pregunta => ({
          fact: preguntado,
          label: como.label,
          tipoDato: como.tipoDato,
          opciones: como.opciones,
          fuentePreferente: como.fuentePreferente,
          bloquea: [],
          roles: [],
          ...(porRol || porInterviniente ? { rol } : {}),
          ...extra,
        });
        const anotar = (clave: string, p: Pregunta) => {
          if (!p.bloquea.includes(r.codigo)) p.bloquea.push(r.codigo);
          if (ambito === 'SUJETO' && p.paraTipos !== null) {
            p.paraTipos = tiposSujeto.length ? [...new Set([...(p.paraTipos ?? []), ...tiposSujeto])] : null;
          }
          if (p.rol && !p.roles.includes(p.rol)) p.roles.push(p.rol);
          else if (rol && !p.roles.includes(rol)) p.roles.push(rol);
          preguntas.set(clave, p);
        };
        // Por interviniente o bien: a cada uno que no lo tiene, su pregunta.
        const prefijo = `${fact}@${rol ?? ''}#`;
        // De quien la regla excluye por su tipo («de persona física», y es un banco) no se pide: la regla nunca le
        // aplicará diga lo que diga (#1101/#1102, cancelación 1302: GLOBAL-R48 preguntaba el tipo de documento al
        // acreedor, ENTIDAD_CREDITO_TIPO). Mismo criterio que `expandir`: sin tipo conocido ni presumido, se pregunta.
        const encaja = (id: string) => {
          if (!tiposSujeto.length || ambito !== 'SUJETO') return true;
          const su = (hechos.sujetos ?? []).find((x) => x.id === id);
          const presumido = !su?.tipo && !!tipoSujPres;
          const tipo = su?.tipo ?? tipoSujPres ?? null;
          return !tipo || tiposSujeto.some((t) => esUn(tipo, t) || (!presumido && esUn(t, tipo)));
        };
        const todos = porInterviniente ? faltanPorSujeto.filter((k) => k.startsWith(prefijo)).map((k) => k.slice(prefijo.length)) : [];
        const ids = todos.filter(encaja);
        if (todos.length && !ids.length) return;
        if (ids.length) {
          for (const id of ids) {
            const clave = `${preguntado}#${id}`;
            const suj = ambito === 'SUJETO' ? (hechos.sujetos ?? []).find((x) => x.id === id) : undefined;
            anotar(clave, preguntas.get(clave) ?? nueva(ambito === 'SUJETO' ? { sujetoId: id, rol: suj?.rol ?? null } : { objetoId: id, rol: null }));
          }
          return;
        }
        const clave = porRol || porInterviniente ? `${preguntado}@${rol ?? ''}` : preguntado;
        anotar(clave, preguntas.get(clave) ?? nueva({}));
      };
      for (const c of r.condiciones) {
        const fact = `${c.atributoDef.ambito}.${c.atributoDef.codigo}`;
        // Un derivado que paró en un tramo: se pregunta lo que falta en ese tramo.
        const duda = enDuda(fact);
        if (duda) {
          if (!porCondicion.faltan.includes(fact)) continue;
          for (const x of duda.si) {
            if (!duda.faltan.includes(x.fact)) continue;
            preguntar(x.fact, x.scopeRol ?? null, x.fact.split('.')[0], x.def!, duda.faltanPorRol, duda.faltanPorSujeto);
          }
          continue;
        }
        if (!faltan.includes(porQuien(fact))) continue;
        preguntar(fact, c.scopeRolCodigo ?? null, c.atributoDef.ambito, c.atributoDef, porCondicion.faltanPorRol, porCondicion.faltanPorSujeto);
      }
      // El dato del que depende otro (`existeSi`) y que no es condición de la regla: el estado civil, cuando
      // la regla mira el régimen. Se pregunta él, con su papel y su interviniente.
      // (Si además es condición de la regla, ya está: `preguntar` no la duplica.)
      for (const k of porCondicion.faltanPorRol) {
        const [fact, rol] = [k.slice(0, k.lastIndexOf('@')), k.slice(k.lastIndexOf('@') + 1)];
        const def = comoPreguntarBase.get(fact);
        if (!def || !faltan.includes(fact)) continue;
        preguntar(fact, rol || null, ambitoDe(fact), def, porCondicion.faltanPorRol, porCondicion.faltanPorSujeto);
      }
      // Medio de pago y causa no tienen `AtributoDef` propio en todas las bases: la pregunta se
      // compone aquí con los valores que de verdad distinguen algo en este acto.
      for (const e of ejes) {
        if (!faltan.includes(e.fact)) continue;
        const p = preguntas.get(e.fact) ?? {
          fact: e.fact,
          label: e.fact === FACT_CAUSA ? 'Causa o modalidad del acto' : 'Medio de pago',
          tipoDato: 'ENUM',
          opciones: [] as string[],
          fuentePreferente: null,
          bloquea: [],
          roles: [],
        };
        // Con la salida «ninguno de estos», como en los tipos: si no, una causa que sólo distingue
        // una regla («Codicilo», 0201-R07) se ofrecía como ÚNICA respuesta (certificación de los
        // esquemas base, 10-oct-2026). Contestarla descarta las reglas que piden esa causa.
        if (Array.isArray(p.opciones)) p.opciones = opcionesDeTipo([...(p.opciones as string[]).filter((x) => x !== TIPO_NINGUNO), e.valor as string]);
        if (!p.bloquea.includes(r.codigo)) p.bloquea.push(r.codigo);
        preguntas.set(e.fact, p);
      }
      if (faltan.includes(FACT_TIPO_SUJETO)) {
        const p = preguntas.get(FACT_TIPO_SUJETO) ?? {
          fact: FACT_TIPO_SUJETO,
          label: 'Tipo de interviniente',
          tipoDato: 'ENUM',
          opciones: [] as string[],
          fuentePreferente: null,
          bloquea: [],
          roles: [],
        };
        p.opciones = opcionesDeTipo([...(p.opciones as string[]).filter((x) => x !== TIPO_NINGUNO), ...tiposSujeto]);
        p.bloquea.push(r.codigo);
        preguntas.set(FACT_TIPO_SUJETO, p);
      }
      if (faltan.includes(FACT_TIPO_OBJETO)) {
        // No hay `AtributoDef` para el tipo: la pregunta se compone aquí, con las opciones
        // que de verdad distinguen algo en este acto.
        const p = preguntas.get(FACT_TIPO_OBJETO) ?? {
          fact: FACT_TIPO_OBJETO,
          label: 'Tipo de bien objeto del acto',
          tipoDato: 'ENUM',
          opciones: [] as string[],
          fuentePreferente: null,
          bloquea: [],
          roles: [],
        };
        // Y los tipos CONCRETOS por debajo de los pedidos (vía A, Carles, 23-nov-2026): una regla que pide INMUEBLE
        // dejaba elegir sólo «INMUEBLE», y MycoBot no podía decir LOCAL aunque la nota simple lo dijera (cancelación 1302
        // BS, para el IUI). La regla se resuelve igual: `esUn` sube por el árbol.
        p.opciones = opcionesDeTipo([...(p.opciones as string[]).filter((x) => x !== TIPO_NINGUNO), ...tiposRegla, ...tiposRegla.flatMap(descendientesObjeto)]);
        p.bloquea.push(r.codigo);
        preguntas.set(FACT_TIPO_OBJETO, p);
      }
    }
  }

  // Las preguntas que más requisitos desbloquean, primero: contestar una que destraba
  // ocho rinde más que contestar ocho que destraban una.
  const orden = [...preguntas.values()].sort((a, b) => b.bloquea.length - a.bloquea.length);
  return { firmes, condicionados, descartados, preguntas: orden, diagnostico: diag, derivados };
}

/**
 * Cuántas instancias materiales genera la regla. Rol y objeto FILTRAN; `scopeGeneracion`
 * MULTIPLICA. Tenerlo en los dos sitios era la ambigüedad que v0.3 cerró (§6.2).
 */
function expandir(
  scope: string,
  roles: { rolCodigo: string | null; sujetoTipoCodigo?: string | null }[],
  objetos: { objetoTipoCodigo: string }[],
  hechos: Hechos,
  esUn: (tipo: string | null | undefined, exigido: string) => boolean,
  esUnRol: (rol: string | null | undefined, exigido: string) => boolean,
  /** Para mirar a cada uno: si su instancia cumple las condiciones, y el tipo presumido. */
  porInstancia: { cumple?: (fijar: { sujetoId?: string; objetoId?: string }) => boolean; tipoSujetoPresumido?: string } = {},
): { sujetoId?: string; objetoId?: string }[] {
  const rolesOk = roles.map((r) => r.rolCodigo).filter(Boolean) as string[];
  const tiposSujeto = [...new Set(roles.map((r) => r.sujetoTipoCodigo).filter(Boolean) as string[])];
  const tiposOk = objetos.map((o) => o.objetoTipoCodigo);
  // El tipo de interviniente que pide la regla («la sociedad») también filtra a cada uno. De quien
  // no se sabe el tipo (ni se presume) se sigue pidiendo.
  // Mismo criterio que `aplicaPorSujeto`: un tipo conocido PADRE del pedido no descarta (la
  // persona física puede ser apoderada; la sociedad de capital, una SL), salvo que sea presumido.
  const tipoOk = (s: { tipo?: string | null }) => {
    const presumido = !s.tipo && !!porInstancia.tipoSujetoPresumido;
    const tipo = s.tipo ?? porInstancia.tipoSujetoPresumido ?? null;
    return tiposSujeto.length === 0 || !tipo
      || tiposSujeto.some((t) => esUn(tipo, t) || (!presumido && esUn(t, tipo)));
  };
  const sujetos = (hechos.sujetos ?? []).filter((s) => (rolesOk.length === 0 || rolesOk.some((r) => esUnRol(s.rol, r))) && tipoOk(s));
  // is-a, NO igualdad: la regla pide INMUEBLE y el expediente trae una VIVIENDA.
  const objs = (hechos.objetos ?? []).filter((o) => tiposOk.length === 0 || tiposOk.some((t) => esUn(o.tipo, t)));
  const cumple = porInstancia.cumple ?? (() => true);

  switch (scope) {
    case 'POR_SUJETO': return sujetos.filter((s) => cumple({ sujetoId: s.id })).map((s) => ({ sujetoId: s.id }));
    case 'POR_OBJETO': return objs.filter((o) => cumple({ objetoId: o.id })).map((o) => ({ objetoId: o.id }));
    case 'POR_SUJETO_Y_OBJETO':
      return sujetos.flatMap((s) => objs.filter((o) => cumple({ sujetoId: s.id, objetoId: o.id })).map((o) => ({ sujetoId: s.id, objetoId: o.id })));
    default: return [{}];
  }
}
