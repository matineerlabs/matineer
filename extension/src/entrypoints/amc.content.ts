import { AmcHtmlParser } from '../shared/utils/parser';
import {
  computeShowtimesFingerprint,
  extractAmcPageContext,
  isAmcResultsLoading,
  isAmcShowtimesPath,
  tryFastPathDateSelectSwitch,
  tryFastPathTheaterSelectSwitch,
} from '../shared/utils/amcOverlayContext';
import type { IpcResponse } from '../shared/types/ipc';
import type {
  MatineerIframeToHostMessage,
  MatineerSyncStateMessage,
} from '../shared/types/overlay';

const DEBOUNCE_MS = 350;
const LOADING_FALLBACK_MS = 5000;
const FAST_PATH_FALLBACK_MS = 2000;
const TRIGGER_HOST_ID = 'matineer-amc-trigger-host';
const OVERLAY_HOST_ID = 'matineer-amc-overlay-host';
const EARLY_MASK_STYLE_ID = 'matineer-early-mask-style';
const OVERLAY_SUPPRESS_STYLE_ID = 'matineer-overlay-suppress-style';
const SESSION_OPEN_KEY = 'matineer_overlay_open';

export default defineContentScript({
  matches: ['*://www.amctheatres.com/*'],
  runAt: 'document_start',

  main() {
    const parser = new AmcHtmlParser();
    const extensionOrigin = new URL(chrome.runtime.getURL('index.html')).origin;

    let isOverlayOpen = false;
    let isAwaitingFastPathSwap = false;
    let prevHtmlOverflow: string | null = null;
    let lastUrl = window.location.href;
    let lastFingerprint = '';
    let lastState: MatineerSyncStateMessage['payload'] | null = null;

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let loadingFallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let fastPathFallbackTimer: ReturnType<typeof setTimeout> | null = null;

    let triggerHost: HTMLElement | null = null;
    let triggerCountPill: HTMLElement | null = null;
    let overlayHost: HTMLElement | null = null;
    let iframeEl: HTMLIFrameElement | null = null;
    let domObserver: MutationObserver | null = null;

    function getSessionOverlayFlag(): boolean {
      try {
        return window.sessionStorage.getItem(SESSION_OPEN_KEY) === '1';
      } catch {
        return false;
      }
    }

    function setSessionOverlayFlag(open: boolean) {
      try {
        if (open) {
          window.sessionStorage.setItem(SESSION_OPEN_KEY, '1');
        } else {
          window.sessionStorage.removeItem(SESSION_OPEN_KEY);
        }
      } catch {
        // Ignore storage restrictions
      }
    }

    function installEarlyMask() {
      if (document.getElementById(EARLY_MASK_STYLE_ID)) return;
      const root = document.documentElement;
      if (!root) return;
      const style = document.createElement('style');
      style.id = EARLY_MASK_STYLE_ID;
      style.textContent = `
        html { background: #0b0f19 !important; overflow: hidden !important; }
        body { visibility: hidden !important; }
        dialog { display: none !important; }
      `;
      root.appendChild(style);
    }

    function removeEarlyMask() {
      document.getElementById(EARLY_MASK_STYLE_ID)?.remove();
    }

    function installOverlaySuppressStyle() {
      if (document.getElementById(OVERLAY_SUPPRESS_STYLE_ID)) return;
      const root = document.documentElement;
      if (!root) return;
      const style = document.createElement('style');
      style.id = OVERLAY_SUPPRESS_STYLE_ID;
      style.textContent = `dialog { display: none !important; }`;
      root.appendChild(style);
    }

    function removeOverlaySuppressStyle() {
      document.getElementById(OVERLAY_SUPPRESS_STYLE_ID)?.remove();
    }

    function revealIframe() {
      if (iframeEl) {
        iframeEl.style.opacity = '1';
      }
    }

    function setTabOverlayOpen(open: boolean) {
      setSessionOverlayFlag(open);
      return chrome.runtime
        .sendMessage({
          action: 'SET_TAB_OVERLAY_STATE',
          payload: { open },
        })
        .catch(() => ({ success: false, open }));
    }

    function postStateToIframe() {
      if (!iframeEl?.contentWindow || !lastState) return;
      const msg: MatineerSyncStateMessage = {
        type: 'MATINEER_SYNC_STATE',
        payload: lastState,
      };
      iframeEl.contentWindow.postMessage(msg, extensionOrigin);
    }

    function updateTriggerLabel(text: string) {
      if (triggerCountPill) {
        triggerCountPill.textContent = text;
      }
    }

    function ensureTriggerMounted() {
      const mainEl = document.querySelector<HTMLElement>('#showtime-results');
      if (!mainEl && !document.body) return;

      if (triggerHost && mainEl && mainEl.contains(triggerHost)) return;

      if (!triggerHost) {
        triggerHost = document.createElement('div');
        triggerHost.id = TRIGGER_HOST_ID;
        const shadow = triggerHost.attachShadow({ mode: 'open' });

        const style = document.createElement('style');
        style.textContent = `
          :host {
            display: block;
            margin: 12px 16px 4px;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          }
          .matineer-trigger {
            display: inline-flex;
            align-items: center;
            gap: 10px;
            padding: 9px 14px;
            border-radius: 10px;
            border: 1px solid rgba(56, 189, 248, 0.45);
            background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
            color: #f8fafc;
            font-size: 13px;
            font-weight: 600;
            cursor: pointer;
            box-shadow: 0 4px 14px rgba(2, 6, 23, 0.45);
            transition: transform 0.12s ease, border-color 0.12s ease, box-shadow 0.12s ease;
          }
          .matineer-trigger:hover {
            border-color: rgba(56, 189, 248, 0.85);
            transform: translateY(-1px);
            box-shadow: 0 6px 18px rgba(14, 165, 233, 0.25);
          }
          .matineer-trigger img {
            width: 18px;
            height: 18px;
            border-radius: 4px;
          }
          .matineer-pill {
            padding: 2px 8px;
            border-radius: 9999px;
            background: rgba(56, 189, 248, 0.18);
            color: #7dd3fc;
            font-size: 11px;
            font-weight: 600;
          }
        `;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'matineer-trigger';
        btn.addEventListener('click', () => {
          void setTabOverlayOpen(true);
          openOverlay();
        });

        const icon = document.createElement('img');
        icon.src = chrome.runtime.getURL('icon/32.png');
        icon.alt = '';

        const label = document.createElement('span');
        label.textContent = 'Plan Marathon with Matineer';

        triggerCountPill = document.createElement('span');
        triggerCountPill.className = 'matineer-pill';
        triggerCountPill.textContent = 'Loading...';

        btn.append(icon, label, triggerCountPill);
        shadow.append(style, btn);
      }

      if (mainEl) {
        triggerHost.style.position = '';
        triggerHost.style.bottom = '';
        triggerHost.style.right = '';
        triggerHost.style.zIndex = '';
        mainEl.insertAdjacentElement('afterbegin', triggerHost);
      } else if (document.body && !document.body.contains(triggerHost)) {
        triggerHost.style.position = 'fixed';
        triggerHost.style.bottom = '20px';
        triggerHost.style.right = '20px';
        triggerHost.style.zIndex = '2147483630';
        document.body.appendChild(triggerHost);
      }
    }

    function lockHostScroll() {
      const root = document.documentElement;
      if (!root) return;
      if (prevHtmlOverflow === null) {
        prevHtmlOverflow = root.style.overflow;
      }
      root.style.overflow = 'hidden';
    }

    function restoreHostScroll() {
      const root = document.documentElement;
      if (!root || prevHtmlOverflow === null) return;
      root.style.overflow = prevHtmlOverflow;
      prevHtmlOverflow = null;
    }

    function openOverlay() {
      if (isOverlayOpen) return;
      isOverlayOpen = true;
      lockHostScroll();
      installOverlaySuppressStyle();

      if (!overlayHost) {
        overlayHost = document.createElement('div');
        overlayHost.id = OVERLAY_HOST_ID;
        overlayHost.style.position = 'fixed';
        overlayHost.style.inset = '0';
        overlayHost.style.width = '100vw';
        overlayHost.style.height = '100vh';
        overlayHost.style.zIndex = '2147483640';
        overlayHost.style.background = '#0b0f19';

        const shadow = overlayHost.attachShadow({ mode: 'open' });
        const style = document.createElement('style');
        style.textContent = `
          :host {
            display: block;
          }
          iframe {
            width: 100%;
            height: 100%;
            border: none;
            display: block;
            background: #0b0f19;
            opacity: 0;
            transition: opacity 0.12s ease;
          }
        `;

        iframeEl = document.createElement('iframe');
        iframeEl.src = chrome.runtime.getURL('index.html?mode=overlay');
        iframeEl.title = 'Matineer Marathon Planner';
        iframeEl.addEventListener('load', () => {
          postStateToIframe();
          setTimeout(revealIframe, 400);
        });

        shadow.append(style, iframeEl);
      }

      const mountTarget = document.documentElement || document.body;
      if (mountTarget && !mountTarget.contains(overlayHost)) {
        mountTarget.appendChild(overlayHost);
      }

      postStateToIframe();
    }

    function closeOverlay() {
      removeEarlyMask();
      removeOverlaySuppressStyle();
      if (!isOverlayOpen) return;
      isOverlayOpen = false;
      restoreHostScroll();
      overlayHost?.remove();
    }

    function clearFastPathTimer() {
      isAwaitingFastPathSwap = false;
      if (fastPathFallbackTimer) {
        clearTimeout(fastPathFallbackTimer);
        fastPathFallbackTimer = null;
      }
    }

    function cleanupOnRouteExit() {
      void setTabOverlayOpen(false);
      closeOverlay();
      clearFastPathTimer();
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      if (loadingFallbackTimer) {
        clearTimeout(loadingFallbackTimer);
        loadingFallbackTimer = null;
      }
      triggerHost?.remove();
      lastFingerprint = '';
      lastState = null;
    }

    async function syncShowtimes(options: { force?: boolean; ignoreLoading?: boolean } = {}) {
      const { force = false, ignoreLoading = false } = options;

      if (!isAmcShowtimesPath(window.location.pathname)) {
        cleanupOnRouteExit();
        return;
      }

      ensureTriggerMounted();
      const ctx = extractAmcPageContext(document, window.location);

      if (!ignoreLoading && isAmcResultsLoading(document)) {
        clearFastPathTimer();
        if (!lastState || !lastState.isLoading) {
          lastState = {
            ...ctx,
            isLoading: true,
            showtimes:
              lastState?.theaterId === ctx.theaterId && lastState?.dateStr === ctx.dateStr
                ? lastState.showtimes
                : null,
            error: null,
          };
          updateTriggerLabel('Loading...');
          postStateToIframe();
        }
        return;
      }

      // While a fast-path select switch has just been triggered and AMC has neither
      // updated the URL nor opened its loading indicator yet, avoid re-parsing the
      // previous date/theater's stale DOM cards.
      if (!ignoreLoading && isAwaitingFastPathSwap) {
        return;
      }

      if (loadingFallbackTimer) {
        clearTimeout(loadingFallbackTimer);
        loadingFallbackTimer = null;
      }

      const rootEl = document.querySelector('#showtime-results') || document;
      const movies = parser.parseDocument(rootEl);
      const fingerprint = computeShowtimesFingerprint({
        theaterId: ctx.theaterId,
        dateStr: ctx.dateStr,
        movies,
        amcFiltersActive: ctx.amcFiltersActive,
      });

      if (!force && fingerprint === lastFingerprint && lastState && !lastState.isLoading) {
        return;
      }

      clearFastPathTimer();
      lastFingerprint = fingerprint;

      try {
        const response = (await chrome.runtime.sendMessage({
          action: 'INGEST_AMC_SHOWTIMES',
          payload: {
            theater_id: ctx.theaterId,
            theater_name: ctx.theaterName,
            date_str: ctx.dateStr,
            showtimes_url: ctx.showtimesUrl,
            movies,
            amc_filters_active: ctx.amcFiltersActive,
          },
        })) as IpcResponse<'INGEST_AMC_SHOWTIMES'> & { error?: string };

        if (response?.error) {
          throw new Error(response.error);
        }

        lastState = {
          ...ctx,
          isLoading: false,
          showtimes: response,
          error: null,
        };
        const count = response.movies.length;
        updateTriggerLabel(`${count} ${count === 1 ? 'movie' : 'movies'}`);
        postStateToIframe();
      } catch (err: any) {
        lastState = {
          ...ctx,
          isLoading: false,
          showtimes: null,
          error: err?.message || 'Failed to ingest AMC showtimes.',
        };
        updateTriggerLabel('Retry');
        postStateToIframe();
      }
    }

    function scheduleSync(force = false) {
      if (!isAmcShowtimesPath(window.location.pathname)) {
        cleanupOnRouteExit();
        return;
      }

      ensureTriggerMounted();

      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void syncShowtimes({ force });
      }, DEBOUNCE_MS);
    }

    function handleRouteChange() {
      const currentUrl = window.location.href;
      if (currentUrl === lastUrl) return;
      lastUrl = currentUrl;
      clearFastPathTimer();

      if (!isAmcShowtimesPath(window.location.pathname)) {
        cleanupOnRouteExit();
        return;
      }

      lastFingerprint = '';
      const ctx = extractAmcPageContext(document, window.location);
      lastState = {
        ...ctx,
        isLoading: true,
        showtimes: null,
        error: null,
      };
      updateTriggerLabel('Loading...');
      postStateToIframe();

      if (loadingFallbackTimer) clearTimeout(loadingFallbackTimer);
      loadingFallbackTimer = setTimeout(() => {
        loadingFallbackTimer = null;
        void syncShowtimes({ force: true, ignoreLoading: true });
      }, LOADING_FALLBACK_MS);

      scheduleSync(false);
    }

    async function handleNavigateAmc(payload: {
      theaterId: string;
      dateStr: string;
      url: string;
    }) {
      const { theaterId, dateStr, url } = payload;
      if (typeof url !== 'string' || !url.startsWith('https://www.amctheatres.com/')) {
        return;
      }

      const currentCtx = extractAmcPageContext(document, window.location);
      const isDateOnlySwitch = Boolean(theaterId && theaterId === currentCtx.theaterId && dateStr);
      const isTheaterOnlySwitch = Boolean(
        theaterId && theaterId !== currentCtx.theaterId && (!dateStr || dateStr === currentCtx.dateStr)
      );

      let fastPathTriggered = false;
      if (isDateOnlySwitch) {
        fastPathTriggered = tryFastPathDateSelectSwitch(document, dateStr);
      } else if (isTheaterOnlySwitch) {
        fastPathTriggered = tryFastPathTheaterSelectSwitch(document, theaterId);
      }

      if (fastPathTriggered) {
        const urlBeforeSwitch = window.location.href;
        clearFastPathTimer();
        isAwaitingFastPathSwap = true;
        lastState = {
          ...currentCtx,
          theaterId: theaterId || currentCtx.theaterId,
          dateStr: dateStr || currentCtx.dateStr,
          isLoading: true,
          showtimes: null,
          error: null,
        };
        updateTriggerLabel('Loading...');
        postStateToIframe();

        fastPathFallbackTimer = setTimeout(() => {
          fastPathFallbackTimer = null;
          isAwaitingFastPathSwap = false;
          const latestCtx = extractAmcPageContext(document, window.location);
          const alreadyUpdated =
            window.location.href !== urlBeforeSwitch ||
            isAmcResultsLoading(document) ||
            (latestCtx.theaterId === theaterId && latestCtx.dateStr === dateStr);
          if (!alreadyUpdated) {
            void setTabOverlayOpen(true).finally(() => {
              window.location.href = url;
            });
          } else {
            scheduleSync(false);
          }
        }, FAST_PATH_FALLBACK_MS);
        return;
      }

      await setTabOverlayOpen(true);
      window.location.href = url;
    }

    window.addEventListener('message', (event: MessageEvent) => {
      if (event.origin !== extensionOrigin) return;
      if (!iframeEl?.contentWindow || event.source !== iframeEl.contentWindow) return;

      const data = event.data as MatineerIframeToHostMessage | undefined;
      if (!data || typeof data.type !== 'string') return;

      switch (data.type) {
        case 'MATINEER_IFRAME_READY':
          revealIframe();
          postStateToIframe();
          break;
        case 'MATINEER_CLOSE_OVERLAY':
          void setTabOverlayOpen(false);
          closeOverlay();
          break;
        case 'MATINEER_REQUEST_RESYNC':
          void syncShowtimes({ force: true, ignoreLoading: false });
          break;
        case 'MATINEER_NAVIGATE_AMC':
          if (data.payload) {
            void handleNavigateAmc(data.payload);
          }
          break;
      }
    });

    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (isOverlayOpen && e.key === 'Escape') {
        void setTabOverlayOpen(false);
        closeOverlay();
      }
    });

    (window as any).navigation?.addEventListener('navigatesuccess', handleRouteChange);
    window.addEventListener('popstate', handleRouteChange);
    window.addEventListener('hashchange', handleRouteChange);

    function startDomObservation() {
      if (!document.body || domObserver) return;

      domObserver = new MutationObserver(() => {
        if (window.location.href !== lastUrl) {
          handleRouteChange();
          return;
        }
        if (isAmcShowtimesPath(window.location.pathname)) {
          scheduleSync(false);
        }
      });

      domObserver.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['open'],
      });

      if (isAmcShowtimesPath(window.location.pathname)) {
        loadingFallbackTimer = setTimeout(() => {
          loadingFallbackTimer = null;
          void syncShowtimes({ force: true, ignoreLoading: true });
        }, LOADING_FALLBACK_MS);
        scheduleSync(false);
      }
    }

    if (isAmcShowtimesPath(window.location.pathname)) {
      if (getSessionOverlayFlag()) {
        installEarlyMask();
        openOverlay();
      }

      chrome.runtime
        .sendMessage({ action: 'GET_TAB_OVERLAY_STATE' })
        .then((res: IpcResponse<'GET_TAB_OVERLAY_STATE'> | undefined) => {
          if (res?.open && isAmcShowtimesPath(window.location.pathname)) {
            setSessionOverlayFlag(true);
            openOverlay();
          } else {
            setSessionOverlayFlag(false);
            closeOverlay();
          }
        })
        .catch(() => {
          if (!getSessionOverlayFlag()) {
            removeEarlyMask();
          }
        });
    }

    if (document.body) {
      startDomObservation();
    } else {
      document.addEventListener('DOMContentLoaded', startDomObservation, { once: true });
    }
  },
});
