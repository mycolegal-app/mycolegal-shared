import { describe, it, expect, vi, afterEach } from 'vitest';

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

/** Un navegador como Chrome: Intl no sabe euskera y devuelve inglés. */
function sinEuskera() {
  const Real = Intl.DateTimeFormat;
  vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(((loc: string, o?: Intl.DateTimeFormatOptions) =>
    new Real(String(loc).startsWith('eu') ? 'en-US' : loc, o)) as unknown as typeof Intl.DateTimeFormat);
}

describe('fechas de la agenda sin Intl del idioma', () => {
  it('con Intl que sabe el idioma, no hay tabla (se usa FullCalendar tal cual)', async () => {
    const f = await import('./fechas-calendario');
    expect(f.tablaSiFaltaIntl('es')).toBeNull();
  });

  it('Chrome sin euskera: cabeceras, lista y rango con nombres propios, nunca en inglés', async () => {
    sinEuskera();
    const f = await import('./fechas-calendario');
    const t = f.tablaSiFaltaIntl('eu');
    expect(t).not.toBeNull();
    const lun = new Date(2026, 10, 30); // lunes 30-nov-2026
    expect(f.cabeceraDia(t!, lun, 'timeGridWeek')).toBe('al. 30/11');
    expect(f.cabeceraDia(t!, lun, 'dayGridMonth')).toBe('al.');
    expect(f.diaLista(t!, lun)).toBe('al. 2026(e)ko aza. 30');
    expect(f.tituloRango(t!, lun, new Date(2026, 11, 5), 'timeGridWeek')).toBe('2026(e)ko aza. 30 – 2026(e)ko abe. 4');
    expect(f.tituloRango(t!, new Date(2026, 10, 30), new Date(2027, 0, 11), 'dayGridMonth')).toBe('2026(e)ko abendua');
    expect(f.tituloRango(t!, lun, new Date(2026, 11, 1), 'timeGridDay')).toBe('2026(e)ko aza. 30');
  });
});
