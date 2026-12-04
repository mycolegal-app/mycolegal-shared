import { z } from 'zod';

/**
 * #670 — Colores de la agenda POR TIPO DE CITA, elegibles por la notaría.
 *
 * Hasta ahora el color decía de DÓNDE venía la cita (expediente, protocolo, otra
 * app, manual). La notaría no mira la agenda con esa pregunta: mira "qué tengo
 * hoy", y lo que quiere distinguir de un vistazo es una firma de una reunión, de
 * una consulta o de una hora apartada. Así que el color pasa a decir QUÉ es.
 *
 * Los valores por defecto son los que pidió la notaría:
 *   firma naranja, reunión rojo, consulta azul, otros gris.
 *
 * #795 — El bloqueo era verde (también a petición suya en #670), pero en la
 * agenda el verde se lee como "libre": "un bloqueo de horas debe salir en un
 * tono de prohibición (rojo o negro o similar)". Rojo ya es "reunión", así que
 * el bloqueo pasa a gris oscuro, y además se pinta RAYADO (ver agenda-view),
 * que es la marca de "no disponible" con cualquier color que elija la notaría.
 *
 * DOS COSAS QUE NO SON CONFIGURABLES, a propósito:
 *
 *  - `ocupado`: una cita privada de otro usuario. Va siempre en gris neutro y no
 *    se puede tocar. Es el color de "aquí no puedes mirar", y dejar que se
 *    pintara como una firma o una reunión ya diría algo de ella (#372).
 *  - La lista de categorías BASE. El tipo de cita del modelo sigue siendo un enum
 *    (CONSULTA, REUNION, FIRMA, OTRO) porque de él cuelgan la firma, los campos
 *    obligatorios y MycoBot.
 *
 * #1126 — Encima de esos cuatro, cada notaría puede crear TIPOS PROPIOS («Llamada»,
 * «Visita a domicilio»…) con nombre y color. Cada uno cuelga de un tipo base y se
 * comporta como él: una «Visita a domicilio» sobre FIRMA es una firma a todos los
 * efectos, solo que con su nombre y su color. La cita guarda el tipo base en `tipo`
 * y el propio en `tipoCitaId`.
 */

export const CATEGORIAS_COLOR = [
  'firma',
  'reunion',
  'consulta',
  'otros',
  'bloqueo',
] as const;

export type CategoriaColor = (typeof CATEGORIAS_COLOR)[number];

export const COLORES_AGENDA_DEFECTO: Record<CategoriaColor, string> = {
  firma: '#ea580c', // naranja
  reunion: '#dc2626', // rojo
  consulta: '#2563eb', // azul
  otros: '#64748b', // gris
  bloqueo: '#1f2937', // gris oscuro (#795: antes verde)
};

/**
 * #787/#795 — Fondo de un bloqueo en el calendario: el color de la paleta
 * rebajado a un ~20% de alfa. FullCalendar pinta los bloqueos como eventos de
 * fondo y les aplica `opacity: .3` al elemento ENTERO, texto incluido, y así el
 * motivo del bloqueo no se leía. Se anula esa opacidad (CSS en agenda-view) y
 * la translucidez se lleva al color, para que la etiqueta se pinte opaca.
 */
export function fondoBloqueo(hex: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? `${hex}33` : hex;
}

/** Gris neutro de las citas privadas ajenas. No configurable (ver arriba). */
export const COLOR_OCUPADO = '#94a3b8';

const hex = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Color inválido: se espera #rrggbb');

// `partial()`: la pantalla puede mandar solo lo que cambia, y el endpoint
// completa con los defectos.
export const coloresAgendaSchema = z
  .object({
    firma: hex,
    reunion: hex,
    consulta: hex,
    otros: hex,
    bloqueo: hex,
  })
  .partial();

export type ColoresAgenda = Record<CategoriaColor, string>;

/**
 * Categoría de color de un evento de la agenda.
 *
 * Una firma es una firma venga de donde venga: la firma prevista de un
 * expediente, un protocolo ya firmado y una cita manual de tipo FIRMA comparten
 * color, porque para quien mira la agenda son lo mismo. Antes cada una tenía el
 * suyo por venir de sitios distintos, que es una distinción nuestra, no suya.
 */
export function categoriaColor(ev: {
  kind: string;
  tipo?: string | null;
  meta?: Record<string, unknown> | null;
}): CategoriaColor | 'ocupado' {
  if (ev.kind === 'bloqueo') return 'bloqueo';
  if (ev.meta?.masked === true) return 'ocupado';
  if (ev.kind === 'expediente' || ev.kind === 'protocolo') return 'firma';
  switch (ev.tipo) {
    case 'FIRMA':
      return 'firma';
    case 'REUNION':
      return 'reunion';
    case 'CONSULTA':
      return 'consulta';
    default:
      return 'otros';
  }
}

// ───────────────────────── #1126 — tipos de cita propios ─────────────────────────

export const TIPOS_BASE = ['CONSULTA', 'REUNION', 'FIRMA', 'OTRO'] as const;
export type TipoBase = (typeof TIPOS_BASE)[number];

/** Tope de tipos propios por notaría: el desplegable de la cita tiene que seguir siendo legible. */
export const MAX_TIPOS_PROPIOS = 30;

export const tipoCitaPropioSchema = z.object({
  /** Lo genera el servidor al crearlo; la pantalla manda los existentes con su id. */
  id: z.string().regex(/^[a-z0-9]{6,32}$/).optional(),
  nombre: z.string().trim().min(1, 'El nombre es obligatorio').max(40, 'Nombre demasiado largo (máx. 40)'),
  color: hex,
  base: z.enum(TIPOS_BASE),
  /** Desactivado: no se ofrece al crear citas, pero las que ya lo llevan conservan nombre y color. */
  activo: z.boolean().default(true),
});

export const tiposCitaSchema = z.array(tipoCitaPropioSchema).max(MAX_TIPOS_PROPIOS, `Máximo ${MAX_TIPOS_PROPIOS} tipos`);

export type TipoCitaPropio = Required<z.infer<typeof tipoCitaPropioSchema>>;

/** Color final de un evento, dada la paleta de la notaría (y sus tipos propios). */
export function colorDeEvento(
  ev: { kind: string; tipo?: string | null; tipoCitaId?: string | null; meta?: Record<string, unknown> | null },
  colores: ColoresAgenda,
  tiposPropios: readonly Pick<TipoCitaPropio, 'id' | 'color'>[] = [],
): string {
  const cat = categoriaColor(ev);
  if (cat === 'ocupado') return COLOR_OCUPADO;
  // Un tipo propio borrado deja la cita con el color de su tipo base, no sin color.
  const propio = ev.kind === 'evento' && ev.tipoCitaId ? tiposPropios.find((t) => t.id === ev.tipoCitaId) : undefined;
  return propio?.color ?? colores[cat];
}
