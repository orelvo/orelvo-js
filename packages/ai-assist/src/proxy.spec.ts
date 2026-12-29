import { afterEach, describe, expect, it, vi } from 'vitest';

import { createAiProxyHandler, type AiProxyOptions } from './proxy';

const SETTINGS = {
  baseUrl: 'http://gw.local/v1',
  apiKey: 'sk-server',
  model: 'server-model',
};

function req(body: unknown) {
  return new Request('http://app.local/api/ai/chat/completions', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('createAiProxyHandler', () => {
  it('forwards to the gateway with server auth and overrides the model', async () => {
    const upstream = new Response(
      JSON.stringify({ choices: [{ message: { content: 'hi' } }] }),
      {
        status: 200,
        headers: { 'content-type': 'application/json' },
      },
    );
    const fetchMock = vi.fn().mockResolvedValue(upstream);
    vi.stubGlobal('fetch', fetchMock);
    const handler = createAiProxyHandler({ getServerSettings: () => SETTINGS });
    const res = await handler(
      req({ model: 'client-suggested', messages: [{ role: 'system', content: 's' }] }),
    );
    expect(res.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://gw.local/v1/chat/completions');
    expect((init.headers as Record<string, string>).Authorization).toBe(
      'Bearer sk-server',
    );
    const sent = JSON.parse(init.body as string);
    expect(sent.model).toBe('server-model'); // server wins over client suggestion
  });

  it('returns 501 (no fetch) when getServerSettings yields null', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const handler = createAiProxyHandler({ getServerSettings: () => null });
    const res = await handler(req({ messages: [] }));
    expect(res.status).toBe(501);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('passes upstream status and streaming content-type straight through', async () => {
    const upstream = new Response('data: {"choices":[{"delta":{"content":"x"}}]}\n', {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(upstream));
    const handler = createAiProxyHandler({ getServerSettings: () => SETTINGS });
    const res = await handler(req({ stream: true, messages: [] }));
    expect(res.headers.get('content-type')).toBe('text/event-stream');
    expect(await res.text()).toContain('delta');
  });

  describe('what it lets through', () => {
    const setup = (opts: Partial<AiProxyOptions> = {}) => {
      const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);
      return {
        fetchMock,
        handler: createAiProxyHandler({ getServerSettings: () => SETTINGS, ...opts }),
        sent: () => JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string),
      };
    };
    const post = (body: string) => new Request('http://app.local/api/ai', { method: 'POST', body });

    it.each(['GET', 'PUT', 'DELETE'])('answers %s with 405', async (method) => {
      const { handler, fetchMock } = setup();
      const res = await handler(new Request('http://app.local/api/ai', { method }));
      expect(res.status).toBe(405);
      expect(res.headers.get('allow')).toBe('POST');
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each([
      ['malformed JSON', '{"messages":['],
      ['an empty body', ''],
      ['an array', '[1,2]'],
      ['null', 'null'],
      ['a string', '"hi"'],
      ['no messages', '{}'],
      ['messages that are not a list', '{"messages":"hi"}'],
    ])('answers %s with 400', async (_name, body) => {
      const { handler, fetchMock } = setup();
      expect((await handler(post(body))).status).toBe(400);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each(['max_tokens', 'n', 'tools', '__proto__', 'constructor'])(
      'refuses the field %s and names it',
      async (field) => {
        const { handler, fetchMock } = setup();
        const res = await handler(post(`{"messages":[],"${field}":1}`));
        expect(res.status).toBe(400);
        expect(((await res.json()) as { error: string }).error).toContain(field);
        expect(fetchMock).not.toHaveBeenCalled();
      },
    );

    it('forwards everything createAiClient sends', async () => {
      const { handler, sent } = setup();
      const body = { messages: [], stream: true, response_format: { type: 'json_object' } };
      expect((await handler(req({ ...body, model: 'x' }))).status).toBe(200);
      expect(sent()).toEqual({ ...body, model: 'server-model' });
    });

    it('allowedFields replaces the default list, and never lets the client pick the model', async () => {
      const { handler, sent } = setup({ allowedFields: ['messages', 'temperature', 'model'] });
      expect((await handler(req({ messages: [], temperature: 0, model: 'x' }))).status).toBe(200);
      expect(sent()).toEqual({ messages: [], temperature: 0, model: 'server-model' });
      expect((await handler(req({ messages: [], stream: true }))).status).toBe(400);
    });

    it('answers a body over maxBodyBytes with 413, counting bytes and not characters', async () => {
      const body = JSON.stringify({ messages: ['字'.repeat(10)] });
      const bytes = new TextEncoder().encode(body).byteLength;
      expect((await setup({ maxBodyBytes: bytes }).handler(post(body))).status).toBe(200);
      const { handler, fetchMock } = setup({ maxBodyBytes: bytes - 1 });
      expect((await handler(post(body))).status).toBe(413);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('has a size limit by default', async () => {
      const { handler } = setup();
      expect((await handler(req({ messages: ['x'.repeat(300 * 1024)] }))).status).toBe(413);
    });

    it.each([0, -1, NaN])('refuses maxBodyBytes %s, which would switch the limit off or block all', (maxBodyBytes) => {
      expect(() => setup({ maxBodyBytes })).toThrow(RangeError);
    });
  });
});
