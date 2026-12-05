"use client";

// 5-dic-2026 — Indicador de novedad de los documentos legales (Mi cuenta › Documentos legales).
// Hay aviso (punto en el avatar y en la pestaña) si hay algo pendiente de aceptar o una versión publicada hace menos de
// 30 días (auth `novedades`) que el usuario aún no ha visto. «Visto» = ha abierto la pestaña con esa novedad delante.
// Lo visto se guarda en una COOKIE del dominio padre, compartida entre apps (como los temas de la Biblioteca), para
// que verlo en Notaría apague el punto también en Consultor.

import { useEffect, useState } from "react";
import { pedirConCacheDeSesion, olvidarCacheDeSesion } from "./cache-sesion";

export const MY_ACCEPTANCES_URL = "/api/legal/my-acceptances";
const COOKIE = "mc_legal_vistas";
const MAX_AGE = 60 * 60 * 24 * 120;
export const LEGAL_VISTAS_EVENT = "mc:legal-vistas-changed";

export interface NovedadLegal {
  documentId: string;
  kind: string;
  appSlug: string | null;
  version: string;
  title: string;
  effectiveFrom: string;
}

export interface ResumenLegal {
  novedades?: NovedadLegal[];
  pending?: unknown[];
  pendingAdmin?: unknown[];
}

function parentDomain(): string {
  if (typeof window === "undefined") return "";
  const h = window.location.hostname;
  if (h === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(h)) return "";
  const parts = h.split(".");
  return parts.length < 2 ? "" : "." + parts.slice(-2).join(".");
}

export function leerVistas(): string[] {
  if (typeof document === "undefined") return [];
  const m = document.cookie.match(new RegExp("(?:^|; )" + COOKIE + "=([^;]*)"));
  if (!m) return [];
  try {
    const arr = JSON.parse(decodeURIComponent(m[1]));
    return Array.isArray(arr) ? arr.map(String) : [];
  } catch {
    return [];
  }
}

/** Marca como vistas estas novedades (se guardan como mucho las 30 últimas). */
export function marcarVistas(ids: string[]): void {
  if (typeof document === "undefined" || ids.length === 0) return;
  const prev = leerVistas();
  const todas = [...prev, ...ids.filter((id) => !prev.includes(id))].slice(-30);
  if (todas.length === prev.length) return;
  const dom = parentDomain();
  const domAttr = dom ? `; domain=${dom}` : "";
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${COOKIE}=${encodeURIComponent(JSON.stringify(todas))}; path=/${domAttr}; max-age=${MAX_AGE}; samesite=lax${secure}`;
  try {
    window.dispatchEvent(new CustomEvent(LEGAL_VISTAS_EVENT));
  } catch {
    /* sin window */
  }
}

/** ¿Hay que avisar? Pendientes de aceptar, o novedades no vistas. */
export function hayAvisoLegal(r: ResumenLegal | null, vistas: string[]): boolean {
  if (!r) return false;
  if ((r.pending?.length ?? 0) > 0 || (r.pendingAdmin?.length ?? 0) > 0) return true;
  return (r.novedades ?? []).some((n) => !vistas.includes(n.documentId));
}

/** Punto de aviso para el avatar y la pestaña. Fail-safe: si el endpoint no existe o falla, no avisa. */
export function useAvisoLegal(): boolean {
  const [resumen, setResumen] = useState<ResumenLegal | null>(null);
  const [vistas, setVistas] = useState<string[]>([]);
  useEffect(() => {
    let vivo = true;
    setVistas(leerVistas());
    pedirConCacheDeSesion<ResumenLegal>(MY_ACCEPTANCES_URL, { vidaMs: 5 * 60_000, estadosEstables: [404] }).then((r) => {
      if (vivo && r.ok) setResumen(r.json);
    });
    const alCambiar = () => setVistas(leerVistas());
    window.addEventListener(LEGAL_VISTAS_EVENT, alCambiar);
    return () => {
      vivo = false;
      window.removeEventListener(LEGAL_VISTAS_EVENT, alCambiar);
    };
  }, []);
  return hayAvisoLegal(resumen, vistas);
}

/** Tras aceptar algo, que el siguiente vistazo pida datos frescos. */
export function olvidarResumenLegal(): void {
  olvidarCacheDeSesion(MY_ACCEPTANCES_URL);
}

/** ¿Este enlace pide abrir Mi cuenta › Documentos legales? (`?mi-cuenta=legal`, relativo o absoluto). */
export function abreMiCuentaLegal(link: string): boolean {
  try {
    return new URL(link, "http://x").searchParams.get("mi-cuenta") === "legal";
  } catch {
    return false;
  }
}

/** Quita `mi-cuenta` de la barra de direcciones tras abrir el modal (que recargar no lo vuelva a abrir). */
export function limpiarParamMiCuenta(): void {
  try {
    const u = new URL(window.location.href);
    u.searchParams.delete("mi-cuenta");
    window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
  } catch {
    /* sin window */
  }
}
