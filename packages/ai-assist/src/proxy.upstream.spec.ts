// @vitest-environment node
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAiProxyHandler } from './proxy';

// The upstream is a real local HTTP server: a mocked fetch cannot show that a dropped
// connection or a cancelled request behaves as intended.
let server: Server | undefined;

async function listen(listener: RequestListener): Promise<string> {
  const s = createServer(listener);
  server = s;
  await new Promise<void>((resolve) => s.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}/v1`;
}

async function close(): Promise<void> {
  const s = server;
  server = undefined;
  s?.closeAllConnections();
  await new Promise<void>((resolve) => (s ? s.close(() => resolve()) : resolve()));
}

const handlerFor = (baseUrl: string, apiKey = 'sk-server') =>
  createAiProxyHandler({ getServerSettings: () => ({ baseUrl, apiKey, model: 'm' }) });

const post = (signal?: AbortSignal) =>
  new Request('http://app.local/api/ai', {
    method: 'POST',
    body: JSON.stringify({ messages: [], stream: true }),
    signal,
  });

const logged = vi.spyOn(console, 'error');
beforeEach(() => {
  logged.mockReset();
});
afterEach(close);

describe('createAiProxyHandler against a real upstream', () => {
  it('answers 502 when the upstream drops the connection', async () => {
    const res = await handlerFor(await listen((r) => r.socket.destroy()))(post());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'ai upstream unreachable' });
    expect(logged).toHaveBeenCalledTimes(1);
  });

  it('answers 502 when nothing listens there, without telling the client the address', async () => {
    const baseUrl = await listen(() => {});
    await close();
    const res = await handlerFor(baseUrl)(post());
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain('127.0.0.1');
  });

  it('does not log the key when it cannot be sent as a header', async () => {
    const res = await handlerFor('http://127.0.0.1:9/v1', 'sk-secret\nx')(post());
    expect(res.status).toBe(502);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(logged.mock.calls[0]!.map(String).join(' ')).not.toContain('sk-secret');
  });

  it('cancels the upstream request when the client goes away before the answer', async () => {
    let arrived!: () => void;
    let closed!: () => void;
    const upstreamArrived = new Promise<void>((r) => (arrived = r));
    const upstreamClosed = new Promise<void>((r) => (closed = r));
    const baseUrl = await listen((_r, res) => {
      res.on('close', closed);
      arrived();
    });
    const ctl = new AbortController();
    const pending = handlerFor(baseUrl)(post(ctl.signal));
    await upstreamArrived;
    ctl.abort();
    await upstreamClosed;
    await pending;
    expect(logged).not.toHaveBeenCalled(); // a cancel is not an upstream failure
  });

  it('cancels the upstream request when the client goes away mid-stream', async () => {
    let closed!: () => void;
    const upstreamClosed = new Promise<void>((r) => (closed = r));
    const baseUrl = await listen((_r, res) => {
      res.on('close', closed);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write('data: {"choices":[{"delta":{"content":"x"}}]}\n\n');
    });
    const ctl = new AbortController();
    const res = await handlerFor(baseUrl)(post(ctl.signal));
    const reader = res.body!.getReader();
    expect(new TextDecoder().decode((await reader.read()).value)).toContain('"x"');
    ctl.abort();
    await upstreamClosed;
    await expect(reader.read()).rejects.toThrow();
  });
});
