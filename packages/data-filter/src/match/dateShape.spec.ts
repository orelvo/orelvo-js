import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { DATE_SHAPE } from './dateShape';

describe('DATE_SHAPE', () => {
  it('is the pattern the shared case file states, which jsonb-query checks its own copy against', () => {
    const file = JSON.parse(
      readFileSync(join(__dirname, '../../../jsonb-query/contract/date-dirty-values.json'), 'utf8'),
    ) as { dateShape: string };
    expect(DATE_SHAPE).toBe(file.dateShape);
  });
});
