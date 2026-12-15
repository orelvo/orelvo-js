import Fastify from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerGraphql } from '@/infrastructures/fastify/registers';
import { graphqlOptions } from '.';

describe('delivery/graphql', () => {
  const app = Fastify();

  beforeAll(async () => {
    await registerGraphql(app, graphqlOptions);
    await app.ready();
  });

  afterAll(() => app.close());

  it('resolves hello with and without a name', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/graphql',
      payload: { query: '{ a: hello b: hello(name: "rfjs") }' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ data: { a: 'Hello, world!', b: 'Hello, rfjs!' } });
  });
});
