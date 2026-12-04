"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Database, Layers, SlidersHorizontal, X } from "lucide-react";
import { useI18n } from "../i18n/i18n-context";
import { apiErrorFromResponse } from "../../lib/api-error";
import {
  readFuentesSel,
  writeFuentesSel,
  FUENTES_CHANGED_EVENT,
} from "../../lib/biblioteca-fuentes";
import {
  readClasesSel,
  writeClasesSel,
  CLASES_CHANGED_EVENT,
} from "../../lib/biblioteca-clases";
import { readTemasSel, writeTemasSel, TEMAS_CHANGED_EVENT } from "../../lib/biblioteca-temas";
// Color por CLASE: espejo de la leyenda de la Biblioteca del Consultor, compartido
// con el rail de MycoBot. Tenía su propia copia, que se quedó sin las clases
// nuevas y con el color viejo de LEGISLACION_AUTONOMICA y GUIAS (ver #946).
import { claseEstilo } from "../../lib/clase-estilo";

/** Una fuente del catálogo (payload de /api/resoluciones/fuentes). */
export interface FuenteCatalogoDTO {
  id: string;
  nombre: string;
  familia: string;
  selloAutor: string | null;
  activa: boolean;
  ultimaActualizacion: string | null;
  docCount: number;
  clases: { clase: string; count: number }[];
}

export interface FuentesModalProps {
  open: boolean;
  onClose: () => void;
  /** Catálogo de fuentes. Self-service: `/api/resoluciones/fuentes`; en otras apps,
   *  el proxy que reenvía a `/api/inter/resoluciones/fuentes`. */
  fuentesUrl: string;
}

/**
 * Modal de FUENTES del corpus (Biblioteca + rail de MycoBot). Muestra las fuentes
 * agrupadas por familia con su nº de documentos, última actualización y las clases
 * que aportan, y permite activar/desactivar por FUENTE y por CLASE (dos niveles).
 * La selección es POR-USUARIO (no destructiva), persistida en las cookies
 * compartidas `mc_biblioteca_fuentes` y `mc_biblioteca_clases`; se combina en AND.
 * `null` en cualquiera de las dos = "todas". Es el mismo modal que abre `/sources`.
 */
export function FuentesModal({ open, onClose, fuentesUrl }: FuentesModalProps) {
  const { t } = useI18n();
  const [cats, setCats] = useState<FuenteCatalogoDTO[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fuentesSel, setFuentesSel] = useState<string[] | null>(null);
  const [clasesSel, setClasesSel] = useState<string[] | null>(null);
  // #1131 — temas (Aranceles, Fiscalidad…): ortogonales a las clases. `null` = sin tema.
  const [temas, setTemas] = useState<{ tema: string; count: number }[]>([]);
  const [temasSel, setTemasSel] = useState<string[] | null>(null);
  // #674/#675 — Estado del modal, no de la selección guardada. Ver `limpiarTodas`.
  const [despejado, setDespejado] = useState(false);

  // Carga el catálogo al abrir (una vez por apertura) y sincroniza la selección.
  useEffect(() => {
    if (!open) return;
    setFuentesSel(readFuentesSel());
    setClasesSel(readClasesSel());
    setTemasSel(readTemasSel());
    // #674 — Abrir siempre muestra lo que hay guardado: un despeje que no llegó
    // a usarse no debe sobrevivir al cierre del modal.
    setDespejado(false);
    let cancel = false;
    setLoading(true);
    setError(null);
    fetch(fuentesUrl, { headers: { Accept: "application/json" } })
      .then(async (r) => {
        if (!r.ok) throw new Error(await apiErrorFromResponse(t, r));
        const json = await r.json();
        const ts = json?.data?.temas ?? json?.temas;
        if (!cancel && Array.isArray(ts)) {
          setTemas(ts.map((x: { tema: string; count: number }) => ({ tema: String(x.tema), count: Number(x.count) || 0 })));
        }
        return (json?.data?.fuentes ?? json?.fuentes ?? []) as FuenteCatalogoDTO[];
      })
      .then((f) => {
        if (!cancel) setCats(f);
      })
      .catch((e) => {
        if (!cancel) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [open, fuentesUrl]);

  // Sincronía en vivo si otra vista (la otra pestaña del modal, el rail) cambia la selección.
  useEffect(() => {
    const onF = () => setFuentesSel(readFuentesSel());
    const onC = () => setClasesSel(readClasesSel());
    const onT = () => setTemasSel(readTemasSel());
    window.addEventListener(FUENTES_CHANGED_EVENT, onF);
    window.addEventListener(CLASES_CHANGED_EVENT, onC);
    window.addEventListener(TEMAS_CHANGED_EVENT, onT);
    return () => {
      window.removeEventListener(FUENTES_CHANGED_EVENT, onF);
      window.removeEventListener(CLASES_CHANGED_EVENT, onC);
      window.removeEventListener(TEMAS_CHANGED_EVENT, onT);
    };
  }, []);

  const claseLabel = (clase: string) => t(`ui.mycobot.clases.${clase}`) || clase;
  const familiaLabel = (familia: string) => t(`ui.fuentes.familia.${familia}`) || familia;

  const allFuenteIds = (cats ?? []).map((c) => c.id);
  const allClases = Array.from(new Set((cats ?? []).flatMap((c) => c.clases.map((x) => x.clase))));

  const isFuenteSel = (id: string) =>
    despejado ? false : fuentesSel === null || fuentesSel.includes(id);
  const isClaseSel = (clase: string) => clasesSel === null || clasesSel.includes(clase);

  /**
   * #674/#675 — "Limpiar todas" como paso PREVIO a elegir.
   *
   * Quitar fuentes de una en una hasta dejar la que interesa es tedioso cuando
   * hay muchas, y el modal además no dejaba quitar la última. La notaría propuso
   * la salida: un botón que las despeje todas y luego marcar la que quiere.
   *
   * Es un estado del MODAL, no de la selección guardada, y esa distinción
   * importa. La cookie no sabe decir "ninguna": `null` significa "todas" y
   * guardar una lista vacía la borra, con lo que volvería a significar "todas".
   * Persistir el vacío obligaría a que cada consumidor —la tabla, el rail de
   * MycoBot, /sources— lo distinguiera de "sin filtro", y al primero que hiciera
   * `if (fuentes.length)` le saldría justo lo contrario de lo que el usuario
   * pidió: preguntar a TODO el corpus en vez de a nada.
   *
   * Así que despejar es una antesala: mientras está despejado no se guarda nada,
   * y en cuanto se marca una fuente esa pasa a ser la selección. Si se cierra sin
   * elegir, queda lo que hubiera antes.
   */
  const limpiarTodas = useCallback(() => setDespejado(true), []);

  const toggleFuente = useCallback(
    (id: string) => {
      // Desde el estado despejado, la primera fuente que se marca ES la selección.
      if (despejado) {
        setDespejado(false);
        const value = allFuenteIds.length === 1 ? null : [id];
        setFuentesSel(value);
        writeFuentesSel(value);
        return;
      }
      const current = fuentesSel === null ? allFuenteIds : fuentesSel;
      const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
      // Quitar la última deja el modal despejado en vez de no hacer nada, que era
      // lo que la notaría leía como "no me deja" (#675).
      if (next.length === 0) {
        setDespejado(true);
        return;
      }
      const value = next.length === allFuenteIds.length ? null : next;
      setFuentesSel(value);
      writeFuentesSel(value);
    },
    [fuentesSel, allFuenteIds, despejado],
  );

  const toggleClase = useCallback(
    (clase: string) => {
      const current = clasesSel === null ? allClases : clasesSel;
      const next = current.includes(clase) ? current.filter((x) => x !== clase) : [...current, clase];
      if (next.length === 0) return;
      const value = next.length === allClases.length ? null : next;
      setClasesSel(value);
      writeClasesSel(value);
    },
    [clasesSel, allClases],
  );

  const toggleTema = (tema: string) => {
    const current = temasSel ?? [];
    const next = current.includes(tema) ? current.filter((x) => x !== tema) : [...current, tema];
    const value = next.length ? next : null;
    setTemasSel(value);
    writeTemasSel(value);
  };

  const resetAll = () => {
    setDespejado(false);
    setTemasSel(null);
    writeTemasSel(null);
    setFuentesSel(null);
    writeFuentesSel(null);
    setClasesSel(null);
    writeClasesSel(null);
  };

  const fmtFecha = (iso: string | null): string | null => {
    if (!iso) return null;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString();
  };

  if (!open) return null;

  // Agrupar por familia preservando el orden de llegada (el endpoint ordena por familia).
  const familias: { familia: string; fuentes: FuenteCatalogoDTO[] }[] = [];
  for (const c of cats ?? []) {
    let g = familias.find((x) => x.familia === c.familia);
    if (!g) {
      g = { familia: c.familia, fuentes: [] };
      familias.push(g);
    }
    g.fuentes.push(c);
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-lg bg-white shadow-xl dark:bg-gray-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b px-4 py-3 dark:border-gray-700">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-cyan-600" />
            <h3 className="text-sm font-semibold">{t("ui.fuentes.title")}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("ui.fuentes.done")}
            className="text-gray-400 hover:text-gray-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="px-4 pt-3 text-xs text-gray-500">{t("ui.fuentes.help")}</p>
        {despejado && (
          <p className="mx-4 mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {t("ui.fuentes.despejadoAviso")}
          </p>
        )}

        <div className="flex-1 overflow-y-auto px-4 py-3">
          {loading && <p className="text-xs text-gray-400">{t("ui.fuentes.loading")}</p>}
          {error && <p className="text-xs text-red-500">{error}</p>}
          {!loading && !error && familias.length === 0 && (
            <p className="text-xs text-gray-400">{t("ui.fuentes.empty")}</p>
          )}

          {/* #1131 — TEMAS: lo que trata el documento, sea de la clase que sea. Ninguno = no acota. */}
          {temas.length > 0 && (
            <div className="mb-4 rounded-md border border-cyan-100 bg-cyan-50/60 p-2.5 dark:border-gray-700 dark:bg-gray-900/30" data-testid="fuentes-temas">
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500">{t("ui.fuentes.temasTitulo")}</div>
              <p className="mb-2 text-[11px] text-gray-500">{t("ui.fuentes.temasHelp")}</p>
              <div className="flex flex-wrap gap-1.5">
                {temas.map((x) => {
                  const sel = (temasSel ?? []).includes(x.tema);
                  return (
                    <button
                      key={x.tema}
                      type="button"
                      onClick={() => toggleTema(x.tema)}
                      aria-pressed={sel}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-colors ${
                        sel ? "border-cyan-700 bg-cyan-700 text-white" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
                      }`}
                    >
                      {sel && <Check className="h-2.5 w-2.5 shrink-0" />}
                      <span>{t(`ui.mycobot.temas.${x.tema}`) || x.tema}</span>
                      <span className="opacity-70">{x.count.toLocaleString()}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {familias.map((g) => (
            <div key={g.familia} className="mb-4 last:mb-0">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                {familiaLabel(g.familia)}
              </div>
              <div className="space-y-2">
                {g.fuentes.map((f) => {
                  const fSel = isFuenteSel(f.id);
                  const fecha = fmtFecha(f.ultimaActualizacion);
                  return (
                    <div
                      key={f.id}
                      className={`rounded-md border p-2.5 transition-colors ${
                        fSel
                          ? "border-gray-200 dark:border-gray-700"
                          : "border-dashed border-gray-200 opacity-60 dark:border-gray-700"
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <button
                          type="button"
                          onClick={() => toggleFuente(f.id)}
                          aria-pressed={fSel}
                          aria-label={f.nombre}
                          className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                            fSel
                              ? "border-cyan-600 bg-cyan-600 text-white"
                              : "border-gray-300 dark:border-gray-600"
                          }`}
                        >
                          {fSel && <Check className="h-3 w-3" />}
                        </button>
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => toggleFuente(f.id)}
                            className="block w-full text-left text-sm font-medium leading-snug"
                          >
                            {f.nombre}
                          </button>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-gray-400">
                            <span className="inline-flex items-center gap-1">
                              <Database className="h-3 w-3" />
                              {t("ui.fuentes.docs", { n: f.docCount.toLocaleString() })}
                            </span>
                            {fecha && (
                              <span>{t("ui.fuentes.updated", { date: fecha })}</span>
                            )}
                          </div>
                          {/* Clases que aporta la fuente (segundo nivel de toggle). */}
                          {f.clases.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {f.clases.map((c) => {
                                const cSel = isClaseSel(c.clase);
                                const est = claseEstilo(c.clase);
                                return (
                                  <button
                                    key={c.clase}
                                    type="button"
                                    onClick={() => toggleClase(c.clase)}
                                    aria-pressed={cSel}
                                    disabled={!fSel}
                                    className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] transition-colors disabled:cursor-not-allowed ${
                                      cSel
                                        ? `${est.pastilla} ${est.borde} ring-1 ring-inset ring-current`
                                        : "border-gray-200 text-gray-400 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-700"
                                    }`}
                                  >
                                    {cSel ? (
                                      <Check className="h-2.5 w-2.5 shrink-0" />
                                    ) : (
                                      <Layers className="h-2.5 w-2.5 shrink-0 opacity-40" />
                                    )}
                                    <span>{claseLabel(c.clase)}</span>
                                    <span className="opacity-60">{c.count.toLocaleString()}</span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between border-t px-4 py-2.5 dark:border-gray-700">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={resetAll}
              className="text-xs text-gray-400 underline-offset-2 hover:text-gray-600 hover:underline"
            >
              {t("ui.fuentes.all")}
            </button>
            {/* #674 — Despejar de golpe para elegir a mano lo que interesa. */}
            <button
              type="button"
              onClick={limpiarTodas}
              disabled={despejado}
              className="text-xs text-gray-400 underline-offset-2 hover:text-gray-600 hover:underline disabled:opacity-40 disabled:no-underline"
            >
              {t("ui.fuentes.limpiarTodas")}
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-cyan-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-cyan-700"
          >
            {t("ui.fuentes.done")}
          </button>
        </div>
      </div>
    </div>
  );
}
