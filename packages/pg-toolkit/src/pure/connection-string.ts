import { parse } from 'pg-connection-string';
import { quoteIdent } from './identifier';
import { getOptionsSchemas } from './options';

function buildSearchPathOption(schema: string): string {
  // 沒加引號的名稱會被伺服器轉成小寫；options 以空白分隔，反斜線是跳脫字元
  const name = /^[a-z_][a-z0-9_]*$/.test(schema) ? schema : quoteIdent(schema);
  return `-c search_path=${name.replace(/[\\\s]/g, '\\$&')}`;
}

function mergeOptions(existing: string | undefined, schema: string): string {
  const add = buildSearchPathOption(schema);
  return existing && existing.trim() ? `${existing.trim()} ${add}` : add;
}

export function getConnectionStringInfo(
  connectionString: string,
  targetSchema?: string,
): {
  finalConnectionString: string;
  finalSchema: string;
  optionsSchemas: string[];
  hasSearchPath: boolean;
} {
  const config = parse(connectionString);
  // Only `postgres://` URLs can have their query params read/rewritten. A libpq
  // keyword/value DSN (`host=... dbname=...`) or an empty string is not a URL —
  // fall back to the parsed config and leave the string untouched.
  let url: URL | null = null;
  try {
    url = new URL(connectionString);
  } catch {
    url = null;
  }

  // 這裡拿到的 options **是 decode 後的字串**（例如 "-c search_path=prisma_test"）
  const options = url?.searchParams.get('options') ?? config.options ?? undefined;

  const optionsSchemas = getOptionsSchemas(options);
  const hasSearchPath = optionsSchemas.length > 0;

  const schemaParam = url?.searchParams.get('schema') || undefined;

  // `$user` 代表登入角色的名稱，不是 schema 名稱
  const searchPathSchema = optionsSchemas.find((schema) => schema !== '$user');

  // options search_path > schema param > targetSchema > public
  const finalSchema = searchPathSchema ?? schemaParam ?? (targetSchema || 'public');

  // URL rewriting is only possible for URL connection strings.
  if (url) {
    // (1) 有 schema，沒 search_path → 補 options
    if (!hasSearchPath && finalSchema !== 'public') {
      const merged = mergeOptions(options, finalSchema);
      // ✅ 不要 encodeURIComponent，URLSearchParams 會自動處理
      url.searchParams.set('options', merged);
    }

    // (2) 有 search_path，沒 schema → 補 schema
    if (!schemaParam && searchPathSchema) {
      url.searchParams.set('schema', searchPathSchema);
    }
  }

  const finalConnectionString = url ? url.toString() : connectionString;

  return {
    optionsSchemas,
    finalSchema,
    finalConnectionString,
    hasSearchPath,
  };
}
