// VIGENCIA de las reglas (0.3.32, 23-dic-2026). La Ley 6/2026 del suelo de la Comunitat Valenciana entra en vigor el
// 15-ene-2027: sus reglas se cargan ya, pero no se sirven a un acto autorizado antes. Fecha de referencia: la de
// autorización si se conoce; si no, la que pase la app; si no, hoy. Y GT/GTE/LT/LTE comparan fechas.
import { describe, it, expect } from 'vitest';
import { resolverRequisitos, aFechaIso, reglaVigente, evaluar, type Cond } from '../src/motor';
import { regla, cond, repo, TIPOS_OBJETO, TIPOS_SUJETO } from './ayuda';

const BASE = { tiposObjeto: TIPOS_OBJETO, tiposSujeto: TIPOS_SUJETO };
const VALENCIA = regla({ codigo: 'CV_SUELO', ccaaCodigo: 'CV', vigenteDesde: '2027-01-15', vigenteHasta: null });
const TEMPORAL = regla({ codigo: 'TEMPORAL', vigenteDesde: '2026-10-08', vigenteHasta: '2030-12-31' });
const SIEMPRE = regla({ codigo: 'DNI' });
const reglas = [VALENCIA, TEMPORAL, SIEMPRE];
const codigos = (r: Awaited<ReturnType<typeof resolverRequisitos>>) => r.firmes.map((x) => x.codigo).sort();

describe('aFechaIso', () => {
  it('ISO, ISO con hora, Date y española', () => {
    expect(aFechaIso('2027-01-15')).toBe('2027-01-15');
    expect(aFechaIso('2027-01-15T10:00:00.000Z')).toBe('2027-01-15');
    expect(aFechaIso(new Date(Date.UTC(2027, 0, 15)))).toBe('2027-01-15');
    expect(aFechaIso('15/01/2027')).toBe('2027-01-15');
    expect(aFechaIso('5-1-2027')).toBe('2027-01-05');
  });
  it('lo que no es una fecha válida: null', () => {
    for (const v of ['2027-02-30', '31/02/2027', '250000', 250000, '', null, undefined, 'mañana']) expect(aFechaIso(v)).toBeNull();
  });
});

describe('reglaVigente', () => {
  it('desde y hasta son días incluidos', () => {
    expect(reglaVigente(TEMPORAL, '2026-10-07')).toBe(false);
    expect(reglaVigente(TEMPORAL, '2026-10-08')).toBe(true);
    expect(reglaVigente(TEMPORAL, '2030-12-31')).toBe(true);
    expect(reglaVigente(TEMPORAL, '2031-01-01')).toBe(false);
  });
  it('sin fechas (o un repositorio viejo que no las lee) rige siempre', () => {
    expect(reglaVigente(SIEMPRE, '1990-01-01')).toBe(true);
    expect(reglaVigente({}, '2099-12-31')).toBe(true);
  });
});

describe('resolverRequisitos con vigencia', () => {
  it('manda la fecha de autorización del acto', async () => {
    const antes = await resolverRequisitos(repo({ ...BASE, reglas }), '0501', { acto: { FECHA_AUTORIZACION: '2027-01-14' } }, { ccaaCodigo: 'CV' });
    expect(codigos(antes)).toEqual(['DNI', 'TEMPORAL']);
    expect(antes.diagnostico.descartadasPorVigencia).toBe(1);
    expect(antes.diagnostico.fechaReferencia).toBe('2027-01-14');
    expect(antes.diagnostico.fechaReferenciaOrigen).toBe('autorizacion');

    const despues = await resolverRequisitos(repo({ ...BASE, reglas }), '0501', { acto: { FECHA_AUTORIZACION: '15/01/2027' } }, { ccaaCodigo: 'CV' });
    expect(codigos(despues)).toEqual(['CV_SUELO', 'DNI', 'TEMPORAL']);
  });

  it('sin fecha de autorización: la de la opción, y si no, hoy', async () => {
    const opc = await resolverRequisitos(repo({ ...BASE, reglas }), '0501', {}, { ccaaCodigo: 'CV', fechaReferencia: '2031-06-01' });
    expect(codigos(opc)).toEqual(['CV_SUELO', 'DNI']);
    expect(opc.diagnostico.fechaReferenciaOrigen).toBe('opcion');

    const hoy = await resolverRequisitos(repo({ ...BASE, reglas }), '0501', {}, { ccaaCodigo: 'CV' });
    expect(hoy.diagnostico.fechaReferenciaOrigen).toBe('hoy');
    expect(hoy.diagnostico.fechaReferencia).toBe(new Date().toISOString().slice(0, 10));
  });

  it('una fecha de autorización ilegible no cuenta: cae a la opción', async () => {
    const r = await resolverRequisitos(repo({ ...BASE, reglas }), '0501', { acto: { FECHA_AUTORIZACION: 'pendiente' } }, { ccaaCodigo: 'CV', fechaReferencia: '2027-02-01' });
    expect(r.diagnostico.fechaReferenciaOrigen).toBe('opcion');
    expect(codigos(r)).toEqual(['CV_SUELO', 'DNI', 'TEMPORAL']);
  });
});

describe('GT/GTE/LT/LTE con fechas', () => {
  const ambitoDe = (f: string) => f.split('.')[0];
  const c = (op: string, valor: unknown): Cond => ({ fact: 'ACTO.FECHA_AUTORIZACION', operador: op, valor, scopeRolCodigo: null, grupo: 0 });
  const ev = (op: string, esperado: unknown, fecha: unknown) =>
    evaluar([c(op, esperado)], { acto: { FECHA_AUTORIZACION: fecha } }, ambitoDe).valor;

  it('compara como fechas, también en formato español', () => {
    expect(ev('GTE', '2027-01-15', '2027-01-15')).toBe(true);
    expect(ev('GT', '2027-01-15', '2027-01-15')).toBe(false);
    expect(ev('LT', '2027-01-15', '14/01/2027')).toBe(true);
    expect(ev('LTE', '2027-01-15', '2027-01-16')).toBe(false);
  });
  it('una fecha contra algo que no lo es: no se sabe', () => {
    expect(ev('GTE', '2027-01-15', 'pronto')).toBeNull();
  });
  it('los números siguen como siempre', async () => {
    const r = await resolverRequisitos(
      repo({ ...BASE, reglas: [regla({ codigo: 'ITP', condiciones: [cond('ACTO', 'PRECIO', 'GT', 100000, { tipoDato: 'NUMERO' })] })] }),
      '0501', { acto: { PRECIO: 150000 } },
    );
    expect(r.firmes.map((x) => x.codigo)).toEqual(['ITP']);
  });
});
