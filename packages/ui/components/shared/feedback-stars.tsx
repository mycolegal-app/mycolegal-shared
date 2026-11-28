"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Star } from "lucide-react";
import { useI18n } from "../i18n/i18n-context";
import { cn } from "../../lib/utils";

// Valoración de 1 a 5 estrellas sobre CUALQUIER COSA (#720 en Consultor; común desde el
// 28-nov-2026 para el piloto de notarios: Notaría, Pólizas, LegiFirma, Archivo, Redactor).
//
//   - con 5★ se guarda directo, SIN pedir comentario. La fricción solo aparece
//     cuando hay algo que contar;
//   - por debajo de 5 se pide (opcional) qué fallaba;
//   - si el guardado falla, se calla. El feedback no debe molestar a quien está
//     intentando trabajar.
//
// Manda a `POST /api/feedback` de la app, que pone orgId/userId desde la sesión y lo
// reenvía a platform (`feedbackPost` de `@mycolegal-app/sharedlib/server/feedback`).
// El `tipo` sale de `FEEDBACK_TIPOS` (`lib/feedback-tipos`): con una errata no da
// error, se pierde en una fila que nadie encuentra.

export interface FeedbackStarsProps {
  /** QUÉ se valora: un valor de `FEEDBACK_TIPOS`. */
  tipo: string;
  /** Id de la cosa valorada. Omitido = feedback sin entidad (la app, una pantalla). */
  entidadId?: string | null;
  /** Lo que ayude a situar la valoración después: nombre de fichero, refcat, ruta… */
  contexto?: Record<string, unknown>;
  /** Texto de la pregunta. Por defecto, el genérico. */
  pregunta?: string;
  /** Ejemplo del cuadro de comentario, propio de lo que se valora. */
  placeholder?: string;
  /** Alto del cuadro de comentario, en filas. Por defecto 3. */
  filasComentario?: number;
  /** Sin la raya y el margen de arriba (dentro de un diálogo). */
  sinSeparador?: boolean;
  /** Ruta del proxy de la app. */
  endpoint?: string;
  /** Tras guardar (p. ej. para cerrar un diálogo). */
  onGuardado?: (rating: number) => void;
  className?: string;
}

export function FeedbackStars({
  tipo,
  entidadId,
  contexto,
  pregunta,
  placeholder,
  filasComentario = 3,
  sinSeparador = false,
  endpoint = "/api/feedback",
  onGuardado,
  className,
}: FeedbackStarsProps) {
  const { t } = useI18n();
  // Al desplegarse el cuadro de comentario se trae a la vista y se le da el foco (#797).
  const comentarioRef = useRef<HTMLTextAreaElement>(null);
  const [rating, setRating] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [comentando, setComentando] = useState(false);
  const [comentario, setComentario] = useState("");

  async function enviar(n: number, texto: string | null) {
    if (saving || saved) return;
    setSaving(true);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo, entidadId: entidadId ?? null, rating: n, comentario: texto ?? undefined, contexto }),
      });
      if (res.ok) {
        setSaved(true);
        onGuardado?.(n);
      }
    } catch {
      /* silencioso: el feedback no debe molestar si falla */
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    if (!comentando) return;
    comentarioRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    comentarioRef.current?.focus();
  }, [comentando]);

  function seleccionar(n: number) {
    if (saving || saved) return;
    setRating(n);
    if (n === 5) void enviar(5, null);
    else setComentando(true);
  }

  if (saved) {
    return (
      <p className={cn("flex items-center gap-1.5 text-xs text-emerald-700", !sinSeparador && "mt-3", className)}>
        <Check className="h-3.5 w-3.5" /> {t("ui.feedback.gracias")}
      </p>
    );
  }

  const marked = hover ?? rating ?? 0;
  return (
    <div className={cn(!sinSeparador && "mt-3 border-t pt-3", className)} data-testid="feedback-stars">
      <div className="flex items-center gap-2">
        <span className="text-xs text-gray-500">{pregunta ?? t("ui.feedback.pregunta")}</span>
        <div className="flex items-center gap-0.5" onMouseLeave={() => setHover(null)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => seleccionar(n)}
              onMouseEnter={() => setHover(n)}
              disabled={saving}
              aria-label={t("ui.feedback.estrella", { n: String(n) })}
              className="p-0.5 text-amber-400 transition-transform hover:scale-110 disabled:opacity-50"
            >
              <Star className="h-4 w-4" fill={marked >= n ? "currentColor" : "none"} />
            </button>
          ))}
        </div>
      </div>
      {comentando && (
        <div className="mt-2 space-y-2">
          <label className="block text-sm font-medium text-gray-800">{t("ui.feedback.comentarioLabel")}</label>
          <textarea
            ref={comentarioRef}
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
            rows={filasComentario}
            maxLength={4000}
            placeholder={placeholder ?? t("ui.feedback.comentarioPlaceholder")}
            className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void enviar(rating!, comentario.trim() || null)}
              disabled={saving}
              className="rounded-md bg-cyan-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-700 disabled:opacity-50"
            >
              {t("ui.feedback.enviar")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
