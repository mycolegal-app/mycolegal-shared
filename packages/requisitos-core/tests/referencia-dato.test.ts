// Comparar un dato con OTRO dato × factor (0.3.29, 15-dic-2026): RDL 29/2026 art. 1, el precio de una adquisición por
// una entidad no baja del 70 % del valor de tasación de mercado. Genérico: GT, GTE, LT, LTE, EQ y NE. Si falta uno de
// los dos datos, la condición no se sabe y se pregunta lo que falta: nunca un «cumple» por defecto.
import { describe, it, expect } from 'vitest';
import { derivar, evaluar, aNumero, type Cond } from '../src/motor';
import type { DerivadoDef } from '../src/puerto';

const REF = { fact: 'OBJETO.VALOR_TASACION_MERCADO', factor: 0.7 };
const c = (op: string, valor: unknown = REF, fact = 'ACTO.PRECIO') => ({ fact, op, valor, scopeRol: null, paraTipo: null });

/** ACTO.CUMPLE_70_TASACION tal como lo escribiría Catálogo. */
const CUMPLE_70: DerivadoDef = {
  fact: 'ACTO.CUMPLE_70_TASACION',
  tramos: [
    { valor: true, porQue: 'precio ≥ 70 % de la tasación', si: [c('GTE')] },
    { valor: false, porQue: 'precio < 70 % de la tasación', si: [c('LT')] },
  ],
};
const ambitoDe = (f: string) => f.split('.')[0];
const piso = (tasacion?: unknown, id = 'b1') => ({ id, tipo: 'VIVIENDA', hechos: tasacion === undefined ? {} : { VALOR_TASACION_MERCADO: tasacion } });
const cumple = (precio: unknown, objetos: ReturnType<typeof piso>[], pres: Record<string, unknown> = {}) =>
  derivar([CUMPLE_70], { acto: precio === undefined ? {} : { PRECIO: precio }, objetos, sujetos: [] }, pres)[0]?.valor ?? null;

describe('condición contra otro dato × factor', () => {
  it('precio justo en el 70 %: cumple', () => {
    expect(cumple(70_000, [piso(100_000)])).toBe(true);
  });
  it('precio por debajo del 70 %: no cumple', () => {
    expect(cumple(69_999.99, [piso(100_000)])).toBe(false);
  });
  it('importes como texto con miles y decimales', () => {
    expect(cumple('210.000,00', [piso('300.000')])).toBe(true);
    expect(cumple('209.999,99', [piso('300.000')])).toBe(false);
  });
  it('sin tasación: no se deriva nada (se pregunta), nunca «cumple»', () => {
    expect(cumple(70_000, [piso()])).toBeNull();
  });
  it('sin precio: no se deriva nada', () => {
    expect(cumple(undefined, [piso(100_000)])).toBeNull();
  });
  it('sin bienes: tampoco', () => {
    expect(cumple(70_000, [])).toBeNull();
  });
  it('sin bienes, con la tasación presumida por el caso: se usa', () => {
    expect(cumple(70_000, [], { 'OBJETO.VALOR_TASACION_MERCADO': 100_000 })).toBe(true);
  });
  it('dos bienes con tasaciones distintas: no hay «la» tasación, no se sabe', () => {
    expect(cumple(70_000, [piso(100_000, 'b1'), piso(90_000, 'b2')])).toBeNull();
  });
  it('dos bienes con la misma tasación: se usa', () => {
    expect(cumple(70_000, [piso(100_000, 'b1'), piso(100_000, 'b2')])).toBe(true);
  });
  it('un importe que no es un número: no se sabe', () => {
    expect(cumple('setenta mil', [piso(100_000)])).toBeNull();
  });
  it('lo que falta se pregunta: el otro dato si el propio se sabe; los dos si faltan los dos', () => {
    const conds = (op: string): Cond[] => [{ fact: 'ACTO.PRECIO', operador: op, valor: REF, scopeRolCodigo: null, grupo: 0 }];
    expect(evaluar(conds('GTE'), { acto: { PRECIO: 1 }, objetos: [piso()] }, ambitoDe).faltan).toEqual(['OBJETO.VALOR_TASACION_MERCADO']);
    expect(evaluar(conds('GTE'), { acto: {}, objetos: [piso()] }, ambitoDe).faltan.sort()).toEqual(['ACTO.PRECIO', 'OBJETO.VALOR_TASACION_MERCADO']);
    expect(evaluar(conds('GTE'), { acto: {}, objetos: [piso(100)] }, ambitoDe).faltan).toEqual(['ACTO.PRECIO']);
  });
  it('referencia del mismo bien: se compara dentro de cada bien', () => {
    const conds: Cond[] = [{ fact: 'OBJETO.PRECIO_BIEN', operador: 'LT', valor: REF, scopeRolCodigo: null, grupo: 0 }];
    const b = (precio: number, tas: number, id: string) => ({ id, tipo: 'VIVIENDA', hechos: { PRECIO_BIEN: precio, VALOR_TASACION_MERCADO: tas } });
    // «algún bien por debajo del 70 % de SU tasación»
    expect(evaluar(conds, { objetos: [b(80, 100, 'a'), b(50, 100, 'b')] }, ambitoDe).valor).toBe(true);
    expect(evaluar(conds, { objetos: [b(80, 100, 'a'), b(75, 100, 'b')] }, ambitoDe).valor).toBe(false);
  });
  it('los demás operadores', () => {
    const r = (op: string, precio: number) =>
      evaluar([{ fact: 'ACTO.PRECIO', operador: op, valor: { dato: 'ACTO.OTRO', factor: 2 }, scopeRolCodigo: null, grupo: 0 }],
        { acto: { PRECIO: precio, OTRO: 50 } }, ambitoDe).valor;
    expect([r('GT', 101), r('GT', 100), r('LTE', 100), r('LT', 100), r('EQ', 100), r('NE', 100), r('NE', 99)])
      .toEqual([true, false, true, false, true, false, true]);
    // sin factor: ×1
    expect(evaluar([{ fact: 'ACTO.PRECIO', operador: 'EQ', valor: { dato: 'ACTO.OTRO' }, scopeRolCodigo: null, grupo: 0 }],
      { acto: { PRECIO: 50, OTRO: 50 } }, ambitoDe).valor).toBe(true);
    // un operador que no es de comparación con una referencia: no se sabe
    expect(evaluar([{ fact: 'ACTO.PRECIO', operador: 'IN', valor: { dato: 'ACTO.OTRO' }, scopeRolCodigo: null, grupo: 0 }],
      { acto: { PRECIO: 50, OTRO: 50 } }, ambitoDe).valor).toBeNull();
  });
  it('aNumero', () => {
    expect([aNumero(5), aNumero('1.234.567,89'), aNumero('1.234'), aNumero('1234.5'), aNumero('12 €'), aNumero(''), aNumero(true)])
      .toEqual([5, 1234567.89, 1234, 1234.5, 12, null, null]);
  });
});

// 0.3.30 (16-dic-2026, regresión de Catálogo): en 0.3.29 la rama «sin candidatos» leía el valor propio con
// `conPresuncion` aunque el dato no existiera (ex === false) y lo anotaba como presumido: GLOBAL-R151 salía «decidido
// por presunción [SUJETO.MODO_ACTUACION_REPRESENTANTE]» en 290 actos sin cambiar el resultado.
describe('traza de presunciones sin candidatos', () => {
  it('un dato que no existe no cuenta como decidido por presunción', () => {
    const conds: Cond[] = [{ fact: 'SUJETO.MODO_ACTUACION_REPRESENTANTE', operador: 'EQ', valor: 'MANDATO_VERBAL', scopeRolCodigo: null, grupo: 0 }];
    const existencias = new Map([['SUJETO.MODO_ACTUACION_REPRESENTANTE', {
      si: [{ fact: 'SUJETO.ES_REPRESENTANTE', op: 'EQ', valor: true }] as never, preguntable: false,
    }]]);
    const pres = { 'SUJETO.MODO_ACTUACION_REPRESENTANTE': 'ACREDITADA', 'SUJETO.ES_REPRESENTANTE': false };
    const r = evaluar(conds, { acto: {}, sujetos: [], objetos: [] }, ambitoDe, pres, undefined, undefined, {}, undefined, existencias);
    expect(r.valor).toBe(false);
    expect(r.presumidos).toEqual([]);
  });
});
