/**
 * La minuta: conceptos del Arancel (bloque 1), suplidos (bloque 2) y costes y extraarancelarios (bloque 3), con el
 * descuento, el impuesto indirecto y la retención. Cada línea lleva su traza: versión del catálogo, cifras, apartado,
 * fila del acto, especial y conmutador.
 *
 * Orden en un concepto del Arancel (el del núcleo del Revisor, que ya validó Javier):
 *   regla → parte de la base (basePct) → reducción → rebaja del 5 % sobre lo que queda → × partes → mínimo y máximo
 *   → × veces → descuento → mínimo tras el descuento.
 * Todo a seis decimales; al céntimo, sólo la suma de cada bloque.
 */
import type { CatalogoArancel, Coste, Especial, Regimen, RegionFiscal, VersionCifras } from './catalogo';
import { cifrasVigentes } from './catalogo';
import { aplicarRegla } from './reglas';
import { type Micro, micro, pct, veces, por, alCentimo, suma, euros, formatoEur, max, min } from './importe';

/** Un concepto que hay que minutar. Lo da `conceptosDelActo` o la app directamente. */
export interface ConceptoMinuta {
  apartado: string;
  concepto: string;
  regimen?: Regimen;
  /** Acto o documento al que pertenece: los especiales «por todos los conceptos» sólo absorben los de su grupo. */
  grupo?: string;
  base?: number | null;
  unidades?: number | null;
  /** Veces que se repite el concepto (documentos iguales, otorgantes…). */
  veces?: number | null;
  /** Partes contratantes, si el apartado se cobra por parte. */
  partes?: number | null;
  basePct?: number | null;
  reduccionPct?: number | null;
  minimo?: number | null;
  minimoTrasDescuento?: boolean | null;
  maximo?: number | null;
  /** Multiplicador decimal (4.3: derechos dobles; desdoblada: la parte de un lado). */
  factor?: number | null;
  /** Restar un importe tras la escala (póliza desdoblada impuesta: el total menos lo del otro notario). */
  restar?: number | null;
  /** Calcular con la regla de otro apartado (conmutador de escala). */
  escala?: string | null;
  importePactado?: number | null;
  /** Variante del concepto para los conmutadores (folio «electronico»). */
  variante?: string | null;
  noCobrar?: boolean | null;
  /** La fila del acto (o una regla suya) dice que el documento no lleva los suplidos de todo documento. */
  sinSuplidos?: boolean | null;
  /** Copia que pasa de las que el especial incluye (`copiasIncluidas`): su «por todos los conceptos» no la absorbe. */
  cobraAparte?: boolean | null;
  /** Línea del número 7: folios que el acto añade a la matriz (acuse unido); `calcularMinuta` los suma a los suplidos por folio. */
  foliosAnadidos?: number | null;
  /** Línea del número 7 con los folios imputados a la financiación de la misma matriz (`Hechos.foliosImputadosFinanciacion`). */
  imputadoFinanciacion?: boolean | null;
  /** En esa línea, cuando la da el acto de financiación: los folios imputados (los descuenta del 7 del otro acto). */
  foliosImputados?: number | null;
  /** Línea del número 7 del acto que lleva los folios de la matriz: lo necesario para recontar sus caras. */
  folios7?: { total: number; franquicia: number; enBlanco: number } | null;
  /** Sin la rebaja de la versión aunque el apartado la lleve (conmutador de la notaría). */
  sinRebaja?: boolean | null;
  /** Origen, para la traza. */
  fila?: string | null;
  especial?: string | null;
  /** Conmutadores que han decidido algo de este concepto. */
  conmutadores?: { id: string; opcion: string; porDefecto: boolean }[] | null;
  /** Reglas condicionales de la fila aplicadas a este concepto (por los hechos del caso). */
  reglas?: string[] | null;
  fundamento?: string | null;
}

/** Un suplido o coste: del catálogo (`codigo`) o libre. */
export interface CosteMinuta {
  codigo?: string;
  nombre?: string;
  /** Importe por unidad. Si el coste del catálogo lo trae, no hace falta; si viene, manda el de aquí (precio del despacho). */
  importe?: number | null;
  unidades?: number | null;
  bloque?: 2 | 3;
  iva?: boolean;
  retencion?: boolean;
}

export interface EspecialAplicado {
  id: string;
  grupo?: string;
  /** Hechos que activan los suplementos («garaje»: 1). */
  hechos?: Record<string, unknown>;
}

export interface EncargoMinuta {
  /** Fecha del documento («AAAA-MM-DD»): elige la versión de las cifras. */
  fecha: string;
  conceptos: ConceptoMinuta[];
  costes?: CosteMinuta[];
  especiales?: EspecialAplicado[];
  /** Descuento en %, sobre los conceptos que lo admiten. Se corta al máximo legal de cada régimen. */
  descuentoPct?: number | null;
  /**
   * A qué conceptos del Arancel se aplica el descuento (política de la notaría, Javier Nº 125): TODOS (por defecto),
   * SOLO_N2 (sólo el número 2) o NINGUNO. Nunca a suplidos ni costes.
   */
  descuentoAmbito?: 'TODOS' | 'SOLO_N2' | 'NINGUNO' | null;
  regionFiscal?: RegionFiscal;
  /** El cliente está obligado a retener (empresa o profesional). */
  retiene?: boolean;
  /** Retención distinta de la del catálogo (inicio de actividad: 7 %). */
  retencionPct?: number | null;
  /** Sin impuesto indirecto (operación exenta o no sujeta). */
  sinImpuesto?: boolean;
  /**
   * El documento se redactó y no llegó a autorizarse por desistimiento (Arancel, Anexo II, norma general 7.ª). Lo da
   * `desistimientoDe(cat, politica)` con el criterio de la notaría; sin él (o `null`), la minuta es la del documento
   * autorizado. Las líneas de los apartados indicados y los especiales de importe fijo se cobran al `pct`; el resto del
   * Arancel no se cobra. Los costes los pone la app: sólo los gastos ya anticipados (`costesDelDocumento` no supone
   * ninguno si se le pasa `desistimiento: true`).
   */
  desistimiento?: Desistimiento | null;
}

/** El criterio de desistimiento que rige para una minuta (de `desistimientoDe`). */
export interface Desistimiento {
  pct: number;
  /** Prefijos de apartado que se cobran al `pct` («1» = todo el número 1). */
  apartados: string[];
  /** El conmutador y la opción que lo deciden (sin conmutador en el catálogo, `null`: se aplica la norma, números 1 y 2). */
  conmutador?: { id: string; opcion: string; porDefecto: boolean; etiqueta: string; aviso: string | null } | null;
}

/** Desistimiento por defecto si el catálogo no trae el conmutador: la mitad de los derechos de la matriz (números 1 y 2). */
export const DESISTIMIENTO_NORMA: Desistimiento = { pct: 50, apartados: ['1', '2'], conmutador: null };

/** El criterio de desistimiento de la notaría: el conmutador de ámbito documento con el efecto `desistimiento`. */
export function desistimientoDe(cat: CatalogoArancel, politica?: { conmutadores?: Record<string, string> }): Desistimiento {
  const cm = cat.conmutadores.find((c) => c.ambito.documento && c.opciones.some((o) => o.efecto?.desistimiento));
  if (!cm) return { ...DESISTIMIENTO_NORMA, apartados: [...DESISTIMIENTO_NORMA.apartados] };
  const elegida = politica?.conmutadores?.[cm.id];
  const valida = elegida != null ? cm.opciones.find((o) => o.codigo === elegida) : undefined;
  const o = valida ?? cm.opciones.find((x) => x.codigo === cm.porDefecto)!;
  const d = o.efecto?.desistimiento ?? DESISTIMIENTO_NORMA;
  return { pct: d.pct, apartados: [...d.apartados], conmutador: { id: cm.id, opcion: o.codigo, porDefecto: !valida, etiqueta: o.etiqueta, aviso: o.aviso ?? null } };
}

/**
 * Un paso del cálculo de una línea, como dato: lo que el simulador pinta en cascada. `importe` es lo que vale la línea
 * después del paso (a seis decimales); `detalle`, el desglose de la regla (tramos de la escala, unidades…).
 */
export interface PasoCalculo {
  tipo:
    | 'regla'
    | 'basePct'
    | 'reduccion'
    | 'rebaja'
    | 'factor'
    | 'partes'
    | 'restar'
    | 'minimo'
    | 'maximo'
    | 'veces'
    | 'especial'
    | 'incluido'
    | 'ajuste'
    | 'descuento'
    | 'desistimiento'
    | 'noCobrar';
  texto: string;
  importe: number;
  detalle?: string[];
}

export interface LineaArancel {
  apartado: string;
  concepto: string;
  regimen: Regimen;
  grupo?: string;
  /** Antes del descuento, a seis decimales. */
  importeBruto: number;
  descuento: number;
  /** Lo que se cobra, a seis decimales. */
  importe: number;
  desglose: string[];
  /** Los pasos del cálculo como datos (el desglose, en texto, es su resumen). */
  pasos: PasoCalculo[];
  fundamento: string;
  traza: {
    cifras: string | null;
    fila?: string | null;
    especial?: string | null;
    conmutadores: { id: string; opcion: string; porDefecto: boolean }[];
    reglas: string[];
  };
  calculado: boolean;
}

export interface LineaCoste {
  codigo?: string;
  nombre: string;
  bloque: 2 | 3;
  importe: number;
  iva: boolean;
  retencion: boolean;
  fundamento?: string;
  /** Suplido de todo documento que este documento no lleva (acta sin derechos, error de la notaría): va a 0. */
  noCobrar?: boolean;
}

export interface Minuta {
  fecha: string;
  catalogoVersion: string | null;
  cifras: { regimen: Regimen; id: string }[];
  lineas: LineaArancel[];
  costes: LineaCoste[];
  bloques: { arancel: number; suplidos: number; costes: number };
  descuentoPct: number;
  /** Total del bloque 1 sin descuento (extremo alto de la horquilla). */
  arancelSinDescuento: number;
  baseImponible: number;
  impuesto: { nombre: 'IVA' | 'IGIC' | 'IPSI'; pct: number; importe: number } | null;
  retencion: { pct: number; base: number; importe: number } | null;
  total: number;
  /** Algún concepto no se ha podido calcular (falta un dato o una cifra en el catálogo). */
  completa: boolean;
  avisos: string[];
  /** Minuta de un documento no autorizado por desistimiento: el criterio aplicado (para rotularla). */
  desistimiento?: Desistimiento | null;
}

const eur = (m: Micro, d: 2 | 6 = 2) => formatoEur(m, d);

interface Interna {
  c: ConceptoMinuta;
  version: VersionCifras | null;
  bruto: Micro;
  minimoTrasDescuento: Micro | null;
  admiteDescuento: boolean;
  desglose: string[];
  pasos: PasoCalculo[];
  fundamento: string;
  calculado: boolean;
}

function calcularConcepto(cat: CatalogoArancel, fecha: string, c: ConceptoMinuta, avisos: string[]): Interna {
  const regimen = c.regimen ?? 'NOTARIOS';
  const version = cifrasVigentes(cat, regimen, fecha);
  const vacio = (motivo: string): Interna => {
    avisos.push(`${c.concepto} (${c.apartado}): ${motivo}`);
    return { c, version, bruto: BigInt(0), minimoTrasDescuento: null, admiteDescuento: false, desglose: [], pasos: [], fundamento: c.fundamento ?? '', calculado: false };
  };
  if (!version) return vacio(`no hay cifras del régimen ${regimen} para el ${fecha}`);
  if (c.noCobrar) {
    return { c, version, bruto: BigInt(0), minimoTrasDescuento: null, admiteDescuento: false, desglose: ['no se cobra'], pasos: [{ tipo: 'noCobrar', texto: 'no se cobra', importe: 0 }], fundamento: c.fundamento ?? '', calculado: true };
  }
  const apartado = version.apartados[c.apartado];
  const reglaDe = version.apartados[c.escala ?? c.apartado];
  if (!apartado || !reglaDe) return vacio(`el apartado ${c.escala ?? c.apartado} no está en el catálogo (${version.id})`);

  const desglose: string[] = [];
  const pasos: PasoCalculo[] = [];
  const paso = (tipo: PasoCalculo['tipo'], texto: string, importe: Micro, detalle?: string[]) => {
    desglose.push(texto);
    pasos.push({ tipo, texto, importe: euros(importe), ...(detalle ? { detalle } : {}) });
  };
  let baseAplicada = c.base ?? null;
  if (c.basePct != null && c.basePct !== 100 && baseAplicada != null) {
    baseAplicada = euros(pct(micro(baseAplicada), c.basePct));
    desglose.push(`el ${c.basePct} % de la base: ${eur(micro(baseAplicada))}`);
  }
  const r = aplicarRegla(reglaDe.regla, { base: baseAplicada, unidades: c.unidades, importePactado: c.importePactado }, (id) => version.apartados[id]?.regla);
  for (const a of r.avisos) avisos.push(`${c.concepto} (${c.apartado}): ${a}`);
  if (!r.calculado) {
    return { c, version, bruto: BigInt(0), minimoTrasDescuento: null, admiteDescuento: false, desglose: r.desglose, pasos: [], fundamento: apartado.fundamento, calculado: false };
  }
  desglose.push(...r.desglose);
  let imp = r.importe;
  pasos.push({ tipo: 'regla', texto: `${apartado.nombre ?? `apartado ${c.escala ?? c.apartado}`}${baseAplicada != null ? ` sobre ${eur(micro(baseAplicada))}${c.basePct != null && c.basePct !== 100 ? ` (el ${c.basePct} % de ${eur(micro(c.base!))})` : ''}` : ''}`, importe: euros(imp), detalle: r.desglose });

  if (c.reduccionPct) {
    const red = pct(imp, c.reduccionPct);
    imp -= red;
    paso('reduccion', `reducción del ${c.reduccionPct} %: −${eur(red, 6)}`, imp);
  }
  if (apartado.rebaja && version.rebajaPct && !c.sinRebaja) {
    const reb = pct(imp, version.rebajaPct);
    imp -= reb;
    paso('rebaja', `rebaja del ${version.rebajaPct} %${version.fundamentoRebaja ? ` (${version.fundamentoRebaja})` : ''}: −${eur(reb, 6)}`, imp);
  }
  if (c.factor != null && c.factor !== 1) {
    imp = por(imp, c.factor);
    paso('factor', `× ${String(c.factor).replace('.', ',')}: ${eur(imp, 6)}`, imp);
  }
  if (apartado.porParte && c.partes != null && c.partes > 1) {
    imp = veces(imp, c.partes);
    paso('partes', `× ${c.partes} partes: ${eur(imp, 6)}`, imp);
  }
  if (c.restar) {
    const antes = imp;
    imp = max(BigInt(0), imp - micro(c.restar));
    paso('restar', `menos ${eur(micro(c.restar), 6)}: ${eur(imp, 6)}`, imp);
    if (antes < micro(c.restar)) avisos.push(`${c.concepto}: lo que queda tras restar ${eur(micro(c.restar))} sería negativo; se deja en 0 €.`);
  }
  if (c.minimo != null && imp < micro(c.minimo)) {
    imp = micro(c.minimo);
    paso('minimo', `por debajo del mínimo: se cobra el mínimo, ${eur(imp, 6)}`, imp);
  }
  if (c.maximo != null && imp > micro(c.maximo)) {
    imp = micro(c.maximo);
    paso('maximo', `por encima del máximo: se cobra el máximo, ${eur(imp, 6)}`, imp);
  }
  const n = c.veces ?? 1;
  if (n !== 1) {
    imp = veces(imp, n);
    paso('veces', `× ${n}: ${eur(imp, 6)}`, imp);
  }
  return {
    c,
    version,
    bruto: imp,
    minimoTrasDescuento: c.minimoTrasDescuento && c.minimo != null ? veces(micro(c.minimo), n) : null,
    admiteDescuento: apartado.descuento !== false,
    desglose,
    pasos,
    fundamento: c.fundamento ?? apartado.fundamento,
    calculado: true,
  };
}

/** Añade un paso a una línea ya calculada (especiales, descuento). */
function marcar(i: Interna, tipo: PasoCalculo['tipo'], texto: string, importe: Micro): void {
  i.desglose.push(texto);
  i.pasos.push({ tipo, texto, importe: euros(importe) });
}

/** Coincide el apartado con un prefijo de absorción («4» absorbe 4.1, 4.2…; «*», todo). */
const absorbido = (apartado: string, prefijos: string[]) =>
  prefijos.some((p) => p === '*' || apartado === p || apartado.startsWith(`${p}.`));

function aplicarEspeciales(cat: CatalogoArancel, encargo: EncargoMinuta, internas: Interna[], avisos: string[]): Interna[] {
  const salida = [...internas];
  for (const ea of encargo.especiales ?? []) {
    const e: Especial | undefined = cat.especiales.find((x) => x.id === ea.id);
    if (!e) {
      avisos.push(`Arancel especial «${ea.id}»: no está en el catálogo; no se ha aplicado.`);
      continue;
    }
    const delGrupo = (i: Interna) => (ea.grupo ?? undefined) === (i.c.grupo ?? undefined);
    const absorbe = e.absorbe ?? [];
    for (const i of salida) {
      if (!delGrupo(i) || i.c.especial === e.id) continue;
      const esSobre = !!e.sobre && (i.c.apartado === e.sobre || i.c.apartado.startsWith(`${e.sobre}.`));
      if (esSobre) {
        let imp = i.bruto;
        if (e.reduccionPct) {
          const red = pct(imp, e.reduccionPct);
          imp -= red;
          marcar(i, 'especial', `${e.nombre}: reducción del ${e.reduccionPct} %: −${eur(red, 6)}`, imp);
        }
        if (e.minimo != null && imp < micro(e.minimo)) {
          imp = micro(e.minimo);
          marcar(i, 'especial', `${e.nombre}: mínimo de ${eur(imp, 6)}`, imp);
        }
        if (e.maximo != null && imp > micro(e.maximo)) {
          imp = micro(e.maximo);
          marcar(i, 'especial', `${e.nombre}: máximo de ${eur(imp, 6)}`, imp);
        }
        i.bruto = imp;
        i.c = { ...i.c, especial: e.id };
        i.fundamento = `${i.fundamento}; ${e.fundamento}`;
        continue;
      }
      if (absorbe.length && absorbido(i.c.apartado, absorbe) && !i.c.cobraAparte) {
        i.bruto = BigInt(0);
        i.minimoTrasDescuento = null;
        marcar(i, 'incluido', `incluido en «${e.nombre}» (por todos los conceptos)`, BigInt(0));
        i.c = { ...i.c, especial: e.id };
      }
    }
    if (e.importeFijo != null) {
      let imp = micro(e.importeFijo);
      const desglose = [`${e.nombre}: ${eur(imp, 6)}`];
      for (const s of e.suplementos ?? []) {
        const v = ea.hechos?.[s.hecho];
        const n = typeof v === 'number' ? v : v ? 1 : 0;
        if (n > 0) {
          const sup = veces(micro(s.importe), n);
          imp += sup;
          desglose.push(`${s.concepto}${n > 1 ? ` × ${n}` : ''}: +${eur(sup, 6)}`);
        }
      }
      const version = cifrasVigentes(cat, 'NOTARIOS', encargo.fecha);
      salida.push({
        c: { apartado: e.id, concepto: e.nombre, grupo: ea.grupo, especial: e.id },
        version,
        bruto: imp,
        minimoTrasDescuento: null,
        admiteDescuento: true,
        desglose,
        pasos: [{ tipo: 'especial', texto: e.nombre, importe: euros(imp), detalle: desglose }],
        fundamento: e.fundamento,
        calculado: true,
      });
    }
    if (e.minimoTotal != null || e.maximoTotal != null) {
      // «Por todos los conceptos»: el tope es de la suma del grupo. Se ajusta con una línea, sin tocar las demás.
      const total = suma(salida.filter(delGrupo).map((i) => i.bruto));
      let ajuste = BigInt(0);
      if (e.maximoTotal != null && total > micro(e.maximoTotal)) ajuste = micro(e.maximoTotal) - total;
      if (e.minimoTotal != null && total < micro(e.minimoTotal)) ajuste = micro(e.minimoTotal) - total;
      if (ajuste !== BigInt(0)) {
        salida.push({
          c: { apartado: `${e.id}.ajuste`, concepto: `${e.nombre}: ${ajuste < BigInt(0) ? 'máximo' : 'mínimo'} por todos los conceptos`, grupo: ea.grupo, especial: e.id },
          version: cifrasVigentes(cat, 'NOTARIOS', encargo.fecha),
          bruto: ajuste,
          minimoTrasDescuento: null,
          admiteDescuento: true,
          desglose: [`la suma de ${eur(total, 6)} se lleva al ${ajuste < BigInt(0) ? 'máximo' : 'mínimo'} de ${eur(total + ajuste, 6)}: ${ajuste < BigInt(0) ? '' : '+'}${eur(ajuste, 6)}`],
          pasos: [{ tipo: 'ajuste', texto: `la suma de ${eur(total, 6)} se lleva al ${ajuste < BigInt(0) ? 'máximo' : 'mínimo'} de ${eur(total + ajuste, 6)}`, importe: euros(ajuste) }],
          fundamento: e.fundamento,
          calculado: true,
        });
      }
    }
    if (e.provisional) avisos.push(`Arancel especial «${e.nombre}»: provisional (${e.pregunta ?? 'pendiente de confirmar'}).`);
  }
  return salida;
}

/**
 * Desistimiento (norma general 7.ª): las líneas de los apartados del criterio y los especiales de importe fijo, al `pct`
 * de lo que valdrían en el documento autorizado (ya con su mínimo, rebaja y especial); las demás del Arancel, a 0. Va
 * tras los especiales y antes del descuento; sin mínimo tras el descuento en las líneas reducidas.
 */
function aplicarDesistimiento(d: Desistimiento, internas: Interna[], avisos: string[]): void {
  const etiqueta = d.conmutador ? ` (${d.conmutador.etiqueta})` : '';
  for (const i of internas) {
    if (i.bruto === BigInt(0)) continue;
    const ap = i.c.apartado;
    const esp = i.c.especial;
    const deEspecial = !!esp && (ap === esp || ap === `${esp}.ajuste`);
    if (deEspecial || absorbido(ap, d.apartados)) {
      const cobra = i.bruto - pct(i.bruto, 100 - d.pct);
      i.bruto = cobra;
      i.minimoTrasDescuento = null;
      marcar(i, 'desistimiento', `documento no autorizado por desistimiento: el ${d.pct} %${etiqueta}`, cobra);
    } else {
      i.bruto = BigInt(0);
      i.minimoTrasDescuento = null;
      marcar(i, 'desistimiento', `documento no autorizado por desistimiento: no se cobra${etiqueta}`, BigInt(0));
    }
  }
  const lista = d.apartados.join(', ').replace(/, ([^,]*)$/, ' y $1');
  const nums = d.apartados.length > 1 ? `los números ${lista}` : `el número ${lista}`;
  avisos.push(`Documento no autorizado por desistimiento${etiqueta}: se cobra el ${d.pct} % de ${nums} (y de los aranceles especiales de importe fijo); el resto del Arancel no se cobra. Sólo se repercuten los gastos ya anticipados.`);
  if (d.conmutador?.aviso) avisos.push(d.conmutador.aviso);
}

function lineaCoste(cat: CatalogoArancel, fecha: string, c: CosteMinuta, avisos: string[]): (LineaCoste & { micro: Micro }) | null {
  const def: Coste | undefined = c.codigo ? vigenteCoste(cat, c.codigo, fecha) : undefined;
  // Un coste propio del despacho (código que no está en el catálogo) con su precio es normal: no se avisa. Si no trae
  // importe, lo dice el aviso de «sin importe» de abajo.
  if (def?.provisional) avisos.push(`Coste «${def.nombre}»: provisional (${def.pregunta ?? 'pendiente de confirmar'}).`);
  if (def?.clase === 'NO_REPERCUTIBLE') {
    avisos.push(`«${def.nombre}» no se puede repercutir al cliente (${def.fundamento}); no se ha incluido.`);
    return null;
  }
  const precio = c.importe ?? def?.importe ?? null;
  if (precio == null) {
    avisos.push(`Coste «${c.nombre ?? def?.nombre ?? c.codigo}»: sin importe; no se ha incluido.`);
    return null;
  }
  const n = c.unidades ?? 1;
  const m = Number.isInteger(n) ? veces(micro(precio), n) : por(micro(precio), n);
  const bloque = def ? def.bloque : (c.bloque ?? 3);
  const esSuplido = bloque === 2;
  return {
    codigo: c.codigo,
    nombre: c.nombre ?? def?.nombre ?? c.codigo ?? 'Coste',
    bloque,
    importe: euros(m),
    iva: esSuplido ? false : (def?.iva ?? c.iva ?? true),
    retencion: esSuplido ? false : (def?.retencion ?? c.retencion ?? true),
    fundamento: def?.fundamento,
    micro: m,
  };
}

function vigenteCoste(cat: CatalogoArancel, codigo: string, fecha: string): Coste | undefined {
  const candidatos = cat.costes.filter((c) => c.codigo === codigo && (c.vigenteDesde == null || c.vigenteDesde <= fecha));
  return candidatos.sort((a, b) => (b.vigenteDesde ?? '').localeCompare(a.vigenteDesde ?? ''))[0];
}

/**
 * Los costes que lleva todo documento en papel (catálogo: `siempre` y `por`), con sus unidades: folios de matriz,
 * folios de las copias autorizadas, copias autorizadas o uno por documento. Los de un trámite (SERVICIO) no se suponen,
 * y un coste con alguna unidad desconocida (sin folios de matriz) o en 0 no se pone. Hecho con Redactor (M2, 29-nov).
 */
export function costesDelDocumento(
  cat: CatalogoArancel,
  hechos: {
    foliosMatriz?: number | null;
    copias?: { tipo: 'autorizada' | 'simple'; folios: number; veces?: number; electronica?: boolean | null }[] | null;
    desistimiento?: boolean | null;
  },
  fecha: string,
  politica?: { conmutadores?: Record<string, string> },
): CosteMinuta[] {
  // Documento no autorizado (desistimiento): no se supone ningún coste; sólo los gastos anticipados, que pone la app.
  if (hechos.desistimiento) return [];
  // `siempreSi`: lo lleva todo documento sólo si la notaría tiene esa opción (sin elección, la de por defecto).
  const rige = (id: string): string | null => {
    const cm = cat.conmutadores.find((x) => x.id === id);
    if (!cm) return null;
    const elegida = politica?.conmutadores?.[id];
    return elegida != null && cm.opciones.some((o) => o.codigo === elegida) ? elegida : cm.porDefecto;
  };
  const toca = (c: Coste): boolean => !!c.siempre || (!!c.siempreSi && rige(c.siempreSi.conmutador) === c.siempreSi.igual);
  // Las autorizadas de papel llevan papel timbrado y sello; las electrónicas (con CSV), el timbre del folio electrónico.
  const autorizadas = (hechos.copias ?? []).filter((c) => c.tipo === 'autorizada' && !c.electronica);
  const electronicas = (hechos.copias ?? []).filter((c) => c.tipo === 'autorizada' && !!c.electronica);
  const unidadesDe = (por: string): number | null => {
    switch (por) {
      case 'FOLIO_MATRIZ':
        return hechos.foliosMatriz ?? null;
      case 'FOLIO_COPIA_AUTORIZADA':
        return autorizadas.reduce((a, c) => a + c.folios * (c.veces ?? 1), 0);
      case 'COPIA_AUTORIZADA':
        return autorizadas.reduce((a, c) => a + (c.veces ?? 1), 0);
      case 'FOLIO_COPIA_ELECTRONICA':
        return electronicas.reduce((a, c) => a + c.folios * (c.veces ?? 1), 0);
      case 'COPIA_ELECTRONICA':
        return electronicas.reduce((a, c) => a + (c.veces ?? 1), 0);
      case 'DOCUMENTO':
        return 1;
      default:
        return null;
    }
  };
  const codigos = [...new Set(cat.costes.filter((c) => toca(c) && c.por?.length).map((c) => c.codigo))];
  return codigos.flatMap((codigo) => {
    const c = vigenteCoste(cat, codigo, fecha);
    if (!c || !toca(c) || !c.por?.length) return [];
    const us = c.por.map(unidadesDe);
    if (us.some((u) => u == null)) return [];
    const unidades = (us as number[]).reduce((a, b) => a + b, 0);
    return unidades > 0 ? [{ codigo, unidades }] : [];
  });
}

/** Coste de todo documento (lo supone `costesDelDocumento`). */
const esDeDocumento = (def: Coste | undefined) => !!def && (!!def.siempre || !!def.siempreSi);

/**
 * Las líneas de coste, con dos ajustes del documento que la app no tiene que saber:
 * · folios que el acto añade a la matriz (`foliosAnadidos` de la línea del 7): suman a los costes de todo documento por
 *   folio de matriz (papel timbrado);
 * · documento sin suplidos (todas sus filas `sinSuplidos`, o un especial `sinSuplidos`): los de todo documento van a 0.
 */
function costesDeLaMinuta(cat: CatalogoArancel, encargo: EncargoMinuta, avisos: string[]): (LineaCoste & { micro: Micro })[] {
  const anadidos = encargo.conceptos.reduce((a, c) => a + (c.apartado === '7' && c.foliosAnadidos ? c.foliosAnadidos : 0), 0);
  // Lo que diga cada concepto (fila + reglas, de `conceptosDelActo`); si la app no lo trae, la marca de la fila.
  const deFila = encargo.conceptos.filter((c) => !!c.fila);
  const filas = [...new Set(deFila.map((c) => c.fila!))].map((id) => cat.actos.find((f) => f.id === id));
  const porFila = deFila.length > 0 && deFila.every((c) => c.sinSuplidos ?? !!cat.actos.find((f) => f.id === c.fila)?.sinSuplidos);
  const porEspecial = (encargo.especiales ?? []).map((ea) => cat.especiales.find((e) => e.id === ea.id)).find((e) => !!e?.sinSuplidos);
  const sin = porEspecial ? porEspecial.fundamento : porFila ? filas[0]!.fundamento : null;
  const salida: (LineaCoste & { micro: Micro })[] = [];
  for (const c of encargo.costes ?? []) {
    const def = c.codigo ? vigenteCoste(cat, c.codigo, encargo.fecha) : undefined;
    let cc = c;
    const porFolio = def?.por?.filter((p) => p === 'FOLIO_MATRIZ').length ?? 0;
    if (anadidos && esDeDocumento(def) && porFolio && c.unidades != null) cc = { ...c, unidades: c.unidades + anadidos * porFolio };
    const l = lineaCoste(cat, encargo.fecha, cc, avisos);
    if (!l) continue;
    if (sin != null && esDeDocumento(def)) {
      salida.push({ ...l, importe: 0, micro: BigInt(0), noCobrar: true, fundamento: `${porEspecial ? porEspecial.nombre : 'Documento sin derechos'}: no lleva este suplido (${sin})` });
      continue;
    }
    salida.push(l);
  }
  return salida;
}

/**
 * Folios que un acto de financiación del documento se imputa (`foliosImputados`, de su línea del 7): se descuentan del
 * número 7 del acto que lleva los folios de la matriz (`folios7`), que cobra sólo los suyos desde su franquicia.
 */
export function imputarFoliosFinanciacion(conceptos: ConceptoMinuta[], avisos: string[]): ConceptoMinuta[] {
  const porGrupo = new Map<string | undefined, number>();
  for (const c of conceptos) if (c.imputadoFinanciacion && c.foliosImputados) porGrupo.set(c.grupo, (porGrupo.get(c.grupo) ?? 0) + c.foliosImputados);
  if (!porGrupo.size) return conceptos;
  const hecho = new Set<string | undefined>();
  const salida = conceptos.map((c) => {
    const n = porGrupo.get(c.grupo);
    if (!n || c.apartado !== '7' || !c.folios7 || c.imputadoFinanciacion || hecho.has(c.grupo)) return c;
    hecho.add(c.grupo);
    const { total, franquicia, enBlanco } = c.folios7;
    if (n > total) avisos.push(`Folios de matriz: los imputados a la financiación (${n}) pasan de los de la matriz (${total}); la compraventa queda sin folios propios.`);
    const propios = Math.max(0, total - n);
    const caras = Math.max(0, (Math.ceil(propios) - franquicia) * 2 - enBlanco);
    return { ...c, unidades: caras, concepto: `${c.concepto} (sin los ${n} folios imputados a la financiación)` };
  });
  for (const g of porGrupo.keys()) if (!hecho.has(g)) avisos.push('Folios de matriz: se han imputado folios a la financiación, pero ningún acto del documento lleva los folios de la matriz; no se han descontado.');
  return salida;
}

/**
 * Compraventa con subrogación o novación en la MISMA matriz sin decir qué folios son de la financiación: el número 7 se
 * cobra como hasta ahora (todos los folios desde el 5.º) y se avisa con la doctrina (Javier, 27-dic-2026).
 */
export function avisosFoliosFinanciacion(cat: CatalogoArancel, conceptos: ConceptoMinuta[]): string[] {
  const esFinanciacion = (c: ConceptoMinuta) => !!c.fila && !!cat.actos.find((f) => f.id === c.fila)?.financiacion;
  const grupos = new Map<string | undefined, ConceptoMinuta[]>();
  for (const c of conceptos) grupos.set(c.grupo, [...(grupos.get(c.grupo) ?? []), c]);
  const salida: string[] = [];
  for (const cs of grupos.values()) {
    if (!cs.some(esFinanciacion) || cs.some((c) => c.imputadoFinanciacion)) continue;
    const folios = cs.some((c) => c.apartado === '7' && c.variante !== 'electronico' && !c.noCobrar && (c.unidades ?? 0) > 0 && !esFinanciacion(c));
    if (folios) salida.push('Folios de matriz: la escritura lleva subrogación o novación del préstamo y no se ha dicho cuántos folios son suyos. Esos folios no devengan el número 7 hasta el 50.º (Ley 8/2012) y la compraventa sólo cobra los suyos desde el 5.º; no se pueden sumar todos y cobrar desde el 5.º. Indique los folios imputados a la financiación; mientras, se cobran todos desde el 5.º.');
  }
  return salida;
}

/** Calcula la minuta. No lanza: lo que no puede calcular lo dice en `avisos` y deja `completa: false`. */
export function calcularMinuta(cat: CatalogoArancel, encargo: EncargoMinuta): Minuta {
  const avisos: string[] = [];
  const conceptos = imputarFoliosFinanciacion(encargo.conceptos, avisos);
  avisos.push(...avisosFoliosFinanciacion(cat, conceptos));
  let internas = conceptos.map((c) => calcularConcepto(cat, encargo.fecha, c, avisos));
  internas = aplicarEspeciales(cat, encargo, internas, avisos);
  if (encargo.desistimiento) aplicarDesistimiento(encargo.desistimiento, internas, avisos);

  // Descuento: el pedido, cortado al máximo de cada régimen.
  const ambito = encargo.descuentoAmbito ?? 'TODOS';
  const pedido = ambito === 'NINGUNO' ? 0 : Math.max(0, encargo.descuentoPct ?? 0);
  const lineas: LineaArancel[] = [];
  const brutos: Micro[] = [];
  const netos: Micro[] = [];
  const avisosDescuento = new Set<string>();
  for (const i of internas) {
    const maxLegal = i.version?.descuentoMaximoPct;
    const enAmbito = ambito !== 'SOLO_N2' || (i.c.escala ?? i.c.apartado) === '2';
    let d = i.admiteDescuento && enAmbito ? pedido : 0;
    if (maxLegal != null && d > maxLegal) {
      avisosDescuento.add(`El descuento del ${pedido} % supera el máximo del ${maxLegal} %${i.version?.fundamentoDescuento ? ` (${i.version.fundamentoDescuento})` : ''}: se aplica el ${maxLegal} %.`);
      d = maxLegal;
    }
    if (d > 100) d = 100;
    let neto = d ? i.bruto - pct(i.bruto, d) : i.bruto;
    if (i.minimoTrasDescuento != null && neto < i.minimoTrasDescuento) neto = min(i.bruto, i.minimoTrasDescuento);
    const desc = i.bruto - neto;
    if (desc) marcar(i, 'descuento', `descuento del ${d} %: −${eur(desc, 6)}`, neto);
    brutos.push(i.bruto);
    netos.push(neto);
    lineas.push({
      apartado: i.c.apartado,
      concepto: i.c.concepto,
      regimen: i.c.regimen ?? 'NOTARIOS',
      grupo: i.c.grupo,
      importeBruto: euros(i.bruto),
      descuento: euros(desc),
      importe: euros(neto),
      desglose: i.desglose,
      pasos: i.pasos,
      fundamento: i.fundamento,
      traza: { cifras: i.version?.id ?? null, fila: i.c.fila ?? null, especial: i.c.especial ?? null, conmutadores: i.c.conmutadores ?? [], reglas: i.c.reglas ?? [] },
      calculado: i.calculado,
    });
  }
  avisos.push(...avisosDescuento);

  const costes = costesDeLaMinuta(cat, encargo, avisos);

  // Bloques, cada uno al céntimo sólo en su suma.
  const arancel = alCentimo(suma(netos));
  const arancelSinDescuento = alCentimo(suma(brutos));
  const suplidos = alCentimo(suma(costes.filter((c) => c.bloque === 2).map((c) => c.micro)));
  const b3 = costes.filter((c) => c.bloque === 3);
  const costes3 = alCentimo(suma(b3.map((c) => c.micro)));
  const costes3Iva = alCentimo(suma(b3.filter((c) => c.iva).map((c) => c.micro)));
  const costes3Ret = alCentimo(suma(b3.filter((c) => c.retencion).map((c) => c.micro)));

  // Impuesto y retención: de la versión de NOTARIOS vigente (o de la primera que lo traiga).
  const versiones = [...new Map(internas.filter((i) => i.version).map((i) => [i.version!.id, i.version!])).values()];
  const fiscal = (cifrasVigentes(cat, 'NOTARIOS', encargo.fecha) ?? versiones[0])?.fiscal ?? null;
  const region = encargo.regionFiscal ?? 'COMUN';
  const baseImponible = arancel + costes3Iva;
  let impuesto: Minuta['impuesto'] = null;
  let impuestoM = BigInt(0);
  if (!encargo.sinImpuesto) {
    const def = fiscal?.impuestos?.[region];
    if (def) {
      impuestoM = alCentimo(pct(baseImponible, def.pct));
      impuesto = { nombre: def.impuesto, pct: def.pct, importe: euros(impuestoM) };
    } else {
      avisos.push(`No hay impuesto definido para la región fiscal ${region} en el catálogo: la minuta va sin él.`);
    }
  }
  let retencion: Minuta['retencion'] = null;
  let retM = BigInt(0);
  if (encargo.retiene) {
    const p = encargo.retencionPct ?? fiscal?.retencionPct;
    if (p != null) {
      const base = arancel + costes3Ret;
      retM = alCentimo(pct(base, p));
      retencion = { pct: p, base: euros(base), importe: euros(retM) };
    } else {
      avisos.push('El cliente retiene y el catálogo no trae el tipo de retención: la minuta va sin ella.');
    }
  }

  const total = arancel + suplidos + costes3 + impuestoM - retM;
  return {
    fecha: encargo.fecha,
    catalogoVersion: cat.version,
    cifras: versiones.map((v) => ({ regimen: v.regimen ?? 'NOTARIOS', id: v.id })),
    lineas,
    costes: costes.map(({ micro: _m, ...l }) => l),
    bloques: { arancel: euros(arancel), suplidos: euros(suplidos), costes: euros(costes3) },
    descuentoPct: pedido,
    arancelSinDescuento: euros(arancelSinDescuento),
    baseImponible: euros(baseImponible),
    impuesto,
    retencion,
    total: euros(total),
    completa: lineas.every((l) => l.calculado),
    avisos,
    desistimiento: encargo.desistimiento ?? null,
  };
}

/**
 * La horquilla de lo que se puede cobrar: sin descuento y con el descuento máximo de cada régimen. Es lo que compara
 * el Revisor con la minuta que se le da.
 */
export function horquilla(cat: CatalogoArancel, encargo: EncargoMinuta): { maximo: Minuta; minimo: Minuta } {
  return {
    maximo: calcularMinuta(cat, { ...encargo, descuentoPct: 0 }),
    minimo: calcularMinuta(cat, { ...encargo, descuentoPct: 100 }),
  };
}
