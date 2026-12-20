/**
 * Condiciones de las reglas del catálogo sobre los hechos del caso, con lógica de tres valores: se cumple, no se
 * cumple o no se sabe (falta el hecho). Lo que no se sabe no se presume: la regla no se aplica y se dice qué falta.
 */
import type { Condicion, DefHecho } from './catalogo';

export type ValorHecho = boolean | string | number | number[] | null | undefined;
export type Veredicto = true | false | null;

/** Evalúa la condición. `null` = no se sabe; `faltan` recoge los hechos que harían falta. */
export function evaluar(c: Condicion, valor: (hecho: string) => ValorHecho, faltan: Set<string> = new Set()): Veredicto {
  if ('todas' in c) {
    let res: Veredicto = true;
    for (const x of c.todas) {
      const v = evaluar(x, valor, faltan);
      if (v === false) return false;
      if (v === null) res = null;
    }
    return res;
  }
  if ('alguna' in c) {
    let res: Veredicto = false;
    for (const x of c.alguna) {
      const v = evaluar(x, valor, faltan);
      if (v === true) return true;
      if (v === null) res = null;
    }
    return res;
  }
  if ('no' in c) {
    const v = evaluar(c.no, valor, faltan);
    return v === null ? null : !v;
  }
  // La opción de la notaría en un conmutador: la da el llamante como «conmutador:ID»; siempre se sabe.
  if ('conmutador' in c) return valor(`conmutador:${c.conmutador}`) === c.igual;
  const v = valor(c.hecho);
  if (v === null || v === undefined || v === '') {
    faltan.add(c.hecho);
    return null;
  }
  if ('igual' in c) return v === c.igual;
  if ('distinto' in c) return v !== c.distinto;
  if (typeof v !== 'number') return null;
  if ('menorIgual' in c) return v <= c.menorIgual;
  return v >= c.mayorIgual;
}

/** La condición en palabras, para la traza («es vivienda y m² útiles ≤ 90»). */
export function describir(c: Condicion, defs?: Map<string, DefHecho>): string {
  const n = (h: string) => defs?.get(h)?.pregunta ?? h;
  if ('todas' in c) return c.todas.map((x) => describir(x, defs)).join(' y ');
  if ('alguna' in c) return `(${c.alguna.map((x) => describir(x, defs)).join(' o ')})`;
  if ('no' in c) return `no (${describir(c.no, defs)})`;
  if ('conmutador' in c) return `criterio de la notaría «${c.conmutador}» = ${c.igual}`;
  if ('igual' in c) return typeof c.igual === 'boolean' ? `${n(c.hecho)}: ${c.igual ? 'sí' : 'no'}` : `${n(c.hecho)} = ${c.igual}`;
  if ('distinto' in c) return `${n(c.hecho)} ≠ ${c.distinto}`;
  if ('menorIgual' in c) return `${n(c.hecho)} ≤ ${c.menorIgual}`;
  return `${n(c.hecho)} ≥ ${c.mayorIgual}`;
}

/**
 * Pistas de regla de cálculo en un texto libre (notas de una fila): porcentajes, importes, «si», «salvo», «por cada»,
 * «mínimo», «máximo». Las usa el build del catálogo para no dejar en una nota una regla que el motor no aplica.
 */
export function pistasEnNotas(texto: string | null | undefined): string[] {
  if (!texto) return [];
  const pistas: [RegExp, string][] = [
    [/\d+(?:[.,]\d+)?\s*%/g, 'porcentaje'],
    [/\d+(?:[.,]\d+)*\s*(?:€|euros?\b)/gi, 'importe'],
    [/\b(si|salvo|excepto|cuando|sólo si|solo si)\b/gi, 'condición'],
    [/\bpor cada\b|\btantas bases\b|\bun juego de derechos por cada\b/gi, 'multiplicidad'],
    [/\bm[íi]nimo\b|\bm[áa]ximo\b/gi, 'mínimo o máximo'],
  ];
  const out: string[] = [];
  for (const [re, nombre] of pistas) {
    const m = texto.match(re);
    if (m) out.push(`${nombre}: ${[...new Set(m.map((x) => x.trim()))].slice(0, 4).join(', ')}`);
  }
  return out;
}
