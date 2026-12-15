import { afterEach, describe, expect, it, vi } from 'vitest';

describe('configs', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.doUnmock('dotenv-flow');
    vi.resetModules();
  });

  it('runs under NODE_ENV=test in vitest', async () => {
    const { configs, isDevEnv } = await import('./configs');
    expect(configs.env).toBe('test');
    expect(isDevEnv()).toBe(true);
  });

  it('defaults env to production when NODE_ENV is unset (fail closed)', async () => {
    // keep a developer's local .env files out of the result
    vi.doMock('dotenv-flow', () => ({ default: { config: () => ({ parsed: {} }) } }));
    vi.stubEnv('NODE_ENV', undefined);
    vi.stubEnv('CORS_ALLOW_ALL', undefined);
    const { configs, isDevEnv } = await import('./configs');
    expect(configs.env).toBe('production');
    expect(configs.corsAllowAll).toBe(false);
    expect(isDevEnv()).toBe(false);
  });

  it('treats only explicit local/development/test as dev', async () => {
    const { isDevEnv } = await import('./configs');
    expect(['local', 'development', 'test'].map((e) => isDevEnv(e))).toEqual([
      true,
      true,
      true,
    ]);
    expect(['production', 'staging', ''].map((e) => isDevEnv(e))).toEqual([
      false,
      false,
      false,
    ]);
  });
});
