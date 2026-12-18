import type { IpcResponse } from '../shared/types/ipc';
import { hasVisibleQueueChallenge } from '../shared/utils/amcQueueChallenge';

const CURTAIN_DURATION_MS = 10000;
const CURTAIN_WAIT_NOTE_MS = 3000;
const CURTAIN_HOST_ID = 'matineer-queue-curtain-host';
const BANNER_HOST_ID = 'matineer-queue-banner-host';

export default defineContentScript({
  matches: ['*://queue.amctheatres.com/*'],
  runAt: 'document_start',

  main() {
    let curtainHost: HTMLElement | null = null;
    let bannerHost: HTMLElement | null = null;
    let curtainTimer: ReturnType<typeof setTimeout> | null = null;
    let waitNoteTimer: ReturnType<typeof setTimeout> | null = null;
    let challengeObserver: MutationObserver | null = null;
    let curtainLifted = false;

    function hasInteractiveChallenge(): boolean {
      return hasVisibleQueueChallenge(document);
    }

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
      text.innerHTML =
        '<strong>Matineer:</strong> AMC&apos;s waiting room is active due to high demand. Keep this tab open and Matineer will automatically resume once you&apos;re through.';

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
        document.body.style.paddingTop = '48px';
      } else {
        document.addEventListener(
          'DOMContentLoaded',
          () => {
            if (document.body) {
              document.body.style.paddingTop = '48px';
            }
          },
          { once: true }
        );
      }
    }

    function liftCurtain() {
      if (curtainLifted) return;
      curtainLifted = true;

      if (curtainTimer) {
        clearTimeout(curtainTimer);
        curtainTimer = null;
      }
      if (waitNoteTimer) {
        clearTimeout(waitNoteTimer);
        waitNoteTimer = null;
      }
      if (challengeObserver) {
        challengeObserver.disconnect();
        challengeObserver = null;
      }

      mountTopBanner();

      if (curtainHost) {
        curtainHost.style.opacity = '0';
        const node = curtainHost;
        curtainHost = null;
        setTimeout(() => node.remove(), 180);
      }
    }

    function mountCurtain() {
      if (curtainLifted || curtainHost) return;

      curtainHost = document.createElement('div');
      curtainHost.id = CURTAIN_HOST_ID;
      curtainHost.style.position = 'fixed';
      curtainHost.style.inset = '0';
      curtainHost.style.width = '100vw';
      curtainHost.style.height = '100vh';
      curtainHost.style.zIndex = '2147483641';
      curtainHost.style.background = '#0b0f19';
      curtainHost.style.transition = 'opacity 0.18s ease';

      const shadow = curtainHost.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = `
        :host {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 100%;
          height: 100%;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        }
        .card {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 14px;
          color: #e2e8f0;
        }
        .brand {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .brand img {
          width: 32px;
          height: 32px;
          border-radius: 6px;
        }
        .brand span {
          font-size: 18px;
          font-weight: 800;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: #f8fafc;
        }
        .status {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 13px;
          color: #94a3b8;
        }
        .spinner {
          width: 14px;
          height: 14px;
          border: 2px solid rgba(56, 189, 248, 0.25);
          border-top-color: #38bdf8;
          border-radius: 50%;
          animation: spin 0.75s linear infinite;
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
        .peek-btn {
          margin-top: 6px;
          padding: 4px 10px;
          border-radius: 6px;
          border: 1px solid rgba(148, 163, 184, 0.25);
          background: transparent;
          color: #64748b;
          font-size: 11px;
          font-weight: 500;
          cursor: pointer;
          opacity: 0;
          pointer-events: none;
          transition: opacity 0.2s ease, color 0.12s ease, border-color 0.12s ease;
        }
        .peek-btn.visible {
          opacity: 1;
          pointer-events: auto;
        }
        .peek-btn:hover {
          color: #cbd5e1;
          border-color: rgba(148, 163, 184, 0.55);
        }
      `;

      const card = document.createElement('div');
      card.className = 'card';

      const brand = document.createElement('div');
      brand.className = 'brand';

      const icon = document.createElement('img');
      icon.src = chrome.runtime.getURL('icon/128-unbounded.png');
      icon.alt = '';

      const title = document.createElement('span');
      title.textContent = 'Matineer';
      brand.append(icon, title);

      const status = document.createElement('div');
      status.className = 'status';

      const spinner = document.createElement('div');
      spinner.className = 'spinner';

      const statusText = document.createElement('span');
      statusText.textContent = 'Connecting to AMC...';
      status.append(spinner, statusText);

      const peekBtn = document.createElement('button');
      peekBtn.type = 'button';
      peekBtn.className = 'peek-btn';
      peekBtn.textContent = 'Show AMC waiting room';
      peekBtn.addEventListener('click', liftCurtain);

      card.append(brand, status, peekBtn);
      shadow.append(style, card);

      const mountTarget = document.documentElement || document.body;
      mountTarget?.appendChild(curtainHost);

      if (hasInteractiveChallenge()) {
        liftCurtain();
        return;
      }

      if (document.documentElement) {
        challengeObserver = new MutationObserver(() => {
          if (hasInteractiveChallenge()) {
            liftCurtain();
          }
        });
        challengeObserver.observe(document.documentElement, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['style', 'class', 'hidden', 'aria-hidden'],
        });
      }

      waitNoteTimer = setTimeout(() => {
        waitNoteTimer = null;
        statusText.textContent = "Waiting for AMC's queue...";
        peekBtn.classList.add('visible');
      }, CURTAIN_WAIT_NOTE_MS);

      curtainTimer = setTimeout(liftCurtain, CURTAIN_DURATION_MS);
    }

    chrome.runtime
      .sendMessage({ action: 'GET_TAB_OVERLAY_STATE' })
      .then((res: IpcResponse<'GET_TAB_OVERLAY_STATE'> | undefined) => {
        if (res?.open) {
          mountCurtain();
        }
      })
      .catch(() => {});
  },
});
