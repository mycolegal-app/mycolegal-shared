/**
 * Cargar el catálogo: de las tablas `arancel_*_global` (por un puerto estructural, sin depender de Prisma) o del JSON
 * compilado (`catalogos/arancel.json`).
 *
 * Mientras el catálogo no tenga el formato de la F8.1, también lee el formato anterior (cifras sueltas `minimoN2`,
 * `sinCuantia`… y filas con `numero`). De él sólo saca lo que está ENTERO en los datos: los 1.1, el 2, el 4.2, el 5.2
 * y el 7. Lo demás (4.1 con su mitad desde el 12.º folio, 1.2 con sus franquicias…) no se inventa aquí: llega con la F8.1.
 */
import type { Apartado, CatalogoArancel, Conmutador, Coste, DefHecho, Especial, FilaActo, Regimen, ReglaCopiaElectronica, VersionCifras } from './catalogo';

/** Lo que hay en una fila de `arancel_cifras_global`. */
export interface FilaCifrasBD {
  id: string;
  vigenteDesde: Date | string | null;
  fundamento: string;
  cifras: unknown;
  comunes?: string[] | null;
  version?: string | null;
  regimen?: string | null;
}

/** Lo que hay en una fila de `arancel_actos_global` (columnas de antes + `criterio`, el JSON de la F8.1). */
export interface FilaActoBD {
  id: string;
  actos: string[];
  concepto: string;
  numero: string;
  base?: string | null;
  reduccionPct?: number | null;
  basePct?: number | null;
  minimo?: number | null;
  minimoTrasDescuento?: boolean | null;
  notas?: string | null;
  fundamento: string;
  provisional?: boolean | null;
  pregunta?: string | null;
  orden?: number | null;
  version?: string | null;
  criterio?: unknown;
}

/** Una fila de `arancel_reglas_global`: especiales, costes y conmutadores. */
export interface FilaReglaBD {
  id: string;
  tipo: string;
  datos: unknown;
  version?: string | null;
}

/** El puerto: cualquier cliente con estos `findMany` (Prisma, un fake en las pruebas…). */
export interface PuertoArancel {
  arancelCifrasGlobal: { findMany(args?: unknown): Promise<FilaCifrasBD[]> };
  arancelActoGlobal: { findMany(args?: unknown): Promise<FilaActoBD[]> };
  /** Tabla de la F8.1. Si aún no existe, el catálogo se carga sin especiales, costes ni conmutadores. */
  arancelReglaGlobal?: { findMany(args?: unknown): Promise<FilaReglaBD[]> };
}

const iso = (f: Date | string | null | undefined): string | null =>
  f == null ? null : typeof f === 'string' ? f.slice(0, 10) : f.toISOString().slice(0, 10);

type CifrasAntiguas = {
  minimoN2: number;
  baseMinimoN2: number;
  baseLibreN2: number;
  tramosN2: { hasta: number; porMil: number }[];
  sinCuantia: Record<string, number>;
  copiaSimpleFolio?: number;
  matrizCara?: number;
  legitimacionPrimera?: number;
  legitimacionSiguiente?: number;
  rebajaN2?: number;
  descuentoMaximo?: number;
  fundamentoRebaja?: string;
  fundamentoDescuento?: string;
};

/** Una versión de cifras de la fila de BD o del JSON, en el formato nuevo o en el de antes. */
export function versionDesdeFila(f: FilaCifrasBD): VersionCifras {
  const c = (f.cifras ?? {}) as Record<string, unknown>;
  const regimen = ((f.regimen ?? c.regimen ?? 'NOTARIOS') as Regimen) || 'NOTARIOS';
  if (c.apartados) {
    return {
      ...(c as unknown as Omit<VersionCifras, 'id' | 'regimen' | 'vigenteDesde' | 'fundamento'>),
      id: f.id,
      regimen,
      vigenteDesde: iso(f.vigenteDesde),
      fundamento: f.fundamento,
      comunes: f.comunes ?? (c.comunes as string[] | undefined) ?? [],
    } as VersionCifras;
  }
  const a = c as unknown as CifrasAntiguas;
  const apartados: Record<string, Apartado> = {};
  for (const [k, v] of Object.entries(a.sinCuantia ?? {})) {
    apartados[k] = { nombre: `Número ${k}`, regla: { tipo: 'fijo', importe: v }, fundamento: `RD 1426/1989, número ${k}` };
  }
  if (a.tramosN2?.length) {
    apartados['2'] = {
      nombre: 'Documentos de cuantía',
      regla: { tipo: 'escala', minimo: a.minimoN2, baseMinimo: a.baseMinimoN2, tramos: a.tramosN2, baseLibre: a.baseLibreN2 },
      fundamento: 'RD 1426/1989, número 2.1',
      rebaja: true,
    };
  }
  if (a.copiaSimpleFolio != null)
    apartados['4.2'] = { nombre: 'Copia simple', regla: { tipo: 'porUnidad', unidad: 'folio', importe: a.copiaSimpleFolio }, fundamento: 'RD 1426/1989, número 4.2' };
  if (a.legitimacionPrimera != null && a.legitimacionSiguiente != null)
    apartados['5.2'] = {
      nombre: 'Legitimación de firmas',
      regla: { tipo: 'porUnidad', unidad: 'firma', importe: a.legitimacionSiguiente, primera: a.legitimacionPrimera },
      fundamento: 'RD 1426/1989, número 5.2',
    };
  if (a.matrizCara != null)
    apartados['7'] = { nombre: 'Folios de matriz', regla: { tipo: 'porUnidad', unidad: 'cara', importe: a.matrizCara }, fundamento: 'RD 1426/1989, número 7' };
  apartados['sin-derechos'] = { nombre: 'Sin derechos', regla: { tipo: 'sinDerechos' }, fundamento: 'Catálogo universal' };
  return {
    id: f.id,
    regimen,
    vigenteDesde: iso(f.vigenteDesde),
    fundamento: f.fundamento,
    apartados,
    descuentoMaximoPct: a.descuentoMaximo != null ? Math.round(a.descuentoMaximo * 10000) / 100 : null,
    fundamentoDescuento: a.fundamentoDescuento,
    rebajaPct: a.rebajaN2 != null ? Math.round(a.rebajaN2 * 10000) / 100 : null,
    fundamentoRebaja: a.fundamentoRebaja,
    fiscal: null,
    comunes: f.comunes ?? [],
  };
}

/** Una fila de acto de BD: con `criterio` (F8.1) manda éste; si no, se monta con las columnas de antes. */
export function filaDesdeBD(f: FilaActoBD): FilaActo {
  const cr = (f.criterio ?? null) as Partial<FilaActo> | null;
  if (cr && Array.isArray(cr.conceptos)) {
    return { ...cr, id: f.id, actos: f.actos, fundamento: f.fundamento, notas: f.notas ?? cr.notas ?? null, provisional: !!f.provisional, pregunta: f.pregunta ?? null } as FilaActo;
  }
  return {
    id: f.id,
    actos: f.actos,
    conceptos: [
      {
        apartado: f.numero,
        concepto: f.concepto,
        base: f.base ?? null,
        basePct: f.basePct ?? null,
        reduccionPct: f.reduccionPct ?? null,
        minimo: f.minimo ?? null,
        minimoTrasDescuento: f.minimoTrasDescuento ?? null,
      },
    ],
    notas: f.notas ?? null,
    fundamento: f.fundamento,
    provisional: !!f.provisional,
    pregunta: f.pregunta ?? null,
  };
}

/** `arancelBases` (nombre y descripción) del catálogo anterior: son hechos de tipo IMPORTE. */
function hechosDe(lista: unknown): DefHecho[] {
  if (!Array.isArray(lista)) return [];
  return lista.map((x) => ({ tipo: 'IMPORTE', ...(x as object) }) as DefHecho);
}

function repartirReglas(filas: FilaReglaBD[]): {
  especiales: Especial[];
  costes: Coste[];
  conmutadores: Conmutador[];
  hechos: DefHecho[];
  copiaElectronica: ReglaCopiaElectronica[];
} {
  const hechos: DefHecho[] = [];
  const copiaElectronica: ReglaCopiaElectronica[] = [];
  const especiales: Especial[] = [];
  const costes: Coste[] = [];
  const conmutadores: Conmutador[] = [];
  for (const r of filas) {
    const d = { ...(r.datos as object) } as Record<string, unknown>;
    if (r.tipo === 'ESPECIAL') especiales.push({ ...(d as unknown as Especial), id: (d.id as string) ?? r.id });
    else if (r.tipo === 'COSTE') costes.push({ ...(d as unknown as Coste), codigo: (d.codigo as string) ?? r.id });
    else if (r.tipo === 'CONMUTADOR') conmutadores.push({ ...(d as unknown as Conmutador), id: (d.id as string) ?? r.id });
    else if (r.tipo === 'HECHO' || r.tipo === 'BASE') hechos.push(...hechosDe([d]));
    else if (r.tipo === 'COPIA_ELECTRONICA') copiaElectronica.push({ ...(d as unknown as ReglaCopiaElectronica), id: (d.id as string) ?? r.id });
  }
  return { especiales, costes, conmutadores, hechos, copiaElectronica };
}

/** El catálogo desde la BD. Lee siempre (una carga del catálogo surte efecto sin desplegar). `null` si no hay cifras. */
export async function cargarCatalogoArancel(db: PuertoArancel): Promise<CatalogoArancel | null> {
  const [cifras, actos, reglas] = await Promise.all([
    db.arancelCifrasGlobal.findMany(),
    db.arancelActoGlobal.findMany({ orderBy: { orden: 'asc' } }),
    db.arancelReglaGlobal ? db.arancelReglaGlobal.findMany().catch(sinTabla) : Promise.resolve([] as FilaReglaBD[]),
  ]);
  if (!cifras.length) return null;
  const version = cifras.find((c) => c.version)?.version ?? actos.find((a) => a.version)?.version ?? null;
  return { version, cifras: cifras.map(versionDesdeFila), actos: actos.map(filaDesdeBD), ...repartirReglas(reglas) };
}

function sinTabla(e: unknown): FilaReglaBD[] {
  // P2021: la tabla aún no existe en esta BD (catálogo anterior a la F8.1).
  if ((e as { code?: string })?.code === 'P2021') return [];
  throw e;
}

/** El catálogo desde `catalogos/arancel.json` (formato nuevo o anterior). */
export function catalogoDesdeJson(json: unknown, version: string | null = null): CatalogoArancel {
  const j = json as Record<string, unknown>;
  const cifras = (j.cifras as FilaCifrasBD[] | undefined) ?? [];
  const actos = (j.actos as (FilaActoBD | FilaActo)[] | undefined) ?? [];
  return {
    version: (j.version as string | undefined) ?? version,
    cifras: cifras.map((c) => ('apartados' in (c as object) ? ({ ...(c as unknown as VersionCifras) }) : versionDesdeFila(c))),
    actos: actos.map((a) => ('conceptos' in (a as object) ? (a as FilaActo) : filaDesdeBD(a as FilaActoBD))),
    especiales: (j.especiales as Especial[] | undefined) ?? [],
    costes: (j.costes as Coste[] | undefined) ?? [],
    conmutadores: (j.conmutadores as Conmutador[] | undefined) ?? [],
    hechos: hechosDe(j.hechos ?? j.bases),
    copiaElectronica: (j.copiaElectronica as ReglaCopiaElectronica[] | undefined) ?? [],
  };
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Política de la notaría (`org_politica_minutacion`).

export interface FilaPoliticaBD {
  orgId: string;
  conmutadores: unknown;
  descuentoPct: number | null;
  descuentoAmbito: string;
  precios: unknown;
}

export interface PuertoPolitica {
  orgPoliticaMinutacion: { findUnique(args: { where: { orgId: string } }): Promise<FilaPoliticaBD | null> };
}

const AMBITOS = ['TODOS', 'SOLO_N2', 'NINGUNO'] as const;

/** La política de minutación de la notaría. Sin fila (o sin tabla aún), la vacía: rige el catálogo. */
export async function cargarPolitica(db: PuertoPolitica, orgId: string): Promise<import('./actos').Politica> {
  let f: FilaPoliticaBD | null = null;
  try {
    f = await db.orgPoliticaMinutacion.findUnique({ where: { orgId } });
  } catch (e) {
    if ((e as { code?: string })?.code !== 'P2021') throw e;
  }
  if (!f) return {};
  const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
  const conmutadores = Object.fromEntries(Object.entries(obj(f.conmutadores)).filter(([, v]) => typeof v === 'string')) as Record<string, string>;
  const precios = Object.fromEntries(Object.entries(obj(f.precios)).filter(([, v]) => typeof v === 'number' && Number.isFinite(v))) as Record<string, number>;
  const ambito = (AMBITOS as readonly string[]).includes(f.descuentoAmbito) ? (f.descuentoAmbito as (typeof AMBITOS)[number]) : 'TODOS';
  return { conmutadores, precios, descuentoPct: f.descuentoPct ?? null, descuentoAmbito: ambito };
}
