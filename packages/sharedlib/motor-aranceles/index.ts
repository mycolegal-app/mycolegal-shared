/**
 * @mycolegal-app/sharedlib/motor-aranceles — el motor único de minutación (F8 del plan de FacturaE).
 *
 * Una sola implementación del Arancel de los Notarios (RD 1426/1989) y del de pólizas, que leen las cifras, los criterios
 * por acto, los especiales, los costes y los conmutadores del catálogo universal. Lo usan el Revisor (Consultor),
 * LegiFirma, Archivo, Tramitación, Pólizas y FacturaE.
 *
 *   const cat = await cargarCatalogoArancel(prisma);
 *   const e = conceptosDelActo(cat, { codigo: '0501', fecha, hechos: { bases: { precio: 200000 }, foliosMatriz: 9 } }, politica);
 *   const minuta = calcularMinuta(cat, { fecha, conceptos: e.conceptos, especiales: e.especiales, retiene: false });
 */
export * from './src/catalogo';
export * from './src/minuta';
export * from './src/actos';
export * from './src/polizas';
export * from './src/cargar';
export { aplicarRegla, type Medida, type Resultado } from './src/reglas';
export { evaluar, describir, pistasEnNotas, type ValorHecho, type Veredicto } from './src/condiciones';
export { anyosOFraccion, anyosCumplidos, masDeAnyos } from './src/fechas';
export { micro, euros, aTexto, formatoEur, alCentimo, type Micro } from './src/importe';
