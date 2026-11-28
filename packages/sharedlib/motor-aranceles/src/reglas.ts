/**
 * El mecanismo de cada tipo de regla del catálogo. Sin cifras: todas llegan en la `Regla`.
 */
import type { Regla } from './catalogo';
import { type Micro, micro, porMil, veces, por, pct, formatoEur, max } from './importe';

export interface Medida {
  /** Base en euros (escalas y tramos fijos). */
  base?: number | null;
  /** Unidades (folios, caras, firmas, años, horas…). */
  unidades?: number | null;
  /** Importe pactado del exceso sobre la base libre (número 2, más de 6.010.121,04 €). */
  importePactado?: number | null;
}

export interface Resultado {
  importe: Micro;
  desglose: string[];
  avisos: string[];
  /** `false` si falta un dato y no se ha podido calcular. */
  calculado: boolean;
}

const eur = (m: Micro, d: 2 | 6 = 2) => formatoEur(m, d);
const num = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 6 });

/** Regla de otro apartado, para los derivados. */
export type BuscarRegla = (apartado: string) => Regla | undefined;

/** Aplica `regla` a la medida. No aplica reducciones, rebajas, mínimos ni descuentos: eso va en `minuta.ts`. */
export function aplicarRegla(regla: Regla, m: Medida, buscar: BuscarRegla, profundidad = 0): Resultado {
  if (profundidad > 8) return { importe: BigInt(0), desglose: [], avisos: ['Derivación demasiado profunda'], calculado: false };
  switch (regla.tipo) {
    case 'fijo':
      return { importe: micro(regla.importe), desglose: [`importe fijo: ${eur(micro(regla.importe), 6)}`], avisos: [], calculado: true };

    case 'sinDerechos':
      return { importe: BigInt(0), desglose: ['sin derechos'], avisos: [], calculado: true };

    case 'porUnidad': {
      const n = m.unidades ?? 1;
      if (!Number.isFinite(n) || n < 0) return falta(`unidades no válidas (${m.unidades})`);
      const unidades = Math.ceil(n); // «por cada folio o parte de él», «hora o fracción»
      const gratis = regla.gratis ?? 0;
      const devengan = Math.max(0, unidades - gratis);
      if (devengan === 0)
        return { importe: BigInt(0), desglose: [`${unidades} ${regla.unidad}(s): ninguna devenga (las ${gratis} primeras no)`], avisos: [], calculado: true };
      const base = micro(regla.importe);
      let total = BigInt(0);
      const partes: string[] = [];
      // Unidad i (1-based entre todas, incluidas las gratis): importe según su escalón; la primera que devenga, `primera`.
      let desde = gratis + 1;
      if (regla.primera != null) {
        total += micro(regla.primera);
        partes.push(`la ${desde}.ª: ${eur(micro(regla.primera), 6)}`);
        desde += 1;
      }
      const cortes = [...(regla.escalones ?? [])].sort((a, b) => a.desde - b.desde);
      let factorActual = 1;
      let i = desde;
      const segmentos: { desde: number; hasta: number; factor: number }[] = [];
      for (const c of cortes) {
        if (c.desde <= i) {
          factorActual = c.factor;
          continue;
        }
        if (c.desde > unidades) break;
        segmentos.push({ desde: i, hasta: c.desde - 1, factor: factorActual });
        i = c.desde;
        factorActual = c.factor;
      }
      if (i <= unidades) segmentos.push({ desde: i, hasta: unidades, factor: factorActual });
      for (const s of segmentos) {
        const cuantas = s.hasta - s.desde + 1;
        if (cuantas <= 0) continue;
        const precio = s.factor === 1 ? base : por(base, s.factor);
        total += veces(precio, cuantas);
        partes.push(`${cuantas} × ${eur(precio, 6)}${s.factor !== 1 ? ` (desde la ${s.desde}.ª, × ${num(s.factor)})` : ''}`);
      }
      return {
        importe: total,
        desglose: [`${unidades} ${regla.unidad}(s)${gratis ? `, ${gratis} sin derechos` : ''}: ${partes.join(' + ')} = ${eur(total, 6)}`],
        avisos: [],
        calculado: true,
      };
    }

    case 'escala': {
      if (m.base == null || !Number.isFinite(m.base) || m.base < 0) return falta('falta la base');
      const base = micro(m.base);
      const minimo = micro(regla.minimo);
      const desglose: string[] = [`hasta ${eur(micro(regla.baseMinimo))}: ${eur(minimo, 6)}`];
      let total = minimo;
      let desde = micro(regla.baseMinimo);
      const avisos: string[] = [];
      for (const t of regla.tramos) {
        if (base <= desde) break;
        const tope = t.hasta == null ? base : base < micro(t.hasta) ? base : micro(t.hasta);
        const banda = tope - desde;
        const imp = porMil(banda, t.porMil);
        total += imp;
        desglose.push(`${eur(desde)} a ${eur(tope)} al ${num(t.porMil)} ‰: ${eur(imp, 6)}`);
        desde = t.hasta == null ? base : micro(t.hasta);
      }
      if (regla.baseLibre != null && base > micro(regla.baseLibre)) {
        const exceso = base - micro(regla.baseLibre);
        if (m.importePactado != null) {
          total += micro(m.importePactado);
          desglose.push(`exceso de ${eur(exceso)} sobre ${eur(micro(regla.baseLibre))}: ${eur(micro(m.importePactado), 6)} pactados`);
        } else if (regla.excesoPorMil != null) {
          const imp = porMil(exceso, regla.excesoPorMil);
          total += imp;
          desglose.push(`exceso de ${eur(exceso)} al ${num(regla.excesoPorMil)} ‰ (orientativo): ${eur(imp, 6)}`);
          avisos.push(`La base supera ${eur(micro(regla.baseLibre))}: el exceso se pacta libremente; se ha tomado el ${num(regla.excesoPorMil)} ‰ como orientativo.`);
        } else {
          avisos.push(`La base supera ${eur(micro(regla.baseLibre))}: el exceso se pacta libremente y no está calculado.`);
        }
      }
      return { importe: total, desglose, avisos, calculado: true };
    }

    case 'segunBase': {
      if (m.base == null || !Number.isFinite(m.base) || m.base < 0) return falta('falta la base');
      let elegida = regla.variantes[0];
      for (const v of regla.variantes) if (m.base >= v.desde) elegida = v;
      const r = aplicarRegla(elegida.regla, m, buscar, profundidad + 1);
      return { ...r, desglose: [`escala desde ${num(elegida.desde)} €`, ...r.desglose] };
    }

    case 'tramosFijos': {
      if (m.base == null || !Number.isFinite(m.base) || m.base < 0) return falta('falta la cuantía');
      for (const t of regla.tramos) {
        if (m.base <= t.hasta) return { importe: micro(t.importe), desglose: [`cuantía hasta ${num(t.hasta)} €: ${eur(micro(t.importe), 6)}`], avisos: [], calculado: true };
      }
      const ultimo = regla.tramos[regla.tramos.length - 1];
      let total = micro(ultimo.importe);
      const desglose = [`cuantía de más de ${num(ultimo.hasta)} €: ${eur(total, 6)}`];
      if (regla.exceso) {
        // «por cada 601,01 euros de exceso o fracción»
        const exceso = micro(m.base) - micro(ultimo.hasta);
        const cada = micro(regla.exceso.cada);
        const n = Number((exceso + cada - BigInt(1)) / cada);
        const imp = veces(micro(regla.exceso.importe), n);
        total += imp;
        desglose.push(`${n} × ${eur(micro(regla.exceso.importe), 6)} por cada ${num(regla.exceso.cada)} € de exceso o fracción: ${eur(imp, 6)}`);
      }
      return { importe: total, desglose, avisos: [], calculado: true };
    }

    case 'derivado': {
      const otra = buscar(regla.sobre);
      if (!otra) return falta(`el apartado ${regla.sobre}, del que deriva, no está en el catálogo`);
      const r = aplicarRegla(otra, m, buscar, profundidad + 1);
      let imp = r.importe;
      const desglose = [`como el ${regla.sobre}: ${r.desglose.join('; ')}`];
      if (regla.factor != null && regla.factor !== 1) {
        imp = por(imp, regla.factor);
        desglose.push(`× ${num(regla.factor)}: ${eur(imp, 6)}`);
      }
      if (regla.reduccionPct) {
        imp = max(BigInt(0), imp - pct(imp, regla.reduccionPct));
        desglose.push(`reducción del ${num(regla.reduccionPct)} %: ${eur(imp, 6)}`);
      }
      return { importe: imp, desglose, avisos: r.avisos, calculado: r.calculado };
    }
  }
}

function falta(motivo: string): Resultado {
  return { importe: BigInt(0), desglose: [], avisos: [motivo], calculado: false };
}
