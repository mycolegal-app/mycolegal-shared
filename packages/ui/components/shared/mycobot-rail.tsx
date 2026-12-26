"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { normalizarDocsAdjuntos, type DocsAdjuntos } from "../../lib/docs-adjuntos";
import { usePathname } from "next/navigation";
import {
  Library,
  Sparkles,
  ChevronRight,
  ChevronLeft,
  Maximize2,
  Minimize2,
  Send,
  Paperclip,
  Loader2,
  ExternalLink,
  Scale,
  BookOpen,
  History,
  PlusCircle,
  ArrowLeft,
  Coins,
  SlidersHorizontal,
  X,
  Check,
  ScrollText,
  Printer,
  Trash2,
  ArrowUp,
  Gauge,
} from "lucide-react";
// El rail tenía su propio `renderMarkdown`, gemelo del compartido salvo en un
// detalle: no desmontaba el LaTeX. Cuando `markdown.tsx` aprendió a hacerlo, esta
// copia se quedó atrás, y por eso el informe del Revisor salía en texto plano
// mientras el chat enseñaba `$$\text{22.068,00 €} \times 1,1000$$` (#31, Lara,
// 28-sep-2026). Un solo renderizador para los dos.
import { renderMarkdown } from "./markdown";
import { anadirFuentes, copiarHtmlYTexto, extraerDescripcionesDH, markdownATextoPlano, nombreFuente, enlazarUrls, type CitaParaCopiar } from "./mycobot-copiar";
import { useI18n } from "../i18n/i18n-context";
import { AiBadge, type AiTrace } from "./ai-badge";
import { SinCreditos, esErrorDeCreditos } from "./sin-creditos";
import { useSidebarCollapse } from "../layout/sidebar-collapse-context";
import { cn } from "../../lib/utils";
import { apiErrorMessage } from "../../lib/api-error";
import { pedirConCacheDeSesion } from "../../lib/cache-sesion";
import { readClasesSel, writeClasesSel, CLASES_CHANGED_EVENT } from "../../lib/biblioteca-clases";
import { BotonDictado } from "./boton-dictado";
import { BotonEscuchar } from "./boton-escuchar";
import { readFuentesSel } from "../../lib/biblioteca-fuentes";
import { readTemasSel, TEMAS_CHANGED_EVENT } from "../../lib/biblioteca-temas";
import { FuentesModal } from "./fuentes-modal";
import { leerStreamingMycobot, guardarStreamingMycobot } from "../../lib/mycobot-streaming";
// Color + icono por CLASE (badge de tipo de las citas, #548): espejo de la leyenda
// de la Biblioteca del Consultor, compartido con el modal de Fuentes. El rail
// llevaba su propia copia, que se quedó sin las clases nuevas (ver #946). El label
// sale de i18n (`ui.mycobot.clasesCorto.<CLASE>`), con fallback al propio código.
import { claseEstilo } from "../../lib/clase-estilo";

/**
 * Convierte las marcas de cita `[n]` del HTML ya renderizado en anclas clicables
 * que apuntan a la fuente n-ésima (misma acción que la lista de Fuentes del final).
 * Se aplica DESPUÉS de `renderMarkdown` para inyectar `<a>` sin que se escapen.
 * Solo enlaza `[n]` con n dentro del rango de citas disponibles.
 */
function linkifyCitas(html: string, n: number, titulos: (string | null)[] = []): string {
  if (n <= 0) return html;
  // #3 (Merino) — «las fuentes aparecen al final; sería más operativo verlas junto
  // a cada afirmación». El número ya abre la fuente; el tooltip dice CUÁL es sin
  // bajar a la lista. Va en `title` (escapado) porque el texto es HTML inyectado.
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  // Marca de cita: un número `[n]` O un grupo `[n, m, …]`. El modelo a veces
  // agrupa varias fuentes en un mismo corchete ("[2, 3]"); las separamos en
  // anclas individuales contiguas ("[2][3]") para que CADA fuente sea clicable.
  // Si algún número del grupo cae fuera de rango, no lo tratamos como cita (p. ej.
  // "[2, 2020]") y lo dejamos intacto.
  return html.replace(/\[\s*(\d{1,3}(?:\s*,\s*\d{1,3})*)\s*\]/g, (full, group: string) => {
    const nums = group.split(",").map((s) => Number(s.trim()));
    if (nums.some((k) => !(k >= 1 && k <= n))) return full;
    return nums
      .map((k) => {
        const tt = titulos[k - 1];
        const title = tt ? ` title="${esc(tt)}"` : "";
        return `<a class="cita-ref" data-cita="${k - 1}" role="button" tabindex="0"${title}>[${k}]</a>`;
      })
      .join("");
  });
}

/** Parsea un bloque de evento SSE (`event: …\ndata: …`). `data` es JSON en una línea. */
function parseSse(raw: string): { event: string; data: unknown } | null {
  let event = "message";
  const dataLines: string[] = [];
  for (const line of raw.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) dataLines.push(line.slice(5).replace(/^ /, ""));
  }
  if (!dataLines.length) return null;
  try {
    return { event, data: JSON.parse(dataLines.join("\n")) };
  } catch {
    return null;
  }
}

/** Paso del bucle agéntico para el log «Ver proceso» (uno por transición). */
interface StepRecord {
  kind: "status" | "tool";
  label: string;
  query?: string;
  hint?: string;
  error?: boolean;
}

/** Payload del evento SSE `done` (cierre del turno agéntico). */
interface DonePayload {
  conversacionId?: string;
  respuesta?: string;
  citas?: Cita[];
  citasAyuda?: AyudaCita[];
  citasCatalogo?: CatalogoCita[];
  skill?: Msg["skill"];
  sinResultado?: boolean;
  trace?: AiTrace;
  /** Idioma en que respondió MycoBot (F8): el botón 🔊 lo lee con ese acento. */
  idioma?: string;
  /** Respondió el modelo de contingencia (categorías de modelo, F6). */
  modeloReserva?: boolean;
}

// Cita devuelta por el backend (AskResult.citas de consultor).
interface Cita {
  resolucionId: string;
  ordinal: number;
  referenciaBoe: string | null;
  fecha: string | null;
  titulo: string | null;
  clase?: string; // clase de la resolución citada (badge de tipo)
}

// Cita a un ELEMENTO DE CATÁLOGO de la app que monta el rail: un esquema o un
// párrafo de la Biblioteca de Esquemas de Redactor, hoy; cualquier catálogo
// con ficha propia, mañana.
//
// POR QUÉ UN TERCER TIPO Y NO REUTILIZAR LOS DOS QUE HABÍA
//
// `Cita` está casada con las resoluciones de Consultor —`resolucionId`,
// `referenciaBoe`, `clase`— y su visor in-rail abre una resolución; meter un
// esquema ahí obligaría a inventarle un `resolucionId` y un BOE que no tiene.
// Y `AyudaCita` es el Manual: su `source` dice MANUAL|KB y se pinta con el icono
// de libro. Un esquema de escritura no es ninguna de las dos cosas.
//
// Lo que sí comparte con `AyudaCita` es la mecánica: un `href` relativo dentro
// de la app. Eso es lo único que el rail necesita saber para enlazarla.
interface CatalogoCita {
  /** Qué clase de elemento es. Lo pinta la pastilla, y es libre a propósito:
   *  cada catálogo nombra sus cosas (esquema, párrafo, árbol, acto…). */
  tipo: string;
  /** Clave estable del elemento, para la `key` de React y como respaldo visual. */
  clave: string;
  titulo: string;
  /** Ruta relativa dentro de la app. Sin ella la cita se enseña sin enlazar. */
  href?: string | null;
}

// Cita al Manual / fichas de ayuda (AskResult.citasAyuda del carril de ayuda).
interface AyudaCita {
  appSlug: string;
  section: string;
  title: string | null;
  source: string; // 'MANUAL' | 'KB'
  href: string | null; // ruta relativa /manual/<section> (solo MANUAL)
}

interface Msg {
  role: "user" | "bot";
  text: string;
  citas?: Cita[];
  citasAyuda?: AyudaCita[];
  citasCatalogo?: CatalogoCita[];
  /** Skill que produjo la respuesta (badge): doctrina | ayuda | agente. */
  skill?: "doctrina" | "ayuda" | "agente" | "fuera";
  sinResultado?: boolean;
  error?: boolean;
  /** #720 — El error es falta de saldo: se pinta con <SinCreditos>. */
  sinCreditos?: boolean;
  /** Pasos que siguió el bucle agéntico (para «Ver proceso»). */
  steps?: StepRecord[];
  /** Respondió el modelo de CONTINGENCIA (el del nivel elegido no tenía capacidad). */
  modeloReserva?: boolean;
  /** Identificación de la salida de IA (modelo, residencia, versión, contexto):
   *  badge discreto al pie de la respuesta (PLAN_TECNICO_IA_RESPONSABLE §3). */
  trace?: AiTrace | null;
  /** Idioma de la respuesta (F8). Ausente en las conversaciones recargadas: el motor de voz lo detecta. */
  idioma?: string;
}

// Resumen de conversación (GET …/conversaciones).
interface ConversacionResumen {
  id: string;
  titulo: string;
  updatedAt: string;
  turnos: number;
  /** Conversación originada en el DM 1:1 con MycoBot en Telegram. */
  esTelegram?: boolean;
}

// Ficha de resolución para el visor in-rail (GET …/{id}).
interface ResolucionDetalle {
  id: string;
  ordinal: number;
  fecha: string | null;
  fechaRaw: string | null;
  clase: string | null;
  claseRaw: string | null;
  fuenteLabel: string | null;
  referenciaBoe: string | null;
  publicacion: string | null;
  norma: string | null;
  titulo: string | null;
  cabecera: string | null;
  resumen: string | null;
  body: string | null;
  categorias?: { categoria: string; categoriaRaw: string }[];
}

interface MycoBotRailProps {
  /** Gate: si la org no tiene Consultor, el rail NO se renderiza. */
  available?: boolean;
  /** Endpoint POST {pregunta, conversacionId?} → { data: { conversacionId, respuesta, citas, sinResultado } }. */
  askUrl?: string;
  /**
   * Base URL de Consultor para deep-link de citas (`${consultorUrl}/resoluciones/[id]`).
   * Pasar `""` cuando el rail se monta DENTRO de Consultor → enlaces relativos.
   * `undefined` → las citas no enlazan a la página completa (el visor in-rail sí funciona).
   */
  consultorUrl?: string;
  /**
   * Slug de la app desde la que se monta el rail (p.ej. "notaria"). Se envía en
   * cada `/ask` para seleccionar el addendum por-app del System Prompt y, más
   * adelante, dar foco a la recuperación de ayuda de producto.
   */
  appSlug?: string;
  /** Ruta de la app para el dictado por voz (por defecto `/api/transcribe`). */
  transcribeUrl?: string;
  /** `false` quita el botón de dictado. Por defecto se muestra si la app tiene la ruta montada. */
  dictado?: boolean;
  /** Ruta de la app para la respuesta hablada (por defecto `/api/tts`). */
  ttsUrl?: string;
  /** `false` quita el botón 🔊 «Escuchar». Por defecto se muestra si la app tiene la ruta y platform la voz. */
  voz?: boolean;
}

/** Nivel del modelo elegido en el chat (F6 de PLAN_TECNICO_CATEGORIAS_MODELO). */
type NivelChat = "normal" | "razonamiento" | "profundo";
const NIVEL_STORAGE_KEY = "mycobot.nivel";
const OPEN_STORAGE_KEY = "mycolegal:mycobot:open";
// #768 — tamaño del panel (expandido a pantalla completa o rail lateral). Se
// pidió "grande por defecto, al menos en Biblioteca" y se optó por RECORDAR lo
// que cada usuario eligió la última vez.
//
// #903 REVIERTE ese recuerdo, y sólo se conserva la clave para limpiarla. Esther:
// "nadie espera que al cambiar de pantalla MycoBot se quede ocupando toda la
// pantalla si lo ampliaste antes". En Consultor la navegación es full-page, así
// que el rail se vuelve a montar en cada pantalla y rehidrataba el modo ampliado
// tapando la página que acababas de pedir — el mismo estorbo que #839 arregló
// para la navegación de cliente, pero por la puerta de atrás.
//
// Ampliar es ahora un gesto del momento. Lo que sí se sigue recordando es si el
// panel estaba abierto (`OPEN_STORAGE_KEY`), que no molesta a nadie.
const EXPANDED_STORAGE_KEY = "mycolegal:mycobot:expanded";
// #1 (consultor) — el usuario que entra por primera vez no sabe que puede
// preguntar a MycoBot. Mostramos un globo descartable junto al lanzador hasta
// que abra el rail una vez o lo cierre; la preferencia se recuerda en
// localStorage (no vuelve a salir).
const ONBOARD_STORAGE_KEY = "mycolegal:mycobot:onboarded";
// Hilo activo persistido SOLO en Consultor: al pinchar una cita se navega
// full-page a `/resoluciones/[id]` (output: 'standalone' fuerza recarga), lo que
// desmontaría el rail y perdería la conversación. Lo guardamos en sessionStorage
// (vive en la pestaña/sesión, no entre días) para rehidratarlo tras la recarga y
// poder saltar de una referencia a otra sin reiniciar el hilo.
const THREAD_STORAGE_KEY = "mycolegal:mycobot:thread";
/** #6 (Formentera, 22-nov-2026) — MycoBot tiene en cuenta toda la conversación (la ficha del caso):
 *  tras tantas horas sin preguntar, la pregunta siguiente abre una conversación nueva para no
 *  mezclar un asunto con otro. La anterior sigue en el historial. */
const HILO_CADUCA_MS = 4 * 60 * 60 * 1000;
// #1 (consultor) — al pinchar una cita colapsamos el rail y navegamos full-page a
// la ficha de la resolución para no taparla. Este flag (sesión) marca que, al
// VOLVER a la Biblioteca (`/resoluciones`), hay que REABRIR el rail para devolver
// al usuario a la conversación rehidratada — sin él, el rail se quedaba colapsado
// (open=false persistido) y el usuario veía la pantalla inicial creyendo que había
// perdido la respuesta. En la propia ficha `/resoluciones/[id]` NO se reabre.
const REOPEN_STORAGE_KEY = "mycolegal:mycobot:reopen";

// #563(a) — altura máxima del textarea de entrada antes de activar scroll interno.
const MAX_INPUT_PX = 160;

type View = "chat" | "history" | "resolucion" | "skills";

/** Nombre de reserva del `.myc` exportado: mismo saneado que `exportSkill` en Consultor. */
/**
 * Ficha del pie del chat (skill, nivel): un botón redondeado que abre una lista hacia arriba.
 * Solo toma color cuando su valor no es el normal, para que en reposo el pie no grite.
 */
type OpcionFicha = { valor: string; etiqueta: string; detalle?: string | null };
function FichaMenu({
  icono, etiqueta, tono = "neutro", opciones, valor, onElegir, disabled, titulo, alQuitar, quitarLabel, dataAttr,
}: {
  icono: ReactNode;
  etiqueta: string;
  tono?: "neutro" | "activo" | "aviso";
  opciones: OpcionFicha[];
  valor: string;
  onElegir: (v: string) => void;
  disabled?: boolean;
  titulo: string;
  alQuitar?: () => void;
  quitarLabel?: string;
  dataAttr?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setAbierto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAbierto(false); };
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fuera);
      document.removeEventListener("keydown", esc);
    };
  }, [abierto]);
  const color =
    tono === "activo" ? "bg-cyan-50 text-cyan-800 hover:bg-cyan-100"
    : tono === "aviso" ? "bg-amber-50 text-amber-800 hover:bg-amber-100"
    : "text-gray-500 hover:bg-gray-100";
  return (
    <div ref={ref} className="relative min-w-0" {...(dataAttr ? { [dataAttr]: valor } : {})}>
      <div className={cn("flex min-w-0 items-center rounded-full", color)}>
        <button
          type="button"
          onClick={() => setAbierto((v) => !v)}
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={abierto}
          aria-label={titulo}
          title={titulo}
          className="flex min-w-0 items-center gap-1 rounded-full px-2 py-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 disabled:opacity-40"
        >
          {icono}
          <span className="truncate">{etiqueta}</span>
        </button>
        {alQuitar && (
          <button
            type="button"
            onClick={alQuitar}
            aria-label={quitarLabel}
            title={quitarLabel}
            className="-ml-1 mr-1 shrink-0 rounded-full p-0.5 hover:bg-black/5"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>
      {abierto && (
        <ul role="listbox" className="absolute bottom-full left-0 z-30 mb-1 max-h-72 w-64 overflow-y-auto rounded-lg border bg-white p-1 shadow-lg">
          {opciones.map((o) => (
            <li key={o.valor}>
              <button
                type="button"
                role="option"
                aria-selected={o.valor === valor}
                onClick={() => {
                  onElegir(o.valor);
                  setAbierto(false);
                }}
                className={cn("flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-gray-50", o.valor === valor && "bg-cyan-50")}
              >
                <Check className={cn("mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-600", o.valor !== valor && "invisible")} />
                <span className="min-w-0">
                  <span className="block font-medium text-gray-800">{o.etiqueta}</span>
                  {o.detalle && <span className="mt-0.5 line-clamp-2 block text-[11px] text-gray-500">{o.detalle}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function nombreFicheroMyc(nombre: string): string {
  return `${nombre.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 60) || "skill"}.myc`;
}

interface ViewerState {
  citas: Cita[];
  index: number;
  detalle: ResolucionDetalle | null;
  loading: boolean;
  error: boolean;
}

/**
 * Rail de chat de MycoBot (asistente de resoluciones). Colapsado por defecto
 * como un handle/chevron pegado al borde derecho; se abre con el chevron o con
 * el evento `mycolegal:open-mycobot` (detail.pregunta opcional) que dispara la
 * paleta de comandos. No es modal: la app sigue usable mientras está abierto.
 *
 * v2: conversación multi-turno (recuerda el hilo vía `conversacionId`), panel de
 * historial e inspección de citas SIN salir del rail (el visor preserva la
 * conversación, de modo que se puede navegar entre las resoluciones citadas y
 * volver al hilo intacto).
 *
 * Se monta UNA vez en el app-shell de cada app (como <IncidentReporter/>), con
 * `available` calculado server-side a partir de las apps de la org.
 */

export function MycoBotRail({
  available = false,
  askUrl = "/api/resoluciones/ask",
  consultorUrl,
  appSlug,
  transcribeUrl = "/api/transcribe",
  dictado = true,
  ttsUrl = "/api/tts",
  voz = true,
}: MycoBotRailProps) {
  const { t, language } = useI18n();
  // Aviso del dictado (permiso denegado, no se ha oído voz…), en el lugar del pie legal.
  const [avisoDictado, setAvisoDictado] = useState<string | null>(null);
  const { collapsed } = useSidebarCollapse();
  const [open, setOpen] = useState(false);
  // #563 — modo expandido: el rail ocupa toda la pantalla salvo el sidebar
  // izquierdo, y muestra la lista de conversaciones a la izquierda.
  const [expanded, setExpanded] = useState(false);
  const [view, setView] = useState<View>("chat");
  const [messages, setMessages] = useState<Msg[]>([]);
  // #720 — El error de saldo agotado deja de ser un callejón: si el servidor
  // dice que este usuario puede comprar, la burbuja lleva el enlace de recarga.
  // `canPurchase` lo decide el servidor, no la interfaz.
  // #720 — Marca de "esto es falta de saldo": el qué enseñar lo resuelve
  // <SinCreditos>, común a toda la flota (rail, resumen de la Unidad, revisor).
  const esSinCreditos = useCallback(
    (e: { code?: string } | null | undefined) => (esErrorDeCreditos(e?.code) ? { sinCreditos: true } : {}),
    [],
  );
  const [conversacionId, setConversacionId] = useState<string | null>(null);
  /** Cuándo se preguntó por última vez en el hilo activo (`HILO_CADUCA_MS`). */
  const ultimaActividadRef = useRef<number | null>(null);
  // #901 — pregunta que se quedó sin respuesta porque se cambió de pantalla
  // mientras MycoBot pensaba. Ver `recuperarPendiente` más abajo.
  const [pendiente, setPendiente] = useState<{ cid: string | null; pregunta: string } | null>(null);
  const [interrumpida, setInterrumpida] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  // Paso en curso del bucle agéntico que se muestra en vivo (línea que se sustituye).
  const [stepLive, setStepLive] = useState<{ label: string; query?: string; hint?: string; error?: boolean } | null>(null);
  // Mientras responde: los pasos ya dados (el último es el que está en curso) y el borrador que el
  // modelo va escribiendo, ANTES de verificar citas y artículos. Al terminar, ambos se sustituyen
  // por la respuesta definitiva (la del `done`), que es la única que se guarda y se puede copiar.
  const [stepsLive, setStepsLive] = useState<StepRecord[]>([]);
  // Dos borradores, porque en una duda jurídica escriben dos motores uno tras otro: el de
  // doctrina (notas de trabajo, un paso intermedio) y luego MycoBot (la respuesta). Pintarlos en
  // el mismo recuadro hacía que el texto se borrase y se reescribiera: parecía el mismo paso dos
  // veces. Un evento sin `origen` (apps que no lo mandan) cuenta como respuesta.
  const [borrador, setBorrador] = useState<{ doctrina: string; respuesta: string }>({ doctrina: "", respuesta: "" });
  // #55 — `/streaming off|on`: sin borrador en vivo (los pasos siguen a la vista). Cookie del
  // dominio padre, compartida por todas las apps; se lee tras montar para no romper la hidratación.
  const [streaming, setStreaming] = useState(true);
  useEffect(() => {
    setStreaming(leerStreamingMycobot());
  }, []);
  // Mensajes cuyo «Ver proceso» está desplegado (por índice de mensaje).
  const [openProcess, setOpenProcess] = useState<Set<number>>(new Set());
  // Índice del mensaje cuya respuesta se acaba de copiar al portapapeles (feedback ✓).
  // Clave «<índice>» (respuesta entera) o «<índice>:dh» (solo las descripciones de la skill
  // de división horizontal), para que el ✓ salga en el botón que se ha pulsado.
  const [copiedIdx, setCopiedIdx] = useState<string | null>(null);
  // #1057 — Se copia en HTML (Word lo pega con formato, sin `**` ni `###`) y en texto.
  // #1182 — La respuesta entera se copia con sus fuentes numeradas debajo (las del `[n]`), como
  // al imprimir; las descripciones de la skill DH, no (son texto para pegar en la escritura).
  // #1203 — Las fuentes se nombran al copiar e imprimir como en la lista de la pantalla (clase ·
  // referencia · fecha) más el título y el enlace ABSOLUTO a la ficha: dentro de Consultor
  // (`consultorUrl=""`) el del propio dominio; en otras apps, el de Consultor; sin él, sin enlace.
  const citasParaCopiar = useCallback(
    (citas: Cita[] | undefined): CitaParaCopiar[] =>
      (citas ?? []).map((c) => {
        const base =
          consultorUrl === ""
            ? typeof window !== "undefined" ? window.location.origin : ""
            : (consultorUrl ?? "").replace(/\/$/, "");
        return {
          titulo: c.titulo,
          referenciaBoe: c.referenciaBoe,
          fecha: c.fecha,
          claseCorto: c.clase ? t(`ui.mycobot.clasesCorto.${c.clase}`) || c.clase : null,
          url: base && c.resolucionId ? `${base}/resoluciones/${c.resolucionId}` : null,
        };
      }),
    [consultorUrl, t],
  );
  const copyAnswer = useCallback(async (idx: number, text: string, soloDescripcionesDH = false, citas?: Cita[]) => {
    const clave = soloDescripcionesDH ? `${idx}:dh` : String(idx);
    const md = soloDescripcionesDH ? extraerDescripcionesDH(text) : anadirFuentes(text, citasParaCopiar(citas), t("ui.mycobot.sources"));
    if (!md) return;
    try {
      await copiarHtmlYTexto(md, soloDescripcionesDH ? markdownATextoPlano(md) : md);
      setCopiedIdx(clave);
      setTimeout(() => setCopiedIdx((c) => (c === clave ? null : c)), 1800);
    } catch {
      // Portapapeles no disponible (permiso/contexto no seguro): no rompemos nada.
    }
  }, [t, citasParaCopiar]);
  /**
   * #24 — «Sería deseable poder imprimir las respuestas del consultor
   * directamente, sin copiar y pegar en un Word. No deja imprimir selección de
   * texto».
   *
   * Lo segundo tiene explicación: el panel entero lleva `print:hidden`, así que
   * al imprimir desaparece — y con él la selección que hubiera dentro. El
   * navegador está respetando nuestro CSS.
   *
   * Se imprime en un IFRAME oculto y no en una ventana nueva: una ventana la
   * bloquea el navegador según cómo tenga la configuración el notario, y esto
   * tiene que funcionar a la primera. Va la pregunta, la respuesta, las fuentes
   * citadas y el aviso de que la respuesta es de IA — lo mismo que se ve en
   * pantalla, porque lo que acaba en papel se archiva.
   */
  // #47 — Un bloque por pregunta y respuesta: una sola para el botón de cada respuesta, todas
  // para «Imprimir conversación». Citas y avisos van con su respuesta, que es a la que se refieren.
  const imprimir = useCallback(
    (bloques: { pregunta: string; m: Msg }[]) => {
      const esc = (x: string) =>
        x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const cuerpo = bloques
        .map(({ pregunta, m }) => {
          const citas = citasParaCopiar(m.citas)
            .map((c, n) => `<li><span class="n">[${n + 1}]</span> ${enlazarUrls(esc(nombreFuente(c)))}</li>`)
            .join("");
          const ayuda = (m.citasAyuda ?? [])
            .map((c) => `<li>${esc(c.title || c.section || "")}</li>`)
            .join("");
          return `<section>
  ${pregunta ? `<div class="preg">${esc(pregunta)}</div>` : ""}
  ${renderMarkdown(m.text)}
  ${citas ? `<div class="fuentes"><div class="tit">${esc(t("ui.mycobot.sources"))}</div><ul>${citas}</ul></div>` : ""}
  ${ayuda ? `<div class="fuentes"><ul>${ayuda}</ul></div>` : ""}
</section>`;
        })
        .join("");
      const titulo = bloques[0]?.pregunta;
      const html = `<!doctype html><html lang="es"><head><meta charset="utf-8">
<title>${esc(titulo ? titulo.slice(0, 80) : "MycoBot")}</title>
<style>
  @page{size:A4;margin:18mm 16mm}
  body{margin:0;font-family:-apple-system,"Segoe UI",Helvetica,Arial,sans-serif;color:#1e293b;font-size:11pt;line-height:1.55}
  .brand{font-weight:800;letter-spacing:-.02em;font-size:13pt;color:#0e7490;margin-bottom:14px}
  .preg{background:#f1f5f9;border-left:3px solid #0e7490;padding:8px 12px;margin:0 0 16px;font-weight:600}
  h1,h2,h3{font-size:12pt;margin:14px 0 4px}
  p{margin:0 0 8px}
  ul,ol{margin:4px 0 10px;padding-left:20px}
  li{margin:0 0 3px}
  table{border-collapse:collapse;margin:8px 0;font-size:10pt}
  td,th{border:1px solid #e2e8f0;padding:4px 7px;text-align:left}
  .fuentes{margin-top:18px;border-top:1px solid #e2e8f0;padding-top:10px;font-size:9.5pt}
  .fuentes .tit{font-weight:700;margin-bottom:4px}
  .fuentes .n{color:#0e7490;font-weight:700}
  .disc{color:#94a3b8;font-size:8.5pt;font-style:italic;margin-top:16px}
  section+section{margin-top:22px;border-top:1px solid #e2e8f0;padding-top:16px}
</style></head><body>
  <div class="brand">MycoBot</div>
  ${cuerpo}
  <p class="disc">${esc(t("ui.mycobot.disclaimer"))}</p>
</body></html>`;

      // ⚠️ SE IMPRIME UNA VEZ Y CON EL CONTENIDO YA ESCRITO (incidencia de Daura & Romeo, 17-nov-2026: «al dar al
      // botón de imprimir aparece una página en blanco», Edge en Windows). Un iframe sin `src` dispara `load` en
      // cuanto se inserta —en Chromium, de forma síncrona y con el documento VACÍO— y otra vez al cerrar el
      // documento escrito. Con `print()` en el `onload` salía primero el diálogo de una página en blanco. Ahora el
      // `load` que vale es el de después de escribir (`escrito`), y un temporizador de reserva por si un navegador no
      // lo repite. Y el marco tiene tamaño (fuera de la vista): con 0×0 hay navegadores que maquetan a ancho cero.
      const marco = document.createElement("iframe");
      marco.setAttribute("aria-hidden", "true");
      marco.style.cssText = "position:fixed;left:-10000px;top:0;width:800px;height:600px;border:0";
      let escrito = false;
      let impreso = false;
      const lanzar = () => {
        const v = marco.contentWindow;
        if (!escrito || impreso || !v) return;
        impreso = true;
        v.focus();
        v.print();
        // El diálogo de impresión es modal: para cuando vuelve aquí ya se ha
        // cerrado. Un margen y fuera, que si no el iframe se queda en el DOM.
        window.setTimeout(() => marco.remove(), 1000);
      };
      marco.onload = lanzar;
      document.body.appendChild(marco);
      const doc = marco.contentWindow?.document;
      if (!doc) {
        marco.remove();
        return;
      }
      doc.open();
      doc.write(html);
      escrito = true;
      doc.close();
      window.setTimeout(lanzar, 300);
    },
    [t, citasParaCopiar],
  );

  const preguntaDe = useCallback(
    (idx: number) => (idx > 0 && messages[idx - 1]?.role === "user" ? messages[idx - 1].text : ""),
    [messages],
  );
  const printAnswer = useCallback(
    (idx: number, m: Msg) => imprimir([{ pregunta: preguntaDe(idx), m }]),
    [imprimir, preguntaDe],
  );
  const printConversation = useCallback(() => {
    const bloques = messages.flatMap((m, i) =>
      m.role === "user" || !m.text.trim() ? [] : [{ pregunta: preguntaDe(i), m }],
    );
    if (bloques.length > 0) imprimir(bloques);
  }, [messages, imprimir, preguntaDe]);

  // «Reportar esta respuesta» (PLAN_TECNICO_IA_RESPONSABLE §5, art. 27 del Código):
  // abre el IncidentReporter montado en el app-shell con la conversación como
  // contexto y el texto pre-rellenado. El agente de incidencias puede leer el
  // hilo completo por `conversacionId`.
  const reportAnswer = useCallback(
    (m: Msg) => {
      const extracto = m.text.length > 400 ? `${m.text.slice(0, 400)}…` : m.text;
      window.dispatchEvent(
        new CustomEvent("mycolegal:open-incident-reporter", {
          detail: {
            kind: "incident",
            prefill: `${t("ui.mycobot.reportPrefill")}\n\n> ${extracto.replace(/\n/g, "\n> ")}\n\n`,
            extra: {
              origen: "mycobot",
              conversacionId,
              funcion: m.trace?.funcion ?? "mycobot",
              trace: m.trace ?? null,
            },
          },
        }),
      );
    },
    [conversacionId, t],
  );
  const [conversaciones, setConversaciones] = useState<ConversacionResumen[] | null>(null);
  // #1 — conversación que el usuario va a quitar de su historial (confirmación en línea).
  const [quitarConvId, setQuitarConvId] = useState<string | null>(null);
  const [quitandoConv, setQuitandoConv] = useState(false);
  const [quitarConvError, setQuitarConvError] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [viewer, setViewer] = useState<ViewerState | null>(null);
  const [corpus, setCorpus] = useState<{
    total: number;
    hasDoctrina: boolean;
    hasDatos: boolean;
    clases: { clase: string; count: number }[];
  } | null>(null);
  // Modal /sources: selección de CLASES que MycoBot considera. `clasesSel` = null →
  // todas (sin selección guardada). Persistida en cookie del dominio padre (helper),
  // compartida con la página de Biblioteca y entre apps.
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [clasesSel, setClasesSel] = useState<string[] | null>(null);
  // #1131 — temas marcados (se ven en la leyenda de fuentes).
  const [temasSel, setTemasSel] = useState<string[] | null>(null);
  useEffect(() => {
    const sync = () => setTemasSel(readTemasSel());
    sync();
    window.addEventListener(TEMAS_CHANGED_EVENT, sync);
    return () => window.removeEventListener(TEMAS_CHANGED_EVENT, sync);
  }, []);
  const [wallet, setWallet] = useState<{ total: number; blocked: boolean; nextCreditProgress: number } | null>(
    null,
  );
  // #1 — globo de onboarding: null hasta hidratar, luego true/false.
  const [showOnboard, setShowOnboard] = useState(false);
  const threadRef = useRef<HTMLDivElement>(null);
  // #563(a) — textarea de entrada auto-crece con el contenido (hasta un máximo,
  // luego scroll interno). El hilo de arriba se reajusta solo por el layout flex.
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // F1 — chat con documento: adjunto EFÍMERO de la conversación (el server extrae solo el
  // texto y lo inyecta como contexto; no persiste el binario). Se limpia en conversación nueva.
  const fileInputRef = useRef<HTMLInputElement>(null);
  // #34 — VARIOS documentos por conversación. El servidor devuelve la lista con el
  // tamaño total y una estimación de créditos por pregunta (el texto viaja en cada
  // turno y el turno se cobra por tokens), que se enseña junto a los adjuntos.
  const [attachedDocs, setAttachedDocs] = useState<DocsAdjuntos | null>(null);
  const [attaching, setAttaching] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);
  // F3 — skills disponibles (las de la org + las de fábrica) y la skill ACTIVA de la
  // conversación (su instrucción se inyecta como contexto al preguntar).
  const [skills, setSkills] = useState<{ id: string; nombre: string; descripcion: string | null; deFabrica: boolean; editable: boolean }[]>([]);
  const [activeSkillId, setActiveSkillId] = useState<string | null>(null);
  // Nivel del modelo que elige el usuario (PLAN_TECNICO_CATEGORIAS_MODELO, F6). Se recuerda en
  // este navegador; el servidor valida la lista y cualquier otra cosa es «normal».
  const [nivel, setNivel] = useState<NivelChat>("normal");
  useEffect(() => {
    // Tras montar (no al inicializar): así el HTML del servidor y el primer render coinciden.
    try {
      const v = window.localStorage.getItem(NIVEL_STORAGE_KEY);
      if (v === "razonamiento" || v === "profundo") setNivel(v);
    } catch { /* sin almacenamiento: «normal» */ }
  }, []);
  const cambiarNivel = (v: NivelChat) => {
    setNivel(v);
    try { window.localStorage.setItem(NIVEL_STORAGE_KEY, v); } catch { /* sin almacenamiento: dura la sesión */ }
  };
  // F3.4 — formulario de skill (crear/editar/duplicar) e import de .myc. `id` presente = editar.
  // `esquemaEntrada` y `pasoDeterminista` no se editan en el formulario, pero «Duplicar»
  // los arrastra: sin ellos la copia de una skill de fábrica perdía su paso determinista.
  const [skillForm, setSkillForm] = useState<{
    id?: string;
    nombre: string;
    descripcion: string;
    instruccion: string;
    esquemaEntrada?: unknown;
    pasoDeterminista?: string;
  } | null>(null);
  const skillImportRef = useRef<HTMLInputElement>(null);
  // Error de la última importación de un .myc (se enseña en la tienda).
  const [skillImportError, setSkillImportError] = useState<string | null>(null);
  // ¿La app sirve la tienda de skills? Se sabe por la respuesta de GET /skills: 404, 405
  // o 501 = aquí no existe (Redactor, que la responde 501, o una app sin el proxy de
  // `/api/resoluciones`, como cancelaciones-bs). Entonces no se enseñan ni el botón,
  // ni la tienda, ni el selector. Hasta saberlo, oculto (sin parpadeo).
  const [skillsDisponibles, setSkillsDisponibles] = useState(false);
  // En modo expandido la columna izquierda alterna entre conversaciones y skills.
  const [leftTab, setLeftTab] = useState<"conversaciones" | "skills">("conversaciones");

  // Carga la selección de clases (cookie compartida) al montar, al abrir el modal y
  // cuando otro consumidor del mismo origen (la página de Biblioteca) la cambia.
  useEffect(() => {
    const sync = () => setClasesSel(readClasesSel());
    sync();
    window.addEventListener(CLASES_CHANGED_EVENT, sync);
    return () => window.removeEventListener(CLASES_CHANGED_EVENT, sync);
  }, [sourcesOpen]);

  // Base de los endpoints de resoluciones (quita el sufijo `/ask`).
  const baseUrl = askUrl.replace(/\/ask$/, "");

  // F3 — carga las skills disponibles (org + fábrica) para el selector y la tienda.
  // Se guardan 10 min en sessionStorage (también el «aquí no hay tienda», que no
  // cambia); tras crear, borrar o importar una se fuerza la red (`forzar`).
  const loadSkills = useCallback(async (forzar = false) => {
    const r = await pedirConCacheDeSesion(`${baseUrl}/skills`, {
      vidaMs: 10 * 60_000,
      forzar,
      estadosEstables: [404, 405, 501],
    });
    if (r.status === 404 || r.status === 405 || r.status === 501) {
      setSkillsDisponibles(false);
      setSkills([]);
      return;
    }
    const d = r.json?.data ?? r.json;
    if (Array.isArray(d)) {
      setSkills(d);
      setSkillsDisponibles(true);
    }
  }, [baseUrl]);
  useEffect(() => {
    void loadSkills();
  }, [loadSkills]);

  const saveSkill = useCallback(async () => {
    if (!skillForm || !skillForm.nombre.trim() || skillForm.instruccion.trim().length < 10) return;
    const { id, nombre, descripcion, instruccion, esquemaEntrada, pasoDeterminista } = skillForm;
    // Con id → PATCH (modificar: lo no editable se queda como está); sin id → POST
    // (crear / duplicar: la copia lleva también el esquema de entrada y el paso
    // determinista del original).
    const r = await fetch(id ? `${baseUrl}/skills/${id}` : `${baseUrl}/skills`, {
      method: id ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        id
          ? { nombre, descripcion, instruccion }
          : {
              nombre,
              descripcion,
              instruccion,
              ...(esquemaEntrada != null ? { esquemaEntrada } : {}),
              ...(pasoDeterminista ? { pasoDeterminista } : {}),
            },
      ),
    });
    if (r.ok) {
      setSkillForm(null);
      await loadSkills(true);
    }
  }, [skillForm, baseUrl, loadSkills]);

  // Abre el formulario relleno con una skill existente. mode="edit" → guarda con PATCH;
  // mode="duplicate" → sin id, se guarda como copia nueva. Trae la instrucción completa (la
  // lista no la incluye) con GET /skills/[id].
  const openSkillEditor = useCallback(
    async (id: string, mode: "edit" | "duplicate") => {
      try {
        const r = await fetch(`${baseUrl}/skills/${id}`);
        const j = r.ok ? await r.json() : null;
        const s = j?.data ?? j;
        if (!s) return;
        setSkillForm({
          id: mode === "edit" ? s.id : undefined,
          nombre: mode === "duplicate" ? `${s.nombre} (copia)` : s.nombre,
          descripcion: s.descripcion ?? "",
          instruccion: s.instruccion ?? "",
          ...(mode === "duplicate"
            ? { esquemaEntrada: s.esquemaEntrada ?? undefined, pasoDeterminista: s.pasoDeterminista ?? undefined }
            : {}),
        });
        setView("skills");
      } catch {
        /* best-effort */
      }
    },
    [baseUrl],
  );

  const deleteSkill = useCallback(
    async (id: string, nombre: string) => {
      if (!window.confirm(t("ui.mycobot.skillDeleteConfirm", { nombre }))) return;
      const r = await fetch(`${baseUrl}/skills/${id}`, { method: "DELETE" });
      if (r.ok) {
        setActiveSkillId((cur) => (cur === id ? null : cur));
        await loadSkills(true);
      }
    },
    [baseUrl, loadSkills, t],
  );

  // Si la importación falla, se dice: antes no pasaba nada y el usuario no sabía si
  // el fichero estaba mal o si había que esperar. 422 = el .myc no es válido.
  const importSkill = useCallback(
    async (file: File) => {
      setSkillImportError(null);
      let json: unknown;
      try {
        json = JSON.parse(await file.text());
      } catch {
        setSkillImportError(t("ui.mycobot.skillImportInvalid"));
        return;
      }
      try {
        const r = await fetch(`${baseUrl}/skills/import`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(json),
        });
        if (r.ok) await loadSkills(true);
        else setSkillImportError(t(r.status === 422 ? "ui.mycobot.skillImportInvalid" : "ui.mycobot.skillImportFailed"));
      } catch {
        setSkillImportError(t("ui.mycobot.skillImportFailed"));
      }
    },
    [baseUrl, loadSkills, t],
  );

  // Saldo del monedero único de créditos de IA de la org (mismo canal que el
  // resto del rail: en Consultor lo sirve /api/resoluciones/credit-balance y en
  // otras apps su proxy lo reenvía a /api/inter/resoluciones/credit-balance).
  const refreshBalance = useCallback(async () => {
    try {
      const r = await fetch(`${baseUrl}/credit-balance`);
      if (!r.ok) return;
      const d = await r.json();
      if (typeof d?.total === "number")
        setWallet({
          total: d.total,
          blocked: !!d.blocked,
          nextCreditProgress: typeof d.nextCreditProgress === "number" ? d.nextCreditProgress : 0,
        });
    } catch {
      /* el indicador es opcional */
    }
  }, [baseUrl]);

  // Refresca el saldo al abrir el rail.
  useEffect(() => {
    if (open) void refreshBalance();
  }, [open, refreshBalance]);

  // Capacidades de MycoBot en esta app/org (welcome + chip): total del corpus,
  // hasDoctrina (org con Consultor) y hasDatos (app con tools del despacho).
  // Cacheado en el server y 10 min en sessionStorage; `appSlug` viaja también vía
  // el proxy de otras apps.
  useEffect(() => {
    let alive = true;
    pedirConCacheDeSesion(`${baseUrl}/stats?appSlug=${encodeURIComponent(appSlug ?? "")}`, {
      vidaMs: 10 * 60_000,
    })
      .then((r) => (r.ok ? r.json : null))
      .then((j) => {
        if (alive && j?.data) {
          setCorpus({
            total: Number(j.data.resolucionesTotal) || 0,
            hasDoctrina: !!j.data.hasDoctrina,
            hasDatos: !!j.data.hasDatos,
            clases: Array.isArray(j.data.clases)
              ? j.data.clases.map((c: { clase: string; count: number }) => ({
                  clase: String(c.clase),
                  count: Number(c.count) || 0,
                }))
              : [],
          });
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [baseUrl, appSlug]);

  // Hidrata el estado abierto/colapsado (por defecto colapsado) y el tamaño.
  useEffect(() => {
    try {
      const isOpen = window.localStorage.getItem(OPEN_STORAGE_KEY) === "true";
      if (isOpen) setOpen(true);
      // #903 — el tamaño YA NO se rehidrata: se abre siempre como rail lateral.
      // Se borra la clave de quien la tenga guardada de antes, para que no
      // quede un ajuste fantasma que ya nadie lee.
      window.localStorage.removeItem(EXPANDED_STORAGE_KEY);
      // #1 — globo de onboarding solo si nunca lo ha visto Y el rail está
      // colapsado (si ya está abierto, no aporta nada).
      if (!isOpen && window.localStorage.getItem(ONBOARD_STORAGE_KEY) !== "true") {
        setShowOnboard(true);
      }
    } catch {
      /* localStorage bloqueado: queda colapsado */
    }
  }, []);

  // #1 — descarta el globo de onboarding (al abrir el rail o al cerrarlo a mano)
  // y recuerda la preferencia para no volver a mostrarlo.
  const dismissOnboard = useCallback(() => {
    setShowOnboard(false);
    try {
      window.localStorage.setItem(ONBOARD_STORAGE_KEY, "true");
    } catch {
      /* ignore */
    }
  }, []);

  const setOpenPersisted = useCallback((next: boolean) => {
    setOpen(next);
    try {
      window.localStorage.setItem(OPEN_STORAGE_KEY, String(next));
    } catch {
      /* ignore */
    }
  }, []);

  // Rehidrata el hilo activo tras una navegación full-page (solo Consultor).
  // Restaura mensajes + conversacionId desde sessionStorage, así el usuario puede
  // colapsar el rail al abrir una resolución y luego volver a la conversación
  // intacta para saltar a otra referencia citada.
  useEffect(() => {
    if (consultorUrl !== "") return;
    try {
      const raw = window.sessionStorage.getItem(THREAD_STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as { messages?: Msg[]; conversacionId?: string | null; ultimaAt?: number | null };
      if (Array.isArray(saved.messages) && saved.messages.length) {
        setMessages(saved.messages);
        setConversacionId(saved.conversacionId ?? null);
        ultimaActividadRef.current = typeof saved.ultimaAt === "number" ? saved.ultimaAt : null;
        // #901 — Esther: "si cambio de pantalla se queda la pregunta y no
        // busca". La pregunta se guarda aquí en cuanto se envía, pero el estado
        // "pensando" no: al volver, el hilo aparecía con la pregunta, sin
        // respuesta y sin una palabra que lo explicara. Si el último mensaje es
        // tuyo, hay que averiguar qué pasó con ella.
        const ultimo = saved.messages[saved.messages.length - 1];
        if (ultimo?.role === "user") {
          setPendiente({ cid: saved.conversacionId ?? null, pregunta: ultimo.text });
        }
        // Si venimos de abrir una cita y hemos vuelto a la Biblioteca, reabrimos el
        // rail sobre la conversación. En la ficha `/resoluciones/[id]` dejamos el
        // flag intacto (rail colapsado) hasta que se pise la Biblioteca al volver.
        if (window.sessionStorage.getItem(REOPEN_STORAGE_KEY) === "true") {
          const onLibrary =
            window.location.pathname.replace(/\/+$/, "") === "/resoluciones";
          if (onLibrary) {
            window.sessionStorage.removeItem(REOPEN_STORAGE_KEY);
            setOpenPersisted(true);
          }
        }
      }
    } catch {
      /* sessionStorage bloqueado o JSON corrupto: empieza hilo limpio */
    }
  }, [consultorUrl, setOpenPersisted]);

  // Persiste el hilo activo en cada cambio (solo Consultor). Solo escribe: el
  // borrado es explícito en newConversation(), para no limpiar la clave en el
  // primer render (messages=[]) justo después de rehidratarla.
  useEffect(() => {
    if (consultorUrl !== "" || !messages.length) return;
    try {
      window.sessionStorage.setItem(
        THREAD_STORAGE_KEY,
        JSON.stringify({ messages, conversacionId, ultimaAt: ultimaActividadRef.current }),
      );
    } catch {
      /* ignore */
    }
  }, [consultorUrl, messages, conversacionId]);

  const ask = useCallback(
    // #34 — `cid` explícito: quien acaba de adjuntar documentos a una conversación
    // recién creada pregunta antes de que el estado `conversacionId` se refresque.
    // #1166 — `opciones.continuar`: el «Continuar» de una respuesta cortada por su longitud.
    async (pregunta: string, cid?: string | null, opciones?: { continuar?: boolean }) => {
      let convId = cid ?? conversacionId;
      const q = pregunta.trim();
      if (!q || loading) return;

      // Comando especial /sources (alias /fuentes): abre el modal de selección de
      // clases de la Biblioteca. Se resuelve EN CLIENTE (no llama al backend).
      if (q === "/sources" || q === "/fuentes") {
        setInput("");
        setClasesSel(readClasesSel());
        setSourcesOpen(true);
        return;
      }

      // Comando especial /new (alias /nuevo, /clear): inicia una conversación
      // nueva, igual que el botón ➕ (mismo efecto que newConversation()). Se
      // resuelve EN CLIENTE. Paridad con el /new del DM de Telegram.
      if (q === "/new" || q === "/nuevo" || q === "/clear") {
        setInput("");
        setMessages([]);
        setConversacionId(null);
        setViewer(null);
        setView("chat");
        try {
          window.sessionStorage.removeItem(THREAD_STORAGE_KEY);
        } catch {
          /* ignore */
        }
        return;
      }

      setView("chat");

      // Comando especial /streaming [on|off] (#55): ver o no la respuesta mientras se escribe.
      // Se resuelve EN CLIENTE; la preferencia es del navegador (cookie compartida por las apps).
      const mStreaming = q.toLowerCase().match(/^\/streaming(?:\s+(\S+))?$/);
      if (mStreaming) {
        setInput("");
        const arg = mStreaming[1];
        let clave: string;
        if (arg === "on" || arg === "off") {
          const activo = arg === "on";
          guardarStreamingMycobot(activo);
          setStreaming(activo);
          clave = activo ? "ui.mycobot.streamingOn" : "ui.mycobot.streamingOff";
        } else {
          clave = leerStreamingMycobot() ? "ui.mycobot.streamingEstadoOn" : "ui.mycobot.streamingEstadoOff";
        }
        setMessages((m) => [...m, { role: "user", text: q }, { role: "bot", text: t(clave) }]);
        return;
      }

      // Comando especial /help (alias /ayuda): ayuda sobre el propio MycoBot.
      // Se resuelve EN CLIENTE (i18n, sin llamar al backend ni gastar tokens).
      if (q === "/help" || q === "/ayuda") {
        setInput("");
        const caps: string[] = [];
        if (corpus?.hasDoctrina) caps.push(`- ${t("ui.mycobot.capDoctrina", { count: corpus.total.toLocaleString() })}`);
        caps.push(`- ${t("ui.mycobot.capAyuda")}`);
        if (corpus?.hasDatos) caps.push(`- ${t("ui.mycobot.capDatos")}`);
        const md = [
          `**${t("ui.mycobot.title")}**`,
          t("ui.mycobot.welcomeIntro"),
          caps.join("\n"),
          t("ui.mycobot.helpScope"),
          t("ui.mycobot.helpCite"),
          t("ui.mycobot.helpManual"),
          t("ui.mycobot.helpCommands"),
        ].join("\n\n");
        setMessages((m) => [...m, { role: "bot", text: md }]);
        return;
      }

      setInput("");
      // #901 — si había un aviso de pregunta interrumpida, esta toma el relevo.
      setInterrumpida(null);
      // #6 — tras horas sin uso, conversación nueva (como /nuevo), con un aviso. No si la pregunta
      // llega con `cid` explícito: es la de unos documentos recién adjuntados a este hilo.
      const ahora = Date.now();
      const caducado =
        !cid && !!convId && ultimaActividadRef.current !== null && ahora - ultimaActividadRef.current > HILO_CADUCA_MS;
      ultimaActividadRef.current = ahora;
      if (caducado) {
        convId = null;
        setConversacionId(null);
        setViewer(null);
        setMessages([{ role: "bot", text: t("ui.mycobot.hiloNuevoPorInactividad") }]);
        try {
          window.sessionStorage.removeItem(THREAD_STORAGE_KEY);
        } catch {
          /* ignore */
        }
      }
      setMessages((m) => [...m, { role: "user", text: q }]);
      setLoading(true);
      setStepLive(null);
      setStepsLive([]);
      setBorrador({ doctrina: "", respuesta: "" });
      const steps: StepRecord[] = [];
      let answerText = "";
      const borradorAcc = { doctrina: "", respuesta: "" };
      try {
        const res = await fetch(askUrl, {
          method: "POST",
          // Pedimos SSE: el bucle agéntico emite sus pasos (mata el "Pensando…"
          // eterno) y mantiene viva la conexión (mata el timeout de 30s).
          headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
          // Scope por CLASE: la selección de la Biblioteca (cookie compartida,
          // editable con /sources). Ausente/null = todas las clases.
          body: JSON.stringify({
            pregunta: q,
            conversacionId: convId,
            appSlug,
            // Idioma de la UI → MycoBot acota el Manual a esa lengua (citas en el
            // idioma que lee el usuario, no mezcladas).
            lang: language,
            clases: readClasesSel() ?? undefined,
            // Scope por FUENTE (el otro nivel del modal de Fuentes). AND con clases.
            fuentes: readFuentesSel() ?? undefined,
            // #1131 — temas (Aranceles, Fiscalidad…): OR entre ellos, AND con clases y fuentes.
            temas: readTemasSel() ?? undefined,
            // F3 — skill activa: su instrucción se inyecta como contexto en el server.
            skillId: activeSkillId ?? undefined,
            // F6 de categorías de modelo: nivel elegido (normal / razonamiento / profundo).
            nivel,
            // #1166 — seguir exactamente donde se cortó la respuesta anterior.
            ...(opciones?.continuar ? { continuar: true } : {}),
          }),
        });

        const ctype = res.headers.get("content-type") ?? "";
        // Fallback JSON: error temprano, o backend/proxy sin streaming todavía.
        if (!res.ok || !res.body || !ctype.includes("text/event-stream")) {
          const json = await res.json().catch(() => ({}));
          if (!res.ok) {
            const msg = apiErrorMessage(
              t,
              { status: res.status, code: json?.error?.code, message: json?.error?.message },
              t("ui.mycobot.error"),
            );
            setMessages((m) => [
              ...m,
              { role: "bot", text: msg, error: true, ...esSinCreditos(json?.error) },
            ]);
            return;
          }
          const data = json.data ?? {};
          if (data.conversacionId) setConversacionId(data.conversacionId);
          setMessages((m) => [
            ...m,
            {
              role: "bot",
              text: data.respuesta ?? "",
              citas: data.citas ?? [],
              citasAyuda: data.citasAyuda ?? [],
              citasCatalogo: data.citasCatalogo ?? [],
              skill: data.skill,
              sinResultado: !!data.sinResultado,
              trace: data.trace ?? null,
              idioma: data.idioma,
              modeloReserva: !!data.modeloReserva,
            },
          ]);
          return;
        }

        // ── Consumo del stream SSE ──────────────────────────────────────────
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        let final: DonePayload | null = null;
        let errored: { code?: string; message?: string } | null = null;
        let lastTool: StepRecord | null = null;

        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          let sep: number;
          while ((sep = buf.indexOf("\n\n")) !== -1) {
            const rawEv = buf.slice(0, sep);
            buf = buf.slice(sep + 2);
            const ev = parseSse(rawEv);
            if (!ev) continue;
            if (ev.event === "step") {
              const s = ev.data as { type: string; phase?: string; label: string; query?: string; hint?: string };
              if (s.type === "status") {
                steps.push({ kind: "status", label: s.label });
                setStepLive({ label: s.label });
              } else if (s.type === "tool") {
                if (s.phase === "start") {
                  lastTool = { kind: "tool", label: s.label, query: s.query };
                  steps.push(lastTool);
                  setStepLive({ label: s.label, query: s.query });
                } else if (s.phase === "done") {
                  if (lastTool) lastTool.hint = s.hint;
                  setStepLive({ label: s.label, hint: s.hint });
                } else if (s.phase === "error") {
                  if (lastTool) lastTool.error = true;
                  setStepLive({ label: s.label, error: true });
                }
              }
              setStepsLive(steps.map((x) => ({ ...x })));
            } else if (ev.event === "borrador") {
              // `nuevo`: empieza otra redacción (o un reintento) y la anterior se descarta.
              // Un reintento solo vacía el borrador de SU motor, nunca el del otro.
              const b = ev.data as { texto?: string; nuevo?: boolean; origen?: "doctrina" | "respuesta" };
              const o = b.origen === "doctrina" ? "doctrina" : "respuesta";
              borradorAcc[o] = (b.nuevo ? "" : borradorAcc[o]) + (b.texto ?? "");
              setBorrador({ ...borradorAcc });
            } else if (ev.event === "token") {
              answerText += (ev.data as { text?: string }).text ?? "";
            } else if (ev.event === "done") {
              final = ev.data as DonePayload;
            } else if (ev.event === "error") {
              errored = ev.data as { code?: string; message?: string; canPurchase?: boolean };
            }
          }
        }

        if (errored) {
          const msg = apiErrorMessage(t, { code: errored.code, message: errored.message }, t("ui.mycobot.error"));
          setMessages((m) => [...m, { role: "bot", text: msg, error: true, ...esSinCreditos(errored) }]);
          return;
        }
        if (final?.conversacionId) setConversacionId(final.conversacionId);
        setMessages((m) => [
          ...m,
          {
            role: "bot",
            text: final?.respuesta ?? answerText,
            citas: final?.citas ?? [],
            citasAyuda: final?.citasAyuda ?? [],
            citasCatalogo: final?.citasCatalogo ?? [],
            skill: final?.skill,
            sinResultado: !!final?.sinResultado,
            steps: steps.length ? steps.slice() : undefined,
            trace: final?.trace ?? null,
            idioma: final?.idioma,
            modeloReserva: !!final?.modeloReserva,
          },
        ]);
      } catch {
        const msg = apiErrorMessage(t, { code: "NETWORK" }, t("ui.mycobot.error"));
        setMessages((m) => [...m, { role: "bot", text: msg, error: true }]);
      } finally {
        setLoading(false);
        setStepLive(null);
        setStepsLive([]);
        setBorrador({ doctrina: "", respuesta: "" });
        void refreshBalance(); // la consulta puede haber gastado créditos
      }
    },
    [askUrl, conversacionId, loading, t, corpus, refreshBalance, activeSkillId],
  );

  // Empieza un hilo nuevo (no borra el historial persistido en el servidor).
  const newConversation = useCallback(() => {
    const prev = conversacionId;
    setMessages([]);
    setConversacionId(null);
    setViewer(null);
    setView("chat");
    setAttachedDocs(null);
    setAttachError(null);
    setActiveSkillId(null);
    // F1 — borra el contexto documental efímero de la conversación anterior.
    if (prev) {
      void fetch(`${baseUrl}/doc-context?conversacionId=${encodeURIComponent(prev)}`, {
        method: "DELETE",
      }).catch(() => {});
    }
    try {
      window.sessionStorage.removeItem(THREAD_STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }, [conversacionId, baseUrl]);

  // F1 — adjunta documentos a la conversación: el server extrae el texto y lo guarda
  // como contexto efímero por conversacionId. Si aún no hay conversación, se pre-genera
  // el id para colgar los documentos de ESTA conversación desde ya. #34 — varios, en
  // serie (cada uno se mide contra el cupo que dejan los anteriores).
  const attachDocs = useCallback(
    async (files: File[]): Promise<string | null> => {
      if (files.length === 0) return conversacionId;
      setAttaching(true);
      setAttachError(null);
      let cid = conversacionId;
      if (!cid) {
        cid = crypto.randomUUID();
        setConversacionId(cid);
      }
      try {
        for (const file of files) {
          const fd = new FormData();
          fd.append("file", file);
          fd.append("conversacionId", cid);
          const res = await fetch(`${baseUrl}/doc-context`, { method: "POST", body: fd });
          const json = await res.json().catch(() => ({}));
          if (!res.ok) {
            setAttachError(`${file.name}: ${json?.error?.message ?? t("ui.mycobot.attachError")}`);
            continue;
          }
          const data = (json?.data ?? json) as { truncated?: boolean } | null;
          setAttachedDocs(normalizarDocsAdjuntos(data));
          if (data?.truncated) setAttachError(t("ui.mycobot.attachTruncated", { name: file.name }));
        }
      } catch {
        setAttachError(t("ui.mycobot.attachError"));
      } finally {
        setAttaching(false);
      }
      return cid;
    },
    [conversacionId, baseUrl, t],
  );

  const removeDoc = useCallback(
    async (docId: string) => {
      const cid = conversacionId;
      if (!cid) return;
      setAttachError(null);
      const res = await fetch(
        `${baseUrl}/doc-context?conversacionId=${encodeURIComponent(cid)}&docId=${encodeURIComponent(docId)}`,
        { method: "DELETE" },
      ).catch(() => null);
      const json = res?.ok ? await res.json().catch(() => null) : null;
      setAttachedDocs(normalizarDocsAdjuntos(json?.data ?? null));
    },
    [conversacionId, baseUrl],
  );

  // #44 — «Quitar todos»: lo mismo que la ✕ de cada documento, uno tras otro (cada
  // DELETE devuelve la lista que queda, y la última respuesta deja el estado al día).
  const removeAllDocs = useCallback(async () => {
    for (const d of attachedDocs?.docs ?? []) await removeDoc(d.id);
  }, [attachedDocs, removeDoc]);

  // #34 — Al cambiar de conversación (abrir una del historial, restaurar la de la
  // sesión) se recuperan sus documentos: siguen inyectándose en cada turno y el
  // usuario tiene que verlos (y su coste) para poder quitarlos.
  useEffect(() => {
    if (!conversacionId) {
      setAttachedDocs(null);
      return;
    }
    let vivo = true;
    fetch(`${baseUrl}/doc-context?conversacionId=${encodeURIComponent(conversacionId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (vivo && j) setAttachedDocs(normalizarDocsAdjuntos(j.data ?? j));
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [conversacionId, baseUrl]);

  // Carga la lista de conversaciones (sin cambiar de vista). La usan tanto el panel
  // de historial (vista "history") como la columna izquierda del modo expandido.
  const loadConversaciones = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await fetch(`${baseUrl}/conversaciones`);
      const json = await res.json().catch(() => ({}));
      setConversaciones(res.ok ? json.data ?? [] : []);
    } catch {
      setConversaciones([]);
    } finally {
      setHistoryLoading(false);
    }
  }, [baseUrl]);

  // #1 — quita una conversación del historial del usuario (borrado lógico en
  // Consultor; los créditos no se devuelven). Si es la abierta, se empieza una nueva.
  const quitarConversacion = useCallback(
    async (id: string) => {
      setQuitandoConv(true);
      setQuitarConvError(false);
      try {
        const res = await fetch(`${baseUrl}/conversaciones/${encodeURIComponent(id)}`, { method: "DELETE" });
        if (!res.ok && res.status !== 404) {
          setQuitarConvError(true);
          return;
        }
        setConversaciones((cs) => (cs ?? []).filter((c) => c.id !== id));
        setQuitarConvId(null);
        if (id === conversacionId) newConversation();
      } catch {
        setQuitarConvError(true);
      } finally {
        setQuitandoConv(false);
      }
    },
    [baseUrl, conversacionId, newConversation],
  );

  // Fila de la lista de conversaciones (columna del modo expandido y vista
  // "history"): botón para abrirla + papelera, o la confirmación de quitarla.
  const filaConversacion = (c: ConversacionResumen, compacta: boolean) => (
    <li key={c.id} className="group relative">
      {quitarConvId === c.id ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-2.5 py-2 text-xs text-red-800">
          <span className="block truncate font-medium">{c.titulo}</span>
          <p className="mt-1">{t("ui.mycobot.quitarConvConfirmar")}</p>
          {quitarConvError && <p className="mt-1 font-medium">{t("ui.mycobot.quitarConvError")}</p>}
          <div className="mt-1.5 flex justify-end gap-1.5">
            <button
              type="button"
              disabled={quitandoConv}
              onClick={() => {
                setQuitarConvId(null);
                setQuitarConvError(false);
              }}
              className="rounded px-2 py-0.5 text-gray-600 hover:bg-white"
            >
              {t("ui.mycobot.quitarConvCancelar")}
            </button>
            <button
              type="button"
              disabled={quitandoConv}
              onClick={() => void quitarConversacion(c.id)}
              className="inline-flex items-center gap-1 rounded bg-red-600 px-2 py-0.5 font-medium text-white hover:bg-red-700 disabled:opacity-60"
            >
              {quitandoConv && <Loader2 className="h-3 w-3 animate-spin" />}
              {t("ui.mycobot.quitarConv")}
            </button>
          </div>
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={() => void loadConversation(c.id)}
            className={
              compacta
                ? `w-full rounded-md py-2 pl-2.5 pr-8 text-left hover:bg-gray-200/70 ${c.id === conversacionId ? "bg-cyan-100/70" : ""}`
                : `w-full rounded-md py-2 pl-3 pr-9 text-left hover:bg-gray-100 ${c.id === conversacionId ? "bg-cyan-50" : ""}`
            }
          >
            <span className={`block truncate ${compacta ? "text-[13px]" : "text-sm"} text-gray-800`}>{c.titulo}</span>
            <span className="mt-0.5 block text-[11px] text-gray-400">
              {new Date(c.updatedAt).toLocaleDateString()} · {t("ui.mycobot.turnos", { n: c.turnos })}
              {c.esTelegram && (
                <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-sky-100 px-1 align-middle font-medium text-sky-700">
                  <Send className="h-2.5 w-2.5" />
                  Telegram
                </span>
              )}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setQuitarConvId(c.id);
              setQuitarConvError(false);
            }}
            title={t("ui.mycobot.quitarConv")}
            aria-label={t("ui.mycobot.quitarConv")}
            className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-1.5 text-gray-300 hover:bg-red-50 hover:text-red-600 focus:text-red-600"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </>
      )}
    </li>
  );

  // Abre el panel de historial y carga la lista de conversaciones.
  const openHistory = useCallback(async () => {
    setView("history");
    await loadConversaciones();
  }, [loadConversaciones]);

  // #563(b) — alterna el modo expandido. Al entrar, la lista de conversaciones vive
  // a la izquierda (se carga) y el panel derecho vuelve al chat.
  const toggleExpanded = useCallback(() => {
    setExpanded((prev) => {
      const next = !prev;
      if (next) {
        setView((v) => (v === "history" ? "chat" : v));
        void loadConversaciones();
      }
      // #903 — ya no se persiste (ver EXPANDED_STORAGE_KEY).
      return next;
    });
  }, [loadConversaciones]);

  // #839 (Micó) — con el panel EXPANDIDO (ocupa toda la pantalla salvo el
  // sidebar), pinchar una entrada del sidebar cargaba la página… debajo del
  // panel: «sale la plantilla, pero enseguida queda ocultada por MycoBot». Al
  // cambiar de ruta se vuelve al rail lateral (sigue abierto, con la
  // conversación intacta), para que la página pedida se vea. #903 — y al no
  // persistirse ya el tamaño, lo mismo vale para la navegación full-page de
  // Consultor, que antes se escapaba por aquí.
  const pathname = usePathname();
  const rutaPrevia = useRef(pathname);
  useEffect(() => {
    if (rutaPrevia.current === pathname) return;
    rutaPrevia.current = pathname;
    setExpanded(false);
  }, [pathname]);

  // Carga una conversación pasada como hilo activo.
  const loadConversation = useCallback(
    async (id: string) => {
      setView("chat");
      setLoading(true);
      setInterrumpida(null);
      setMessages([]);
      try {
        const res = await fetch(`${baseUrl}/conversaciones/${id}`);
        const json = await res.json().catch(() => ({}));
        const turnos: {
          id?: string;
          pregunta: string;
          respuesta: string | null;
          citas?: Cita[];
          sinResultado?: boolean;
          trace?: AiTrace | null;
        }[] = res.ok ? json.data ?? [] : [];
        const msgs: Msg[] = [];
        for (const turno of turnos) {
          msgs.push({ role: "user", text: turno.pregunta });
          if (turno.respuesta != null) {
            msgs.push({
              role: "bot",
              text: turno.respuesta,
              citas: turno.citas ?? [],
              sinResultado: !!turno.sinResultado,
              trace: turno.trace ?? null,
            });
          }
        }
        setMessages(msgs);
        setConversacionId(id);
        // Retomar una conversación del historial es seguir con ella: cuenta como actividad.
        ultimaActividadRef.current = Date.now();
      } catch {
        setMessages([{ role: "bot", text: t("ui.mycobot.error"), error: true }]);
      } finally {
        setLoading(false);
      }
    },
    [baseUrl, t],
  );

  // #901 — Qué fue de la pregunta que quedó en el aire.
  //
  // La generación NO muere por irse de la pantalla (el `send` del SSE ya no
  // puede tumbarla, ver `api/resoluciones/ask`), así que lo más probable es que
  // la respuesta esté guardada en el servidor: se recarga la conversación y
  // aparece. Si de verdad no llegó, se dice y se ofrece reintentar — a mano, no
  // solo: un reintento automático gasta créditos sin que nadie lo haya pedido.
  useEffect(() => {
    if (!pendiente) return;
    const { cid, pregunta } = pendiente;
    setPendiente(null);
    if (!cid) {
      setInterrumpida(pregunta);
      return;
    }
    let cancelado = false;
    (async () => {
      try {
        const res = await fetch(`${baseUrl}/conversaciones/${cid}`);
        const json = await res.json().catch(() => ({}));
        const turnos: { respuesta: string | null }[] = res.ok ? json.data ?? [] : [];
        const ultimo = turnos[turnos.length - 1];
        if (cancelado) return;
        if (ultimo && ultimo.respuesta != null) {
          await loadConversation(cid);
        } else {
          setInterrumpida(pregunta);
        }
      } catch {
        if (!cancelado) setInterrumpida(pregunta);
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [pendiente, baseUrl, loadConversation]);

  // Abre el visor in-rail de una cita (sin cerrar ni resetear la conversación).
  const openCita = useCallback(
    async (citas: Cita[], index: number) => {
      setViewer({ citas, index, detalle: null, loading: true, error: false });
      setView("resolucion");
      try {
        const res = await fetch(`${baseUrl}/${citas[index].resolucionId}`);
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          setViewer((v) => (v ? { ...v, loading: false, error: true } : v));
          return;
        }
        setViewer((v) => (v ? { ...v, detalle: json.data ?? null, loading: false } : v));
      } catch {
        setViewer((v) => (v ? { ...v, loading: false, error: true } : v));
      }
    },
    [baseUrl],
  );

  const navCita = useCallback(
    (delta: number) => {
      if (!viewer) return;
      const next = viewer.index + delta;
      if (next < 0 || next >= viewer.citas.length) return;
      void openCita(viewer.citas, next);
    },
    [viewer, openCita],
  );

  // Pop-out desde la paleta de comandos: abre el rail y, si trae pregunta, la lanza.
  useEffect(() => {
    const handler = (e: Event) => {
      setOpenPersisted(true);
      const detail = (e as CustomEvent).detail ?? {};
      // `view:'history'` abre directamente la lista de consultas anteriores (el
      // botón "Historial" de la pantalla de Consultor, #1 — descubribilidad).
      if (detail.view === "history") {
        void openHistory();
        return;
      }
      // El scope de clases lo lee el `ask` de la cookie compartida (que la propia
      // Biblioteca escribe), así que aquí solo abrimos y lanzamos la pregunta.
      const pregunta = detail.pregunta as string | undefined;
      // #49 (Lara) — Una conversación concreta que la página ya preparó (la del informe del
      // Revisor, con el informe y la escritura adjuntos): se abre con su historial y, si
      // trae pregunta, se lanza en ella.
      const destino = typeof detail.conversacionId === "string" ? detail.conversacionId : null;
      if (destino) {
        void loadConversation(destino).then(() => {
          if (pregunta) void ask(pregunta, destino);
        });
        return;
      }
      // #34 — La barra principal de Consultor también adjunta: los ficheros llegan
      // en el evento, se cuelgan de la conversación y, si hay pregunta, se lanza
      // DESPUÉS, para que el primer turno ya los vea.
      const files = Array.isArray(detail.files) ? (detail.files as File[]) : [];
      if (files.length > 0) {
        void attachDocs(files).then((cid) => {
          if (pregunta) void ask(pregunta, cid);
        });
        return;
      }
      if (pregunta) void ask(pregunta);
    };
    window.addEventListener("mycolegal:open-mycobot", handler);
    return () => window.removeEventListener("mycolegal:open-mycobot", handler);
  }, [ask, attachDocs, loadConversation, openHistory, setOpenPersisted]);

  // Auto-scroll al final del hilo.
  useEffect(() => {
    if (view === "chat") threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading, view]);
  // Mientras crece el borrador, se acompaña SOLO si el usuario está al final: si ha subido a
  // leer algo, no se le arrastra.
  useEffect(() => {
    const el = threadRef.current;
    if (view !== "chat" || !el) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 120) el.scrollTop = el.scrollHeight;
  }, [borrador, stepsLive, view]);

  // #563(a) — auto-grow del textarea: crece con el contenido hasta MAX_INPUT_PX y a
  // partir de ahí hace scroll interno. Se recalcula en cada cambio de `input` (incl.
  // el reset a "" tras enviar, que lo devuelve a la altura mínima).
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_INPUT_PX)}px`;
  }, [input, open, expanded]);

  if (!available) return null;

  const citationHref = (c: { resolucionId: string }) =>
    consultorUrl !== undefined
      ? `${consultorUrl.replace(/\/$/, "")}/resoluciones/${c.resolucionId}`
      : undefined;

  // El rail se monta DENTRO de Consultor con `consultorUrl=""` (enlaces relativos).
  // En ese caso, seleccionar una cita abre la SECCIÓN de Resoluciones (`/resoluciones/[id]`)
  // en lugar del visor in-rail; en las demás apps no existe esa sección local, así que
  // se mantiene el visor in-rail (con su enlace "abrir ficha completa" a Consultor).
  const inConsultor = consultorUrl === "";

  // Salto a una fuente citada, unificado para la lista de Fuentes y las marcas
  // `[n]` inline: en Consultor navega a la sección de Resoluciones (preservando el
  // hilo); en otras apps abre el visor in-rail.
  const goToCita = (citas: Cita[], index: number) => {
    if (index < 0 || index >= citas.length) return;
    if (inConsultor) {
      const fuentes = citas.map((x) => x.resolucionId).join(",");
      // Colapsa el rail para no tapar la ficha, pero deja marcado que al volver a
      // la Biblioteca hay que reabrirlo sobre la conversación (ver REOPEN_STORAGE_KEY).
      try {
        window.sessionStorage.setItem(REOPEN_STORAGE_KEY, "true");
      } catch {
        /* ignore */
      }
      setOpenPersisted(false);
      window.location.href = `/resoluciones/${citas[index].resolucionId}?fuentes=${encodeURIComponent(fuentes)}&fi=${index}`;
    } else {
      void openCita(citas, index);
    }
  };

  // Ejemplos clicables del welcome (rellenan + lanzan). Dependen de las
  // capacidades de la app/org: doctrina (corpus), ayuda (siempre) y datos del
  // despacho (solo apps agénticas, con su pregunta específica por slug).
  const welcomeChips: string[] = [];
  if (corpus?.hasDoctrina) welcomeChips.push(t("ui.mycobot.chipDoctrina"));
  welcomeChips.push(t("ui.mycobot.chipAyuda"));
  if (corpus?.hasDatos && appSlug === "notaria") welcomeChips.push(t("ui.mycobot.chipDatosNotaria"));
  else if (corpus?.hasDatos && appSlug === "legifirma") welcomeChips.push(t("ui.mycobot.chipDatosLegifirma"));
  // Cualquier otra app con tools (hoy: las que montan la Unidad de Red — archivo,
  // polizas, tributos, tramitación) recibe el ejemplo genérico de la Unidad.
  else if (corpus?.hasDatos) welcomeChips.push(t("ui.mycobot.chipDatosUnidad"));

  // ── /sources: clases de la Biblioteca que MycoBot considera ───────────────
  const claseLabel = (clase: string) => t(`ui.mycobot.clases.${clase}`) || clase;
  const clasesDisponibles = corpus?.clases ?? [];
  const isClaseSel = (clase: string) => clasesSel === null || clasesSel.includes(clase);
  const toggleClaseSel = (clase: string) => {
    const all = clasesDisponibles.map((c) => c.clase);
    const current = clasesSel === null ? all : clasesSel;
    const next = current.includes(clase) ? current.filter((c) => c !== clase) : [...current, clase];
    if (next.length === 0) return; // siempre al menos una clase considerada
    const value = next.length === all.length ? null : next; // todas → null (estado limpio)
    setClasesSel(value);
    writeClasesSel(value);
  };
  // Leyenda de cabecera: nº de clases consideradas y documentos que suman.
  const consideradas = clasesDisponibles.filter((c) => isClaseSel(c.clase));
  const nClasesConsideradas = consideradas.length;
  const nDocsConsiderados = consideradas.reduce((s, c) => s + c.count, 0);

  // F3.4 — gestor de skills reutilizable: tienda a pantalla completa (modo normal) y
  // pestaña de la columna izquierda (modo expandido). Crear/editar es un modal aparte.
  const skillsManagerEl = (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <input
          ref={skillImportRef}
          type="file"
          accept=".myc,application/json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importSkill(f);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => setSkillForm({ nombre: "", descripcion: "", instruccion: "" })}
          className="rounded-md bg-cyan-600 px-2 py-1 text-xs font-semibold text-white hover:bg-cyan-700"
        >
          {t("ui.mycobot.skillNew")}
        </button>
        <button
          type="button"
          onClick={() => skillImportRef.current?.click()}
          className="rounded-md border px-2 py-1 text-xs text-gray-600 hover:bg-gray-50"
        >
          {t("ui.mycobot.skillImport")}
        </button>
      </div>
      {skillImportError && (
        <p role="alert" className="rounded-md bg-red-50 px-2 py-1 text-xs text-red-700">
          {skillImportError}
        </p>
      )}
      {skills.length === 0 && <p className="text-xs text-gray-400">{t("ui.mycobot.skillsEmpty")}</p>}
      <ul className="space-y-2">
        {skills.map((s) => (
          <li key={s.id} className="rounded-lg border p-2.5">
            <p className="truncate text-sm font-medium text-gray-800">
              {s.nombre} {s.deFabrica && <span className="text-amber-500">★</span>}
            </p>
            {s.descripcion && <p className="mt-0.5 line-clamp-2 text-xs text-gray-500">{s.descripcion}</p>}
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setActiveSkillId(s.id);
                  setView("chat");
                }}
                className="rounded-md bg-cyan-600 px-2 py-1 text-xs font-semibold text-white hover:bg-cyan-700"
              >
                {t("ui.mycobot.skillUse")}
              </button>
              {/* `download`: sin él, fuera de Consultor el navegador abría el JSON en vez
                  de bajar el .myc. El nombre bueno lo pone la cabecera Content-Disposition
                  (que el proxy reenvía); este es el de reserva, con el mismo saneado. */}
              <a
                href={`${baseUrl}/skills/${s.id}/export`}
                download={nombreFicheroMyc(s.nombre)}
                className="rounded-md border px-2 py-1 text-xs text-gray-600 hover:bg-gray-50"
              >
                {t("ui.mycobot.skillExport")}
              </a>
              {s.editable && (
                <button
                  type="button"
                  onClick={() => void openSkillEditor(s.id, "edit")}
                  className="rounded-md border px-2 py-1 text-xs text-gray-600 hover:bg-gray-50"
                >
                  {t("ui.mycobot.skillEdit")}
                </button>
              )}
              <button
                type="button"
                onClick={() => void openSkillEditor(s.id, "duplicate")}
                className="rounded-md border px-2 py-1 text-xs text-gray-600 hover:bg-gray-50"
              >
                {t("ui.mycobot.skillDuplicate")}
              </button>
              {s.editable && (
                <button
                  type="button"
                  onClick={() => void deleteSkill(s.id, s.nombre)}
                  className="rounded-md border border-red-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50"
                >
                  {t("ui.mycobot.skillDelete")}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );

  const skillFormModal = skillForm ? (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/40 p-4"
      onClick={() => setSkillForm(null)}
    >
      <div className="w-full max-w-lg rounded-lg bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <p className="mb-2 text-sm font-semibold text-gray-700">
          {skillForm.id ? t("ui.mycobot.skillFormEdit") : t("ui.mycobot.skillFormNew")}
        </p>
        <input
          value={skillForm.nombre}
          onChange={(e) => setSkillForm((f) => (f ? { ...f, nombre: e.target.value } : f))}
          placeholder={t("ui.mycobot.skillNombre")}
          className="mb-2 w-full rounded-md border px-2 py-1.5 text-sm outline-none"
        />
        <input
          value={skillForm.descripcion}
          onChange={(e) => setSkillForm((f) => (f ? { ...f, descripcion: e.target.value } : f))}
          placeholder={t("ui.mycobot.skillDescripcion")}
          className="mb-2 w-full rounded-md border px-2 py-1.5 text-sm outline-none"
        />
        <textarea
          value={skillForm.instruccion}
          onChange={(e) => setSkillForm((f) => (f ? { ...f, instruccion: e.target.value } : f))}
          placeholder={t("ui.mycobot.skillInstruccion")}
          rows={12}
          className="mb-2 w-full resize-none rounded-md border px-2 py-1.5 text-sm outline-none"
        />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setSkillForm(null)}
            className="rounded-md border px-3 py-1.5 text-xs text-gray-600 hover:bg-gray-100"
          >
            {t("ui.mycobot.skillCancel")}
          </button>
          <button
            type="button"
            onClick={() => void saveSkill()}
            disabled={!skillForm.nombre.trim() || skillForm.instruccion.trim().length < 10}
            className="rounded-md bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-700 disabled:opacity-40"
          >
            {t("ui.mycobot.skillSave")}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <>
      {/* Handle colapsado: borde derecho, vertical */}
      {!open && (
        <>
          {/* #1 — globo de onboarding para primer acceso, descartable.
              pointer-events-none en el contenedor: es un HINT, no debe interceptar
              los clicks de los elementos que quedan debajo (rompía interacciones
              reales y los e2e). El botón "Entendido" reactiva pointer-events. */}
          {showOnboard && (
            <div className="pointer-events-none fixed right-12 top-1/2 z-40 w-64 -translate-y-1/2 rounded-lg border border-cyan-200 bg-white p-3 shadow-xl print:hidden">
              <div
                className="absolute right-[-6px] top-1/2 h-3 w-3 -translate-y-1/2 rotate-45 border-r border-t border-cyan-200 bg-white"
                aria-hidden
              />
              <p className="text-sm font-semibold text-cyan-800">{t("ui.mycobot.onboardTitle")}</p>
              <p className="mt-1 text-[12px] leading-relaxed text-gray-600">{t("ui.mycobot.onboardBody")}</p>
              <div className="mt-2 flex justify-end">
                <button
                  type="button"
                  onClick={dismissOnboard}
                  className="pointer-events-auto rounded px-2 py-1 text-[12px] font-medium text-gray-500 hover:bg-gray-100"
                >
                  {t("ui.mycobot.onboardDismiss")}
                </button>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              dismissOnboard();
              setOpenPersisted(true);
            }}
            aria-label={t("ui.mycobot.railAria")}
            title={t("ui.mycobot.title")}
            className="fixed right-0 top-1/2 z-40 flex -translate-y-1/2 items-center gap-1 rounded-l-lg bg-cyan-600 py-3 pl-2 pr-1.5 text-white shadow-lg transition-colors hover:bg-cyan-700 print:hidden"
          >
            <Sparkles className="h-4 w-4" />
          </button>
        </>
      )}

      {/* Panel abierto: rail lateral derecho (o expandido a pantalla completa), no modal */}
      {open && (
        <aside
          className={cn(
            "fixed top-0 z-[70] flex h-full flex-col border-l bg-white shadow-2xl transition-[left,max-width] duration-200 print:hidden",
            expanded
              ? cn(
                  // Expandido: ocupa todo salvo el sidebar izquierdo (que respeta su
                  // ancho según esté desplegado (220px) o compacto (64px)).
                  "left-0 right-0 w-auto max-w-none",
                  collapsed ? "lg:left-[64px]" : "lg:left-[220px]",
                )
              : "right-0 w-full max-w-[380px]",
          )}
        >
          <header className="flex items-center gap-2 border-b bg-cyan-600 px-4 py-3 text-white">
            <Sparkles className="h-4 w-4 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight">{t("ui.mycobot.title")}</p>
              <p className="text-[11px] leading-tight text-cyan-100">{t("ui.mycobot.subtitle")}</p>
            </div>
            {/* #563(b) — expandir / contraer el panel del chat. */}
            <button
              type="button"
              onClick={toggleExpanded}
              aria-label={expanded ? t("ui.mycobot.minimize") : t("ui.mycobot.expand")}
              title={expanded ? t("ui.mycobot.minimize") : t("ui.mycobot.expand")}
              className="hidden rounded p-1 hover:bg-white/10 lg:block"
            >
              {expanded ? <Minimize2 className="h-[18px] w-[18px]" /> : <Maximize2 className="h-[18px] w-[18px]" />}
            </button>
            {/* #902 — estos dos iconos estaban ocultos en modo ampliado porque
                la columna izquierda ya lista las conversaciones. Redundante es
                mejor que ausente: quedarse sin ninguna vía a mitad de una demo
                es lo que reportó Esther. En ampliado gobiernan la pestaña de esa
                columna; en el rail, la vista del panel. */}
            <button
              type="button"
              onClick={() => {
                if (expanded) {
                  setLeftTab("conversaciones");
                  setView("chat");
                  void loadConversaciones();
                } else if (view === "history") {
                  setView("chat");
                } else {
                  void openHistory();
                }
              }}
              aria-label={t("ui.mycobot.history")}
              title={t("ui.mycobot.history")}
              className={`rounded p-1 hover:bg-white/10 ${
                (expanded ? leftTab === "conversaciones" : view === "history") ? "bg-white/15" : ""
              }`}
            >
              <History className="h-[18px] w-[18px]" />
            </button>
            {skillsDisponibles && (
            <button
              type="button"
              onClick={() => {
                if (expanded) {
                  setLeftTab((v) => (v === "skills" ? "conversaciones" : "skills"));
                  setView("chat");
                } else {
                  setView((v) => (v === "skills" ? "chat" : "skills"));
                }
              }}
              aria-label={t("ui.mycobot.skills")}
              title={t("ui.mycobot.skills")}
              className={`rounded p-1 hover:bg-white/10 ${
                (expanded ? leftTab === "skills" : view === "skills") ? "bg-white/15" : ""
              }`}
            >
              <ScrollText className="h-[18px] w-[18px]" />
            </button>
            )}
            {messages.some((m) => m.role !== "user" && m.text.trim()) && (
              <button
                type="button"
                onClick={printConversation}
                data-testid="mycobot-imprimir-conversacion"
                aria-label={t("ui.mycobot.printConversation")}
                title={t("ui.mycobot.printConversation")}
                className="rounded p-1 hover:bg-white/10"
              >
                <Printer className="h-[18px] w-[18px]" />
              </button>
            )}
            <button
              type="button"
              onClick={newConversation}
              aria-label={t("ui.mycobot.newConversation")}
              title={t("ui.mycobot.newConversation")}
              className="rounded p-1 hover:bg-white/10"
            >
              <PlusCircle className="h-[18px] w-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => setOpenPersisted(false)}
              aria-label={t("ui.mycobot.collapse")}
              className="rounded p-1 hover:bg-white/10"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </header>

          {/* Cuerpo: en modo expandido, columna izquierda con la lista de
              conversaciones + columna derecha (saldo, fuentes y chat/visor). En modo
              normal solo existe la columna derecha, a todo el ancho del rail. */}
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {expanded && (
              /* #902 — Esther: "no hay icono en el grande para ver las
                 conversaciones anteriores. Y si no se ven, no puedo enseñar nada
                 si se queda pillado". Esta columna era `hidden md:flex`, o sea
                 que desaparecía por debajo de 768 px de ancho CSS — y en una
                 exposición se hace zoom al navegador para que el público lea,
                 que reduce el ancho CSS igual que una ventana pequeña. Con el
                 icono de historial oculto en modo ampliado (era "redundante"),
                 se quedaba sin ninguna vía. Si el panel ocupa la pantalla, hay
                 sitio para la columna: se estrecha, no se va. */
              <div className="flex w-52 shrink-0 flex-col border-r bg-gray-50/70 md:w-64">
                <div className="flex shrink-0 items-center gap-1 border-b px-2 py-1.5">
                  <button
                    type="button"
                    onClick={() => setLeftTab("conversaciones")}
                    className={`flex-1 rounded px-2 py-1 text-xs font-semibold ${leftTab === "conversaciones" ? "bg-gray-200 text-gray-700" : "text-gray-400 hover:bg-gray-100"}`}
                  >
                    {t("ui.mycobot.conversations")}
                  </button>
                  {skillsDisponibles && (
                    <button
                      type="button"
                      onClick={() => setLeftTab("skills")}
                      className={`flex-1 rounded px-2 py-1 text-xs font-semibold ${leftTab === "skills" ? "bg-gray-200 text-gray-700" : "text-gray-400 hover:bg-gray-100"}`}
                    >
                      {t("ui.mycobot.skills")}
                    </button>
                  )}
                  {leftTab === "conversaciones" && (
                    <button
                      type="button"
                      onClick={newConversation}
                      aria-label={t("ui.mycobot.newConversation")}
                      title={t("ui.mycobot.newConversation")}
                      className="rounded p-1 text-gray-400 hover:bg-gray-200 hover:text-gray-600"
                    >
                      <PlusCircle className="h-4 w-4" />
                    </button>
                  )}
                </div>
                {leftTab === "skills" && skillsDisponibles && (
                  <div className="min-h-0 flex-1 overflow-y-auto p-2">{skillsManagerEl}</div>
                )}
                <div className={`min-h-0 flex-1 overflow-y-auto p-2 ${leftTab === "skills" && skillsDisponibles ? "hidden" : ""}`}>
                  {historyLoading && (
                    <div className="flex items-center gap-2 px-1 py-6 text-sm text-gray-500">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {t("ui.mycobot.thinking")}
                    </div>
                  )}
                  {!historyLoading && conversaciones && conversaciones.length === 0 && (
                    <p className="px-1 py-6 text-center text-xs text-gray-500">{t("ui.mycobot.noHistory")}</p>
                  )}
                  {!historyLoading && conversaciones && conversaciones.length > 0 && (
                    <ul className="space-y-1">
                      {conversaciones.map((c) => filaConversacion(c, true))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">

          {/* Saldo del monedero de créditos de IA. Solo si la org tiene doctrina
              (Consultor): es lo que consume créditos. Sin doctrina, MycoBot solo
              da ayuda de producto (gratis) → no tiene sentido mostrar saldo. */}
          {wallet && corpus?.hasDoctrina && (
            <div
              className={`border-b px-4 py-1.5 text-xs font-medium ${
                wallet.blocked ? "bg-red-50 text-red-700" : "bg-cyan-50 text-cyan-800"
              }`}
            >
              <div className="flex items-center gap-1.5">
                <Coins className="h-3.5 w-3.5" />
                <span>{t("ui.billing.creditsBalance", { n: String(wallet.total) })}</span>
              </div>
              {/* Progreso hacia el próximo crédito: el chat se factura por tokens y
                  gasta 1 crédito cada ~decenas de mensajes. Esta barra hace visible
                  ese consumo acumulado (0→100%) para que no parezca "gratis" ni
                  sorprenda el cargo. Solo si hay algo acumulado y no está bloqueado. */}
              {!wallet.blocked && wallet.nextCreditProgress > 0 && (
                <div className="mt-1 flex items-center gap-1.5">
                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-cyan-100">
                    <div
                      className="h-full rounded-full bg-cyan-500 transition-all"
                      style={{ width: `${Math.round(wallet.nextCreditProgress * 100)}%` }}
                    />
                  </div>
                  <span className="shrink-0 text-[10px] font-normal text-cyan-700">
                    {t("ui.billing.nextCreditProgress", {
                      pct: String(Math.round(wallet.nextCreditProgress * 100)),
                    })}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Clases de la Biblioteca que MycoBot está considerando (solo si la org
              tiene Consultor). Toda la leyenda —y el icono de la derecha— abren el
              modal /sources para editar la selección. */}
          {corpus?.hasDoctrina && (
            <button
              type="button"
              onClick={() => {
                setClasesSel(readClasesSel());
                setSourcesOpen(true);
              }}
              title={t("ui.mycobot.sourcesOpen")}
              className="flex w-full items-center gap-1.5 border-b bg-cyan-50 px-4 py-1.5 text-[11px] text-cyan-800 hover:bg-cyan-100"
            >
              <Scale className="h-3.5 w-3.5 shrink-0 text-cyan-600" />
              <span className="flex-1 text-left">
                {t("ui.mycobot.sourcesBadge", {
                  clases: String(nClasesConsideradas),
                  docs: nDocsConsiderados.toLocaleString(),
                })}
                {temasSel?.length ? (
                  <span className="font-semibold">
                    {" · "}
                    {t("ui.mycobot.temasBadge", {
                      temas: temasSel.map((x) => t(`ui.mycobot.temas.${x}`) || x).join(", "),
                    })}
                  </span>
                ) : null}
              </span>
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-cyan-600" />
            </button>
          )}

          {/* ── Historial de conversaciones ─────────────────────────── */}
          {view === "history" && (
            <div className="flex-1 overflow-y-auto p-3">
              {historyLoading && (
                <div className="flex items-center gap-2 px-1 py-6 text-sm text-gray-500">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t("ui.mycobot.thinking")}
                </div>
              )}
              {!historyLoading && conversaciones && conversaciones.length === 0 && (
                <p className="px-1 py-6 text-center text-sm text-gray-500">{t("ui.mycobot.noHistory")}</p>
              )}
              {!historyLoading && conversaciones && conversaciones.length > 0 && (
                <ul className="space-y-1">
                  {conversaciones.map((c) => filaConversacion(c, false))}
                </ul>
              )}
            </div>
          )}

          {/* ── Visor de resolución in-rail ─────────────────────────── */}
          {view === "resolucion" && viewer && (
            <>
              <div className="flex items-center gap-1 border-b bg-gray-50 px-2 py-1.5">
                <button
                  type="button"
                  onClick={() => setView("chat")}
                  className="flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-cyan-700 hover:bg-gray-200"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  {t("ui.mycobot.backToChat")}
                </button>
                <div className="ml-auto flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => navCita(-1)}
                    disabled={viewer.index === 0}
                    aria-label={t("ui.mycobot.prevCita")}
                    className="rounded p-1 hover:bg-gray-200 disabled:opacity-30"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="text-[11px] tabular-nums text-gray-500">
                    {viewer.index + 1}/{viewer.citas.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => navCita(1)}
                    disabled={viewer.index >= viewer.citas.length - 1}
                    aria-label={t("ui.mycobot.nextCita")}
                    className="rounded p-1 hover:bg-gray-200 disabled:opacity-30"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-4">
                {viewer.loading && (
                  <div className="flex items-center gap-2 px-1 py-6 text-sm text-gray-500">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t("ui.mycobot.thinking")}
                  </div>
                )}
                {!viewer.loading && viewer.error && (
                  <p className="px-1 py-6 text-center text-sm text-red-600">{t("ui.mycobot.error")}</p>
                )}
                {!viewer.loading && !viewer.error && viewer.detalle && (
                  <article className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      {viewer.detalle.referenciaBoe && (
                        <span className="rounded bg-cyan-100 px-1.5 py-0.5 font-mono text-cyan-800">
                          {viewer.detalle.referenciaBoe}
                        </span>
                      )}
                      {(viewer.detalle.claseRaw || viewer.detalle.clase) && (
                        <span className="rounded bg-gray-100 px-1.5 py-0.5 text-gray-600">
                          {viewer.detalle.claseRaw || viewer.detalle.clase}
                        </span>
                      )}
                      {viewer.detalle.fecha && (
                        <span className="text-gray-500">{new Date(viewer.detalle.fecha).toLocaleDateString()}</span>
                      )}
                    </div>
                    {(viewer.detalle.cabecera || viewer.detalle.titulo) && (
                      <h2 className="text-sm font-semibold leading-snug text-gray-900">
                        {viewer.detalle.cabecera || viewer.detalle.titulo}
                      </h2>
                    )}
                    {viewer.detalle.resumen && (
                      <div
                        className="prose prose-sm max-w-none text-[13px] leading-relaxed text-gray-700 prose-p:my-1.5 prose-li:my-0"
                        dangerouslySetInnerHTML={{ __html: renderMarkdown(viewer.detalle.resumen) }}
                      />
                    )}
                    {viewer.detalle.body && (
                      <p className="whitespace-pre-wrap border-t pt-3 text-[13px] leading-relaxed text-gray-600">
                        {viewer.detalle.body}
                      </p>
                    )}
                    {citationHref({ resolucionId: viewer.detalle.id }) && (
                      <a
                        href={citationHref({ resolucionId: viewer.detalle.id })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[12px] font-medium text-cyan-700 hover:underline"
                      >
                        {t("ui.mycobot.openFull")}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </article>
                )}
              </div>
            </>
          )}

          {/* ── Tienda de skills (modo normal; en expandido va en la columna izquierda) ── */}
          {view === "skills" && !expanded && skillsDisponibles && (
            <div className="flex-1 overflow-y-auto p-4">
              <p className="mb-3 text-sm font-semibold text-gray-700">{t("ui.mycobot.skillsTitle")}</p>
              {skillsManagerEl}
            </div>
          )}

          {/* ── Conversación (chat) ─────────────────────────────────── */}
          {view === "chat" && (
            <>
              <div ref={threadRef} className="flex-1 space-y-3 overflow-y-auto p-4">
                {messages.length === 0 && (
                  <div className="px-1 py-4 text-sm text-gray-600">
                    <p className="font-semibold text-gray-800">{t("ui.mycobot.welcomeTitle")}</p>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-gray-500">
                      {t("ui.mycobot.welcomeIntro")}
                    </p>
                    <ul className="mt-2.5 space-y-1.5 text-[13px] text-gray-700">
                      {corpus?.hasDoctrina && (
                        <li className="flex items-start gap-1.5">
                          <Scale className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-600" />
                          <span>{t("ui.mycobot.capDoctrina", { count: corpus.total.toLocaleString() })}</span>
                        </li>
                      )}
                      <li className="flex items-start gap-1.5">
                        <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-600" />
                        <span>{t("ui.mycobot.capAyuda")}</span>
                      </li>
                      {corpus?.hasDatos && (
                        <li className="flex items-start gap-1.5">
                          <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-600" />
                          <span>{t("ui.mycobot.capDatos")}</span>
                        </li>
                      )}
                    </ul>
                    {welcomeChips.length > 0 && (
                      <>
                        <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                          {t("ui.mycobot.welcomeTry")}
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {welcomeChips.map((chip, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => void ask(chip)}
                              className="rounded-full border border-cyan-200 bg-cyan-50 px-2.5 py-1 text-left text-[12px] text-cyan-800 hover:bg-cyan-100"
                            >
                              {chip}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                    <p className="mt-3 text-[11px] text-gray-400">{t("ui.mycobot.helpHint")}</p>
                  </div>
                )}
                {messages.map((m, i) => (
                  <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
                    <div
                      className={
                        m.role === "user"
                          ? "max-w-[85%] rounded-lg bg-cyan-600 px-3 py-2 text-sm text-white"
                          : `max-w-[92%] rounded-lg px-3 py-2 text-sm ${m.error ? "bg-red-50 text-red-700" : "bg-gray-100 text-gray-800"}`
                      }
                    >
                      {m.role === "bot" && !m.error && m.skill && m.skill !== "fuera" && (
                        <span className="mb-1 inline-block rounded bg-gray-200 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-gray-500">
                          {t(`ui.mycobot.skill_${m.skill}`)}
                        </span>
                      )}
                      {m.role === "bot" && !m.error ? (
                        // Respuesta del bot: Markdown. Si está fuera de ámbito (skill="fuera"),
                        // se muestra el mensaje i18n fijo en vez del texto del backend. Las
                        // marcas [n] se convierten en anclas clicables (delegación de click).
                        <div
                          className="leading-relaxed [&_a]:text-cyan-700 [&_a]:underline [&_.cita-ref]:cursor-pointer [&_.cita-ref]:font-mono [&_.cita-ref]:font-semibold [&_.cita-ref]:no-underline [&_code]:rounded [&_code]:bg-gray-200 [&_code]:px-1 [&_h1]:text-sm [&_h1]:font-bold [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:mt-0.5 [&_ol]:my-1 [&_ol]:list-decimal [&_ol]:pl-4 [&_p]:mb-2 [&_p:last-child]:mb-0 [&_strong]:font-semibold [&_ul]:my-1 [&_ul]:list-disc [&_ul]:pl-4"
                          onClick={(e) => {
                            const el = (e.target as HTMLElement).closest("a.cita-ref");
                            if (!el) return;
                            e.preventDefault();
                            const idx = Number(el.getAttribute("data-cita"));
                            if (!Number.isInteger(idx)) return;
                            if (m.citas && m.citas.length > 0) {
                              goToCita(m.citas, idx);
                              return;
                            }
                            // #694 — Respuesta del carril de AYUDA: las marcas [n]
                            // apuntan al Manual, no al corpus. Antes no se
                            // enlazaban en absoluto —`linkifyCitas` recibía la
                            // longitud de `citas`, que en ayuda va vacía— y el
                            // notario se topaba con un "[1]" que no llevaba a
                            // ningún sitio: "no es posible clicar para que envíe
                            // a sitio alguno. Deduzco que es el Manual".
                            const ay = m.citasAyuda?.[idx];
                            if (ay?.href && (!appSlug || ay.appSlug === appSlug)) {
                              window.location.href = ay.href;
                            }
                          }}
                          dangerouslySetInnerHTML={{
                            __html: linkifyCitas(
                              renderMarkdown(m.skill === "fuera" ? t("ui.mycobot.outOfScope") : m.text),
                              // #694 — La ayuda y el corpus numeran por separado y
                              // nunca conviven en la misma respuesta (la skill
                              // "ayuda" no trae citas de doctrina), así que basta
                              // con enlazar contra la lista que venga llena.
                              //
                              // Se pasa la longitud COMPLETA, no la de las que
                              // tienen destino. El [n] del texto es el índice en
                              // esa lista: contar solo las enlazables desplazaría
                              // los índices y el [3] acabaría abriendo el
                              // documento del [1]. Las que no tienen destino —
                              // fichas de la base de conocimiento, que no tienen
                              // vista navegable— se marcan igual y no hacen nada
                              // al pulsarlas; siguen listadas abajo con su título.
                              (m.citas?.length ?? 0) > 0
                                ? m.citas!.length
                                : m.citasAyuda?.length ?? 0,
                              // #3 — título de cada fuente para el tooltip del [n].
                              (m.citas?.length ?? 0) > 0
                                ? m.citas!.map((c) => c.titulo || c.referenciaBoe || null)
                                : (m.citasAyuda ?? []).map((c) => c.title ?? null),
                            ),
                          }}
                        />
                      ) : (
                        <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>
                      )}
                      {/* #720 — Salida del callejón: cuando el saldo se agota, el
                          mensaje decía "compra un pack" y no había dónde. Solo
                          aparece si el servidor marcó la respuesta como comprable
                          por este usuario; al resto el propio texto ya les dice
                          que avisen a quien administra la cuenta. */}
                      {m.sinCreditos && <SinCreditos message="" />}
                      {/* #1166 — la respuesta se cortó por su longitud: se dice, y en la última
                          respuesta se ofrece seguir exactamente donde se quedó. */}
                      {m.role === "bot" && !m.error && m.trace?.respuestaCortada && (
                        <div
                          className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-[12px] text-amber-800"
                          data-respuesta-cortada={m.trace.respuestaCortada.motivo}
                        >
                          <p>
                            {t(
                              m.trace.respuestaCortada.motivo === "TIEMPO"
                                ? "ui.mycobot.respuestaCortadaTiempo"
                                : "ui.mycobot.respuestaCortada",
                            )}
                          </p>
                          {i === messages.length - 1 && (
                            <button
                              type="button"
                              disabled={loading}
                              onClick={() => void ask(t("ui.mycobot.continuarPregunta"), null, { continuar: true })}
                              className="mt-1.5 rounded border border-amber-300 bg-white px-2 py-0.5 text-[12px] font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                              data-continuar
                            >
                              {t("ui.mycobot.continuar")}
                            </button>
                          )}
                        </div>
                      )}
                      {m.role === "bot" && m.modeloReserva && (
                        <p className="mt-1.5 text-[11px] text-amber-700" data-modelo-reserva>{t("ui.mycobot.modeloReserva")}</p>
                      )}
                      {m.role === "bot" && !m.error && m.skill !== "fuera" && m.text && (
                        <div className="mt-1.5 flex items-center justify-end gap-2">
                          {/* Identificación de la salida (punto ámbar; píldora al pasar) y
                              «reportar esta respuesta» (art. 27 del Código: comunicar
                              resultados erróneos o sesgados). Ambos discretos a propósito. */}
                          <AiBadge trace={m.trace} mode="hover" />
                          <button
                            type="button"
                            onClick={() => reportAnswer(m)}
                            className="flex items-center gap-1 text-[11px] text-gray-400 hover:text-gray-600"
                            title={t("ui.mycobot.report")}
                            aria-label={t("ui.mycobot.report")}
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
                              <line x1="4" y1="22" x2="4" y2="15" />
                            </svg>
                          </button>
                          {voz && (
                            <BotonEscuchar
                              texto={m.text}
                              idioma={m.idioma}
                              url={ttsUrl}
                              contexto="mycobot"
                              onAviso={setAvisoDictado}
                              className="px-0 py-0 text-gray-400 hover:bg-transparent hover:text-gray-600"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => printAnswer(i, m)}
                            className="flex items-center gap-1 text-[11px] text-gray-400 hover:text-gray-600"
                            title={t("ui.mycobot.print")}
                            aria-label={t("ui.mycobot.print")}
                          >
                            <Printer className="h-3 w-3" aria-hidden />
                          </button>
                          <button
                            type="button"
                            onClick={() => copyAnswer(i, m.text, false, m.citas)}
                            className="flex items-center gap-1 text-[11px] text-gray-400 hover:text-gray-600"
                            title={t("ui.mycobot.copy")}
                            aria-label={t("ui.mycobot.copy")}
                          >
                            {copiedIdx === String(i) ? (
                              <>
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <polyline points="20 6 9 17 4 12" />
                                </svg>
                                {t("ui.mycobot.copied")}
                              </>
                            ) : (
                              <>
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                                </svg>
                                {t("ui.mycobot.copy")}
                              </>
                            )}
                          </button>
                          {/* #1057 — respuesta del programa de división horizontal: solo las
                              descripciones, sin la explicación ni las comprobaciones. */}
                          {extraerDescripcionesDH(m.text) && (
                            <button
                              type="button"
                              onClick={() => copyAnswer(i, m.text, true)}
                              className="flex items-center gap-1 text-[11px] text-gray-400 hover:text-gray-600"
                              title={t("ui.mycobot.copyDescriptions")}
                              aria-label={t("ui.mycobot.copyDescriptions")}
                            >
                              {copiedIdx === `${i}:dh` ? (
                                <>
                                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <polyline points="20 6 9 17 4 12" />
                                  </svg>
                                  {t("ui.mycobot.copied")}
                                </>
                              ) : (
                                <>
                                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                                  </svg>
                                  {t("ui.mycobot.copyDescriptions")}
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      )}
                      {m.role === "bot" && !m.error && m.steps && m.steps.length > 0 && (
                        <div className="mt-2">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenProcess((s) => {
                                const n = new Set(s);
                                if (n.has(i)) n.delete(i);
                                else n.add(i);
                                return n;
                              })
                            }
                            className="flex items-center gap-1 text-[11px] text-gray-400 hover:text-gray-600"
                          >
                            {openProcess.has(i) ? "▾ Ocultar proceso" : `▸ Ver proceso · ${m.steps.length} pasos`}
                          </button>
                          {openProcess.has(i) && (
                            <ol className="mt-1 space-y-1 border-l-2 border-gray-200 pl-2">
                              {m.steps.map((s, k) => (
                                <li key={k} className="text-[11px] leading-snug">
                                  <span className={s.error ? "text-red-500" : "text-gray-600"}>{s.label}</span>
                                  {s.hint && <span className="text-gray-400"> · {s.hint}</span>}
                                  {s.query && (
                                    <span className="block truncate italic text-gray-400">“{s.query}”</span>
                                  )}
                                </li>
                              ))}
                            </ol>
                          )}
                        </div>
                      )}
                      {/* Citas a elementos de catálogo de la app (esquemas y
                          párrafos de la Biblioteca, hoy). Mismo sitio y mismo
                          peso visual que las del Manual: son referencias, no
                          resultados. */}
                      {m.role === "bot" && m.citasCatalogo && m.citasCatalogo.length > 0 && (
                        <div className="mt-2 border-t border-gray-200 pt-2">
                          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                            {t("ui.mycobot.sourcesCatalogo")}
                          </p>
                          <ul className="space-y-1">
                            {m.citasCatalogo.map((c, j) => {
                              const inner = (
                                <span className="flex items-start gap-1.5">
                                  <Library className="mt-0.5 h-3 w-3 shrink-0 text-cyan-600" />
                                  <span className="min-w-0">
                                    <span className="block truncate text-[11px] text-gray-700">{c.titulo}</span>
                                    <span className="block text-[10px] uppercase tracking-wide text-gray-400">
                                      {c.tipo}
                                    </span>
                                  </span>
                                  {c.href && (
                                    <ChevronRight className="ml-auto mt-0.5 h-3 w-3 shrink-0 text-gray-400" />
                                  )}
                                </span>
                              );
                              const base = "block w-full rounded px-1 py-0.5 text-left";
                              return (
                                <li key={c.clave + j}>
                                  {c.href ? (
                                    <a href={c.href} className={`${base} hover:bg-gray-200`}>{inner}</a>
                                  ) : (
                                    <span className={`${base} text-gray-500`}>{inner}</span>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      )}

                      {m.role === "bot" && m.citasAyuda && m.citasAyuda.length > 0 && (
                        <div className="mt-2 border-t border-gray-200 pt-2">
                          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                            {t("ui.mycobot.sourcesManual")}
                          </p>
                          <ul className="space-y-1">
                            {m.citasAyuda.map((c, j) => {
                              const sameApp = !!appSlug && c.appSlug === appSlug;
                              const label = c.title || c.section;
                              const inner = (
                                <span className="flex items-start gap-1.5">
                                  <BookOpen className="mt-0.5 h-3 w-3 shrink-0 text-cyan-600" />
                                  <span className="min-w-0">
                                    <span className="block truncate text-[11px] text-gray-700">{label}</span>
                                    {!sameApp && (
                                      <span className="block text-[10px] uppercase tracking-wide text-gray-400">
                                        {c.appSlug}
                                      </span>
                                    )}
                                  </span>
                                  {sameApp && c.href && (
                                    <ChevronRight className="ml-auto mt-0.5 h-3 w-3 shrink-0 text-gray-400" />
                                  )}
                                </span>
                              );
                              const base = "block w-full rounded px-1 py-0.5 text-left";
                              return (
                                <li key={c.appSlug + c.section + j}>
                                  {sameApp && c.href ? (
                                    <a href={c.href} className={`${base} hover:bg-gray-200`}>
                                      {inner}
                                    </a>
                                  ) : (
                                    <span className={`${base} text-gray-500`}>{inner}</span>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      )}
                      {m.role === "bot" && m.citas && m.citas.length > 0 && (
                        <div className="mt-2 border-t border-gray-200 pt-2">
                          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                            {t("ui.mycobot.sources")}
                          </p>
                          <ul className="space-y-1">
                            {m.citas.map((c, j) => {
                              const label = c.referenciaBoe || `#${c.ordinal}`;
                              const cls = "block w-full rounded px-1 py-0.5 text-left hover:bg-gray-200";
                              // #548 — badge de la CLASE citada (icono + color + etiqueta corta).
                              const claseEst = claseEstilo(c.clase);
                              const ClaseIcon = claseEst.Icon;
                              const claseCorto = c.clase ? t(`ui.mycobot.clasesCorto.${c.clase}`) || c.clase : "";
                              const inner = (
                                <span className="flex items-start gap-1.5">
                                  <span className="min-w-0">
                                    <span className="flex flex-wrap items-center gap-1">
                                      {c.clase ? (
                                        <span
                                          className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[9px] leading-none ${claseEst.pastilla}`}
                                        >
                                          <ClaseIcon className="h-2.5 w-2.5 shrink-0" />
                                          {claseCorto}
                                        </span>
                                      ) : (
                                        <Scale className="h-3 w-3 shrink-0 text-cyan-600" />
                                      )}
                                      <span className="font-mono text-[11px] text-cyan-700">
                                        [{j + 1}] {label}
                                      </span>
                                      {/* #2 — fecha de la resolución citada, visible ANTES de pinchar
                                          (mismo formato que el visor de la ficha). */}
                                      {c.fecha && (
                                        <span className="text-[10px] tabular-nums text-gray-400">
                                          {new Date(c.fecha).toLocaleDateString()}
                                        </span>
                                      )}
                                    </span>
                                    {c.titulo && (
                                      <span className="block truncate text-[11px] text-gray-500">{c.titulo}</span>
                                    )}
                                  </span>
                                  <ChevronRight className="ml-auto mt-0.5 h-3 w-3 shrink-0 text-gray-400" />
                                </span>
                              );
                              return (
                                <li key={c.resolucionId + j}>
                                  {inConsultor ? (
                                    // Dentro de Consultor: navega a la sección de Resoluciones y
                                    // colapsa el rail (el hilo queda persistido en sessionStorage y
                                    // se rehidrata tras la recarga). `setOpenPersisted(false)` corre
                                    // síncrono antes de la navegación full-page.
                                    // #2 — pasamos la lista ORDENADA de fuentes citadas (`fuentes`)
                                    // y el índice de esta (`fi`) para que la ficha ofrezca navegación
                                    // «anterior/siguiente fuente» sin tener que volver a MycoBot.
                                    <a
                                      href={`/resoluciones/${c.resolucionId}?fuentes=${encodeURIComponent(
                                        m.citas!.map((x) => x.resolucionId).join(","),
                                      )}&fi=${j}`}
                                      className={cls}
                                      onClick={() => setOpenPersisted(false)}
                                    >
                                      {inner}
                                    </a>
                                  ) : (
                                    // En otras apps: visor de la resolución dentro del propio rail.
                                    <button
                                      type="button"
                                      onClick={() => void openCita(m.citas!, j)}
                                      className={cls}
                                    >
                                      {inner}
                                    </button>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                {/* #901 — la pregunta que se quedó sin respuesta al cambiar de
                    pantalla. Se dice lo que pasó y se deja reintentar; callarlo
                    es lo que la hacía parecer "pillada". */}
                {interrumpida && !loading && (
                  <div className="mx-1 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
                    <p>{t("ui.mycobot.interrumpida")}</p>
                    <button
                      type="button"
                      onClick={() => {
                        const q = interrumpida;
                        setInterrumpida(null);
                        void ask(q);
                      }}
                      className="mt-1.5 rounded bg-amber-600 px-2 py-1 font-medium text-white hover:bg-amber-700"
                    >
                      {t("ui.mycobot.interrumpidaReintentar")}
                    </button>
                  </div>
                )}
                {loading && (
                  <div className="px-1 text-sm text-gray-500">
                    {stepsLive.length > 1 && (
                      // Pasos ya dados: se quedan a la vista para saber por dónde va.
                      <ol className="mb-1 space-y-0.5">
                        {stepsLive.slice(0, -1).map((s, k) => (
                          <li key={k} className="flex items-start gap-2 text-[12px] leading-snug text-gray-400">
                            <Check className={`mt-0.5 h-3 w-3 shrink-0 ${s.error ? "text-red-400" : "text-emerald-500"}`} />
                            <span className="min-w-0">
                              {s.label}
                              {s.hint && <span> · {s.hint}</span>}
                            </span>
                          </li>
                        ))}
                      </ol>
                    )}
                    <div className="flex items-start gap-2">
                      <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" />
                      {stepLive ? (
                        // Línea viva: el paso en curso (se sustituye por el siguiente).
                        <span className="min-w-0">
                          <span className={stepLive.error ? "text-red-500" : ""}>{stepLive.label}</span>
                          {stepLive.hint && <span className="text-gray-400"> · {stepLive.hint}</span>}
                          {stepLive.query && (
                            <span className="block truncate text-[12px] italic text-gray-400">“{stepLive.query}”</span>
                          )}
                        </span>
                      ) : (
                        <span>{t("ui.mycobot.thinking")}</span>
                      )}
                    </div>
                    {streaming && borrador.doctrina && (
                      // Notas de trabajo del motor de doctrina: otra letra y otro color, porque no son la
                      // respuesta. Cuando MycoBot empieza a redactar se pliegan (no se borran): se ve que
                      // ese paso terminó y se pueden releer.
                      <details
                        open={!borrador.respuesta}
                        className="mt-2 rounded-md border border-dashed border-amber-300 bg-amber-50/60 p-2"
                      >
                        <summary className="cursor-pointer select-none text-[10px] font-semibold uppercase tracking-wide text-amber-700">
                          {t("ui.mycobot.notasDoctrina")}
                        </summary>
                        <div
                          className="mt-1 font-serif text-[13px] italic leading-relaxed text-slate-500 [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:mt-0.5 [&_ol]:my-1 [&_ol]:list-decimal [&_ol]:pl-4 [&_p]:mb-2 [&_p:last-child]:mb-0 [&_strong]:font-semibold [&_ul]:my-1 [&_ul]:list-disc [&_ul]:pl-4"
                          dangerouslySetInnerHTML={{ __html: renderMarkdown(borrador.doctrina) }}
                        />
                      </details>
                    )}
                    {streaming && borrador.respuesta && (
                      // La respuesta mientras se escribe: la letra de las respuestas, algo atenuada y con
                      // una raya a la izquierda. Sin enlaces de cita ni botones: las citas aún no están
                      // verificadas ni renumeradas; al terminar la sustituye la definitiva.
                      <div className="mt-2 border-l-2 border-cyan-300 pl-3">
                        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-cyan-700">
                          {t("ui.mycobot.borrador")}
                        </p>
                        <div
                          className="text-sm leading-relaxed text-gray-600 [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:mt-0.5 [&_ol]:my-1 [&_ol]:list-decimal [&_ol]:pl-4 [&_p]:mb-2 [&_p:last-child]:mb-0 [&_strong]:font-semibold [&_ul]:my-1 [&_ul]:list-disc [&_ul]:pl-4"
                          dangerouslySetInnerHTML={{ __html: renderMarkdown(borrador.respuesta) }}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void ask(input);
                }}
                className="border-t p-3"
              >
                {attachError && (
                  <p className="mb-2 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-800">{attachError}</p>
                )}
                {/* Una sola tarjeta: la pregunta manda y los ajustes (adjuntar, dictar, skill, nivel)
                    van dentro, en una línea con enviar. #769: en reposo la tarjeta va tintada para
                    que se vea dónde escribir; al enfocarla vuelve a blanco. */}
                <div className="rounded-xl border border-cyan-300 bg-cyan-50/70 transition-colors focus-within:border-cyan-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-cyan-100">
                  {attachedDocs && attachedDocs.docs.length > 0 && (
                    // #44 — el adjunto es de la CONVERSACIÓN: se queda a la vista en la tarjeta.
                    <div className="flex flex-wrap items-center gap-1.5 px-2.5 pt-2">
                      {attachedDocs.docs.map((d) => (
                        <span key={d.id} className="inline-flex max-w-full items-center gap-1.5 rounded-md border bg-white px-1.5 py-0.5 text-[11.5px] text-gray-700">
                          <Paperclip className="h-3 w-3 shrink-0 text-cyan-600" />
                          <span className="max-w-[180px] truncate" title={d.fileName}>{d.fileName}</span>
                          <button
                            type="button"
                            onClick={() => void removeDoc(d.id)}
                            aria-label={t("ui.mycobot.attachRemove")}
                            className="rounded p-0.5 text-gray-400 hover:text-gray-700"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                      {attachedDocs.docs.length > 1 && (
                        <button
                          type="button"
                          onClick={() => void removeAllDocs()}
                          className="rounded px-1 text-[11px] text-gray-500 underline hover:text-gray-800"
                        >
                          {t("ui.mycobot.attachRemoveAll")}
                        </button>
                      )}
                    </div>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.doc,.docx,.xlsx,.xls,image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? []);
                      if (files.length > 0) void attachDocs(files);
                      e.target.value = "";
                    }}
                  />
                  <textarea
                    ref={inputRef}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void ask(input);
                      }
                    }}
                    rows={1}
                    placeholder={t("ui.mycobot.placeholder")}
                    aria-label={t("ui.mycobot.placeholder")}
                    // #563(a) — `overflow-y-auto` + max-height: scroll interno al llegar al tope; la
                    // altura la fija el efecto de auto-grow (inputRef) según el contenido.
                    className="block max-h-[160px] min-h-[40px] w-full resize-none overflow-y-auto bg-transparent px-3 pb-1 pt-2.5 text-sm outline-none placeholder:text-gray-500"
                  />
                  <div className="flex items-center gap-0.5 px-1.5 pb-1.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={attaching || loading}
                      aria-label={t("ui.mycobot.attach")}
                      title={t("ui.mycobot.attach")}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-gray-500 outline-none hover:bg-gray-100 focus-visible:ring-2 focus-visible:ring-cyan-500 disabled:opacity-40"
                    >
                      {attaching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
                    </button>
                    {dictado && (
                      <BotonDictado
                        url={transcribeUrl}
                        contexto={appSlug ? `mycobot-${appSlug}` : "mycobot"}
                        disabled={loading}
                        onAviso={setAvisoDictado}
                        className="h-8 rounded-full border-transparent"
                        onTexto={(texto) => {
                          // Se AÑADE a lo que hubiera y NO se envía (D3): la persona revisa y envía.
                          setInput((prev) => (prev.trim() ? `${prev.trimEnd()} ${texto}` : texto));
                          requestAnimationFrame(() => {
                            const el = inputRef.current;
                            if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
                          });
                        }}
                      />
                    )}
                    {skillsDisponibles && skills.length > 0 && (() => {
                      const activa = skills.find((s) => s.id === activeSkillId);
                      return (
                        <FichaMenu
                          icono={<Sparkles className="h-3.5 w-3.5 shrink-0" />}
                          etiqueta={activa ? `${activa.nombre}${activa.deFabrica ? " ★" : ""}` : t("ui.mycobot.skillChip")}
                          tono={activa ? "activo" : "neutro"}
                          titulo={t("ui.mycobot.skillSelect")}
                          valor={activeSkillId ?? ""}
                          onElegir={(v) => setActiveSkillId(v || null)}
                          alQuitar={activa ? () => setActiveSkillId(null) : undefined}
                          quitarLabel={t("ui.mycobot.skillQuitar")}
                          opciones={[
                            { valor: "", etiqueta: t("ui.mycobot.skillNone") },
                            ...skills.map((s) => ({ valor: s.id, etiqueta: `${s.nombre}${s.deFabrica ? " ★" : ""}`, detalle: s.descripcion })),
                          ]}
                        />
                      );
                    })()}
                    <FichaMenu
                      icono={<Gauge className="h-3.5 w-3.5 shrink-0" />}
                      etiqueta={t(nivel === "profundo" ? "ui.mycobot.nivelProfundo" : nivel === "razonamiento" ? "ui.mycobot.nivelRazonamiento" : "ui.mycobot.nivelNormal")}
                      tono={nivel === "normal" ? "neutro" : "aviso"}
                      titulo={t("ui.mycobot.nivelTitulo")}
                      valor={nivel}
                      onElegir={(v) => cambiarNivel(v as NivelChat)}
                      disabled={loading}
                      dataAttr="data-nivel"
                      opciones={[
                        { valor: "normal", etiqueta: t("ui.mycobot.nivelNormal"), detalle: t("ui.mycobot.nivelDetalleNormal") },
                        { valor: "razonamiento", etiqueta: t("ui.mycobot.nivelRazonamiento"), detalle: t("ui.mycobot.nivelAvisoRazonamiento") },
                        { valor: "profundo", etiqueta: t("ui.mycobot.nivelProfundo"), detalle: t("ui.mycobot.nivelAvisoProfundo") },
                      ]}
                    />
                    <span className="flex-1" />
                    <button
                      type="submit"
                      disabled={loading || !input.trim()}
                      aria-label={t("ui.mycobot.send")}
                      title={t("ui.mycobot.send")}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-cyan-600 text-white outline-none hover:bg-cyan-700 focus-visible:ring-2 focus-visible:ring-cyan-500 focus-visible:ring-offset-1 disabled:opacity-40"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                {/* Línea pequeña: el dictado manda si tiene algo que decir; si no, el coste del nivel
                    y de los adjuntos (solo cuando aplican) y el aviso legal. */}
                {avisoDictado ? (
                  <p role="status" className="mt-1.5 text-center text-[10px] text-amber-700">{avisoDictado}</p>
                ) : (
                  <p className="mt-1.5 text-center text-[10px] leading-snug text-gray-400">
                    {nivel !== "normal" && (
                      <span className="text-amber-700">
                        {t(nivel === "profundo" ? "ui.mycobot.nivelAvisoProfundo" : "ui.mycobot.nivelAvisoRazonamiento")}{" "}
                      </span>
                    )}
                    {attachedDocs && attachedDocs.docs.length > 0 && (
                      // #34 — el texto viaja en CADA pregunta: tamaño y coste a la vista.
                      <span className="text-gray-500">
                        {t("ui.mycobot.attachEveryTurn")}{" "}
                        {t("ui.mycobot.attachSummary", {
                          tokens: attachedDocs.tokensEstimados.toLocaleString(),
                          pct: String(Math.min(100, Math.round((attachedDocs.totalChars / attachedDocs.maxChars) * 100))),
                        })}
                        {attachedDocs.creditosPorPregunta != null && (
                          <> · {t("ui.mycobot.attachCost", { creditos: attachedDocs.creditosPorPregunta.toLocaleString() })}</>
                        )}{" "}
                      </span>
                    )}
                    {t("ui.mycobot.disclaimer")}
                  </p>
                )}
              </form>
            </>
          )}
            </div>
          </div>
          {skillFormModal}
        </aside>
      )}

      {/* Modal de Fuentes del corpus (fuentes + clases, dos niveles). Es el mismo
          que abren el comando /sources y el badge de cabecera; la selección se
          guarda en las cookies compartidas mc_biblioteca_fuentes + mc_biblioteca_clases. */}
      <FuentesModal
        open={sourcesOpen}
        onClose={() => setSourcesOpen(false)}
        fuentesUrl={`${baseUrl}/fuentes`}
      />
    </>
  );
}
