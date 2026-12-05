"use client";

/**
 * Mi cuenta › Documentos legales (5-dic-2026). Lo que ha aceptado el usuario y, si su organización es una notaría,
 * lo que obliga a la notaría (condiciones generales, DPA, condiciones de cada app) con quién y cuándo lo aceptó.
 * «Ver texto» abre la versión EXACTA aceptada (la de la huella), no la vigente. Lo pendiente se marca; el org_admin
 * puede ir a aceptarlo (la ventana de aceptación la pinta el LegalGate al recargar).
 *
 * Usa el proxy `/api/legal/*` que ya exponen todas las apps (auth: GET /legal/my-acceptances y GET /legal/:id).
 */

import { useEffect, useState } from "react";
import { marked } from "marked";
import { Loader2, FileText, ChevronDown, ChevronUp, Printer, AlertTriangle } from "lucide-react";
import { useI18n } from "../i18n/i18n-context";
import { MY_ACCEPTANCES_URL, marcarVistas, olvidarResumenLegal, type NovedadLegal } from "../../lib/legal-novedades";

interface AcceptanceRow {
  id: string;
  documentId: string;
  kind: string;
  version: string;
  hash: string;
  title: string;
  language: string;
  appSlug: string | null;
  context: string;
  acceptedAt: string;
  acceptedBy?: { displayName: string; email: string } | null;
}

interface MyAcceptances {
  esNotaria: boolean;
  novedades?: NovedadLegal[];
  puedeAceptar: boolean;
  mine: AcceptanceRow[];
  org: AcceptanceRow[];
  pending: { documentId: string; kind: string; version: string; title: string }[];
  pendingAdmin: { kind: string; title: string; version: string; plazoHasta: string; bloquea: boolean }[];
}

const LANG_LABEL: Record<string, string> = { CAST: "Castellano", CAT: "Català", VAL: "Valencià", GAL: "Galego", EUS: "Euskara" };

function when(iso: string): string {
  return new Date(iso).toLocaleString("es-ES", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function DocText({ documentId }: { documentId: string }) {
  const { t } = useI18n();
  const [doc, setDoc] = useState<{ title: string; body: string } | null | "error">(null);
  useEffect(() => {
    fetch(`/api/legal/${encodeURIComponent(documentId)}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setDoc({ title: d.title, body: d.body ?? "" }))
      .catch(() => setDoc("error"));
  }, [documentId]);
  if (doc === null) return <Loader2 className="my-3 h-4 w-4 animate-spin text-gray-400" />;
  if (doc === "error") return <p className="my-3 text-sm text-red-600">{t("ui.userAccount.legal.errorTexto")}</p>;
  const html = marked.parse(doc.body) as string;
  function imprimir() {
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(
      `<!doctype html><html><head><meta charset="utf-8"><title>${doc && doc !== "error" ? doc.title : ""}</title>` +
        `<style>body{font-family:Georgia,serif;max-width:46rem;margin:2rem auto;line-height:1.5;color:#111}h1{font-size:1.4rem}h2{font-size:1.1rem;margin-top:1.5rem}</style>` +
        `</head><body>${html}</body></html>`,
    );
    w.document.close();
    w.focus();
    w.print();
  }
  return (
    <div className="mt-2 rounded-lg border border-gray-200 bg-gray-50">
      <div className="flex justify-end border-b border-gray-200 px-3 py-1.5">
        <button type="button" onClick={imprimir} className="inline-flex items-center gap-1 text-xs font-medium text-gray-600 hover:text-gray-900">
          <Printer className="h-3.5 w-3.5" /> {t("ui.userAccount.legal.imprimir")}
        </button>
      </div>
      <div className="legal-prose max-h-80 overflow-y-auto px-4 py-3 text-sm" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}

function Nuevo() {
  const { t } = useI18n();
  return <span className="ml-1.5 inline-flex items-center rounded-full bg-cyan-100 px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wide text-cyan-800">{t("ui.userAccount.legal.nuevo")}</span>;
}

function Fila({ a, conQuien, nuevo }: { a: AcceptanceRow; conQuien?: boolean; nuevo?: boolean }) {
  const { t } = useI18n();
  const [abierto, setAbierto] = useState(false);
  const contexto = t(`ui.userAccount.legal.contexto.${a.context}`);
  return (
    <li className="rounded-lg border border-gray-100 bg-white px-3 py-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-gray-900">
            {a.title} <span className="font-normal text-gray-500">· {t("ui.userAccount.legal.version", { v: a.version })}</span>
            {a.appSlug && <span className="font-normal text-gray-500"> · {a.appSlug}</span>}
            {nuevo && <Nuevo />}
          </p>
          <p className="mt-0.5 text-xs text-gray-500">
            {when(a.acceptedAt)} · {LANG_LABEL[a.language] ?? a.language} · {contexto.startsWith("ui.") ? a.context : contexto}
            {conQuien && a.acceptedBy && <> · {t("ui.userAccount.legal.aceptadoPor", { nombre: a.acceptedBy.displayName })}</>}
          </p>
          <p className="mt-0.5 font-mono text-[10px] text-gray-400" title={t("ui.userAccount.legal.huellaAyuda")}>
            {t("ui.userAccount.legal.huella")}: {a.hash.slice(0, 16)}…
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAbierto((v) => !v)}
          className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-cyan-700 hover:underline"
        >
          <FileText className="h-3.5 w-3.5" />
          {abierto ? t("ui.userAccount.legal.ocultarTexto") : t("ui.userAccount.legal.verTexto")}
          {abierto ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>
      {abierto && <DocText documentId={a.documentId} />}
    </li>
  );
}

function NovedadFila({ n }: { n: NovedadLegal }) {
  const { t } = useI18n();
  const [abierto, setAbierto] = useState(false);
  return (
    <li className="rounded-lg border border-cyan-100 bg-white px-3 py-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 text-sm font-medium text-gray-900">
          {n.title} <span className="font-normal text-gray-500">· {t("ui.userAccount.legal.version", { v: n.version })}</span>
          {n.appSlug && <span className="font-normal text-gray-500"> · {n.appSlug}</span>}
          <Nuevo />
          <span className="block text-xs font-normal text-gray-500">
            {t("ui.userAccount.legal.enVigorDesde", { fecha: new Date(n.effectiveFrom).toLocaleDateString("es-ES") })}
          </span>
        </p>
        <button type="button" onClick={() => setAbierto((v) => !v)} className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-cyan-700 hover:underline">
          <FileText className="h-3.5 w-3.5" />
          {abierto ? t("ui.userAccount.legal.ocultarTexto") : t("ui.userAccount.legal.verTexto")}
          {abierto ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>
      {abierto && <DocText documentId={n.documentId} />}
    </li>
  );
}

function Seccion({ titulo, ayuda, filas, vacio, conQuien, esNuevo }: { titulo: string; ayuda?: string; filas: AcceptanceRow[]; vacio: string; conQuien?: boolean; esNuevo: (a: AcceptanceRow) => boolean }) {
  return (
    <section>
      <h3 className="text-sm font-semibold text-gray-900">{titulo}</h3>
      {ayuda && <p className="mt-0.5 text-xs text-gray-500">{ayuda}</p>}
      {filas.length === 0 ? (
        <p className="mt-2 text-sm text-gray-500">{vacio}</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {filas.map((a) => <Fila key={a.id} a={a} conQuien={conQuien} nuevo={esNuevo(a)} />)}
        </ul>
      )}
    </section>
  );
}

export function LegalDocsTab({ endpoint = MY_ACCEPTANCES_URL }: { endpoint?: string }) {
  const { t } = useI18n();
  const [data, setData] = useState<MyAcceptances | null | "error">(null);
  useEffect(() => {
    fetch(endpoint, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        setData(d as MyAcceptances);
        // Abrir la pestaña con las novedades delante = verlas: se apaga el punto del avatar (en todas las apps).
        marcarVistas(((d as MyAcceptances).novedades ?? []).map((n) => n.documentId));
      })
      .catch(() => setData("error"));
  }, [endpoint]);

  if (data === null) return <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-gray-400" /></div>;
  if (data === "error") return <p className="py-6 text-sm text-red-600">{t("ui.userAccount.legal.errorCarga")}</p>;

  const novedades = data.novedades ?? [];
  const claveNovedad = new Set(novedades.map((n) => `${n.kind}|${n.appSlug ?? ""}|${n.version}`));
  const esNuevo = (a: AcceptanceRow) => claveNovedad.has(`${a.kind}|${a.appSlug ?? ""}|${a.version}`);

  const pendientes = [
    ...data.pending.map((p) => ({ key: `p-${p.documentId}`, title: p.title, version: p.version, nota: null as string | null })),
    ...data.pendingAdmin.map((p) => ({
      key: `a-${p.kind}`,
      title: p.title,
      version: p.version,
      nota: t("ui.userAccount.legal.pendienteAdmin", { fecha: new Date(p.plazoHasta).toLocaleDateString("es-ES") }),
    })),
  ];

  return (
    <div className="space-y-6">
      {pendientes.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="flex items-center gap-1.5 text-sm font-medium text-amber-900">
            <AlertTriangle className="h-4 w-4" /> {t("ui.userAccount.legal.pendientesTitulo")}
          </p>
          <ul className="mt-1.5 space-y-1 text-sm text-amber-800">
            {pendientes.map((p) => (
              <li key={p.key}>
                {p.title} · {t("ui.userAccount.legal.version", { v: p.version })}
                {p.nota && <span className="block text-xs text-amber-700">{p.nota}</span>}
              </li>
            ))}
          </ul>
          {data.pending.length > 0 && (
            <button
              type="button"
              onClick={() => {
                olvidarResumenLegal();
                window.location.reload();
              }}
              className="mt-2 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700"
            >
              {t("ui.userAccount.legal.revisarAceptar")}
            </button>
          )}
        </div>
      )}

      {novedades.length > 0 && (
        <section className="rounded-lg border border-cyan-200 bg-cyan-50/60 p-3">
          <h3 className="text-sm font-semibold text-cyan-900">{t("ui.userAccount.legal.novedadesTitulo")}</h3>
          <p className="mt-0.5 text-xs text-cyan-800">{t("ui.userAccount.legal.novedadesAyuda")}</p>
          <ul className="mt-2 space-y-2">
            {novedades.map((n) => <NovedadFila key={n.documentId} n={n} />)}
          </ul>
        </section>
      )}

      {data.esNotaria && (
        <Seccion
          titulo={t("ui.userAccount.legal.orgTitulo")}
          ayuda={t(data.puedeAceptar ? "ui.userAccount.legal.orgAyudaAdmin" : "ui.userAccount.legal.orgAyuda")}
          filas={data.org}
          vacio={t("ui.userAccount.legal.vacio")}
          conQuien
          esNuevo={esNuevo}
        />
      )}

      <Seccion
        titulo={t("ui.userAccount.legal.mioTitulo")}
        ayuda={t("ui.userAccount.legal.mioAyuda")}
        filas={data.mine}
        vacio={t("ui.userAccount.legal.vacio")}
        esNuevo={esNuevo}
      />
    </div>
  );
}
