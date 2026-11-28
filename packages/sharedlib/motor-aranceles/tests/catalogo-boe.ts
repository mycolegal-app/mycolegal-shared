/**
 * Catálogo de referencia para las pruebas.
 *
 * Las cifras del régimen NOTARIOS están copiadas del texto consolidado del RD 1426/1989, Anexo I (BOE-A-1989-28111,
 * redacción del RD 1612/2011, leída el 28-nov-2026). Las de pólizas, de `docs/f8/polizas.md` (Decreto de 15-12-1950,
 * RD 1251/1997 y el escalado que hoy usa la app). Las filas de actos, los especiales y los conmutadores son DE PRUEBA:
 * ejercitan el mecanismo y no son el criterio del catálogo universal, que lo fija la sesión Catálogo con Javier.
 */
import type { CatalogoArancel } from '../src/catalogo';

export const CATALOGO_BOE: CatalogoArancel = {
  version: 'prueba',
  cifras: [
    {
      id: 'RD-1612-2011',
      regimen: 'NOTARIOS',
      vigenteDesde: null,
      fundamento: 'RD 1426/1989, Anexo I (RD 1612/2011); RDL 8/2010; RDL 6/2000',
      descuentoMaximoPct: 10,
      fundamentoDescuento: 'RDL 6/2000, art. 35.1',
      rebajaPct: 5,
      fundamentoRebaja: 'RDL 8/2010',
      fiscal: {
        impuestos: { COMUN: { impuesto: 'IVA', pct: 21 }, CANARIAS: { impuesto: 'IGIC', pct: 7 } },
        retencionPct: 15,
        fundamento: 'Ley 37/1992; Ley 35/2006, art. 101',
      },
      apartados: {
        '1.1.a': { nombre: 'Poderes en general', regla: { tipo: 'fijo', importe: 30.050605 }, fundamento: 'Número 1.1.a' },
        '1.1.b': { nombre: 'Poderes para pleitos', regla: { tipo: 'fijo', importe: 15.025303 }, fundamento: 'Número 1.1.b' },
        '1.1.c': { nombre: 'Actas', regla: { tipo: 'fijo', importe: 36.060726 }, fundamento: 'Número 1.1.c' },
        '1.1.d': { nombre: 'Testamentos, por otorgante', regla: { tipo: 'fijo', importe: 30.050605 }, fundamento: 'Número 1.1.d' },
        '1.1.e': { nombre: 'Capitulaciones matrimoniales', regla: { tipo: 'fijo', importe: 30.050605 }, fundamento: 'Número 1.1.e' },
        '1.1.f': { nombre: 'Subrogación, novación y cancelación de préstamos hipotecarios', regla: { tipo: 'fijo', importe: 30.050605 }, fundamento: 'Número 1.1.f' },
        '1.1.h': { nombre: 'Demás documentos', regla: { tipo: 'fijo', importe: 30.050605 }, fundamento: 'Número 1.1.h' },
        '1.2.a': { nombre: 'Poderdantes en exceso de dos', regla: { tipo: 'porUnidad', unidad: 'persona', importe: 6.010121, gratis: 2 }, fundamento: 'Número 1.2' },
        '1.2.b': { nombre: 'Apoderados en exceso de seis', regla: { tipo: 'porUnidad', unidad: 'persona', importe: 0.601012, gratis: 6 }, fundamento: 'Número 1.2' },
        '2': {
          nombre: 'Documentos de cuantía',
          regla: {
            tipo: 'escala',
            minimo: 90.151816,
            baseMinimo: 6010.12,
            tramos: [
              { hasta: 30050.61, porMil: 4.5 },
              { hasta: 60101.21, porMil: 1.5 },
              { hasta: 150253.03, porMil: 1 },
              { hasta: 601012.1, porMil: 0.5 },
              { hasta: 6010121.04, porMil: 0.3 },
            ],
            baseLibre: 6010121.04,
          },
          fundamento: 'Número 2.1',
          rebaja: true,
        },
        '3.1': {
          nombre: 'Actas de protesto',
          regla: {
            tipo: 'tramosFijos',
            tramos: [
              { hasta: 60.1, importe: 3.005061 },
              { hasta: 150.25, importe: 4.507591 },
              { hasta: 300.51, importe: 6.010121 },
              { hasta: 601.01, importe: 9.015182 },
            ],
            exceso: { cada: 601.01, importe: 0.601012 },
          },
          fundamento: 'Número 3.1',
        },
        '3.2': { nombre: 'Protesto: notificación fuera de la población, fuera de hora o pago en la notaría', regla: { tipo: 'fijo', importe: 3.005061 }, fundamento: 'Número 3.2' },
        '3.3': { nombre: 'Protesto fuera del término municipal', regla: { tipo: 'porUnidad', unidad: 'hora', importe: 6.010121 }, fundamento: 'Número 3.3' },
        '4.1': { nombre: 'Copia autorizada', regla: { tipo: 'porUnidad', unidad: 'folio', importe: 3.005061, escalones: [{ desde: 12, factor: 0.5 }] }, fundamento: 'Número 4.1' },
        '4.2': { nombre: 'Copia simple', regla: { tipo: 'porUnidad', unidad: 'folio', importe: 0.601012 }, fundamento: 'Número 4.2' },
        '4.3': { nombre: 'Custodia de documentos de más de cinco años', regla: { tipo: 'porUnidad', unidad: 'anyo', importe: 0.601012 }, factorDerechos: 2, fundamento: 'Número 4.3' },
        '4.4': { nombre: 'Copias a instancia de la Administración', regla: { tipo: 'sinDerechos' }, fundamento: 'Número 4.4' },
        '5.1': { nombre: 'Testimonios en general', regla: { tipo: 'derivado', sobre: '4.1' }, fundamento: 'Número 5.1' },
        '5.2': { nombre: 'Legitimación de firmas', regla: { tipo: 'porUnidad', unidad: 'firma', importe: 3.005061, primera: 6.010121 }, fundamento: 'Número 5.2' },
        '5.3': { nombre: 'Legitimaciones del art. 262 RN', regla: { tipo: 'derivado', sobre: '2', reduccionPct: 85 }, fundamento: 'Número 5.3' },
        '5.4': { nombre: 'Testimonio de autenticidad de fotocopia', regla: { tipo: 'porUnidad', unidad: 'folio', importe: 0.601012, primera: 3.005061 }, fundamento: 'Número 5.4' },
        '5.5': { nombre: 'Testimonio de legalización', regla: { tipo: 'porUnidad', unidad: 'notario', importe: 3.005061 }, fundamento: 'Número 5.5' },
        '5.6.a': { nombre: 'Legitimación de certificaciones del Registro Civil', regla: { tipo: 'derivado', sobre: '5.2', factor: 0.5 }, fundamento: 'Número 5.6' },
        '5.6.b': { nombre: 'Legalización de certificaciones del Registro Civil', regla: { tipo: 'derivado', sobre: '5.5', factor: 0.5 }, fundamento: 'Número 5.6' },
        '6.1.a': { nombre: 'Depósito de testamento cerrado u ológrafo', regla: { tipo: 'fijo', importe: 6.010121 }, fundamento: 'Número 6.1' },
        '6.1.b': { nombre: 'Conservación y custodia al retirar el depósito', regla: { tipo: 'porUnidad', unidad: 'anyo', importe: 1.202024 }, fundamento: 'Número 6.1' },
        '6.2.a': { nombre: 'Apertura de libro de actas', regla: { tipo: 'fijo', importe: 9.015182 }, fundamento: 'Número 6.2' },
        '6.2.a.folios': { nombre: 'Apertura de libro de actas, por folio', regla: { tipo: 'porUnidad', unidad: 'folio', importe: 0.060101 }, fundamento: 'Número 6.2' },
        '6.2.b': { nombre: 'Diligencias de adhesión, ratificación u otras', regla: { tipo: 'porUnidad', unidad: 'diligencia', importe: 3.005061 }, fundamento: 'Número 6.2' },
        '6.3.a': { nombre: 'Salida dentro del término municipal', regla: { tipo: 'porUnidad', unidad: 'hora', importe: 18.030363 }, fundamento: 'Número 6.3.a' },
        '6.3.b': { nombre: 'Salida fuera del término, en festivo, de guardia o fuera de horario', regla: { tipo: 'porUnidad', unidad: 'hora', importe: 24.040484 }, fundamento: 'Número 6.3.b' },
        '6.4': { nombre: 'Venta pública y ejecución extrajudicial', regla: { tipo: 'derivado', sobre: '2' }, fundamento: 'Número 6.4' },
        '7': { nombre: 'Folios de matriz', regla: { tipo: 'porUnidad', unidad: 'cara', importe: 3.005061 }, fundamento: 'Número 7' },
        'sin-derechos': { nombre: 'Sin derechos', regla: { tipo: 'sinDerechos' }, fundamento: 'Catálogo universal' },
      },
    },
    {
      id: 'D-1950-POLIZAS',
      regimen: 'POLIZAS',
      vigenteDesde: null,
      fundamento: 'Decreto de 15-12-1950 (ep. 15 y 17); RD 1251/1997, DA única; RDL 6/1999, art. 2.tres (máximos)',
      descuentoMaximoPct: null,
      apartados: {
        'P.CORTO': { nombre: 'Póliza a seis meses o menos (ep. 15)', regla: { tipo: 'escala', minimo: 0, baseMinimo: 0, tramos: [{ hasta: null, porMil: 1 }] }, porParte: true, fundamento: 'Decreto 15-12-1950, ep. 15' },
        'P.LARGO': { nombre: 'Póliza a más de seis meses (ep. 17)', regla: { tipo: 'escala', minimo: 0, baseMinimo: 0, tramos: [{ hasta: null, porMil: 1.5 }] }, porParte: true, fundamento: 'Decreto 15-12-1950, ep. 17' },
        'PB.CORTO.SIN': {
          nombre: 'Escalado del despacho, corto, sin garantes',
          regla: { tipo: 'escala', minimo: 0, baseMinimo: 0, tramos: [{ hasta: 240404.84, porMil: 2 }, { hasta: 300506.05, porMil: 1 }, { hasta: null, porMil: 0.25 }] },
          fundamento: 'Escalado colegial (descuento sobre un arancel de máximos)',
        },
        'PB.LARGO.SIN': {
          nombre: 'Escalado del despacho, largo, sin garantes',
          regla: { tipo: 'escala', minimo: 0, baseMinimo: 0, tramos: [{ hasta: 90151.82, porMil: 3 }, { hasta: 150253.03, porMil: 2 }, { hasta: 300506.05, porMil: 1 }, { hasta: null, porMil: 0.25 }] },
          fundamento: 'Escalado colegial (descuento sobre un arancel de máximos)',
        },
        'PB.CORTO.CON': {
          nombre: 'Escalado del despacho, corto, con garantes',
          regla: { tipo: 'escala', minimo: 0, baseMinimo: 0, tramos: [{ hasta: 90151.82, porMil: 3 }, { hasta: 150253.03, porMil: 2 }, { hasta: 300506.05, porMil: 1 }, { hasta: null, porMil: 0.25 }] },
          fundamento: 'Escalado colegial (descuento sobre un arancel de máximos)',
        },
        'PB.LARGO.CON': {
          nombre: 'Escalado del despacho, largo, con garantes',
          regla: {
            tipo: 'segunBase',
            variantes: [
              { desde: 0, regla: { tipo: 'escala', minimo: 0, baseMinimo: 0, tramos: [{ hasta: 48080.97, porMil: 4.5 }, { hasta: null, porMil: 1.5 }] } },
              { desde: 90151.82, regla: { tipo: 'escala', minimo: 0, baseMinimo: 0, tramos: [{ hasta: 90151.82, porMil: 3 }, { hasta: 150253.03, porMil: 2 }, { hasta: 300506.05, porMil: 1 }, { hasta: null, porMil: 0.25 }] } },
            ],
          },
          fundamento: 'Escalado colegial (descuento sobre un arancel de máximos)',
        },
        'P.DESPLAZAMIENTO': { nombre: 'Desplazamiento', regla: { tipo: 'fijo', importe: 24.040484 }, fundamento: 'RD 1251/1997, DA única 1.2.º' },
      },
    },
  ],
  actos: [
    { id: 'COMPRAVENTA', actos: ['0501'], conceptos: [{ apartado: '2', concepto: 'Compraventa', base: 'precio' }], fundamento: 'prueba' },
    {
      id: 'PRESTAMO_HIPOTECARIO',
      actos: ['1201'],
      conceptos: [{ apartado: '2', concepto: 'Préstamo hipotecario', base: 'responsabilidad', reduccionPct: 25, basePct: 70, minimo: 90, minimoTrasDescuento: true }],
      adicionales: [{ apartado: '1.1.a', concepto: 'Poder irrevocable' }],
      fundamento: 'prueba',
    },
    { id: 'NOVACION_L2_1994', actos: ['1204'], conceptos: [{ apartado: '2', concepto: 'Novación', base: 'capital', reduccionPct: 50 }], folios: { matrizGratisHasta: 10 }, fundamento: 'prueba' },
    { id: 'CANCELACION', actos: ['1210'], conceptos: [{ apartado: '1.1.f', concepto: 'Cancelación de hipoteca' }], folios: { matrizGratisHasta: null, copiaCobraHasta: 4 }, fundamento: 'prueba' },
    { id: 'PODER', actos: ['1401'], conceptos: [{ apartado: '1.1.a', concepto: 'Poder general' }], fundamento: 'prueba' },
    { id: 'TESTAMENTO', actos: ['0201'], conceptos: [{ apartado: '1.1.d', concepto: 'Testamento abierto', veces: 'otorgantes' }], fundamento: 'prueba' },
    { id: 'ACTAS', actos: ['16'], conceptos: [{ apartado: '1.1.c', concepto: 'Acta' }], fundamento: 'prueba' },
    { id: 'SIN_DERECHOS', actos: ['1650'], conceptos: [{ apartado: 'sin-derechos', concepto: 'Sin derechos' }], fundamento: 'prueba' },
    { id: 'SL_TELEMATICA', actos: ['0901'], conceptos: [{ apartado: '2', concepto: 'Constitución de SL', base: 'capital' }], especial: 'SL_TELEMATICA', fundamento: 'prueba' },
    { id: 'MORATORIA', actos: ['1231'], conceptos: [{ apartado: '2', concepto: 'Moratoria', base: 'capital' }], especial: 'MORATORIA_PRUEBA', fundamento: 'prueba' },
    {
      id: 'POLIZA_PRESTAMO',
      actos: ['1701'],
      regimen: 'POLIZAS',
      conceptos: [{ apartado: 'P.LARGO', concepto: 'Intervención de póliza', base: 'importe', minimo: 12.020242 }],
      conmutadores: ['POLIZAS_ESCALA'],
      fundamento: 'prueba',
    },
  ],
  especiales: [
    { id: 'SL_TELEMATICA', nombre: 'SL por vía telemática, por todos los conceptos', importeFijo: 150, absorbe: ['*'], fundamento: 'Número 1.1.g' },
    { id: 'MORATORIA_PRUEBA', nombre: 'Moratoria (prueba)', sobre: '2', reduccionPct: 75, minimo: 10, maximo: 30, absorbe: ['4', '7'], fundamento: 'prueba' },
  ],
  costes: [
    { codigo: 'SELLO', nombre: 'Sello de seguridad', clase: 'SUPLIDO', bloque: 2, iva: false, retencion: false, importe: 0.15, fundamento: 'RSN 3-1-2023' },
    { codigo: 'CTN_REMISION_RP', nombre: 'Remisión telemática al Registro', clase: 'COSTE_CTN', bloque: 3, iva: true, retencion: true, importe: 1.5, fundamento: 'Tabla CTN' },
    { codigo: 'GESTION', nombre: 'Gestión', clase: 'EXTRA_LIBRE', bloque: 3, iva: true, retencion: true, fundamento: 'Precio del despacho' },
    { codigo: 'IUI_GRABACION', nombre: 'Grabación del Índice Único', clase: 'NO_REPERCUTIBLE', bloque: 3, iva: true, retencion: true, fundamento: 'prueba' },
  ],
  conmutadores: [
    {
      id: 'FOLIO_ELECTRONICO',
      pregunta: '¿Cómo se cobran las caras del protocolo electrónico?',
      ambito: { apartado: '7', variante: 'electronico' },
      opciones: [
        { codigo: 'N7', etiqueta: 'Por el número 7', efecto: {} },
        { codigo: 'CERO', etiqueta: 'No se cobran', efecto: { noCobrar: true } },
      ],
      porDefecto: 'N7',
    },
    {
      id: 'POLIZAS_ESCALA',
      pregunta: '¿Qué escala se aplica a las pólizas?',
      ambito: { actos: ['1701'] },
      opciones: [
        { codigo: 'DECRETO', etiqueta: 'Decreto de 1950, por parte', efecto: { escala: 'P' } },
        { codigo: 'ESCALADO', etiqueta: 'Escalado del despacho', efecto: { escala: 'PB' } },
      ],
      porDefecto: 'ESCALADO',
      provisional: true,
      preguntaPendiente: 'Nº 122',
    },
  ],
};
