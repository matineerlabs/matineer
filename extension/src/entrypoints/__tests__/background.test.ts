import { describe, it, expect, vi, beforeEach } from 'vitest';

const pruneExpiredMock = vi.fn().mockResolvedValue({ showtimesPruned: 0, metadataPruned: 0 });
const ingestShowtimesMock = vi.fn().mockResolvedValue({ theater_id: 'amc-1', movies: [] });
const setTabOverlayMock = vi.fn().mockResolvedValue({ success: true, open: true });
const getTabOverlayMock = vi.fn().mockResolvedValue({ open: true });

vi.mock('../../shared/db/repositories/cacheRepo', () => ({
  cacheRepo: {
    pruneExpired: pruneExpiredMock,
    clearCache: vi.fn().mockResolvedValue({ showtimes: 0, metadata: 0 }),
  },
}));

vi.mock('../../shared/services/showtimesService', () => ({
  getCachedShowtimesService: vi.fn().mockResolvedValue(null),
  ingestShowtimesService: ingestShowtimesMock,
}));

vi.mock('../../shared/services/tabOverlayService', () => ({
  getOpenOverlayTabIds: vi.fn().mockResolvedValue([]),
  getTabOverlayState: getTabOverlayMock,
  removeTabOverlayState: vi.fn().mockResolvedValue(undefined),
  setTabOverlayStateForTab: setTabOverlayMock,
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

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.resetModules();
    messageListener = undefined;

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
        onRemoved: { addListener: vi.fn() },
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

  it('rejects extension-only actions from non-extension origins', () => {
    const sendResponse = vi.fn();
    const handled = messageListener!(
      { action: 'CLEAR_CACHE', payload: { target: 'all' } },
      { url: 'https://www.amctheatres.com/movie-theatres/denver/amc-1/showtimes' },
      sendResponse
    );
    expect(handled).toBe(false);
    expect(sendResponse).not.toHaveBeenCalled();
  });

  it('rejects INGEST_AMC_SHOWTIMES from untrusted origins and queue origin', () => {
    const sendResponse = vi.fn();
    expect(
      messageListener!(
        { action: 'INGEST_AMC_SHOWTIMES', payload: {} },
        { url: 'https://evil.example.com/page' },
        sendResponse
      )
    ).toBe(false);
    expect(
      messageListener!(
        { action: 'INGEST_AMC_SHOWTIMES', payload: {} },
        { url: 'https://queue.amctheatres.com/wait' },
        sendResponse
      )
    ).toBe(false);
    expect(ingestShowtimesMock).not.toHaveBeenCalled();
  });

  it('allows INGEST_AMC_SHOWTIMES from www.amctheatres.com', async () => {
    const sendResponse = vi.fn();
    const handled = messageListener!(
      { action: 'INGEST_AMC_SHOWTIMES', payload: { theater_id: 'amc-1' } },
      { url: 'https://www.amctheatres.com/movie-theatres/denver/amc-1/showtimes' },
      sendResponse
    );
    expect(handled).toBe(true);
    await vi.waitFor(() => {
      expect(ingestShowtimesMock).toHaveBeenCalledWith({ theater_id: 'amc-1' });
      expect(sendResponse).toHaveBeenCalled();
    });
  });

  it('allows GET_TAB_OVERLAY_STATE from AMC and queue origins, but rejects other origins', async () => {
    const sendResponse = vi.fn();
    expect(
      messageListener!(
        { action: 'GET_TAB_OVERLAY_STATE' },
        { url: 'https://evil.example.com/', tab: { id: 7 } },
        sendResponse
      )
    ).toBe(false);

    const handled = messageListener!(
      { action: 'GET_TAB_OVERLAY_STATE' },
      { url: 'https://queue.amctheatres.com/?c=amc', tab: { id: 7 } },
      sendResponse
    );
    expect(handled).toBe(true);
    await vi.waitFor(() => {
      expect(getTabOverlayMock).toHaveBeenCalledWith(7);
      expect(sendResponse).toHaveBeenCalledWith({ open: true });
    });
  });
});
