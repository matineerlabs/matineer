import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

describe('amcQueue.content waiting room banner', () => {
  const originalLocation = window.location;
  let sendMessageMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    vi.resetModules();
    document.body.innerHTML = '';
    document.getElementById('matineer-queue-banner-host')?.remove();

    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { href: 'https://queue.amctheatres.com/?c=amc' },
    });

    (globalThis as any).defineContentScript = (config: { main: () => void }) => {
      config.main();
      return config;
    };
  });

  afterEach(() => {
    document.getElementById('matineer-queue-banner-host')?.remove();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
    vi.useRealTimers();
  });

  it('mounts banner when tab overlay is open and Cancel clears overlay state', async () => {
    sendMessageMock = vi.fn((msg: any) => {
      if (msg.action === 'GET_TAB_OVERLAY_STATE') return Promise.resolve({ open: true });
      if (msg.action === 'SET_TAB_OVERLAY_STATE') return Promise.resolve({ success: true, open: false });
      return Promise.resolve({});
    });

    (globalThis as any).chrome = {
      runtime: {
        getURL: (path: string) => `chrome-extension://test-ext-id/${path}`,
        sendMessage: sendMessageMock,
      },
    };

    await import('../amcQueue.content');
    await vi.advanceTimersByTimeAsync(1600);

    const host = document.getElementById('matineer-queue-banner-host');
    expect(host).not.toBeNull();
    const cancelBtn = host!.shadowRoot!.querySelector<HTMLButtonElement>('.cancel-btn');
    expect(cancelBtn).not.toBeNull();

    cancelBtn!.click();
    await Promise.resolve();
    await Promise.resolve();

    expect(sendMessageMock).toHaveBeenCalledWith({
      action: 'SET_TAB_OVERLAY_STATE',
      payload: { open: false },
    });
    expect(window.location.href).toBe('chrome-extension://test-ext-id/index.html');
  });

  it('does not mount banner when tab overlay is closed', async () => {
    sendMessageMock = vi.fn().mockResolvedValue({ open: false });
    (globalThis as any).chrome = {
      runtime: {
        getURL: (path: string) => `chrome-extension://test-ext-id/${path}`,
        sendMessage: sendMessageMock,
      },
    };

    await import('../amcQueue.content');
    await vi.advanceTimersByTimeAsync(2000);

    expect(document.getElementById('matineer-queue-banner-host')).toBeNull();
  });
});
