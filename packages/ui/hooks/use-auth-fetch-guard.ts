"use client";

import { useEffect, useRef } from "react";
import { cuerpoReenviable, refrescarSesion } from "../lib/refresco-sesion";

/**
 * Monkey-patches window.fetch so that any 401 response to a same-origin
 * `/api/...` call redirects the user to the login page. Without this guard,
 * each caller would have to handle 401 itself — the typical failure mode is
 * that a JWT expires between renders, the next menu navigation fetches data,
 * gets a 401, and the UI silently shows stale or empty content instead of
 * sending the user back to login.
 *
 * Scope is deliberately narrow:
 *   - Only same-origin requests.
 *   - Only paths under `/api/`.
 *   - Excludes `/api/auth/refresh` so the IdleTimeout refresh flow can still
 *     surface its own error without triggering a redirect.
 *
 * #1191 (23-dic-2026): antes de mandar al login se intenta UNA vez renovar la sesión (refresco compartido, ver
 * `lib/refresco-sesion.ts`) y repetir la petición. Solo si la repetición vuelve a dar 401 se va al login. Así un JWT
 * de acceso caducado con la sesión viva (o un refresco que pierde la carrera con otro) ya no echa al usuario.
 */
export function useAuthFetchGuard(loginPath = "/login") {
  const installed = useRef(false);

  useEffect(() => {
    if (installed.current) return;
    installed.current = true;

    if (typeof window === "undefined") return;
    const originalFetch = window.fetch.bind(window);

    async function guardedFetch(
      input: RequestInfo | URL,
      init?: RequestInit,
    ): Promise<Response> {
      // Una Request se clona antes de enviarla: su cuerpo solo se puede leer una vez.
      const copia = input instanceof Request ? input.clone() : null;
      let response = await originalFetch(input, init);
      if (response.status !== 401) return response;

      let url: string;
      if (typeof input === "string") url = input;
      else if (input instanceof URL) url = input.toString();
      else url = input.url;

      let pathname: string;
      try {
        const resolved = new URL(url, window.location.origin);
        if (resolved.origin !== window.location.origin) return response;
        pathname = resolved.pathname;
      } catch {
        return response;
      }

      if (!pathname.startsWith("/api/")) return response;
      if (pathname.startsWith("/api/auth/refresh")) return response;
      if (pathname.startsWith("/api/auth/login")) return response;
      if (pathname.startsWith("/api/auth/logout")) return response;
      if (pathname.startsWith("/api/auth/set-password")) return response;
      if (pathname.startsWith("/api/auth/reset-password")) return response;
      // El indicador de saldo de créditos de la cabecera es informativo y
      // opcional: si su endpoint falla con 401 (p.ej. service-key mal cableada
      // en una app, o la app no expone el monedero) NO debe cerrar la sesión.
      // El propio badge se auto-oculta ante cualquier respuesta no-2xx.
      if (pathname.startsWith("/api/credits/balance")) return response;

      // Avoid infinite loops if we're already on the login page
      if (window.location.pathname === loginPath) return response;

      // #1191 — renovar la sesión y repetir una vez. Se repite aunque el refresco falle: si perdió la carrera con
      // otro refresco (pestaña, IdleTimeout), la cookie ya está rotada y la repetición entra.
      if (cuerpoReenviable(init)) {
        await refrescarSesion(originalFetch);
        response = await originalFetch(copia ?? input, init);
        if (response.status !== 401) return response;
      }

      // Preserva el destino (ruta + query, p.ej. `?t=<token>` del /link del foro)
      // para volver a él tras autenticarse. Sin esto, cualquier deep-link que
      // caduque la sesión aterriza en el home. El login valida returnTo antes de
      // usarlo (solo ruta relativa mismo-origen → sin open-redirect).
      const returnTo = window.location.pathname + window.location.search;
      window.location.href = `${loginPath}?returnTo=${encodeURIComponent(returnTo)}`;
      return response;
    }

    window.fetch = guardedFetch as typeof window.fetch;
  }, [loginPath]);
}
