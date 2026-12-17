import { describe, expect, it } from 'vitest';
import { parseDataResourceMeta, dataFieldMetaSchema, requestMetaSchema } from './schema';

const field = (over: object = {}) => ({ key: 'name', label: 'Name', dataType: 'string', ...over });

describe('parseDataResourceMeta', () => {
  it('accepts a minimal fields-only meta', () => {
    expect(() => parseDataResourceMeta({ fields: [field()] })).not.toThrow();
  });

  it('accepts a full remote meta (all three pagination strategies)', () => {
    const paginations = [
      { strategy: 'offset', limitParam: 'limit', offsetParam: 'offset' },
      { strategy: 'page', pageParam: 'page', pageSizeParam: 'size', firstPage: 0 },
      { strategy: 'cursor', cursorParam: 'cursor', limitParam: 'limit' },
    ];
    for (const pagination of paginations) {
      expect(() => parseDataResourceMeta({
        fields: [field({ dataType: 'numeric', format: 'currency', sortable: true })],
        request: { endpoint: '/api/items', pagination, sort: { style: 'single', param: 'sort', encoding: 'colon' } },
        response: { rowsPath: 'data.items', totalPath: 'data.total' },
      })).not.toThrow();
    }
  });

  it('rejects format incompatible with dataType', () => {
    expect(() => parseDataResourceMeta({ fields: [field({ dataType: 'string', format: 'currency' })] })).toThrow();
    expect(() => parseDataResourceMeta({ fields: [field({ dataType: 'numeric', format: 'datetime' })] })).toThrow();
    expect(() => parseDataResourceMeta({ fields: [field({ dataType: 'boolean', format: 'integer' })] })).toThrow();
  });

  it('rejects unknown pagination strategy and empty field key', () => {
    expect(() => parseDataResourceMeta({ fields: [field({ key: '' })] })).toThrow();
    expect(() => parseDataResourceMeta({
      fields: [field()],
      request: { endpoint: '/x', pagination: { strategy: 'scroll' } },
    })).toThrow();
  });
});

describe('filter contract (kind + FilterRequestMeta)', () => {
  it('accepts kind column/jsonb on a field and rejects other values', () => {
    const base = { key: 'price', label: 'Price', dataType: 'numeric' };
    expect(() => dataFieldMetaSchema.parse({ ...base, kind: 'column' })).not.toThrow();
    expect(() => dataFieldMetaSchema.parse({ ...base, kind: 'jsonb' })).not.toThrow();
    expect(() => dataFieldMetaSchema.parse({ ...base, kind: 'json' })).toThrow();
  });

  it('accepts request.filter with style pg and a non-empty param, rejects otherwise', () => {
    const base = {
      endpoint: '/api/items',
      pagination: { strategy: 'offset', limitParam: 'limit', offsetParam: 'offset' },
    };
    expect(() => requestMetaSchema.parse({ ...base, filter: { style: 'pg', param: 'filter' } })).not.toThrow();
    expect(() => requestMetaSchema.parse({ ...base, filter: { style: 'sql', param: 'filter' } })).toThrow();
    expect(() => requestMetaSchema.parse({ ...base, filter: { style: 'pg', param: '' } })).toThrow();
  });
});

describe('request parameter names', () => {
  const pagination = { strategy: 'page', pageParam: 'page', pageSizeParam: 'size' };
  const parse = (extra: object) => requestMetaSchema.safeParse({ endpoint: '/x', pagination, ...extra });

  it('accepts distinct names', () => {
    expect(parse({ sort: { style: 'split', fieldParam: 'by', dirParam: 'dir' }, filter: { style: 'pg', param: 'q' } }).success).toBe(true);
  });

  it('rejects empty, reserved and duplicate names', () => {
    expect(parse({ pagination: { ...pagination, pageParam: '' } }).success).toBe(false);
    expect(parse({ pagination: { ...pagination, pageParam: '__proto__' } }).success).toBe(false);
    expect(parse({ pagination: { ...pagination, pageSizeParam: 'page' } }).success).toBe(false);
    expect(parse({ filter: { style: 'pg', param: 'page' } }).error?.issues[0]?.path).toEqual(['filter', 'param']);
  });
});
