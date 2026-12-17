// Los datos derivados de INTERVINIENTE (0.3.19, Carles, 20-nov-2026): la nacionalidad española de quien se identifica
// con DNI, deducida; el país de residencia fiscal por el domicilio, sólo propuesto.
import { describe, it, expect } from 'vitest';
import { derivar, resolverRequisitos } from '../src/motor';
import type { DerivadoDef, NodoTipo, RepositorioRequisitos } from '../src/puerto';
import { regla, cond, repo, TIPOS_OBJETO } from './ayuda';

const DNI = '^([0-9]{8}|[KLkl][0-9]{7})[A-Za-z]$';
const NACIONALIDAD: DerivadoDef = {
  fact: 'SUJETO.NACIONALIDAD',
  tramos: [{ valor: 'ESP', porQue: 'Se identifica con DNI.', si: [
    { fact: 'SUJETO.TIPO_DOCUMENTO', op: 'EQ', valor: 'NIF', scopeRol: null, paraTipo: null },
    { fact: 'SUJETO.NUM_DOCUMENTO', op: 'MATCHES', valor: DNI, scopeRol: null, paraTipo: null },
  ] }],
};
const RESIDENCIA: DerivadoDef = {
  fact: 'SUJETO.PAIS_RESIDENCIA_FISCAL',
  tramos: [{ valor: 'España', porQue: 'Reside habitualmente en España.', propone: true, si: [
    { fact: 'SUJETO.RESIDENCIA_HABITUAL_EN_ESPANA', op: 'EQ', valor: true, scopeRol: null, paraTipo: null },
  ] }],
};
const s = (id: string, hechos: Record<string, unknown>) => ({ id, rol: 'VENDEDOR', tipo: 'PERSONA_FISICA', hechos });

describe('derivar por interviniente', () => {
  it('sin `porSujeto`, como siempre: nada de SUJETO', () => {
    expect(derivar([NACIONALIDAD], { sujetos: [s('a', { TIPO_DOCUMENTO: 'NIF', NUM_DOCUMENTO: '12345678Z' })] }, {})).toEqual([]);
  });
  it('uno por cada uno: el del DNI es español; el del NIE, no se deduce; el del NIF «M» tampoco', () => {
    const r = derivar([NACIONALIDAD], { sujetos: [
      s('a', { TIPO_DOCUMENTO: 'NIF', NUM_DOCUMENTO: '12345678Z' }),
      s('b', { TIPO_DOCUMENTO: 'NIE', NUM_DOCUMENTO: 'X1234567L' }),
      s('c', { TIPO_DOCUMENTO: 'NIF', NUM_DOCUMENTO: 'M1234567L' }),
      s('d', { TIPO_DOCUMENTO: 'NIF', NUM_DOCUMENTO: 'L1234567L' }),
    ] }, {}, { porSujeto: true });
    expect(r.map((d) => [d.sujetoId, d.valor])).toEqual([['a', 'ESP'], ['d', 'ESP']]);
  });
  it('sin el número todavía: no se deduce (falta un dato)', () => {
    expect(derivar([NACIONALIDAD], { sujetos: [s('a', { TIPO_DOCUMENTO: 'NIF' })] }, {}, { porSujeto: true })).toEqual([]);
  });
  it('lo contestado de esa persona manda', () => {
    expect(derivar([NACIONALIDAD], { sujetos: [s('a', { TIPO_DOCUMENTO: 'NIF', NUM_DOCUMENTO: '12345678Z', NACIONALIDAD: 'FRA' })] }, {}, { porSujeto: true })).toEqual([]);
  });
  it('un tramo que propone sale marcado y no cuenta como sabido', () => {
    const r = derivar([RESIDENCIA], { sujetos: [s('a', { RESIDENCIA_HABITUAL_EN_ESPANA: true }), s('b', { RESIDENCIA_HABITUAL_EN_ESPANA: false })] }, {}, { porSujeto: true });
    expect(r).toEqual([{ fact: 'SUJETO.PAIS_RESIDENCIA_FISCAL', valor: 'España', porQue: 'Reside habitualmente en España.', sujetoId: 'a', propone: true }]);
  });
  it('MATCHES: un dato vacío no tiene formato; una expresión mal escrita no se finge sabida', () => {
    const MAL: DerivadoDef = { fact: 'SUJETO.X', tramos: [{ valor: 1, porQue: null, si: [{ fact: 'SUJETO.NUM_DOCUMENTO', op: 'MATCHES', valor: '([', scopeRol: null, paraTipo: null }] }] };
    expect(derivar([MAL], { sujetos: [s('a', { NUM_DOCUMENTO: '1' })] }, {}, { porSujeto: true })).toEqual([]);
    expect(derivar([NACIONALIDAD], { sujetos: [s('a', { TIPO_DOCUMENTO: 'NIF', NUM_DOCUMENTO: '' })] }, {}, { porSujeto: true })).toEqual([]);
  });
});

describe('resolverRequisitos con derivarPorSujeto', () => {
  const TIPOS_SUJETO: NodoTipo[] = [{ codigo: 'SUJETO', parentCodigo: null }, { codigo: 'PERSONA_FISICA', parentCodigo: 'SUJETO' }];
  const extranjero = regla({ codigo: 'R_EXT', condiciones: [cond('SUJETO', 'NACIONALIDAD', 'NE', 'ESP', { tipoDato: 'ENUM' })] });
  const conDerivados = (defs: DerivadoDef[]): RepositorioRequisitos => ({
    ...repo({ reglas: [extranjero], tiposObjeto: TIPOS_OBJETO, tiposSujeto: TIPOS_SUJETO }),
    async derivados() { return defs; },
  });
  const conDni = { sujetos: [s('a', { TIPO_DOCUMENTO: 'NIF', NUM_DOCUMENTO: '12345678Z' })] };
  it('la nacionalidad deducida decide la regla y no se pregunta', async () => {
    const r = await resolverRequisitos(conDerivados([NACIONALIDAD]), '0501', conDni, { derivarPorSujeto: true });
    expect(r.descartados.map((x) => x.codigo)).toEqual(['R_EXT']);
    expect(r.preguntas.map((p) => p.fact)).not.toContain('SUJETO.NACIONALIDAD');
  });
  it('sin la opción, como siempre: se pregunta', async () => {
    const r = await resolverRequisitos(conDerivados([NACIONALIDAD]), '0501', conDni);
    expect(r.preguntas.map((p) => p.fact)).toContain('SUJETO.NACIONALIDAD');
  });
  it('una propuesta no decide nada: se sigue preguntando', async () => {
    const PROP: DerivadoDef = { ...NACIONALIDAD, tramos: NACIONALIDAD.tramos.map((t) => ({ ...t, propone: true })) };
    const r = await resolverRequisitos(conDerivados([PROP]), '0501', conDni, { derivarPorSujeto: true });
    expect(r.preguntas.map((p) => p.fact)).toContain('SUJETO.NACIONALIDAD');
    expect(r.derivados).toEqual([expect.objectContaining({ sujetoId: 'a', propone: true })]);
  });
});

describe('el TIPO deducido es el tipo del interviniente (catálogo 1.3.25: la letra del NIF)', () => {
  const TIPOS_SUJETO: NodoTipo[] = [
    { codigo: 'SUJETO', parentCodigo: null }, { codigo: 'PERSONA_FISICA', parentCodigo: 'SUJETO' },
    { codigo: 'PERSONA_JURIDICA', parentCodigo: 'SUJETO' }, { codigo: 'SOCIEDAD_CAPITAL', parentCodigo: 'PERSONA_JURIDICA' },
    { codigo: 'SL', parentCodigo: 'SOCIEDAD_CAPITAL' },
  ];
  const TIPO: DerivadoDef = {
    fact: 'SUJETO.TIPO',
    tramos: [{ valor: 'SL', porQue: 'NIF con letra B.', si: [{ fact: 'SUJETO.NUM_DOCUMENTO', op: 'MATCHES', valor: '^[Bb]-?[0-9]{7}[0-9A-Ja-j]$', scopeRol: null, paraTipo: null }] }],
  };
  const junta = regla({ codigo: 'R_JUNTA', roles: [{ rolCodigo: null, sujetoTipoCodigo: 'SOCIEDAD_CAPITAL' }] });
  const conTipo = (): RepositorioRequisitos => ({
    ...repo({ reglas: [junta], tiposObjeto: TIPOS_OBJETO, tiposSujeto: TIPOS_SUJETO }),
    async derivados() { return [TIPO]; },
  });
  const sl = (tipo: string | null) => ({ sujetos: [{ id: 'v', rol: 'VENDEDOR', tipo, hechos: { NUM_DOCUMENTO: 'B46123456' } }] });
  it('sin tipo, la S.L. por su NIF entra en la regla de sociedades de capital', async () => {
    const r = await resolverRequisitos(conTipo(), '0501', sl(null), { derivarPorSujeto: true });
    expect(r.descartados.map((x) => x.codigo)).not.toContain('R_JUNTA');
    expect(r.firmes.map((x) => x.codigo)).toContain('R_JUNTA');
  });
  it('con un tipo más general (PERSONA_JURIDICA), se concreta; uno ajeno contestado manda', async () => {
    expect((await resolverRequisitos(conTipo(), '0501', sl('PERSONA_JURIDICA'), { derivarPorSujeto: true })).firmes.map((x) => x.codigo)).toContain('R_JUNTA');
    expect((await resolverRequisitos(conTipo(), '0501', sl('PERSONA_FISICA'), { derivarPorSujeto: true })).firmes.map((x) => x.codigo)).not.toContain('R_JUNTA');
  });
});

// 0.3.31 (Catálogo, 17-dic-2026): el TIPO deducido del NIF lo ven los datos del acto derivados después, sea cual sea
// el orden de las filas y aunque el caso presuma persona física.
describe('TIPO deducido del NIF → dato del acto', () => {
  const tipo = { fact: 'SUJETO.TIPO', tramos: [{ valor: 'SL', porQue: 'NIF B', si: [{ fact: 'SUJETO.NUM_DOCUMENTO', op: 'MATCHES', valor: '^[Bb]-?[0-9]{7}[0-9A-Ja-j]$' }] }] };
  const adq = { fact: 'ACTO.ADQUIRENTE_ES_ENTIDAD', tramos: [
    { valor: true, porQue: 'entidad', si: [{ fact: 'SUJETO.TIPO', op: 'IN', valor: ['PERSONA_JURIDICA', 'SL', 'SA'], scopeRol: 'ADQUIRENTE' }] },
    { valor: false, porQue: 'Todos PF', si: [{ fact: 'SUJETO.TIPO', op: 'IN', valor: ['PERSONA_FISICA', 'PF_POR_SI'], scopeRol: 'ADQUIRENTE' }] }] };
  const padres: Record<string, string> = { COMPRADOR: 'ADQUIRENTE' };
  const esUnRol = (r: string | null | undefined, e: string) => { let t = r; while (t) { if (t === e) return true; t = padres[t]; } return false; };
  const esUn = (t: string | null | undefined, e: string) => t === e || (e === 'PERSONA_JURIDICA' && ['SL', 'SA'].includes(String(t)));
  const hechos = { sujetos: [{ id: 'c', rol: 'COMPRADOR', hechos: { NUM_DOCUMENTO: 'B00000002' } }] };
  for (const [nombre, defs] of [['TIPO antes', [tipo, adq]], ['ACTO antes', [adq, tipo]]] as const) {
    for (const pres of [{ 'SUJETO.TIPO': 'PERSONA_FISICA' }, {}]) {
      it(`${nombre}, presunción ${JSON.stringify(pres)}: entidad`, () => {
        const r = derivar(defs as never, hechos, pres, { porSujeto: true, esUnRol, esUn });
        expect(r.find((d) => d.fact === 'ACTO.ADQUIRENTE_ES_ENTIDAD')?.valor).toBe(true);
      });
    }
  }
  it('un tipo más concreto que el que traía lo sustituye; uno distinto, no', () => {
    const conTipo = (t: string) => ({ sujetos: [{ id: 'c', rol: 'COMPRADOR', tipo: t, hechos: { NUM_DOCUMENTO: 'B00000002' } }] });
    const v = (t: string) => derivar([tipo, adq] as never, conTipo(t), {}, { porSujeto: true, esUnRol, esUn }).find((d) => d.fact === 'ACTO.ADQUIRENTE_ES_ENTIDAD')?.valor;
    expect(v('PERSONA_JURIDICA')).toBe(true);
    expect(v('PERSONA_FISICA')).toBe(false);
  });
});
