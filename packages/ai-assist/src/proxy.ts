import type { AiSettings } from './types';

/** What `createAiClient` sends, besides `model`. */
const DEFAULT_ALLOWED_FIELDS = ['messages', 'stream', 'response_format'];
const DEFAULT_MAX_BODY_BYTES = 256 * 1024;

export interface AiProxyOptions {
  /** 由呼叫端提供 server 端連線設定（通常讀 env / secret）。回 null → 停用（501）。 */
  getServerSettings: (req: Request) => Promise<AiSettings | null> | AiSettings | null;
  /**
   * Body fields a client may send; any other field is answered with 400. Replaces the
   * default `['messages', 'stream', 'response_format']`. `model` is always accepted and
   * always overwritten with the server's.
   */
  allowedFields?: readonly string[];
  /** Largest request body, in bytes; a larger one is answered with 413. Default 262144 (256 KiB). */
  maxBodyBytes?: number;
}

const jsonError = (status: number, error: string, headers?: Record<string, string>) =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

/** The body as text, or null as soon as it exceeds `maxBytes` (the rest is not read). */
async function readText(req: Request, maxBytes: number): Promise<string | null> {
  if (!req.body) return '';
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > maxBytes) {
      void reader.cancel().catch(() => {});
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** framework-agnostic 代理：吃標準 Request、檢查方法／大小／欄位後，以 server 端 key + model 轉發至
 *  gateway、原樣回傳（含 SSE 串流 body passthrough）。掛進 Next route handler / Fastify / 任何
 *  fetch-style 後端即成 proxy。前端 client 走 proxy 時以 noAuth 打 /api/ai，body 為標準 OpenAI 形狀。
 *  It does not know who is calling: check the session and the rate limit before it. */
export function createAiProxyHandler(
  opts: AiProxyOptions,
): (req: Request) => Promise<Response> {
  const allowed = new Set([...(opts.allowedFields ?? DEFAULT_ALLOWED_FIELDS), 'model']);
  const maxBodyBytes = opts.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  // `size > NaN` is never true, which would silently switch the limit off.
  if (!(maxBodyBytes > 0)) {
    throw new RangeError('[ai-assist] maxBodyBytes must be a positive number');
  }

  return async (req: Request): Promise<Response> => {
    if (req.method !== 'POST') return jsonError(405, 'method not allowed', { allow: 'POST' });
    const settings = await opts.getServerSettings(req);
    if (!settings) return jsonError(501, 'ai proxy not configured');

    let body: unknown;
    try {
      const text = await readText(req, maxBodyBytes);
      if (text === null) return jsonError(413, `body is larger than ${maxBodyBytes} bytes`);
      body = JSON.parse(text);
    } catch {
      return jsonError(400, 'body is not valid JSON');
    }
    if (typeof body !== 'object' || !Array.isArray((body as { messages?: unknown } | null)?.messages)) {
      return jsonError(400, 'body must be an object with a messages array');
    }
    const refused = Object.keys(body as object).find((key) => !allowed.has(key));
    if (refused !== undefined) return jsonError(400, `field "${refused}" is not allowed`);

    let upstream: Response;
    try {
      upstream = await fetch(`${settings.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: `Bearer ${settings.apiKey}`,
        },
        body: JSON.stringify({ ...body, model: settings.model }), // server model wins
        signal: req.signal, // client gone → stop paying for the answer
      });
    } catch (e) {
      if (!req.signal.aborted) {
        // Not the message: fetch quotes a malformed Authorization header, key included.
        const reason = e instanceof Error ? (e.cause ?? e.name) : typeof e;
        console.error('[ai-assist] upstream request failed:', reason);
      }
      return jsonError(502, 'ai upstream unreachable');
    }
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        'content-type': upstream.headers.get('content-type') ?? 'application/json',
      },
    });
  };
}
