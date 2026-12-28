// 不用 \s：它還包含 NBSP 等字元，伺服器不當成空白
const ARGUMENT = /(?:\\[\s\S]|[^\\ \t\n\v\f\r])+/g;
const SCHEMA =
  /[ \t\n\v\f\r]*(?:"((?:[^"]|"")*)"|([^", \t\n\v\f\r][^, \t\n\v\f\r]*))[ \t\n\v\f\r]*(,|$)/y;

/** 與伺服器相同的切法：以空白分隔，反斜線保留下一個字元 */
function splitOptions(options: string): string[] {
  return (options.match(ARGUMENT) ?? []).map((arg) => arg.replace(/\\([\s\S])/g, '$1'));
}

/** 解析 schema 清單：加引號的保留原樣，沒加引號的轉小寫（只轉 ASCII，與伺服器相同） */
function splitSchemas(list: string): string[] {
  const schemas: string[] = [];
  if (list.trim() === '') return schemas;

  SCHEMA.lastIndex = 0;
  let separator = ',';
  while (separator === ',') {
    const match = SCHEMA.exec(list);
    if (!match) {
      throw new Error(
        `Invalid search_path in options: ${list} (escape a space inside a name with a backslash)`,
      );
    }
    const [, quoted, plain] = match as (string | undefined)[];
    schemas.push(
      quoted?.replace(/""/g, '"') ??
        (plain ?? '').replace(/[A-Z]/g, (letter) => letter.toLowerCase()),
    );
    separator = match[3];
  }
  return schemas.filter(Boolean);
}

/**
 * 從 options 解析 search_path，規則與 PostgreSQL 伺服器相同
 * 支援：
 *   -c search_path=a,b
 *   -csearch_path=a,b
 *   --search_path=a,b
 *   -c search_path="MySchema","My\ Schema"
 * 重複設定時以最後一個為準。清單格式錯誤（伺服器會拒絕連線）時丟錯。
 */
export function getOptionsSchemas(options?: string): string[] {
  const args = splitOptions(options ?? '');
  let list = '';
  for (let i = 0; i < args.length; i++) {
    const setting = args[i] === '-c' ? args[++i] : args[i].replace(/^(?:-c|--)/, '');
    list = setting?.match(/^search[-_]path=([\s\S]*)$/i)?.[1] ?? list;
  }
  return splitSchemas(list);
}
