import { describe, it, expect, vi, afterEach } from "vitest";
import {
  anadirFuentes,
  CABECERA_DESCRIPCIONES_DH,
  copiarConEvento,
  copiarHtmlYTexto,
  extraerDescripcionesDH,
  htmlParaCopiar,
  markdownATextoPlano,
} from "./mycobot-copiar";

const RESPUESTA_DH = [
  "He redactado 2 entidades. La suma de coeficientes da 100,00 %.",
  "---",
  `${CABECERA_DESCRIPCIONES_DH} a partir del Excel (2 entidades; …).`,
  "### ENTIDAD NÚMERO UNO.-",
  "VIVIENDA libre, situada en planta BAJA del edificio X.",
  "Tiene una superficie construida total de **ochenta metros cuadrados (80,00 m2)**.",
  "### ENTIDAD NÚMERO DOS.-",
  "> **[ALERTA: falta la planta]**",
  "TRASTERO señalado con el número uno.",
  "---",
  "### COMPROBACIONES\n- Entidades: 2.",
].join("\n\n");

describe("extraerDescripcionesDH (#1057)", () => {
  it("devuelve solo las entidades: sin la explicación, la cabecera ni las comprobaciones", () => {
    const d = extraerDescripcionesDH(RESPUESTA_DH)!;
    expect(d.startsWith("### ENTIDAD NÚMERO UNO.-")).toBe(true);
    expect(d.endsWith("TRASTERO señalado con el número uno.")).toBe(true);
    expect(d).not.toContain("COMPROBACIONES");
    expect(d).not.toContain("He redactado");
    expect(d).not.toContain("programa de división horizontal");
  });

  it("null en una respuesta que no es del programa", () => {
    expect(extraerDescripcionesDH("La ENTIDAD NÚMERO UNO es una vivienda.")).toBeNull();
  });
});

describe("markdownATextoPlano", () => {
  it("quita negritas, almohadillas, citas y rayas", () => {
    const t = markdownATextoPlano(extraerDescripcionesDH(RESPUESTA_DH)!);
    expect(t).toContain("ENTIDAD NÚMERO UNO.-\n\nVIVIENDA libre");
    expect(t).toContain("ochenta metros cuadrados (80,00 m2)");
    expect(t).toContain("[ALERTA: falta la planta]");
    expect(t).not.toMatch(/\*\*|^#|^>|^---/m);
  });
});

// #1167 (Micó, 17-dic-2026) — «Copiar» de una respuesta muy larga: tiene que ir ENTERA, en HTML y
// en texto. Caso INVENTADO con la forma del real: 30 entidades × 2 apartados (≈ 64.000 caracteres).
function respuestaLarga(): string {
  const ent = (n: number) =>
    `**ENTIDAD NÚMERO ${n}.-** VIVIENDA en planta PRIMERA, puerta UNO, del edificio sito en Villaficticia, calle de los ` +
    `Almendros, número siete. Tiene una superficie construida de ${60 + (n % 37)},00 m². LINDA: al frente, rellano; ` +
    `a la derecha, vuelo de la calle; a la izquierda, patio de luces; y al fondo, espacio libre. CUOTA: ${3 + (n % 7)},10 por ciento. ` +
    "Inscripción: Registro de la Propiedad de Villaficticia, tomo 9.999, libro 999, folio " + n + ". " + "Texto de relleno. ".repeat(40);
  const ents = Array.from({ length: 30 }, (_, i) => ent(101 + i));
  return ["### IV. DESCRIPCIÓN", ...ents, "### V. ADJUDICACIÓN", ...ents, "FINAL-DE-LA-RESPUESTA"].join("\n\n");
}

/** Simula `execCommand("copy")`: dispara el evento `copy` con un `clipboardData` de mentira. */
function simularExecCommand(dispara = true) {
  const datos: Record<string, string> = {};
  const exec = vi.fn((cmd: string) => {
    if (cmd !== "copy" || !dispara) return false;
    const ev = new Event("copy", { cancelable: true }) as Event & { clipboardData: unknown };
    ev.clipboardData = { setData: (tipo: string, v: string) => (datos[tipo] = v) };
    document.dispatchEvent(ev);
    return true;
  });
  Object.defineProperty(document, "execCommand", { value: exec, configurable: true, writable: true });
  return { datos, exec };
}

describe("copiar la respuesta entera (#1167)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("por el evento copy (como Ctrl+C): HTML y texto completos, sin recortar", async () => {
    const md = respuestaLarga();
    expect(md.length).toBeGreaterThan(60_000);
    const { datos } = simularExecCommand();
    await copiarHtmlYTexto(md, md);
    expect(datos["text/plain"]).toBe(md);
    expect(datos["text/html"]).toBe(htmlParaCopiar(md));
    expect((datos["text/html"].match(/ENTIDAD NÚMERO/g) ?? []).length).toBe(60);
    expect(datos["text/html"]).toContain("FINAL-DE-LA-RESPUESTA");
    expect(datos["text/html"]).toContain("<strong>ENTIDAD NÚMERO 130.-</strong>");
  });

  it("si el navegador no deja el evento, ClipboardItem con HTML y texto completos", async () => {
    const md = respuestaLarga();
    simularExecCommand(false);
    const escritos: Array<Record<string, Blob>> = [];
    vi.stubGlobal(
      "ClipboardItem",
      class {
        constructor(public items: Record<string, Blob>) {
          escritos.push(items);
        }
      },
    );
    const write = vi.fn(async () => {});
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { clipboard: { write, writeText } });
    await copiarHtmlYTexto(md, md);
    expect(write).toHaveBeenCalledTimes(1);
    expect(writeText).not.toHaveBeenCalled();
    expect(await escritos[0]["text/plain"].text()).toBe(md);
    expect(await escritos[0]["text/html"].text()).toBe(htmlParaCopiar(md));
  });

  it("si ClipboardItem rechaza el HTML, al menos el texto completo", async () => {
    const md = respuestaLarga();
    simularExecCommand(false);
    vi.stubGlobal("ClipboardItem", class {});
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { clipboard: { write: vi.fn(async () => Promise.reject(new Error("no"))), writeText } });
    await copiarHtmlYTexto(md, md);
    expect(writeText).toHaveBeenCalledWith(md);
  });

  it("copiarConEvento no deja el escuchador puesto", () => {
    const { datos } = simularExecCommand();
    expect(copiarConEvento("<p>a</p>", "a")).toBe(true);
    // Un copy posterior (del usuario) no lo toca nuestro escuchador.
    const ev = new Event("copy", { cancelable: true });
    document.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false);
    expect(datos["text/plain"]).toBe("a");
  });
});

describe("copiar con las fuentes (#1182)", () => {
  const citas = [
    { titulo: "RSN 15-1-2025 · Queja por denegación de copia", referenciaBoe: null },
    { titulo: null, referenciaBoe: "BOE-A-2025-1234" },
  ];

  it("añade debajo la lista numerada de fuentes, la misma del [n] del texto", () => {
    const out = anadirFuentes("Procede la doble base [1], como dice [2].", citas, "Fuentes");
    expect(out).toBe(
      "Procede la doble base [1], como dice [2].\n\n**Fuentes**\n\n- [1] RSN 15-1-2025 · Queja por denegación de copia\n- [2] BOE-A-2025-1234",
    );
  });

  it("sin citas el texto no cambia", () => {
    expect(anadirFuentes("Texto.", [], "Fuentes")).toBe("Texto.");
    expect(anadirFuentes("Texto.", undefined, "Fuentes")).toBe("Texto.");
  });

  it("en el HTML para Word las fuentes salen como lista con su número", () => {
    const html = htmlParaCopiar(anadirFuentes("Texto [1].", citas.slice(0, 1), "Fuentes"));
    expect(html).toContain("<strong>Fuentes</strong>");
    expect(html).toMatch(/<li>\[1\] RSN 15-1-2025/);
  });
});
