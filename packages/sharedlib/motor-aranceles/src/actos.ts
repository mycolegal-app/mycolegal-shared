/**
 * De un acto y sus hechos a los conceptos que hay que minutar, con el criterio del catálogo (`FilaActo`) y las opciones
 * de la notaría (`Politica`). Los hechos los pone la app o MycoBot; el criterio y las cifras, el catálogo.
 */
import type { CatalogoArancel, ConceptoFila, Conmutador, Efecto, FilaActo } from './catalogo';
import { cifrasVigentes, filaDelActo } from './catalogo';
import type { ConceptoMinuta, EspecialAplicado } from './minuta';
import { anyosOFraccion, masDeAnyos } from './fechas';
import { conceptosDePoliza, CONMUTADOR_DESDOBLADAS, type CriterioDesdoblada, type HechosPoliza } from './polizas';
import { evaluar, describir, type ValorHecho } from './condiciones';
import type { Condicion, DefHecho, ReglaFila } from './catalogo';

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
  /**
   * Copia autorizada electrónica (con CSV): se cobra igual por el número 4, pero lleva el timbre del folio electrónico y
   * su gestión en lugar del papel timbrado y el sello de seguridad (`costesDelDocumento`). Es la que va con la ficha a la
   * Agencia Tributaria de Andalucía desde el 1-1-2027 y en Castilla-La Mancha.
   */
  electronica?: boolean;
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
  /**
   * De los `foliosMatriz`, los que el usuario imputa a la financiación que va en la misma matriz (subrogación o novación
   * con la compraventa). Tienen su propia franquicia (Ley 8/2012: los 50 primeros, `FoliosFila.financiacionGratisHasta`)
   * y el número 7 del acto se cuenta sólo sobre el resto, desde su 5.º folio. Sumarlos todos y cobrar desde el 5.º no
   * vale (respuesta de Javier al Manual, 27-dic-2026). Sólo en el acto que lleva los `foliosMatriz`.
   */
  foliosImputadosFinanciacion?: number | null;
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
  /**
   * Lo que el circuito de la notaría genera después de la firma (`flows.postFirma`, Notaría): diligencias, cada una por el
   * 6.2 (3,005061 €), y testimonios de justificantes con CSV incorporados, cada uno por el 5.4 (3,005061 € el primer folio y
   * 0,601012 € los siguientes; RSN 3-1-2023). Son de la escritura, no del acto: la app los da sólo en el primer acto.
   * Sus folios cuentan además para el número 7 y el timbre por `foliosMatriz` (los pone el oficial).
   */
  diligenciasPostFirma?: number | null;
  testimoniosPostFirma?: number | null;
  /** Folios de todos los testimonios post-firma juntos (si no se sabe, uno por testimonio). */
  foliosTestimoniosPostFirma?: number | null;
  /** Arancel especial que se da en este caso (moratoria, VPO…), y sus hechos (garaje, trastero…). */
  especial?: string | null;
  hechosEspecial?: Record<string, unknown>;
  /** Exceso pactado sobre la base libre del número 2. */
  importePactado?: number | null;
  /** Póliza intervenida (fila de régimen POLIZAS). */
  poliza?: HechosPoliza | null;
  /** Circunstancias del caso por nombre del hecho del catálogo: { esVivienda: true, m2Utiles: 85, adjudicaciones: [..] }. */
  valores?: Record<string, ValorHecho>;
}

/** Qué ha pasado con cada regla condicional de la fila, para la traza y el simulador. */
export interface ReglaEvaluada {
  descripcion: string;
  condicion: string;
  fundamento: string;
  resultado: 'APLICADA' | 'NO_APLICA' | 'FALTA_DATO';
  faltan: string[];
}

export interface ExpansionActo {
  fila: FilaActo | null;
  /** Hechos que faltan para decidir alguna regla o algún concepto con condición (nombres del catálogo). */
  faltan: string[];
  /** Las reglas condicionales de la fila y su resultado. */
  reglas: ReglaEvaluada[];
  conceptos: ConceptoMinuta[];
  especiales: EspecialAplicado[];
  conmutadores: { id: string; opcion: string; porDefecto: boolean }[];
  /** Folios que las reglas aplicadas añaden a la matriz (acuse unido…); ya van en el número 7 y los suma `calcularMinuta` a los suplidos por folio. */
  foliosAnadidos: number;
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

/** El código de la opción que rige en un conmutador (para las condiciones de las reglas). */
function opcionDeId(cat: CatalogoArancel, id: string, politica?: Politica): string | null {
  const c = cat.conmutadores.find((x) => x.id === id);
  return c ? opcionDe(c, politica).codigo : null;
}

function aplicarEfecto(c: ConceptoMinuta, e: Efecto, marca: Marca | null, regla?: string): ConceptoMinuta {
  const r: ConceptoMinuta = { ...c };
  if (marca) r.conmutadores = [...(c.conmutadores ?? []), marca];
  if (regla) r.reglas = [...(c.reglas ?? []), regla];
  if (e.noCobrar) r.noCobrar = true;
  if (e.apartado) r.apartado = e.apartado;
  if (e.reduccionPct != null) r.reduccionPct = e.reduccionPct;
  if (e.basePct != null) r.basePct = e.basePct;
  if (e.escala) r.escala = e.escala;
  if (e.sinRebaja) r.sinRebaja = true;
  if (e.reduccionAdicionalPct) {
    // Sobre lo que quede: (1 − r)(1 − a). 25 % y otro 25 % = 43,75 %.
    const base = r.reduccionPct ?? 0;
    r.reduccionPct = Math.round((100 - ((100 - base) * (100 - e.reduccionAdicionalPct)) / 100) * 1e6) / 1e6;
  }
  return r;
}

/** Valor de un hecho del caso: circunstancias, bases o cantidades. */
function valorDe(h: Hechos, nombre: string): ValorHecho {
  return h.valores?.[nombre] ?? h.bases?.[nombre] ?? h.cantidades?.[nombre] ?? null;
}

function preguntas(defs: Map<string, DefHecho>, nombres: Iterable<string>): string {
  return [...nombres].map((n) => `«${defs.get(n)?.pregunta ?? n}»`).join(', ');
}

function conceptoDeFila(
  cf: ConceptoFila,
  f: FilaActo,
  h: Hechos,
  grupo: string | undefined,
  avisos: string[],
  defs: Map<string, DefHecho> = new Map(),
  faltanTodos: Set<string> = new Set(),
): ConceptoMinuta[] {
  if (cf.si) {
    const faltan = new Set<string>();
    const v = evaluar(cf.si, (n) => valorDe(h, n), faltan);
    if (v === false) return [];
    if (v === null) {
      faltan.forEach((x) => faltanTodos.add(x));
      avisos.push(`${f.id}: falta saber ${preguntas(defs, faltan)}; sin ese dato no se incluye «${cf.concepto}».`);
      return [];
    }
  }
  if (cf.opcional) {
    // Base 0 es «no hay»: un aumento de responsabilidad de 0 € no es una ampliación que cobrar por el mínimo.
    const faltaBase = !!cf.base && (h.bases?.[cf.base] == null || h.bases[cf.base] === 0);
    const faltaVeces = typeof cf.veces === 'string' && h.cantidades?.[cf.veces] == null;
    const faltaLista = !!cf.porCada && !Array.isArray(valorDe(h, cf.porCada));
    if (faltaBase || faltaVeces || faltaLista) return [];
  }
  let n: number | null = null;
  if (typeof cf.veces === 'number') n = cf.veces;
  else if (typeof cf.veces === 'string') {
    const v = h.cantidades?.[cf.veces] ?? valorDe(h, cf.veces);
    if (typeof v !== 'number') avisos.push(`${f.id}: falta el hecho «${cf.veces}» (veces de «${cf.concepto}»); se toma 1.`);
    else n = v;
  }
  const uno = (base: number | null, sufijo = ''): ConceptoMinuta => ({
    apartado: cf.apartado,
    concepto: `${cf.concepto}${sufijo}`,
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
  });
  if (cf.porCada) {
    const lista = valorDe(h, cf.porCada);
    if (!Array.isArray(lista) || !lista.length) {
      avisos.push(`${f.id}: falta ${preguntas(defs, [cf.porCada])} (una base por cada uno en «${cf.concepto}»).`);
      return [uno(null)];
    }
    return lista.map((b, i) => uno(b, lista.length > 1 ? ` (${i + 1} de ${lista.length})` : ''));
  }
  let base: number | null = null;
  if (cf.base) {
    const v = h.bases?.[cf.base] ?? valorDe(h, cf.base);
    if (typeof v !== 'number') avisos.push(`${f.id}: falta el hecho «${cf.base}» (base de «${cf.concepto}»).`);
    else base = v;
  }
  return [uno(base)];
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
    return { fila: null, faltan: [], reglas: [], conceptos: [], especiales: [], conmutadores, foliosAnadidos: 0, avisos: [`El acto ${args.codigo} no tiene criterio de minutación en el catálogo.`] };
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

  const defs = new Map((cat.hechos ?? []).map((d) => [d.nombre, d]));
  const reglasEvaluadas: ReglaEvaluada[] = [];
  const faltanTodos = new Set<string>();
  let folios = fila.folios ?? null;
  let foliosAnadidos = 0;
  let sinSuplidos = !!fila.sinSuplidos;
  let papelAparte: boolean | null = null;

  // Reglas condicionales de la fila (hechos del caso): pueden cambiar los conceptos o el especial. Van antes que los
  // conmutadores, para que una opción de la notaría (LCCI sin el 25 %…) prevalezca sobre la regla general.
  const aplicables: { r: ReglaFila; desc: string }[] = [];
  for (const r of fila.reglas ?? []) {
    const faltan = new Set<string>();
    const v = evaluar(r.si, (n) => (n.startsWith('conmutador:') ? opcionDeId(cat, n.slice(11), politica) : valorDe(h, n)), faltan);
    const condicion = describir(r.si, defs);
    reglasEvaluadas.push({
      descripcion: r.descripcion,
      condicion,
      fundamento: r.fundamento,
      resultado: v === true ? 'APLICADA' : v === false ? 'NO_APLICA' : 'FALTA_DATO',
      faltan: [...faltan],
    });
    if (v === null) {
      faltan.forEach((x) => faltanTodos.add(x));
      avisos.push(`${fila.id}: falta saber ${preguntas(defs, faltan)}; sin ese dato no se aplica «${r.descripcion}».`);
    }
    if (v !== true) continue;
    if (r.provisional) avisos.push(`Regla «${r.descripcion}» provisional (${r.pregunta ?? 'pendiente de confirmar'}).`);
    if (r.efecto.conceptos?.length) principales = r.efecto.conceptos;
    if (r.efecto.especial) especial = r.efecto.especial;
    if (r.efecto.folios !== undefined) folios = r.efecto.folios ?? {};
    if (r.efecto.foliosAnadidos) foliosAnadidos += r.efecto.foliosAnadidos;
    if (r.efecto.sinSuplidos != null) sinSuplidos = r.efecto.sinSuplidos;
    if (r.efecto.copiasPapelAparte != null) papelAparte = r.efecto.copiasPapelAparte;
    aplicables.push({ r, desc: r.descripcion });
  }

  let conceptos: ConceptoMinuta[] = [];
  principales.forEach((cf, ix) => {
    for (let c of conceptoDeFila(cf, fila, h, grupo, avisos, defs, faltanTodos)) {
      for (const { r, desc } of aplicables) {
        if (r.conceptos && !r.conceptos.includes(ix)) continue;
        const { conceptos: _c, especial: _e, folios: _f, foliosAnadidos: _a, sinSuplidos: _s, copiasPapelAparte: _p, ...resto } = r.efecto;
        if (Object.keys(resto).length) c = aplicarEfecto(c, resto, null, desc);
        else c = { ...c, reglas: [...(c.reglas ?? []), desc] };
      }
      for (const { e, marca } of efectosConceptos) c = aplicarEfecto(c, e, marca);
      conceptos.push(c);
    }
  });
  if ((fila.regimen ?? 'NOTARIOS') === 'POLIZAS') {
    if (!h.poliza) avisos.push(`${fila.id}: es una póliza y faltan sus hechos (importe, plazo, partes).`);
    else {
      const cd = cat.conmutadores.find((x) => x.id === CONMUTADOR_DESDOBLADAS);
      const desdoblada: CriterioDesdoblada = cd && opcionDe(cd, politica).codigo === 'TS' ? 'TS' : 'DG';
      conceptos = conceptosDePoliza(cat, conceptos, h.poliza, args.fecha, conceptos[0]?.escala ?? null, avisos, { desdoblada, faltan: faltanTodos });
    }
  }
  (fila.adicionales ?? []).forEach((cf, ix) => {
    for (let c of conceptoDeFila(cf, fila, h, grupo, avisos, defs, faltanTodos)) {
      for (const { r, desc } of aplicables) {
        if (!r.adicionales?.includes(ix)) continue;
        const { conceptos: _c, especial: _e, folios: _f, foliosAnadidos: _a, sinSuplidos: _s, copiasPapelAparte: _p, ...resto } = r.efecto;
        c = aplicarEfecto(c, resto, null, desc);
      }
      conceptos.push(c);
    }
  });

  const version = cifrasVigentes(cat, fila.regimen ?? 'NOTARIOS', args.fecha);
  const hay = (ap: string) => !!version?.apartados[ap];
  const regimen = fila.regimen ?? 'NOTARIOS';
  const comun = { regimen, grupo, fila: fila.id } as const;

  // 1.2 · poderdantes y apoderados en exceso.
  if (h.poderdantes != null) conceptos.push({ ...comun, apartado: '1.2.a', concepto: 'Poderdantes en exceso', unidades: h.poderdantes });
  if (h.apoderados != null) conceptos.push({ ...comun, apartado: '1.2.b', concepto: 'Apoderados en exceso', unidades: h.apoderados });

  // 7 · folios de matriz: caras escritas desde el folio siguiente a la franquicia.
  if (h.foliosMatriz != null) {
    const franquicia = folios?.matrizGratisHasta === undefined ? 4 : folios.matrizGratisHasta;
    // Los folios que el acto añade (acuse unido) cuentan como de la matriz; la línea los lleva para los suplidos por folio.
    const anadidos = foliosAnadidos ? { foliosAnadidos } : {};
    let total = h.foliosMatriz + foliosAnadidos;
    // Folios imputados a la financiación de la misma matriz: su propia línea del 7, con su franquicia (Ley 8/2012).
    const imputados = Math.max(0, h.foliosImputadosFinanciacion ?? 0);
    if (imputados > 0) {
      const deFinanciacion = Math.min(imputados, total);
      if (imputados > total) avisos.push(`${fila.id}: los folios imputados a la financiación (${imputados}) pasan de los de la matriz (${total}); se imputan ${total}.`);
      total -= deFinanciacion;
      const gratis = folios?.financiacionGratisHasta === undefined ? 50 : folios.financiacionGratisHasta;
      const carasF = gratis === null ? Math.ceil(deFinanciacion) * 2 : Math.max(0, (Math.ceil(deFinanciacion) - gratis) * 2);
      conceptos.push({
        ...comun,
        apartado: '7',
        concepto: `Folios de matriz imputados a la financiación (${deFinanciacion}${gratis ? `; sin derechos hasta el ${gratis}.º` : ''})`,
        unidades: carasF,
        imputadoFinanciacion: true,
        ...(carasF ? {} : { noCobrar: true }),
        fundamento: 'Ley 8/2012: los folios de la subrogación o novación no devengan el número 7 hasta el 50.º; la compraventa sólo por los suyos, desde el 5.º',
      });
    }
    if (franquicia === null) {
      conceptos.push({ ...comun, apartado: '7', concepto: 'Folios de matriz', unidades: 0, noCobrar: true, fundamento: fila.fundamento, ...anadidos });
    } else {
      const caras = Math.max(0, (Math.ceil(total) - franquicia) * 2 - (h.carasEnBlanco ?? 0));
      const mas = foliosAnadidos ? ` (con ${foliosAnadidos} folio${foliosAnadidos > 1 ? 's' : ''} añadido${foliosAnadidos > 1 ? 's' : ''} por el acto)` : '';
      conceptos.push({
        ...comun,
        apartado: '7',
        concepto: `Folios de matriz (desde el ${franquicia + 1}.º, por cara escrita)${mas}`,
        unidades: caras,
        // Para que `calcularMinuta` descuente los folios que otro acto del documento imputa a la financiación.
        folios7: { total, franquicia, enBlanco: h.carasEnBlanco ?? 0 },
        ...anadidos,
      });
    }
  } else if (foliosAnadidos) {
    avisos.push(`${fila.id}: el acto añade ${foliosAnadidos} folio(s) a la matriz, pero faltan los folios de la matriz; no se han sumado.`);
  }
  // El acto de financiación (subrogación, novación) que va en la matriz de otro acto: los folios que se le imputan
  // los pregunta su fila (`hechosDeLaFila`) y llegan en `cantidades`. Su línea del 7 con la franquicia de la Ley 8/2012;
  // `calcularMinuta` los descuenta del 7 del acto que lleva los folios de la matriz (mismo `grupo`).
  if (fila.financiacion && h.foliosMatriz == null) {
    const n = Math.max(0, h.foliosImputadosFinanciacion ?? h.cantidades?.[HECHO_FOLIOS_FINANCIACION] ?? h.bases?.[HECHO_FOLIOS_FINANCIACION] ?? 0);
    if (n > 0) {
      const gratis = folios?.financiacionGratisHasta === undefined ? 50 : folios.financiacionGratisHasta;
      const carasF = gratis === null ? Math.ceil(n) * 2 : Math.max(0, (Math.ceil(n) - gratis) * 2);
      conceptos.push({
        ...comun,
        apartado: '7',
        concepto: `Folios de matriz imputados a la financiación (${n}${gratis ? `; sin derechos hasta el ${gratis}.º` : ''})`,
        unidades: carasF,
        imputadoFinanciacion: true,
        foliosImputados: n,
        ...(carasF ? {} : { noCobrar: true }),
        fundamento: 'Ley 8/2012: los folios de la subrogación o novación no devengan el número 7 hasta el 50.º; la compraventa sólo por los suyos, desde el 5.º',
      });
    }
  }
  if (h.carasElectronicas) {
    conceptos.push({ ...comun, apartado: '7', concepto: 'Caras del protocolo electrónico', unidades: h.carasElectronicas, variante: 'electronico' });
  }

  // 4 · copias. Si el especial dice qué copias incluye, las que pasen de ahí se cobran aparte (`cobraAparte`).
  let absorbidas = folios?.copiasAbsorbidas ?? 0;
  const defEspecial = especial ? cat.especiales.find((e) => e.id === especial) : undefined;
  const incluidas = defEspecial?.copiasIncluidas ?? null;
  const quedan = { autorizada: incluidas?.autorizadas ?? 0, simple: incluidas?.simples ?? 0 };
  const papel = papelAparte ?? !!defEspecial?.copiasPapelAparte;
  const deCopia = (cp: Copia): ConceptoMinuta[] => {
    const lineas = (x: Copia) => conceptosDeCopia(cat, x, args.fecha, { ...comun }, folios?.copiaCobraHasta ?? null, avisos);
    // Copia autorizada en papel con un especial que la deja aparte (CIRCE): se cobra por el 4.1; la electrónica, absorbida.
    if (defEspecial && papel && cp.tipo === 'autorizada' && !cp.electronica)
      return lineas(cp).map((c) => ({ ...c, concepto: `${c.concepto} (en papel: aparte de «${defEspecial.nombre}»)`, cobraAparte: true }));
    if (!incluidas) return lineas(cp);
    const n = cp.veces ?? 1;
    const k = Math.min(n, quedan[cp.tipo]);
    quedan[cp.tipo] -= k;
    const fuera = n - k;
    return [
      ...(k ? lineas({ ...cp, veces: k }) : []),
      ...(fuera ? lineas({ ...cp, veces: fuera }).map((c) => ({ ...c, concepto: `${c.concepto} (no incluida en «${defEspecial!.nombre}»)`, cobraAparte: true })) : []),
    ];
  };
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
    conceptos.push(...deCopia(resto));
  }

  // 5.2 · legitimación de firmas; 6.2 · diligencias; 6.3 · salidas.
  if (h.firmas) conceptos.push({ ...comun, apartado: '5.2', concepto: 'Legitimación de firmas', unidades: h.firmas });
  if (h.diligencias) conceptos.push({ ...comun, apartado: '6.2.b', concepto: 'Diligencias', unidades: h.diligencias });
  // Post-firma (circuito de la notaría): diligencias por el 6.2 y testimonios de justificantes por el 5.4.
  if (h.diligenciasPostFirma) {
    conceptos.push({ ...comun, apartado: '6.2.b', concepto: 'Diligencias posteriores a la firma', unidades: h.diligenciasPostFirma });
  }
  if (h.testimoniosPostFirma) {
    const n = h.testimoniosPostFirma;
    const folios = Math.max(n, Math.ceil(h.foliosTestimoniosPostFirma ?? n));
    const porTestimonio = Math.floor(folios / n);
    const conUnoMas = folios - porTestimonio * n;
    if (n - conUnoMas > 0) conceptos.push({ ...comun, apartado: '5.4', concepto: 'Testimonios de justificantes posteriores a la firma', unidades: porTestimonio, veces: n - conUnoMas } as ConceptoMinuta);
    if (conUnoMas > 0) conceptos.push({ ...comun, apartado: '5.4', concepto: 'Testimonios de justificantes posteriores a la firma', unidades: porTestimonio + 1, veces: conUnoMas } as ConceptoMinuta);
  }
  for (const s of h.salidas ?? []) {
    conceptos.push({ ...comun, apartado: s.fuera ? '6.3.b' : '6.3.a', concepto: s.concepto ?? (s.fuera ? 'Salida fuera del término o fuera de horario' : 'Salida de la notaría'), unidades: s.horas });
  }

  // Conmutadores de ámbito por apartado o globales (folio electrónico…).
  conceptos = aplicarConmutadoresDeAmbito(cat, conceptos, politica, conmutadores, avisos);
  // Lo que deciden la fila y sus reglas sobre los suplidos de todo documento viaja en cada concepto (`calcularMinuta`).
  conceptos = conceptos.map((c) => (c.fila === fila.id ? { ...c, sinSuplidos } : c));

  // Los suplementos del especial (garaje, trastero…) leen sus hechos de `hechosEspecial` o, si no, de los del caso.
  const especiales: EspecialAplicado[] = especial ? [{ id: especial, grupo, hechos: { ...(h.valores ?? {}), ...(h.hechosEspecial ?? {}) } }] : [];
  for (const c of conceptos) if (c.regimen === regimen && !c.noCobrar && !hay(c.escala ?? c.apartado))
    avisos.push(`${c.concepto}: el apartado ${c.escala ?? c.apartado} no está en el catálogo.`);
  return { fila, faltan: [...faltanTodos], reglas: reglasEvaluadas, conceptos, especiales, conmutadores, foliosAnadidos, avisos };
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
  const nombre = cp.concepto ?? (cp.tipo === 'autorizada' ? (cp.electronica ? 'Copia autorizada electrónica' : 'Copia autorizada') : 'Copia simple');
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

/** Los hechos que pide una fila (bases, veces, listas y los de sus condiciones), para preguntarlos. */
/** Hecho que pregunta el acto de financiación (`FilaActo.financiacion`): folios de la matriz que son suyos. */
export const HECHO_FOLIOS_FINANCIACION = 'foliosImputadosFinanciacion';

export function hechosDeLaFila(cat: CatalogoArancel, fila: FilaActo): DefHecho[] {
  const nombres = new Set<string>();
  const deCond = (c: Condicion | null | undefined): void => {
    if (!c) return;
    if ('todas' in c) c.todas.forEach(deCond);
    else if ('alguna' in c) c.alguna.forEach(deCond);
    else if ('no' in c) deCond(c.no);
    else if ('conmutador' in c) return;
    else nombres.add(c.hecho);
  };
  for (const c of [...fila.conceptos, ...(fila.adicionales ?? [])]) {
    if (c.base) nombres.add(c.base);
    if (typeof c.veces === 'string') nombres.add(c.veces);
    if (c.porCada) nombres.add(c.porCada);
    deCond(c.si);
  }
  for (const r of fila.reglas ?? []) deCond(r.si);
  // El acto de financiación pregunta cuántos folios de la matriz son suyos (Ley 8/2012).
  if (fila.financiacion) nombres.add(HECHO_FOLIOS_FINANCIACION);
  const defs = new Map((cat.hechos ?? []).map((d) => [d.nombre, d]));
  return [...nombres].map((n) => defs.get(n) ?? { nombre: n, tipo: 'IMPORTE' as const, descripcion: n });
}
