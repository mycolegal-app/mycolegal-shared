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
}

/** Folios: franquicias de matriz y copia propias del acto. */
export interface FoliosFila {
  /** Folios de matriz que no devengan el número 7 (por defecto 4: «a partir del quinto»). `null` = ninguno devenga. */
  matrizGratisHasta?: number | null;
  /** Folios de copia que se cobran como máximo (cancelación: «sin que se devengue … a partir del quinto folio … de copia»). */
  copiaCobraHasta?: number | null;
  /** Copias autorizadas que el acto ya incluye y no devengan el número 4 (Ley 8/2012 en 1216 y 1217: una; Nº 131). */
  copiasAbsorbidas?: number | null;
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
  notas?: string | null;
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
  /** Quién paga (ACREEDOR en las cancelaciones y moratorias). Informativo. */
  paga?: string | null;
  fundamento: string;
  provisional?: boolean;
  pregunta?: string | null;
}

export type ClaseCoste = 'SUPLIDO' | 'COSTE_CTN' | 'EXTRA_LIBRE' | 'ARANCEL_LIMITADO' | 'NO_REPERCUTIBLE';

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
}

export interface Conmutador {
  id: string;
  pregunta: string;
  /** A qué conceptos afecta: los de un apartado (y su variante), los de unos actos o todos. */
  ambito: { apartado?: string; variante?: string; actos?: string[]; global?: boolean };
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
  if ((regla?.tipo === 'escala' || regla?.tipo === 'segunBase' || regla?.tipo === 'tramosFijos') && !c.base) errores.push(`${donde}: «${c.apartado}» es de escala y no dice la base`);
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
  const idsEspeciales = new Set(cat.especiales.map((e) => e.id));
  const idsConm = new Set(cat.conmutadores.map((c) => c.id));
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
    if (e.minimo != null && e.maximo != null && e.minimo > e.maximo) errores.push(`especial ${e.id}: mínimo mayor que el máximo`);
    if (e.minimoTotal != null && e.maximoTotal != null && e.minimoTotal > e.maximoTotal) errores.push(`especial ${e.id}: mínimo total mayor que el máximo total`);
  }
  const codCostes = new Set<string>();
  for (const c of cat.costes) {
    if (codCostes.has(c.codigo)) errores.push(`coste ${c.codigo}: repetido`);
    codCostes.add(c.codigo);
    if (!c.fundamento) errores.push(`coste ${c.codigo}: sin fundamento`);
    if (c.clase === 'SUPLIDO' && (c.iva || c.retencion || c.bloque !== 2)) errores.push(`coste ${c.codigo}: un suplido va en el bloque 2, sin IVA ni retención`);
    if (c.bloque === 2 && c.clase !== 'SUPLIDO') errores.push(`coste ${c.codigo}: en el bloque 2 sólo van suplidos`);
    if (c.clase === 'NO_REPERCUTIBLE' && c.importe != null) errores.push(`coste ${c.codigo}: no repercutible con importe`);
  }
  for (const c of cat.conmutadores) {
    const cods = c.opciones.map((o) => o.codigo);
    if (!cods.includes(c.porDefecto)) errores.push(`conmutador ${c.id}: el valor por defecto «${c.porDefecto}» no es una opción`);
    if (new Set(cods).size !== cods.length) errores.push(`conmutador ${c.id}: opciones repetidas`);
    for (const o of c.opciones) {
      const e = o.efecto ?? {};
      const claveEf = Object.keys(e);
      const permitidas = ['apartado', 'reduccionPct', 'basePct', 'noCobrar', 'especial', 'conceptos', 'escala', 'sinRebaja'];
      for (const k of claveEf) if (!permitidas.includes(k)) errores.push(`conmutador ${c.id} · ${o.codigo}: efecto «${k}» desconocido`);
      if (e.apartado && !todas.has(e.apartado)) errores.push(`conmutador ${c.id} · ${o.codigo}: apartado «${e.apartado}» no existe`);
      if (e.escala && !todas.has(e.escala) && ![...todas].some((k) => k.startsWith(`${e.escala}.`))) errores.push(`conmutador ${c.id} · ${o.codigo}: escala «${e.escala}» no existe`);
      if (e.especial && !idsEspeciales.has(e.especial)) errores.push(`conmutador ${c.id} · ${o.codigo}: especial «${e.especial}» no existe`);
    }
  }
  return errores;
}
