/**
 * El contrato con el catálogo universal: lo que el motor lee. Las cifras, los criterios por acto, los aranceles
 * especiales, los costes y los conmutadores son DATOS del catálogo (`vocabulario/arancel_*.md` → `catalogos/arancel.json`
 * → tablas `arancel_*_global`). Aquí sólo su forma y su validación; ninguna cifra.
 *
 * Capas (decisión de Carles, 27-nov-2026):
 *   ley ............ `VersionCifras` (por régimen y `vigenteDesde`)
 *   criterio ....... `FilaActo` (qué apartados se aplican a cada acto)
 *   política ....... `Conmutador` (opciones y valor por defecto; la elección es de cada notaría)
 *   hechos ......... los pone la app o MycoBot (`hechos.ts`)
 *   mecanismo ...... este paquete
 */

export type Regimen = 'NOTARIOS' | 'POLIZAS';

/** Lo que cuenta una regla por unidad. */
export type Unidad = 'folio' | 'cara' | 'hora' | 'persona' | 'firma' | 'diligencia' | 'documento' | 'anyo' | 'notario' | 'otorgante';

/** Tramo de una escala: hasta `hasta` (incluido; `null` = sin tope) al `porMil`. */
export interface Tramo {
  hasta: number | null;
  porMil: number;
}

/**
 * Cómo se calcula un apartado. Lista CERRADA: lo que el motor no sepa aplicar, `validarCatalogo` lo rechaza.
 */
export type Regla =
  /** Importe fijo por documento (1.1.a…h, 5.5, 6.1…). */
  | { tipo: 'fijo'; importe: number }
  /**
   * Por unidad. `gratis` unidades no devengan (7: los cuatro primeros folios; 1.2: los dos primeros poderdantes);
   * `primera` es el importe de la primera unidad que devenga, si es distinto (5.2: 6,010121 la primera firma y 3,005061
   * cada una más); `escalones` cambia el importe a partir de una unidad (4.1: la mitad desde el 12.º folio).
   */
  | {
      tipo: 'porUnidad';
      unidad: Unidad;
      importe: number;
      gratis?: number;
      primera?: number;
      escalones?: { desde: number; factor: number }[];
    }
  /**
   * Escala por tramos sobre una base (número 2; pólizas). `minimo` cubre hasta `baseMinimo`; después, cada tramo al
   * ‰ sobre su banda. Por encima de `baseLibre`, el exceso se pacta (o se toma `excesoPorMil` como orientativo).
   */
  | {
      tipo: 'escala';
      minimo: number;
      baseMinimo: number;
      tramos: Tramo[];
      baseLibre?: number | null;
      excesoPorMil?: number | null;
    }
  /** Tramos de importe fijo según la cuantía, y un tanto por cada `cada` euros de exceso o fracción (número 3.1). */
  | { tipo: 'tramosFijos'; tramos: { hasta: number; importe: number }[]; exceso?: { cada: number; importe: number } | null }
  /** Lo de otro apartado, × `factor` o con una reducción (5.3: el 2 con el 85 %; 5.6: la mitad del 5.2). */
  | { tipo: 'derivado'; sobre: string; factor?: number | null; reduccionPct?: number | null }
  /** Una regla u otra según la base (pólizas, escalado: una escala por debajo de un importe y otra por encima). */
  | { tipo: 'segunBase'; variantes: { desde: number; regla: Regla }[] }
  /** No devenga (número 4.4, 1650). */
  | { tipo: 'sinDerechos' };

export interface Apartado {
  nombre: string;
  regla: Regla;
  fundamento: string;
  /** Aplica la rebaja de la versión (el 5 % del número 2: «en todos los supuestos de este apartado» y los que resulten de la escala). */
  rebaja?: boolean;
  /** Admite el descuento de la versión (por defecto, sí). */
  descuento?: boolean;
  /** Se cobra a cada parte contratante (pólizas: «a cobrar de cada parte»). */
  porParte?: boolean;
  /** Multiplica los derechos del concepto al que acompaña (4.3: «se percibirán derechos dobles»). */
  factorDerechos?: number | null;
  /** Antigüedad a partir de la cual se aplica, en años («más de cinco años»: 5). */
  masDeAnyos?: number | null;
  provisional?: boolean;
  pregunta?: string | null;
}

export type RegionFiscal = 'COMUN' | 'CANARIAS' | 'CEUTA' | 'MELILLA';

export interface Fiscal {
  /** Impuesto indirecto por región: IVA 21 %, IGIC, IPSI. */
  impuestos: Partial<Record<RegionFiscal, { impuesto: 'IVA' | 'IGIC' | 'IPSI'; pct: number }>>;
  /** Retención del IRPF que practica el cliente obligado a retener. */
  retencionPct: number;
  fundamento?: string;
}

/** Una versión de la ley: las cifras de un régimen desde una fecha. */
export interface VersionCifras {
  id: string;
  regimen: Regimen;
  /** «AAAA-MM-DD»; `null` = la que rige si ninguna otra ha entrado aún. */
  vigenteDesde: string | null;
  fundamento: string;
  apartados: Record<string, Apartado>;
  /** Descuento máximo en % (10 en el Arancel de los Notarios, RDL 6/2000 art. 35.1); `null` = libre (arancel de máximos). */
  descuentoMaximoPct: number | null;
  fundamentoDescuento?: string;
  /** Rebaja que se aplica a los apartados con `rebaja: true` (el 5 % del RDL 8/2010). */
  rebajaPct?: number | null;
  fundamentoRebaja?: string;
  fiscal?: Fiscal | null;
  /** Texto para MycoBot (lo que se cobra sea cual sea el acto). El motor no lo usa. */
  comunes?: string[];
}

/** Tipo de un hecho del caso. Lista CERRADA. */
export type TipoHecho = 'IMPORTE' | 'NUMERO' | 'SI_NO' | 'OPCION' | 'LISTA_IMPORTES';

/**
 * Un hecho del caso que el catálogo puede pedir (`arancel_hechos.md`, antes `arancelBases`): la base de un concepto o
 * una circunstancia de la que depende una regla («¿es vivienda?», «m² útiles»). Lo usan el simulador para preguntar,
 * MycoBot para sacarlo de la escritura y Redactor para rellenarlo con lo que ya sabe.
 */
export interface DefHecho {
  nombre: string;
  tipo: TipoHecho;
  /** La pregunta, tal como se le hace a una persona. */
  pregunta?: string | null;
  descripcion: string;
  /** Para OPCION: los códigos posibles. */
  opciones?: { codigo: string; etiqueta: string }[] | null;
}

/**
 * Condición sobre los hechos del caso. Lista CERRADA de operadores. Un hecho que no se sabe hace la condición
 * «desconocida»: la regla no se aplica y la minuta lo avisa (un dato que falta no se presume).
 */
export type Condicion =
  | { hecho: string; igual: boolean | string | number }
  | { hecho: string; distinto: boolean | string | number }
  | { hecho: string; menorIgual: number }
  | { hecho: string; mayorIgual: number }
  | { todas: Condicion[] }
  | { alguna: Condicion[] }
  | { no: Condicion }
  /** La opción que la notaría ha elegido en un conmutador (siempre se sabe: sin elección, la de por defecto). */
  | { conmutador: string; igual: string };

/** Una regla condicional de la fila: si se cumple la condición, el efecto sobre los conceptos principales. */
export interface ReglaFila {
  si: Condicion;
  efecto: Efecto;
  /** Índices de `conceptos` a los que afecta (por defecto, todos los principales; `[]` = ninguno). */
  conceptos?: number[] | null;
  /** Índices de `adicionales` a los que afecta (por defecto, ninguno). */
  adicionales?: number[] | null;
  /** Qué dice la regla, para la traza y los avisos («Vivienda: reducción del 25 %»). */
  descripcion: string;
  fundamento: string;
  provisional?: boolean;
  pregunta?: string | null;
}

/** Un concepto del acto: qué apartado y sobre qué hecho. */
export interface ConceptoFila {
  apartado: string;
  concepto: string;
  /** Nombre del hecho que da la base (p. ej. «precio», «responsabilidadHipotecaria»). Obligatorio en las escalas. */
  base?: string | null;
  basePct?: number | null;
  reduccionPct?: number | null;
  minimo?: number | null;
  minimoTrasDescuento?: boolean | null;
  maximo?: number | null;
  /** Nombre del hecho que da las veces (p. ej. «otorgantes» en el testamento). */
  veces?: string | number | null;
  /** Si falta el hecho de su base o de sus veces, el concepto no se da en este caso: se omite sin aviso (Nº 127). */
  opcional?: boolean | null;
  /** El concepto sólo se da si se cumple la condición (estatutos, liquidación simultánea…). */
  si?: Condicion | null;
  /** Hecho LISTA_IMPORTES: un concepto por cada elemento, con ese importe como base («una base por cada interesado»). */
  porCada?: string | null;
}

/** Folios: franquicias de matriz y copia propias del acto. */
export interface FoliosFila {
  /** Folios de matriz que no devengan el número 7 (por defecto 4: «a partir del quinto»). `null` = ninguno devenga. */
  matrizGratisHasta?: number | null;
  /** Folios de copia que se cobran como máximo (cancelación: «sin que se devengue … a partir del quinto folio … de copia»). */
  copiaCobraHasta?: number | null;
  /** Copias autorizadas que el acto ya incluye y no devengan el número 4 (Ley 8/2012 en 1216 y 1217: una; Nº 131). */
  copiasAbsorbidas?: number | null;
  /**
   * Folios que no devengan el número 7 de los que el usuario imputa a la financiación que va en la misma matriz
   * (`Hechos.foliosImputadosFinanciacion`: subrogación o novación con la compraventa; Ley 8/2012, «los 50 primeros»).
   * Por defecto 50. `null` = ninguno devenga.
   */
  financiacionGratisHasta?: number | null;
}

/** El criterio de un acto (o familia de actos): `arancel_actos.md`. */
export interface FilaActo {
  id: string;
  /** Códigos del catálogo («0501») o familias de 2 cifras («16»). */
  actos: string[];
  /** Régimen de cifras (por defecto NOTARIOS; las pólizas, POLIZAS). */
  regimen?: Regimen | null;
  /** El concepto principal (lo que hoy son `numero`, `base`, `reduccionPct`…). */
  conceptos: ConceptoFila[];
  /** Conceptos que se añaden siempre (poder y pacto de compensación en la hipoteca…). */
  adicionales?: ConceptoFila[] | null;
  /** Arancel especial que rige el acto («por todos los conceptos», moratorias…). */
  especial?: string | null;
  folios?: FoliosFila | null;
  /** Conmutadores que deciden algo de este acto. */
  conmutadores?: string[] | null;
  /** Reglas que dependen de los hechos del caso (vivienda, VPO, caducidad…), en orden. */
  reglas?: ReglaFila[] | null;
  /**
   * El documento no lleva los suplidos de todo documento (papel timbrado, sello…: costes `siempre`/`siempreSi`): acta de
   * transparencia preceptiva (1650, sin derechos). Si todas las filas de la minuta lo dicen, `calcularMinuta` los deja a 0.
   */
  sinSuplidos?: boolean | null;
  /**
   * Acto de financiación que puede ir en la matriz de una compraventa (subrogación, novación): si va en el mismo
   * documento y no se dicen los folios imputados (`Hechos.foliosImputadosFinanciacion`), `calcularMinuta` avisa.
   */
  financiacion?: boolean | null;
  notas?: string | null;
  /** La nota sólo explica: no contiene reglas de cálculo (para la comprobación de notas del build). */
  notasExplicativas?: boolean | null;
  fundamento: string;
  provisional?: boolean;
  pregunta?: string | null;
}

/** Arancel especial: `arancel_especiales.md`. */
export interface Especial {
  id: string;
  nombre: string;
  /** Apartado cuya línea modifica (reducción, mínimo, máximo). Sin él, `importeFijo` sustituye a lo absorbido. */
  sobre?: string | null;
  importeFijo?: number | null;
  reduccionPct?: number | null;
  minimo?: number | null;
  maximo?: number | null;
  /** Mínimo y máximo de la SUMA de las líneas del grupo, «por todos los conceptos» (moratorias DANA y COVID). */
  minimoTotal?: number | null;
  maximoTotal?: number | null;
  /** Suplementos si se da un hecho (VPO: +9,015182 € con garaje). */
  suplementos?: { hecho: string; importe: number; concepto: string }[] | null;
  /** Prefijos de apartado que no se cobran aparte («por todos los conceptos» = `['*']`). */
  absorbe?: string[] | null;
  /**
   * Copias que el especial incluye; las que pasen de ahí se cobran aparte por el 4.1 y el 4.2 aunque `absorbe` diga
   * «*» (VPO primera transmisión: «la copia autorizada y dos copias simples»). Sin él, `absorbe` manda sobre todas.
   */
  copiasIncluidas?: { autorizadas?: number | null; simples?: number | null } | null;
  /**
   * Las copias autorizadas en PAPEL se cobran aparte por el 4.1 aunque `absorbe` diga «*»; las electrónicas (con CSV)
   * siguen absorbidas (CIRCE: la copia electrónica es parte del procedimiento telemático, la de papel que piden los
   * fundadores no; respuesta de Javier al Manual, 27-dic-2026). Una regla de la fila lo puede cambiar
   * (`Efecto.copiasPapelAparte`, p. ej. condicionada a un conmutador).
   */
  copiasPapelAparte?: boolean | null;
  /** Con este especial el documento no lleva los suplidos de todo documento (subsanación por error de la notaría). */
  sinSuplidos?: boolean | null;
  /** Quién paga (ACREEDOR en las cancelaciones y moratorias). Informativo. */
  paga?: string | null;
  fundamento: string;
  provisional?: boolean;
  pregunta?: string | null;
}

export type ClaseCoste = 'SUPLIDO' | 'COSTE_CTN' | 'EXTRA_LIBRE' | 'ARANCEL_LIMITADO' | 'NO_REPERCUTIBLE';

/**
 * Por qué se cobra un coste de todo documento: sus unidades. SERVICIO = de un trámite (no se supone). Las de copia
 * autorizada cuentan sólo las de papel; las de copia electrónica, sólo las autorizadas electrónicas (con CSV).
 */
export type PorCoste =
  | 'FOLIO_MATRIZ'
  | 'FOLIO_COPIA_AUTORIZADA'
  | 'COPIA_AUTORIZADA'
  | 'FOLIO_COPIA_ELECTRONICA'
  | 'COPIA_ELECTRONICA'
  | 'DOCUMENTO'
  | 'SERVICIO';

/** Suplido o coste fuera del Arancel: `arancel_costes.md`. */
export interface Coste {
  codigo: string;
  nombre: string;
  clase: ClaseCoste;
  /** 2 = suplidos (sin IVA ni retención) · 3 = costes y extraarancelarios (con IVA y retención según sus banderas). */
  bloque: 2 | 3;
  iva: boolean;
  retencion: boolean;
  /** Importe publicado (tasas, CTN). Sin él (EXTRA_LIBRE), lo pone la notaría o la app. */
  importe?: number | null;
  vigenteDesde?: string | null;
  fundamento: string;
  /** Unidades del coste: la suma de cada `por` (papel timbrado: folios de matriz + folios de las copias autorizadas). */
  por?: PorCoste[] | null;
  /** Se cobra en todo documento con esas unidades (lo pone `costesDelDocumento`). */
  siempre?: boolean;
  /** Como `siempre`, pero sólo si la notaría tiene esa opción en el conmutador (IUI repercutible, 19-dic-2026). */
  siempreSi?: { conmutador: string; igual: string } | null;
  /** Importe o tratamiento pendiente de confirmar: la minuta que lo use lo avisa. */
  provisional?: boolean;
  /** Nº de PENDIENTES_JAVIER.xlsx que lo decide. */
  pregunta?: string | null;
}

/** Lo que hace una opción de conmutador. Lista CERRADA. */
export interface Efecto {
  /** Cobrar por otro apartado. */
  apartado?: string;
  reduccionPct?: number;
  basePct?: number;
  /** No cobrar el concepto. */
  noCobrar?: boolean;
  /** Aplicar un arancel especial. */
  especial?: string;
  /** Sustituir los conceptos del acto (desdoble: disolución + liquidación). */
  conceptos?: ConceptoFila[];
  /** Usar otra escala del mismo régimen (pólizas: Decreto de 1950 o escalado). */
  escala?: string;
  /** No aplicar la rebaja de la versión (Javier, Nº 121: la notaría puede desactivar el 5 %, con aviso). */
  sinRebaja?: boolean;
  /** Una reducción que se suma a la que ya hay, sobre lo que quede: 25 % y otro 25 % = 43,75 %. */
  reduccionAdicionalPct?: number;
  /** Otras franquicias de folios para el acto (cancelación por caducidad: como cualquier documento). Sólo en reglas. */
  folios?: FoliosFila | null;
  /**
   * Folios que el acto añade a la matriz (el acuse de recibo unido al acta de remisión): suman a `foliosMatriz` para el
   * número 7 y para los suplidos por folio de matriz. Sólo en reglas.
   */
  foliosAnadidos?: number;
  /**
   * Cambia la marca `sinSuplidos` de la fila para el caso (acta de transparencia voluntaria: sí lleva los suplidos de
   * todo documento aunque la fila 1650 diga que no). Sólo en reglas; la última regla aplicada que lo diga manda.
   */
  sinSuplidos?: boolean;
  /** Cambia `copiasPapelAparte` del especial para el caso (conmutador CIRCE_COPIA). Sólo en reglas; la última manda. */
  copiasPapelAparte?: boolean;
  /**
   * Documento redactado que no llega a autorizarse por desistimiento (Arancel, Anexo II, norma general 7.ª): se cobra
   * `pct` de las líneas de esos apartados (prefijos: «1» = todo el número 1) y de los especiales de importe fijo; el
   * resto del Arancel no se cobra. Sólo en un conmutador de ámbito `documento` (lo aplica `calcularMinuta`).
   */
  desistimiento?: { pct: number; apartados: string[] } | null;
}

export interface Conmutador {
  id: string;
  pregunta: string;
  /** A qué conceptos afecta: los de un apartado (y su variante), los de unos actos o todos. */
  ambito: { apartado?: string; variante?: string; actos?: string[]; global?: boolean; documento?: boolean };
  opciones: { codigo: string; etiqueta: string; efecto: Efecto; doctrina?: string[]; aviso?: string | null }[];
  porDefecto: string;
  porDefectoFundamento?: string;
  provisional?: boolean;
  /** Nº de PENDIENTES_JAVIER.xlsx que decide un valor por defecto provisional. */
  preguntaPendiente?: string | null;
}

export interface CatalogoArancel {
  /** Versión del catálogo universal que se cargó («1.2.21»). Va en la traza de cada minuta. */
  version: string | null;
  cifras: VersionCifras[];
  actos: FilaActo[];
  especiales: Especial[];
  costes: Coste[];
  conmutadores: Conmutador[];
  /** Los hechos que el catálogo puede pedir. */
  hechos?: DefHecho[];
  /** Dónde y desde cuándo la copia que acompaña a la ficha fiscal es una copia autorizada electrónica con CSV. */
  copiaElectronica?: ReglaCopiaElectronica[];
}

/**
 * Una regla fechada de la copia autorizada electrónica (`arancel_costes.md`, `arancelCopiaElectronica`): en la comunidad
 * `ccaa`, los documentos autorizados desde `vigenteDesde` que se remiten con la ficha a la administración tributaria
 * llevan copia autorizada electrónica con CSV en lugar de copia simple. El motor no lo decide solo: la app pregunta con
 * `copiaElectronicaExigida` y, si toca, marca la copia con `electronica: true`.
 */
export interface ReglaCopiaElectronica {
  id: string;
  /** Código de `OBJETO.CCAA` (ANDALUCIA, CASTILLA_LA_MANCHA…). */
  ccaa: string;
  /** Fecha de AUTORIZACIÓN (no de envío) desde la que rige, «AAAA-MM-DD»; `null` = ya rige, sin fecha cierta. */
  vigenteDesde: string | null;
  /** Primer día en que ya no rige; `null` o ausente = sigue. */
  vigenteHasta?: string | null;
  /** La norma o la fecha están por verificar: la respuesta lo avisa. */
  provisional?: boolean | null;
  /** A qué documentos alcanza, para la persona que minuta. */
  alcance: string;
  fundamento: string;
}

/** La respuesta de `copiaElectronicaExigida`. */
export interface CopiaElectronicaExigida {
  /** `true` = la copia que va con la ficha es autorizada electrónica (`Copia.electronica: true`). */
  electronica: boolean;
  regla: ReglaCopiaElectronica | null;
  avisos: string[];
}

const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * ¿Lleva copia autorizada electrónica con CSV un documento de la comunidad `ccaa` autorizado el `fechaAutorizacion`?
 * Rige la regla de esa comunidad cuya vigencia cubre la fecha (si varias, la de `vigenteDesde` más reciente). Manda la
 * fecha de autorización: lo autorizado antes sigue con copia simple aunque se remita después.
 */
export function copiaElectronicaExigida(
  cat: CatalogoArancel,
  q: { ccaa: string | null | undefined; fechaAutorizacion: string },
): CopiaElectronicaExigida {
  if (!FECHA_ISO.test(q.fechaAutorizacion)) throw new Error(`Fecha de autorización no válida: ${q.fechaAutorizacion}`);
  const avisos: string[] = [];
  if (!q.ccaa) return { electronica: false, regla: null, avisos };
  let mejor: ReglaCopiaElectronica | null = null;
  for (const r of cat.copiaElectronica ?? []) {
    if (r.ccaa !== q.ccaa) continue;
    if (r.vigenteDesde != null && r.vigenteDesde > q.fechaAutorizacion) continue;
    if (r.vigenteHasta != null && r.vigenteHasta <= q.fechaAutorizacion) continue;
    if (!mejor || (mejor.vigenteDesde ?? '') < (r.vigenteDesde ?? '')) mejor = r;
  }
  if (mejor?.provisional) avisos.push(`Copia autorizada electrónica con CSV: ${mejor.fundamento}.`);
  return { electronica: mejor != null, regla: mejor, avisos };
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** La versión de un régimen que rige en `fecha`: la de `vigenteDesde` más reciente que no sea futura. */
export function cifrasVigentes(cat: CatalogoArancel, regimen: Regimen, fecha: string): VersionCifras | null {
  let mejor: VersionCifras | null = null;
  for (const v of cat.cifras) {
    if ((v.regimen ?? 'NOTARIOS') !== regimen) continue;
    if (v.vigenteDesde != null && v.vigenteDesde > fecha) continue;
    if (!mejor) mejor = v;
    else if ((mejor.vigenteDesde ?? '') < (v.vigenteDesde ?? '')) mejor = v;
  }
  return mejor;
}

/** La fila del acto: primero el código exacto, después su familia de dos cifras. */
export function filaDelActo(cat: CatalogoArancel, codigo: string): FilaActo | null {
  const exacta = cat.actos.find((f) => f.actos.includes(codigo));
  if (exacta) return exacta;
  const base = codigo.split('-')[0];
  if (base !== codigo) {
    const sinVariante = cat.actos.find((f) => f.actos.includes(base));
    if (sinVariante) return sinVariante;
  }
  return cat.actos.find((f) => f.actos.includes(codigo.slice(0, 2))) ?? null;
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Validación: la misma idea que `build_catalogs.py` (un error de escritura aborta, no llega a una minuta).

const EFECTOS = ['apartado', 'reduccionPct', 'basePct', 'noCobrar', 'especial', 'conceptos', 'escala', 'sinRebaja', 'reduccionAdicionalPct', 'folios', 'foliosAnadidos', 'sinSuplidos', 'copiasPapelAparte', 'desistimiento'];
const TIPOS_HECHO: TipoHecho[] = ['IMPORTE', 'NUMERO', 'SI_NO', 'OPCION', 'LISTA_IMPORTES'];

function validarCondicion(
  c: Condicion,
  donde: string,
  hechos: Map<string, DefHecho> | null,
  errores: string[],
  conms?: Map<string, Conmutador>,
): void {
  if (!c || typeof c !== 'object') return void errores.push(`${donde}: condición vacía`);
  if ('conmutador' in c) {
    if (!conms) return void errores.push(`${donde}: la condición sobre un conmutador sólo va en las reglas de la fila`);
    const cm = conms.get(c.conmutador);
    if (!cm) return void errores.push(`${donde}: el conmutador «${c.conmutador}» no existe`);
    if (cm && !cm.opciones.some((o) => o.codigo === c.igual)) errores.push(`${donde}: «${String(c.igual)}» no es una opción del conmutador «${c.conmutador}»`);
    return;
  }
  if ('todas' in c || 'alguna' in c) {
    const xs = 'todas' in c ? c.todas : c.alguna;
    if (!Array.isArray(xs) || !xs.length) return void errores.push(`${donde}: «todas»/«alguna» sin condiciones`);
    xs.forEach((x) => validarCondicion(x, donde, hechos, errores, conms));
    return;
  }
  if ('no' in c) return validarCondicion(c.no, donde, hechos, errores, conms);
  const h = (c as { hecho?: string }).hecho;
  const ops = ['igual', 'distinto', 'menorIgual', 'mayorIgual'].filter((k) => k in c);
  if (!h) return void errores.push(`${donde}: condición sin hecho`);
  if (ops.length !== 1) return void errores.push(`${donde}: condición sobre «${h}» con ${ops.length} operadores`);
  if (!hechos) return;
  const def = hechos.get(h);
  if (!def) return void errores.push(`${donde}: el hecho «${h}» no está declarado`);
  const op = ops[0];
  const v = (c as Record<string, unknown>)[op];
  if ((op === 'menorIgual' || op === 'mayorIgual') && !['IMPORTE', 'NUMERO'].includes(def.tipo)) errores.push(`${donde}: «${op}» sobre «${h}», que no es numérico`);
  if (def.tipo === 'SI_NO' && typeof v !== 'boolean') errores.push(`${donde}: «${h}» es sí/no y se compara con ${JSON.stringify(v)}`);
  if (def.tipo === 'OPCION' && !(def.opciones ?? []).some((o) => o.codigo === v)) errores.push(`${donde}: «${String(v)}» no es una opción de «${h}»`);
  if (def.tipo === 'LISTA_IMPORTES') errores.push(`${donde}: no se puede poner condición sobre la lista «${h}»`);
}

const UNIDADES: Unidad[] = ['folio', 'cara', 'hora', 'persona', 'firma', 'diligencia', 'documento', 'anyo', 'notario', 'otorgante'];
const positivo = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n > 0;
const noNegativo = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const pctValido = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100;

function validarRegla(r: Regla, donde: string, claves: Set<string>, errores: string[]): void {
  switch (r?.tipo) {
    case 'fijo':
      if (!noNegativo(r.importe)) errores.push(`${donde}: importe no válido`);
      return;
    case 'porUnidad':
      if (!UNIDADES.includes(r.unidad)) errores.push(`${donde}: unidad «${r.unidad}» desconocida`);
      if (!noNegativo(r.importe)) errores.push(`${donde}: importe no válido`);
      if (r.gratis != null && !(Number.isInteger(r.gratis) && r.gratis >= 0)) errores.push(`${donde}: gratis no válido`);
      if (r.primera != null && !noNegativo(r.primera)) errores.push(`${donde}: primera no válida`);
      if (r.escalones) {
        let ant = 0;
        for (const e of r.escalones) {
          if (!(Number.isInteger(e.desde) && e.desde > ant)) errores.push(`${donde}: escalones no crecientes`);
          if (!noNegativo(e.factor)) errores.push(`${donde}: factor de escalón no válido`);
          ant = e.desde;
        }
      }
      return;
    case 'escala': {
      if (!noNegativo(r.minimo) || !noNegativo(r.baseMinimo)) errores.push(`${donde}: mínimo o base mínima no válidos`);
      let ant = r.baseMinimo;
      r.tramos.forEach((t, i) => {
        if (!noNegativo(t.porMil)) errores.push(`${donde}: tramo ${i + 1} sin ‰`);
        if (t.hasta == null) {
          if (i !== r.tramos.length - 1) errores.push(`${donde}: sólo el último tramo puede no tener tope`);
        } else {
          if (!(t.hasta > ant)) errores.push(`${donde}: tramos sin orden en ${t.hasta}`);
          ant = t.hasta;
        }
      });
      if (r.baseLibre != null && r.tramos.length && r.tramos[r.tramos.length - 1].hasta !== r.baseLibre)
        errores.push(`${donde}: el último tramo no acaba en baseLibre`);
      return;
    }
    case 'tramosFijos': {
      let ant = 0;
      for (const t of r.tramos) {
        if (!(t.hasta > ant)) errores.push(`${donde}: tramos fijos sin orden`);
        if (!noNegativo(t.importe)) errores.push(`${donde}: importe de tramo no válido`);
        ant = t.hasta;
      }
      if (r.exceso && (!positivo(r.exceso.cada) || !noNegativo(r.exceso.importe))) errores.push(`${donde}: exceso no válido`);
      return;
    }
    case 'derivado':
      if (!claves.has(r.sobre)) errores.push(`${donde}: deriva de «${r.sobre}», que no existe`);
      if (r.factor != null && !noNegativo(r.factor)) errores.push(`${donde}: factor no válido`);
      if (r.reduccionPct != null && !pctValido(r.reduccionPct)) errores.push(`${donde}: reducción no válida`);
      return;
    case 'segunBase': {
      let ant = -1;
      if (!r.variantes?.length) errores.push(`${donde}: segunBase sin variantes`);
      for (const v of r.variantes ?? []) {
        if (!(v.desde > ant)) errores.push(`${donde}: variantes sin orden`);
        ant = v.desde;
        validarRegla(v.regla, `${donde} (desde ${v.desde})`, claves, errores);
      }
      if (r.variantes?.length && r.variantes[0].desde !== 0) errores.push(`${donde}: la primera variante tiene que empezar en 0`);
      return;
    }
    case 'sinDerechos':
      return;
    default:
      errores.push(`${donde}: tipo de regla desconocido «${(r as { tipo?: string })?.tipo}»`);
  }
}

function validarConcepto(c: ConceptoFila, donde: string, claves: Set<string>, errores: string[], esquemas: Map<string, Regla>): void {
  if (!c.apartado) return void errores.push(`${donde}: sin apartado`);
  if (!claves.has(c.apartado)) errores.push(`${donde}: apartado «${c.apartado}» no está en las cifras`);
  if (!c.concepto) errores.push(`${donde}: sin concepto`);
  const regla = esquemas.get(c.apartado);
  if ((regla?.tipo === 'escala' || regla?.tipo === 'segunBase' || regla?.tipo === 'tramosFijos') && !c.base && !c.porCada) errores.push(`${donde}: «${c.apartado}» es de escala y no dice la base`);
  if (c.reduccionPct != null && !pctValido(c.reduccionPct)) errores.push(`${donde}: reducción no válida`);
  if (c.basePct != null && !(pctValido(c.basePct) && c.basePct > 0)) errores.push(`${donde}: basePct no válido`);
  if (c.minimo != null && !noNegativo(c.minimo)) errores.push(`${donde}: mínimo no válido`);
  if (c.maximo != null && !noNegativo(c.maximo)) errores.push(`${donde}: máximo no válido`);
  if (c.minimoTrasDescuento && c.minimo == null) errores.push(`${donde}: minimoTrasDescuento sin mínimo`);
}

/** Errores del catálogo. Vacío = se puede usar. */
export function validarCatalogo(cat: CatalogoArancel): string[] {
  const errores: string[] = [];
  const regimenes = new Set(cat.cifras.map((v) => v.regimen ?? 'NOTARIOS'));
  for (const r of regimenes) {
    if (!cat.cifras.some((v) => (v.regimen ?? 'NOTARIOS') === r && v.vigenteDesde == null))
      errores.push(`cifras ${r}: falta la versión de respaldo (vigenteDesde: null)`);
    const fechas = cat.cifras.filter((v) => (v.regimen ?? 'NOTARIOS') === r).map((v) => v.vigenteDesde ?? '');
    if (new Set(fechas).size !== fechas.length) errores.push(`cifras ${r}: dos versiones con la misma fecha`);
  }
  // Apartados conocidos por régimen (unión de versiones: una fila vale para todas).
  const claves = new Map<Regimen, Set<string>>();
  const reglas = new Map<Regimen, Map<string, Regla>>();
  for (const v of cat.cifras) {
    const r = v.regimen ?? 'NOTARIOS';
    const k = claves.get(r) ?? new Set<string>();
    const rg = reglas.get(r) ?? new Map<string, Regla>();
    for (const [id, a] of Object.entries(v.apartados ?? {})) {
      k.add(id);
      rg.set(id, a.regla);
    }
    claves.set(r, k);
    reglas.set(r, rg);
  }
  for (const v of cat.cifras) {
    const r = v.regimen ?? 'NOTARIOS';
    if (!v.fundamento) errores.push(`cifras ${v.id}: sin fundamento`);
    if (v.descuentoMaximoPct != null && !pctValido(v.descuentoMaximoPct)) errores.push(`cifras ${v.id}: descuento máximo no válido`);
    if (v.rebajaPct != null && !pctValido(v.rebajaPct)) errores.push(`cifras ${v.id}: rebaja no válida`);
    for (const [id, a] of Object.entries(v.apartados ?? {})) {
      if (!a.fundamento) errores.push(`cifras ${v.id} · ${id}: sin fundamento`);
      if (a.provisional && !a.pregunta) errores.push(`cifras ${v.id} · ${id}: provisional sin pregunta`);
      validarRegla(a.regla, `cifras ${v.id} · ${id}`, claves.get(r)!, errores);
    }
    // Un derivado no puede derivar de sí mismo, ni en cadena circular.
    for (const id of Object.keys(v.apartados ?? {})) {
      const vistos = new Set<string>();
      let cur: string | undefined = id;
      while (cur) {
        if (vistos.has(cur)) {
          errores.push(`cifras ${v.id} · ${id}: derivación circular`);
          break;
        }
        vistos.add(cur);
        const rg: Regla | undefined = v.apartados[cur]?.regla;
        cur = rg?.tipo === 'derivado' ? rg.sobre : undefined;
      }
    }
  }
  // Hechos declarados (si el catálogo los declara; uno anterior sin bloque de hechos no se comprueba).
  const hechos = cat.hechos?.length ? new Map(cat.hechos.map((h) => [h.nombre, h])) : null;
  if (cat.hechos) {
    const vistos = new Set<string>();
    for (const h of cat.hechos) {
      if (vistos.has(h.nombre)) errores.push(`hecho ${h.nombre}: repetido`);
      vistos.add(h.nombre);
      if (!TIPOS_HECHO.includes(h.tipo)) errores.push(`hecho ${h.nombre}: tipo «${h.tipo}» desconocido`);
      if (!h.descripcion) errores.push(`hecho ${h.nombre}: sin descripción`);
      if (h.tipo === 'OPCION' && !h.opciones?.length) errores.push(`hecho ${h.nombre}: OPCION sin opciones`);
    }
  }
  const idsEspeciales = new Set(cat.especiales.map((e) => e.id));
  const idsConm = new Set(cat.conmutadores.map((c) => c.id));
  const conmPorId = new Map(cat.conmutadores.map((c) => [c.id, c] as const));
  const codigos = new Map<string, string>();
  for (const f of cat.actos) {
    const r = f.regimen ?? 'NOTARIOS';
    const k = claves.get(r) ?? new Set<string>();
    const rg = reglas.get(r) ?? new Map<string, Regla>();
    if (!f.fundamento) errores.push(`acto ${f.id}: sin fundamento`);
    if (f.provisional && !f.pregunta) errores.push(`acto ${f.id}: provisional sin pregunta`);
    if (!/^[A-Z0-9_]+$/.test(f.id)) errores.push(`acto ${f.id}: el id sólo admite mayúsculas, cifras y «_»`);
    if (!f.conceptos?.length && !f.especial) errores.push(`acto ${f.id}: sin conceptos`);
    f.conceptos?.forEach((c, i) => validarConcepto(c, `acto ${f.id} · concepto ${i + 1}`, k, errores, rg));
    f.adicionales?.forEach((c, i) => validarConcepto(c, `acto ${f.id} · adicional ${i + 1}`, k, errores, rg));
    for (const [i, c] of [...(f.conceptos ?? []), ...(f.adicionales ?? [])].entries()) {
      const donde = `acto ${f.id} · concepto ${i + 1}`;
      if (c.si) validarCondicion(c.si, donde, hechos, errores);
      if (hechos && c.base && !hechos.has(c.base)) errores.push(`${donde}: la base «${c.base}» no está declarada como hecho`);
      if (hechos && typeof c.veces === 'string' && !hechos.has(c.veces)) errores.push(`${donde}: las veces «${c.veces}» no están declaradas como hecho`);
      if (c.porCada) {
        if (hechos && hechos.get(c.porCada)?.tipo !== 'LISTA_IMPORTES') errores.push(`${donde}: porCada «${c.porCada}» no es un hecho LISTA_IMPORTES`);
        if (c.base) errores.push(`${donde}: porCada y base a la vez (la base es cada elemento de la lista)`);
      }
    }
    (f.reglas ?? []).forEach((r, i) => {
      const donde = `acto ${f.id} · regla ${i + 1}`;
      validarCondicion(r.si, donde, hechos, errores, conmPorId);
      if (!r.descripcion) errores.push(`${donde}: sin descripción`);
      if (!r.fundamento) errores.push(`${donde}: sin fundamento`);
      if (r.provisional && !r.pregunta) errores.push(`${donde}: provisional sin pregunta`);
      for (const k2 of Object.keys(r.efecto ?? {})) if (!EFECTOS.includes(k2)) errores.push(`${donde}: efecto «${k2}» desconocido`);
      if (r.efecto?.especial && !idsEspeciales.has(r.efecto.especial)) errores.push(`${donde}: especial «${r.efecto.especial}» no existe`);
      if (r.efecto?.apartado && !k.has(r.efecto.apartado)) errores.push(`${donde}: apartado «${r.efecto.apartado}» no existe`);
      if (r.efecto?.reduccionAdicionalPct != null && !pctValido(r.efecto.reduccionAdicionalPct)) errores.push(`${donde}: reducción adicional no válida`);
      if (r.efecto?.foliosAnadidos != null && !(positivo(r.efecto.foliosAnadidos) && Number.isInteger(r.efecto.foliosAnadidos))) errores.push(`${donde}: folios añadidos no válidos (un entero mayor que 0)`);
      if (r.efecto?.sinSuplidos != null && typeof r.efecto.sinSuplidos !== 'boolean') errores.push(`${donde}: sinSuplidos tiene que ser sí o no`);
      if (r.efecto?.copiasPapelAparte != null && typeof r.efecto.copiasPapelAparte !== 'boolean') errores.push(`${donde}: copiasPapelAparte tiene que ser sí o no`);
      if (r.efecto?.desistimiento != null) errores.push(`${donde}: el desistimiento sólo va en un conmutador de ámbito documento`);
      for (const ix of r.conceptos ?? []) if (!f.conceptos?.[ix]) errores.push(`${donde}: concepto ${ix} no existe`);
      for (const ix of r.adicionales ?? []) if (!f.adicionales?.[ix]) errores.push(`${donde}: adicional ${ix} no existe`);
    });
    if (f.especial && !idsEspeciales.has(f.especial)) errores.push(`acto ${f.id}: especial «${f.especial}» no existe`);
    for (const c of f.conmutadores ?? []) if (!idsConm.has(c)) errores.push(`acto ${f.id}: conmutador «${c}» no existe`);
    for (const a of f.actos) {
      const otra = codigos.get(a);
      if (otra) errores.push(`acto ${a}: en dos filas (${otra} y ${f.id})`);
      codigos.set(a, f.id);
    }
  }
  const todas = new Set([...claves.values()].flatMap((s) => [...s]));
  for (const e of cat.especiales) {
    if (!e.fundamento) errores.push(`especial ${e.id}: sin fundamento`);
    if (e.sobre && !todas.has(e.sobre) && ![...todas].some((k) => k.startsWith(`${e.sobre}.`))) errores.push(`especial ${e.id}: apartado «${e.sobre}» no existe`);
    if (!e.sobre && e.importeFijo == null) errores.push(`especial ${e.id}: ni «sobre» ni importe fijo`);
    if (e.reduccionPct != null && !pctValido(e.reduccionPct)) errores.push(`especial ${e.id}: reducción no válida`);
    if (e.copiasIncluidas) {
      const { autorizadas, simples } = e.copiasIncluidas;
      if ((autorizadas != null && !(noNegativo(autorizadas) && Number.isInteger(autorizadas))) || (simples != null && !(noNegativo(simples) && Number.isInteger(simples))))
        errores.push(`especial ${e.id}: copias incluidas no válidas (enteros desde 0)`);
      if (!(e.absorbe ?? []).some((p) => p === '*' || p === '4' || p.startsWith('4.'))) errores.push(`especial ${e.id}: copias incluidas sin absorber el número 4`);
    }
    if (e.copiasPapelAparte != null) {
      if (typeof e.copiasPapelAparte !== 'boolean') errores.push(`especial ${e.id}: copiasPapelAparte tiene que ser sí o no`);
      else if (e.copiasPapelAparte && !(e.absorbe ?? []).some((p) => p === '*' || p === '4' || p.startsWith('4.'))) errores.push(`especial ${e.id}: copias en papel aparte sin absorber el número 4`);
    }
    if (e.minimo != null && e.maximo != null && e.minimo > e.maximo) errores.push(`especial ${e.id}: mínimo mayor que el máximo`);
    if (e.minimoTotal != null && e.maximoTotal != null && e.minimoTotal > e.maximoTotal) errores.push(`especial ${e.id}: mínimo total mayor que el máximo total`);
  }
  const codCostes = new Set<string>();
  for (const c of cat.costes) {
    // Una tarifa nueva va con el mismo código y otra fecha (vigenteCoste elige por fecha): repetido = mismo código y fecha.
    const claveCoste = `${c.codigo}@${c.vigenteDesde ?? ''}`;
    if (codCostes.has(claveCoste)) errores.push(`coste ${c.codigo}: repetido${c.vigenteDesde ? ` (vigente desde ${c.vigenteDesde})` : ''}`);
    codCostes.add(claveCoste);
    if (!c.fundamento) errores.push(`coste ${c.codigo}: sin fundamento`);
    if (c.provisional && !c.pregunta) errores.push(`coste ${c.codigo}: provisional sin pregunta`);
    if (c.clase === 'SUPLIDO' && (c.iva || c.retencion || c.bloque !== 2)) errores.push(`coste ${c.codigo}: un suplido va en el bloque 2, sin IVA ni retención`);
    if (c.bloque === 2 && c.clase !== 'SUPLIDO') errores.push(`coste ${c.codigo}: en el bloque 2 sólo van suplidos`);
    if (c.clase === 'NO_REPERCUTIBLE' && c.importe != null) errores.push(`coste ${c.codigo}: no repercutible con importe`);
    if (c.siempreSi) {
      const cm = conmPorId.get(c.siempreSi.conmutador);
      if (!cm) errores.push(`coste ${c.codigo}: siempreSi sobre un conmutador que no existe («${c.siempreSi.conmutador}»)`);
      else if (!cm.opciones.some((o) => o.codigo === c.siempreSi!.igual)) errores.push(`coste ${c.codigo}: «${c.siempreSi.igual}» no es una opción de «${cm.id}»`);
      if (c.siempre) errores.push(`coste ${c.codigo}: siempre y siempreSi a la vez`);
      if (!c.por?.length) errores.push(`coste ${c.codigo}: siempreSi sin «por» (no se sabe cuántas unidades poner)`);
    }
  }
  for (const c of cat.conmutadores) {
    const cods = c.opciones.map((o) => o.codigo);
    if (!cods.includes(c.porDefecto)) errores.push(`conmutador ${c.id}: el valor por defecto «${c.porDefecto}» no es una opción`);
    if (new Set(cods).size !== cods.length) errores.push(`conmutador ${c.id}: opciones repetidas`);
    for (const o of c.opciones) {
      const e = o.efecto ?? {};
      const claveEf = Object.keys(e);
      const permitidas = EFECTOS;
      for (const k of claveEf) if (!permitidas.includes(k)) errores.push(`conmutador ${c.id} · ${o.codigo}: efecto «${k}» desconocido`);
      if (e.foliosAnadidos != null) errores.push(`conmutador ${c.id} · ${o.codigo}: los folios añadidos sólo van en las reglas de la fila`);
      if (e.sinSuplidos != null) errores.push(`conmutador ${c.id} · ${o.codigo}: sinSuplidos sólo va en las reglas de la fila`);
      if (e.apartado && !todas.has(e.apartado)) errores.push(`conmutador ${c.id} · ${o.codigo}: apartado «${e.apartado}» no existe`);
      if (e.escala && !todas.has(e.escala) && ![...todas].some((k) => k.startsWith(`${e.escala}.`))) errores.push(`conmutador ${c.id} · ${o.codigo}: escala «${e.escala}» no existe`);
      if (e.especial && !idsEspeciales.has(e.especial)) errores.push(`conmutador ${c.id} · ${o.codigo}: especial «${e.especial}» no existe`);
      if (c.ambito.documento) {
        const d = e.desistimiento;
        if (!d) errores.push(`conmutador ${c.id} · ${o.codigo}: un conmutador de ámbito documento lleva el efecto desistimiento`);
        else {
          if (!pctValido(d.pct)) errores.push(`conmutador ${c.id} · ${o.codigo}: desistimiento con un % no válido`);
          if (!Array.isArray(d.apartados) || !d.apartados.length || d.apartados.some((a) => typeof a !== 'string' || !a))
            errores.push(`conmutador ${c.id} · ${o.codigo}: desistimiento sin apartados`);
        }
        if (claveEf.some((k) => k !== 'desistimiento')) errores.push(`conmutador ${c.id} · ${o.codigo}: un conmutador de ámbito documento sólo lleva el efecto desistimiento`);
      } else if (e.desistimiento != null) errores.push(`conmutador ${c.id} · ${o.codigo}: el desistimiento sólo va en un conmutador de ámbito documento`);
    }
    if (c.ambito.documento && (c.ambito.global || c.ambito.apartado || c.ambito.actos?.length))
      errores.push(`conmutador ${c.id}: el ámbito documento no se combina con otro`);
  }
  const idsCopia = new Set<string>();
  for (const r of cat.copiaElectronica ?? []) {
    const d = `copia electrónica ${r.id}`;
    if (!r.id) errores.push('copia electrónica: regla sin id');
    else if (idsCopia.has(r.id)) errores.push(`${d}: id repetido`);
    idsCopia.add(r.id);
    if (!r.ccaa) errores.push(`${d}: sin comunidad`);
    if (r.vigenteDesde != null && !FECHA_ISO.test(r.vigenteDesde)) errores.push(`${d}: vigenteDesde no es AAAA-MM-DD`);
    if (r.vigenteHasta != null && !FECHA_ISO.test(r.vigenteHasta)) errores.push(`${d}: vigenteHasta no es AAAA-MM-DD`);
    if (r.vigenteDesde != null && r.vigenteHasta != null && r.vigenteHasta <= r.vigenteDesde) errores.push(`${d}: vigenteHasta no es posterior a vigenteDesde`);
    if (r.vigenteDesde == null && !r.provisional) errores.push(`${d}: sin vigenteDesde tiene que ir como provisional`);
    if (!r.alcance || !r.fundamento) errores.push(`${d}: falta alcance o fundamento`);
  }
  return errores;
}
