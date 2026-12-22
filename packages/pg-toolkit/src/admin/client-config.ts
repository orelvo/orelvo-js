import type { ClientConfig } from 'pg';
import { parse } from 'pg-connection-string';

/**
 * The pg config for a connection string, with every parameter (TLS, options, timeouts, …) kept.
 *
 * `toClientConfig` is not used because it drops string `ssl` values such as `ssl=no-verify`,
 * which means plaintext. pg itself turns TLS on for any other string and then throws inside a
 * socket handler, so those become the boolean they stand for; an unknown one keeps TLS on.
 */
export function toPgConfig(connectionString: string): ClientConfig {
  const config = parse(connectionString);
  let { ssl } = config;
  if (typeof ssl === 'string' && ssl !== '' && ssl !== 'no-verify') {
    ssl = ssl !== 'false' && ssl !== 'disable';
  }
  return {
    ...config,
    host: config.host ?? undefined,
    port: config.port ? Number(config.port) : undefined,
    database: config.database ?? undefined,
    ssl,
  } as ClientConfig;
}
