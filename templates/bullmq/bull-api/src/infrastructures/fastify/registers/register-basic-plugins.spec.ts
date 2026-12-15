import Fastify from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { configs } from '@/configs';
import { registerBasicPlugins } from './register-basic-plugins';

const original = { ...configs };

async function allowOriginHeader(origin: string) {
  const app = Fastify();
  await registerBasicPlugins(app);
  app.get('/', () => 'ok');
  const res = await app.inject({ method: 'GET', url: '/', headers: { origin } });
  await app.close();
  return res.headers['access-control-allow-origin'];
}

describe('registerBasicPlugins CORS', () => {
  afterEach(() => {
    Object.assign(configs, original);
    vi.unstubAllEnvs();
  });

  it('rejects an unlisted origin outside dev without CORS_ALLOW_ALL', async () => {
    vi.stubEnv('ALLOWED_ORIGINS', 'https://app.example');
    Object.assign(configs, { env: 'production', corsAllowAll: false });
    expect(await allowOriginHeader('https://evil.example')).toBeUndefined();
    expect(await allowOriginHeader('https://app.example')).toBe('https://app.example');
  });

  it('allows every origin when CORS_ALLOW_ALL is set', async () => {
    Object.assign(configs, { env: 'production', corsAllowAll: true });
    expect(await allowOriginHeader('https://evil.example')).toBe('https://evil.example');
  });

  it('allows every origin for an explicit dev NODE_ENV', async () => {
    Object.assign(configs, { env: 'development', corsAllowAll: false });
    expect(await allowOriginHeader('https://evil.example')).toBe('https://evil.example');
  });
});
