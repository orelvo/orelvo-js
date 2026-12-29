import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createBrowserStorage } from './storage';

describe('createBrowserStorage', () => {
  beforeEach(() => localStorage.clear());

  it('get/set/remove round-trips through localStorage', () => {
    const s = createBrowserStorage();
    expect(s.get('k')).toBeNull();
    s.set('k', 'v');
    expect(s.get('k')).toBe('v');
    expect(localStorage.getItem('k')).toBe('v');
    s.remove('k');
    expect(s.get('k')).toBeNull();
  });

  describe('when the browser refuses to store', () => {
    const refuse = (name: string) => () => {
      throw new DOMException('refused', name);
    };
    const key = 'refused';

    afterEach(() => {
      vi.restoreAllMocks();
      createBrowserStorage().remove(key);
    });

    it('keeps the value for the page when localStorage is blocked', () => {
      vi.spyOn(window, 'localStorage', 'get').mockImplementation(refuse('SecurityError'));
      const s = createBrowserStorage();
      const cb = vi.fn();
      const unsub = s.subscribe!(cb);

      expect(s.get(key)).toBeNull();
      s.set(key, 'v');
      expect(createBrowserStorage().get(key)).toBe('v');
      s.remove(key);
      expect(s.get(key)).toBeNull();
      expect(cb).toHaveBeenCalledTimes(2);
      unsub();
    });

    it('returns the new value, not the stored one, when localStorage is full', () => {
      const s = createBrowserStorage();
      s.set(key, 'old');
      const full = vi
        .spyOn(Storage.prototype, 'setItem')
        .mockImplementation(refuse('QuotaExceededError'));
      s.set(key, 'new');
      expect(s.get(key)).toBe('new');

      full.mockRestore();
      s.set(key, 'newer');
      expect(s.get(key)).toBe('newer');
      expect(localStorage.getItem(key)).toBe('newer');
    });
  });

  it('subscribe fires on same-tab set/remove and stops after unsubscribe', () => {
    const s = createBrowserStorage();
    const cb = vi.fn();
    const unsub = s.subscribe!(cb);
    s.set('k', 'v');
    expect(cb).toHaveBeenCalledTimes(1);
    s.remove('k');
    expect(cb).toHaveBeenCalledTimes(2);
    unsub();
    s.set('k', 'v2');
    expect(cb).toHaveBeenCalledTimes(2);
  });
});
