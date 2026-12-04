"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import listPlugin from "@fullcalendar/list";
import interactionPlugin from "@fullcalendar/interaction";
import esLocale from "@fullcalendar/core/locales/es";
import caLocale from "@fullcalendar/core/locales/ca";
import euLocale from "@fullcalendar/core/locales/eu";
import glLocale from "@fullcalendar/core/locales/gl";
import { cabeceraDia, diaLista, tablaSiFaltaIntl, tituloRango as tituloDelRango } from "./fechas-calendario";
import type { EventContentArg } from "@fullcalendar/core";
import { pedirConCacheDeSesion } from "../../lib/cache-sesion";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Contact,
  Hourglass,
  ListChecks,
  MoreHorizontal,
  Palette,
  Printer,
  Tags,
} from "lucide-react";
import {
  ToolbarButton,
  ToolbarChip,
  ToolbarGroup,
  ToolbarGroupButton,
  ToolbarIconButton,
  ToolbarMenu,
  ToolbarSegmented,
  ToolbarSeparator,
  ToolbarSplitButton,
} from "./agenda-toolbar";
import { LoadingSpinner } from "../shared/loading-spinner";
import { NavLink } from "../shared/nav-link";
import { PageTitle } from "../layout/page-title";
import { useI18n } from "../i18n/i18n-context";
import {
  CATEGORIAS_COLOR,
  COLORES_AGENDA_DEFECTO,
  colorDeEvento,
  fondoBloqueo,
  TIPOS_BASE,
  type ColoresAgenda,
  type CategoriaColor,
  type TipoBase,
  type TipoCitaPropio,
} from "../../lib/agenda-colores";

// #1126 — fila del diálogo «Tipos y colores»: un tipo propio, guardado (con id) o
// recién añadido (sin id; el servidor se lo pone).
type TipoPropioForm = { id?: string; nombre: string; color: string; base: TipoBase; activo: boolean };

// #787/#795 — Los bloqueos son eventos de FONDO de FullCalendar, que les pone
// `opacity: .3` al elemento entero: el motivo del bloqueo se veía gris al 30%
// sobre verde claro y no se leía ("las letras no se leen"). Aquí se anula esa
// opacidad —la translucidez va en el propio color, ver `fondoBloqueo`— y se
// superpone un rayado diagonal neutro: es la marca de "no disponible" con
// cualquier color que la notaría elija en su paleta, y lo que distingue un
// bloqueo de una reunión si alguien escoge el mismo rojo para los dos.
const RAYADO_BLOQUEO =
  "repeating-linear-gradient(135deg, rgba(0,0,0,0.10) 0 5px, transparent 5px 12px)";
// #950 — En Mes y Lista el bloqueo va como evento normal (ver `display` abajo):
// mismo rayado, para que se lea como bloqueo y no como una cita más.
const CSS_BLOQUEO =
  `.fc .agenda-bloqueo.fc-bg-event{opacity:1;background-image:${RAYADO_BLOQUEO}}` +
  `.fc .agenda-bloqueo.fc-daygrid-event,.fc .agenda-bloqueo.fc-list-event td{background-image:${RAYADO_BLOQUEO}}`;

// F31 (Phase 10) — Agenda derivada.
// Pinta expedientes con fechaPrevistaFirma + protocolos con fechaFirma
// dentro de la ventana visible. No mantiene estado propio: cada cambio de
// vista pide al backend el rango actual.

type AgendaEvent = {
  id: string;
  kind: "expediente" | "protocolo" | "evento" | "bloqueo";
  // #185 — solo en hitos (kind "evento"):
  eventoId?: string;
  tipo?: "CONSULTA" | "REUNION" | "FIRMA" | "OTRO";
  // #281 Fase 2 — solo en bloqueos (kind "bloqueo"):
  bloqueoId?: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  url: string | null;
  meta: Record<string, unknown>;
};

// #185 — formulario del diálogo de agenda. Al crear desde un hueco se puede
// agendar la FIRMA de un expediente o un HITO (consulta/reunión/otro).
type EventoForm = {
  id: string | null;
  modo: "hito" | "firma" | "bloqueo";
  titulo: string;
  tipo: "CONSULTA" | "REUNION" | "FIRMA" | "OTRO";
  // #1126 — tipo propio de la notaría (cuelga de `tipo`, que es su tipo base).
  tipoCitaId?: string | null;
  // #629/#630 — solo para hitos de tipo FIRMA: a quién se le asigna y si va
  // señalada. Se envían siempre; el servidor los ignora si el tipo no es FIRMA.
  asignadoId: string;
  // #1077 — quién apuntó la cita; se propone el usuario actual.
  agendadoPorId: string;
  importante: boolean;
  inicio: string; // datetime-local
  fin: string; // datetime-local
  descripcion: string;
  // #372 — visibilidad de la cita manual (modo "hito").
  visibilidad: "PUBLICA" | "PRIVADA";
  // modo "firma":
  expedienteId: string | null;
  expedienteLabel: string;
  // #281 Fase 2 — modo "bloqueo": para quién ("" = toda la notaría).
  usuarioId: string;
  // #626 — con quién es la cita (directorio de Contactos) y si el notario sale
  // del despacho a firmar (banco, domicilio…).
  contactoId: string | null;
  contactoLabel: string;
  esSalida: boolean;
  lugar: string;
  // #672 — expediente abierto desde esta cita, si ya se abrió. No es editable
  // desde aquí: se establece al dar de alta el expediente. Sirve para ofrecer
  // la puerta ("crear expediente") o el enlace, según haya uno o no.
  expedienteVinculadoId: string | null;
  expedienteVinculadoRef: string | null;
  // #672 — ese expediente está anulado: la cita sigue viva y hay que cancelarla
  // a mano (o abrir otro expediente), pero eso lo decide una persona.
  expedienteVinculadoAnulado: boolean;
  // #964 — el usuario ha vinculado a mano la cita a un expediente YA existente
  // (dado de alta por otro camino): viaja en el guardado como `expedienteId`.
  vinculoCambiado?: boolean;
  // #731 — se está EDITANDO una firma ya agendada, no creando una. No basta con
  // `id`, que es el del hito de agenda y una firma no tiene: la firma vive en el
  // expediente. De esto dependen el título del diálogo, que no se ofrezca
  // cambiar de modo (una firma agendada no se convierte en un bloqueo) y que se
  // pueda saltar a la ficha.
  firmaExistente: boolean;
  // #1113 — cita periódica (sólo al crear una cita manual): cada N semanas hasta una fecha. "" = no se repite.
  repetirCada?: "" | "1" | "2" | "3" | "4";
  repetirHasta?: string;
  // La serie de la cita que se edita (para ofrecer borrar «esta y las siguientes»).
  serieId?: string | null;
};

// Convierte un Date a valor de <input type="datetime-local"> en horario local.
function toLocalInput(d: Date): string {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

// #670 — La paleta ya no vive aquí: pasa a ser POR TIPO de cita y configurable
// por la notaría (`${apiBase}/agenda/colores`). El porqué del cambio y las dos cosas
// que NO son configurables están en `agenda-colores.ts`.

// #627 — Iniciales del empleado que lleva el expediente. En la agenda de papel
// que usaban, cada firma empieza por ellas ("SG- INSTANCIA Y TESTAMENTO...") y
// es lo que se busca de un vistazo para saber de quién es la firma. Dos letras
// como máximo: es una marca de reconocimiento, no un nombre legible.
function inicialesEmpleado(nombre: string | null): string | null {
  if (!nombre) return null;
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return null;
  return partes.slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
}

// #185 (Etapa 3) — horario de firma de la notaría (para ver huecos libres).
type Horario = { diasLaborables: number[]; horaInicio: string; horaFin: string };
const DEFAULT_HORARIO: Horario = { diasLaborables: [1, 2, 3, 4, 5], horaInicio: "08:00", horaFin: "20:00" };

/**
 * #707 — Desplaza una hora "HH:MM" el nº de horas indicado, sin salirse del día.
 * Se usa para que la franja VISIBLE del calendario sea un poco más ancha que el
 * horario laboral: el horario dice cuándo se firma, no hasta dónde puede mirar
 * el notario.
 */
function margenHorario(hhmm: string, horas: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h)) return hhmm;
  const desplazada = Math.min(Math.max(h + horas, 0), 24);
  // FullCalendar admite "24:00" como fin de día; como inicio no tiene sentido.
  return `${String(desplazada).padStart(2, "0")}:${String(m || 0).padStart(2, "0")}`;
}
const DIAS_SEMANA = ["dom", "lun", "mar", "mie", "jue", "vie", "sab"] as const;

// M-20 (#706) — Duraciones por defecto (`${apiBase}/agenda/duraciones`).
type DuracionesAgenda = {
  defectos: Record<string, number>;
  tipos: Record<string, number>;
  /** Código IUI de 4 dígitos o familia de 2 → minutos de la firma. */
  actos: Record<string, number>;
  familias: { codigo: string; nombre: string }[];
  catalogo: { codigo: string; nombre: string }[];
};
type DuracionesForm = { tipos: Record<string, string>; actos: { codigo: string; minutos: string }[] };

/** Tipos de cita con duración propia, en el orden en que se enseñan. */
const TIPOS_DURACION = ["firma", "consulta", "reunion", "otro", "legifirma", "polizas", "cancelaciones"] as const;

/**
 * Propuesta de la Notaría Micó (#706), por familia del catálogo: 10 minutos para
 * testamentos, poderes y pólizas; 25 para herencias, préstamos e hipotecas (una
 * compraventa con hipoteca toma la mayor) y el acta de transparencia; 15 el resto.
 * Solo rellena el formulario: no pisa lo que ya haya para otros actos.
 */
const PROPUESTA_ACTOS: Record<string, number> = { "02": 10, "14": 10, "17": 10, "11": 25, "12": 25, "1650": 25 };
function aplicarPropuesta(form: DuracionesForm): DuracionesForm {
  const resto = form.actos.filter((a) => !(a.codigo.trim() in PROPUESTA_ACTOS));
  return {
    tipos: { ...form.tipos, firma: "15" },
    actos: [...Object.entries(PROPUESTA_ACTOS).map(([codigo, min]) => ({ codigo, minutos: String(min) })), ...resto],
  };
}

function nombreActo(d: DuracionesAgenda, codigo: string): string | null {
  if (codigo.length === 2) return d.familias.find((f) => f.codigo === codigo)?.nombre ?? null;
  if (codigo.length === 4) return d.catalogo.find((a) => a.codigo === codigo)?.nombre ?? null;
  return null;
}

export interface AgendaViewProps {
  /**
   * Raíz de la API de la app que la monta. En Notaría es la suya; en Pólizas,
   * LegiFirma y Archivo apunta a su proxy hacia el canal de servicio de Notaría,
   * que es la dueña de los datos (ver PLAN_AGENDA_GLOBAL).
   */
  apiBase?: string;
  /**
   * Piezas que solo existen en Notaría. El modo "firma" busca expedientes y el
   * alta de expediente desde una cita (#672) llevan a pantallas que las otras
   * apps no tienen: allí se ocultan, no fallan.
   */
  capacidades?: { expedientes?: boolean };
}

/**
 * #1049 — Botón «Quitar» dentro de un bloqueo en Día/Semana. Ahí el bloqueo es un
 * evento de FONDO, y FullCalendar no avisa de los clics sobre ellos (`eventClick`
 * no salta): solo se podía quitar desde Mes o Lista, y nadie lo sabía. Los
 * escuchadores son NATIVOS y paran la propagación en el propio botón: FullCalendar
 * escucha `mousedown`/`touchstart` en su contenedor para empezar a seleccionar
 * franjas, y con los eventos sintéticos de React el clic abriría también «Nueva cita».
 */
function BotonQuitarBloqueo({ label, onQuitar }: { label: string; onQuitar: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const accion = useRef(onQuitar);
  accion.current = onQuitar;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const parar = (e: Event) => e.stopPropagation();
    const pulsar = (e: Event) => {
      e.stopPropagation();
      e.preventDefault();
      accion.current();
    };
    el.addEventListener("mousedown", parar);
    el.addEventListener("pointerdown", parar);
    el.addEventListener("touchstart", parar);
    el.addEventListener("click", pulsar);
    return () => {
      el.removeEventListener("mousedown", parar);
      el.removeEventListener("pointerdown", parar);
      el.removeEventListener("touchstart", parar);
      el.removeEventListener("click", pulsar);
    };
  }, []);
  return (
    <button
      ref={ref}
      type="button"
      title={label}
      data-testid="agenda-quitar-bloqueo"
      className="pointer-events-auto ml-1 shrink-0 rounded border border-gray-400 bg-white/90 px-1.5 py-0 text-[10px] font-medium text-gray-700 hover:bg-white hover:text-red-700"
    >
      ✕ {label}
    </button>
  );
}

/** #1079 — `https://legifirma.test.mycolegal.app` → `https://notaria.test.mycolegal.app/contactos`. */
export function urlContactosNotaria(origen: string): string {
  return `${origen.replace(/^(https?:\/\/)[^.]+/, "$1notaria")}/contactos`;
}

// 30-nov-2026: los locales de FullCalendar en euskera y catalán no traen los textos de la cabecera (oculta a la vista,
// pero se lee) de la vista Lista ni el «cerrar» del popover: salían «Time / Event / Close» en inglés. Se completan aquí.
const caLocaleCompleto = { ...caLocale, timeHint: "Hora", eventHint: "Esdeveniment", closeHint: "Tanca" };
const euLocaleCompleto = { ...euLocale, timeHint: "Ordua", eventHint: "Ekitaldia", closeHint: "Itxi" };

export function AgendaView({ apiBase = "/api", capacidades }: AgendaViewProps) {
  const conExpedientes = capacidades?.expedientes ?? true;
  const { t, language } = useI18n();
  // 28-nov-2026: días, meses y botones del calendario en el idioma del usuario (antes, siempre castellano).
  const calLocale = language === "CAT" || language === "VAL" ? caLocaleCompleto : language === "EUS" ? euLocaleCompleto : language === "GAL" ? glLocale : esLocale;
  // 30-nov-2026: si el navegador no sabe el idioma (Chrome no trae euskera), FullCalendar pintaba días y meses en
  // inglés. Entonces las fechas salen de una tabla propia (fechas-calendario.ts).
  const tablaFechas = typeof window === "undefined" ? null : tablaSiFaltaIntl(calLocale.code);
  const router = useRouter();
  const calendarRef = useRef<FullCalendar | null>(null);
  // El `<input type="date">` ya no se ve: lo dispara el icono de la
  // barra de navegación, que necesita una referencia para abrir su calendario.
  const fechaRef = useRef<HTMLInputElement>(null);
  // #662 — fecha del selector "ir al día". Se mantiene en sincronía con lo que
  // se está viendo (`datesSet`) para que el control no se quede mostrando una
  // fecha vieja cuando se navega con las flechas.
  const [fechaIr, setFechaIr] = useState("");
  // La barra de navegación (flechas, «hoy», rango y vistas) la pintamos
  // nosotros, no FullCalendar: mientras la pintara él había una segunda
  // tipografía y unos tamaños de botón que no controlábamos. Para eso hay que
  // reflejar aquí lo que el calendario tiene puesto en cada momento.
  const [vista, setVista] = useState("timeGridWeek");
  const [tituloRango, setTituloRango] = useState("");
  const [events, setEvents] = useState<AgendaEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [onlyMine, setOnlyMine] = useState(false);
  // #185 — los firmados (protocolos) son historial; por defecto los ocultamos
  // para centrar la agenda en las firmas previstas (lo realmente agendado).
  const [showFirmados, setShowFirmados] = useState(false);
  // #372 — semana laboral (L-V) por defecto: oculta el fin de semana para
  // aprovechar el ancho. Se puede alternar a semana completa. Si la notaría
  // trabaja en fin de semana (según su horario), arranca en semana completa.
  const [showWeekend, setShowWeekend] = useState(false);
  // #372 — leyenda de colores plegable.
  const [showLegend, setShowLegend] = useState(false);
  // #185 — diálogo de hito (crear/editar/borrar).
  const [form, setForm] = useState<EventoForm | null>(null);
  const [saving, setSaving] = useState(false);
  // #281 Fase 2 — empleados para el selector "para quién" del bloqueo.
  const [empleados, setEmpleados] = useState<{ id: string; displayName: string }[]>([]);
  // 5 min en sessionStorage: la plantilla casi no cambia y se pide en cada página.
  useEffect(() => {
    pedirConCacheDeSesion(`${apiBase}/catalogs/empleados?pageSize=200`, { vidaMs: 5 * 60_000 })
      .then((r) => {
        const data = Array.isArray(r.json?.data) ? r.json.data : [];
        setEmpleados(data.map((e: any) => ({ id: e.id, displayName: e.displayName })));
      })
      .catch(() => setEmpleados([]));
  }, []);
  // #281 Fase 4 — diálogo del feed .ics saliente (URL + copiar + regenerar).
  const [icsUrl, setIcsUrl] = useState<string | null>(null);
  const [icsOpen, setIcsOpen] = useState(false);
  const [icsCopiado, setIcsCopiado] = useState(false);

  async function abrirIcs() {
    setIcsOpen(true);
    setIcsCopiado(false);
    try {
      const res = await fetch(`${apiBase}/agenda/ics-token`);
      const j = await res.json();
      if (res.ok && j?.data?.path) {
        setIcsUrl(`${window.location.origin}${j.data.path}`);
      }
    } catch {
      // se muestra vacío; el usuario puede reintentar regenerando.
    }
  }

  async function regenerarIcs() {
    if (!confirm(t("agendaPage.icsRegenerarConfirm"))) return;
    try {
      const res = await fetch(`${apiBase}/agenda/ics-token`, { method: "POST" });
      const j = await res.json();
      if (res.ok && j?.data?.path) {
        setIcsUrl(`${window.location.origin}${j.data.path}`);
        setIcsCopiado(false);
      }
    } catch (e: any) {
      setError(e.message);
    }
  }

  // #670 — Paleta de la notaría. Se carga una vez; si falla, valen los defectos.
  const [colores, setColores] = useState<ColoresAgenda>(COLORES_AGENDA_DEFECTO);
  const [coloresForm, setColoresForm] = useState<ColoresAgenda | null>(null);
  // #1126 — tipos de cita propios de la notaría. Si el servidor aún no los conoce
  // (404 de una Notaría anterior), la agenda sigue con los cuatro de siempre.
  const [tiposPropios, setTiposPropios] = useState<TipoCitaPropio[]>([]);
  const [tiposForm, setTiposForm] = useState<TipoPropioForm[]>([]);
  const [errorTipos, setErrorTipos] = useState("");
  useEffect(() => {
    fetch(`${apiBase}/agenda/colores`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (j?.data) setColores(j.data); })
      .catch(() => {});
    fetch(`${apiBase}/agenda/tipos`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (Array.isArray(j?.data)) setTiposPropios(j.data); })
      .catch(() => {});
  }, []);

  function abrirColores() {
    setErrorTipos("");
    setTiposForm(tiposPropios.map((x) => ({ ...x })));
    setColoresForm({ ...colores });
  }

  async function guardarColores() {
    if (!coloresForm) return;
    const filas = tiposForm.map((x) => ({ ...x, nombre: x.nombre.trim() }));
    if (filas.some((x) => !x.nombre)) { setErrorTipos(t("agendaPage.tiposErrNombre")); return; }
    const nombres = filas.map((x) => x.nombre.toLocaleLowerCase("es"));
    if (new Set(nombres).size !== nombres.length) { setErrorTipos(t("agendaPage.tiposErrDuplicado")); return; }
    setSaving(true);
    setErrorTipos("");
    try {
      const res = await fetch(`${apiBase}/agenda/colores`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(coloresForm),
      });
      if (!res.ok) throw new Error(t("agendaPage.errGuardar"));
      const j = await res.json();
      setColores(j.data ?? coloresForm);
      const rt = await fetch(`${apiBase}/agenda/tipos`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(filas),
      });
      const jt = await rt.json().catch(() => null);
      if (!rt.ok) throw new Error(jt?.error?.message || t("agendaPage.errGuardar"));
      if (Array.isArray(jt?.data)) setTiposPropios(jt.data);
      setColoresForm(null);
    } catch (e: any) {
      setErrorTipos(e.message);
    } finally {
      setSaving(false);
    }
  }

  /** #1126 — tipos que se ofrecen en el desplegable de la cita: los activos y, si la cita ya lleva uno desactivado, ese también. */
  function tiposOfrecidos(actual?: string | null) {
    return tiposPropios.filter((x) => x.activo || x.id === actual);
  }

  // M-20 (#706) — Duraciones por defecto: por tipo de cita y, en las firmas de
  // expediente, por acto o familia de actos. Existían por dentro desde #281 pero
  // solo se cambiaban en base de datos. Se cargan una vez; si falla, el alta
  // sigue proponiendo media hora como siempre.
  const [duraciones, setDuraciones] = useState<DuracionesAgenda | null>(null);
  const [duracionesForm, setDuracionesForm] = useState<DuracionesForm | null>(null);
  useEffect(() => {
    fetch(`${apiBase}/agenda/duraciones`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (j?.data) setDuraciones(j.data); })
      .catch(() => {});
  }, []);

  // #1077 — Tipos de cita que exigen «Agendada por» y «Empleado responsable», por
  // notaría. Si no se puede leer, no se exige nada aquí; el servidor decide al guardar.
  const [obligatorios, setObligatorios] = useState<{ tipos: string[]; yo: string | null }>({ tipos: [], yo: null });
  const [obligatoriosForm, setObligatoriosForm] = useState<string[] | null>(null);
  useEffect(() => {
    fetch(`${apiBase}/agenda/campos-obligatorios`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (j?.data) setObligatorios(j.data); })
      .catch(() => {});
  }, []);

  async function guardarObligatorios() {
    if (!obligatoriosForm) return;
    setSaving(true);
    try {
      const res = await fetch(`${apiBase}/agenda/campos-obligatorios`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipos: obligatoriosForm }),
      });
      const j = await res.json().catch(() => null);
      if (!res.ok) throw new Error(j?.error?.message ?? t("agendaPage.errGuardar"));
      setObligatorios(j.data);
      setObligatoriosForm(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  /** Minutos por defecto de un tipo de cita: los de la notaría, o los de la plataforma. */
  function minutosTipo(tipo: EventoForm["tipo"]): number {
    const k = tipo.toLowerCase();
    return duraciones?.tipos[k] ?? duraciones?.defectos[k] ?? duraciones?.defectos.default ?? 30;
  }

  function abrirDuraciones() {
    if (!duraciones) return;
    setDuracionesForm({
      tipos: Object.fromEntries(TIPOS_DURACION.map((k) => [k, duraciones.tipos[k] != null ? String(duraciones.tipos[k]) : ""])),
      actos: Object.entries(duraciones.actos)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([codigo, min]) => ({ codigo, minutos: String(min) })),
    });
  }

  async function guardarDuraciones() {
    if (!duracionesForm) return;
    setSaving(true);
    try {
      const tipos = Object.fromEntries(
        Object.entries(duracionesForm.tipos).map(([k, v]) => [k, v.trim() ? Number(v) : null]),
      );
      const actos = Object.fromEntries(
        duracionesForm.actos
          .filter((a) => a.codigo.trim() && a.minutos.trim())
          .map((a) => [a.codigo.trim(), Number(a.minutos)]),
      );
      const res = await fetch(`${apiBase}/agenda/duraciones`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipos, actos }),
      });
      const j = await res.json().catch(() => null);
      if (!res.ok) throw new Error(j?.error?.message ?? t("agendaPage.errGuardar"));
      setDuraciones(j.data);
      setDuracionesForm(null);
      // Las firmas sin hora de fin se pintan con la duración nueva.
      calendarRef.current?.getApi().refetchEvents();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  // #185 (Etapa 3) — horario de firma (huecos) + su diálogo de configuración.
  const [horario, setHorario] = useState<Horario>(DEFAULT_HORARIO);
  const [horarioForm, setHorarioForm] = useState<Horario | null>(null);
  useEffect(() => {
    fetch(`${apiBase}/agenda/horario`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.data) {
          setHorario(j.data);
          // #372 — si la notaría trabaja sábado (6) o domingo (0), arranca
          // mostrando el fin de semana; si no, en semana laboral.
          const dias: number[] = j.data.diasLaborables ?? [];
          if (dias.includes(0) || dias.includes(6)) setShowWeekend(true);
        }
      })
      .catch(() => {});
  }, []);

  async function guardarHorario() {
    if (!horarioForm) return;
    setSaving(true);
    try {
      const res = await fetch(`${apiBase}/agenda/horario`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(horarioForm),
      });
      if (!res.ok) throw new Error(t("agendaPage.errGuardar"));
      setHorario(horarioForm);
      setHorarioForm(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  function refetchActual() {
    const api = calendarRef.current?.getApi();
    if (api) fetchRange(api.view.activeStart, api.view.activeEnd);
  }

  // #281 Fase 5b — conflictos (solapes) de la franja elegida. Aviso blando.
  type Conflicto = { id: string; title: string; start: string; end: string };
  const [conflictos, setConflictos] = useState<{ firmas: Conflicto[]; bloqueos: Conflicto[] } | null>(null);
  const formModo = form?.modo;
  const formInicio = form?.inicio;
  const formFin = form?.fin;
  const formId = form?.id;
  useEffect(() => {
    if ((formModo !== "firma" && formModo !== "hito") || !formInicio) {
      setConflictos(null);
      return;
    }
    let cancel = false;
    const tid = setTimeout(() => {
      const params = new URLSearchParams({ inicio: new Date(formInicio).toISOString() });
      if (formModo === "hito" && formFin) params.set("fin", new Date(formFin).toISOString());
      if (formId) params.set("excludeId", `evento-${formId}`);
      fetch(`${apiBase}/agenda/conflictos?${params.toString()}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (!cancel) setConflictos(j?.data ?? null);
        })
        .catch(() => {});
    }, 300);
    return () => {
      cancel = true;
      clearTimeout(tid);
    };
  }, [formModo, formInicio, formFin, formId]);

  // #185 — buscador de expedientes para el modo "firma".
  // #626 — buscador del contacto de la cita (mismo patrón que el de expediente).
  const [contBusqueda, setContBusqueda] = useState("");
  const [contResultados, setContResultados] = useState<
    { id: string; nombre: string; apellidos: string | null; razonSocial: string | null }[]
  >([]);
  const [expBusqueda, setExpBusqueda] = useState("");
  const [expResultados, setExpResultados] = useState<{ id: string; numero: number; referencia: string | null }[]>([]);
  // #794 — La búsqueda ya ha respondido para el texto actual. Distingue "aún no
  // hay resultados porque no se ha buscado" de "se buscó y no hay ninguno",
  // que es cuando hay que avisar (ver el aviso bajo el buscador).
  const [expBuscado, setExpBuscado] = useState(false);
  useEffect(() => {
    // #716 — En Pólizas, LegiFirma o Archivo no hay expedientes: sin esto se
    // pediría a un endpoint que allí no existe y el buscador daría error.
    if (!conExpedientes || !form || form.modo !== "firma" || form.expedienteId || expBusqueda.trim().length < 2) {
      setExpResultados([]);
      setExpBuscado(false);
      return;
    }
    let cancel = false;
    setExpBuscado(false);
    const id = setTimeout(() => {
      fetch(`${apiBase}/expedientes?search=${encodeURIComponent(expBusqueda.trim())}&pageSize=8&incluirTerminados=true`)
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (cancel) return;
          if (Array.isArray(j?.data)) setExpResultados(j.data);
          setExpBuscado(true);
        })
        .catch(() => {});
    }, 250);
    return () => {
      cancel = true;
      clearTimeout(id);
    };
  }, [expBusqueda, form, conExpedientes]);

  // #964 — buscador para VINCULAR una cita existente a un expediente que se dio de
  // alta por otro camino (no desde la cita). Mismo endpoint que el de las firmas,
  // con su propio estado para no mezclarse con el modo "firma".
  const [vincAbierto, setVincAbierto] = useState(false);
  const [vincBusqueda, setVincBusqueda] = useState("");
  const [vincResultados, setVincResultados] = useState<{ id: string; numero: number; referencia: string | null }[]>([]);
  useEffect(() => {
    if (!conExpedientes || !vincAbierto || vincBusqueda.trim().length < 2) {
      setVincResultados([]);
      return;
    }
    let cancel = false;
    const id = setTimeout(() => {
      fetch(`${apiBase}/expedientes?search=${encodeURIComponent(vincBusqueda.trim())}&pageSize=8&incluirTerminados=true`)
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (!cancel && Array.isArray(j?.data)) setVincResultados(j.data);
        })
        .catch(() => {});
    }, 250);
    return () => {
      cancel = true;
      clearTimeout(id);
    };
  }, [vincBusqueda, vincAbierto, conExpedientes, apiBase]);
  useEffect(() => {
    setVincAbierto(false);
    setVincBusqueda("");
  }, [form?.id]);

  // #626 — buscador del contacto citado (solo en modo hito, que es la cita
  // manual). Reutiliza el directorio de Contactos: nada que mantener aparte.
  useEffect(() => {
    if (!form || form.modo !== "hito" || form.contactoId || contBusqueda.trim().length < 2) {
      setContResultados([]);
      return;
    }
    let cancel = false;
    const id = setTimeout(() => {
      // #1079 — Por la API de la agenda, que las demás apps reenvían a Notaría: `/api/catalogs/clientes`
      // no existe en LegiFirma, Archivo ni Consultor y allí esta búsqueda nunca encontraba a nadie.
      fetch(`${apiBase}/agenda/contactos?search=${encodeURIComponent(contBusqueda.trim())}&pageSize=8`)
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (!cancel && Array.isArray(j?.data)) setContResultados(j.data);
        })
        .catch(() => {});
    }, 250);
    return () => {
      cancel = true;
      clearTimeout(id);
    };
  }, [contBusqueda, form]);

  // #628 — Un único punto de apertura del diálogo en blanco. Cada entrada
  // (arrastrar un hueco, "+ Nueva cita", "+ Nuevo bloqueo") decide con qué modo
  // abre y ya no se puede cambiar dentro: el selector de tres modos que había
  // sobraba, porque el título del diálogo ya dice qué se está creando.
  /**
   * #652 — Al mover el INICIO, el fin se desplaza con él conservando la
   * duración. Antes el fin se quedaba clavado en el día que trajera el diálogo
   * (por defecto, hoy), así que cambiar el inicio a otro día dejaba una cita
   * que empezaba un día y terminaba otro, o directamente al revés.
   */
  function cambiarInicio(nuevoInicio: string) {
    if (!form) return;
    const antes = new Date(form.inicio).getTime();
    const despues = new Date(nuevoInicio).getTime();
    const finAntes = form.fin ? new Date(form.fin).getTime() : NaN;
    const duracion =
      Number.isFinite(antes) && Number.isFinite(finAntes) && finAntes > antes
        ? finAntes - antes
        : minutosTipo(form.tipo) * 60_000;
    setForm({
      ...form,
      inicio: nuevoInicio,
      fin: Number.isFinite(despues) ? toLocalInput(new Date(despues + duracion)) : form.fin,
    });
  }

  // M-20 — sin `fin`, la cita dura lo que la notaría tenga fijado para su tipo.
  function abrirDialogo(modo: EventoForm["modo"], inicio: Date, fin?: Date) {
    const tipoInicial: EventoForm["tipo"] = modo === "hito" ? "REUNION" : "CONSULTA";
    fin ??= new Date(inicio.getTime() + minutosTipo(tipoInicial) * 60_000);
    setError("");
    setExpBusqueda("");
    setExpResultados([]);
    setContBusqueda("");
    setContResultados([]);
    setForm({
      id: null,
      modo,
      titulo: "",
      tipo: tipoInicial,
      inicio: toLocalInput(inicio),
      fin: toLocalInput(fin),
      descripcion: "",
      visibilidad: "PUBLICA",
      expedienteId: null,
      expedienteLabel: "",
      usuarioId: "",
      contactoId: null,
      contactoLabel: "",
      esSalida: false,
      lugar: "",
      asignadoId: "",
      agendadoPorId: obligatorios.yo ?? "",
      importante: false,
      expedienteVinculadoId: null,
      expedienteVinculadoRef: null,
      expedienteVinculadoAnulado: false,
      firmaExistente: false,
    });
  }

  /**
   * #662 — Cambiar qué se está creando sin salir del diálogo.
   *
   * Arrastrar un hueco abre en modo "firma", que exige expediente. Es lo
   * correcto para el caso más frecuente —agendar la firma de un expediente— y
   * cambiar el modo por defecto degradaría esas firmas a citas sueltas, sin
   * vínculo con su expediente. Pero la notaría quiere usar la agenda para todo
   * (reuniones, consultas, apartar horas) y el gesto natural las llevaba al
   * único modo que no sirve para eso, sin salida: desde #628 no hay selector
   * dentro y había que cancelar e ir a buscar el botón de la barra.
   *
   * Se conserva la hora elegida, que es lo que el usuario acaba de decidir con
   * el ratón, y se limpian los campos propios del modo que se abandona para no
   * arrastrar un expediente a una cita que ya no lo lleva.
   */
  // #794 — `titulo` opcional: al salir del modo firma porque lo tecleado no era
  // un expediente ("visita médica en bcn…"), ese texto es el título de la cita
  // o el motivo del bloqueo. Descartarlo obligaba a escribirlo dos veces.
  function cambiarModo(nuevoModo: EventoForm["modo"], titulo?: string) {
    if (!form) return;
    setError("");
    setExpBusqueda("");
    setExpResultados([]);
    setForm({
      ...form,
      modo: nuevoModo,
      tipo: nuevoModo === "hito" ? "REUNION" : "CONSULTA",
      tipoCitaId: null,
      expedienteId: null,
      expedienteLabel: "",
      usuarioId: "",
      ...(titulo?.trim() ? { titulo: titulo.trim() } : {}),
    });
  }

  // Arrastrar un hueco del calendario es agendar una firma (#628).
  //
  // #650/#652 — Salvo cuando la selección viene de una celda de DÍA COMPLETO
  // (vista de mes): allí no hay hora que arrastrar, así que FullCalendar da las
  // 00:00 del día. Con eso se abría el diálogo de firma de expediente a
  // medianoche, fuera del horario visible del calendario, y quien no traía un
  // expediente a mano se quedaba sin poder guardar. Clicar un día abre ahora la
  // misma ventana que "+ Nueva cita", a la primera hora laborable de ese día;
  // el tipo FIRMA está en su desplegable, así que se puede agendar igual.
  function openCrear(inicio: Date, fin: Date, allDay = false) {
    if (!allDay) {
      abrirDialogo("firma", inicio, fin);
      return;
    }
    const [h, m] = horario.horaInicio.split(":").map(Number);
    const dia = new Date(inicio);
    dia.setHours(h ?? 9, m ?? 0, 0, 0);
    abrirDialogo("hito", dia);
  }

  // Media hora de duración: el hueco por defecto de los botones de la barra,
  // que no parten de un arrastre.
  //
  // #680 — Partía siempre de `new Date()`, así que tras navegar a otro día (el
  // selector "Ir al día" de #662, las flechas ‹ › o un cambio de mes) los
  // botones seguían proponiendo HOY y había que corregir la fecha a mano en el
  // diálogo. Ahora se mira lo que el calendario tiene delante:
  //   · si hoy cae dentro del rango visible, se conserva el comportamiento de
  //     siempre (la próxima hora en punto), que es lo útil en la semana en curso;
  //   · si no, se propone la primera hora laborable del día al que se ha ido,
  //     igual que hace `openCrear` al clicar una celda de la vista de mes.
  // Se usa `getDate()` (la fecha a la que se ha navegado) y no `activeStart`:
  // en la vista de mes el rango arranca en los últimos días del mes anterior.
  function proximoHueco(): [Date, Date] {
    const api = calendarRef.current?.getApi();
    const v = api?.view;
    const ahora = new Date();

    if (!api || !v || (ahora >= v.activeStart && ahora < v.activeEnd)) {
      const inicio = new Date(ahora);
      inicio.setMinutes(0, 0, 0);
      inicio.setHours(inicio.getHours() + 1);
      return [inicio, new Date(inicio.getTime() + 30 * 60000)];
    }

    const [h, m] = horario.horaInicio.split(":").map(Number);
    const inicio = new Date(api.getDate());
    inicio.setHours(h ?? 9, m ?? 0, 0, 0);
    return [inicio, new Date(inicio.getTime() + 30 * 60000)];
  }

  // #372 — "+ Nueva cita": abre el diálogo directamente en modo hito (cita
  // manual), sin tener que arrastrar un hueco.
  function openNuevaCita() {
    abrirDialogo("hito", proximoHueco()[0]);
  }

  // #628 — "+ Nuevo bloqueo": los bloqueos se creaban solo desde el selector de
  // modos del diálogo, así que al retirarlo se quedaban sin puerta de entrada.
  function openNuevoBloqueo() {
    abrirDialogo("bloqueo", ...proximoHueco());
  }

  /**
   * #731/#732 — Abrir una FIRMA ya agendada para moverla.
   *
   * Antes, clicar una firma en el calendario NAVEGABA al expediente y nada más.
   * El notario lo contaba así: "clico en la cita y no me sale más que que ya
   * está agendado"; y desde el expediente tampoco daba con dónde cambiar la
   * fecha, porque el editor es un lápiz diminuto al lado de la fecha prevista.
   * O sea que mover una firma de día —cosa que pasa a diario— no tenía ningún
   * camino evidente.
   *
   * Ahora abre el MISMO diálogo que ya servía para crear la firma desde un
   * hueco, con su expediente ya vinculado. No hace falta nada nuevo en el
   * servidor: `guardarEvento` en modo "firma" hace un PATCH del expediente con
   * la fecha, la hora de fin, la salida y el lugar, que es exactamente lo que
   * hay que cambiar. El enlace al expediente no se pierde: pasa a estar dentro
   * del diálogo, que es donde se necesita.
   */
  function openEditarFirma(ev: AgendaEvent) {
    const expedienteId = (ev.meta?.expedienteId as string | null) ?? null;
    // Sin expediente no hay nada que editar; se conserva el comportamiento
    // anterior (abrir la ficha) antes que enseñar un diálogo que no guarda.
    if (!expedienteId) {
      if (ev.url) router.push(ev.url);
      return;
    }
    setForm({
      id: null,
      modo: "firma",
      titulo: ev.title,
      tipo: "FIRMA",
      inicio: toLocalInput(new Date(ev.start)),
      fin: toLocalInput(new Date(ev.end)),
      descripcion: "",
      visibilidad: "PUBLICA",
      expedienteId,
      expedienteLabel: (ev.meta?.expedienteRef as string | null) ?? ev.title,
      usuarioId: "",
      contactoId: null,
      contactoLabel: "",
      esSalida: ev.meta?.esSalida === true,
      lugar: (ev.meta?.lugar as string | null) ?? "",
      asignadoId: "",
      agendadoPorId: obligatorios.yo ?? "",
      importante: false,
      expedienteVinculadoId: expedienteId,
      expedienteVinculadoRef: (ev.meta?.expedienteRef as string | null) ?? null,
      expedienteVinculadoAnulado: false,
      firmaExistente: true,
    });
  }

  function openEditar(ev: AgendaEvent) {
    // #1084 — la búsqueda de contacto de la cita anterior no puede seguir escrita
    // en esta: parecía que el contacto había cambiado en todas las citas.
    setError("");
    setContBusqueda("");
    setContResultados([]);
    setForm({
      id: ev.eventoId ?? null,
      modo: "hito",
      titulo: ev.title,
      tipo: ev.tipo ?? "OTRO",
      tipoCitaId: (ev.meta?.tipoCitaId as string | null) ?? null,
      inicio: toLocalInput(new Date(ev.start)),
      fin: toLocalInput(new Date(ev.end)),
      descripcion: (ev.meta?.descripcion as string) ?? "",
      visibilidad: (ev.meta?.visibilidad as EventoForm["visibilidad"]) ?? "PUBLICA",
      expedienteId: null,
      expedienteLabel: "",
      usuarioId: "",
      contactoId: (ev.meta?.contactoId as string | null) ?? null,
      contactoLabel: (ev.meta?.contacto as string | null) ?? "",
      esSalida: ev.meta?.esSalida === true,
      lugar: (ev.meta?.lugar as string | null) ?? "",
      // #629/#630 — al reabrir una firma hay que recuperar a quién está
      // asignada y si va señalada, o editarla las borraría sin querer.
      asignadoId: (ev.meta?.asignadoId as string | null) ?? "",
      agendadoPorId: (ev.meta?.agendadoPorId as string | null) ?? "",
      importante: ev.meta?.importante === true,
      // #672 — si de esta cita ya salió un expediente, el diálogo lo enseña en
      // vez de volver a ofrecer crearlo.
      expedienteVinculadoId: (ev.meta?.expedienteId as string | null) ?? null,
      expedienteVinculadoRef: (ev.meta?.expedienteRef as string | null) ?? null,
      expedienteVinculadoAnulado: ev.meta?.expedienteAnulado === true,
      firmaExistente: false,
      serieId: (ev.meta?.serieId as string | null) ?? null,
    });
  }

  const citaExigeCampos = form?.modo === "hito" && obligatorios.tipos.includes(form.tipo);
  const faltanCamposCita = citaExigeCampos && (!form?.agendadoPorId || !form?.asignadoId);

  async function guardarEvento() {
    if (!form) return;
    setSaving(true);
    try {
      let res: Response;
      if (form.modo === "firma") {
        // #185 — asignar la firma de un expediente al hueco (su fechaPrevistaFirma).
        if (!form.expedienteId) {
          setError(t("agendaPage.errSinExpediente"));
          setSaving(false);
          return;
        }
        res = await fetch(`${apiBase}/expedientes/${form.expedienteId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fechaPrevistaFirma: new Date(form.inicio).toISOString(),
            // #650 — y su hora de fin, que hasta ahora no se pedía ni se
            // guardaba: la agenda deducía 45' de la duración por tipo. Vacío
            // vuelve a esa deducción.
            finPrevistoFirma: form.fin ? new Date(form.fin).toISOString() : null,
            // #626 — salida fuera del despacho para esta firma.
            firmaEsSalida: form.esSalida,
            lugarFirma: form.lugar.trim() || null,
          }),
        });
      } else if (form.modo === "bloqueo") {
        // #281 Fase 2 — crear un bloqueo de día/franja. usuarioId "" = notaría.
        res = await fetch(`${apiBase}/agenda/bloqueos`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            titulo: form.titulo.trim() || null,
            inicio: new Date(form.inicio).toISOString(),
            fin: new Date(form.fin || form.inicio).toISOString(),
            usuarioId: form.usuarioId || null,
          }),
        });
      } else {
        if (!form.titulo.trim()) {
          setError(t("agendaPage.errSinTitulo"));
          setSaving(false);
          return;
        }
        // #1084 — un nombre escrito sin elegirlo de la lista no se guarda: avisar
        // antes que dar por puesto un contacto que la cita no tendrá.
        if (!form.contactoId && contBusqueda.trim()) {
          setError(t("agendaPage.errContactoSinElegir"));
          setSaving(false);
          return;
        }
        if (!form.id && form.repetirCada && (!form.repetirHasta || form.repetirHasta < form.inicio.slice(0, 10))) {
          setError(t("agendaPage.errRepetirHasta"));
          setSaving(false);
          return;
        }
        const payload = {
          titulo: form.titulo.trim(),
          tipo: form.tipo,
          // #1126 — null quita el tipo propio; el servidor fija `tipo` al base del propio.
          tipoCitaId: form.tipoCitaId ?? null,
          inicio: new Date(form.inicio).toISOString(),
          fin: form.fin ? new Date(form.fin).toISOString() : null,
          descripcion: form.descripcion.trim() || null,
          visibilidad: form.visibilidad,
          // #626 — contacto citado y salida fuera del despacho.
          contactoId: form.contactoId,
          esSalida: form.esSalida,
          lugar: form.lugar.trim() || null,
          // #629/#630 — el servidor los descarta si el tipo no es FIRMA.
          asignadoId: form.asignadoId || null,
          agendadoPorId: form.agendadoPorId || null,
          importante: form.importante,
          // #1113 — sólo al crear: el servidor crea una cita por repetición.
          ...(!form.id && form.modo === "hito" && form.repetirCada && form.repetirHasta
            ? { repetir: { cadaSemanas: Number(form.repetirCada), hasta: form.repetirHasta } }
            : {}),
          // #964 — vínculo a un expediente existente, solo si se ha cambiado aquí.
          ...(form.id && form.vinculoCambiado ? { expedienteId: form.expedienteVinculadoId } : {}),
        };
        res = await fetch(form.id ? `${apiBase}/agenda/eventos/${form.id}` : `${apiBase}/agenda/eventos`, {
          method: form.id ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      }
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error?.message || t("agendaPage.errGuardar"));
      }
      setForm(null);
      refetchActual();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function borrarEvento() {
    if (!form?.id) return;
    if (!confirm(t("agendaPage.confirmBorrar"))) return;
    // #1113 — en una cita de una serie: Aceptar = esta y las siguientes; Cancelar = sólo esta.
    const serie = form.serieId ? confirm(t("agendaPage.confirmBorrarSerie")) : false;
    setSaving(true);
    try {
      const res = await fetch(`${apiBase}/agenda/eventos/${form.id}${serie ? "?serie=siguientes" : ""}`, { method: "DELETE" });
      if (!res.ok) throw new Error(t("agendaPage.errBorrar"));
      setForm(null);
      refetchActual();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  // #281 Fase 2 — borrar un bloqueo (al clicarlo en el calendario).
  async function borrarBloqueo(bloqueoId: string) {
    if (!confirm(t("agendaPage.confirmBorrarBloqueo"))) return;
    try {
      const res = await fetch(`${apiBase}/agenda/bloqueos/${bloqueoId}`, { method: "DELETE" });
      if (!res.ok) throw new Error(t("agendaPage.errBorrar"));
      refetchActual();
    } catch (e: any) {
      setError(e.message);
    }
  }

  const fetchRange = useCallback(
    async (from: Date, to: Date) => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({
          from: from.toISOString(),
          to: to.toISOString(),
        });
        if (onlyMine) params.set("asignadoId", "CURRENT");
        const res = await fetch(`${apiBase}/agenda?${params.toString()}`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error?.message || t("agendaPage.errLoad"));
        setEvents(json.data || []);
      } catch (e: any) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    },
    [onlyMine, t],
  );

  // Cuando cambia onlyMine forzamos un refetch del rango actual.
  useEffect(() => {
    const api = calendarRef.current?.getApi();
    if (!api) return;
    fetchRange(api.view.activeStart, api.view.activeEnd);
  }, [fetchRange]);

  // #281 Fase 1 — render del evento: para expedientes a firmar añadimos
  // titular, acto(s) y empleado bajo el título; el resto usa el render básico.
  function renderEventContent(arg: EventContentArg) {
    const kind = arg.event.extendedProps.kind as AgendaEvent["kind"] | undefined;
    // #787/#795 — Un bloqueo no es una cita: no tiene hora en la tarjeta ni
    // titular ni empleado, solo el motivo. Se rotula en negro y en negrita
    // sobre el fondo translúcido rayado, con el signo de prohibido delante,
    // que es lo que se pidió: que se lea y que no parezca que la hora está
    // libre. Sin motivo, se pone la palabra de la leyenda para que el bloque
    // diga al menos qué es.
    if (kind === "bloqueo") {
      // #950 — Fuera de la rejilla horaria (Mes, Lista) el bloqueo no ocupa sus
      // horas en pantalla: se dice cuáles son, o el día se lee como libre.
      const enRejilla = arg.view.type.startsWith("timeGrid");
      const hhmm = (d: Date | null) =>
        d ? d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : "";
      const horario = enRejilla
        ? null
        : arg.event.allDay
          ? t("agendaPage.bloqueoTodoElDia")
          : `${hhmm(arg.event.start)}–${hhmm(arg.event.end)}`;
      const motivo = arg.event.title || (enRejilla ? t("agendaPage.leyenda.bloqueo") : t("agendaPage.bloqueado"));
      const bloqueoId = arg.event.extendedProps.bloqueoId as string | undefined;
      return (
        <div className="flex items-start justify-between gap-1 px-1 py-0.5 text-[11px] font-semibold leading-tight text-gray-900">
          <span className="truncate">
            <span aria-hidden="true">⛔ </span>
            {horario ? `${horario} · ${motivo}` : motivo}
          </span>
          {/* #1049 — en Día/Semana no se puede pulsar el bloqueo (ver BotonQuitarBloqueo). */}
          {enRejilla && bloqueoId && (
            <BotonQuitarBloqueo label={t("agendaPage.quitarBloqueo")} onQuitar={() => void borrarBloqueo(bloqueoId)} />
          )}
        </div>
      );
    }
    const meta = (arg.event.extendedProps.meta ?? {}) as Record<string, unknown>;
    const titular = (meta.titular as string | null) ?? null;
    const actos = (meta.actos as string[] | undefined) ?? [];
    const asignado = (meta.asignado as string | null) ?? null;
    // #1013 — una cita con expediente vinculado, a la hora de su firma, ES la
    // firma en la agenda (el bloque de firma ya no se pinta aparte). Se rotula
    // con las iniciales del empleado y el titular, pero la CABECERA sigue siendo
    // el título de la cita: es lo que la notaría escribió y lo que reclamaba.
    const citaDeFirma = kind === "evento" && meta.esFirmaDeExpediente === true;
    const extra = kind === "expediente" || citaDeFirma;
    // #372 — candado en las citas privadas: enmascarada (ajena) muestra solo
    // "🔒 Ocupado"; la propia lleva el candado junto a su título.
    const masked = kind === "evento" && meta.masked === true;
    const privadaMia = kind === "evento" && meta.visibilidad === "PRIVADA" && meta.esMia === true;
    // #626 — contacto citado y salida fuera del despacho.
    const contacto = (meta.contacto as string | null) ?? null;
    const esSalida = meta.esSalida === true;
    const lugar = (meta.lugar as string | null) ?? null;
    // #372 — en las vistas de rejilla horaria (Día/Semana) la altura del bloque
    // la fija la duración de la cita, así que las líneas de detalle (titular,
    // actos, empleado) no caben en firmas cortas y la última quedaba cortada a
    // media altura. En timeGrid mostramos solo lo esencial; el detalle completo
    // se ve en Mes/Lista y al hacer clic.
    const compact = arg.view.type.startsWith("timeGrid");
    // #627 — En una firma prevista la cabecera es el ACTO JURÍDICO precedido de
    // las iniciales del empleado, no "EXP-123 — Firma prevista". El número de
    // expediente se comía la línea entera sin decir nada que no se sepa al
    // abrirlo, y lo que hace falta de un vistazo es qué se firma y de quién es.
    // Si el expediente aún no tiene acto asignado se cae al título de siempre,
    // que al menos identifica el bloque.
    // #629 — un hito de tipo FIRMA lleva empleado asignado igual que la firma
    // de un expediente, así que se rotula igual. El nombre no viaja en el meta
    // (no hay relación declarada), se resuelve con la lista ya cargada.
    const esHitoFirma =
      kind === "evento" && !masked && arg.event.extendedProps.tipo === "FIRMA";
    const asignadoHito = esHitoFirma
      ? (empleados.find((e) => e.id === meta.asignadoId)?.displayName ?? null)
      : null;
    const iniciales = inicialesEmpleado(extra ? asignado : asignadoHito);
    const cabecera = extra && !citaDeFirma && actos.length > 0 ? actos.join(", ") : arg.event.title;
    // #630 — firma señalada. Un signo delante basta: el bloque es estrecho y
    // una palabra entera le comería la línea al acto.
    const importante = meta.importante === true && !masked;
    // #626 — en Día/Semana la hora ya está en el eje del margen izquierdo, y a
    // la altura del bloque; repetirla en cada cuadro llenaba la pantalla de
    // horas sin aportar nada ("transmite poca información"). En esas vistas la
    // omitimos y usamos la línea para QUIÉN, que es el dato que se busca de un
    // vistazo. En Mes/Lista no hay eje horario, así que ahí sí se muestra.
    const quien = contacto ?? (extra ? titular : null);
    // #668 — la descripción de una cita manual es donde la notaría apunta lo que
    // no cabe en el título: el cliente y su teléfono cuando la cita es un acta
    // de manifestaciones, la referencia de quien llama... Viajaba en el meta
    // desde #185 pero no se pintaba nunca, así que había que abrir la cita para
    // leerla. Va justo bajo la cabecera, que es donde se pidió, y sin etiqueta:
    // es texto libre, no un campo con nombre.
    //
    // Una cita ajena enmascarada llega con la descripción anulada desde el
    // servidor (#372), así que aquí no hay nada que comprobar.
    //
    // En Día/Semana la altura del bloque la fija la duración, y una cita de
    // media hora ya gasta sus líneas en el contacto y el lugar. Ahí se muestra
    // solo cuando NO hay contacto, que es justamente el caso que motiva la
    // petición: sin contacto vinculado, el nombre y el teléfono están en la
    // descripción y si no se pinta el bloque no dice de quién es.
    const descripcion = (meta.descripcion as string | null) ?? null;
    const mostrarDescripcion = descripcion && (!compact || !quien);
    // #672 — cita cuyo expediente se anuló. Se avisa SIEMPRE, también en las
    // vistas compactas: es lo único de esta tarjeta que exige una llamada, y
    // callarlo dejaría al cliente presentándose a una hora que ya no existe.
    const expedienteAnulado = meta.expedienteAnulado === true;
    // #689 (M-21) — En Día/Semana vuelve la hora, pero como INTERVALO (10:00 -
    // 10:30) y solo en la primera línea: #626 la quitó porque repetir la hora
    // de inicio no decía nada; el rango sí dice cuánto ocupa. Debajo, el acto
    // con el responsable y el contacto, que es el orden que pidió la notaría.
    // Con eventMinHeight=40 caben tres líneas cortas.
    return (
      <div className="overflow-hidden px-0.5 text-[11px] leading-tight">
        {arg.timeText && <div className={compact ? "truncate text-[10px] font-semibold opacity-90" : "font-semibold"}>{arg.timeText}</div>}
        <div className="truncate font-medium">
          {(masked || privadaMia) && <span aria-hidden="true">🔒 </span>}
          {esSalida && !masked && <span aria-hidden="true">🚗 </span>}
          {importante && <span title={t("agendaPage.firmaImportante")}>❗</span>}
          {iniciales && <span className="opacity-80">{iniciales} · </span>}
          {cabecera}
        </div>
        {expedienteAnulado && (
          <div className="truncate font-semibold">⚠ {t("agendaPage.expedienteAnulado")}</div>
        )}
        {mostrarDescripcion && <div className="truncate opacity-90">{descripcion}</div>}
        {/* #1013 — la cita que representa una firma lleva el acto que se firma. */}
        {!compact && citaDeFirma && actos.length > 0 && (
          <div className="truncate opacity-90">{actos.join(", ")}</div>
        )}
        {compact && quien && <div className="truncate opacity-90">{quien}</div>}
        {compact && esSalida && lugar && <div className="truncate opacity-80">{lugar}</div>}
        {!compact && extra && titular && (
          <div className="truncate">
            {t("agendaPage.metaTitular")}: {titular}
          </div>
        )}
        {!compact && contacto && (
          <div className="truncate">
            {t("agendaPage.metaContacto")}: {contacto}
          </div>
        )}
        {!compact && esSalida && (
          <div className="truncate">
            {t("agendaPage.metaSalida")}
            {lugar ? `: ${lugar}` : ""}
          </div>
        )}
        {/* #627 — El acto ya encabeza el bloque; repetirlo aquí sobraba. */}
        {!compact && asignado && (
          <div className="truncate opacity-80">
            {t("agendaPage.metaEmpleado")}: {asignado}
          </div>
        )}
      </div>
    );
  }

  /**
   * Cambiar de vista desde el selector propio. El estado local se
   * actualiza también en `datesSet` (por si la vista cambia desde otro sitio:
   * el botón "hoy", clicar el número de un día…), pero se refleja ya aquí para
   * que el segmentado no parpadee esperando al calendario.
   */
  function cambiarVista(v: string, fecha?: Date) {
    calendarRef.current?.getApi().changeView(v, fecha);
    setVista(v);
  }

  /**
   * #631 — Imprimir lo que se está viendo. Sale del propio calendario
   * (`view.activeStart/activeEnd`) en vez de recalcular el rango, para que el
   * papel case con la pantalla en cualquier vista y con el filtro de empleado
   * puesto. `activeEnd` es exclusivo: se resta un minuto o la semanal se
   * llevaría el lunes siguiente.
   */
  function imprimir() {
    const api = calendarRef.current?.getApi();
    if (!api) return;
    const v = api.view;
    const hasta = new Date(v.activeEnd.getTime() - 60000);
    const qs = new URLSearchParams({
      from: v.activeStart.toISOString(),
      to: hasta.toISOString(),
      // #679 — La zona del navegador, para que el papel salga con las mismas
      // horas que la pantalla. Sin esto el servidor formateaba en UTC e
      // imprimía las firmas dos horas antes.
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    if (onlyMine) qs.set("asignadoId", "CURRENT");
    // #696 — El papel enseña lo mismo que la pantalla: los protocolos ya
    // firmados (historial) solo si el chip "Firmados" está activo. Antes el
    // PDF los sacaba siempre y en la impresión del día aparecían actos firmados
    // fuera de la web (cancelaciones con su nº de protocolo) que en el
    // calendario no se veían.
    if (showFirmados) qs.set("firmados", "1");
    window.open(`${apiBase}/agenda/print?${qs}`, "_blank");
  }

  // #786 — Ctrl/Cmd+P imprime la agenda de verdad (el PDF), no la página del
  // navegador. Imprimir la pantalla recorta la rejilla del calendario en
  // vertical y en horizontal, y es lo primero que prueba cualquiera que quiera
  // llevarse la agenda del día en papel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key ?? "").toLowerCase() === "p") {
        e.preventDefault();
        imprimir();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onlyMine, showFirmados]);

  /**
   * #662 — Ir a un día cualquiera: con solo "‹ › Hoy", llegar a otro mes era ir
   * saltando semana a semana (el enlace del número de día de #651 solo sirve
   * dentro del rango ya visible). Sigue siendo el `<input type="date">` nativo
   * —trae el calendario del sistema, ya traducido y sin dependencia nueva—,
   * pero ahora se esconde tras el icono de la barra de navegación: era el único
   * control con etiqueta suelta y con una altura que no era la de nadie más.
   * Cambia de fecha sin cambiar de vista, para no perder la semanal o la
   * mensual que el usuario tuviera puesta.
   */
  function irAlDia(valor: string) {
    setFechaIr(valor);
    if (!valor) return;
    // Mediodía local: construir la fecha desde "YYYY-MM-DD" la interpreta como
    // UTC y en España caería en el día anterior.
    const [y, m, d] = valor.split("-").map(Number);
    calendarRef.current?.getApi().gotoDate(new Date(y, m - 1, d, 12));
  }

  return (
    <div className="flex h-full flex-col">
      {/* #787/#795 — ver CSS_BLOQUEO. FullCalendar solo deja fijar el color de
          fondo por evento; la opacidad y el rayado van por clase. */}
      <style>{CSS_BLOQUEO}</style>
      {/* Fila A: qué es esta página y qué se puede HACER en ella.
          Antes esta única fila mezclaba crear, imprimir, navegar, configurar,
          exportar y filtrar en nueve controles seguidos, sin jerarquía ni
          agrupación. Ahora: acción principal · filtros de lo que se ve ·
          desbordamiento con lo que se usa una vez por semana. */}
      <div className="flex items-start justify-between gap-4 pb-3">
        {/* Sin expedientes (LegiFirma, Pólizas…) la agenda no habla de «protocolos firmados» (Lanzamiento 10.5). */}
        <PageTitle title={t("agendaPage.title")} subtitle={t(conExpedientes ? "agendaPage.subtitle" : "agendaPage.subtitleSinExpedientes")} />
        <div className="flex flex-wrap items-center justify-end gap-2">
          {/* #372/#628 — alta directa de una cita manual (sin arrastrar un
              hueco) y, colgando de ella, el bloqueo: son la misma familia. */}
          <ToolbarSplitButton
            label={t("agendaPage.btnNuevaCita")}
            onClick={openNuevaCita}
            menuAriaLabel={t("agendaPage.masFormasDeCrear")}
            items={[
              { key: "cita", label: t("agendaPage.menuNuevaCita"), onClick: openNuevaCita },
              { key: "bloqueo", label: t("agendaPage.nuevoBloqueo"), onClick: openNuevoBloqueo },
            ]}
          />
          <ToolbarSeparator />
          {/* #372 — semana laboral (L-V) ↔ completa (7 días). */}
          <ToolbarChip
            checked={showWeekend}
            onChange={setShowWeekend}
            label={t("agendaPage.chipWeekend")}
            title={t("agendaPage.showWeekend")}
          />
          {/* Los «firmados» son protocolos de Notaría: sin expedientes no hay que mostrar. */}
          {conExpedientes && (
            <ToolbarChip
              checked={showFirmados}
              onChange={setShowFirmados}
              label={t("agendaPage.chipFirmados")}
              title={t("agendaPage.showFirmados")}
            />
          )}
          <ToolbarChip
            checked={onlyMine}
            onChange={setOnlyMine}
            label={t("agendaPage.chipMine")}
            title={t("agendaPage.onlyMine")}
          />
          <ToolbarSeparator />
          {/* #786 — Imprimir a la vista: es de uso diario (la agenda del día en
              papel) y escondido en el menú "…" nadie lo encontraba: se imprimía
              la página con Ctrl+P y salía recortada. */}
          <ToolbarIconButton aria-label={t("agendaPage.btnImprimir")} title={t("agendaPage.btnImprimir")} onClick={imprimir}>
            <Printer className="h-4 w-4" aria-hidden="true" />
          </ToolbarIconButton>
          <ToolbarMenu
            ariaLabel={t("agendaPage.masOpciones")}
            icon={<MoreHorizontal className="h-4 w-4" aria-hidden="true" />}
            items={[
              {
                key: "ics",
                label: t("agendaPage.btnIcs"),
                icon: <Download className="h-4 w-4" aria-hidden="true" />,
                onClick: abrirIcs,
              },
              {
                key: "horario",
                label: t("agendaPage.btnHorario"),
                icon: <Clock className="h-4 w-4" aria-hidden="true" />,
                onClick: () => setHorarioForm(horario),
              },
              {
                // #372 — leyenda de colores plegable.
                key: "leyenda",
                label: t("agendaPage.btnLeyenda"),
                icon: <Tags className="h-4 w-4" aria-hidden="true" />,
                checked: showLegend,
                onClick: () => setShowLegend((v) => !v),
              },
              {
                key: "colores",
                label: t("agendaPage.cambiarColores"),
                icon: <Palette className="h-4 w-4" aria-hidden="true" />,
                onClick: abrirColores,
              },
              {
                key: "duraciones",
                label: t("agendaPage.cambiarDuraciones"),
                icon: <Hourglass className="h-4 w-4" aria-hidden="true" />,
                onClick: abrirDuraciones,
              },
              {
                // #1079 — El directorio vive en Notaría; desde otra app se abre aparte.
                key: "contactos",
                label: t("agendaPage.abrirContactos"),
                icon: <Contact className="h-4 w-4" aria-hidden="true" />,
                onClick: () => {
                  if (conExpedientes) window.location.href = "/contactos";
                  else window.open(urlContactosNotaria(window.location.origin), "_blank");
                },
              },
              {
                key: "obligatorios",
                label: t("agendaPage.cambiarObligatorios"),
                icon: <ListChecks className="h-4 w-4" aria-hidden="true" />,
                onClick: () => setObligatoriosForm([...obligatorios.tipos]),
              },
            ]}
          />
        </div>
      </div>

      {/* Fila B: DÓNDE se está mirando. Es la barra que antes pintaba
          FullCalendar con su propio CSS (botones de 40px, otra tipografía, otro
          azul); ahora sale de las mismas primitivas que la fila A y toda la
          navegación —incluido "ir al día"— vive junta. */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 pb-3">
        <div className="flex items-center gap-2 justify-self-start">
          <ToolbarGroup>
            <ToolbarGroupButton
              aria-label={t("agendaPage.navAnterior")}
              onClick={() => calendarRef.current?.getApi().prev()}
              className="w-8 px-0"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </ToolbarGroupButton>
            <ToolbarGroupButton
              aria-label={t("agendaPage.navSiguiente")}
              onClick={() => calendarRef.current?.getApi().next()}
              className="w-8 px-0"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </ToolbarGroupButton>
          </ToolbarGroup>
          {/* #626 — "Hoy" abría la SEMANA que contiene hoy, que empieza en
              lunes: estando ya en la semana en curso el botón no hacía nada
              visible. Lleva al DÍA de hoy, que es lo que se espera al pedir
              "hoy"; para volver a la semana están los botones de vista. */}
          <ToolbarButton
            onClick={() => cambiarVista("timeGridDay", new Date())}
          >
            {t("agendaPage.btnToday")}
          </ToolbarButton>
          <div className="relative">
            <ToolbarIconButton
              aria-label={t("agendaPage.irAlDiaAria")}
              onClick={() => {
                const el = fechaRef.current;
                if (!el) return;
                // `showPicker` abre el calendario del sistema anclado al icono.
                // Donde no exista, el input queda enfocado y se puede teclear.
                try {
                  el.showPicker();
                } catch {
                  el.focus();
                }
              }}
            >
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
            </ToolbarIconButton>
            <input
              ref={fechaRef}
              type="date"
              tabIndex={-1}
              aria-label={t("agendaPage.irAlDiaAria")}
              value={fechaIr}
              onChange={(e) => irAlDia(e.target.value)}
              className="pointer-events-none absolute inset-0 h-8 w-8 opacity-0"
            />
          </div>
        </div>
        <div className="justify-self-center text-sm font-semibold text-mc-slate-900">
          {tituloRango}
        </div>
        <div className="justify-self-end">
          <ToolbarSegmented
            ariaLabel={t("agendaPage.vistasAria")}
            value={vista}
            onChange={(v) => cambiarVista(v)}
            options={[
              { value: "timeGridDay", label: t("agendaPage.btnDay") },
              { value: "timeGridWeek", label: t("agendaPage.btnWeek") },
              { value: "dayGridMonth", label: t("agendaPage.btnMonth") },
              { value: "listWeek", label: t("agendaPage.btnList") },
            ]}
          />
        </div>
      </div>

      {/* #372 — leyenda de colores. #670 — ahora por TIPO de cita, con los
          colores de la notaría y un enlace para cambiarlos. */}
      {showLegend && (
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-600">
          {CATEGORIAS_COLOR.map((cat) => (
            <span key={cat} className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-3 w-3 rounded-sm"
                // #787/#795 — la muestra del bloqueo va como en el calendario:
                // translúcida y rayada, no un cuadrado sólido que no se parece
                // a lo que se pinta.
                style={
                  cat === "bloqueo"
                    ? { backgroundColor: fondoBloqueo(colores[cat]), backgroundImage: RAYADO_BLOQUEO }
                    : { backgroundColor: colores[cat] }
                }
                aria-hidden="true"
              />
              {t(`agendaPage.leyenda.${cat}`)}
            </span>
          ))}
          {/* #1126 — los tipos propios activos, con su color. */}
          {tiposPropios.filter((x) => x.activo).map((x) => (
            <span key={x.id} className="inline-flex items-center gap-1.5" data-tipo-propio={x.nombre}>
              <span className="inline-block h-3 w-3 rounded-sm" style={{ backgroundColor: x.color }} aria-hidden="true" />
              {x.nombre}
            </span>
          ))}
          {/* El gris de "Ocupado" no se configura: es el color de una cita
              privada ajena y no debe poder confundirse con ninguna otra. */}
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-3 w-3 rounded-sm bg-[#94a3b8]"
              aria-hidden="true"
            />
            {t("agendaPage.leyendaOcupado")}
          </span>
          <button
            type="button"
            onClick={abrirColores}
            className="font-medium text-cyan-700 underline underline-offset-2 hover:text-cyan-800"
          >
            {t("agendaPage.cambiarColores")}
          </button>
          {duraciones && (
            <button
              type="button"
              onClick={abrirDuraciones}
              className="font-medium text-cyan-700 underline underline-offset-2 hover:text-cyan-800"
            >
              {t("agendaPage.cambiarDuraciones")}
            </button>
          )}
        </div>
      )}

      {/* #670 — Diálogo de colores. Un `input type=color` nativo por categoría:
          trae el selector del sistema, no añade dependencia y devuelve #rrggbb,
          que es justo lo que valida el servidor. */}
      {coloresForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-6 shadow-xl" data-dialogo-tipos-colores>
            <h3 className="mb-3 text-lg font-semibold">{t("agendaPage.coloresTitulo")}</h3>
            <div className="space-y-2">
              {CATEGORIAS_COLOR.map((cat) => (
                <label key={cat} className="flex items-center justify-between gap-3 text-sm">
                  <span>{t(`agendaPage.leyenda.${cat}`)}</span>
                  <input
                    type="color"
                    value={coloresForm[cat]}
                    onChange={(e) =>
                      setColoresForm({ ...coloresForm, [cat]: e.target.value } as ColoresAgenda)
                    }
                    className="h-8 w-14 cursor-pointer rounded border"
                  />
                </label>
              ))}
            </div>
            {/* #1126 — tipos de cita propios: nombre, color y de qué tipo base cuelgan. */}
            <div className="mt-5 border-t pt-4">
              <h4 className="text-sm font-semibold">{t("agendaPage.tiposPropiosTitulo")}</h4>
              <p className="mb-3 mt-1 text-xs text-gray-500">{t("agendaPage.tiposPropiosAyuda")}</p>
              <div className="space-y-2">
                {tiposForm.map((x, i) => {
                  const cambiar = (c: Partial<TipoPropioForm>) =>
                    setTiposForm(tiposForm.map((y, j) => (j === i ? { ...y, ...c } : y)));
                  return (
                    <div key={x.id ?? `nuevo-${i}`} className="flex flex-wrap items-center gap-2 text-sm" data-fila-tipo-propio>
                      <input
                        type="color"
                        value={x.color}
                        onChange={(e) => cambiar({ color: e.target.value })}
                        className="h-8 w-10 cursor-pointer rounded border"
                        aria-label={t("agendaPage.tiposColor")}
                      />
                      <input
                        type="text"
                        value={x.nombre}
                        maxLength={40}
                        placeholder={t("agendaPage.tiposNombrePlaceholder")}
                        onChange={(e) => cambiar({ nombre: e.target.value })}
                        className="min-w-0 flex-1 rounded-md border px-2 py-1 text-sm"
                        aria-label={t("agendaPage.tiposNombre")}
                      />
                      <select
                        value={x.base}
                        onChange={(e) => cambiar({ base: e.target.value as TipoBase })}
                        className="rounded-md border px-2 py-1 text-sm"
                        aria-label={t("agendaPage.tiposBase")}
                        title={t("agendaPage.tiposBaseAyuda")}
                      >
                        {TIPOS_BASE.map((b) => (
                          <option key={b} value={b}>{t(`agendaPage.tipo${b.charAt(0)}${b.slice(1).toLowerCase()}`)}</option>
                        ))}
                      </select>
                      <label className="inline-flex items-center gap-1 text-xs text-gray-600">
                        <input type="checkbox" checked={x.activo} onChange={(e) => cambiar({ activo: e.target.checked })} />
                        {t("agendaPage.tiposActivo")}
                      </label>
                      <button
                        type="button"
                        onClick={() => setTiposForm(tiposForm.filter((_, j) => j !== i))}
                        className="text-xs text-red-600 hover:underline"
                      >
                        {t("agendaPage.tiposQuitar")}
                      </button>
                    </div>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setTiposForm([...tiposForm, { nombre: "", color: "#0d9488", base: "OTRO", activo: true }])}
                className="mt-2 text-sm font-medium text-cyan-700 hover:underline"
                data-anadir-tipo
              >
                + {t("agendaPage.tiposAnadir")}
              </button>
              {errorTipos && <p className="mt-2 text-sm text-red-600">{errorTipos}</p>}
            </div>
            <div className="mt-4 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setColoresForm({ ...COLORES_AGENDA_DEFECTO })}
                className="text-xs text-gray-500 underline-offset-2 hover:text-gray-700 hover:underline"
              >
                {t("agendaPage.coloresRestablecer")}
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setColoresForm(null)}
                  className="rounded-md border px-3 py-1.5 text-sm"
                >
                  {t("common.cancel")}
                </button>
                <button
                  type="button"
                  onClick={guardarColores}
                  disabled={saving}
                  className="rounded-md bg-cyan-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-700 disabled:opacity-50"
                >
                  {t("common.save")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* M-20 (#706) — Diálogo de duraciones, junto a los colores. Cada tipo
          enseña los minutos de la plataforma como marcador: vacío = esos. */}
      {/* #1077 — Qué tipos de cita exigen quién la agendó y quién la lleva. */}
      {obligatoriosForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
            <h3 className="mb-1 text-lg font-semibold">{t("agendaPage.obligatorios.titulo")}</h3>
            <p className="mb-3 text-xs text-gray-500">{t("agendaPage.obligatorios.ayuda")}</p>
            <div className="space-y-2">
              {([
                ["CONSULTA", "agendaPage.tipoConsulta"],
                ["REUNION", "agendaPage.tipoReunion"],
                ["FIRMA", "agendaPage.tipoFirma"],
                ["OTRO", "agendaPage.tipoOtro"],
              ] as const).map(([tipo, etiqueta]) => (
                <label key={tipo} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    data-obligatorio={tipo}
                    checked={obligatoriosForm.includes(tipo)}
                    onChange={(e) =>
                      setObligatoriosForm(
                        e.target.checked ? [...obligatoriosForm, tipo] : obligatoriosForm.filter((x) => x !== tipo),
                      )
                    }
                  />
                  {t(etiqueta)}
                </label>
              ))}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setObligatoriosForm(null)} className="rounded-md border px-4 py-2 text-sm">
                {t("common.cancel")}
              </button>
              <button
                type="button"
                onClick={guardarObligatorios}
                disabled={saving}
                className="rounded-md bg-cyan-600 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-700 disabled:opacity-50"
              >
                {saving ? t("common.saving") : t("common.save")}
              </button>
            </div>
          </div>
        </div>
      )}

      {duracionesForm && duraciones && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
            <h3 className="mb-1 text-lg font-semibold">{t("agendaPage.duraciones.titulo")}</h3>
            <p className="mb-3 text-xs text-gray-500">{t("agendaPage.duraciones.ayuda")}</p>
            <div className="space-y-2">
              {TIPOS_DURACION.map((k) => (
                <label key={k} className="flex items-center justify-between gap-3 text-sm">
                  <span>{t(`agendaPage.duraciones.tipo.${k}`)}</span>
                  <span className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={5}
                      max={480}
                      step={5}
                      value={duracionesForm.tipos[k] ?? ""}
                      placeholder={String(duraciones.defectos[k] ?? "")}
                      onChange={(e) =>
                        setDuracionesForm({ ...duracionesForm, tipos: { ...duracionesForm.tipos, [k]: e.target.value } })
                      }
                      className="w-20 rounded border px-2 py-1 text-right"
                    />
                    <span className="text-xs text-gray-500">min</span>
                  </span>
                </label>
              ))}
            </div>

            <h4 className="mb-1 mt-5 text-sm font-semibold">{t("agendaPage.duraciones.porActo")}</h4>
            <p className="mb-2 text-xs text-gray-500">{t("agendaPage.duraciones.porActoAyuda")}</p>
            <datalist id="agenda-duraciones-actos">
              {duraciones.familias.map((f) => (
                <option key={f.codigo} value={f.codigo}>{f.nombre}</option>
              ))}
              {duraciones.catalogo.map((a) => (
                <option key={a.codigo} value={a.codigo}>{a.nombre}</option>
              ))}
            </datalist>
            <div className="space-y-2">
              {duracionesForm.actos.map((a, i) => {
                const nombre = nombreActo(duraciones, a.codigo.trim());
                const cambiar = (cambio: Partial<{ codigo: string; minutos: string }>) =>
                  setDuracionesForm({
                    ...duracionesForm,
                    actos: duracionesForm.actos.map((x, j) => (j === i ? { ...x, ...cambio } : x)),
                  });
                return (
                  <div key={i} className="flex items-center gap-2 text-sm">
                    <input
                      list="agenda-duraciones-actos"
                      value={a.codigo}
                      onChange={(e) => cambiar({ codigo: e.target.value.replace(/\D/g, "").slice(0, 4) })}
                      placeholder="02 / 0201"
                      aria-label={t("agendaPage.duraciones.codigoActo")}
                      className="w-20 rounded border px-2 py-1 font-mono"
                    />
                    <span className="min-w-0 flex-1 truncate text-xs text-gray-600" title={nombre ?? ""}>
                      {nombre ?? (a.codigo.trim() ? t("agendaPage.duraciones.codigoDesconocido") : "")}
                    </span>
                    <input
                      type="number"
                      min={5}
                      max={480}
                      step={5}
                      value={a.minutos}
                      onChange={(e) => cambiar({ minutos: e.target.value })}
                      aria-label={t("agendaPage.duraciones.minutos")}
                      className="w-20 rounded border px-2 py-1 text-right"
                    />
                    <span className="text-xs text-gray-500">min</span>
                    <button
                      type="button"
                      onClick={() =>
                        setDuracionesForm({ ...duracionesForm, actos: duracionesForm.actos.filter((_, j) => j !== i) })
                      }
                      aria-label={t("agendaPage.duraciones.quitar")}
                      className="px-1 text-gray-400 hover:text-red-600"
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
              <button
                type="button"
                onClick={() =>
                  setDuracionesForm({ ...duracionesForm, actos: [...duracionesForm.actos, { codigo: "", minutos: "" }] })
                }
                className="font-medium text-cyan-700 hover:underline"
              >
                + {t("agendaPage.duraciones.anadirActo")}
              </button>
              <button
                type="button"
                onClick={() => setDuracionesForm(aplicarPropuesta(duracionesForm))}
                className="font-medium text-cyan-700 hover:underline"
                title={t("agendaPage.duraciones.propuestaAyuda")}
              >
                {t("agendaPage.duraciones.propuesta")}
              </button>
            </div>

            <div className="mt-5 flex items-center justify-between">
              <button
                type="button"
                onClick={() =>
                  setDuracionesForm({ tipos: Object.fromEntries(TIPOS_DURACION.map((k) => [k, ""])), actos: [] })
                }
                className="text-xs text-gray-500 underline-offset-2 hover:text-gray-700 hover:underline"
              >
                {t("agendaPage.duraciones.restablecer")}
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDuracionesForm(null)}
                  className="rounded-md border px-3 py-1.5 text-sm"
                >
                  {t("common.cancel")}
                </button>
                <button
                  type="button"
                  onClick={guardarDuraciones}
                  disabled={saving}
                  className="rounded-md bg-cyan-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-700 disabled:opacity-50"
                >
                  {t("common.save")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="mb-3 rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</div>
      )}

      <div className="relative min-h-0 flex-1 overflow-y-auto rounded-md border border-gray-200 bg-white p-3">
        {loading && (
          <div className="absolute right-4 top-4 z-10">
            <LoadingSpinner size="sm" />
          </div>
        )}
        <FullCalendar
          ref={calendarRef}
          plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
          initialView="timeGridWeek"
          locale={calLocale}
          dayHeaderContent={tablaFechas ? (arg) => cabeceraDia(tablaFechas, arg.date, arg.view.type) : undefined}
          listDayFormat={tablaFechas ? (arg) => diaLista(tablaFechas, new Date(arg.date.year, arg.date.month, arg.date.day)) : undefined}
          listDaySideFormat={tablaFechas ? false : undefined}
          nowIndicator
          firstDay={1}
          height="100%"
          // #372 — semana laboral (fin de semana oculto) por defecto para
          // aprovechar el ancho; alternable con el toggle de la barra.
          weekends={showWeekend}
          // #372 — más aire y legibilidad cuando hay muchas firmas seguidas:
          // filas que se expanden, slots de 30', altura mínima de evento y sin
          // solape visual (se reparten en columnas en vez de pisarse).
          expandRows
          slotDuration="00:30:00"
          slotEventOverlap={false}
          // #627 — 26px daba para una línea y media: la segunda (el
          // interviniente) se cortaba en las firmas de media hora, que son la
          // mayoría. El bloque tiene que mostrar acto e interviniente enteros,
          // como en la agenda de papel, así que se sube a dos líneas holgadas.
          eventMinHeight={40}
          // #689 (M-21) — La notaría quiere ver el INTERVALO en el propio
          // cuadro ("de 10:00 a 10:30") encima del acto y del responsable, no
          // solo la hora de inicio: sin fin, una cita corta y una larga se
          // rotulan igual. `displayEventEnd` hace que `timeText` traiga el
          // rango; el formato es el de la agenda de papel.
          displayEventEnd
          eventTimeFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
          // Eje de horas de Día/Semana a 24 h («07:00»), como los eventos: sin esto FullCalendar
          // pinta «7am … 1pm» en euskera y gallego (sus locales no fijan el formato de hora).
          slotLabelFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
          dayMaxEvents
          // #185 (Etapa 3) — el horario de firma sombrea las horas laborables;
          // lo libre = hueco. Acota la franja visible al horario configurado.
          businessHours={{
            daysOfWeek: horario.diasLaborables,
            startTime: horario.horaInicio,
            endTime: horario.horaFin,
          }}
          // #707 — "La agenda solo deja ver hasta 19:00. Debería dejar hasta
          // las 20:00. Es verdad que el despacho cierra a las 19:00, pero así me
          // sirve para controlar temas privados."
          //
          // La banda visible valía el horario laboral, así que la agenda se
          // cortaba exactamente donde cierra el despacho y no había forma de ver
          // —ni de poner— nada fuera de él. Son dos cosas distintas: el horario
          // dice cuándo se firma (y es lo que se sombrea), la banda visible
          // dice hasta dónde llega el papel. Se abre una hora por cada lado.
          slotMinTime={margenHorario(horario.horaInicio, -1)}
          slotMaxTime={margenHorario(horario.horaFin, +1)}
          // Sin barra propia de FullCalendar. Sus botones traían un CSS
          // que no es el nuestro (40px de alto, otra tipografía, otro azul) y
          // era imposible que casaran con los de la cabecera. La navegación, el
          // rango y el selector de vista los pintamos arriba con las mismas
          // primitivas que el resto de la barra, hablando con la API del
          // calendario (`prev`/`next`/`changeView`) y leyendo su `view.title`.
          headerToolbar={false}
          // #651 — clicar el día (su número o su cabecera) abre la agenda de ese
          // día. Antes había que ir con las flechas semana a semana.
          navLinks
          navLinkDayClick={(date) =>
            calendarRef.current?.getApi().changeView("timeGridDay", date)
          }
          datesSet={(info) => {
            fetchRange(info.start, info.end);
            // La barra de navegación es nuestra: el rango que muestra y
            // la vista que marca como activa salen de aquí, que es el único
            // punto por el que pasan todos los cambios (flechas, "hoy", clicar
            // el número de un día, ir a una fecha…).
            setTituloRango(tablaFechas ? tituloDelRango(tablaFechas, info.start, info.end, info.view.type) : info.view.title);
            setVista(info.view.type);
            // `info.start` es el primer día del rango visible; en la mensual
            // puede caer en el mes anterior, así que se toma la fecha que
            // FullCalendar considera actual.
            const actual = info.view.calendar.getDate();
            setFechaIr(
              new Date(actual.getTime() - actual.getTimezoneOffset() * 60000)
                .toISOString()
                .slice(0, 10),
            );
          }}
          // #185/#628 — arrastrar o clicar un hueco abre el diálogo en modo
          // firma; desde dentro se puede cambiar a cita o bloqueo (#662).
          selectable
          select={(info) => openCrear(info.start, info.end, info.allDay)}
          events={events
            .filter((ev) => showFirmados || ev.kind !== "protocolo")
            .map((ev) => {
              const color = colorDeEvento(
                { ...ev, tipoCitaId: (ev.meta?.tipoCitaId as string | null) ?? null },
                colores,
                tiposPropios,
              );
              const esBloqueo = ev.kind === "bloqueo";
              return {
                id: ev.id,
                title: ev.title,
                start: ev.start,
                end: ev.end,
                allDay: ev.allDay,
                url: ev.url ?? undefined,
                // #787/#795 — el bloqueo lleva el color translúcido y la clase
                // que anula la opacidad de FullCalendar (ver CSS_BLOQUEO).
                backgroundColor: esBloqueo ? fondoBloqueo(color) : color,
                borderColor: color,
                classNames: esBloqueo ? ["agenda-bloqueo"] : undefined,
                // #281 Fase 2 — los bloqueos se pintan como franja de fondo.
                // #950 — pero solo en Día/Semana: FullCalendar NO dibuja un evento
                // de fondo con horas en Mes ni en Lista, y el bloqueo desaparecía.
                // Ahí va como evento normal (rayado, con su horario).
                display: esBloqueo ? (vista.startsWith("timeGrid") ? "background" : "block") : undefined,
                // #629 — el tipo del hito llega hasta el render para distinguir
                // una FIRMA de una consulta o una reunión.
                extendedProps: { kind: ev.kind, tipo: ev.tipo, meta: ev.meta, bloqueoId: ev.bloqueoId },
              };
            })}
          // #281 Fase 1 — la firma prevista muestra titular, acto y empleado.
          eventContent={renderEventContent}
          eventClick={(info) => {
            info.jsEvent.preventDefault();
            const ev = events.find((e) => e.id === info.event.id);
            if (!ev) return;
            // #281 Fase 2 — clicar un bloqueo lo borra (tras confirmar).
            if (ev.kind === "bloqueo" && ev.bloqueoId) {
              void borrarBloqueo(ev.bloqueoId);
              return;
            }
            // #372 — una cita privada ajena está enmascarada ("Ocupado"): no
            // tiene detalle ni editor, solo informa de que la franja está tomada.
            if (ev.kind === "evento" && ev.meta?.masked) {
              return;
            }
            // #281 Fase 3 — las citas de otras apps abren su deep-link externo.
            if (ev.kind === "evento" && (ev.meta?.origen ?? "MANUAL") !== "MANUAL") {
              if (ev.url) window.open(ev.url, "_blank", "noopener,noreferrer");
              return;
            }
            // #185 — los hitos manuales abren el editor.
            // #731/#732 — y las firmas de expediente también: hasta ahora
            // navegaban a la ficha, y mover una firma de día no tenía camino.
            // Los protocolos siguen navegando: ya están firmados, su fecha no
            // se mueve desde la agenda.
            if (ev.kind === "evento") openEditar(ev);
            else if (ev.kind === "expediente") openEditarFirma(ev);
            else if (ev.url) router.push(ev.url);
          }}
        />
      </div>

      {/* #185 — diálogo de hito de agenda (consulta/reunión/otro). */}
      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          {/* 26-nov-2026 — más ancho y con el cuerpo desplazable: con «Repetir» el diálogo pasaba del alto de la
              pantalla y «Guardar» quedaba fuera de alcance. Cabecera y botones quedan siempre a la vista. */}
          <div className="flex max-h-[calc(100vh-2rem)] w-full max-w-2xl flex-col rounded-lg bg-white p-6 shadow-xl">
            <h3 className="mb-3 text-lg font-semibold">
              {form.id
                ? t("agendaPage.editarHito")
                : form.firmaExistente
                  ? t("agendaPage.moverFirma")
                  : form.modo === "firma"
                    ? t("agendaPage.agendarFirma")
                    : form.modo === "bloqueo"
                      ? t("agendaPage.nuevoBloqueo")
                      : t("agendaPage.nuevoHito")}
            </h3>
            {/* #628 — Aquí vivía un selector de firma/hito/bloqueo con los tres
                modos al mismo nivel; se retiró porque el preseleccionado
                repetía el título del diálogo.
                #662 — Lo que faltaba no era el selector, era la SALIDA: quien
                arrastra un hueco para apartar una hora acababa en el diálogo de
                firma, que pide expediente, y tenía que cancelar. Se ofrecen
                solo los OTROS dos modos, como enlaces y no como botones al
                mismo nivel: el título sigue diciendo qué se está creando. */}
            {!form.id && !form.firmaExistente && (
              <p className="mb-3 text-xs text-gray-500">
                {t("agendaPage.cambiarModoPregunta")}{" "}
                {(["firma", "hito", "bloqueo"] as const)
                  .filter((m) => m !== form.modo)
                  // #716 — El modo "firma" ata la cita a un EXPEDIENTE, que solo
                  // existe en Notaría. Donde no los hay se ofrece apartar una
                  // hora o crear una cita, que es lo que allí tiene sentido.
                  .filter((m) => m !== "firma" || conExpedientes)
                  .map((m, i) => (
                    <span key={m}>
                      {i > 0 && " · "}
                      <button
                        type="button"
                        onClick={() => cambiarModo(m)}
                        className="font-medium text-cyan-700 underline underline-offset-2 hover:text-cyan-800"
                      >
                        {t(`agendaPage.cambiarModo.${m}`)}
                      </button>
                    </span>
                  ))}
              </p>
            )}
            {/* #672 — La notaría agenda antes de abrir el expediente ("en la
                mayoría de los casos agendamos antes de crear expediente"), así
                que la cita ya existente es el sitio natural para abrirlo. Se
                lleva la hora, la descripción y el contacto al alta, que es
                donde se elige el acto: eso no se puede deducir de una cita.
                Cuando ya hay expediente, la puerta se sustituye por el enlace,
                que evita crear un segundo por olvido. */}
            {/* #716 — Todo este bloque (expediente vinculado y la puerta para
                crearlo desde la cita) lleva a pantallas que solo existen en
                Notaría: donde no las hay, se oculta en vez de fallar. */}
            {/* #1013 — Con expediente, el vínculo va en un RECUADRO dentro de la
                cita: la cita conserva todos sus datos (título, descripción,
                contacto, empleado…) y la agenda ya no la sustituye por el
                diálogo "Mover firma". Moverla aquí mueve también la firma del
                expediente (lo hace el servidor al guardar). */}
            {conExpedientes && form.id && form.modo === "hito" && (
              <div
                className={
                  form.expedienteVinculadoId
                    ? "mb-3 rounded-md border border-cyan-200 bg-cyan-50 px-3 py-2 text-xs text-gray-700"
                    : "mb-3 text-xs text-gray-500"
                }
              >
                {form.expedienteVinculadoId && (
                  <>
                    <span className="font-medium">{t("agendaPage.expedienteVinculado")}:</span>{" "}
                    <span className="font-semibold">
                      {form.expedienteVinculadoRef ?? t("agendaPage.verExpediente")}
                    </span>
                    {" · "}
                    <NavLink
                      href={`/expedientes/${form.expedienteVinculadoId}`}
                      className="font-medium text-cyan-700 underline underline-offset-2 hover:text-cyan-800"
                    >
                      {t("agendaPage.abrirExpediente")}
                    </NavLink>
                    {form.expedienteVinculadoAnulado && (
                      <span className="ml-1 font-semibold text-amber-700">
                        ⚠ {t("agendaPage.expedienteAnuladoAviso")}
                      </span>
                    )}
                    {form.expedienteVinculadoAnulado && <br />}
                  </>
                )}
                {/* La puerta se ofrece cuando no hay expediente y también cuando
                    el que había se anuló: encadenar la cita a un expediente
                    muerto no deja salida, y el asunto suele reabrirse en otro. */}
                {(!form.expedienteVinculadoId || form.expedienteVinculadoAnulado) && (
                  <button
                    type="button"
                    onClick={() => router.push(`/expedientes/nuevo?desdeCita=${form.id}`)}
                    className={`font-medium text-cyan-700 underline underline-offset-2 hover:text-cyan-800${
                      form.expedienteVinculadoId ? " ml-1" : ""
                    }`}
                  >
                    {form.expedienteVinculadoId
                      ? t("agendaPage.crearOtroExpedienteDesdeCita")
                      : t("agendaPage.crearExpedienteDesdeCita")}
                  </button>
                )}
                {/* #1051 — Una cita puede dar para DOS expedientes: dos testamentos
                    (marido y mujer) se firman en la misma cita pero son expedientes
                    distintos. Con el primero ya vinculado, se ofrece abrir otro con
                    la misma hora y contacto; la cita sigue vinculada al primero. */}
                {form.expedienteVinculadoId && !form.expedienteVinculadoAnulado && (
                  <>
                    <br />
                    <button
                      type="button"
                      onClick={() => router.push(`/expedientes/nuevo?desdeCita=${form.id}`)}
                      className="mt-1 font-medium text-cyan-700 underline underline-offset-2 hover:text-cyan-800"
                      data-testid="agenda-crear-otro-expediente"
                    >
                      {t("agendaPage.crearOtroExpedienteMismaCita")}
                    </button>
                  </>
                )}
                {/* #964 — El expediente se dio de alta por otro camino: la cita
                    se puede vincular a él en vez de crear otro. */}
                {(!form.expedienteVinculadoId || form.expedienteVinculadoAnulado) && !vincAbierto && (
                  <>
                    {" · "}
                    <button
                      type="button"
                      onClick={() => setVincAbierto(true)}
                      className="font-medium text-cyan-700 underline underline-offset-2 hover:text-cyan-800"
                    >
                      {t("agendaPage.vincularExpedienteExistente")}
                    </button>
                  </>
                )}
              </div>
            )}
            {conExpedientes && form.id && form.modo === "hito" && vincAbierto && (
              <div className="mb-3">
                <input
                  type="text"
                  value={vincBusqueda}
                  onChange={(e) => setVincBusqueda(e.target.value)}
                  placeholder={t("agendaPage.buscarExpediente")}
                  className="w-full rounded-md border px-3 py-2 text-sm"
                  autoFocus
                />
                {vincResultados.length > 0 && (
                  <ul className="mt-1 max-h-40 overflow-y-auto rounded-md border">
                    {vincResultados.map((e) => (
                      <li key={e.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setForm({
                              ...form,
                              expedienteVinculadoId: e.id,
                              expedienteVinculadoRef: e.referencia || `EXP-${e.numero}`,
                              expedienteVinculadoAnulado: false,
                              vinculoCambiado: true,
                            });
                            setVincAbierto(false);
                            setVincBusqueda("");
                          }}
                          className="block w-full px-3 py-1.5 text-left text-sm hover:bg-cyan-50"
                        >
                          {e.referencia || `EXP-${e.numero}`}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-1 text-[11px] text-gray-500">{t("agendaPage.vincularExpedienteHint")}</p>
              </div>
            )}
            <div className="-mx-1 min-h-0 flex-1 space-y-3 overflow-y-auto px-1">
              {form.modo === "firma" ? (
                <div>
                  <label className="mb-1 block text-sm font-medium">{t("agendaPage.expediente")} *</label>
                  {form.expedienteId ? (
                    <div className="flex items-center justify-between rounded-md border bg-gray-50 px-3 py-2 text-sm">
                      <span className="font-medium">{form.expedienteLabel}</span>
                      {/* #731 — Al editar una firma ya agendada no se ofrece
                          desvincular el expediente: la firma ES de ese
                          expediente, y quitarlo solo deja el botón de guardar
                          inservible. Lo que hace falta desde aquí es lo
                          contrario: poder abrir la ficha, que es lo que se
                          perdió al dejar de navegar al clicar la cita. */}
                      {form.firmaExistente ? (
                        <button
                          type="button"
                          onClick={() => router.push(`/expedientes/${form.expedienteId}`)}
                          className="text-xs font-medium text-cyan-700 underline underline-offset-2 hover:text-cyan-800"
                        >
                          {t("agendaPage.abrirExpediente")}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setForm({ ...form, expedienteId: null, expedienteLabel: "" });
                            setExpBusqueda("");
                          }}
                          className="text-xs text-gray-400 hover:text-gray-600"
                        >
                          {t("common.cancel")}
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <input
                        type="text"
                        value={expBusqueda}
                        onChange={(e) => setExpBusqueda(e.target.value)}
                        placeholder={t("agendaPage.buscarExpediente")}
                        className="w-full rounded-md border px-3 py-2 text-sm"
                        autoFocus
                      />
                      {expResultados.length > 0 && (
                        <ul className="mt-1 max-h-40 overflow-y-auto rounded-md border">
                          {expResultados.map((e) => (
                            <li key={e.id}>
                              <button
                                type="button"
                                onClick={() =>
                                  setForm({
                                    ...form,
                                    expedienteId: e.id,
                                    expedienteLabel: e.referencia || `EXP-${e.numero}`,
                                  })
                                }
                                className="block w-full px-3 py-1.5 text-left text-sm hover:bg-cyan-50"
                              >
                                {e.referencia || `EXP-${e.numero}`}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      {/* #794 — "Clico en guardar y no hace nada". El notario
                          escribió "visita médica en bcn" en este campo, que
                          es un buscador de expedientes: sin coincidencia no hay
                          nada que guardar y el botón quedaba apagado sin decir
                          por qué. Se avisa aquí mismo y se ofrece la salida
                          —cita o bloqueo— llevándose lo tecleado. */}
                      {expBuscado && expResultados.length === 0 && expBusqueda.trim().length >= 2 && (
                        <p className="mt-1.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                          {t("agendaPage.expedienteSinCoincidencia")}{" "}
                          <button
                            type="button"
                            onClick={() => cambiarModo("hito", expBusqueda)}
                            className="font-medium underline underline-offset-2 hover:text-amber-900"
                          >
                            {t("agendaPage.cambiarModo.hito")}
                          </button>
                          {" · "}
                          <button
                            type="button"
                            onClick={() => cambiarModo("bloqueo", expBusqueda)}
                            className="font-medium underline underline-offset-2 hover:text-amber-900"
                          >
                            {t("agendaPage.cambiarModo.bloqueo")}
                          </button>
                        </p>
                      )}
                    </>
                  )}
                  {/* #626 — la firma de una escritura es un expediente, no una
                      cita manual: la salida se marca aquí para que valga en el
                      caso que planteaba el notario (firmar en un banco o en un
                      domicilio por enfermedad). */}
                  <div className="mt-3">
                    <label className="flex items-center gap-2 text-sm font-medium">
                      <input
                        type="checkbox"
                        checked={form.esSalida}
                        onChange={(e) => setForm({ ...form, esSalida: e.target.checked })}
                      />
                      {t("agendaPage.esSalida")}
                    </label>
                    {form.esSalida && (
                      <input
                        type="text"
                        value={form.lugar}
                        onChange={(e) => setForm({ ...form, lugar: e.target.value })}
                        placeholder={t("agendaPage.lugarPlaceholder")}
                        maxLength={200}
                        className="mt-2 w-full rounded-md border px-3 py-2 text-sm"
                      />
                    )}
                  </div>
                </div>
              ) : form.modo === "bloqueo" ? (
                <>
                  {/* #281 Fase 2 — motivo (opcional) + para quién. */}
                  <div>
                    <label className="mb-1 block text-sm font-medium">{t("agendaPage.motivoBloqueo")}</label>
                    <input
                      type="text"
                      value={form.titulo}
                      onChange={(e) => setForm({ ...form, titulo: e.target.value })}
                      placeholder={t("agendaPage.motivoBloqueoPlaceholder")}
                      className="w-full rounded-md border px-3 py-2 text-sm"
                      autoFocus
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-medium">{t("agendaPage.paraQuien")}</label>
                    <select
                      value={form.usuarioId}
                      onChange={(e) => setForm({ ...form, usuarioId: e.target.value })}
                      className="w-full rounded-md border px-3 py-2 text-sm"
                    >
                      <option value="">{t("agendaPage.todaNotaria")}</option>
                      {empleados.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.displayName}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="mb-1 block text-sm font-medium">{t("agendaPage.tituloHito")} *</label>
                    <input
                      type="text"
                      value={form.titulo}
                      onChange={(e) => setForm({ ...form, titulo: e.target.value })}
                      className="w-full rounded-md border px-3 py-2 text-sm"
                      autoFocus
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-medium">{t("agendaPage.tipoHito")}</label>
                    <select
                      value={form.tipoCitaId ? `p:${form.tipoCitaId}` : form.tipo}
                      onChange={(e) => {
                        // #1126 — «p:<id>» es un tipo propio: la cita lleva su tipo base en `tipo`.
                        const v = e.target.value;
                        const propio = v.startsWith("p:") ? tiposPropios.find((x) => x.id === v.slice(2)) : undefined;
                        // M-20 — si el fin sigue siendo el propuesto para el tipo
                        // anterior, pasa a la duración del nuevo; si alguien lo
                        // tocó, se respeta.
                        const tipo = (propio ? propio.base : v) as EventoForm["tipo"];
                        const ini = new Date(form.inicio).getTime();
                        const fin = form.fin ? new Date(form.fin).getTime() : NaN;
                        const propuesto = Number.isFinite(ini) && fin - ini === minutosTipo(form.tipo) * 60_000;
                        setForm({
                          ...form,
                          tipo,
                          tipoCitaId: propio?.id ?? null,
                          ...(propuesto ? { fin: toLocalInput(new Date(ini + minutosTipo(tipo) * 60_000)) } : {}),
                        });
                      }}
                      className="w-full rounded-md border px-3 py-2 text-sm"
                    >
                      <option value="CONSULTA">{t("agendaPage.tipoConsulta")}</option>
                      <option value="REUNION">{t("agendaPage.tipoReunion")}</option>
                      <option value="FIRMA">{t("agendaPage.tipoFirma")}</option>
                      <option value="OTRO">{t("agendaPage.tipoOtro")}</option>
                      {tiposOfrecidos(form.tipoCitaId).length > 0 && (
                        <optgroup label={t("agendaPage.tiposPropiosGrupo")}>
                          {tiposOfrecidos(form.tipoCitaId).map((x) => (
                            <option key={x.id} value={`p:${x.id}`}>{x.nombre}</option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>

                  {/* #1077 — Si la notaría los exige en este tipo de cita. */}
                  {citaExigeCampos && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-sm font-medium">{t("agendaPage.agendadaPor")} *</label>
                        <select
                          data-agendada-por
                          value={form.agendadoPorId}
                          onChange={(e) => setForm({ ...form, agendadoPorId: e.target.value })}
                          className="w-full rounded-md border px-3 py-2 text-sm"
                        >
                          <option value="">{t("agendaPage.sinAsignar")}</option>
                          {empleados.map((e) => (
                            <option key={e.id} value={e.id}>{e.displayName}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-sm font-medium">{t("agendaPage.empleadoResponsable")} *</label>
                        <select
                          data-empleado-responsable
                          value={form.asignadoId}
                          onChange={(e) => setForm({ ...form, asignadoId: e.target.value })}
                          className="w-full rounded-md border px-3 py-2 text-sm"
                        >
                          <option value="">{t("agendaPage.sinAsignar")}</option>
                          {empleados.map((e) => (
                            <option key={e.id} value={e.id}>{e.displayName}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  {/* #629/#630 — Una firma apuntada en la agenda lleva empleado
                      asignado y puede ir señalada. Solo aparece al elegir
                      Firma: en una consulta o una reunión no significan nada. */}
                  {form.tipo === "FIRMA" && (
                    <div className="space-y-2 rounded-md border border-cyan-200 bg-cyan-50/50 p-3">
                      {!citaExigeCampos && (<div>
                        <label className="mb-1 block text-sm font-medium">
                          {t("agendaPage.empleadoAsignado")}
                        </label>
                        <select
                          value={form.asignadoId}
                          onChange={(e) => setForm({ ...form, asignadoId: e.target.value })}
                          className="w-full rounded-md border px-3 py-2 text-sm"
                        >
                          <option value="">{t("agendaPage.sinAsignar")}</option>
                          {empleados.map((e) => (
                            <option key={e.id} value={e.id}>
                              {e.displayName}
                            </option>
                          ))}
                        </select>
                      </div>)}
                      {/* Los dos checks juntos, como pedía: dónde se firma y si
                          va señalada. El de salida es el mismo de #626; aquí
                          sube a esta caja para no partir la lista en dos. */}
                      <label className="flex items-center gap-2 text-sm font-medium">
                        <input
                          type="checkbox"
                          checked={form.esSalida}
                          onChange={(e) => setForm({ ...form, esSalida: e.target.checked })}
                        />
                        {t("agendaPage.esSalida")}
                      </label>
                      {form.esSalida && (
                        <input
                          type="text"
                          value={form.lugar}
                          onChange={(e) => setForm({ ...form, lugar: e.target.value })}
                          placeholder={t("agendaPage.lugarPlaceholder")}
                          maxLength={200}
                          className="w-full rounded-md border px-3 py-2 text-sm"
                        />
                      )}
                      <label className="flex items-center gap-2 text-sm font-medium">
                        <input
                          type="checkbox"
                          checked={form.importante}
                          onChange={(e) => setForm({ ...form, importante: e.target.checked })}
                        />
                        {t("agendaPage.firmaImportante")}
                      </label>
                    </div>
                  )}

                  {/* #626 — con QUIÉN es la cita. Sale del directorio de
                      Contactos; no hay una lista aparte que mantener. */}
                  <div>
                    <label className="mb-1 block text-sm font-medium">
                      {t("agendaPage.contacto")}
                    </label>
                    {form.contactoId ? (
                      <div className="flex items-center justify-between rounded-md border bg-gray-50 px-3 py-2 text-sm">
                        <span className="font-medium">{form.contactoLabel}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setForm({ ...form, contactoId: null, contactoLabel: "" });
                            setContBusqueda("");
                          }}
                          className="text-xs text-gray-400 hover:text-gray-600"
                        >
                          {t("common.cancel")}
                        </button>
                      </div>
                    ) : (
                      <>
                        <input
                          type="text"
                          value={contBusqueda}
                          onChange={(e) => setContBusqueda(e.target.value)}
                          placeholder={t("agendaPage.buscarContacto")}
                          className="w-full rounded-md border px-3 py-2 text-sm"
                        />
                        {contResultados.length > 0 && (
                          <ul className="mt-1 max-h-40 overflow-y-auto rounded-md border">
                            {contResultados.map((c) => {
                              const label =
                                c.razonSocial?.trim() ||
                                `${c.nombre} ${c.apellidos || ""}`.trim();
                              return (
                                <li key={c.id}>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setForm({ ...form, contactoId: c.id, contactoLabel: label })
                                    }
                                    className="block w-full px-3 py-1.5 text-left text-sm hover:bg-cyan-50"
                                  >
                                    {label}
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                        <p className="mt-1 text-[11px] text-gray-500">
                          {t("agendaPage.contactoHint")}
                        </p>
                      </>
                    )}
                  </div>

                  {/* #626 — salida: el notario firma fuera del despacho (un
                      banco, un domicilio por enfermedad…). #630 — en las firmas
                      este check vive arriba, junto al de "importante"; aquí
                      queda para consultas, reuniones y otros. */}
                  <div className={form.tipo === "FIRMA" ? "hidden" : undefined}>
                    <label className="flex items-center gap-2 text-sm font-medium">
                      <input
                        type="checkbox"
                        checked={form.esSalida}
                        onChange={(e) => setForm({ ...form, esSalida: e.target.checked })}
                      />
                      {t("agendaPage.esSalida")}
                    </label>
                    {form.esSalida && (
                      <input
                        type="text"
                        value={form.lugar}
                        onChange={(e) => setForm({ ...form, lugar: e.target.value })}
                        placeholder={t("agendaPage.lugarPlaceholder")}
                        maxLength={200}
                        className="mt-2 w-full rounded-md border px-3 py-2 text-sm"
                      />
                    )}
                    <p className="mt-1 text-[11px] text-gray-500">{t("agendaPage.esSalidaHint")}</p>
                  </div>
                </>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-sm font-medium">{t("agendaPage.inicio")}</label>
                  <input
                    type="datetime-local"
                    value={form.inicio}
                    onChange={(e) => cambiarInicio(e.target.value)}
                    className="w-full rounded-md border px-2 py-2 text-sm"
                  />
                </div>
                {/* #650 — el Fin se ofrecía en hitos y bloqueos pero no en las
                    firmas, que son justo las que el oficial agenda a mano. */}
                <div>
                  <label className="mb-1 block text-sm font-medium">{t("agendaPage.fin")}</label>
                  <input
                    type="datetime-local"
                    value={form.fin}
                    onChange={(e) => setForm({ ...form, fin: e.target.value })}
                    className="w-full rounded-md border px-2 py-2 text-sm"
                  />
                </div>
              </div>
              {/* #1113 — cita periódica: sólo al crear una cita manual. Cada repetición queda como una cita normal. */}
              {form.modo === "hito" && !form.id && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-sm font-medium">{t("agendaPage.repetir")}</label>
                    <select
                      value={form.repetirCada ?? ""}
                      onChange={(e) => setForm({ ...form, repetirCada: e.target.value as EventoForm["repetirCada"] })}
                      className="w-full rounded-md border px-2 py-2 text-sm"
                      data-testid="agenda-repetir"
                    >
                      <option value="">{t("agendaPage.repetirNo")}</option>
                      <option value="1">{t("agendaPage.repetirCada1")}</option>
                      {(["2", "3", "4"] as const).map((n) => (
                        <option key={n} value={n}>{t("agendaPage.repetirCadaN").replace("{n}", n)}</option>
                      ))}
                    </select>
                  </div>
                  {form.repetirCada ? (
                    <div>
                      <label className="mb-1 block text-sm font-medium">{t("agendaPage.repetirHasta")}</label>
                      <input
                        type="date"
                        value={form.repetirHasta ?? ""}
                        min={form.inicio.slice(0, 10)}
                        onChange={(e) => setForm({ ...form, repetirHasta: e.target.value })}
                        className="w-full rounded-md border px-2 py-2 text-sm"
                        data-testid="agenda-repetir-hasta"
                      />
                    </div>
                  ) : null}
                </div>
              )}
              {form.modo === "hito" && (
                <div>
                  <label className="mb-1 block text-sm font-medium">{t("agendaPage.descripcion")}</label>
                  <textarea
                    value={form.descripcion}
                    onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
                    rows={2}
                    className="w-full rounded-md border px-3 py-2 text-sm"
                  />
                </div>
              )}

              {/* #372 — visibilidad de la cita manual: pública (todos ven el
                  detalle) o privada (solo el creador; el resto ve "Ocupado"). */}
              {form.modo === "hito" && (
                <div>
                  <label className="mb-1 block text-sm font-medium">{t("agendaPage.visibilidad")}</label>
                  <div className="flex rounded-md border p-0.5 text-xs font-medium">
                    {(["PUBLICA", "PRIVADA"] as const).map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setForm({ ...form, visibilidad: v })}
                        className={`flex-1 rounded px-2 py-1 ${
                          form.visibilidad === v ? "bg-cyan-600 text-white" : "text-gray-600"
                        }`}
                      >
                        {v === "PUBLICA" ? t("agendaPage.visibilidadPublica") : t("agendaPage.visibilidadPrivada")}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1 text-[11px] text-gray-500">
                    {form.visibilidad === "PRIVADA"
                      ? t("agendaPage.visibilidadPrivadaHint")
                      : t("agendaPage.visibilidadPublicaHint")}
                  </p>
                </div>
              )}

              {/* #281 Fase 5b — aviso BLANDO de solapes (no impide guardar). */}
              {(form.modo === "firma" || form.modo === "hito") &&
                conflictos &&
                (conflictos.bloqueos.length > 0 || conflictos.firmas.length > 0) && (
                  <div
                    className={`rounded-md border px-3 py-2 text-xs ${
                      conflictos.bloqueos.length > 0
                        ? "border-red-200 bg-red-50 text-red-700"
                        : "border-amber-200 bg-amber-50 text-amber-700"
                    }`}
                  >
                    {conflictos.bloqueos.length > 0 && (
                      <p className="font-medium">
                        {t("agendaPage.conflictoBloqueo", { n: conflictos.bloqueos.length })}
                      </p>
                    )}
                    {conflictos.firmas.length > 0 && (
                      <p className={conflictos.bloqueos.length > 0 ? "mt-1" : "font-medium"}>
                        {t("agendaPage.conflictoFirmas", { n: conflictos.firmas.length })}
                      </p>
                    )}
                  </div>
                )}
            </div>
            {/* #650 — "al guardar no hace nada": el aviso de error vivía en la
                página, detrás del overlay del diálogo, así que un guardado
                rechazado (p. ej. una firma sin expediente) era invisible. */}
            {error && (
              <div className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</div>
            )}
            <div className="mt-4 flex items-center justify-between gap-3">
              {form.id ? (
                <button
                  type="button"
                  onClick={borrarEvento}
                  disabled={saving}
                  className="rounded-md border border-red-200 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                >
                  {t("common.delete")}
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setForm(null)}
                  className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-gray-50"
                >
                  {t("common.cancel")}
                </button>
                <button
                  type="button"
                  onClick={guardarEvento}
                  disabled={
                    saving ||
                    (form.modo === "firma"
                      ? !form.expedienteId
                      : form.modo === "hito"
                        ? !form.titulo.trim() || faltanCamposCita
                        : false)
                  }
                  // #794 — el botón apagado explica qué le falta.
                  title={
                    form.modo === "firma" && !form.expedienteId
                      ? t("agendaPage.guardarFaltaExpediente")
                      : form.modo === "hito" && !form.titulo.trim()
                        ? t("agendaPage.guardarFaltaTitulo")
                        : faltanCamposCita
                          ? t("agendaPage.guardarFaltaObligatorios")
                          : undefined
                  }
                  className="rounded-md bg-cyan-600 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-700 disabled:opacity-50"
                >
                  {saving ? t("common.saving") : t("common.save")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* #185 (Etapa 3) — configuración del horario de firma (huecos). */}
      {horarioForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
            <h3 className="mb-1 text-lg font-semibold">{t("agendaPage.horarioTitle")}</h3>
            <p className="mb-3 text-xs text-gray-400">{t("agendaPage.horarioHint")}</p>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-sm font-medium">{t("agendaPage.diasLaborables")}</label>
                <div className="flex flex-wrap gap-1.5">
                  {DIAS_SEMANA.map((dia, idx) => {
                    const activo = horarioForm.diasLaborables.includes(idx);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() =>
                          setHorarioForm({
                            ...horarioForm,
                            diasLaborables: activo
                              ? horarioForm.diasLaborables.filter((d) => d !== idx)
                              : [...horarioForm.diasLaborables, idx].sort(),
                          })
                        }
                        className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                          activo
                            ? "border-cyan-300 bg-cyan-50 text-cyan-700"
                            : "border-gray-200 bg-white text-gray-500"
                        }`}
                      >
                        {t(`agendaPage.dia.${dia}`)}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-sm font-medium">{t("agendaPage.horaInicio")}</label>
                  <input
                    type="time"
                    value={horarioForm.horaInicio}
                    onChange={(e) => setHorarioForm({ ...horarioForm, horaInicio: e.target.value })}
                    className="w-full rounded-md border px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium">{t("agendaPage.horaFin")}</label>
                  <input
                    type="time"
                    value={horarioForm.horaFin}
                    onChange={(e) => setHorarioForm({ ...horarioForm, horaFin: e.target.value })}
                    className="w-full rounded-md border px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setHorarioForm(null)}
                className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-gray-50"
              >
                {t("common.cancel")}
              </button>
              <button
                type="button"
                onClick={guardarHorario}
                disabled={saving || horarioForm.diasLaborables.length === 0}
                className="rounded-md bg-cyan-600 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-700 disabled:opacity-50"
              >
                {saving ? t("common.saving") : t("common.save")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* #281 Fase 4 — feed .ics saliente: URL para suscribir desde Google/Outlook. */}
      {icsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="w-full max-w-lg rounded-lg bg-white p-6 shadow-xl">
            <h3 className="mb-1 text-lg font-semibold">{t("agendaPage.icsTitle")}</h3>
            <p className="mb-3 text-xs text-gray-500">{t("agendaPage.icsHint")}</p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={icsUrl ?? t("common.loading")}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full rounded-md border bg-gray-50 px-3 py-2 font-mono text-xs"
              />
              <button
                type="button"
                disabled={!icsUrl}
                onClick={() => {
                  if (!icsUrl) return;
                  void navigator.clipboard.writeText(icsUrl).then(() => setIcsCopiado(true));
                }}
                className="shrink-0 rounded-md bg-cyan-600 px-3 py-2 text-sm font-medium text-white hover:bg-cyan-700 disabled:opacity-50"
              >
                {icsCopiado ? t("agendaPage.icsCopiado") : t("agendaPage.icsCopiar")}
              </button>
            </div>
            <p className="mt-2 text-xs text-amber-700">{t("agendaPage.icsSecretoAviso")}</p>
            <div className="mt-4 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={regenerarIcs}
                className="rounded-md border border-red-200 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
              >
                {t("agendaPage.icsRegenerar")}
              </button>
              <button
                type="button"
                onClick={() => setIcsOpen(false)}
                className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-gray-50"
              >
                {t("common.close")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
