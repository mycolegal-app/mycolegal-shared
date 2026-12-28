import { describe, it, expect } from 'vitest';
import { CATALOGO_BOE as CAT } from './catalogo-boe';
import {
  calcularMinuta,
  conceptosDelActo,
  conceptosDeCopia,
  horquilla,
  validarCatalogo,
  copiaElectronicaExigida,
  type ReglaCopiaElectronica,
  costesDelDocumento,
  desistimientoDe,
  DESISTIMIENTO_NORMA,
  catalogoDesdeJson,
  cargarCatalogoArancel,
  anyosOFraccion,
  masDeAnyos,
  micro,
  alCentimo,
  euros,
  plazoPoliza,
  type ConceptoMinuta,
  hechosDeLaFila,
  type Politica,
  type Hechos,
} from '../index';

const F = '2026-11-28';
const minuta = (conceptos: ConceptoMinuta[], extra: Record<string, unknown> = {}) => calcularMinuta(CAT, { fecha: F, conceptos, ...extra });
const del = (codigo: string, hechos: Hechos = {}, politica?: Politica) => conceptosDelActo(CAT, { codigo, hechos, fecha: F }, politica);
const unaLinea = (c: ConceptoMinuta) => minuta([c]).lineas[0];

describe('importe exacto', () => {
  it('redondea al céntimo al alza desde 5, sin coma flotante', () => {
    expect(euros(alCentimo(micro('1.005')))).toBe(1.01);
    expect(euros(alCentimo(micro('2.675')))).toBe(2.68); // 2.675 en coma flotante es 2.67499…
    expect(euros(alCentimo(micro('-1.005')))).toBe(-1.01);
    expect(micro(90.151816)).toBe(90151816n);
  });
});

describe('fechas', () => {
  it('años o fracción por calendario', () => {
    expect(anyosOFraccion('2016-11-28', '2026-11-28')).toBe(10);
    expect(anyosOFraccion('2016-11-27', '2026-11-28')).toBe(11);
    expect(anyosOFraccion('2024-02-29', '2025-02-28')).toBe(1);
    expect(masDeAnyos('2021-11-28', '2026-11-28', 5)).toBe(false); // el aniversario exacto no es «más de»
    expect(masDeAnyos('2021-11-27', '2026-11-28', 5)).toBe(true);
  });
});

describe('catálogo', () => {
  it('el de referencia es válido', () => {
    expect(validarCatalogo(CAT)).toEqual([]);
  });
  it('un especial «sobre» un prefijo vale si casa con algún apartado', () => {
    const c = structuredClone(CAT);
    c.especiales.push({ id: 'MORATORIA_POLIZA', nombre: 'm', sobre: 'P', reduccionPct: 50, fundamento: 'x' });
    c.especiales.push({ id: 'MALA', nombre: 'm', sobre: 'Q', reduccionPct: 50, fundamento: 'x' });
    expect(validarCatalogo(c)).toEqual(['especial MALA: apartado «Q» no existe']);
  });
  it('rechaza lo que el motor no sabe aplicar', () => {
    const malo = structuredClone(CAT);
    (malo.cifras[0].apartados['2'].regla as { tipo: string }).tipo = 'inventada';
    malo.actos.push({ id: 'otra fila', actos: ['0501'], conceptos: [{ apartado: '9.9', concepto: 'x' }], fundamento: '' });
    const e = validarCatalogo(malo);
    expect(e.some((x) => x.includes('tipo de regla desconocido'))).toBe(true);
    expect(e.some((x) => x.includes('en dos filas'))).toBe(true);
    expect(e.some((x) => x.includes('mayúsculas'))).toBe(true);
    expect(e.some((x) => x.includes('9.9'))).toBe(true);
  });
});

describe('número 2', () => {
  it('escala, rebaja del 5 % y mínimo', () => {
    expect(unaLinea({ apartado: '2', concepto: 'c', base: 5000 }).importe).toBe(85.644225);
    expect(unaLinea({ apartado: '2', concepto: 'c', base: 100000 }).importe).toBe(269.143275);
    expect(unaLinea({ apartado: '2', concepto: 'c', base: 385000 }).importe).toBe(428.388465);
    expect(unaLinea({ apartado: '2', concepto: 'c', base: 385000, reduccionPct: 25 }).importe).toBe(321.291348);
  });
  it('préstamo hipotecario: 70 % de la base, 25 %, rebaja y mínimo tras el descuento', () => {
    const e = del('1201', { bases: { responsabilidad: 300000 } });
    const m = calcularMinuta(CAT, { fecha: F, conceptos: e.conceptos });
    expect(m.lineas[0].importe).toBe(258.947598);
    expect(m.lineas[1].apartado).toBe('1.1.a'); // el adicional
    expect(m.bloques.arancel).toBe(289.0); // 258,947598 + 30,050605 = 288,998203 → 289,00 (al céntimo sólo la suma)
  });
  it('exceso sobre la base libre: aviso si no se pacta; lo pactado si viene', () => {
    const sin = minuta([{ apartado: '2', concepto: 'c', base: 7000000 }]);
    expect(sin.avisos.join(' ')).toMatch(/se pacta libremente/);
    const con = minuta([{ apartado: '2', concepto: 'c', base: 7000000, importePactado: 100 }]);
    expect(con.lineas[0].importeBruto).toBeGreaterThan(sin.lineas[0].importeBruto);
  });
});

describe('sin cuantía, poderes y testamentos', () => {
  it('testamento por otorgante', () => {
    const e = del('0201', { cantidades: { otorgantes: 2 } });
    expect(calcularMinuta(CAT, { fecha: F, conceptos: e.conceptos }).lineas[0].importe).toBe(60.10121);
  });
  it('1.2: poderdantes de más de dos y apoderados de más de seis', () => {
    const e = del('1401', { poderdantes: 4, apoderados: 8 });
    const m = calcularMinuta(CAT, { fecha: F, conceptos: e.conceptos });
    expect(m.lineas.map((l) => l.importe)).toEqual([30.050605, 12.020242, 1.202024]);
  });
  it('sin derechos', () => {
    const e = del('1650');
    expect(calcularMinuta(CAT, { fecha: F, conceptos: e.conceptos }).total).toBe(0);
  });
});

describe('números 3 a 7', () => {
  it('3.1 protesto: tramos y exceso por cada 601,01 € o fracción', () => {
    expect(unaLinea({ apartado: '3.1', concepto: 'p', base: 100 }).importe).toBe(4.507591);
    expect(unaLinea({ apartado: '3.1', concepto: 'p', base: 1000 }).importe).toBe(9.616194);
    expect(unaLinea({ apartado: '3.1', concepto: 'p', base: 1202.03 }).importe).toBe(10.217206); // 601,02 de exceso = 2 fracciones
  });
  it('4.1: la mitad desde el duodécimo folio', () => {
    expect(unaLinea({ apartado: '4.1', concepto: 'c', unidades: 11 }).importe).toBe(33.055671);
    expect(unaLinea({ apartado: '4.1', concepto: 'c', unidades: 15 }).importe).toBe(39.065795);
  });
  it('4.3: más de cinco años en archivo, dobles y custodia por año o fracción', () => {
    const cs = conceptosDeCopia(CAT, { tipo: 'autorizada', folios: 3, archivo: true, fechaDocumento: '2016-11-28' }, F);
    const m = minuta(cs);
    expect(m.lineas[0].importe).toBe(18.030366); // 3 × 3,005061 × 2
    expect(m.lineas[1].importe).toBe(6.01012); // 10 años exactos
    const justo5 = conceptosDeCopia(CAT, { tipo: 'simple', folios: 3, archivo: true, fechaDocumento: '2021-11-28' }, F);
    expect(justo5).toHaveLength(1); // el aniversario exacto aún no es «más de cinco años»
  });
  it('5.2, 5.3, 5.4, 5.6', () => {
    expect(unaLinea({ apartado: '5.2', concepto: 'l', unidades: 3 }).importe).toBe(12.020243);
    // 5.3: el 2 con un 85 % de reducción, sin la rebaja del 5 % (que es del número 2).
    expect(unaLinea({ apartado: '5.3', concepto: 'l', base: 100000 }).importe).toBe(42.496307);
    expect(unaLinea({ apartado: '5.4', concepto: 't', unidades: 5 }).importe).toBe(5.409109);
    expect(unaLinea({ apartado: '5.6.a', concepto: 'l', unidades: 1 }).importe).toBe(3.005061);
  });
  it('6.3: salidas por hora o fracción', () => {
    const e = del('1401', { salidas: [{ horas: 1.5 }, { horas: 1, fuera: true }] });
    const m = calcularMinuta(CAT, { fecha: F, conceptos: e.conceptos });
    expect(m.lineas.slice(1).map((l) => l.importe)).toEqual([36.060726, 24.040484]);
  });
  it('7: caras desde el quinto folio; franquicias por acto', () => {
    const normal = del('0501', { bases: { precio: 100000 }, foliosMatriz: 9, carasEnBlanco: 1 });
    expect(calcularMinuta(CAT, { fecha: F, conceptos: normal.conceptos }).lineas[1].importe).toBe(27.045549); // 9 caras
    const novacion = del('1204', { bases: { capital: 100000 }, foliosMatriz: 9 });
    expect(calcularMinuta(CAT, { fecha: F, conceptos: novacion.conceptos }).lineas[1].importe).toBe(0);
    const cancel = del('1210', { foliosMatriz: 9, copias: [{ tipo: 'autorizada', folios: 9 }] });
    const mc = calcularMinuta(CAT, { fecha: F, conceptos: cancel.conceptos });
    expect(mc.lineas.find((l) => l.apartado === '7')!.importe).toBe(0);
    expect(mc.lineas.find((l) => l.apartado === '4.1')!.importe).toBe(12.020244); // sólo 4 folios de copia
  });
});

describe('especiales y conmutadores', () => {
  it('por todos los conceptos: absorbe todo y cobra el fijo', () => {
    const e = del('0901', { bases: { capital: 3000 }, foliosMatriz: 12, copias: [{ tipo: 'autorizada', folios: 12 }] });
    const m = calcularMinuta(CAT, { fecha: F, conceptos: e.conceptos, especiales: e.especiales });
    expect(m.bloques.arancel).toBe(150);
  });
  it('especial sobre un apartado: reducción, mínimo, máximo y absorción de copias y folios', () => {
    const e = del('1231', { bases: { capital: 400000 }, foliosMatriz: 20, copias: [{ tipo: 'autorizada', folios: 20 }] });
    const m = calcularMinuta(CAT, { fecha: F, conceptos: e.conceptos, especiales: e.especiales });
    expect(m.bloques.arancel).toBe(30); // tope
  });
  it('folio electrónico: por defecto se cobra por el 7; la notaría puede elegir no cobrarlo', () => {
    const def = del('0501', { bases: { precio: 100000 }, carasElectronicas: 4 });
    const md = calcularMinuta(CAT, { fecha: F, conceptos: def.conceptos });
    expect(md.lineas[1].importe).toBe(12.020244);
    expect(def.conmutadores).toContainEqual({ id: 'FOLIO_ELECTRONICO', opcion: 'N7', porDefecto: true });
    const cero = del('0501', { bases: { precio: 100000 }, carasElectronicas: 4 }, { conmutadores: { FOLIO_ELECTRONICO: 'CERO' } });
    expect(calcularMinuta(CAT, { fecha: F, conceptos: cero.conceptos }).lineas[1].importe).toBe(0);
  });
});

describe('post-firma (circuito de la notaría)', () => {
  it('diligencias por el 6.2 y testimonios de justificantes por el 5.4, un folio por testimonio si no se sabe', () => {
    const e = del('0501', { bases: { precio: 100000 }, diligenciasPostFirma: 8, testimoniosPostFirma: 7 });
    const m = calcularMinuta(CAT, { fecha: F, conceptos: e.conceptos });
    const dil = m.lineas.find((l) => l.concepto === 'Diligencias posteriores a la firma');
    const tes = m.lineas.filter((l) => l.concepto === 'Testimonios de justificantes posteriores a la firma');
    expect(dil?.importe).toBe(24.040488);
    expect(tes).toHaveLength(1);
    expect(tes[0].importe).toBe(21.035427);
  });
  it('los folios de más se reparten entre los testimonios', () => {
    const e = del('0501', { bases: { precio: 100000 }, testimoniosPostFirma: 3, foliosTestimoniosPostFirma: 10 });
    const m = calcularMinuta(CAT, { fecha: F, conceptos: e.conceptos });
    const tes = m.lineas.filter((l) => l.concepto === 'Testimonios de justificantes posteriores a la firma');
    expect(tes.map((l) => l.importe)).toEqual([8.41417, 4.808097]);
  });
  it('sin recuentos post-firma no sale nada', () => {
    const e = del('0501', { bases: { precio: 100000 } });
    expect(e.conceptos.some((c) => /posteriores a la firma/.test(c.concepto))).toBe(false);
  });
});

describe('respuestas de Javier (Nº 121, 125, 126, 131)', () => {
  it('121: la notaría puede desactivar la rebaja del 5 %, con aviso; un concepto lleva varios conmutadores', () => {
    const si = del('0501', { bases: { precio: 100000 }, carasElectronicas: 2 });
    expect(calcularMinuta(CAT, { fecha: F, conceptos: si.conceptos }).lineas[0].importe).toBe(269.143275);
    const no = del('0501', { bases: { precio: 100000 } }, { conmutadores: { REBAJA_N2: 'NO' } });
    expect(calcularMinuta(CAT, { fecha: F, conceptos: no.conceptos }).lineas[0].importe).toBe(283.308711);
    expect(no.avisos.join(' ')).toMatch(/responsabilidad del notario/);
    expect(no.conceptos[0].conmutadores).toEqual([{ id: 'REBAJA_N2', opcion: 'NO', porDefecto: false }]);
  });
  it('125: el descuento sólo sobre el número 2, o ninguno', () => {
    const cs: ConceptoMinuta[] = [
      { apartado: '2', concepto: 'c', base: 100000 },
      { apartado: '4.1', concepto: 'copia', unidades: 10 },
    ];
    const solo = minuta(cs, { descuentoPct: 10, descuentoAmbito: 'SOLO_N2' });
    expect(solo.lineas[0].descuento).toBeGreaterThan(0);
    expect(solo.lineas[1].descuento).toBe(0);
    const nada = minuta(cs, { descuentoPct: 10, descuentoAmbito: 'NINGUNO' });
    expect(nada.lineas.every((l) => l.descuento === 0)).toBe(true);
  });
  it('126: una póliza sin cuantía va por su apartado fijo', () => {
    const e = del('1717', { poliza: { importe: 0, partes: 2 } });
    expect(calcularMinuta(CAT, { fecha: F, conceptos: e.conceptos }).lineas[0].importe).toBe(12.020242);
  });
  it('131: el acto incluye una copia autorizada; la segunda se cobra', () => {
    const una = del('1216', { copias: [{ tipo: 'autorizada', folios: 3 }] });
    expect(calcularMinuta(CAT, { fecha: F, conceptos: una.conceptos }).lineas[1].importe).toBe(0);
    const dos = del('1216', { copias: [{ tipo: 'autorizada', folios: 3, veces: 2 }] });
    const m = calcularMinuta(CAT, { fecha: F, conceptos: dos.conceptos });
    expect(m.lineas.map((l) => l.importe)).toEqual([30.050605, 0, 9.015183]);
  });
});

describe('minuta: descuento, bloques, impuesto y retención', () => {
  it('el descuento se corta al 10 % y respeta el mínimo tras descuento', () => {
    const m = minuta([{ apartado: '2', concepto: 'c', base: 100000 }], { descuentoPct: 25 });
    expect(m.lineas[0].importe).toBe(242.228947); // 269,143275 − 10 %
    expect(m.avisos.join(' ')).toMatch(/máximo del 10 %/);
    const h = minuta([{ apartado: '2', concepto: 'c', base: 5000, minimo: 90, minimoTrasDescuento: true }], { descuentoPct: 10 });
    expect(h.lineas[0].importe).toBe(90);
  });
  it('tres bloques, IVA sobre arancel y costes, suplidos sin IVA, retención', () => {
    const m = calcularMinuta(CAT, {
      fecha: F,
      conceptos: [{ apartado: '2', concepto: 'c', base: 100000 }],
      costes: [{ codigo: 'SELLO', unidades: 3 }, { codigo: 'CTN_REMISION_RP' }, { codigo: 'GESTION', importe: 40 }, { codigo: 'IUI_GRABACION', importe: 4.95 }],
      retiene: true,
    });
    expect(m.bloques).toEqual({ arancel: 269.14, suplidos: 0.45, costes: 41.5 });
    expect(m.baseImponible).toBe(310.64);
    expect(m.impuesto).toEqual({ nombre: 'IVA', pct: 21, importe: 65.23 });
    expect(m.retencion?.importe).toBe(46.6);
    expect(m.total).toBe(329.72); // 269,14 + 0,45 + 41,50 + 65,23 − 46,60
    expect(m.avisos.join(' ')).toMatch(/no se puede repercutir/);
  });
  it('Canarias: IGIC', () => {
    const m = minuta([{ apartado: '1.1.a', concepto: 'p' }], { regionFiscal: 'CANARIAS' });
    expect(m.impuesto).toEqual({ nombre: 'IGIC', pct: 7, importe: 2.1 });
  });
  it('horquilla para el Revisor', () => {
    const h = horquilla(CAT, { fecha: F, conceptos: [{ apartado: '2', concepto: 'c', base: 100000 }] });
    expect(h.maximo.bloques.arancel).toBe(269.14);
    expect(h.minimo.bloques.arancel).toBe(242.23);
  });
  it('un apartado que no está en el catálogo no se inventa', () => {
    const m = minuta([{ apartado: '9.9', concepto: 'x' }]);
    expect(m.completa).toBe(false);
    expect(m.avisos[0]).toMatch(/no está en el catálogo/);
  });
  it('la traza dice de dónde sale cada línea', () => {
    const e = del('0501', { bases: { precio: 100000 } });
    const m = calcularMinuta(CAT, { fecha: F, conceptos: e.conceptos });
    expect(m.catalogoVersion).toBe('prueba');
    expect(m.lineas[0].traza).toEqual({ cifras: 'RD-1612-2011', fila: 'COMPRAVENTA', especial: null, conmutadores: [{ id: 'REBAJA_N2', opcion: 'SI', porDefecto: true }], reglas: [] });
  });
});

describe('pólizas', () => {
  const hechosPoliza = (extra: Record<string, unknown> = {}) => ({
    poliza: { importe: 150000, fechaPoliza: '2026-11-28', fechaVencimiento: '2031-11-28', partes: 2, ...extra },
  });
  it('plazo de seis meses', () => {
    expect(plazoPoliza({ importe: 1, fechaPoliza: '2026-08-31', fechaVencimiento: '2027-02-28' }, F).plazo).toBe('CORTO');
    expect(plazoPoliza({ importe: 1, fechaPoliza: '2026-08-31', fechaVencimiento: '2027-03-01' }, F).plazo).toBe('LARGO');
    expect(plazoPoliza({ importe: 1 }, F).aviso).toMatch(/vencimiento/);
  });
  it('escalado del despacho por defecto (provisional, Nº 122) y Decreto puro por parte', () => {
    const e = del('1701', hechosPoliza());
    expect(e.conmutadores[0]).toEqual({ id: 'POLIZAS_ESCALA', opcion: 'ESCALADO', porDefecto: true });
    expect(calcularMinuta(CAT, { fecha: F, conceptos: e.conceptos }).lineas[0].importe).toBe(390.15182);
    const d = del('1701', hechosPoliza(), { conmutadores: { POLIZAS_ESCALA: 'DECRETO' } });
    expect(calcularMinuta(CAT, { fecha: F, conceptos: d.conceptos }).lineas[0].importe).toBe(450);
  });
  it('desdoblada: el notario de la entidad, el 1.1.h; el del adherente, el total menos eso', () => {
    const ent = del('1701', hechosPoliza({ reparto: 'DESDOBLADA', lado: 'ENTIDAD' }));
    expect(calcularMinuta(CAT, { fecha: F, conceptos: ent.conceptos }).lineas[0].importe).toBe(30.050605);
    const adh = del('1701', hechosPoliza({ reparto: 'DESDOBLADA', lado: 'ADHERENTE' }));
    expect(calcularMinuta(CAT, { fecha: F, conceptos: adh.conceptos }).lineas[0].importe).toBe(360.101215);
  });
  it('desdoblada con el criterio del TS: cada notario, la escala por sus partes; sin el dato, no se presume', () => {
    const TS: Politica = { conmutadores: { POLIZAS_DESDOBLADAS: 'TS', POLIZAS_ESCALA: 'DECRETO' } };
    // Decreto por parte: 150.000 × 1,5 ‰ = 225 € por parte. 50/50 → 225 € cada uno; 1 de 3 → 225 €; 2 de 3 → 450 €.
    const mitad = del('1701', hechosPoliza({ reparto: 'DESDOBLADA', partesAnteNotario: 1 }), TS);
    expect(mitad.conmutadores).toContainEqual({ id: 'POLIZAS_DESDOBLADAS', opcion: 'TS', porDefecto: false });
    expect(calcularMinuta(CAT, { fecha: F, conceptos: mitad.conceptos }).lineas[0].importe).toBe(225);
    const dos = del('1701', hechosPoliza({ partes: 3, reparto: 'DESDOBLADA', lado: 'ENTIDAD', partesAnteNotario: 2 }), TS);
    expect(calcularMinuta(CAT, { fecha: F, conceptos: dos.conceptos }).lineas[0].importe).toBe(450);
    expect(dos.conceptos[0].restar ?? null).toBeNull();
    // Escalado del despacho (no es por parte): la parte proporcional de la póliza única, 390,15… × 1/2.
    const esc = del('1701', hechosPoliza({ reparto: 'DESDOBLADA', partesAnteNotario: 1 }), { conmutadores: { POLIZAS_DESDOBLADAS: 'TS' } });
    expect(calcularMinuta(CAT, { fecha: F, conceptos: esc.conceptos }).lineas[0].importe).toBe(195.07591);
    expect(esc.avisos.join(' ')).toMatch(/proporcional/);
    // Sin saber cuántas partes firman ante él: el concepto no entra y la minuta lo pide.
    const sin = del('1701', hechosPoliza({ reparto: 'DESDOBLADA', lado: 'ADHERENTE' }), TS);
    expect(sin.conceptos).toHaveLength(0);
    expect(sin.faltan).toContain('partesAnteNotario');
    expect(sin.avisos.join(' ')).toMatch(/cuántas partes/);
    // La ratificación sigue en el 1.1.h, y una póliza no desdoblada no cambia.
    const rat = del('1701', hechosPoliza({ reparto: 'RATIFICACION' }), TS);
    expect(rat.conceptos[0].apartado).toBe('1.1.h');
    expect(calcularMinuta(CAT, { fecha: F, conceptos: del('1701', hechosPoliza(), TS).conceptos }).lineas[0].importe).toBe(450);
  });
  it('desdoblada: sin elegir, el criterio DG, con su aviso', () => {
    const e = del('1701', hechosPoliza({ reparto: 'DESDOBLADA', lado: 'ADHERENTE', partesAnteNotario: 1 }));
    expect(e.conmutadores).toContainEqual({ id: 'POLIZAS_DESDOBLADAS', opcion: 'DG', porDefecto: true });
    expect(calcularMinuta(CAT, { fecha: F, conceptos: e.conceptos }).lineas[0].importe).toBe(360.101215);
    expect(e.avisos.join(' ')).toMatch(/STS 1299\/2026/);
  });
  it('desdoblada pequeña: nunca negativa, y el mínimo de intervención', () => {
    const adh = del('1701', hechosPoliza({ importe: 1000, reparto: 'DESDOBLADA', lado: 'ADHERENTE' }));
    const m = calcularMinuta(CAT, { fecha: F, conceptos: adh.conceptos });
    expect(m.lineas[0].importe).toBe(12.020242);
    expect(m.avisos.join(' ')).toMatch(/negativo/);
  });
  it('el descuento de las pólizas es libre (arancel de máximos)', () => {
    const e = del('1701', hechosPoliza());
    const m = calcularMinuta(CAT, { fecha: F, conceptos: e.conceptos, descuentoPct: 30 });
    expect(m.lineas[0].importe).toBe(273.106274);
  });
});

describe('carga', () => {
  it('lee el formato anterior del catálogo (arancel.json de hoy) sin inventar lo que no trae', async () => {
    const antiguo = {
      cifras: [
        {
          id: 'RD-1612-2011',
          vigenteDesde: null,
          fundamento: 'x',
          cifras: {
            minimoN2: 90.151816,
            baseMinimoN2: 6010.12,
            baseLibreN2: 6010121.04,
            tramosN2: [
              { hasta: 30050.61, porMil: 4.5 },
              { hasta: 60101.21, porMil: 1.5 },
              { hasta: 150253.03, porMil: 1 },
              { hasta: 601012.1, porMil: 0.5 },
              { hasta: 6010121.04, porMil: 0.3 },
            ],
            sinCuantia: { '1.1.a': 30.050605 },
            copiaAutorizadaFolio: 3.005061,
            rebajaN2: 0.05,
            descuentoMaximo: 0.1,
          },
        },
      ],
      actos: [{ id: 'COMPRAVENTA', actos: ['0501'], concepto: 'Compraventa', numero: '2', base: 'precio', fundamento: 'x' }],
    };
    const cat = catalogoDesdeJson(antiguo, '1.2.21');
    expect(validarCatalogo(cat)).toEqual([]);
    expect(cat.cifras[0].apartados['4.1']).toBeUndefined();
    const e = conceptosDelActo(cat, { codigo: '0501', fecha: F, hechos: { bases: { precio: 100000 } } });
    expect(calcularMinuta(cat, { fecha: F, conceptos: e.conceptos }).lineas[0].importe).toBe(269.143275);
  });
  it('desde la BD por un puerto, aunque la tabla de reglas aún no exista', async () => {
    const puerto = {
      arancelCifrasGlobal: { findMany: async () => [{ id: 'V', vigenteDesde: null, fundamento: 'x', cifras: CAT.cifras[0], version: '9.9.9' }] },
      arancelActoGlobal: { findMany: async () => [{ id: 'COMPRAVENTA', actos: ['0501'], concepto: 'c', numero: '2', base: 'precio', fundamento: 'x' }] },
      arancelReglaGlobal: { findMany: async () => Promise.reject(Object.assign(new Error('no existe'), { code: 'P2021' })) },
    };
    const cat = await cargarCatalogoArancel(puerto);
    expect(cat?.version).toBe('9.9.9');
    expect(cat?.especiales).toEqual([]);
    expect(Object.keys(cat!.cifras[0].apartados)).toContain('4.1');
  });
});

describe('opcionales y topes por todos los conceptos', () => {
  it('un concepto opcional sin su hecho no se da, y la minuta sigue completa', () => {
    const sin = del('1205');
    const m = calcularMinuta(CAT, { fecha: F, conceptos: sin.conceptos });
    expect(m.lineas).toHaveLength(1);
    expect(m.completa).toBe(true);
    expect(sin.avisos).toEqual([]);
    const con = del('1205', { bases: { ampliacion: 50000 } });
    expect(con.conceptos).toHaveLength(2);
  });
  it('máximo y mínimo de la suma del grupo', () => {
    // 1.1.f al 25 % = 7,512651 + 9 caras de matriz (27,045549) = 34,5582 → máximo 30
    const grande = del('1232', { foliosMatriz: 9, carasEnBlanco: 1 });
    expect(calcularMinuta(CAT, { fecha: F, conceptos: grande.conceptos, especiales: grande.especiales }).bloques.arancel).toBe(30);
    // sólo la línea reducida: 7,512651 → mínimo 10
    const chica = del('1232');
    expect(calcularMinuta(CAT, { fecha: F, conceptos: chica.conceptos, especiales: chica.especiales }).bloques.arancel).toBe(10);
  });
});

describe('reglas condicionales sobre los hechos del caso', () => {
  it('vivienda: −25 % si se sabe que lo es; si no se sabe, se avisa y no se presume', () => {
    const si = del('0510', { bases: { valor: 200000 }, valores: { esVivienda: true } });
    const m = calcularMinuta(CAT, { fecha: F, conceptos: si.conceptos });
    // escala 358,435226 − 25 % (89,608807) − 5 % (13,441321) = 255,385098
    expect(m.lineas[0].importe).toBe(255.385098); // seis decimales en cada paso
    expect(m.lineas[0].traza.reglas).toEqual(['Vivienda: reducción del 25 %']);
    expect(si.reglas[0]).toMatchObject({ resultado: 'APLICADA' });
    const no = del('0510', { bases: { valor: 200000 }, valores: { esVivienda: false } });
    expect(calcularMinuta(CAT, { fecha: F, conceptos: no.conceptos }).lineas[0].importe).toBe(340.513465);
    const nose = del('0510', { bases: { valor: 200000 } });
    expect(nose.reglas[0]).toMatchObject({ resultado: 'FALTA_DATO', faltan: ['esVivienda'] });
    expect(nose.avisos.join(' ')).toMatch(/falta saber «¿Es vivienda\?»/);
    expect(nose.faltan).toContain('esVivienda');
  });
  it('un coste provisional lo avisa la minuta que lo usa, con su pregunta', () => {
    const cat = { ...CAT, costes: CAT.costes.map((c) => (c.codigo === 'SELLO' ? { ...c, provisional: true, pregunta: 'Nº 157' } : c)) };
    const m = calcularMinuta(cat, { fecha: F, conceptos: [], costes: [{ codigo: 'SELLO' }] });
    expect(m.avisos).toContain('Coste «' + cat.costes.find((c) => c.codigo === 'SELLO')!.nombre + '»: provisional (Nº 157).');
    expect(validarCatalogo({ ...cat, costes: cat.costes.map((c) => (c.codigo === 'SELLO' ? { ...c, pregunta: null } : c)) })).toContain('coste SELLO: provisional sin pregunta');
  });
  it('costes de todo documento: unidades según `por`; los de un trámite no se suponen (como Redactor M2)', () => {
    const extra = (c: object) => c as never;
    const cat = {
      ...CAT,
      costes: CAT.costes
        .map((c) => (c.codigo === 'SELLO' ? { ...c, por: extra(['COPIA_AUTORIZADA']), siempre: true, provisional: true, pregunta: 'Nº 157' } : c))
        .concat([
          { codigo: 'PAPEL_TIMBRADO', nombre: 'Papel timbrado', clase: 'SUPLIDO', bloque: 2, iva: false, retencion: false, importe: 0.15, fundamento: 'x', por: ['FOLIO_MATRIZ', 'FOLIO_COPIA_AUTORIZADA'], siempre: true },
          { codigo: 'CTN_X', nombre: 'Índice', clase: 'COSTE_CTN', bloque: 3, iva: true, retencion: true, importe: 1, fundamento: 'x', por: ['DOCUMENTO'] },
          { codigo: 'TASA_X', nombre: 'Tasa', clase: 'SUPLIDO', bloque: 2, iva: false, retencion: false, importe: 1, fundamento: 'x', por: ['SERVICIO'], siempre: true },
        ] as never[]),
    };
    const r = costesDelDocumento(cat, { foliosMatriz: 22, copias: [{ tipo: 'autorizada', folios: 22, veces: 1 }, { tipo: 'simple', folios: 22, veces: 2 }] }, F);
    expect(r.map((c) => [c.codigo, c.unidades]).sort()).toEqual([['PAPEL_TIMBRADO', 44], ['SELLO', 1]]);
    expect(costesDelDocumento(cat, { foliosMatriz: null, copias: [] }, F)).toEqual([]);
    const m = calcularMinuta(cat, { fecha: F, conceptos: [], costes: r });
    expect(m.avisos.some((a) => a.includes('Nº 157'))).toBe(true);
  });
  it('copia autorizada electrónica (con CSV): número 4 como la de papel; timbre electrónico y gestión por folio, sin papel ni sello', () => {
    const extra = (c: object) => c as never;
    const cat = {
      ...CAT,
      costes: CAT.costes
        .map((c) => (c.codigo === 'SELLO' ? { ...c, por: extra(['COPIA_AUTORIZADA']), siempre: true } : c))
        .concat([
          { codigo: 'PAPEL_TIMBRADO', nombre: 'Papel timbrado', clase: 'SUPLIDO', bloque: 2, iva: false, retencion: false, importe: 0.15, fundamento: 'x', por: ['FOLIO_MATRIZ', 'FOLIO_COPIA_AUTORIZADA'], siempre: true },
          { codigo: 'TIMBRE_ELEC', nombre: 'Timbre del folio electrónico', clase: 'SUPLIDO', bloque: 2, iva: false, retencion: false, importe: 0.15, fundamento: 'x', por: ['FOLIO_COPIA_ELECTRONICA'], siempre: true },
          { codigo: 'GESTION_ELEC', nombre: 'Gestión del timbre electrónico', clase: 'COSTE_CTN', bloque: 3, iva: true, retencion: true, importe: 0.01, fundamento: 'x', por: ['FOLIO_COPIA_ELECTRONICA'], siempre: true },
        ] as never[]),
    };
    expect(validarCatalogo(cat)).toEqual(validarCatalogo(CAT));
    // Escritura de 9 folios: una copia autorizada en papel y la electrónica con CSV para la Agencia Tributaria.
    const copias = [{ tipo: 'autorizada' as const, folios: 9 }, { tipo: 'autorizada' as const, folios: 9, electronica: true }];
    const r = costesDelDocumento(cat, { foliosMatriz: 9, copias }, F);
    expect(r.map((c) => [c.codigo, c.unidades]).sort()).toEqual([['GESTION_ELEC', 9], ['PAPEL_TIMBRADO', 18], ['SELLO', 1], ['TIMBRE_ELEC', 9]]);
    // Sólo la electrónica: ni sello ni papel de copia.
    const solo = costesDelDocumento(cat, { foliosMatriz: 9, copias: [copias[1]] }, F);
    expect(solo.map((c) => [c.codigo, c.unidades]).sort()).toEqual([['GESTION_ELEC', 9], ['PAPEL_TIMBRADO', 9], ['TIMBRE_ELEC', 9]]);
    // El arancel de la copia no cambia: mismas líneas del 4.1 con o sin `electronica`.
    const papel = conceptosDeCopia(cat, copias[0], F);
    const elec = conceptosDeCopia(cat, copias[1], F);
    expect(elec.map((l) => [l.apartado, l.unidades])).toEqual(papel.map((l) => [l.apartado, l.unidades]));
    expect(elec[0].concepto).toBe('Copia autorizada electrónica');
    expect(calcularMinuta(cat, { fecha: F, conceptos: elec }).bloques.arancel).toBe(calcularMinuta(cat, { fecha: F, conceptos: papel }).bloques.arancel);
  });
  it('un coste que sólo va en todo documento si la notaría lo elige (siempreSi)', () => {
    const cat = structuredClone(CAT);
    cat.conmutadores.push({ id: 'IUI_PRUEBA', pregunta: '¿Se repercute?', ambito: { global: true }, opciones: [{ codigo: 'NO', etiqueta: 'No', efecto: {} }, { codigo: 'SI', etiqueta: 'Sí', efecto: {} }], porDefecto: 'NO' } as never);
    cat.costes.push({ codigo: 'CTN_IUI', nombre: 'Índice', clase: 'COSTE_CTN', bloque: 3, iva: true, retencion: true, importe: 1, fundamento: 'x', por: ['DOCUMENTO'], siempreSi: { conmutador: 'IUI_PRUEBA', igual: 'SI' } } as never);
    expect(validarCatalogo(cat)).toEqual([]);
    const h = { foliosMatriz: 3, copias: [] };
    expect(costesDelDocumento(cat, h, F).some((c) => c.codigo === 'CTN_IUI')).toBe(false); // por defecto, no
    expect(costesDelDocumento(cat, h, F, { conmutadores: { IUI_PRUEBA: 'SI' } }).find((c) => c.codigo === 'CTN_IUI')?.unidades).toBe(1);
    const malo = structuredClone(cat);
    (malo.costes.at(-1) as { siempreSi: unknown }).siempreSi = { conmutador: 'IUI_PRUEBA', igual: 'QUIZA' };
    expect(validarCatalogo(malo).join(' ')).toMatch(/no es una opción/);
  });
  it('los pasos del cálculo salen como datos, con el importe tras cada paso (para el simulador)', () => {
    const si = del('0510', { bases: { valor: 200000 }, valores: { esVivienda: true } });
    const l = calcularMinuta(CAT, { fecha: F, conceptos: si.conceptos, descuentoPct: 10 }).lineas[0];
    expect(l.pasos.map((p) => p.tipo)).toEqual(['regla', 'reduccion', 'rebaja', 'descuento']);
    expect(l.pasos.map((p) => p.importe)).toEqual([358.435226, 268.826419, 255.385098, 229.846588]);
    expect(l.pasos[0].detalle?.length).toBeGreaterThan(0);
    expect(l.pasos.at(-1)!.importe).toBe(l.importe);
  });
  it('VPO: todas las condiciones → especial por todos los conceptos', () => {
    const e = del('0510', { bases: { valor: 120000 }, valores: { esVivienda: true, vpoPrimeraTransmision: true, m2Utiles: 85 } });
    expect(e.especiales.map((x) => x.id)).toEqual(['VPO_90M2_PRUEBA']);
    expect(calcularMinuta(CAT, { fecha: F, conceptos: e.conceptos, especiales: e.especiales }).bloques.arancel).toBe(60.05);
    const grande = del('0510', { bases: { valor: 120000 }, valores: { esVivienda: true, vpoPrimeraTransmision: true, m2Utiles: 95 } });
    expect(grande.especiales).toEqual([]);
  });
  it('reducción adicional: 25 % y otro 25 % = 43,75 %', () => {
    const e = del('0510', { bases: { valor: 200000, capitalPendiente: 100000 }, valores: { esVivienda: true, pagaComprador: true } });
    expect(e.conceptos[1].reduccionPct).toBe(43.75);
  });
  it('concepto con condición y una base por cada elemento de una lista', () => {
    const e = del('0507', { valores: { adjudicaciones: [60000, 40000], conEstatutos: true } });
    expect(e.conceptos.map((c) => [c.apartado, c.base])).toEqual([['2', 60000], ['2', 40000], ['1.1.h', null]]);
    const nose = del('0507', { valores: { adjudicaciones: [60000] } });
    expect(nose.faltan).toEqual(['conEstatutos']);
    const sin = del('0507', { valores: { adjudicaciones: [60000], conEstatutos: false } });
    expect(sin.conceptos).toHaveLength(1);
  });
  it('una regla puede cambiar las franquicias de folios (cancelación por caducidad)', () => {
    const c = structuredClone(CAT);
    c.hechos!.push({ nombre: 'porCaducidad', tipo: 'SI_NO', pregunta: '¿Por caducidad?', descripcion: 'x' });
    c.actos.find((f) => f.id === 'CANCELACION')!.reglas = [
      { si: { hecho: 'porCaducidad', igual: true }, efecto: { folios: {} }, descripcion: 'Caducidad: folios como en cualquier documento', fundamento: 'x' },
    ];
    expect(validarCatalogo(c)).toEqual([]);
    const h = { foliosMatriz: 9, copias: [{ tipo: 'autorizada' as const, folios: 9 }] };
    const pago = calcularMinuta(c, { fecha: F, conceptos: conceptosDelActo(c, { codigo: '1210', fecha: F, hechos: { ...h, valores: { porCaducidad: false } } }).conceptos });
    const cad = calcularMinuta(c, { fecha: F, conceptos: conceptosDelActo(c, { codigo: '1210', fecha: F, hechos: { ...h, valores: { porCaducidad: true } } }).conceptos });
    expect(pago.lineas.find((l) => l.apartado === '7')!.importe).toBe(0);
    expect(cad.lineas.find((l) => l.apartado === '7')!.importe).toBe(30.05061); // 10 caras desde el 5.º folio
    expect(cad.lineas.find((l) => l.apartado === '4.1')!.importe).toBe(27.045549); // los 9 folios de copia
  });
  it('una opción de la notaría prevalece sobre la regla general', () => {
    const e = del('0510', { bases: { valor: 200000 }, valores: { esVivienda: true } }, { conmutadores: { SIN_25_PRUEBA: 'SIN' } });
    expect(e.conceptos[0].reduccionPct).toBe(0);
  });
  it('una regla puede depender de la opción de la notaría (sólo esa regla; las demás siguen)', () => {
    const c = structuredClone(CAT);
    c.actos.find((f) => f.id === 'COMPRAVENTA_PRUEBA')!.reglas = [
      { si: { todas: [{ hecho: 'esVivienda', igual: true }, { conmutador: 'SIN_25_PRUEBA', igual: 'CON' }] }, efecto: { reduccionPct: 25 }, descripcion: 'Vivienda, si la notaría lo aplica', fundamento: 'x' },
    ];
    c.conmutadores.find((x) => x.id === 'SIN_25_PRUEBA')!.opciones.forEach((o) => (o.efecto = {}));
    expect(validarCatalogo(c)).toEqual([]);
    const h = { bases: { valor: 200000 }, valores: { esVivienda: true } };
    const con = conceptosDelActo(c, { codigo: '0510', fecha: F, hechos: h }, { conmutadores: { SIN_25_PRUEBA: 'CON' } });
    const sin = conceptosDelActo(c, { codigo: '0510', fecha: F, hechos: h }, { conmutadores: { SIN_25_PRUEBA: 'SIN' } });
    expect(con.conceptos[0].reduccionPct).toBe(25);
    expect(sin.conceptos[0].reduccionPct ?? 0).toBe(0);
    expect(sin.faltan).toEqual([]); // la opción de la notaría siempre se sabe: no se pregunta
    const malo = structuredClone(c);
    malo.actos.find((f) => f.id === 'COMPRAVENTA_PRUEBA')!.reglas![0].si = { conmutador: 'SIN_25_PRUEBA', igual: 'QUIZA' };
    expect(validarCatalogo(malo).join(' ')).toMatch(/no es una opción del conmutador/);
  });
  it('la validación rechaza hechos no declarados y operadores que no casan', () => {
    const malo = structuredClone(CAT);
    malo.actos.find((f) => f.id === 'COMPRAVENTA_PRUEBA')!.reglas!.push(
      { si: { hecho: 'inventado', igual: true }, efecto: {}, descripcion: 'x', fundamento: 'x' },
      { si: { hecho: 'esVivienda', menorIgual: 3 }, efecto: {}, descripcion: 'y', fundamento: 'y' },
    );
    const e = validarCatalogo(malo);
    expect(e.some((x) => x.includes('«inventado» no está declarado'))).toBe(true);
    expect(e.some((x) => x.includes('no es numérico'))).toBe(true);
  });
  it('pistas de regla en una nota', async () => {
    const { pistasEnNotas } = await import('../index');
    expect(pistasEnNotas('Si es vivienda: reducción del 25 %, mínimo 90 €.').map((x) => x.split(':')[0])).toEqual(['porcentaje', 'importe', 'condición', 'mínimo o máximo']);
    expect(pistasEnNotas('Base por PEM.')).toEqual([]);
  });
});

describe('política de la notaría', () => {
  it('lee la fila y descarta lo mal formado; sin fila o sin tabla, vacía', async () => {
    const { cargarPolitica } = await import('../index');
    const p = await cargarPolitica(
      { orgPoliticaMinutacion: { findUnique: async () => ({ orgId: 'o', conmutadores: { REBAJA_N2: 'NO', X: 3 }, descuentoPct: 5, descuentoAmbito: 'raro', precios: { GESTION: 40, Y: 'a' } }) } },
      'o',
    );
    expect(p).toEqual({ conmutadores: { REBAJA_N2: 'NO' }, precios: { GESTION: 40 }, descuentoPct: 5, descuentoAmbito: 'TODOS' });
    expect(await cargarPolitica({ orgPoliticaMinutacion: { findUnique: async () => null } }, 'o')).toEqual({});
    const sinTabla = { orgPoliticaMinutacion: { findUnique: async () => Promise.reject(Object.assign(new Error(), { code: 'P2021' })) } };
    expect(await cargarPolitica(sinTabla, 'o')).toEqual({});
  });
});

describe('desistimiento (norma general 7.ª): documento redactado que no llega a autorizarse', () => {
  const conDesist = () => {
    const c = structuredClone(CAT);
    c.conmutadores.push({
      id: 'DESISTIMIENTO',
      pregunta: 'Documento no autorizado por desistimiento, ¿sobre qué derechos de la matriz se cobra la mitad?',
      ambito: { documento: true },
      opciones: [
        { codigo: 'SOLO_MATRIZ', etiqueta: 'La mitad del número 1 o 2', efecto: { desistimiento: { pct: 50, apartados: ['1', '2'] } } },
        { codigo: 'SOBRE_TODO', etiqueta: 'La mitad del número 1 o 2 y del exceso de folios (número 7)', efecto: { desistimiento: { pct: 50, apartados: ['1', '2', '7'] } } },
      ],
      porDefecto: 'SOLO_MATRIZ',
    } as never);
    return c;
  };
  const h: Hechos = { bases: { valor: 200000 }, foliosMatriz: 9, copias: [{ tipo: 'autorizada', folios: 9 }] };
  const imp = (m: ReturnType<typeof calcularMinuta>, ap: string) => m.lineas.find((l) => l.apartado === ap)!.importe;

  it('sin conmutador en el catálogo rige la norma: la mitad de los números 1 y 2', () => {
    expect(desistimientoDe(CAT)).toEqual(DESISTIMIENTO_NORMA);
    expect(DESISTIMIENTO_NORMA).toEqual({ pct: 50, apartados: ['1', '2'], conmutador: null });
  });
  it('por defecto (SOLO_MATRIZ): la mitad del número 2; folios, copias y lo demás no se cobran', () => {
    const c = conDesist();
    expect(validarCatalogo(c)).toEqual([]);
    const e = conceptosDelActo(c, { codigo: '0510', hechos: h, fecha: F });
    const normal = calcularMinuta(c, { fecha: F, conceptos: e.conceptos });
    const d = desistimientoDe(c);
    expect(d.conmutador).toMatchObject({ id: 'DESISTIMIENTO', opcion: 'SOLO_MATRIZ', porDefecto: true });
    const m = calcularMinuta(c, { fecha: F, conceptos: e.conceptos, desistimiento: d });
    expect(imp(m, '2')).toBe(euros(micro(imp(normal, '2')) / 2n));
    expect(imp(normal, '7')).toBeGreaterThan(0);
    expect(imp(m, '7')).toBe(0);
    expect(imp(m, '4.1')).toBe(0);
    expect(m.lineas.find((l) => l.apartado === '7')!.pasos.at(-1)!.tipo).toBe('desistimiento');
    expect(m.desistimiento?.conmutador?.opcion).toBe('SOLO_MATRIZ');
    expect(m.avisos.some((a) => a.startsWith('Documento no autorizado por desistimiento'))).toBe(true);
    expect(normal.desistimiento).toBeNull();
  });
  it('SOBRE_TODO: también la mitad del número 7; las copias siguen sin cobrarse', () => {
    const c = conDesist();
    const e = conceptosDelActo(c, { codigo: '0510', hechos: h, fecha: F });
    const normal = calcularMinuta(c, { fecha: F, conceptos: e.conceptos });
    const m = calcularMinuta(c, { fecha: F, conceptos: e.conceptos, desistimiento: desistimientoDe(c, { conmutadores: { DESISTIMIENTO: 'SOBRE_TODO' } }) });
    expect(imp(m, '7')).toBe(euros(micro(imp(normal, '7')) / 2n));
    expect(imp(m, '4.1')).toBe(0);
  });
  it('la mitad es de lo que valdría la línea autorizada, ya con su mínimo', () => {
    const c = conDesist();
    const linea: ConceptoMinuta = { apartado: '2', concepto: 'Base pequeña', base: 1000 };
    const normal = calcularMinuta(c, { fecha: F, conceptos: [linea] });
    const m = calcularMinuta(c, { fecha: F, conceptos: [linea], desistimiento: desistimientoDe(c) });
    expect(m.lineas[0].importe).toBe(euros(micro(normal.lineas[0].importe) / 2n));
  });
  it('el descuento de la notaría se aplica encima, sin el mínimo tras el descuento', () => {
    const c = conDesist();
    const linea: ConceptoMinuta = { apartado: '2', concepto: 'Con suelo', base: 1000, minimo: 30.050605, minimoTrasDescuento: true };
    const m = calcularMinuta(c, { fecha: F, conceptos: [linea], desistimiento: desistimientoDe(c), descuentoPct: 10 });
    expect(m.lineas[0].descuento).toBeGreaterThan(0);
    expect(m.lineas[0].importe).toBeLessThan(m.lineas[0].importeBruto);
  });
  it('un arancel especial de importe fijo se cobra a la mitad', () => {
    const c = conDesist();
    const e = conceptosDelActo(c, { codigo: '0510', fecha: F, hechos: { bases: { valor: 120000 }, valores: { esVivienda: true, vpoPrimeraTransmision: true, m2Utiles: 85 } } });
    const m = calcularMinuta(c, { fecha: F, conceptos: e.conceptos, especiales: e.especiales, desistimiento: desistimientoDe(c) });
    expect(m.bloques.arancel).toBe(30.02);
  });
  it('costes de todo documento: con desistimiento no se supone ninguno', () => {
    expect(costesDelDocumento(CAT, { foliosMatriz: 9, copias: [{ tipo: 'autorizada', folios: 9 }], desistimiento: true }, F)).toEqual([]);
  });
  it('validación: el desistimiento sólo en un conmutador de ámbito documento, y ese ámbito sólo con él', () => {
    const regla = conDesist();
    regla.actos.find((f) => f.id === 'COMPRAVENTA_PRUEBA')!.reglas = [
      { si: { hecho: 'esVivienda', igual: true }, efecto: { desistimiento: { pct: 50, apartados: ['2'] } }, descripcion: 'x', fundamento: 'x' },
    ];
    expect(validarCatalogo(regla).join(' ')).toMatch(/sólo va en un conmutador de ámbito documento/);
    const global = conDesist();
    (global.conmutadores.at(-1) as { ambito: object }).ambito = { global: true };
    expect(validarCatalogo(global).join(' ')).toMatch(/sólo va en un conmutador de ámbito documento/);
    const sinEfecto = conDesist();
    (sinEfecto.conmutadores.at(-1)!.opciones[0] as { efecto: object }).efecto = {};
    expect(validarCatalogo(sinEfecto).join(' ')).toMatch(/lleva el efecto desistimiento/);
    const pct = conDesist();
    (pct.conmutadores.at(-1)!.opciones[0].efecto as { desistimiento: { pct: number } }).desistimiento.pct = 150;
    expect(validarCatalogo(pct).join(' ')).toMatch(/% no válido/);
  });
});

describe('copia autorizada electrónica fechada por comunidad', () => {
  const reglas: ReglaCopiaElectronica[] = [
    { id: 'AN', ccaa: 'ANDALUCIA', vigenteDesde: '2027-01-01', alcance: 'x', fundamento: 'Ley 5/2021, art. 63.2' },
    { id: 'CLM', ccaa: 'CASTILLA_LA_MANCHA', vigenteDesde: null, provisional: true, alcance: 'x', fundamento: 'por verificar' },
  ];
  const cat = { ...CAT, copiaElectronica: reglas };
  const q = (ccaa: string | null, fechaAutorizacion: string) => copiaElectronicaExigida(cat, { ccaa, fechaAutorizacion });
  it('Andalucía: manda la fecha de autorización (31-12 papel, 1-1 electrónica)', () => {
    expect(q('ANDALUCIA', '2026-12-31')).toEqual({ electronica: false, regla: null, avisos: [] });
    const r = q('ANDALUCIA', '2027-01-01');
    expect(r.electronica).toBe(true);
    expect(r.regla?.id).toBe('AN');
    expect(r.avisos).toEqual([]);
  });
  it('Castilla-La Mancha sin fecha cierta: rige ya, con aviso de provisional', () => {
    const r = q('CASTILLA_LA_MANCHA', '2026-06-01');
    expect(r.electronica).toBe(true);
    expect(r.avisos.join(' ')).toMatch(/por verificar/);
  });
  it('otra comunidad, sin comunidad o catálogo sin reglas: copia simple', () => {
    expect(q('MADRID', '2027-03-01').electronica).toBe(false);
    expect(q(null, '2027-03-01').electronica).toBe(false);
    expect(copiaElectronicaExigida(CAT, { ccaa: 'ANDALUCIA', fechaAutorizacion: '2027-03-01' }).electronica).toBe(false);
  });
  it('vigenteHasta corta la regla; la de vigenteDesde más reciente manda', () => {
    const c2 = { ...CAT, copiaElectronica: [
      { id: 'A1', ccaa: 'ANDALUCIA', vigenteDesde: '2027-01-01', vigenteHasta: '2028-01-01', alcance: 'x', fundamento: 'x' },
      { id: 'A2', ccaa: 'ANDALUCIA', vigenteDesde: '2027-06-01', alcance: 'x', fundamento: 'x' },
    ] };
    expect(copiaElectronicaExigida(c2, { ccaa: 'ANDALUCIA', fechaAutorizacion: '2027-07-01' }).regla?.id).toBe('A2');
    const c3 = { ...CAT, copiaElectronica: [c2.copiaElectronica[0]] };
    expect(copiaElectronicaExigida(c3, { ccaa: 'ANDALUCIA', fechaAutorizacion: '2028-01-01' }).electronica).toBe(false);
  });
  it('fecha mal escrita: error', () => {
    expect(() => q('ANDALUCIA', '1/1/2027')).toThrow(/no válida/);
  });
  it('se carga desde el JSON y desde la BD (tipo COPIA_ELECTRONICA)', async () => {
    expect(catalogoDesdeJson({ cifras: [], actos: [], copiaElectronica: reglas }).copiaElectronica).toHaveLength(2);
    const db = {
      arancelCifrasGlobal: { findMany: async () => [{ id: 'X', regimen: 'NOTARIOS', vigenteDesde: null, cifras: {}, fundamento: 'x' }] as never },
      arancelActoGlobal: { findMany: async () => [] },
      arancelReglaGlobal: { findMany: async () => [{ id: 'COPIA_ELECTRONICA:AN', tipo: 'COPIA_ELECTRONICA', datos: reglas[0] }] },
    };
    expect((await cargarCatalogoArancel(db))?.copiaElectronica?.[0].ccaa).toBe('ANDALUCIA');
  });
  it('validación: fechas, provisional sin fecha, ids repetidos', () => {
    expect(validarCatalogo(cat)).toEqual(validarCatalogo(CAT));
    const mal = { ...CAT, copiaElectronica: [
      { id: 'A', ccaa: 'ANDALUCIA', vigenteDesde: '1-1-2027', alcance: 'x', fundamento: 'x' },
      { id: 'A', ccaa: 'ANDALUCIA', vigenteDesde: null, alcance: 'x', fundamento: 'x' },
      { id: 'B', ccaa: 'ANDALUCIA', vigenteDesde: '2027-01-01', vigenteHasta: '2026-01-01', alcance: 'x', fundamento: 'x' },
    ] };
    const e = validarCatalogo(mal).join(' | ');
    expect(e).toMatch(/vigenteDesde no es AAAA-MM-DD/);
    expect(e).toMatch(/id repetido/);
    expect(e).toMatch(/tiene que ir como provisional/);
    expect(e).toMatch(/no es posterior/);
  });
  it('tarifa nueva de un coste: mismo código con otra fecha vale y rige por fecha; misma fecha es repetido', () => {
    const base = CAT.costes.find((c) => c.codigo === 'CTN_REMISION_RP')!;
    const conNueva = { ...CAT, costes: [...CAT.costes, { ...base, importe: 1.56, vigenteDesde: '2027-01-01' }] };
    expect(validarCatalogo(conNueva).join(' | ')).not.toMatch(/CTN_REMISION_RP: repetido/);
    const coste = (fecha: string) => calcularMinuta(conNueva, { fecha, conceptos: [], costes: [{ codigo: 'CTN_REMISION_RP' }] }).costes[0].importe;
    expect(coste('2026-12-31')).toBe(1.5);
    expect(coste('2027-01-01')).toBe(1.56);
    const dobles = { ...conNueva, costes: [...conNueva.costes, { ...base, importe: 9, vigenteDesde: '2027-01-01' }] };
    expect(validarCatalogo(dobles).join(' | ')).toMatch(/CTN_REMISION_RP: repetido \(vigente desde 2027-01-01\)/);
  });
});

describe('cotejo con el Manual de minutación (Catálogo, 27-dic: F3–F6)', () => {
  const conPapel = () => {
    const c = structuredClone(CAT);
    c.costes.push({ codigo: 'PAPEL', nombre: 'Papel timbrado', clase: 'SUPLIDO', bloque: 2, iva: false, retencion: false, importe: 0.15, fundamento: 'prueba', siempre: true, por: ['FOLIO_MATRIZ', 'FOLIO_COPIA_AUTORIZADA'] });
    return c;
  };
  it('F3: el adicional opcional con base 0 no se da (como sin el dato)', () => {
    expect(del('1205', { bases: { ampliacion: 0 } }).conceptos).toHaveLength(1);
    expect(del('1205', { bases: { ampliacion: 50000 } }).conceptos).toHaveLength(2);
  });
  it('F4: el especial incluye una autorizada y dos simples; las demás se cobran por el 4.1 y el 4.2', () => {
    const c = structuredClone(CAT);
    const vpo = c.especiales.find((e) => e.id === 'VPO_90M2_PRUEBA')!;
    vpo.copiasIncluidas = { autorizadas: 1, simples: 2 };
    c.actos.push({ id: 'VPO_PRUEBA', actos: ['0599'], conceptos: [{ apartado: '2', concepto: 'Compraventa VPO', base: 'precio' }], especial: 'VPO_90M2_PRUEBA', fundamento: 'prueba' });
    expect(validarCatalogo(c)).toEqual([]);
    const hechos: Hechos = { bases: { precio: 90000 }, copias: [{ tipo: 'autorizada', folios: 3 }, { tipo: 'simple', folios: 3, veces: 3 }] };
    const e = conceptosDelActo(c, { codigo: '0599', hechos, fecha: F });
    const m = calcularMinuta(c, { fecha: F, conceptos: e.conceptos, especiales: e.especiales });
    const fuera = m.lineas.filter((l) => l.concepto.includes('no incluida'));
    expect(fuera).toHaveLength(1);
    expect(fuera[0].apartado).toBe('4.2');
    expect(fuera[0].importe).toBeGreaterThan(0);
    const sinFuera = conceptosDelActo(c, { codigo: '0599', hechos: { ...hechos, copias: [{ tipo: 'autorizada', folios: 3 }, { tipo: 'simple', folios: 3, veces: 2 }] }, fecha: F });
    const m2 = calcularMinuta(c, { fecha: F, conceptos: sinFuera.conceptos, especiales: sinFuera.especiales });
    expect(m2.bloques.arancel).toBe(60.05);
    expect(m.bloques.arancel).toBeGreaterThan(60.05);
    // Sin copiasIncluidas, el «por todos los conceptos» lo absorbe todo, como antes.
    const antes = del('0901', { bases: { capital: 3000 }, copias: [{ tipo: 'simple', folios: 3, veces: 5 }] });
    expect(calcularMinuta(CAT, { fecha: F, conceptos: antes.conceptos, especiales: antes.especiales }).bloques.arancel).toBe(150);
    const mala = structuredClone(c);
    mala.especiales.push({ id: 'MAL', nombre: 'm', importeFijo: 1, copiasIncluidas: { simples: 2 }, fundamento: 'x' });
    expect(validarCatalogo(mala)).toEqual(['especial MAL: copias incluidas sin absorber el número 4']);
  });
  it('F5: acta sin derechos y especial de error de la notaría no llevan los suplidos de todo documento', () => {
    const c = conPapel();
    c.actos.find((f) => f.id === 'SIN_DERECHOS')!.sinSuplidos = true;
    c.especiales.push({ id: 'ERROR_NOTARIA', nombre: 'Subsanación por error de la notaría', importeFijo: 0, absorbe: ['*'], sinSuplidos: true, fundamento: 'error propio' });
    c.actos.push({ id: 'SUBSANACION', actos: ['0799'], conceptos: [{ apartado: '1.1.f', concepto: 'Subsanación' }], especial: 'ERROR_NOTARIA', fundamento: 'prueba' });
    expect(validarCatalogo(c)).toEqual([]);
    const costes = costesDelDocumento(c, { foliosMatriz: 6 }, F);
    expect(costes).toEqual([{ codigo: 'PAPEL', unidades: 6 }]);
    for (const codigo of ['1650', '0799']) {
      const e = conceptosDelActo(c, { codigo, hechos: { foliosMatriz: 6 }, fecha: F });
      const m = calcularMinuta(c, { fecha: F, conceptos: e.conceptos, especiales: e.especiales, costes });
      expect(m.bloques.suplidos).toBe(0);
      expect(m.costes[0]).toMatchObject({ codigo: 'PAPEL', importe: 0, noCobrar: true });
    }
    // Un acto con derechos sí los lleva.
    const e = conceptosDelActo(c, { codigo: '1401', hechos: { foliosMatriz: 6 }, fecha: F });
    expect(calcularMinuta(c, { fecha: F, conceptos: e.conceptos, costes }).bloques.suplidos).toBe(0.9);
  });
  it('F6: el acuse unido suma su folio al número 7 y al papel timbrado', () => {
    const c = conPapel();
    c.hechos!.push({ nombre: 'acuseUnido', tipo: 'SI_NO', descripcion: 'Se une el acuse de recibo' });
    c.actos.push({
      id: 'REMISION', actos: ['1629'], conceptos: [{ apartado: '1.1.c', concepto: 'Acta de remisión' }],
      reglas: [{ si: { hecho: 'acuseUnido', igual: true }, efecto: { foliosAnadidos: 1 }, descripcion: 'Acuse unido', fundamento: 'prueba' }],
      fundamento: 'prueba',
    });
    expect(validarCatalogo(c)).toEqual([]);
    const costes = costesDelDocumento(c, { foliosMatriz: 4 }, F);
    const sin = conceptosDelActo(c, { codigo: '1629', hechos: { foliosMatriz: 4, valores: { acuseUnido: false } }, fecha: F });
    expect(sin.conceptos.find((x) => x.apartado === '7')!.unidades).toBe(0);
    const con = conceptosDelActo(c, { codigo: '1629', hechos: { foliosMatriz: 4, valores: { acuseUnido: true } }, fecha: F });
    expect(con.foliosAnadidos).toBe(1);
    expect(con.conceptos.find((x) => x.apartado === '7')!.unidades).toBe(2);
    expect(calcularMinuta(c, { fecha: F, conceptos: sin.conceptos, costes }).bloques.suplidos).toBe(0.6);
    expect(calcularMinuta(c, { fecha: F, conceptos: con.conceptos, costes }).bloques.suplidos).toBe(0.75);
    const mala = structuredClone(c);
    mala.actos.find((f) => f.id === 'REMISION')!.reglas![0].efecto = { foliosAnadidos: 0.5 };
    expect(validarCatalogo(mala)).toEqual(['acto REMISION · regla 1: folios añadidos no válidos (un entero mayor que 0)']);
  });
});

describe('sinSuplidos por regla (Catálogo, 27-dic: acta de transparencia voluntaria)', () => {
  it('la regla de la voluntaria devuelve los suplidos que la fila 1650 quita', () => {
    const c = structuredClone(CAT);
    c.costes.push({ codigo: 'PAPEL', nombre: 'Papel timbrado', clase: 'SUPLIDO', bloque: 2, iva: false, retencion: false, importe: 0.15, fundamento: 'prueba', siempre: true, por: ['FOLIO_MATRIZ'] });
    c.hechos!.push({ nombre: 'actaTransparenciaVoluntaria', tipo: 'SI_NO', descripcion: 'Acta voluntaria' });
    const f = c.actos.find((x) => x.id === 'SIN_DERECHOS')!;
    f.sinSuplidos = true;
    f.reglas = [{ si: { hecho: 'actaTransparenciaVoluntaria', igual: true }, efecto: { conceptos: [{ apartado: '1.1.c', concepto: 'Acta' }], sinSuplidos: false }, descripcion: 'Voluntaria', fundamento: 'prueba' }];
    expect(validarCatalogo(c)).toEqual([]);
    const costes = costesDelDocumento(c, { foliosMatriz: 6 }, F);
    const suplidos = (vol: boolean) => {
      const e = conceptosDelActo(c, { codigo: '1650', hechos: { foliosMatriz: 6, valores: { actaTransparenciaVoluntaria: vol } }, fecha: F });
      return calcularMinuta(c, { fecha: F, conceptos: e.conceptos, especiales: e.especiales, costes }).bloques.suplidos;
    };
    expect(suplidos(false)).toBe(0);
    expect(suplidos(true)).toBe(0.9);
    // Conceptos sin la marca (los pone la app a mano): manda la fila.
    expect(calcularMinuta(c, { fecha: F, conceptos: [{ apartado: 'sin-derechos', concepto: 'x', fila: 'SIN_DERECHOS' }], costes }).bloques.suplidos).toBe(0);
    const mala = structuredClone(c);
    mala.conmutadores[0].opciones[0].efecto = { sinSuplidos: false };
    expect(validarCatalogo(mala).some((e) => e.includes('sinSuplidos sólo va en las reglas'))).toBe(true);
  });
});

describe('respuesta de Javier al Manual (27-dic-2026)', () => {
  const circe = (papelAparte: boolean | null) => {
    const c = structuredClone(CAT);
    const sl = c.especiales.find((e) => e.id === 'SL_TELEMATICA')!;
    if (papelAparte != null) sl.copiasPapelAparte = papelAparte;
    c.conmutadores.push({
      id: 'CIRCE_COPIA_PRUEBA', pregunta: '¿Cobrar aparte la copia en papel?', ambito: { actos: ['0901'] },
      opciones: [
        { codigo: 'COBRAR_PAPEL', etiqueta: 'Se cobra aparte', efecto: {} },
        { codigo: 'ABSORCION', etiqueta: 'Absorbida', efecto: {} },
      ],
      porDefecto: 'COBRAR_PAPEL',
    });
    const fila = c.actos.find((f) => f.id === 'SL_TELEMATICA')!;
    fila.conmutadores = ['CIRCE_COPIA_PRUEBA'];
    fila.reglas = [{ si: { conmutador: 'CIRCE_COPIA_PRUEBA', igual: 'ABSORCION' }, efecto: { copiasPapelAparte: false }, descripcion: 'La notaría absorbe la copia en papel', fundamento: 'RSN 5-2-2013' }];
    return c;
  };
  const copias: Hechos = { bases: { capital: 3000 }, copias: [{ tipo: 'autorizada', folios: 6 }, { tipo: 'autorizada', folios: 6, electronica: true }] };
  const calc = (c: ReturnType<typeof circe>, politica?: Politica) => {
    const e = conceptosDelActo(c, { codigo: '0901', hechos: copias, fecha: F }, politica);
    return calcularMinuta(c, { fecha: F, conceptos: e.conceptos, especiales: e.especiales });
  };
  it('CIRCE: la copia en papel se cobra por el 4.1 aparte; la electrónica sigue absorbida', () => {
    const c = circe(true);
    expect(validarCatalogo(c)).toEqual([]);
    const m = calc(c);
    const papel = m.lineas.filter((l) => l.concepto.includes('en papel'));
    expect(papel).toHaveLength(1);
    expect(papel[0].apartado).toBe('4.1');
    expect(papel[0].importe).toBeGreaterThan(0);
    expect(m.bloques.arancel).toBeCloseTo(150 + papel[0].importe, 2);
    // La electrónica no sale aparte.
    expect(m.lineas.filter((l) => l.apartado === '4.1' && l.importe > 0)).toHaveLength(1);
  });
  it('CIRCE: la notaría puede absorberla con el conmutador (regla de la fila)', () => {
    const c = circe(true);
    expect(calc(c, { conmutadores: { CIRCE_COPIA_PRUEBA: 'ABSORCION' } }).bloques.arancel).toBe(150);
  });
  it('CIRCE: sin la marca, como antes (todo absorbido); la marca exige absorber el 4', () => {
    expect(calc(circe(null)).bloques.arancel).toBe(150);
    const mala = structuredClone(CAT);
    mala.especiales.push({ id: 'MAL', nombre: 'm', importeFijo: 1, copiasPapelAparte: true, fundamento: 'x' });
    expect(validarCatalogo(mala)).toEqual(['especial MAL: copias en papel aparte sin absorber el número 4']);
  });

  const cvSub = (h: Hechos) => {
    const c = structuredClone(CAT);
    c.actos.find((f) => f.id === 'NOVACION_L2_1994')!.financiacion = true;
    expect(validarCatalogo(c)).toEqual([]);
    const cv = conceptosDelActo(c, { codigo: '0501', hechos: { bases: { precio: 100000 }, ...h }, fecha: F, grupo: 'doc1' });
    const nov = conceptosDelActo(c, { codigo: '1204', hechos: { bases: { capital: 100000 } }, fecha: F, grupo: 'doc1' });
    return calcularMinuta(c, { fecha: F, conceptos: [...cv.conceptos, ...nov.conceptos] });
  };
  it('folios: la compraventa sólo cobra los suyos desde el 5.º; los imputados a la financiación, exentos hasta el 50.º', () => {
    const m = cvSub({ foliosMatriz: 20, foliosImputadosFinanciacion: 12 });
    const l7 = m.lineas.filter((l) => l.apartado === '7');
    // 20 − 12 = 8 folios de la compraventa: (8 − 4) × 2 = 8 caras; los 12 de la financiación, 0.
    expect(l7.map((l) => l.importe).sort((a, b) => a - b)).toEqual([0, 24.040488]);
    expect(m.avisos.some((a) => a.includes('subrogación o novación'))).toBe(false);
  });
  it('folios: más de 50 imputados devengan desde el 51.º', () => {
    const m = cvSub({ foliosMatriz: 60, foliosImputadosFinanciacion: 52 });
    const fin = m.lineas.find((l) => l.apartado === '7' && l.concepto.includes('financiación'))!;
    expect(fin.importe).toBe(12.020244); // (52 − 50) × 2 = 4 caras
  });
  it('folios: con financiación en la misma matriz y sin imputar, se cobra como antes y se avisa', () => {
    const m = cvSub({ foliosMatriz: 20 });
    expect(m.lineas.find((l) => l.apartado === '7')!.importe).toBe(96.161952); // (20 − 4) × 2 = 32 caras
    expect(m.avisos.some((a) => a.includes('subrogación o novación'))).toBe(true);
    // Sin financiación en el documento, ningún aviso.
    const solo = del('0501', { bases: { precio: 100000 }, foliosMatriz: 20 });
    expect(calcularMinuta(CAT, { fecha: F, conceptos: solo.conceptos }).avisos.some((a) => a.includes('subrogación'))).toBe(false);
  });
  // 0.12.88: el acto de financiación pregunta sus folios (llegan en `cantidades`) y la minuta los descuenta de la compraventa.
  const dosActos = (imputados: number | null, folios = 20) => {
    const c = structuredClone(CAT);
    const nov = c.actos.find((f) => f.id === 'NOVACION_L2_1994')!;
    nov.financiacion = true;
    expect(hechosDeLaFila(c, nov).map((d) => d.nombre)).toContain('foliosImputadosFinanciacion');
    expect(hechosDeLaFila(c, c.actos.find((f) => f.id === 'COMPRAVENTA')!).map((d) => d.nombre)).not.toContain('foliosImputadosFinanciacion');
    const cv = conceptosDelActo(c, { codigo: '0501', hechos: { bases: { precio: 100000 }, foliosMatriz: folios }, fecha: F, grupo: 'doc1' });
    const n = conceptosDelActo(c, { codigo: '1204', hechos: { bases: { capital: 100000 }, cantidades: imputados == null ? {} : { foliosImputadosFinanciacion: imputados } }, fecha: F, grupo: 'doc1' });
    return calcularMinuta(c, { fecha: F, conceptos: [...cv.conceptos, ...n.conceptos] });
  };
  it('folios en dos actos: la novación imputa 12 y la compraventa cobra sólo sus 8', () => {
    const m = dosActos(12);
    const l7 = m.lineas.filter((l) => l.apartado === '7');
    expect(l7.map((l) => l.importe).sort((a, b) => a - b)).toEqual([0, 24.040488]);
    expect(m.avisos.some((a) => a.includes('subrogación o novación'))).toBe(false);
  });
  it('folios en dos actos: 52 imputados de 60 devengan 4 caras; sin imputar, como antes y con aviso', () => {
    const m = dosActos(52, 60);
    expect(m.lineas.find((l) => l.apartado === '7' && l.concepto.includes('imputados a la financiación ('))!.importe).toBe(12.020244);
    expect(m.lineas.find((l) => l.apartado === '7' && l.concepto.includes('sin los 52'))!.importe).toBe(24.040488);
    const sin = dosActos(null);
    expect(sin.lineas.find((l) => l.apartado === '7')!.importe).toBe(96.161952);
    expect(sin.avisos.some((a) => a.includes('subrogación o novación'))).toBe(true);
  });
});
