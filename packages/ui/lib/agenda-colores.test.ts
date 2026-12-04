import { describe, it, expect } from 'vitest';
import { colorDeEvento, COLORES_AGENDA_DEFECTO, COLOR_OCUPADO, tiposCitaSchema } from './agenda-colores';

// #1126 — tipos de cita propios de la notaría, con su color.
describe('agenda · tipos de cita propios (#1126)', () => {
  const tipos = [{ id: 'visita01', color: '#16a34a' }];

  it('una cita con tipo propio se pinta con su color', () => {
    expect(colorDeEvento({ kind: 'evento', tipo: 'FIRMA', tipoCitaId: 'visita01' }, COLORES_AGENDA_DEFECTO, tipos)).toBe('#16a34a');
  });

  it('si el tipo propio ya no existe, vuelve al color de su tipo base', () => {
    expect(colorDeEvento({ kind: 'evento', tipo: 'FIRMA', tipoCitaId: 'borrado' }, COLORES_AGENDA_DEFECTO, tipos)).toBe(COLORES_AGENDA_DEFECTO.firma);
  });

  it('una cita privada ajena sigue siendo gris aunque tenga tipo propio', () => {
    expect(colorDeEvento({ kind: 'evento', tipo: 'FIRMA', tipoCitaId: 'visita01', meta: { masked: true } }, COLORES_AGENDA_DEFECTO, tipos)).toBe(COLOR_OCUPADO);
  });

  it('sin tipos propios todo sigue como antes', () => {
    expect(colorDeEvento({ kind: 'evento', tipo: 'REUNION' }, COLORES_AGENDA_DEFECTO)).toBe(COLORES_AGENDA_DEFECTO.reunion);
  });

  it('valida nombre, color y tipo base', () => {
    expect(tiposCitaSchema.safeParse([{ nombre: 'Llamada', color: '#000000', base: 'CONSULTA' }]).success).toBe(true);
    expect(tiposCitaSchema.safeParse([{ nombre: '', color: '#000000', base: 'CONSULTA' }]).success).toBe(false);
    expect(tiposCitaSchema.safeParse([{ nombre: 'X', color: 'rojo', base: 'CONSULTA' }]).success).toBe(false);
    expect(tiposCitaSchema.safeParse([{ nombre: 'X', color: '#000000', base: 'BODA' }]).success).toBe(false);
  });
});
