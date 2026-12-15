import dotenvFlow from 'dotenv-flow';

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
  databaseUrl: string;
}

// 類型安全的配置物件
const configs: AppConfig = {
  // Fail closed: an unset NODE_ENV means production, never a dev convenience mode
  env: process.env.NODE_ENV || 'production',
  corsAllowAll: process.env.CORS_ALLOW_ALL === 'true',
  name: process.env.APP_NAME || 'starter-ts-fastify',
  version: process.env.APP_VERSION || '0.0.0',
  description: process.env.APP_DESCRIPTION || 'A Fastify TypeScript server',
  host: process.env.HOST || '0.0.0.0',
  port: parseInt(process.env.PORT || '3000', 10),
  tz: process.env.TZ,
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgresql://user:password@localhost:5432/workbench?options=-csearch_path=workbench',
};

/** True only for an explicitly set local/development/test NODE_ENV. */
export const isDevEnv = (env: string = configs.env): boolean =>
  env === 'local' || env === 'development' || env === 'test';

export { configs };
