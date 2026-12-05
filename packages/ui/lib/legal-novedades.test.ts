import { describe, it, expect } from "vitest";
import { hayAvisoLegal, abreMiCuentaLegal } from "./legal-novedades";

const nov = (id: string) => ({ documentId: id, kind: "PLATFORM_TOS", appSlug: null, version: "2.0", title: "C", effectiveFrom: "2026-12-05" });

describe("hayAvisoLegal", () => {
  it("sin datos no avisa", () => expect(hayAvisoLegal(null, [])).toBe(false));
  it("pendiente de aceptar avisa aunque esté visto", () =>
    expect(hayAvisoLegal({ pending: [{}], novedades: [nov("a")] }, ["a"])).toBe(true));
  it("pendiente del administrador también avisa", () => expect(hayAvisoLegal({ pendingAdmin: [{}] }, [])).toBe(true));
  it("novedad no vista avisa; vista, no", () => {
    expect(hayAvisoLegal({ novedades: [nov("a")] }, [])).toBe(true);
    expect(hayAvisoLegal({ novedades: [nov("a")] }, ["a"])).toBe(false);
  });
});

describe("abreMiCuentaLegal", () => {
  it("reconoce el enlace del aviso, relativo o absoluto", () => {
    expect(abreMiCuentaLegal("/?mi-cuenta=legal")).toBe(true);
    expect(abreMiCuentaLegal("https://config.mycolegal.app/?mi-cuenta=legal")).toBe(true);
    expect(abreMiCuentaLegal("/expedientes")).toBe(false);
  });
});
