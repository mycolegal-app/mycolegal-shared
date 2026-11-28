/**
 * De un acto y sus hechos a los conceptos que hay que minutar, con el criterio del catálogo (`FilaActo`) y las opciones
 * de la notaría (`Politica`). Los hechos los pone la app o MycoBot; el criterio y las cifras, el catálogo.
 */
import type { CatalogoArancel, ConceptoFila, Conmutador, Efecto, FilaActo } from './catalogo';
import { cifrasVigentes, filaDelActo } from './catalogo';
import type { ConceptoMinuta, EspecialAplicado } from './minuta';
import { anyosOFraccion, masDeAnyos } from './fechas';
import { conceptosDePoliza, type HechosPoliza } from './polizas';

/** Lo que cada notaría decide (configuración de la org). */
export interface Politica {
  /** Opción elegida en cada conmutador (id → código). Sin elección, la del catálogo por defecto. */
  conmutadores?: Record<string, string>;
  /** Descuento habitual en %. */
  descuentoPct?: number | null;
  /** A qué conceptos se aplica (Nº 125). */
  descuentoAmbito?: 'TODOS' | 'SOLO_N2' | 'NINGUNO' | null;
  /** Precio del despacho de cada coste EXTRA_LIBRE (código → euros). */
  precios?: Record<string, number>;
}

export interface Copia {
  tipo: 'autorizada' | 'simple';
  folios: number;
  /** Copias iguales. */
  veces?: number;
  /** Fecha del documento, para el 4.3 (más de cinco años en un archivo). */
  fechaDocumento?: string | null;
  /** Está en el Archivo Histórico o en el general de Distrito o de Notarías (4.3). */
  archivo?: boolean;
  /** La piden las oficinas del Estado, CCAA o corporaciones locales al archivero (4.4). */
  administracion?: boolean;
  concepto?: string;
}

/** Hechos minutables de un documento. Los nombres de las bases los fija la fila del catálogo (`ConceptoFila.base`). */
export interface Hechos {
  /** Bases y cuantías por nombre: { precio: 200000, responsabilidadHipotecaria: 150000 }. */
  bases?: Record<string, number | null | undefined>;
  /** Contadores por nombre: { otorgantes: 2 }. */
  cantidades?: Record<string, number | null | undefined>;
  /** Folios de la matriz y caras en blanco a partir de la franquicia (nº 7). */
  foliosMatriz?: number | null;
  carasEnBlanco?: number | null;
  /** Caras del protocolo electrónico (las decide el conmutador del folio electrónico). */
  carasElectronicas?: number | null;
  copias?: Copia[];
  /** Poderes: poderdantes y apoderados (1.2). */
  poderdantes?: number | null;
  apoderados?: number | null;
  /** Firmas legitimadas en un mismo documento (5.2). */
  firmas?: number | null;
  /** Salidas de la notaría (6.3). */
  salidas?: { horas: number; fuera?: boolean; concepto?: string }[];
  /** Diligencias de adhesión, ratificación u otras (6.2). */
  diligencias?: number | null;
  /** Arancel especial que se da en este caso (moratoria, VPO…), y sus hechos (garaje, trastero…). */
  especial?: string | null;
  hechosEspecial?: Record<string, unknown>;
  /** Exceso pactado sobre la base libre del número 2. */
  importePactado?: number | null;
  /** Póliza intervenida (fila de régimen POLIZAS). */
  poliza?: HechosPoliza | null;
}

export interface ExpansionActo {
  fila: FilaActo | null;
  conceptos: ConceptoMinuta[];
  especiales: EspecialAplicado[];
  conmutadores: { id: string; opcion: string; porDefecto: boolean }[];
  avisos: string[];
}

/** La opción que rige en un conmutador para esta notaría. */
export function opcionDe(
  c: Conmutador,
  politica?: Politica,
): { codigo: string; efecto: Efecto; porDefecto: boolean; etiqueta: string; aviso: string | null } {
  const elegida = politica?.conmutadores?.[c.id];
  const valida = elegida != null ? c.opciones.find((x) => x.codigo === elegida) : undefined;
  const o = valida ?? c.opciones.find((x) => x.codigo === c.porDefecto)!;
  return { codigo: o.codigo, efecto: o.efecto ?? {}, porDefecto: !valida, etiqueta: o.etiqueta, aviso: o.aviso ?? null };
}

type Marca = { id: string; opcion: string; porDefecto: boolean };

function aplicarEfecto(c: ConceptoMinuta, e: Efecto, marca: Marca): ConceptoMinuta {
  const r: ConceptoMinuta = { ...c, conmutadores: [...(c.conmutadores ?? []), marca] };
  if (e.noCobrar) r.noCobrar = true;
  if (e.apartado) r.apartado = e.apartado;
  if (e.reduccionPct != null) r.reduccionPct = e.reduccionPct;
  if (e.basePct != null) r.basePct = e.basePct;
  if (e.escala) r.escala = e.escala;
  if (e.sinRebaja) r.sinRebaja = true;
  return r;
}

function conceptoDeFila(cf: ConceptoFila, f: FilaActo, h: Hechos, grupo: string | undefined, avisos: string[]): ConceptoMinuta | null {
  if (cf.opcional) {
    const faltaBase = !!cf.base && h.bases?.[cf.base] == null;
    const faltaVeces = typeof cf.veces === 'string' && h.cantidades?.[cf.veces] == null;
    if (faltaBase || faltaVeces) return null;
  }
  let base: number | null = null;
  if (cf.base) {
    const v = h.bases?.[cf.base];
    if (v == null) avisos.push(`${f.id}: falta el hecho «${cf.base}» (base de «${cf.concepto}»).`);
    else base = v;
  }
  let n: number | null = null;
  if (typeof cf.veces === 'number') n = cf.veces;
  else if (typeof cf.veces === 'string') {
    const v = h.cantidades?.[cf.veces];
    if (v == null) avisos.push(`${f.id}: falta el hecho «${cf.veces}» (veces de «${cf.concepto}»); se toma 1.`);
    else n = v;
  }
  return {
    apartado: cf.apartado,
    concepto: cf.concepto,
    regimen: f.regimen ?? 'NOTARIOS',
    grupo,
    base,
    veces: n,
    basePct: cf.basePct ?? null,
    reduccionPct: cf.reduccionPct ?? null,
    minimo: cf.minimo ?? null,
    minimoTrasDescuento: cf.minimoTrasDescuento ?? null,
    maximo: cf.maximo ?? null,
    importePactado: h.importePactado ?? null,
    fila: f.id,
    fundamento: f.fundamento,
  };
}

/**
 * Los conceptos de un acto. `fecha` elige las cifras (para saber qué apartados hay); `grupo` separa los documentos de
 * una misma minuta.
 */
export function conceptosDelActo(
  cat: CatalogoArancel,
  args: { codigo: string; hechos?: Hechos; fecha: string; grupo?: string },
  politica?: Politica,
): ExpansionActo {
  let h = args.hechos ?? {};
  const avisos: string[] = [];
  const conmutadores: ExpansionActo['conmutadores'] = [];
  const fila = filaDelActo(cat, args.codigo);
  if (!fila) {
    return { fila: null, conceptos: [], especiales: [], conmutadores, avisos: [`El acto ${args.codigo} no tiene criterio de minutación en el catálogo.`] };
  }
  if ((fila.regimen ?? 'NOTARIOS') === 'POLIZAS' && h.poliza) {
    // La base de una póliza es su importe, se llame como se llame el hecho en la fila («importe», «importePoliza»…).
    const nombres = [...fila.conceptos, ...(fila.adicionales ?? [])].map((c) => c.base).filter((b): b is string => !!b);
    const bases: Record<string, number> = { importe: h.poliza.importe };
    for (const n of nombres) bases[n] = h.poliza.importe;
    h = { ...h, bases: { ...bases, ...h.bases } };
  }
  if (fila.provisional) avisos.push(`Criterio de ${fila.id} provisional (${fila.pregunta ?? 'pendiente de confirmar'}).`);
  const grupo = args.grupo;
  let principales = fila.conceptos;
  let especial = h.especial ?? fila.especial ?? null;
  const efectosConceptos: { e: Efecto; marca: Marca }[] = [];

  // Conmutadores del acto: pueden sustituir los conceptos (desdoble) o cambiarlos.
  for (const id of fila.conmutadores ?? []) {
    const c = cat.conmutadores.find((x) => x.id === id);
    if (!c) continue;
    const o = opcionDe(c, politica);
    const marca = { id: c.id, opcion: o.codigo, porDefecto: o.porDefecto };
    conmutadores.push(marca);
    if (o.aviso) avisos.push(`${c.pregunta} → ${o.etiqueta}: ${o.aviso}`);
    if (c.provisional) avisos.push(`Conmutador «${c.pregunta}»: valor por defecto provisional (${c.preguntaPendiente ?? 'pendiente'}).`);
    if (o.efecto.conceptos?.length) principales = o.efecto.conceptos;
    if (o.efecto.especial) especial = o.efecto.especial;
    const { conceptos: _c, especial: _e, ...resto } = o.efecto;
    if (Object.keys(resto).length) efectosConceptos.push({ e: resto, marca });
  }

  let conceptos: ConceptoMinuta[] = [];
  for (const cf of principales) {
    let c = conceptoDeFila(cf, fila, h, grupo, avisos);
    if (!c) continue;
    for (const { e, marca } of efectosConceptos) c = aplicarEfecto(c, e, marca);
    conceptos.push(c);
  }
  if ((fila.regimen ?? 'NOTARIOS') === 'POLIZAS') {
    if (!h.poliza) avisos.push(`${fila.id}: es una póliza y faltan sus hechos (importe, plazo, partes).`);
    else conceptos = conceptosDePoliza(cat, conceptos, h.poliza, args.fecha, conceptos[0]?.escala ?? null, avisos);
  }
  for (const cf of fila.adicionales ?? []) {
    const c = conceptoDeFila(cf, fila, h, grupo, avisos);
    if (c) conceptos.push(c);
  }

  const version = cifrasVigentes(cat, fila.regimen ?? 'NOTARIOS', args.fecha);
  const hay = (ap: string) => !!version?.apartados[ap];
  const regimen = fila.regimen ?? 'NOTARIOS';
  const comun = { regimen, grupo, fila: fila.id } as const;

  // 1.2 · poderdantes y apoderados en exceso.
  if (h.poderdantes != null) conceptos.push({ ...comun, apartado: '1.2.a', concepto: 'Poderdantes en exceso', unidades: h.poderdantes });
  if (h.apoderados != null) conceptos.push({ ...comun, apartado: '1.2.b', concepto: 'Apoderados en exceso', unidades: h.apoderados });

  // 7 · folios de matriz: caras escritas desde el folio siguiente a la franquicia.
  if (h.foliosMatriz != null) {
    const franquicia = fila.folios?.matrizGratisHasta === undefined ? 4 : fila.folios.matrizGratisHasta;
    if (franquicia === null) {
      conceptos.push({ ...comun, apartado: '7', concepto: 'Folios de matriz', unidades: 0, noCobrar: true, fundamento: fila.fundamento });
    } else {
      const caras = Math.max(0, (Math.ceil(h.foliosMatriz) - franquicia) * 2 - (h.carasEnBlanco ?? 0));
      conceptos.push({ ...comun, apartado: '7', concepto: `Folios de matriz (desde el ${franquicia + 1}.º, por cara escrita)`, unidades: caras });
    }
  }
  if (h.carasElectronicas) {
    conceptos.push({ ...comun, apartado: '7', concepto: 'Caras del protocolo electrónico', unidades: h.carasElectronicas, variante: 'electronico' });
  }

  // 4 · copias.
  let absorbidas = fila.folios?.copiasAbsorbidas ?? 0;
  for (const cp of h.copias ?? []) {
    let resto = cp;
    if (cp.tipo === 'autorizada' && absorbidas > 0) {
      const n = cp.veces ?? 1;
      const k = Math.min(n, absorbidas);
      absorbidas -= k;
      conceptos.push({
        ...comun,
        apartado: '4.1',
        concepto: `${cp.concepto ?? 'Copia autorizada'} (incluida en el acto)`,
        unidades: cp.folios,
        veces: k,
        noCobrar: true,
        fundamento: fila.fundamento,
      });
      if (n === k) continue;
      resto = { ...cp, veces: n - k };
    }
    conceptos.push(...conceptosDeCopia(cat, resto, args.fecha, { ...comun }, fila.folios?.copiaCobraHasta ?? null, avisos));
  }

  // 5.2 · legitimación de firmas; 6.2 · diligencias; 6.3 · salidas.
  if (h.firmas) conceptos.push({ ...comun, apartado: '5.2', concepto: 'Legitimación de firmas', unidades: h.firmas });
  if (h.diligencias) conceptos.push({ ...comun, apartado: '6.2.b', concepto: 'Diligencias', unidades: h.diligencias });
  for (const s of h.salidas ?? []) {
    conceptos.push({ ...comun, apartado: s.fuera ? '6.3.b' : '6.3.a', concepto: s.concepto ?? (s.fuera ? 'Salida fuera del término o fuera de horario' : 'Salida de la notaría'), unidades: s.horas });
  }

  // Conmutadores de ámbito por apartado o globales (folio electrónico…).
  conceptos = aplicarConmutadoresDeAmbito(cat, conceptos, politica, conmutadores, avisos);

  const especiales: EspecialAplicado[] = especial ? [{ id: especial, grupo, hechos: h.hechosEspecial }] : [];
  for (const c of conceptos) if (c.regimen === regimen && !c.noCobrar && !hay(c.escala ?? c.apartado))
    avisos.push(`${c.concepto}: el apartado ${c.escala ?? c.apartado} no está en el catálogo.`);
  return { fila, conceptos, especiales, conmutadores, avisos };
}

/** Las líneas de una copia (4.1/4.2, con los dobles y la custodia del 4.3, o sin derechos por el 4.4). */
export function conceptosDeCopia(
  cat: CatalogoArancel,
  cp: Copia,
  fecha: string,
  comun: Partial<ConceptoMinuta> = {},
  cobraHasta: number | null = null,
  avisos: string[] = [],
): ConceptoMinuta[] {
  const apartado = cp.tipo === 'autorizada' ? '4.1' : '4.2';
  const nombre = cp.concepto ?? (cp.tipo === 'autorizada' ? 'Copia autorizada' : 'Copia simple');
  if (cp.administracion) return [{ ...comun, apartado: '4.4', concepto: `${nombre} (a instancia de la Administración)`, unidades: cp.folios } as ConceptoMinuta];
  const folios = cobraHasta != null ? Math.min(Math.ceil(cp.folios), cobraHasta) : cp.folios;
  const lineas: ConceptoMinuta[] = [];
  const linea: ConceptoMinuta = { ...comun, apartado, concepto: nombre, unidades: folios, veces: cp.veces ?? null } as ConceptoMinuta;
  if (cp.archivo && cp.fechaDocumento) {
    const version = cifrasVigentes(cat, 'NOTARIOS', fecha);
    const a43 = version?.apartados['4.3'];
    if (!a43) avisos.push(`${nombre}: copia de archivo y el 4.3 no está en el catálogo; no se han aplicado dobles ni custodia.`);
    else if (a43.masDeAnyos == null) avisos.push(`${nombre}: el 4.3 del catálogo no dice desde qué antigüedad se aplica; no se han aplicado dobles ni custodia.`);
    else if (masDeAnyos(cp.fechaDocumento, fecha, a43.masDeAnyos)) {
      {
        linea.factor = a43.factorDerechos ?? null;
        linea.concepto = `${nombre} (derechos dobles, más de ${a43.masDeAnyos} años)`;
        lineas.push(linea);
        lineas.push({ ...comun, apartado: '4.3', concepto: 'Custodia (por año o fracción de antigüedad)', unidades: anyosOFraccion(cp.fechaDocumento, fecha), veces: cp.veces ?? null } as ConceptoMinuta);
        return lineas;
      }
    }
  }
  lineas.push(linea);
  return lineas;
}

/** Aplica los conmutadores cuyo ámbito es un apartado (y su variante) o global, a conceptos ya hechos. */
export function aplicarConmutadoresDeAmbito(
  cat: CatalogoArancel,
  conceptos: ConceptoMinuta[],
  politica: Politica | undefined,
  registro: { id: string; opcion: string; porDefecto: boolean }[] = [],
  avisos: string[] = [],
): ConceptoMinuta[] {
  let salida = conceptos;
  for (const c of cat.conmutadores) {
    if (!c.ambito.apartado && !c.ambito.global) continue;
    const afecta = (x: ConceptoMinuta) =>
      !(x.conmutadores ?? []).some((m) => m.id === c.id) &&
      (c.ambito.global || (x.apartado === c.ambito.apartado && (c.ambito.variante ?? null) === (x.variante ?? null)));
    if (!salida.some(afecta)) continue;
    const o = opcionDe(c, politica);
    const marca = { id: c.id, opcion: o.codigo, porDefecto: o.porDefecto };
    if (!registro.some((r) => r.id === c.id)) {
      registro.push(marca);
      if (o.aviso) avisos.push(`${c.pregunta} → ${o.etiqueta}: ${o.aviso}`);
    }
    if (c.provisional) avisos.push(`Conmutador «${c.pregunta}»: valor por defecto provisional (${c.preguntaPendiente ?? 'pendiente'}).`);
    salida = salida.map((x) => (afecta(x) ? aplicarEfecto(x, o.efecto, marca) : x));
  }
  return salida;
}
