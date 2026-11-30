// Días y meses de la agenda cuando el navegador NO sabe el idioma (30-nov-2026, plan de lanzamiento de Notaría 12.12b).
//
// FullCalendar formatea con Intl del navegador, y Google Chrome no trae euskera: con `locale: eu` las cabeceras salían
// «Mon 11/30» y el rango en inglés (comprobado por Lanzamiento con el Chrome del Mac y con el Chromium de Playwright).
// Si Intl no devuelve el mes de diciembre EN ese idioma (sale inglés o el castellano de respaldo), la agenda pinta sus
// fechas con estas tablas. Se
// detecta en el navegador, no se da por hecho: donde Intl sí sabe el idioma, se sigue usando FullCalendar tal cual.

interface Tabla {
  /** Domingo primero, como Date.getDay(). */
  dias: string[];
  meses: string[];
  mesesLargos: string[];
  /** Mes y año del título de la vista mes. */
  mesAnyo: (mes: string, anyo: number) => string;
  /** Día, mes y año (vista día y extremos del rango). */
  fecha: (dia: number, mes: string, anyo: number) => string;
}

const TABLAS: Record<string, Tabla> = {
  eu: {
    dias: ["ig.", "al.", "ar.", "az.", "og.", "ol.", "lr."],
    meses: ["urt.", "ots.", "mar.", "api.", "mai.", "eka.", "uzt.", "abu.", "ira.", "urr.", "aza.", "abe."],
    mesesLargos: ["urtarrila", "otsaila", "martxoa", "apirila", "maiatza", "ekaina", "uztaila", "abuztua", "iraila", "urria", "azaroa", "abendua"],
    mesAnyo: (mes, anyo) => `${anyo}(e)ko ${mes}`,
    fecha: (dia, mes, anyo) => `${anyo}(e)ko ${mes} ${dia}`,
  },
  gl: {
    dias: ["dom.", "luns", "mar.", "mér.", "xov.", "ven.", "sáb."],
    meses: ["xan.", "feb.", "mar.", "abr.", "maio", "xuño", "xul.", "ago.", "set.", "out.", "nov.", "dec."],
    mesesLargos: ["xaneiro", "febreiro", "marzo", "abril", "maio", "xuño", "xullo", "agosto", "setembro", "outubro", "novembro", "decembro"],
    mesAnyo: (mes, anyo) => `${mes} de ${anyo}`,
    fecha: (dia, mes, anyo) => `${dia} ${mes} ${anyo}`,
  },
  ca: {
    dias: ["dg.", "dl.", "dt.", "dc.", "dj.", "dv.", "ds."],
    meses: ["gen.", "febr.", "març", "abr.", "maig", "juny", "jul.", "ag.", "set.", "oct.", "nov.", "des."],
    mesesLargos: ["gener", "febrer", "març", "abril", "maig", "juny", "juliol", "agost", "setembre", "octubre", "novembre", "desembre"],
    mesAnyo: (mes, anyo) => `${mes} de ${anyo}`,
    fecha: (dia, mes, anyo) => `${dia} ${mes} ${anyo}`,
  },
};

const cache = new Map<string, boolean>();

/** La tabla propia del idioma si el navegador no lo sabe formatear; `null` si Intl sirve (o no hay tabla). */
export function tablaSiFaltaIntl(codigo: string): Tabla | null {
  const tabla = TABLAS[codigo];
  if (!tabla) return null;
  let sabe = cache.get(codigo);
  if (sabe === undefined) {
    try {
      // Se comprueba que salga EL idioma pedido, no que no salga inglés: un navegador sin euskera puede caer en su
      // idioma de respaldo (castellano en un Chrome español: «lun», «dic.»), no sólo en inglés.
      const dic = new Date(Date.UTC(2026, 11, 15, 12));
      sabe = new Intl.DateTimeFormat(codigo, { month: "long", timeZone: "UTC" }).format(dic).toLowerCase() === tabla.mesesLargos[11];
    } catch {
      sabe = false;
    }
    cache.set(codigo, sabe);
  }
  return sabe ? null : tabla;
}

/** Cabecera de columna: el día de la semana y, salvo en la vista mes, «día/mes». */
export function cabeceraDia(t: Tabla, fecha: Date, tipoVista: string): string {
  const dia = t.dias[fecha.getDay()];
  return tipoVista === "dayGridMonth" ? dia : `${dia} ${fecha.getDate()}/${fecha.getMonth() + 1}`;
}

/** Cabecera de un día en la vista lista. */
export function diaLista(t: Tabla, fecha: Date): string {
  return `${t.dias[fecha.getDay()]} ${t.fecha(fecha.getDate(), t.meses[fecha.getMonth()], fecha.getFullYear())}`;
}

/** Título del rango visible. `fin` es exclusivo, como lo da FullCalendar. */
export function tituloRango(t: Tabla, inicio: Date, fin: Date, tipoVista: string): string {
  if (tipoVista === "dayGridMonth") {
    // La vista mes empieza en la semana del día 1: el mes es el del centro del rango.
    const medio = new Date((inicio.getTime() + fin.getTime()) / 2);
    return t.mesAnyo(t.mesesLargos[medio.getMonth()], medio.getFullYear());
  }
  const ultimo = new Date(fin.getTime() - 1);
  if (tipoVista === "timeGridDay" || inicio.toDateString() === ultimo.toDateString()) {
    return t.fecha(inicio.getDate(), t.meses[inicio.getMonth()], inicio.getFullYear());
  }
  const a = t.fecha(inicio.getDate(), t.meses[inicio.getMonth()], inicio.getFullYear());
  const b = t.fecha(ultimo.getDate(), t.meses[ultimo.getMonth()], ultimo.getFullYear());
  return `${a} – ${b}`;
}
