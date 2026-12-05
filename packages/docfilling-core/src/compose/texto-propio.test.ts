// `textoPropio` no retiene el texto de origen. Con gc a mano: NODE_OPTIONS=--expose-gc npx vitest run texto-propio
import { describe, it, expect } from "vitest";
import { textoPropio } from "./texto-propio";

const gc = (globalThis as { gc?: () => void }).gc;
const heap = () => { gc!(); gc!(); return process.memoryUsage().heapUsed; };

describe("textoPropio", () => {
  it("devuelve el mismo texto", () => {
    expect(textoPropio("{{IF X = \"Sí\"}} «€»")).toBe("{{IF X = \"Sí\"}} «€»");
  });
  it.skipIf(!gc)("los trozos guardados no retienen sus textos de origen", () => {
    const trozos = (copia: (s: string) => string) => Array.from({ length: 10 }, (_, i) =>
      copia(("{{IF CAMPO_" + i + " = \"Sí\"}} párrafo ").repeat(150_000).slice(5, 40)));
    const a = heap(); let t = trozos((s) => s); const sin = heap() - a; t = [];
    const b = heap(); t = trozos(textoPropio); const con = heap() - b;
    expect(sin).toBeGreaterThan(40 * 1048576);
    expect(con).toBeLessThan(2 * 1048576);
    expect(t[0].length).toBe(35);
  });
});
