// F5.1 (plan REQ_CATALOGO_IUI, 10-oct-2026): el XML del Índice Único desde un modelo, para
// cualquier acto, validado contra el XSD IU2007 del CTN con `xmllint` (si está instalado).
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { serializarIui, esquemaIuiPara, fechaIso, decimalXsd, type ModeloIui } from '../src/iui/modelo';

const XSD = resolve(__dirname, 'fixtures/iui-xsd/documentos_notariales.xsd');
const XSD_V0123 = resolve(__dirname, 'fixtures/iui-xsd-v0123/documento_notarial.xsd');
const hayXmllint = (() => { try { execFileSync('xmllint', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; } })();

function valida(xml: string, xsd = XSD): string {
  const f = join(mkdtempSync(join(tmpdir(), 'iui-')), 'doc.xml');
  writeFileSync(f, xml);
  try { execFileSync('xmllint', ['--noout', '--schema', xsd, f], { stdio: 'pipe' }); return 'ok'; }
  catch (e) { return String((e as { stderr?: Buffer }).stderr ?? e); }
}

const compraventa: ModeloIui = {
  documento: [{ ruta: 'FEC_AUT', valor: '10/10/2026' }, { ruta: 'NUM_DOC', valor: '1234' }, { ruta: 'TIP_DOC', valor: '1' }],
  sujetos: [
    { id: 1, entradas: [{ ruta: 'TIP_COM', valor: '1' }, { ruta: 'TIP_PER', valor: '1' }, { ruta: 'PRE_REP', valor: '1' }, { ruta: 'PER/NOM', valor: 'Juan' }, { ruta: 'PER/ESTADO_CIVIL', valor: '2' }] },
    { id: 2, entradas: [{ ruta: 'TIP_PER', valor: '1' }, { ruta: 'TIP_COM', valor: '1' }, { ruta: 'PER/NOM', valor: 'Ana' }] },
  ],
  objetos: [{ id: 1, entradas: [{ ruta: 'TIP_OBJ', valor: '1' }] }],
  operaciones: [{
    acto: '0501', entradas: [{ ruta: 'CUAS_OPE/CUA_OPE', valor: '250.000,00' }],
    clases: [{ sujetos: [1] }, { sujetos: [2] }],
    objetos: [{ objeto: 1, entradas: [], clases: [[{ sujeto: 1, entradas: [{ ruta: 'DER/CLA_DER', valor: '1' }] }], [{ sujeto: 2, entradas: [] }]] }],
  }],
};

describe('el XML del IUI desde el modelo', () => {
  it('en el orden del XSD, con fechas e importes como los quiere', () => {
    const { xml, avisos } = serializarIui(compraventa);
    expect(xml).toContain('<FEC_AUT>2026-10-10</FEC_AUT>');
    expect(xml).toContain('<CUA_OPE>250000.00</CUA_OPE>');
    // El orden del XSD, no el de escritura: IDE_SUJ antes que TIP_COM y TIP_PER antes que PER.
    const suj = xml.slice(xml.indexOf('<SUJ>'), xml.indexOf('</SUJ>'));
    expect(suj.indexOf('<IDE_SUJ>')).toBeLessThan(suj.indexOf('<TIP_COM>'));
    expect(suj.indexOf('<PRE_REP>')).toBeLessThan(suj.indexOf('<PER>'));
    // La operación cita a los sujetos por su id, en su clase.
    expect(xml).toMatch(/<PRI_CLA_OTOS>\s*<PRI_CLA_OTO>\s*<ID_SUJ>1<\/ID_SUJ>/);
    expect(xml).toMatch(/<SEG_CLA_OTOS>\s*<SEG_CLA_OTO>\s*<ID_SUJ>2<\/ID_SUJ>/);
    expect(avisos.filter((a) => !a.startsWith('falta'))).toEqual([]);
  });

  it.skipIf(!hayXmllint)('valida contra el XSD IU2007 del CTN', () => {
    const { xml, avisos } = serializarIui(compraventa);
    expect(avisos.filter((a) => a.startsWith('falta'))).toEqual([]);
    expect(valida(xml)).toBe('ok');
  });

  it('lo que no vale se descarta y se avisa, y no rompe el XML', () => {
    const m: ModeloIui = { documento: [], sujetos: [{ id: 1, entradas: [
      { ruta: 'TIP_PER', valor: '7' },           // código que no existe
      { ruta: 'PER/NO_EXISTE', valor: 'x' },     // ruta que no existe
      { ruta: 'PER', valor: 'x' },               // no es hoja
    ] }], objetos: [], operaciones: [] };
    const { xml, avisos } = serializarIui(m);
    expect(avisos.some((a) => /«7» no vale para TIP_PER/.test(a))).toBe(true);
    expect(avisos.some((a) => /NO_EXISTE.*no existe/.test(a))).toBe(true);
    expect(avisos.some((a) => /«PER» no lleva valor/.test(a))).toBe(true);
    expect(xml).not.toContain('TIP_PER');
    if (hayXmllint) expect(valida(xml)).toBe('ok');
  });

  it('de una elección del XSD va una sola rama', () => {
    const m: ModeloIui = { documento: [], sujetos: [], objetos: [{ id: 1, entradas: [
      { ruta: 'FIN_URB/REF_CAT', valor: '0123456DF2902S0001AB' }, { ruta: 'FIN_RUS/REF_CAT', valor: 'X' },
    ] }], operaciones: [] };
    const { avisos } = serializarIui(m);
    expect(avisos.some((a) => /se excluyen/.test(a))).toBe(true);
  });

  it('fechas e importes', () => {
    expect([fechaIso('1/2/2026'), fechaIso('2026-02-01'), fechaIso('ayer')]).toEqual(['2026-02-01', '2026-02-01', null]);
    expect([decimalXsd('250.000,50'), decimalXsd('1200'), decimalXsd('12,5'), decimalXsd('mucho')]).toEqual(['250000.50', '1200', '12.5', null]);
  });
});

describe('las restricciones del XSD', () => {
  it('un valor que no las cumple se descarta y se avisa: el XML sigue validando', () => {
    const m: ModeloIui = { documento: [{ ruta: 'COD_MUN', valor: 'Sabadell' }], sujetos: [], objetos: [{ id: 1, entradas: [
      { ruta: 'TIP_OBJ', valor: '1' }, { ruta: 'FIN_URB/FIN_URB_IDE/NUM_FIN', valor: 'e2e' }, { ruta: 'FIN_URB/FIN_URB_IDE/REF_CAT', valor: '0123456DF2902S0001AB' },
    ] }], operaciones: [] };
    const { xml, avisos } = serializarIui(m);
    expect(avisos.some((a) => /«Sabadell» no vale para COD_MUN/.test(a))).toBe(true);
    expect(avisos.some((a) => /«e2e» no vale para NUM_FIN/.test(a))).toBe(true);
    expect(xml).not.toContain('NUM_FIN');
    if (hayXmllint) expect(valida(xml)).toBe('ok');
  });
  it('códigos de sólo dígitos: sin ordinales ni puntos, y con ceros a la izquierda si la longitud es fija', () => {
    const m: ModeloIui = { documento: [], sujetos: [], objetos: [{ id: 1, entradas: [
      { ruta: 'TIP_OBJ', valor: '1' }, { ruta: 'FIN_URB/FIN_URB_IDE/NUM_FIN', valor: '45.678' }, { ruta: 'FIN_URB/FIN_URB_IDE/SEC', valor: '2ª' },
    ] }], operaciones: [] };
    const { xml, avisos } = serializarIui(m);
    expect(avisos).toEqual([]);
    expect(xml).toContain('<NUM_FIN>045678</NUM_FIN>');
    expect(xml).toContain('<SEC>02</SEC>');
    // «123 bis» no es un número de finca: se sigue descartando.
    expect(serializarIui({ ...m, objetos: [{ id: 1, entradas: [{ ruta: 'TIP_OBJ', valor: '1' }, { ruta: 'FIN_URB/FIN_URB_IDE/NUM_FIN', valor: '123 bis' }] }] }).avisos.length).toBe(1);
    if (hayXmllint) expect(valida(xml)).toBe('ok');
  });
});

// XSD v01.23 del CTN (sep-2026): raíz DOC_NOT (un documento por fichero, sin GEN_DAT), datos del préstamo
// hipotecario y finca arrendada (18-dic-2026).
describe('XSD v01.23 del CTN', () => {
  const hipoteca: ModeloIui = {
    ...compraventa,
    objetos: [{ id: 1, entradas: [{ ruta: 'TIP_OBJ', valor: '1' }, { ruta: 'FIN_URB/ARRENDADO', valor: '1' }] }],
    operaciones: [{
      acto: '1203',
      entradas: [
        { ruta: 'PRESTAMO_GARANTIA_REAL_HIPOT/TIN', valor: '2,95' },
        { ruta: 'PRESTAMO_GARANTIA_REAL_HIPOT/TAE', valor: '3,12' },
        { ruta: 'PRESTAMO_GARANTIA_REAL_HIPOT/CARACT_TIPO_INTERES', valor: '2' },
        { ruta: 'PRESTAMO_GARANTIA_REAL_HIPOT/INDICES_REF/INDICE_REF[1]', valor: '1' },
        { ruta: 'PRESTAMO_GARANTIA_REAL_HIPOT/MONEDA', valor: '1' },
        { ruta: 'PRESTAMO_GARANTIA_REAL_HIPOT/PERIODO_AMORT', valor: '360' },
        { ruta: 'PRESTAMO_GARANTIA_REAL_HIPOT/SISTEMA_AMORT', valor: '1' },
        { ruta: 'PRESTAMO_GARANTIA_REAL_HIPOT/EXIST_PER_CARENCIA', valor: '0' },
        { ruta: 'PRESTAMO_GARANTIA_REAL_HIPOT/TIPOS_BONIFICACIONES/TIPO_BONIFICACION[1]/TIPO_BONIF', valor: '1' },
        { ruta: 'PRESTAMO_GARANTIA_REAL_HIPOT/TIPOS_BONIFICACIONES/TIPO_BONIFICACION[1]/PORCENT_BONIFICACION', valor: '0,5' },
        { ruta: 'PRESTAMO_GARANTIA_REAL_HIPOT/COMISION_APERTURA', valor: '0' },
      ],
      clases: [{ sujetos: [1] }, { sujetos: [2] }],
      objetos: [{ objeto: 1, entradas: [], clases: [[{ sujeto: 1, entradas: [{ ruta: 'DER/CLA_DER', valor: '1' }] }], [{ sujeto: 2, entradas: [] }]] }],
    }],
  };

  it('raíz DOC_NOT, sin GEN_DAT, y valida contra el XSD nuevo', () => {
    const { xml, avisos } = serializarIui(compraventa, { esquema: 'v01.23' });
    expect(avisos).toEqual([]);
    expect(xml).toMatch(/<DOC_NOT xmlns="http:\/\/inti\.notariado\.org\/XML\/IU2007">/);
    expect(xml).not.toContain('DOCS_NOT');
    expect(xml).not.toContain('GEN_DAT');
    if (hayXmllint) expect(valida(xml, XSD_V0123)).toBe('ok');
  });

  it('el préstamo hipotecario y la finca arrendada, en su sitio', () => {
    const { xml, avisos } = serializarIui(hipoteca, { esquema: 'v01.23' });
    expect(avisos).toEqual([]);
    expect(xml).toContain('<TIN>2.95</TIN>');
    expect(xml).toContain('<ARRENDADO>1</ARRENDADO>');
    expect(xml.indexOf('<PRESTAMO_GARANTIA_REAL_HIPOT>')).toBeGreaterThan(xml.indexOf('<ACT_JUR>'));
    if (hayXmllint) expect(valida(xml, XSD_V0123)).toBe('ok');
  });

  it('TIN y TAE son obligatorios dentro del bloque del préstamo: si faltan, se avisa', () => {
    const m: ModeloIui = { ...hipoteca, operaciones: [{ ...hipoteca.operaciones[0], entradas: [{ ruta: 'PRESTAMO_GARANTIA_REAL_HIPOT/MONEDA', valor: '1' }] }] };
    const { avisos } = serializarIui(m, { esquema: 'v01.23' });
    expect(avisos.some((a) => /falta «OPES\/OPE\/PRESTAMO_GARANTIA_REAL_HIPOT\/TIN»/.test(a))).toBe(true);
    expect(avisos.some((a) => /falta «OPES\/OPE\/PRESTAMO_GARANTIA_REAL_HIPOT\/TAE»/.test(a))).toBe(true);
  });

  it('con IU2007 lo nuevo no existe: se descarta, se avisa y el XML sigue validando', () => {
    const { xml, avisos } = serializarIui(hipoteca);
    expect(xml).toContain('<DOCS_NOT');
    expect(xml).not.toContain('PRESTAMO_GARANTIA_REAL_HIPOT');
    expect(xml).not.toContain('ARRENDADO');
    expect(avisos.some((a) => /PRESTAMO_GARANTIA_REAL_HIPOT» no existe en el XSD/.test(a))).toBe(true);
    if (hayXmllint) expect(valida(xml)).toBe('ok');
  });

  it('qué versión toca según la fecha de autorización', () => {
    expect(esquemaIuiPara('31/12/2026', '2027-01-01', '2026-12-18')).toBe('IU2007');
    expect(esquemaIuiPara('2027-01-01', '2027-01-01', '2026-12-18')).toBe('v01.23');
    expect(esquemaIuiPara(null, '2027-01-01', '2027-01-02')).toBe('v01.23');
    expect(esquemaIuiPara('', '2027-01-01', '2026-12-18')).toBe('IU2007');
    expect(esquemaIuiPara('2027-03-01', null, '2027-03-01')).toBe('IU2007');
  });
});
