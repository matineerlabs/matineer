import { describe, it, expect, beforeEach } from 'vitest';
import {
  getOpenOverlayTabIds,
  getTabOverlayState,
  OVERLAY_TABS_STORAGE_KEY,
  removeTabOverlayState,
  setTabOverlayStateForTab,
} from '../tabOverlayService';

describe('tabOverlayService', () => {
  let sessionStore: Record<string, any> = {};

  beforeEach(() => {
    sessionStore = {};
    (globalThis as any).chrome = {
      storage: {
        session: {
          get: async (key: string) => ({ [key]: sessionStore[key] }),
          set: async (items: Record<string, any>) => {
            Object.assign(sessionStore, items);
          },
        },
      },
    };
  });

  it('defaults to open: false for unknown or undefined tabId', async () => {
    expect(await getTabOverlayState(undefined)).toEqual({ open: false });
    expect(await getTabOverlayState(42)).toEqual({ open: false });
  });

  it('sets and clears tab-scoped overlay state in chrome.storage.session', async () => {
    expect(await setTabOverlayStateForTab(101, true)).toEqual({ success: true, open: true });
    expect(await getTabOverlayState(101)).toEqual({ open: true });
    expect(await getTabOverlayState(202)).toEqual({ open: false });
    expect(sessionStore[OVERLAY_TABS_STORAGE_KEY]).toEqual({ '101': true });

    expect(await setTabOverlayStateForTab(101, false)).toEqual({ success: true, open: false });
    expect(await getTabOverlayState(101)).toEqual({ open: false });
    expect(sessionStore[OVERLAY_TABS_STORAGE_KEY]).toEqual({});
  });

  it('cleans up closed tab state on removeTabOverlayState', async () => {
    await setTabOverlayStateForTab(303, true);
    await setTabOverlayStateForTab(404, true);

    await removeTabOverlayState(303);

    expect(await getTabOverlayState(303)).toEqual({ open: false });
    expect(await getTabOverlayState(404)).toEqual({ open: true });
    expect(await getOpenOverlayTabIds()).toEqual([404]);
  });

  it('serializes concurrent writes without losing updates for other tabs', async () => {
    await Promise.all([
      setTabOverlayStateForTab(501, true),
      setTabOverlayStateForTab(502, true),
      setTabOverlayStateForTab(503, true),
    ]);

    expect(await getOpenOverlayTabIds()).toEqual([501, 502, 503]);
  });

  it('falls back to in-memory storage when chrome.storage.session is unavailable', async () => {
    (globalThis as any).chrome = { storage: {} };
    await setTabOverlayStateForTab(777, true);
    expect(await getTabOverlayState(777)).toEqual({ open: true });
    await removeTabOverlayState(777);
    expect(await getTabOverlayState(777)).toEqual({ open: false });
  });
});
