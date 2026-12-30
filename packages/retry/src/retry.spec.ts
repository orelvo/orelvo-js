import { afterEach, it, expect, vi } from 'vitest';
import { retry } from './retry';

afterEach(() => {
  vi.useRealTimers();
});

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

it('writes nothing to the console', async () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  await expect(retry(() => Promise.reject(new Error('fail')), 1, 2)).rejects.toThrow();
  expect(log).not.toHaveBeenCalled();
  log.mockRestore();
});

it('calls the job once when maxRetryTimes is 0', async () => {
  const job = vi.fn(() => Promise.reject(new Error('fail')));
  await expect(retry(job, 1, 0)).rejects.toThrow('fail');
  expect(job).toHaveBeenCalledTimes(1);
});

it('waits periodMs before every retry, and not after the last one', async () => {
  vi.useFakeTimers();
  const job = vi.fn(() => Promise.reject(new Error('fail')));
  const result = expect(retry(job, 500, 2)).rejects.toThrow('fail');

  await vi.advanceTimersByTimeAsync(499);
  expect(job).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(job).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(499);
  expect(job).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(job).toHaveBeenCalledTimes(3);
  expect(vi.getTimerCount()).toBe(0);
  await result;
});
