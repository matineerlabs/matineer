import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  _resetQueueTabServiceForTests,
  cancelAmcQueueTab,
  focusAmcQueueTab,
  handleQueueTabActivated,
  handleQueueTabRemoved,
  handleQueueTabUpdated,
  QUEUE_SESSION_STORAGE_KEY,
  QUEUE_SESSION_TTL_MS,
  QUEUE_VERIFY_RETRY_DELAYS_MS,
  startAmcQueueTab,
} from '../queueTabService';

const TARGET_URL =
  'https://www.amctheatres.com/movie-theatres/denver/amc-westminster-promenade-24/showtimes?date=2026-12-20';
const QUEUE_URL = 'https://queue.amctheatres.com/?c=amc&e=event';

describe('queueTabService', () => {
  let sessionStore: Record<string, any>;
  let sendMessageMock: ReturnType<typeof vi.fn>;
  let tabsCreateMock: ReturnType<typeof vi.fn>;
  let tabsGetMock: ReturnType<typeof vi.fn>;
  let tabsUpdateMock: ReturnType<typeof vi.fn>;
  let tabsRemoveMock: ReturnType<typeof vi.fn>;
  let windowsUpdateMock: ReturnType<typeof vi.fn>;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.useFakeTimers();
    _resetQueueTabServiceForTests();
    sessionStore = {};
    sendMessageMock = vi.fn().mockResolvedValue(undefined);
    tabsCreateMock = vi.fn().mockResolvedValue({ id: 42, windowId: 1 });
    tabsGetMock = vi.fn().mockResolvedValue({
      id: 42,
      windowId: 1,
      active: false,
      url: TARGET_URL,
    });
    tabsUpdateMock = vi.fn().mockResolvedValue({});
    tabsRemoveMock = vi.fn().mockResolvedValue(undefined);
    windowsUpdateMock = vi.fn().mockResolvedValue({});

    (globalThis as any).chrome = {
      storage: {
        session: {
          get: vi.fn(async (key: string) => ({ [key]: sessionStore[key] })),
          set: vi.fn(async (obj: Record<string, any>) => {
            Object.assign(sessionStore, obj);
          }),
          remove: vi.fn(async (key: string) => {
            delete sessionStore[key];
          }),
        },
      },
      tabs: {
        create: tabsCreateMock,
        get: tabsGetMock,
        update: tabsUpdateMock,
        remove: tabsRemoveMock,
      },
      windows: {
        update: windowsUpdateMock,
      },
      runtime: {
        sendMessage: sendMessageMock,
      },
    };
  });

  afterEach(() => {
    vi.useRealTimers();
    globalThis.fetch = originalFetch;
    _resetQueueTabServiceForTests();
  });

  it('rejects non-AMC showtimes URLs', async () => {
    await expect(
      startAmcQueueTab({
        url: 'https://evil.example.com/movie-theatres/denver/amc-1/showtimes',
        theaterId: 'amc-1',
        dateStr: '2026-12-20',
      })
    ).rejects.toThrow(/Invalid AMC showtimes URL/);
    expect(tabsCreateMock).not.toHaveBeenCalled();
  });

  it('opens a background tab next to opener and reuses existing tab on duplicate start', async () => {
    const first = await startAmcQueueTab({
      url: TARGET_URL,
      theaterId: 'amc-westminster-promenade-24',
      dateStr: '2026-12-20',
      openerTabId: 10,
      openerTabIndex: 2,
      active: false,
    });

    expect(first).toEqual({ success: true, tab_id: 42, reused: false });
    expect(tabsCreateMock).toHaveBeenCalledWith({
      url: TARGET_URL,
      active: false,
      index: 3,
    });
    expect(sessionStore[QUEUE_SESSION_STORAGE_KEY]).toMatchObject({
      queueTabId: 42,
      openerTabId: 10,
      targetUrl: TARGET_URL,
      seenAmcHost: false,
    });

    const second = await startAmcQueueTab({
      url: TARGET_URL,
      theaterId: 'amc-westminster-promenade-24',
      dateStr: '2026-12-20',
      openerTabId: 10,
      active: true,
    });

    expect(second).toEqual({ success: true, tab_id: 42, reused: true });
    expect(tabsCreateMock).toHaveBeenCalledTimes(1);
    expect(tabsUpdateMock).toHaveBeenCalledWith(42, { active: true });
    expect(windowsUpdateMock).toHaveBeenCalledWith(1, { focused: true });
  });

  it('immediately verifies when tab finishes loading before startAmcQueueTab returns (fast-complete race)', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      url: TARGET_URL,
      text: async () => '<div id="showtime-results">Ready</div>',
    } as any);
    tabsGetMock.mockResolvedValue({
      id: 42,
      windowId: 1,
      status: 'complete',
      url: TARGET_URL,
      active: false,
    });

    await startAmcQueueTab({
      url: TARGET_URL,
      theaterId: 'amc-1',
      dateStr: '2026-12-20',
      openerTabId: 10,
      active: false,
    });

    await vi.waitFor(() => {
      expect(tabsRemoveMock).toHaveBeenCalledWith(42);
      expect(sendMessageMock).toHaveBeenCalledWith({
        action: 'AMC_QUEUE_STATUS',
        payload: expect.objectContaining({ status: 'cleared', tab_id: 42 }),
      });
    });
  });

  it('focuses active queue tab and clears session if tab no longer exists', async () => {
    await startAmcQueueTab({
      url: TARGET_URL,
      theaterId: 'amc-1',
      dateStr: '2026-12-20',
    });

    const ok = await focusAmcQueueTab(42);
    expect(ok).toEqual({ success: true });
    expect(tabsUpdateMock).toHaveBeenCalledWith(42, { active: true });

    tabsGetMock.mockRejectedValueOnce(new Error('No tab with id: 42'));
    const failed = await focusAmcQueueTab(42);
    expect(failed).toEqual({ success: false });
    expect(sessionStore[QUEUE_SESSION_STORAGE_KEY]).toBeUndefined();
  });

  it('verifies clean showtimes HTML on completion, closes background tab without stealing focus, and emits cleared', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      url: TARGET_URL,
      text: async () => '<div id="showtime-results">Showtimes ready</div>',
    } as any);

    await startAmcQueueTab({
      url: TARGET_URL,
      theaterId: 'amc-westminster-promenade-24',
      dateStr: '2026-12-20',
      openerTabId: 10,
      active: false,
    });

    await handleQueueTabUpdated(
      42,
      { status: 'complete' },
      { id: 42, url: TARGET_URL, active: false } as any
    );

    expect(globalThis.fetch).toHaveBeenCalledWith(
      TARGET_URL,
      expect.objectContaining({ credentials: 'include', referrerPolicy: 'no-referrer' })
    );
    expect(tabsRemoveMock).toHaveBeenCalledWith(42);
    expect(tabsUpdateMock).not.toHaveBeenCalledWith(10, { active: true });
    expect(sendMessageMock).toHaveBeenCalledWith({
      action: 'AMC_QUEUE_STATUS',
      payload: expect.objectContaining({
        status: 'cleared',
        theater_id: 'amc-westminster-promenade-24',
        date_str: '2026-12-20',
        tab_id: 42,
        html: '<div id="showtime-results">Showtimes ready</div>',
        showtimes_url: TARGET_URL,
      }),
    });
  });

  it('refocuses opener tab when queue tab was active upon clearing', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      url: TARGET_URL,
      text: async () => '<div id="showtime-results">Showtimes ready</div>',
    } as any);
    tabsGetMock.mockResolvedValue({ id: 42, windowId: 1, active: true, url: TARGET_URL });

    await startAmcQueueTab({
      url: TARGET_URL,
      theaterId: 'amc-1',
      dateStr: '2026-12-20',
      openerTabId: 10,
      active: true,
    });

    await handleQueueTabUpdated(
      42,
      { status: 'complete' },
      { id: 42, url: TARGET_URL, active: true } as any
    );

    expect(tabsRemoveMock).toHaveBeenCalledWith(42);
    expect(tabsUpdateMock).toHaveBeenCalledWith(10, { active: true });
  });

  it('keeps tab open and retries multiple times when verification fetch still sees Queue-it/403', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        url: QUEUE_URL,
        text: async () => '<html>queue-it</html>',
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        url: TARGET_URL,
        text: async () => '<html><title>Just a moment...</title></html>',
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        url: TARGET_URL,
        text: async () => '<div id="showtime-results">Showtimes cleared</div>',
      });
    globalThis.fetch = fetchMock as any;

    await startAmcQueueTab({
      url: TARGET_URL,
      theaterId: 'amc-1',
      dateStr: '2026-12-20',
    });

    await handleQueueTabUpdated(
      42,
      { status: 'complete' },
      { id: 42, url: TARGET_URL } as any
    );

    expect(tabsRemoveMock).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(QUEUE_VERIFY_RETRY_DELAYS_MS[0]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(tabsRemoveMock).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(QUEUE_VERIFY_RETRY_DELAYS_MS[1]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(tabsRemoveMock).toHaveBeenCalledWith(42);
    expect(sendMessageMock).toHaveBeenCalledWith({
      action: 'AMC_QUEUE_STATUS',
      payload: expect.objectContaining({
        status: 'cleared',
        html: '<div id="showtime-results">Showtimes cleared</div>',
      }),
    });
  });

  it('does not abandon tracking on Cloudflare /cdn-cgi/ paths or hidden external queue redirects', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      url: TARGET_URL,
      text: async () => '<div id="showtime-results">Cleared after external redirect</div>',
    } as any);

    await startAmcQueueTab({
      url: TARGET_URL,
      theaterId: 'amc-1',
      dateStr: '2026-12-20',
    });

    await handleQueueTabUpdated(
      42,
      { status: 'complete', url: 'https://www.amctheatres.com/cdn-cgi/challenge-platform/h/b' },
      { id: 42, url: 'https://www.amctheatres.com/cdn-cgi/challenge-platform/h/b' } as any
    );
    expect(sessionStore[QUEUE_SESSION_STORAGE_KEY]).toBeDefined();

    // External queue host hides tab.url under scoped host_permissions
    await handleQueueTabUpdated(42, { status: 'complete' }, { id: 42 } as any);
    expect(sessionStore[QUEUE_SESSION_STORAGE_KEY]).toBeDefined();
    expect(sendMessageMock).not.toHaveBeenCalled();

    // Returning to AMC showtimes clears properly
    await handleQueueTabUpdated(
      42,
      { status: 'complete' },
      { id: 42, url: TARGET_URL, active: false } as any
    );
    expect(tabsRemoveMock).toHaveBeenCalledWith(42);
    expect(sendMessageMock).toHaveBeenCalledWith({
      action: 'AMC_QUEUE_STATUS',
      payload: expect.objectContaining({ status: 'cleared' }),
    });
  });

  it('abandons tracking without closing when user actively navigates to a non-showtimes AMC page', async () => {
    await startAmcQueueTab({
      url: TARGET_URL,
      theaterId: 'amc-1',
      dateStr: '2026-12-20',
    });

    await handleQueueTabUpdated(
      42,
      { status: 'complete', url: 'https://www.amctheatres.com/movies/dune' },
      { id: 42, url: 'https://www.amctheatres.com/movies/dune', active: true } as any
    );

    expect(tabsRemoveMock).not.toHaveBeenCalled();
    expect(sessionStore[QUEUE_SESSION_STORAGE_KEY]).toBeUndefined();
    expect(sendMessageMock).toHaveBeenCalledWith({
      action: 'AMC_QUEUE_STATUS',
      payload: {
        status: 'abandoned',
        theater_id: 'amc-1',
        date_str: '2026-12-20',
        tab_id: 42,
      },
    });
  });

  it('closes orphaned inactive background tab when opener closes, but leaves active queue tab open', async () => {
    await startAmcQueueTab({
      url: TARGET_URL,
      theaterId: 'amc-1',
      dateStr: '2026-12-20',
      openerTabId: 10,
      active: false,
    });

    tabsGetMock.mockResolvedValueOnce({ id: 42, windowId: 1, active: false, url: TARGET_URL });
    await handleQueueTabRemoved(10);
    expect(tabsRemoveMock).toHaveBeenCalledWith(42);
    expect(sessionStore[QUEUE_SESSION_STORAGE_KEY]).toBeUndefined();

    tabsRemoveMock.mockClear();
    tabsCreateMock.mockResolvedValueOnce({ id: 77, windowId: 1 });
    await startAmcQueueTab({
      url: TARGET_URL,
      theaterId: 'amc-1',
      dateStr: '2026-12-20',
      openerTabId: 10,
      active: true,
    });
    tabsGetMock.mockResolvedValueOnce({ id: 77, windowId: 1, active: true, url: TARGET_URL });
    await handleQueueTabRemoved(10);
    expect(tabsRemoveMock).not.toHaveBeenCalled();
    expect(sessionStore[QUEUE_SESSION_STORAGE_KEY]).toBeUndefined();
  });

  it('re-verifies on return to opener tab via handleQueueTabActivated', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      url: TARGET_URL,
      text: async () => '<div id="showtime-results">Ready on return</div>',
    } as any);

    await startAmcQueueTab({
      url: TARGET_URL,
      theaterId: 'amc-1',
      dateStr: '2026-12-20',
      openerTabId: 10,
    });
    tabsGetMock.mockResolvedValue({
      id: 42,
      windowId: 1,
      active: false,
      status: 'complete',
      url: TARGET_URL,
    });

    await handleQueueTabActivated({ tabId: 10, windowId: 1 });
    await vi.waitFor(() => {
      expect(tabsRemoveMock).toHaveBeenCalledWith(42);
      expect(sendMessageMock).toHaveBeenCalledWith({
        action: 'AMC_QUEUE_STATUS',
        payload: expect.objectContaining({ status: 'cleared' }),
      });
    });
  });

  it('expires stale queue sessions older than 30 minutes', async () => {
    await startAmcQueueTab({
      url: TARGET_URL,
      theaterId: 'amc-1',
      dateStr: '2026-12-20',
    });

    await vi.advanceTimersByTimeAsync(QUEUE_SESSION_TTL_MS + 1000);
    const res = await focusAmcQueueTab(42);
    expect(res).toEqual({ success: false });
    expect(sessionStore[QUEUE_SESSION_STORAGE_KEY]).toBeUndefined();
  });

  it('emits closed on manual removal, and does not emit closed after explicit cancel', async () => {
    await startAmcQueueTab({
      url: TARGET_URL,
      theaterId: 'amc-1',
      dateStr: '2026-12-20',
    });

    await handleQueueTabRemoved(42);
    expect(sendMessageMock).toHaveBeenCalledWith({
      action: 'AMC_QUEUE_STATUS',
      payload: {
        status: 'closed',
        theater_id: 'amc-1',
        date_str: '2026-12-20',
        tab_id: 42,
      },
    });

    sendMessageMock.mockClear();
    tabsCreateMock.mockResolvedValueOnce({ id: 99, windowId: 1 });
    await startAmcQueueTab({
      url: TARGET_URL,
      theaterId: 'amc-1',
      dateStr: '2026-12-20',
    });

    await cancelAmcQueueTab({ tabId: 99, closeTab: true });
    expect(tabsRemoveMock).toHaveBeenCalledWith(99);
    await handleQueueTabRemoved(99);
    expect(sendMessageMock).not.toHaveBeenCalled();
  });
});
