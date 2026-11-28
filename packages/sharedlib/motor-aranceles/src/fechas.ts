/**
 * Años «o fracción» de antigüedad, por calendario y no con 365,25 días (F8.0, Archivo: el 5.º aniversario exacto
 * doblaba y diez años cobraban once de custodia).
 */

/** «AAAA-MM-DD» o Date a { a, m, d } en UTC, sin horas. */
function partes(f: Date | string): { a: number; m: number; d: number } {
  if (typeof f === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(f);
    if (!m) throw new Error(`Fecha no válida: ${f}`);
    return { a: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
  }
  return { a: f.getUTCFullYear(), m: f.getUTCMonth() + 1, d: f.getUTCDate() };
}

/** Años completos entre `desde` y `hasta` (el aniversario cuenta como año cumplido). */
export function anyosCumplidos(desde: Date | string, hasta: Date | string): number {
  const a = partes(desde);
  const b = partes(hasta);
  let n = b.a - a.a;
  if (b.m < a.m || (b.m === a.m && b.d < a.d)) n -= 1;
  return Math.max(0, n);
}

/** ¿Ha pasado algo más que el aniversario exacto (un día al menos)? */
function pasaDelAniversario(desde: Date | string, hasta: Date | string, anyos: number): boolean {
  const a = partes(desde);
  const b = partes(hasta);
  const aniv = { a: a.a + anyos, m: a.m, d: a.d };
  return b.a > aniv.a || (b.a === aniv.a && (b.m > aniv.m || (b.m === aniv.m && b.d > aniv.d)));
}

/**
 * Años «o fracción»: diez años exactos son diez; diez años y un día, once. Desde el mismo día, cero.
 */
export function anyosOFraccion(desde: Date | string, hasta: Date | string): number {
  const n = anyosCumplidos(desde, hasta);
  return pasaDelAniversario(desde, hasta, n) ? n + 1 : n;
}

/** «Más de cinco años de antigüedad»: el aniversario exacto todavía no es «más de». */
export function masDeAnyos(desde: Date | string, hasta: Date | string, anyos: number): boolean {
  return pasaDelAniversario(desde, hasta, anyos);
}

/** Fecha como «AAAA-MM-DD». */
export function isoDia(f: Date | string): string {
  const p = partes(f);
  return `${p.a}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}
