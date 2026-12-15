import dotenvFlow from 'dotenv-flow';
import pkg from '../package.json';

// 載入環境變數
const flowEnv = dotenvFlow.config({
  node_env: process.env.NODE_ENV,
  default_node_env: 'production',
}).parsed;

process.env = {
  ...process.env,
  ...flowEnv,
};

// 應用程式配置介面
export interface AppConfig {
  env: string;
  corsAllowAll: boolean;
  name: string;
  version: string;
  description: string;
  host: string;
  port: number;
  tz?: string;
}

// 類型安全的配置物件
const configs: AppConfig = {
  // Fail closed: an unset NODE_ENV means production, never a dev convenience mode
  env: process.env.NODE_ENV || 'production',
  corsAllowAll: process.env.CORS_ALLOW_ALL === 'true',
  name: pkg.name || 'starter-ts-fastify',
  version: pkg.version || '0.0.0',
  description: pkg.description || 'A Fastify TypeScript server',
  host: process.env.HOST || '0.0.0.0',
  port: parseInt(process.env.PORT || '3000', 10),
  tz: process.env.TZ,
};

/** True only for an explicitly set local/development/test NODE_ENV. */
export const isDevEnv = (env: string = configs.env): boolean =>
  env === 'local' || env === 'development' || env === 'test';

export { configs };
