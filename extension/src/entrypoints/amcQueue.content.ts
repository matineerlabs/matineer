import type { IpcResponse } from '../shared/types/ipc';

const BANNER_DELAY_MS = 1500;
const BANNER_HOST_ID = 'matineer-queue-banner-host';

export default defineContentScript({
  matches: ['https://queue.amctheatres.com/*'],
  runAt: 'document_idle',

  main() {
    let bannerHost: HTMLElement | null = null;
    let bannerTimer: ReturnType<typeof setTimeout> | null = null;

    function mountTopBanner() {
      if (bannerHost || document.getElementById(BANNER_HOST_ID)) return;

      bannerHost = document.createElement('div');
      bannerHost.id = BANNER_HOST_ID;
      bannerHost.style.position = 'fixed';
      bannerHost.style.top = '0';
      bannerHost.style.left = '0';
      bannerHost.style.right = '0';
      bannerHost.style.zIndex = '2147483640';

      const shadow = bannerHost.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = `
        :host {
          display: block;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        }
        .bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 10px 16px;
          background: #0f172a;
          border-bottom: 1px solid rgba(56, 189, 248, 0.35);
          color: #f8fafc;
          font-size: 13px;
          line-height: 1.4;
          box-shadow: 0 4px 16px rgba(2, 6, 23, 0.45);
        }
        .left {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 0;
        }
        .icon {
          width: 20px;
          height: 20px;
          border-radius: 4px;
          flex-shrink: 0;
        }
        .text {
          color: #e2e8f0;
        }
        .text strong {
          color: #ffffff;
          font-weight: 600;
        }
        .cancel-btn {
          flex-shrink: 0;
          padding: 5px 12px;
          border-radius: 7px;
          border: 1px solid rgba(148, 163, 184, 0.35);
          background: #1e293b;
          color: #e2e8f0;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          transition: background 0.12s ease, border-color 0.12s ease;
        }
        .cancel-btn:hover {
          background: #334155;
          border-color: rgba(148, 163, 184, 0.65);
          color: #ffffff;
        }
      `;

      const bar = document.createElement('div');
      bar.className = 'bar';

      const left = document.createElement('div');
      left.className = 'left';

      const icon = document.createElement('img');
      icon.className = 'icon';
      icon.src = chrome.runtime.getURL('icon/32.png');
      icon.alt = '';

      const text = document.createElement('span');
      text.className = 'text';
      const strong = document.createElement('strong');
      strong.textContent = 'Matineer:';
      text.append(
        strong,
        " AMC's waiting room is active due to high demand. Keep this tab open and Matineer will automatically resume once you're through."
      );

      left.append(icon, text);

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'cancel-btn';
      cancelBtn.textContent = 'Cancel';
      cancelBtn.addEventListener('click', () => {
        void chrome.runtime
          .sendMessage({ action: 'SET_TAB_OVERLAY_STATE', payload: { open: false } })
          .catch(() => {})
          .finally(() => {
            window.location.href = chrome.runtime.getURL('index.html');
          });
      });

      bar.append(left, cancelBtn);
      shadow.append(style, bar);

      const mountTarget = document.documentElement || document.body;
      mountTarget?.appendChild(bannerHost);

      if (document.body) {
        const measuredHeight = Math.ceil(bannerHost.getBoundingClientRect().height);
        document.body.style.paddingTop = `${measuredHeight > 0 ? measuredHeight : 48}px`;
      }
    }

    window.addEventListener('pagehide', () => {
      if (bannerTimer) {
        clearTimeout(bannerTimer);
        bannerTimer = null;
      }
    });

    chrome.runtime
      .sendMessage({ action: 'GET_TAB_OVERLAY_STATE' })
      .then((res: IpcResponse<'GET_TAB_OVERLAY_STATE'> | undefined) => {
        if (res?.open) {
          bannerTimer = setTimeout(() => {
            bannerTimer = null;
            mountTopBanner();
          }, BANNER_DELAY_MS);
        }
      })
      .catch(() => {});
  },
});
