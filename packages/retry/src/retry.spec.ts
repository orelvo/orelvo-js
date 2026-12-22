import { it, expect } from 'vitest';
import { retry } from './retry';

it('Test retry', async () => {
  let count = 0;
  const testFn = () => {
    while (count < 2) {
      count++;
      throw new Error();
    }
    return 2;
  };
  const result = await retry<number>(testFn, 1000);
  expect(result).toEqual(2);
});

it('retries a non-async job that returns a rejected promise', async () => {
  let count = 0;
  const job = () => {
    count++;
    return count < 3 ? Promise.reject(new Error('fail')) : Promise.resolve('ok');
  };
  await expect(retry(job, 1)).resolves.toBe('ok');
  expect(count).toBe(3);
});

it('rejects with the last error once a promise-returning job runs out of retries', async () => {
  let count = 0;
  const job = () => Promise.reject(new Error(`fail ${++count}`));
  await expect(retry(job, 1, 2)).rejects.toThrow('fail 3');
  expect(count).toBe(3);
});
