import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

describe('amc.content overlay message security', () => {
  const originalLocation = window.location;
  let sendMessageMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.resetModules();
    document.head.innerHTML = '';
    document.body.innerHTML = '<div id="showtime-results"></div>';
    window.sessionStorage.clear();

    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        href: 'https://www.amctheatres.com/movie-theatres/denver/amc-westminster-24/showtimes?date=2026-10-15',
        pathname: '/movie-theatres/denver/amc-westminster-24/showtimes',
        search: '?date=2026-10-15',
        reload: vi.fn(),
      },
    });

    sendMessageMock = vi.fn((msg: any) => {
      if (msg.action === 'GET_TAB_OVERLAY_STATE') {
        return Promise.resolve({ open: true });
      }
      if (msg.action === 'SET_TAB_OVERLAY_STATE') {
        return Promise.resolve({ success: true, open: msg.payload?.open });
      }
      return Promise.resolve({ theater_id: 'amc-westminster-24', movies: [] });
    });

    (globalThis as any).chrome = {
      runtime: {
        getURL: (path: string) => `chrome-extension://test-ext-id/${path}`,
        sendMessage: sendMessageMock,
      },
    };

    (globalThis as any).defineContentScript = (config: { main: () => void }) => {
      config.main();
      return config;
    };

    await import('../amc.content');
    await vi.waitFor(() => {
      expect(document.getElementById('matineer-amc-overlay-host')).not.toBeNull();
    });
  });

  afterEach(() => {
    document.getElementById('matineer-amc-overlay-host')?.remove();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
  });

  it('ignores MATINEER_NAVIGATE_AMC messages from non-extension origins', async () => {
    const host = document.getElementById('matineer-amc-overlay-host')!;
    const iframe = host.shadowRoot!.querySelector('iframe')!;
    const initialHref = window.location.href;

    window.dispatchEvent(
      new MessageEvent('message', {
        origin: 'https://evil.example.com',
        source: iframe.contentWindow,
        data: {
          type: 'MATINEER_NAVIGATE_AMC',
          payload: {
            theaterId: 'amc-other-12',
            dateStr: '2026-10-16',
            url: 'https://www.amctheatres.com/movie-theatres/denver/amc-other-12/showtimes?date=2026-10-16',
          },
        },
      })
    );

    await new Promise((r) => setTimeout(r, 20));
    expect(window.location.href).toBe(initialHref);
  });

  it('rejects MATINEER_NAVIGATE_AMC URLs outside AMC showtimes paths', async () => {
    const host = document.getElementById('matineer-amc-overlay-host')!;
    const iframe = host.shadowRoot!.querySelector('iframe')!;
    const initialHref = window.location.href;

    window.dispatchEvent(
      new MessageEvent('message', {
        origin: 'chrome-extension://test-ext-id',
        source: iframe.contentWindow,
        data: {
          type: 'MATINEER_NAVIGATE_AMC',
          payload: {
            theaterId: 'amc-other-12',
            dateStr: '2026-10-16',
            url: 'https://evil.example.com/phish',
          },
        },
      })
    );

    await new Promise((r) => setTimeout(r, 20));
    expect(window.location.href).toBe(initialHref);
  });
});
