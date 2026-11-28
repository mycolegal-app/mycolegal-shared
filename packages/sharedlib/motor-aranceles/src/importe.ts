/**
 * Aritmética exacta de la minuta.
 *
 * Los importes se llevan en millonésimas de euro (`bigint`), que son los seis decimales con que el BOE da las cifras
 * del Arancel. Cada operación intermedia se redondea a seis decimales, al alza desde 5, y sólo la suma de cada bloque de
 * la minuta se redondea al céntimo (Javier, Nº 98 y 100; Instrucción DGRN de 22-5-2002, art. 6). Nada de coma flotante:
 * con `Math.round(x * 100) / 100` un «x,xx5» mal representado redondea hacia abajo.
 */

/** Importe en millonésimas de euro. */
export type Micro = bigint;

const ESCALA = BigInt(1000000);

/** Un número decimal exacto como fracción n/10^k, leído de su representación en texto. */
interface Fraccion {
  n: bigint;
  d: bigint;
}

function fraccion(valor: number | string): Fraccion {
  const s = typeof valor === 'number' ? numeroATexto(valor) : valor.trim().replace(',', '.');
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) throw new Error(`Cantidad no válida: ${valor}`);
  const dec = m[3] ?? '';
  const n = BigInt(m[2] + dec) * (m[1] === '-' ? -BigInt(1) : BigInt(1));
  return { n, d: BigInt(10) ** BigInt(dec.length) };
}

function numeroATexto(v: number): string {
  if (!Number.isFinite(v)) throw new Error(`Cantidad no válida: ${v}`);
  // toString da la representación decimal más corta que vuelve al mismo número: 90.151816 → «90.151816».
  const s = String(v);
  if (!/e/i.test(s)) return s;
  return v.toFixed(12).replace(/0+$/, '').replace(/\.$/, '');
}

/** División entera con redondeo al alza desde 5 (simétrico para los negativos). */
function dividir(n: bigint, d: bigint): bigint {
  if (d < BigInt(0)) {
    n = -n;
    d = -d;
  }
  const neg = n < BigInt(0);
  const a = neg ? -n : n;
  const q = (a * BigInt(2) + d) / (BigInt(2) * d);
  return neg ? -q : q;
}

/** Euros (número o texto con hasta muchos decimales) a millonésimas, redondeando a seis decimales. */
export function micro(euros: number | string): Micro {
  const f = fraccion(euros);
  return dividir(f.n * ESCALA, f.d);
}

/** Importe × factor (un número decimal: 0,0045, 0,95, 2…), redondeado a seis decimales. */
export function por(importe: Micro, factor: number | string): Micro {
  const f = fraccion(factor);
  return dividir(importe * f.n, f.d);
}

/** Importe × entero (unidades: folios, firmas, años…), exacto. */
export function veces(importe: Micro, n: number): Micro {
  if (!Number.isInteger(n)) throw new Error(`Unidades no enteras: ${n}`);
  return importe * BigInt(n);
}

/** Porcentaje de un importe: pct(1000, 25) = 250. */
export function pct(importe: Micro, porcentaje: number): Micro {
  const f = fraccion(porcentaje);
  return dividir(importe * f.n, f.d * BigInt(100));
}

/** Por mil de un importe: porMil(base, 4.5). */
export function porMil(importe: Micro, tipo: number): Micro {
  const f = fraccion(tipo);
  return dividir(importe * f.n, f.d * BigInt(1000));
}

/** Redondeo al céntimo, al alza desde 5. Devuelve millonésimas (múltiplo de 10.000). */
export function alCentimo(importe: Micro): Micro {
  return dividir(importe, BigInt(10000)) * BigInt(10000);
}

export const max = (a: Micro, b: Micro): Micro => (a > b ? a : b);
export const min = (a: Micro, b: Micro): Micro => (a < b ? a : b);
export const suma = (xs: Micro[]): Micro => xs.reduce((a, b) => a + b, BigInt(0));

/** Millonésimas a euros como número, para mostrar o guardar (con seis decimales exactos). */
export function euros(importe: Micro): number {
  return Number(aTexto(importe, 6));
}

/** Millonésimas a texto con `decimales` (2 o 6), sin pérdida. */
export function aTexto(importe: Micro, decimales: 2 | 6 = 6): string {
  const v = decimales === 2 ? alCentimo(importe) : importe;
  const neg = v < BigInt(0);
  const a = neg ? -v : v;
  const ent = a / ESCALA;
  const frac = (a % ESCALA).toString().padStart(6, '0').slice(0, decimales);
  return `${neg ? '-' : ''}${ent}.${frac}`;
}

/** «1.234,56 €», para las frases del desglose. */
export function formatoEur(importe: Micro, decimales: 2 | 6 = 2): string {
  const [ent, frac] = aTexto(importe, decimales).split('.');
  const neg = ent.startsWith('-');
  const digitos = neg ? ent.slice(1) : ent;
  const miles = digitos.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${neg ? '−' : ''}${miles},${frac} €`;
}
