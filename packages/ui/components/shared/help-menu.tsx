"use client";

import { useEffect, useRef, useState } from "react";
import { PlayCircle, BookOpen, Sparkles, Bug, ShieldCheck, X, Check, BrainCircuit, Clapperboard, Star } from "lucide-react";
import { FeedbackStars } from "./feedback-stars";
import { FEEDBACK_TIPOS } from "../../lib/feedback-tipos";
import { AiUsagePanel } from "./ai-usage-panel";
import { TutorialesPanel, type TutorialItem } from "./tutoriales-panel";
import { NavLink as Link } from "./nav-link";
import { useI18n } from "../i18n/i18n-context";

// #559 — "Centro de ayuda" del toolbar. Sustituye al enlace directo al Manual
// por un menú con las vías de ayuda siempre disponibles. Todo se dispara por
// eventos globales que ya escuchan los componentes montados en el app-shell:
//   · "mycolegal:open-firstrun"          → <FirstRunWelcome> (relanza el tour)
//   · "mycolegal:open-mycobot"           → <MycoBotRail>      (pregunta a la IA)
//   · "mycolegal:open-incident-reporter" → <IncidentReporter> (reportar incidencia)
// El Manual es un enlace normal. Cada app activa las entradas que tenga montadas.

interface HelpMenuProps {
  /** Destino del Manual (por defecto /manual). */
  manualHref?: string;
  /** "Ver la introducción" — requiere <FirstRunWelcome> montado. */
  showIntro?: boolean;
  /** "Preguntar a la IA" — requiere <MycoBotRail> montado. */
  showAsk?: boolean;
  /** "Reportar una incidencia" — requiere <IncidentReporter> montado. */
  showReport?: boolean;
  /** "Privacidad y protección de datos" — abre un panel con las garantías. */
  showPrivacy?: boolean;
  /** Destino de la Política de Privacidad / DPA (para el enlace del panel). */
  privacyHref?: string;
  /** "Uso de la inteligencia artificial" — fichas de sistema de las funciones de IA
   *  (PLAN_TECNICO_IA_RESPONSABLE §2). Por defecto sigue a `showAsk`: si la app
   *  monta MycoBot tiene el proxy a Consultor que sirve las fichas. */
  showAi?: boolean;
  /** App actual: filtra las fichas a las funciones ofrecidas aquí. */
  appSlug?: string;
  /** Enlace a la Declaración de uso responsable de la IA (landing). */
  aiHref?: string;
  /** «Valorar la aplicación» (piloto de notarios, 28-nov-2026): 1–5★ + comentario, tipo `app`.
   *  Requiere el proxy `POST /api/feedback` de la app (`feedbackPost` de sharedlib). */
  showRate?: boolean;
  /** Nombre de la app para el título del diálogo de valoración («¿Qué te parece Notaría?»). */
  appName?: string;
}

const ITEM =
  "flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] text-gray-700 hover:bg-gray-50";

export function HelpMenu({ manualHref = "/manual", showIntro = true, showAsk = false, showReport = false, showPrivacy = false, privacyHref = "/legal/privacidad", showAi, appSlug, aiHref = "https://mycolegal.app/legal/ia-responsable", showRate = false, appName }: HelpMenuProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [rateOpen, setRateOpen] = useState(false);
  const aiEnabled = showAi ?? showAsk;

  // #904 — Vídeos y tutoriales. No hay interruptor por app A PROPÓSITO: la
  // entrada aparece si esta app puede servir tutoriales y hay alguno. Así una
  // app que todavía no monte el reenviador `/api/tutoriales` no enseña un menú
  // que no lleva a ninguna parte, y una que lo monte no necesita tocar nada.
  const [tutoriales, setTutoriales] = useState<TutorialItem[] | null>(null);
  const [tutorialesOpen, setTutorialesOpen] = useState(false);
  useEffect(() => {
    if (!open || tutoriales !== null) return;
    let vivo = true;
    fetch(`/api/tutoriales`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (vivo) setTutoriales(Array.isArray(j?.data) ? (j.data as TutorialItem[]) : []);
      })
      .catch(() => {
        if (vivo) setTutoriales([]);
      });
    return () => {
      vivo = false;
    };
  }, [open, tutoriales]);

  // Un <AiBadge> ("¿Qué significa?") pide abrir el panel de IA en su ficha.
  useEffect(() => {
    if (!aiEnabled) return;
    const handler = () => { setAiOpen(true); setOpen(false); };
    window.addEventListener("mycolegal:open-ai-panel", handler);
    return () => window.removeEventListener("mycolegal:open-ai-panel", handler);
  }, [aiEnabled]);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function fire(evt: string) {
    window.dispatchEvent(new CustomEvent(evt));
    setOpen(false);
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={t("ui.header.helpAria")}
        title={t("ui.header.helpButtonTitle")}
        aria-haspopup="menu"
        aria-expanded={open}
        // #973 — Antes un (?) gris que nadie asociaba a los vídeos. Ahora dice
        // qué hay dentro y destaca sobre el resto de iconos de la barra.
        className="flex h-8 items-center gap-1.5 rounded-md border border-white/25 bg-white/10 px-2.5 text-xs font-medium text-white hover:bg-white/20"
      >
        <PlayCircle className="h-4 w-4" />
        <span className="hidden md:inline">{t("ui.header.helpButton")}</span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-1 w-60 overflow-hidden rounded-lg border border-gray-200 bg-white py-1 shadow-xl"
        >
          {showIntro && (
            <button type="button" role="menuitem" onClick={() => fire("mycolegal:open-firstrun")} className={ITEM}>
              <PlayCircle className="h-4 w-4 shrink-0 text-cyan-600" />
              {t("ui.header.helpMenuIntro")}
            </button>
          )}
          <Link href={manualHref} onClick={() => setOpen(false)} role="menuitem" className={ITEM}>
            <BookOpen className="h-4 w-4 shrink-0 text-gray-500" />
            {t("ui.header.helpMenuManual")}
          </Link>
          {tutoriales !== null && tutoriales.length > 0 && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setTutorialesOpen(true);
                setOpen(false);
              }}
              className={ITEM}
            >
              <Clapperboard className="h-4 w-4 shrink-0 text-cyan-600" />
              {t("ui.header.helpMenuTutoriales")}
            </button>
          )}
          {showAsk && (
            <button type="button" role="menuitem" onClick={() => fire("mycolegal:open-mycobot")} className={ITEM}>
              <Sparkles className="h-4 w-4 shrink-0 text-cyan-600" />
              {t("ui.header.helpMenuAsk")}
            </button>
          )}
          {showReport && (
            <button type="button" role="menuitem" onClick={() => fire("mycolegal:open-incident-reporter")} className={ITEM}>
              <Bug className="h-4 w-4 shrink-0 text-gray-500" />
              {t("ui.header.helpMenuReport")}
            </button>
          )}
          {showRate && (
            <button type="button" role="menuitem" onClick={() => { setRateOpen(true); setOpen(false); }} className={ITEM}>
              <Star className="h-4 w-4 shrink-0 text-amber-500" />
              {t("ui.feedback.menuValorar")}
            </button>
          )}
          {showPrivacy && (
            <button type="button" role="menuitem" onClick={() => { setPrivacyOpen(true); setOpen(false); }} className={ITEM}>
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
              {t("ui.header.helpMenuPrivacy")}
            </button>
          )}
          {aiEnabled && (
            <button type="button" role="menuitem" onClick={() => { setAiOpen(true); setOpen(false); }} className={ITEM}>
              <BrainCircuit className="h-4 w-4 shrink-0 text-amber-600" />
              {t("ui.header.helpMenuAi")}
            </button>
          )}
        </div>
      )}

      {aiEnabled && (
        <AiUsagePanel open={aiOpen} onClose={() => setAiOpen(false)} appSlug={appSlug} declaracionHref={aiHref} />
      )}

      <TutorialesPanel
        open={tutorialesOpen}
        onClose={() => setTutorialesOpen(false)}
        items={tutoriales ?? []}
      />

      {rateOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[2px]"
          onClick={() => setRateOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 px-5 pb-1 pt-4">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-amber-50 text-amber-500">
                <Star className="h-5 w-5" />
              </span>
              <h2 className="flex-1 text-[15px] font-bold tracking-tight text-gray-900">
                {appName ? t("ui.feedback.dialogoTitulo", { app: appName }) : t("ui.feedback.menuValorar")}
              </h2>
              <button type="button" onClick={() => setRateOpen(false)} className="rounded-md p-1 text-gray-400 hover:text-gray-600" aria-label="Cerrar">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="px-5 pb-5 pt-2">
              <p className="mb-3 text-[13px] text-gray-600">{t("ui.feedback.dialogoTexto")}</p>
              <FeedbackStars
                tipo={FEEDBACK_TIPOS.APP}
                entidadId={appSlug ?? null}
                contexto={{ ruta: typeof window !== "undefined" ? window.location.pathname : null }}
                pregunta={t("ui.feedback.preguntaApp")}
                filasComentario={4}
                sinSeparador
                onGuardado={() => setTimeout(() => setRateOpen(false), 1500)}
              />
            </div>
          </div>
        </div>
      )}
      {privacyOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[2px]"
          onClick={() => setPrivacyOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 px-5 pb-1 pt-4">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <h2 className="flex-1 text-[15px] font-bold tracking-tight text-gray-900">
                {t("ui.header.privacyTitle")}
              </h2>
              <button type="button" onClick={() => setPrivacyOpen(false)} className="rounded-md p-1 text-gray-400 hover:text-gray-600" aria-label="Cerrar">
                <X className="h-4 w-4" />
              </button>
            </div>
            <ul className="flex flex-col gap-2.5 px-5 py-4 text-[13.5px] text-gray-600">
              {["ui.header.privacyRgpd", "ui.header.privacyOwner", "ui.header.privacyNotraining"].map((k) => (
                <li key={k} className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>{t(k)}</span>
                </li>
              ))}
            </ul>
            <div className="border-t border-gray-100 px-5 py-3">
              <a href={privacyHref} target="_blank" rel="noopener noreferrer" className="text-[13px] font-semibold text-cyan-700 hover:underline">
                {t("ui.header.privacyLink")} →
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
