import { describe, it, expect } from 'vitest';
import { matchAndMapAsync } from './matchAndMapAsync';
import { matchAndMap } from './matchAndMap';
import { matchQueryAsync } from './compileMatchQuery';
import { aliasData, aliasFilter } from '../alias';
import type { FilterMappingMetadata } from './matchAndMap';

const aliceFilter: FilterMappingMetadata['filter'] = {
  logic: 'and',
  filters: [{ field: 'data.name', dataType: 'string', operator: 'eq', value: 'alice' }],
};

describe('matchAndMapAsync', () => {
  it('computes an "=" mapping value (the BPM times case)', async () => {
    const result = await matchAndMapAsync<{ name: string; bonus: number }>(
      [{ name: 'alice', qty: 3 }],
      [{ filter: aliceFilter, mappings: [{ key: 'bonus', type: 'value', value: '=500 * data.qty' }] }],
    );
    expect(result).toHaveLength(1);
    expect(result[0].bonus).toBe(1500);
  });
  it('computes aggregates over the row', async () => {
    const result = await matchAndMapAsync<{ name: string; total: number }>(
      [{ name: 'alice', items: [{ amount: 100 }, { amount: 250 }] }],
      [{ filter: aliceFilter, mappings: [{ key: 'total', type: 'value', value: '=$sum(data.items.amount) * 2' }] }],
    );
    expect(result[0].total).toBe(700);
  });
  it('plain literal mappings and legacy ${} aliases still work', async () => {
    const result = await matchAndMapAsync<{ name: string; tag: string; copy: unknown }>(
      [{ name: 'alice', qty: 9 }],
      [{ filter: aliceFilter, mappings: [
        { key: 'tag', type: 'value', value: 'fixed' },
        { key: 'copy', type: 'value', value: '${data.qty}' },
      ] }],
    );
    expect(result[0].tag).toBe('fixed');
    expect(result[0].copy).toBe(9);
  });
  it('supports an "=" slot inside the FILTER too', async () => {
    const result = await matchAndMapAsync<{ name: string }>(
      [
        { name: 'a', items: [{ amount: 900 }, { amount: 200 }] },
        { name: 'b', items: [{ amount: 1 }] },
      ],
      [{ filter: {
        logic: 'and',
        filters: [{ field: '=$sum(data.items.amount)', dataType: 'numeric', operator: 'gt', value: 1000 } as never],
      } }],
    );
    expect(result.map((r) => r.name)).toEqual(['a']);
  });
  it('does not mutate caller input and dedupes by source row', async () => {
    const input = [{ name: 'alice', qty: 1 }];
    const result = await matchAndMapAsync(
      input,
      [
        { filter: aliceFilter, mappings: [{ key: 'bonus', type: 'value', value: '=1 * data.qty' }] },
        { filter: aliceFilter, mappings: [{ key: 'bonus', type: 'value', value: '=2 * data.qty' }] },
      ],
    );
    expect(input[0]).toEqual({ name: 'alice', qty: 1 });
    expect(result).toHaveLength(1);
    expect((result[0] as { bonus: number }).bonus).toBe(2); // last mapping wins
  });
});

describe('a placeholder in a filter only ever supplies data', () => {
  const rows = [{ owner: 'ann' }, { owner: '=data.owner' }];
  type Filter = FilterMappingMetadata['filter'];
  const both = async (filter: unknown, exData: Record<string, unknown>, data: Record<string, unknown>[] = rows) => {
    const metadata = [{ filter: filter as Filter }];
    const result = await matchAndMapAsync(data, metadata, exData);
    expect(matchAndMap(data, metadata, exData)).toEqual(result);
    return result;
  };
  const cond = (value: unknown, operator = 'eq', field = 'data.owner') => ({ field, dataType: 'string', operator, value });
  const and = (...filters: unknown[]) => ({ logic: 'and', filters });

  it('compares a resolved "=..." as text, alone, in a list and in elemmatch', async () => {
    const me = { name: '=data.owner' }; // run as code, this equals the owner of every row
    expect(await both(and(cond('${me.name}')), { me })).toEqual([rows[1]]);
    expect(await both(and(cond(['${me.name}'], 'terms')), { me })).toEqual([rows[1]]);
    expect(await both({ logic: 'not', filters: [cond(['${me.name}'], 'terms')] }, { me })).toEqual([rows[0]]);
    const items = [{ items: [{ n: '=data.owner' }] }, { items: [{ n: 'x' }] }];
    const elem = { field: 'data.items', dataType: 'array', elementType: 'object', operator: 'elemmatch', filters: and(cond('${me.name}', 'eq', 'n')) };
    expect(await both(and(elem), { me }, items)).toEqual([items[0]]);
  });

  it('refuses a resolved condition, condition list or expression field', async () => {
    const evil = cond('=data.owner');
    const exData = { me: { c: evil, cs: [evil], f: '=data.owner' } };
    for (const filter of [and('${me.c}'), { logic: 'and', filters: '${me.cs}' }, and(cond('ann', 'eq', '${me.f}'))]) {
      await expect(matchAndMapAsync(rows, [{ filter: filter as Filter }], exData)).rejects.toThrow(/must resolve to plain text/);
      expect(() => matchAndMap(rows, [{ filter: filter as Filter }], exData)).toThrow(/must resolve to plain text/);
    }
  });

  it('resolves a condition used twice only once, and does not write into the row', async () => {
    const shared = cond('${me.x}');
    const secret = [{ owner: 'secret' }];
    expect(await both(and(shared, shared), { me: { x: '${me.s}', s: 'secret' } }, secret)).toEqual([]);
    const row = { o: { a: '${me.s}' } };
    const obj = { field: 'data.o', dataType: 'object', operator: 'eq', value: '${data.o}' };
    await both(and(obj, obj), { me: { s: 'secret' } }, [row]);
    expect(row).toEqual({ o: { a: '${me.s}' } });
  });

  it('holds for aliasData + matchQueryAsync by hand, and for an object used as value and condition', async () => {
    const source = { data: { owner: 'ann' }, me: { name: '=data.owner' } };
    expect(await matchQueryAsync(source, aliasData<Filter>(and(cond('${me.name}')), source))).toBe(false);
    const c = cond('${me.name}');
    const asValue = { field: 'data.o', dataType: 'object', operator: 'neq', value: c };
    expect(() => aliasFilter(and(asValue, c), source)).toThrow(/both as a condition/);
  });

  it('leaves a written expression alone when the source has a key named like its function', async () => {
    const metadata = [{ filter: and(cond('=$lowercase(me.name)')) as Filter }];
    expect(await matchAndMapAsync(rows, metadata, { me: { name: 'ANN' }, lowercase: 'x' })).toEqual([rows[0]]);
    expect(await matchAndMapAsync(rows, [{ filter: and(cond("='=data.owner'")) as Filter }])).toEqual([rows[1]]);
  });
});
