// Cliente del servicio de OCR compartido de platform (`POST /internal/ocr`).
//
// La app/servidor delega en platform el "leer texto de un escaneo" (PDF sin capa
// de texto o imagen) vía visión de Gemini. Así ninguna app embebe el acceso a
// Vertex. (Movido desde @mycolegal-app/sharedlib/ocr-client al consolidar la
// extracción de texto en @mycolegal-app/text-extract.)
//
// Uso (server-side): pasar `PLATFORM_INTERNAL_URL` + `APPS_REGISTER_SECRET` (los
// mismos que ya usa la app para otros inter de platform) y los bytes del documento.

export interface OcrViaPlatformArgs {
  /** URL interna de platform (p.ej. `PLATFORM_INTERNAL_URL`/`PLATFORM_SERVICE_URL`). */
  platformUrl: string;
  /** Clave de servicio (`APPS_REGISTER_SECRET`), va como `X-Service-Key`. */
  serviceKey: string;
  /** Bytes del documento (Uint8Array; un Buffer también lo es). */
  bytes: Uint8Array;
  /** MIME, p.ej. 'application/pdf' o 'image/jpeg'. Default 'application/pdf'. */
  mimeType?: string;
  /**
   * Organización a la que imputar el COSTE de los tokens del OCR. No cobra nada
   * —el OCR es gratuito para el cliente— pero sin esto el consumo se acumula
   * como coste de plataforma y la rentabilidad de esa notaría sale mejor de lo
   * que es. Pásalo siempre que el documento sea de un cliente; omítelo sólo
   * cuando el trabajo sea realmente de plataforma (ingesta del corpus común).
   */
  orgId?: string | null;
  /**
   * 0.3.2 — Cobrar el OCR a `orgId` con una acción medida por TOKENS de la app
   * llamante (p. ej. `{ app: 'consultor', actionKey: 'consultor:mycobot_adjunto_ocr' }`
   * para los documentos que el usuario adjunta al chat de MycoBot). Sin esto el OCR
   * solo se mide. Platform lo ignora si la acción no existe, no está activa o no
   * es de tokens, y si no hay `orgId`.
   */
  cobrarComo?: OcrCobro | null;
}

export interface OcrCobro {
  app: string;
  actionKey: string;
}

/**
 * Transcribe un documento escaneado a texto llamando al servicio de platform.
 * Devuelve `null` si platform no tiene OCR configurado (503, degradación suave)
 * o si no hay `platformUrl`/`serviceKey`. Lanza ante otros errores del servicio.
 */
export async function ocrViaPlatform(args: OcrViaPlatformArgs): Promise<{ texto: string; chars: number } | null> {
  if (!args.platformUrl || !args.serviceKey) return null;
  const base = args.platformUrl.replace(/\/+$/, '');
  const base64 = Buffer.from(args.bytes).toString('base64');
  const res = await fetch(`${base}/internal/ocr`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Service-Key': args.serviceKey },
    body: JSON.stringify({
      base64,
      mimeType: args.mimeType ?? 'application/pdf',
      ...(args.orgId ? { orgId: args.orgId } : {}),
      ...(args.orgId && args.cobrarComo ? { cobrarComo: args.cobrarComo } : {}),
    }),
  });
  if (res.status === 503) return null; // OCR no configurado en ese entorno → degrada
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Servicio OCR de platform devolvió ${res.status}: ${text.slice(0, 200)}`);
  }
  const data = (await res.json()) as { texto?: string; chars?: number };
  return { texto: data.texto ?? '', chars: data.chars ?? (data.texto ?? '').length };
}
