"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Coins, Loader2 } from "lucide-react";
import { useI18n } from "../i18n/i18n-context";
import { cn } from "../../lib/utils";

/**
 * Panel desplegable del saldo de créditos de IA (cabecera de todas las apps).
 *
 * Enseña el desglose del monedero (suscripción / comprados, renovación) y los
 * últimos consumos. Quién ve qué lo decide el SERVIDOR (proxy compartido
 * `/api/credits/history`): un usuario normal, solo los suyos; quien administra la
 * org, además la pestaña «Notaría» con los de todos. Aquí solo se pinta.
 */

export interface CreditBalanceData {
  total: number;
  subscriptionBalance?: number;
  purchasedBalance?: number;
  cycleResetAt?: string | null;
  blocked?: boolean;
  exempt?: boolean;
  canManage?: boolean;
}

interface HistoryItem {
  id: string;
  createdAt: string;
  app: string | null;
  actionKey: string | null;
  actionLabel: string | null;
  credits: number;
  detail: string | null;
}

type Ambito = "mio" | "notaria";

const LOCALES: Record<string, string> = { CAST: "es-ES", CAT: "ca-ES", VAL: "ca-ES", GAL: "gl-ES", EUS: "eu-ES" };

// Nombres comerciales de las apps (los slugs del libro mayor no se enseñan tal cual).
const APP_NAMES: Record<string, string> = {
  archivo: "Archivo",
  config: "Config",
  consultor: "Consultor",
  facturae: "FacturaE",
  legifirma: "LegiFirma",
  notaria: "Notaría",
  peticiones: "Peticiones",
  polizas: "Pólizas",
  redactor: "Redactor",
  tramitacion: "Tramitación",
  tributos: "Tributos",
  web: "Web",
};

const PAGE = 10;

export function CreditPanel({
  balance,
  creditsUrl,
  onBuy,
  onClose,
}: {
  balance: CreditBalanceData;
  /** Página de créditos de Config (solo la recibe quien administra la org). */
  creditsUrl: string | null;
  /** Abre el modal de compra de packs (solo para quien administra). */
  onBuy?: () => void;
  onClose: () => void;
}) {
  const { t, language } = useI18n();
  const locale = LOCALES[language] ?? "es-ES";
  const canManage = balance.canManage === true;
  const [ambito, setAmbito] = useState<Ambito>("mio");
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const cargar = useCallback(
    async (a: Ambito, desde: string | null) => {
      setLoading(true);
      setError(false);
      try {
        const qs = new URLSearchParams({ ambito: a, limit: String(PAGE) });
        if (desde) qs.set("cursor", desde);
        const res = await fetch(`/api/credits/history?${qs.toString()}`);
        if (!res.ok) throw new Error(String(res.status));
        const d = await res.json();
        const nuevos: HistoryItem[] = d?.data?.items ?? [];
        setItems((prev) => (desde ? [...prev, ...nuevos] : nuevos));
        setCursor(d?.data?.nextCursor ?? null);
      } catch {
        setError(true);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    setItems([]);
    setCursor(null);
    void cargar(ambito, null);
  }, [ambito, cargar]);

  // Cierra al pulsar fuera o con Escape.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const sinSaldo = !balance.exempt && (balance.blocked || balance.total <= 0);
  const fmtFecha = (iso: string) =>
    new Date(iso).toLocaleString(locale, {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Madrid",
    });

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={t("ui.billing.credits")}
      data-testid="credit-panel"
      className="absolute right-0 top-full z-50 mt-2 w-[22rem] rounded-lg border border-mc-neutral-200 bg-white text-left text-mc-neutral-800 shadow-xl"
    >
      {/* Saldo y desglose */}
      <div className="border-b border-mc-neutral-100 p-4">
        <div className="flex items-center gap-2">
          <Coins className="h-5 w-5 text-mc-primary-600" />
          <span className="text-lg font-semibold tabular-nums">
            {t("ui.billing.creditsBalance", { n: String(balance.total) })}
          </span>
        </div>
        {typeof balance.subscriptionBalance === "number" && typeof balance.purchasedBalance === "number" && (
          <p className="mt-1 text-xs text-mc-neutral-500">
            {t("ui.billing.creditsBreakdown", {
              sub: String(balance.subscriptionBalance),
              bought: String(balance.purchasedBalance),
            })}
          </p>
        )}
        {balance.cycleResetAt && (
          <p className="mt-0.5 text-xs text-mc-neutral-500">
            {t("ui.billing.creditsResets", {
              date: new Date(balance.cycleResetAt).toLocaleDateString(locale, { dateStyle: "long", timeZone: "Europe/Madrid" }),
            })}
          </p>
        )}
        {sinSaldo && (
          <div
            data-testid="credit-panel-sin-saldo"
            className="mt-3 flex gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{t(canManage ? "ui.billing.panelSinSaldoAdmin" : "ui.billing.panelSinSaldoUsuario")}</span>
          </div>
        )}
      </div>

      {/* Consumos */}
      <div className="p-4 pt-3">
        {canManage ? (
          <div className="mb-2 flex gap-1 rounded-md bg-mc-neutral-100 p-0.5 text-xs" role="tablist">
            {(["mio", "notaria"] as const).map((a) => (
              <button
                key={a}
                type="button"
                role="tab"
                aria-selected={ambito === a}
                data-testid={`credit-panel-tab-${a}`}
                onClick={() => setAmbito(a)}
                className={cn(
                  "flex-1 rounded px-2 py-1 font-medium transition-colors",
                  ambito === a ? "bg-white text-mc-neutral-900 shadow-sm" : "text-mc-neutral-500 hover:text-mc-neutral-800",
                )}
              >
                {t(a === "mio" ? "ui.billing.panelMios" : "ui.billing.panelNotaria")}
              </button>
            ))}
          </div>
        ) : (
          <p className="mb-2 text-xs font-medium text-mc-neutral-500">{t("ui.billing.panelMios")}</p>
        )}

        <ul className="max-h-72 divide-y divide-mc-neutral-100 overflow-y-auto" data-testid="credit-panel-lista">
          {items.map((it) => (
            <li key={it.id} className="flex items-start justify-between gap-3 py-2 text-xs">
              <div className="min-w-0">
                <p className="truncate font-medium text-mc-neutral-800">
                  {it.actionLabel ?? it.detail ?? it.actionKey ?? "—"}
                </p>
                <p className="text-mc-neutral-500">
                  {fmtFecha(it.createdAt)}
                  {it.app ? ` · ${APP_NAMES[it.app] ?? it.app}` : ""}
                </p>
              </div>
              <span className="shrink-0 tabular-nums font-medium text-mc-neutral-700">−{it.credits}</span>
            </li>
          ))}
        </ul>
        {loading && (
          <div className="flex justify-center py-3">
            <Loader2 className="h-4 w-4 animate-spin text-mc-neutral-400" />
          </div>
        )}
        {!loading && error && <p className="py-2 text-xs text-mc-error-600">{t("ui.billing.creditsError")}</p>}
        {!loading && !error && items.length === 0 && (
          <p className="py-2 text-xs text-mc-neutral-500" data-testid="credit-panel-vacio">
            {t("ui.billing.panelSinConsumos")}
          </p>
        )}
        {!loading && cursor && (
          <button
            type="button"
            onClick={() => void cargar(ambito, cursor)}
            className="mt-1 w-full rounded py-1 text-xs font-medium text-mc-primary-700 hover:bg-mc-primary-50"
          >
            {t("ui.billing.panelVerMas")}
          </button>
        )}
      </div>

      {/* Pie: solo quien administra puede ir a Config y comprar. */}
      {canManage && (creditsUrl || onBuy) && (
        <div className="flex items-center justify-between gap-2 border-t border-mc-neutral-100 px-4 py-3 text-xs">
          {creditsUrl ? (
            <a href={creditsUrl} className="font-medium text-mc-primary-700 hover:underline" data-testid="credit-panel-historial">
              {t("ui.billing.panelHistorialCompleto")}
            </a>
          ) : (
            <span />
          )}
          {onBuy && (
            <button
              type="button"
              onClick={onBuy}
              data-testid="credit-panel-comprar"
              className="rounded-md bg-mc-primary-600 px-3 py-1.5 font-medium text-white hover:bg-mc-primary-700"
            >
              {t("ui.billing.buyCredits")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
