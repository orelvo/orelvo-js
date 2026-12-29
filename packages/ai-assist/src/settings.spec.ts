import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AI_SETTINGS_KEY,
  clearAiSettings,
  isConfigured,
  loadAiSettings,
  saveAiSettings,
  subscribeAiSettings,
} from './settings';
import type { AiStorage } from './storage';

describe('ai settings storage', () => {
  beforeEach(() => localStorage.clear());

  it('round-trips settings through localStorage', () => {
    expect(loadAiSettings()).toBeNull();
    saveAiSettings({
      baseUrl: 'http://localhost:4000/v1',
      apiKey: 'sk-x',
      model: 'gpt-test',
    });
    expect(loadAiSettings()).toEqual({
      baseUrl: 'http://localhost:4000/v1',
      apiKey: 'sk-x',
      model: 'gpt-test',
    });
    expect(localStorage.getItem(AI_SETTINGS_KEY)).toBeTruthy();
    clearAiSettings();
    expect(loadAiSettings()).toBeNull();
  });

  it('stores under an orelvo key', () => {
    expect(AI_SETTINGS_KEY).toBe('orelvo.ai.settings');
  });

  describe('settings saved under the key of the earlier versions', () => {
    const OLD_KEY = 'rfjs.ai.settings';
    const old = { baseUrl: 'old', apiKey: 'k', model: 'm' };
    beforeEach(() => localStorage.setItem(OLD_KEY, JSON.stringify(old)));

    it('are still read', () => {
      expect(loadAiSettings()).toEqual(old);
    });

    it('are replaced on save, so the old API key does not stay behind', () => {
      saveAiSettings({ ...old, baseUrl: 'new' });
      expect(loadAiSettings()?.baseUrl).toBe('new');
      expect(localStorage.getItem(OLD_KEY)).toBeNull();
    });

    it('are removed on clear', () => {
      clearAiSettings();
      expect(loadAiSettings()).toBeNull();
      expect(localStorage.getItem(OLD_KEY)).toBeNull();
    });
  });

  it('isConfigured requires all three fields non-empty', () => {
    expect(isConfigured(null)).toBe(false);
    expect(isConfigured({ baseUrl: '', apiKey: 'k', model: 'm' })).toBe(false);
    expect(isConfigured({ baseUrl: 'u', apiKey: 'k', model: 'm' })).toBe(true);
  });

  it('tolerates corrupted stored json', () => {
    localStorage.setItem(AI_SETTINGS_KEY, 'not json');
    expect(loadAiSettings()).toBeNull();
  });

  it('notifies same-tab subscribers on save and clear', () => {
    const cb = vi.fn();
    const unsub = subscribeAiSettings(cb);
    saveAiSettings({ baseUrl: 'u', apiKey: 'k', model: 'm' });
    expect(cb).toHaveBeenCalledTimes(1);
    clearAiSettings();
    expect(cb).toHaveBeenCalledTimes(2);
    unsub();
    saveAiSettings({ baseUrl: 'u', apiKey: 'k', model: 'm' });
    expect(cb).toHaveBeenCalledTimes(2); // 取消訂閱後不再收到
  });

  it('uses an injected storage adapter (no window/localStorage touch)', () => {
    const map = new Map<string, string>();
    const fake: AiStorage = {
      get: (k) => map.get(k) ?? null,
      set: (k, v) => void map.set(k, v),
      remove: (k) => void map.delete(k),
    };
    saveAiSettings({ baseUrl: 'u', apiKey: 'k', model: 'm' }, fake);
    expect(map.get(AI_SETTINGS_KEY)).toBeTruthy();
    expect(loadAiSettings(fake)).toEqual({
      baseUrl: 'u',
      apiKey: 'k',
      model: 'm',
    });
    expect(localStorage.getItem(AI_SETTINGS_KEY)).toBeNull(); // 沒碰 localStorage
    // 無 subscribe 的 adapter → 取得 no-op unsub，不拋錯
    expect(typeof subscribeAiSettings(() => {}, fake)).toBe('function');
  });
});
