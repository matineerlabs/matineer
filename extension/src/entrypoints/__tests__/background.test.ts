import { describe, it, expect, vi, beforeEach } from 'vitest';

const pruneExpiredMock = vi.fn().mockResolvedValue({ showtimesPruned: 0, metadataPruned: 0 });
const fetchAmcShowtimesHtmlMock = vi.fn().mockResolvedValue({
  status: 'ok',
  html: '<div id="showtime-results"></div>',
  showtimes_url: 'https://www.amctheatres.com/movie-theatres/denver/amc-1/showtimes',
});
const ingestShowtimesMock = vi.fn().mockResolvedValue({ theater_id: 'amc-1', movies: [] });
const startAmcQueueTabMock = vi.fn().mockResolvedValue({ success: true, tab_id: 42, reused: false });
const focusAmcQueueTabMock = vi.fn().mockResolvedValue({ success: true });
const cancelAmcQueueTabMock = vi.fn().mockResolvedValue({ success: true });
const handleQueueTabUpdatedMock = vi.fn().mockResolvedValue(undefined);
const handleQueueTabActivatedMock = vi.fn().mockResolvedValue(undefined);
const handleQueueTabRemovedMock = vi.fn().mockResolvedValue(undefined);

vi.mock('../../shared/db/repositories/cacheRepo', () => ({
  cacheRepo: {
    pruneExpired: pruneExpiredMock,
    clearCache: vi.fn().mockResolvedValue({ showtimes: 0, metadata: 0 }),
  },
}));

vi.mock('../../shared/services/showtimesService', () => ({
  fetchAmcShowtimesHtml: fetchAmcShowtimesHtmlMock,
  getCachedShowtimesService: vi.fn().mockResolvedValue(null),
  ingestShowtimesService: ingestShowtimesMock,
}));

vi.mock('../../shared/services/queueTabService', () => ({
  startAmcQueueTab: startAmcQueueTabMock,
  focusAmcQueueTab: focusAmcQueueTabMock,
  cancelAmcQueueTab: cancelAmcQueueTabMock,
  handleQueueTabUpdated: handleQueueTabUpdatedMock,
  handleQueueTabActivated: handleQueueTabActivatedMock,
  handleQueueTabRemoved: handleQueueTabRemovedMock,
}));

vi.mock('../../shared/services/solverService', () => ({
  solveSchedulesService: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../shared/services/metadataService', () => ({
  streamMetadataService: vi.fn().mockResolvedValue(undefined),
  cancelMetadataStream: vi.fn(),
}));

vi.mock('../../shared/config/remoteStatus', () => ({
  getRemoteStatus: vi.fn().mockResolvedValue({ is_outdated: false }),
}));

describe('background entrypoint', () => {
  let messageListener: ((message: any, sender: any, sendResponse: any) => boolean) | undefined;
  let updatedListener: ((tabId: number, changeInfo: any, tab: any) => void) | undefined;
  let activatedListener: ((activeInfo: any) => void) | undefined;
  let removedListener: ((tabId: number) => void) | undefined;

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.resetModules();
    messageListener = undefined;
    updatedListener = undefined;
    activatedListener = undefined;
    removedListener = undefined;

    (globalThis as any).defineBackground = (fn: () => void) => {
      fn();
      return fn;
    };

    (globalThis as any).chrome = {
      runtime: {
        getURL: (path: string) => `chrome-extension://test-ext-id/${path}`,
        onMessage: {
          addListener: vi.fn((cb) => {
            messageListener = cb;
          }),
        },
        onUpdateAvailable: { addListener: vi.fn() },
        onInstalled: { addListener: vi.fn() },
      },
      tabs: {
        onUpdated: {
          addListener: vi.fn((cb) => {
            updatedListener = cb;
          }),
        },
        onActivated: {
          addListener: vi.fn((cb) => {
            activatedListener = cb;
          }),
        },
        onRemoved: {
          addListener: vi.fn((cb) => {
            removedListener = cb;
          }),
        },
      },
      action: {
        onClicked: { addListener: vi.fn() },
      },
    };

    await import('../background');
  });

  it('prunes expired cache entries on startup', () => {
    expect(pruneExpiredMock).toHaveBeenCalledTimes(1);
  });

  it('rejects all background actions from non-extension origins', () => {
    const sendResponse = vi.fn();
    expect(
      messageListener!(
        { action: 'CLEAR_CACHE', payload: { target: 'all' } },
        { url: 'https://www.amctheatres.com/movie-theatres/denver/amc-1/showtimes' },
        sendResponse
      )
    ).toBe(false);
    expect(
      messageListener!(
        { action: 'INGEST_AMC_SHOWTIMES', payload: {} },
        { url: 'https://www.amctheatres.com/movie-theatres/denver/amc-1/showtimes' },
        sendResponse
      )
    ).toBe(false);
    expect(
      messageListener!(
        { action: 'START_AMC_QUEUE_TAB', payload: {} },
        { url: 'https://queue.amctheatres.com/wait' },
        sendResponse
      )
    ).toBe(false);
    expect(ingestShowtimesMock).not.toHaveBeenCalled();
    expect(startAmcQueueTabMock).not.toHaveBeenCalled();
    expect(sendResponse).not.toHaveBeenCalled();
  });

  it('routes INGEST_AMC_SHOWTIMES and queue tab actions from extension pages', async () => {
    const sendResponse = vi.fn();
    const extSender = {
      url: 'chrome-extension://test-ext-id/index.html',
      tab: { id: 12, index: 3, windowId: 9 },
    };

    expect(
      messageListener!(
        { action: 'FETCH_AMC_HTML', payload: { url: 'https://www.amctheatres.com/movie-theatres/denver/amc-1/showtimes' } },
        extSender,
        sendResponse
      )
    ).toBe(true);
    await vi.waitFor(() => {
      expect(fetchAmcShowtimesHtmlMock).toHaveBeenCalledWith(
        'https://www.amctheatres.com/movie-theatres/denver/amc-1/showtimes'
      );
    });

    expect(
      messageListener!(
        { action: 'INGEST_AMC_SHOWTIMES', payload: { theater_id: 'amc-1' } },
        extSender,
        sendResponse
      )
    ).toBe(true);
    await vi.waitFor(() => {
      expect(ingestShowtimesMock).toHaveBeenCalledWith({ theater_id: 'amc-1' });
    });

    expect(
      messageListener!(
        {
          action: 'START_AMC_QUEUE_TAB',
          payload: {
            url: 'https://www.amctheatres.com/movie-theatres/denver/amc-1/showtimes',
            theater_id: 'amc-1',
            date_str: '2026-12-20',
            active: false,
          },
        },
        extSender,
        sendResponse
      )
    ).toBe(true);
    await vi.waitFor(() => {
      expect(startAmcQueueTabMock).toHaveBeenCalledWith({
        url: 'https://www.amctheatres.com/movie-theatres/denver/amc-1/showtimes',
        theaterId: 'amc-1',
        dateStr: '2026-12-20',
        openerTabId: 12,
        openerTabIndex: 3,
        openerWindowId: 9,
        active: false,
      });
    });

    messageListener!({ action: 'FOCUS_AMC_QUEUE_TAB', payload: { tab_id: 42 } }, extSender, sendResponse);
    await vi.waitFor(() => {
      expect(focusAmcQueueTabMock).toHaveBeenCalledWith(42);
    });

    messageListener!(
      { action: 'CANCEL_AMC_QUEUE_TAB', payload: { tab_id: 42, close_tab: true, only_if_inactive: true } },
      extSender,
      sendResponse
    );
    await vi.waitFor(() => {
      expect(cancelAmcQueueTabMock).toHaveBeenCalledWith({
        tabId: 42,
        closeTab: true,
        onlyIfInactive: true,
      });
    });
  });

  it('wires chrome.tabs.onUpdated, onActivated, and onRemoved to queueTabService', () => {
    updatedListener?.(42, { status: 'complete' }, { id: 42 });
    activatedListener?.({ tabId: 12, windowId: 1 });
    removedListener?.(42);
    expect(handleQueueTabUpdatedMock).toHaveBeenCalledWith(42, { status: 'complete' }, { id: 42 });
    expect(handleQueueTabActivatedMock).toHaveBeenCalledWith({ tabId: 12, windowId: 1 });
    expect(handleQueueTabRemovedMock).toHaveBeenCalledWith(42);
  });
});
