import { describe, it, expect, vi, afterEach } from 'vitest';
import { feedbackPost } from './feedback';

const req = (body: unknown) => new Request('http://x/api/feedback', { method: 'POST', body: JSON.stringify(body) });
const base = { platformUrl: 'http://platform/', serviceKey: 'k', app: 'notaria' };
const sesion = async () => ({ orgId: 'o1', userId: 'u1' });

afterEach(() => vi.unstubAllGlobals());

describe('feedbackPost', () => {
  it('sin sesión → 401 y no llama a platform', async () => {
    const f = vi.fn(); vi.stubGlobal('fetch', f);
    const r = await feedbackPost({ ...base, sesion: async () => { throw new Error('No valid session'); } })(req({ tipo: 'app', rating: 5 }));
    expect(r.status).toBe(401); expect(f).not.toHaveBeenCalled();
  });
  it('rating fuera de 1–5 → 422', async () => {
    vi.stubGlobal('fetch', vi.fn());
    expect((await feedbackPost({ ...base, sesion })(req({ tipo: 'app', rating: 6 }))).status).toBe(422);
    expect((await feedbackPost({ ...base, sesion })(req({ tipo: 'app', rating: 2.5 }))).status).toBe(422);
  });
  it('sin tipo → 422', async () => {
    vi.stubGlobal('fetch', vi.fn());
    expect((await feedbackPost({ ...base, sesion })(req({ rating: 3 }))).status).toBe(422);
  });
  it('orgId/userId salen de la sesión, no del cuerpo', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ data: { id: 'f1' } }), { status: 200 }));
    vi.stubGlobal('fetch', f);
    const r = await feedbackPost({ ...base, sesion })(req({ tipo: 'app', rating: 4, comentario: '  lento ', orgId: 'otra', userId: 'otro' }));
    expect(r.status).toBe(200);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://platform/internal/feedback');
    const enviado = JSON.parse(init.body as string);
    expect(enviado).toMatchObject({ orgId: 'o1', userId: 'u1', app: 'notaria', tipo: 'app', rating: 4, comentario: 'lento' });
    expect((init.headers as Record<string, string>)['X-Service-Key']).toBe('k');
  });
  it('platform falla → 502', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x', { status: 500 })));
    expect((await feedbackPost({ ...base, sesion })(req({ tipo: 'app', rating: 5 }))).status).toBe(502);
  });
});
