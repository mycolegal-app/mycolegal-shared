/**
 * Pólizas intervenidas: arancel de los antiguos Corredores de Comercio (Decreto de 15-12-1950, de máximos por el
 * RDL 6/1999 art. 2.tres; RD 1251/1997 DA única). El mecanismo:
 *   - plazo: CORTO si vence dentro de los seis meses siguientes a la póliza; si no, LARGO;
 *   - garantes: CON si hay fiadores o pignorantes;
 *   - escala: la del Decreto (por parte contratante) o el escalado del despacho, según el conmutador POLIZAS_ESCALA;
 *   - reparto de la desdoblada (RSN 8-10-2014, 31-3-2015, 3-5-2016): el notario de la entidad cobra el 1.1.h del
 *     RD 1426/1989; el del adherente, el arancel de la póliza única menos eso. La ratificación, el 1.1.h (RSN 21-3-2022).
 * Los apartados se buscan por convención de nombre en el régimen POLIZAS: `<escala>.<PLAZO>.<GARANTES>` y, si no
 * existe, `<escala>.<PLAZO>` (p. ej. «P.LARGO», «PB.LARGO.CON»).
 */
import type { CatalogoArancel } from './catalogo';
import { cifrasVigentes } from './catalogo';
import type { ConceptoMinuta } from './minuta';

export type RepartoPoliza = 'TOTAL' | 'DESDOBLADA' | 'RATIFICACION';

export interface HechosPoliza {
  importe: number;
  fechaPoliza?: string | null;
  fechaVencimiento?: string | null;
  /** Hay fiadores o pignorantes. */
  garantes?: boolean;
  /** Partes contratantes (comparecientes más entidades). */
  partes?: number;
  reparto?: RepartoPoliza;
  /** En una desdoblada, de qué lado es este notario. */
  lado?: 'ENTIDAD' | 'ADHERENTE';
  /** Desplazamiento del notario (RD 1251/1997 DA única 1.2.º). */
  desplazamiento?: boolean;
}

/** CORTO si la póliza vence dentro de los seis meses siguientes (a la fecha de la póliza, o a `hoy` si no la tiene). */
export function plazoPoliza(h: HechosPoliza, hoy: string): { plazo: 'CORTO' | 'LARGO'; aviso?: string } {
  if (!h.fechaVencimiento) return { plazo: 'LARGO', aviso: 'La póliza no tiene vencimiento: se toma la escala de más de seis meses.' };
  const desde = h.fechaPoliza ?? hoy;
  const [a, m, d] = desde.slice(0, 10).split('-').map(Number);
  const tope = new Date(Date.UTC(a, m - 1 + 6, d));
  // Si el día no existe en el mes de destino (31 de agosto + 6 meses), se queda en el último día de ese mes.
  if (tope.getUTCDate() !== d) tope.setUTCDate(0);
  const v = new Date(`${h.fechaVencimiento.slice(0, 10)}T00:00:00Z`);
  return { plazo: v <= tope ? 'CORTO' : 'LARGO' };
}

/**
 * Ajusta los conceptos principales de una fila de pólizas a los hechos: apartado por plazo y garantes, partes y reparto.
 * `prefijo` es la escala que elige el conmutador (por defecto, el que traiga el concepto en su apartado: «P.LARGO» → «P»).
 */
export function conceptosDePoliza(
  cat: CatalogoArancel,
  principales: ConceptoMinuta[],
  h: HechosPoliza,
  fecha: string,
  prefijo: string | null,
  avisos: string[],
): ConceptoMinuta[] {
  const version = cifrasVigentes(cat, 'POLIZAS', fecha);
  const notarios = cifrasVigentes(cat, 'NOTARIOS', fecha);
  const { plazo, aviso } = plazoPoliza(h, fecha);
  if (aviso) avisos.push(aviso);
  const gar = h.garantes ? 'CON' : 'SIN';
  const reparto = h.reparto ?? 'TOTAL';
  const salida: ConceptoMinuta[] = [];

  const h11 = notarios?.apartados['1.1.h'];
  const fijoEntidad = h11?.regla.tipo === 'fijo' ? h11.regla.importe : null;

  for (const c of principales) {
    // Un apartado de pólizas que no es una escala (P.MINIMO, la rectificación sin cuantía) va tal cual.
    const propio = version?.apartados[c.apartado];
    if (propio && propio.regla.tipo !== 'escala' && propio.regla.tipo !== 'segunBase') {
      salida.push({ ...c, regimen: 'POLIZAS', escala: null });
      continue;
    }
    const pref = prefijo ?? c.apartado.split('.')[0];
    const candidatos = [`${pref}.${plazo}.${gar}`, `${pref}.${plazo}`];
    const apartado = candidatos.find((x) => version?.apartados[x]) ?? null;
    if (!apartado) {
      avisos.push(`Pólizas: no hay escala «${candidatos[0]}» ni «${candidatos[1]}» en el catálogo.`);
      salida.push({ ...c, apartado: candidatos[1], escala: null, base: h.importe });
      continue;
    }
    const base: ConceptoMinuta = { ...c, apartado, escala: null, base: h.importe, partes: h.partes ?? null, regimen: 'POLIZAS' };
    if (reparto === 'RATIFICACION' || (reparto === 'DESDOBLADA' && h.lado === 'ENTIDAD')) {
      salida.push({
        apartado: '1.1.h',
        regimen: 'NOTARIOS',
        concepto: reparto === 'RATIFICACION' ? 'Ratificación de póliza (número 1.1.h)' : 'Póliza desdoblada, notario de la entidad (número 1.1.h)',
        grupo: c.grupo,
        fila: c.fila,
        fundamento: reparto === 'RATIFICACION' ? 'RSN 21-3-2022' : 'RSN 8-10-2014, 31-3-2015 y 3-5-2016',
      });
      continue;
    }
    if (reparto === 'DESDOBLADA') {
      if (!h.lado) avisos.push('Póliza desdoblada sin indicar el lado del notario: se toma el del adherente.');
      if (fijoEntidad == null) avisos.push('Póliza desdoblada: el 1.1.h no está en el catálogo; no se ha restado lo del notario de la entidad.');
      salida.push({
        ...base,
        concepto: `${c.concepto} (desdoblada, notario del adherente)`,
        restar: fijoEntidad,
        fundamento: `${c.fundamento ?? ''}; RSN 8-10-2014: la póliza única menos el 1.1.h del notario de la entidad`.replace(/^; /, ''),
      });
      continue;
    }
    salida.push(base);
  }
  if (h.desplazamiento) {
    salida.push({ apartado: 'P.DESPLAZAMIENTO', regimen: 'POLIZAS', concepto: 'Desplazamiento', grupo: principales[0]?.grupo, fila: principales[0]?.fila });
  }
  return salida;
}
