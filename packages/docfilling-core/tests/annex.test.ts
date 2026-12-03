// `{{ANNEX ID}} … {{ANNEX_END}}` con `{{WordTemplate: …}}` y `{{NewFile: …}}` (3-dic-2026, Carles; #59).
import { describe, it, expect } from 'vitest';
import { compose, validateText, esquemaDeCampos, separarAnexos, anexosDeclarados } from '../index';
import { expandirIncludes, repositorioDeMapa } from '../src/compose/expand-includes';

const ESQUEMA = [
  '{{DECLARE PJ_NOMBRE:INPUT(Sociedad)}}',
  '{{DECLARE SOC_ACREDITACION:INPUT(¿Cómo se acreditan los acuerdos?|Certificación,Acta notarial)}}',
  'ESCRITURA DE REDUCCIÓN DE CAPITAL de {{PJ_NOMBRE}}.',
  'Me entrega la certificación que dejo unida.',
  '{{IF SOC_ACREDITACION == "Certificación"}}',
  '{{ANNEX CERT_ACUERDOS}}',
  '{{WordTemplate: CERTIFICACION_ACUERDOS}}',
  '{{NewFile: Certificación de acuerdos}}',
  'CERTIFICACIÓN',
  'El administrador de {{PJ_NOMBRE}} CERTIFICA:',
  '{{ANNEX_END}}',
  '{{ENDIF}}',
  '{{ANNEX CUADRO}}',
  'Cuadro de socios de {{PJ_NOMBRE}}.',
  '{{ANNEX_END}}',
].join('\n');

describe('ANNEX al componer y separar', () => {
  it('las marcas sobreviven a compose y separarAnexos parte cuerpo y anexos, con su plantilla y fichero', () => {
    const t = compose(ESQUEMA, { PJ_NOMBRE: 'ACME SA', SOC_ACREDITACION: 'Certificación' });
    expect(t).toMatch(/\{\{ANNEX CERT_ACUERDOS\}\}/);
    const { cuerpo, anexos } = separarAnexos(t);
    expect(cuerpo).toContain('ESCRITURA DE REDUCCIÓN DE CAPITAL de ACME SA');
    expect(cuerpo).not.toMatch(/ANNEX|CERTIFICACIÓN|Cuadro|WordTemplate|NewFile/);
    expect(anexos).toEqual([
      { id: 'CERT_ACUERDOS', plantilla: 'CERTIFICACION_ACUERDOS', archivo: 'Certificación de acuerdos', texto: 'CERTIFICACIÓN\nEl administrador de ACME SA CERTIFICA:' },
      { id: 'CUADRO', plantilla: null, archivo: null, texto: 'Cuadro de socios de ACME SA.' },
    ]);
  });

  it('un anexo dentro de un IF que no se cumple no sale', () => {
    const { anexos } = separarAnexos(compose(ESQUEMA, { PJ_NOMBRE: 'ACME', SOC_ACREDITACION: 'Acta notarial' }));
    expect(anexos.map((a) => a.id)).toEqual(['CUADRO']);
  });

  it('sin anexos devuelve el texto igual', () => {
    expect(separarAnexos('Hola.\nAdiós.')).toEqual({ cuerpo: 'Hola.\nAdiós.', anexos: [] });
  });

  it('en línea también se separa', () => {
    const { cuerpo, anexos } = separarAnexos('Antes. {{ANNEX A}}Dentro.{{ANNEX_END}} Después.');
    expect(cuerpo).toBe('Antes.  Después.');
    expect(anexos[0]).toMatchObject({ id: 'A', texto: 'Dentro.' });
  });

  it('los campos del anexo son campos del esquema; las marcas no', () => {
    const nombres = esquemaDeCampos(ESQUEMA, {}).campos.map((c: { nombre: string }) => c.nombre);
    expect(nombres).toContain('PJ_NOMBRE');
    expect(nombres.filter((n: string) => /ANNEX|WORDTEMPLATE|NEWFILE|CERT_ACUERDOS|CUADRO/i.test(n))).toEqual([]);
  });

  it('el sufijo de un INCLUDE no renombra las marcas', async () => {
    const r = await expandirIncludes('{{INCLUDE P FIELDS:_A}}', repositorioDeMapa({ P: '{{ANNEX X}}{{WordTemplate: T}}{{NewFile: F}}{{Y}}{{ANNEX_END}}' }), { centinelas: false });
    expect(r.texto).toBe('{{ANNEX X}}{{WordTemplate: T}}{{NewFile: F}}{{Y_A}}{{ANNEX_END}}');
  });

  it('anexosDeclarados lee la ficha sin componer', () => {
    expect(anexosDeclarados(ESQUEMA)).toEqual([
      { id: 'CERT_ACUERDOS', plantilla: 'CERTIFICACION_ACUERDOS', archivo: 'Certificación de acuerdos' },
      { id: 'CUADRO', plantilla: null, archivo: null },
    ]);
  });
});

describe('ANNEX en el validador', () => {
  const codigos = (t: string) => validateText(t).diagnostics.map((d) => d.code).filter((c) => /^E94\d$/.test(c));

  it('bien formado no da diagnósticos de anexo ni de campo sin declarar', () => {
    const r = validateText(ESQUEMA).diagnostics;
    expect(r.filter((d) => /^E94\d$/.test(d.code))).toEqual([]);
    expect(r.filter((d) => /ANNEX|WordTemplate|NewFile/i.test(d.message))).toEqual([]);
  });
  it('E940 sin cerrar y cierre suelto', () => {
    expect(codigos('{{ANNEX A}}\nTexto.')).toEqual(['E940']);
    expect(codigos('Texto.\n{{ANNEX_END}}')).toEqual(['E940']);
  });
  it('E941 anidado', () => expect(codigos('{{ANNEX A}}{{ANNEX B}}{{ANNEX_END}}')).toContain('E941'));
  it('E942 sin id o id inválido', () => {
    expect(codigos('{{ANNEX}}x{{ANNEX_END}}')).toEqual(['E942']);
    expect(codigos('{{ANNEX 1A}}x{{ANNEX_END}}')).toEqual(['E942']);
  });
  it('E943 repetido o dentro de FOR EACH', () => {
    expect(codigos('{{ANNEX A}}x{{ANNEX_END}}{{ANNEX A}}y{{ANNEX_END}}')).toEqual(['E943']);
    expect(codigos('{{FOR EACH S IN SOCIOS}}{{ANNEX A}}x{{ANNEX_END}}{{ENDFOR}}')).toEqual(['E943']);
  });
  it('E944 cruzado con un IF', () => {
    expect(codigos('{{IF X}}{{ANNEX A}}x{{ENDIF}}{{ANNEX_END}}')).toEqual(['E944']);
  });
  it('E945 fuera, vacío o repetido', () => {
    expect(codigos('{{WordTemplate: T}}')).toEqual(['E945']);
    expect(codigos('{{ANNEX A}}{{NewFile: }}{{ANNEX_END}}')).toEqual(['E945']);
    expect(codigos('{{ANNEX A}}{{NewFile: F}}{{NewFile: G}}{{ANNEX_END}}')).toEqual(['E945']);
  });
});
