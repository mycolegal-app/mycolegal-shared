// #1131 — Selección de TEMAS de la Biblioteca Legal (Aranceles, Fiscalidad…) que acotan a MycoBot.
// Los temas son ORTOGONALES a las clases: un documento tiene una clase y cero o varios temas. MycoBot
// recupera lo que esté en CUALQUIERA de los temas marcados (OR) y lo cruza en AND con clases y fuentes.
// Misma mecánica que clases y fuentes: COOKIE del dominio padre, compartida entre apps.
// Al revés que ellas, `null` = SIN tema (no acota), que es lo normal.

const COOKIE = 'mc_biblioteca_temas';
const MAX_AGE = 60 * 60 * 24 * 365; // 1 año

export const TEMAS_CHANGED_EVENT = 'mc:biblioteca-temas-changed';

function parentDomain(): string {
  if (typeof window === 'undefined') return '';
  const h = window.location.hostname;
  if (h === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(h)) return '';
  const parts = h.split('.');
  if (parts.length < 2) return '';
  return '.' + parts.slice(-2).join('.');
}

/** Temas marcados. `null` = ninguno (MycoBot no acota por tema). */
export function readTemasSel(): string[] | null {
  if (typeof document === 'undefined') return null;
  const m = document.cookie.match(new RegExp('(?:^|; )' + COOKIE + '=([^;]*)'));
  if (!m) return null;
  try {
    const arr = JSON.parse(decodeURIComponent(m[1]));
    return Array.isArray(arr) && arr.length ? arr.map(String) : null;
  } catch {
    return null;
  }
}

/** Guarda los temas; `null` o `[]` los quita (sin tema). */
export function writeTemasSel(temas: string[] | null): void {
  if (typeof document === 'undefined') return;
  const dom = parentDomain();
  const domAttr = dom ? `; domain=${dom}` : '';
  const secure = window.location.protocol === 'https:' ? '; secure' : '';
  if (!temas || temas.length === 0) {
    document.cookie = `${COOKIE}=; path=/${domAttr}; max-age=0; samesite=lax${secure}`;
  } else {
    const val = encodeURIComponent(JSON.stringify(temas));
    document.cookie = `${COOKIE}=${val}; path=/${domAttr}; max-age=${MAX_AGE}; samesite=lax${secure}`;
  }
  try {
    window.dispatchEvent(new CustomEvent(TEMAS_CHANGED_EVENT));
  } catch {
    /* SSR / entornos sin window */
  }
}
