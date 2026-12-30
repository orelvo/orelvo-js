/** 內部用(不從 index 匯出):重複出現(第二次起)的 id。 */
export function repeatedIds(items: { id: string }[]): string[] {
  const seen = new Set<string>();
  const repeated: string[] = [];
  for (const { id } of items) {
    if (seen.has(id)) repeated.push(id);
    seen.add(id);
  }
  return repeated;
}
