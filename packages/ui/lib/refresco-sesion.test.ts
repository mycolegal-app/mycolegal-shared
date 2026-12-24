import { afterEach, describe, expect, it, vi } from 'vitest';
import { _reiniciarRefrescoSesion, cuerpoReenviable, refrescarSesion } from './refresco-sesion';

afterEach(() => _reiniciarRefrescoSesion());

describe('refrescarSesion (#1191)', () => {
  it('un solo POST /api/auth/refresh aunque lo pidan varios a la vez', async () => {
    let soltar!: (r: Response) => void;
    const f = vi.fn(() => new Promise<Response>((res) => { soltar = res; }));
    const a = refrescarSesion(f);
    const b = refrescarSesion(f);
    expect(f).toHaveBeenCalledTimes(1);
    expect(f).toHaveBeenCalledWith('/api/auth/refresh', expect.objectContaining({ method: 'POST' }));
    soltar(new Response(null, { status: 200 }));
    await expect(a).resolves.toBe(true);
    await expect(b).resolves.toBe(true);
  });

  it('acabado uno, el siguiente vuelve a pedir', async () => {
    const f = vi.fn(async () => new Response(null, { status: 200 }));
    await refrescarSesion(f);
    await refrescarSesion(f);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('401 o error de red → false, sin lanzar', async () => {
    await expect(refrescarSesion(async () => new Response(null, { status: 401 }))).resolves.toBe(false);
    await expect(refrescarSesion(async () => { throw new Error('red'); })).resolves.toBe(false);
  });
});

describe('cuerpoReenviable', () => {
  it('sin cuerpo, texto o FormData sí; stream no', () => {
    expect(cuerpoReenviable()).toBe(true);
    expect(cuerpoReenviable({ body: '{"a":1}' })).toBe(true);
    expect(cuerpoReenviable({ body: new FormData() })).toBe(true);
    expect(cuerpoReenviable({ body: new ReadableStream() })).toBe(false);
  });
});
