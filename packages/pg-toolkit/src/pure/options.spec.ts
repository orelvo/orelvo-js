import { describe, it, expect } from 'vitest';
import { getOptionsSchemas } from './options';

// test/pg-toolkit.e2e-spec.ts checks the same rules against a real server.
describe('getOptionsSchemas', () => {
  it.each<[string | undefined, string[]]>([
    [undefined, []],
    ['', []],
    ['-c log_min_messages=debug', []],
    ['-c search_path=a,b', ['a', 'b']],
    ['-csearch_path=a', ['a']],
    ['--search_path=app', ['app']],
    ['--search-path=app', ['app']],
    ['-c SEARCH_PATH=app', ['app']],
    ['-c search_path="MySchema"', ['MySchema']],
    ['-c search_path=MySchema', ['myschema']],
    ['-c search_path="$user",public', ['$user', 'public']],
    ['-c search_path="My\\ Schema",public', ['My Schema', 'public']],
    ['-c search_path=a,\\ b', ['a', 'b']],
    ['-c search_path="a,b"', ['a,b']],
    ['-c search_path="a""b"', ['a"b']],
    ['-c search_path="a\\\\b"', ['a\\b']],
    ['-c search_path=ÄB', ['Äb']],
    ['-c search_path=""', []],
    ['-c search_path=', []],
    // the server applies settings in order, so the last one counts
    ['-c search_path=a -c search_path=b', ['b']],
    // the text of another setting is not a search_path
    ['-c application_name=x\\ search_path=a', []],
  ])('%s', (options, expected) => {
    expect(getOptionsSchemas(options)).toEqual(expected);
  });

  it.each([
    '-c search_path="My Schema",public',
    '-c search_path=a, b',
    '-c search_path=a,,b',
    '-c search_path=a\\ b',
  ])('throws on a list the server refuses: %s', (options) => {
    expect(() => getOptionsSchemas(options)).toThrow(/search_path/);
  });
});
