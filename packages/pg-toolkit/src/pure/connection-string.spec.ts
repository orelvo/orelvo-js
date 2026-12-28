import { describe, it, expect } from 'vitest';
import { getConnectionStringInfo } from './connection-string';

describe('getConnectionStringInfo', () => {
  it('should return defaults when no schema info is present', () => {
    const cs = 'postgres://user:pass@localhost:5432/db';
    const result = getConnectionStringInfo(cs);
    expect(result.finalSchema).toBe('public');
    expect(result.hasSearchPath).toBe(false);
    expect(result.finalConnectionString).toBe(cs);
  });

  it('should parse schema from options search_path', () => {
    const cs =
      'postgres://user:pass@localhost:5432/db?options=-c%20search_path%3Dmyschema';
    const result = getConnectionStringInfo(cs);
    expect(result.finalSchema).toBe('myschema');
    expect(result.hasSearchPath).toBe(true);

    const params = new URL(result.finalConnectionString).searchParams;
    expect(params.get('options')).toContain('-c search_path=myschema');
  });

  it('should parse schema from schema param', () => {
    const cs = 'postgres://user:pass@localhost:5432/db?schema=otherschema';
    const result = getConnectionStringInfo(cs);
    expect(result.finalSchema).toBe('otherschema');
    expect(result.hasSearchPath).toBe(false);

    const params = new URL(result.finalConnectionString).searchParams;
    expect(params.get('options')).toContain('-c search_path=otherschema');
  });

  it('should prioritize options search_path over schema param', () => {
    const cs =
      'postgres://user:pass@localhost:5432/db?schema=ignored&options=-c search_path=preferred';
    const result = getConnectionStringInfo(cs);
    expect(result.finalSchema).toBe('preferred');
    expect(result.hasSearchPath).toBe(true);
  });

  it('should use targetSchema if no other schema info present', () => {
    const cs = 'postgres://user:pass@localhost:5432/db';
    const result = getConnectionStringInfo(cs, 'target');
    expect(result.finalSchema).toBe('target');
    expect(result.hasSearchPath).toBe(false);

    const params = new URL(result.finalConnectionString).searchParams;
    expect(params.get('options')).toContain('-c search_path=target');
  });

  it('should properly merging options when adding search path', () => {
    const cs =
      'postgres://user:pass@localhost:5432/db?options=-c%20log_min_messages%3Ddebug';
    const result = getConnectionStringInfo(cs, 'target');
    expect(result.finalSchema).toBe('target');

    const params = new URL(result.finalConnectionString).searchParams;
    const options = params.get('options') || '';
    expect(options).toContain('-c log_min_messages=debug');
    expect(options).toContain('-c search_path=target');
  });

  const optionsOf = (cs: string) => new URL(cs).searchParams.get('options');

  it.each([
    ['App', '-c search_path="App"'],
    ['My Schema', '-c search_path="My\\ Schema"'],
    ['a"b', '-c search_path="a""b"'],
    ['a\\b', '-c search_path="a\\\\b"'],
    ['a,b', '-c search_path="a,b"'],
    ['1a', '-c search_path="1a"'],
    ['app_1', '-c search_path=app_1'],
  ])('quotes the schema in search_path when it needs it: %s', (schema, options) => {
    const url = new URL('postgres://localhost/db');
    url.searchParams.set('schema', schema);
    const fromParam = getConnectionStringInfo(url.toString());
    expect(fromParam.finalSchema).toBe(schema);
    expect(optionsOf(fromParam.finalConnectionString)).toBe(options);

    const fromTarget = getConnectionStringInfo('postgres://localhost/db', schema);
    expect(optionsOf(fromTarget.finalConnectionString)).toBe(options);

    // reading the result back gives the same schema
    expect(getConnectionStringInfo(fromTarget.finalConnectionString).finalSchema).toBe(
      schema,
    );
  });

  it('cannot be used to add another setting through the schema name', () => {
    const cs = 'postgres://localhost/db?schema=a%20-c%20role%3Dadmin';
    expect(optionsOf(getConnectionStringInfo(cs).finalConnectionString)).toBe(
      '-c search_path="a\\ -c\\ role=admin"',
    );
  });

  it('gives the plain name of a quoted schema', () => {
    const cs = 'postgres://localhost/db?options=-c%20search_path%3D%22MySchema%22';
    const result = getConnectionStringInfo(cs);
    expect(result.finalSchema).toBe('MySchema');
    expect(new URL(result.finalConnectionString).searchParams.get('schema')).toBe(
      'MySchema',
    );
  });

  it('keeps a search_path written as --search_path', () => {
    const cs = 'postgres://localhost/db?options=--search_path%3Dapp';
    const result = getConnectionStringInfo(cs, 'target');
    expect(result.finalSchema).toBe('app');
    expect(optionsOf(result.finalConnectionString)).toBe('--search_path=app');
  });

  it('does not take $user for the name of a schema', () => {
    const cs = 'postgres://localhost/db?options=-c%20search_path%3D%22%24user%22';
    expect(getConnectionStringInfo(`${cs},app`)).toMatchObject({
      finalSchema: 'app',
      optionsSchemas: ['$user', 'app'],
    });

    const only = getConnectionStringInfo(cs);
    expect(only.finalSchema).toBe('public');
    expect(new URL(only.finalConnectionString).searchParams.has('schema')).toBe(false);
  });

  it('treats an empty schema parameter as absent', () => {
    expect(getConnectionStringInfo('postgres://localhost/db?schema=').finalSchema).toBe(
      'public',
    );
  });

  it('does not throw on a libpq keyword/value DSN (non-URL)', () => {
    const cs = 'host=localhost port=5432 dbname=app';
    const result = getConnectionStringInfo(cs, 'myschema');
    expect(result.finalSchema).toBe('myschema');
    expect(result.optionsSchemas).toEqual([]);
    expect(result.hasSearchPath).toBe(false);
    // a non-URL DSN cannot have options injected; it is returned unchanged
    expect(result.finalConnectionString).toBe(cs);
  });

  it('does not throw on an empty connection string', () => {
    const result = getConnectionStringInfo('');
    expect(result.finalSchema).toBe('public');
    expect(result.hasSearchPath).toBe(false);
    expect(result.finalConnectionString).toBe('');
  });

  it('keeps every other connection parameter when it adds the search path', () => {
    const cs =
      'postgres://user:p%40ss@localhost:5432/db?sslmode=require&application_name=migrator&statement_timeout=5000';
    const url = new URL(getConnectionStringInfo(cs, 'target').finalConnectionString);
    url.searchParams.delete('options');
    expect(url.toString()).toBe(cs);
  });
});
