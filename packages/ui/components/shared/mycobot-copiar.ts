import { renderMarkdown } from "./markdown";

/**
 * #1057 — Copiar respuestas de MycoBot para pegarlas en Word.
 *
 * Copiar el Markdown tal cual dejaba en Word los `**`, los `###` y las rayas: el notario
 * tenía que limpiarlos a mano en cada descripción. Ahora se copia en HTML (lo que pega
 * Word con formato) y en texto plano (lo que pega un editor de texto).
 */

/**
 * Cabecera con la que el programa de división horizontal (consultor,
 * `src/lib/skills/dh/descripciones.ts` › `CABECERA_DESCRIPCIONES_DH`) abre las
 * descripciones. La pone el PROGRAMA, no la IA, así que identifica la respuesta.
 * Si se cambia allí, hay que cambiarla aquí.
 */
export const CABECERA_DESCRIPCIONES_DH = "**Descripciones generadas por el programa de división horizontal de MycoBot**";

/**
 * Solo las descripciones de las entidades de una respuesta de la skill de división
 * horizontal: lo que va después del párrafo de cabecera del programa y antes de
 * «### COMPROBACIONES». `null` si la respuesta no las trae.
 */
export function extraerDescripcionesDH(texto: string): string | null {
  const i = texto.indexOf(CABECERA_DESCRIPCIONES_DH);
  if (i < 0) return null;
  // La cabecera es un párrafo: las descripciones empiezan tras la línea en blanco.
  const finCab = texto.indexOf("\n\n", i);
  if (finCab < 0) return null;
  let cuerpo = texto.slice(finCab + 2);
  const comp = cuerpo.search(/^#{1,6}\s*COMPROBACIONES\b/m);
  if (comp >= 0) cuerpo = cuerpo.slice(0, comp);
  // El separador que precede a las comprobaciones no es parte de las descripciones.
  cuerpo = cuerpo.replace(/(\n\s*(\*{3,}|-{3,}|_{3,})\s*)+\s*$/, "").trim();
  return cuerpo || null;
}

/** Markdown → texto plano legible (sin `**`, `#`, `>` de cita ni rayas). */
export function markdownATextoPlano(md: string): string {
  return md
    .split("\n")
    .filter((l) => !/^\s*(\*{3,}|-{3,}|_{3,})\s*$/.test(l))
    .map((l) => l.replace(/^\s*#{1,6}\s+/, "").replace(/^\s*>\s?/, ""))
    .join("\n")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Lo mínimo de una cita que hace falta para nombrarla al copiar. */
export interface CitaParaCopiar {
  titulo?: string | null;
  referenciaBoe?: string | null;
}

/**
 * #1182 — Copiar llevaba solo el texto: los `[1]`, `[2]` de la respuesta llegaban al Word sin
 * decir a qué resolución remitían, y el notario no podía enviar la respuesta así. Se añade
 * debajo la lista de fuentes con su número, la misma que sale al imprimir (título o, si no
 * lo hay, la referencia del BOE). Sin citas, el texto no cambia.
 */
export function anadirFuentes(texto: string, citas: CitaParaCopiar[] | undefined, titulo: string): string {
  const lineas = (citas ?? [])
    .map((c, n) => {
      const nombre = (c.titulo || c.referenciaBoe || "").trim();
      return nombre ? `- [${n + 1}] ${nombre}` : "";
    })
    .filter(Boolean);
  if (lineas.length === 0) return texto;
  return `${texto.trimEnd()}\n\n**${titulo}**\n\n${lineas.join("\n")}`;
}

/**
 * HTML que se copia: el mismo render que se usa al imprimir, con `meta charset` para que Word
 * no confunda las tildes.
 */
export function htmlParaCopiar(markdown: string): string {
  return `<meta charset="utf-8"><div>${renderMarkdown(markdown)}</div>`;
}

/**
 * #1167 — Copia SÍNCRONA por el evento `copy`, el mismo camino que Ctrl+C sobre una selección
 * (que es lo que le funcionó al notario al seleccionar a mano). Pone a la vez el HTML y el texto
 * plano, enteros, sin pasar por permisos ni por la API asíncrona. `false` si el navegador no lo
 * deja (sin `execCommand`, o no ha disparado el evento): entonces se prueba la API asíncrona.
 *
 * Tiene que llamarse dentro del clic y antes de cualquier `await`: fuera del gesto del usuario
 * el navegador no copia.
 */
export function copiarConEvento(html: string, textoPlano: string): boolean {
  if (typeof document === "undefined" || typeof document.execCommand !== "function") return false;
  let puesto = false;
  const alCopiar = (e: ClipboardEvent) => {
    if (!e.clipboardData) return;
    e.clipboardData.setData("text/html", html);
    e.clipboardData.setData("text/plain", textoPlano);
    e.preventDefault();
    puesto = true;
  };
  document.addEventListener("copy", alCopiar, true);
  try {
    return document.execCommand("copy") && puesto;
  } catch {
    return false;
  } finally {
    document.removeEventListener("copy", alCopiar, true);
  }
}

/**
 * Copia al portapapeles la respuesta ENTERA en HTML (Word la pega con formato) y en texto plano.
 * El texto llega completo, mida lo que mida: se copia del texto de la respuesta, no de lo que
 * se ve en pantalla.
 *
 * Orden (#1167): 1) evento `copy` síncrono (como Ctrl+C); 2) `ClipboardItem` con HTML y texto;
 * 3) solo texto. El paso 1 va primero porque es síncrono: la API asíncrona, si rechaza el HTML,
 * caía a `writeText` DESPUÉS de un `await`, y Safari ya no lo deja copiar fuera del gesto.
 * Lanza si el portapapeles no está disponible.
 */
export async function copiarHtmlYTexto(markdown: string, textoPlano: string): Promise<void> {
  const html = htmlParaCopiar(markdown);
  if (copiarConEvento(html, textoPlano)) return;
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([textoPlano], { type: "text/plain" }),
        }),
      ]);
      return;
    } catch {
      // Algunos navegadores rechazan el HTML: se cae al texto.
    }
  }
  await navigator.clipboard.writeText(textoPlano);
}
