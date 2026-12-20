import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { useOverlayBridge } from '../useOverlayBridge';
import type { Theater } from '../../types/api';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const fetchCachedShowtimesMock = vi.fn();
const setTabOverlayStateMock = vi.fn().mockResolvedValue({ success: true, open: true });

vi.mock('../../api/client', () => ({
  fetchCachedShowtimes: (...args: any[]) => fetchCachedShowtimesMock(...args),
  setTabOverlayState: (...args: any[]) => setTabOverlayStateMock(...args),
}));

const sampleTheaters: Theater[] = [
  {
    id: 'amc-1',
    name: 'AMC One',
    city_slug: 'denver',
    showtimes_url: 'https://www.amctheatres.com/movie-theatres/denver/amc-1/showtimes',
  },
  {
    id: 'amc-2',
    name: 'AMC Two',
    city_slug: 'denver',
    showtimes_url: 'https://www.amctheatres.com/movie-theatres/denver/amc-2/showtimes',
  },
];

describe('useOverlayBridge', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;
  let parentPostMessage: ReturnType<typeof vi.fn>;
  let originalParent: Window;

  beforeEach(() => {
    vi.clearAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    parentPostMessage = vi.fn();
    originalParent = window.parent;
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: { postMessage: parentPostMessage },
    });
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root!.unmount();
      });
      root = null;
    }
    container?.remove();
    container = null;
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: originalParent,
    });
  });

  it('ignores MATINEER_SYNC_STATE from foreign origins and applies valid AMC host messages', async () => {
    let latestState: any = null;
    const onUnpin = vi.fn();

    function Harness() {
      const [theaterId, setTheaterId] = useState('');
      const [selectedDate, setSelectedDate] = useState('');
      const bridge = useOverlayBridge({
        isOverlayMode: true,
        theaters: sampleTheaters,
        theaterId,
        selectedDate,
        currentTheater: sampleTheaters.find((t) => t.id === theaterId),
        setTheaterId,
        setSelectedDate,
        onUnpinShowing: onUnpin,
      });
      latestState = { theaterId, selectedDate, bridge };
      return null;
    }

    act(() => {
      root!.render(<Harness />);
    });

    expect(parentPostMessage).toHaveBeenCalledWith(
      { type: 'MATINEER_IFRAME_READY' },
      'https://www.amctheatres.com'
    );

    // Foreign origin must be ignored
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: 'https://evil.example.com',
          source: window.parent,
          data: {
            type: 'MATINEER_SYNC_STATE',
            payload: {
              theaterId: 'amc-evil',
              theaterName: 'Evil',
              dateStr: '2026-12-20',
              isLoading: false,
              amcFiltersActive: false,
              showtimes: null,
              error: null,
            },
          },
        })
      );
    });
    expect(latestState.theaterId).toBe('');

    // Valid AMC origin updates state
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: 'https://www.amctheatres.com',
          source: window.parent,
          data: {
            type: 'MATINEER_SYNC_STATE',
            payload: {
              theaterId: 'amc-1',
              theaterName: 'AMC One',
              dateStr: '2026-12-20',
              isLoading: false,
              amcFiltersActive: false,
              showtimes: { theater_id: 'amc-1', theater_name: 'AMC One', date: '2026-12-20', movies: [], total_showings: 0 },
              error: null,
            },
          },
        })
      );
    });
    expect(latestState.theaterId).toBe('amc-1');
    expect(latestState.selectedDate).toBe('2026-12-20');
    expect(latestState.bridge.overlayState.isLoading).toBe(false);
  });

  it('serves cached showtimes on navigateOrLoadCachedOverlay hit and posts MATINEER_NAVIGATE_AMC on cache miss', async () => {
    let latestState: any = null;
    const onUnpin = vi.fn();

    function Harness() {
      const [theaterId, setTheaterId] = useState('amc-1');
      const [selectedDate, setSelectedDate] = useState('2026-12-20');
      const bridge = useOverlayBridge({
        isOverlayMode: true,
        theaters: sampleTheaters,
        theaterId,
        selectedDate,
        currentTheater: sampleTheaters.find((t) => t.id === theaterId),
        setTheaterId,
        setSelectedDate,
        onUnpinShowing: onUnpin,
      });
      latestState = { theaterId, selectedDate, bridge };
      return null;
    }

    act(() => {
      root!.render(<Harness />);
    });
    parentPostMessage.mockClear();

    // 1. Cache hit: updates UI directly without posting navigation
    fetchCachedShowtimesMock.mockResolvedValueOnce({
      theater_id: 'amc-2',
      theater_name: 'AMC Two',
      date: '2026-12-21',
      movies: [{ title: 'Cached Movie', runtime_min: 100, runtime_str: '1h 40m', showings_by_format: {} }],
      total_showings: 1,
    });

    await act(async () => {
      latestState.bridge.navigateOrLoadCachedOverlay('amc-2', '2026-12-21');
      await Promise.resolve();
    });

    expect(latestState.theaterId).toBe('amc-2');
    expect(latestState.selectedDate).toBe('2026-12-21');
    expect(parentPostMessage).not.toHaveBeenCalled();

    // 2. Cache miss: posts MATINEER_NAVIGATE_AMC to host
    fetchCachedShowtimesMock.mockResolvedValueOnce(null);

    await act(async () => {
      latestState.bridge.navigateOrLoadCachedOverlay('amc-1', '2026-12-22');
      await Promise.resolve();
    });

    expect(parentPostMessage).toHaveBeenCalledWith(
      {
        type: 'MATINEER_NAVIGATE_AMC',
        payload: {
          theaterId: 'amc-1',
          dateStr: '2026-12-22',
          url: 'https://www.amctheatres.com/movie-theatres/denver/amc-1/showtimes?date=2026-12-22',
        },
      },
      'https://www.amctheatres.com'
    );
  });
});
