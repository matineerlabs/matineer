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
const OVERLAY_HOST_ID = 'matineer-amc-overlay-host';
const EARLY_MASK_STYLE_ID = 'matineer-early-mask-style';
const OVERLAY_SUPPRESS_STYLE_ID = 'matineer-overlay-suppress-style';
const MATINEER_FAVICON_ID = 'matineer-tab-favicon';
const MATINEER_TAB_TITLE = 'Matineer';
const SESSION_OPEN_KEY = 'matineer_overlay_open';

export default defineContentScript({
  matches: ['https://www.amctheatres.com/movie-theatres/*/*/showtimes*'],
  runAt: 'document_start',

  main() {
    const parser = new AmcHtmlParser();
    const extensionOrigin = new URL(chrome.runtime.getURL('index.html')).origin;

    let isOverlayOpen = false;
    let isAwaitingFastPathSwap = false;
    let syncSeq = 0;
    let prevHtmlOverflow: string | null = null;
    let lastUrl = window.location.href;
    let lastFingerprint = '';
    let lastState: MatineerSyncStateMessage['payload'] | null = null;

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let loadingFallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let fastPathFallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let revealIframeTimer: ReturnType<typeof setTimeout> | null = null;

    let overlayHost: HTMLElement | null = null;
    let iframeEl: HTMLIFrameElement | null = null;
    let domObserver: MutationObserver | null = null;
    let headObserver: MutationObserver | null = null;
    let originalTitle: string | null = null;
    const originalIconHrefs = new Map<HTMLLinkElement, string>();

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
        dialog[aria-label="Loading" i] { display: none !important; }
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
      style.textContent = `dialog[aria-label="Loading" i] { display: none !important; }`;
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

    function applyMatineerTabBranding() {
      if (!isOverlayOpen) return;
      if (document.title !== MATINEER_TAB_TITLE) {
        originalTitle = document.title;
        document.title = MATINEER_TAB_TITLE;
      }
      const head = document.head;
      if (!head) return;

      const matineerIconUrl = chrome.runtime.getURL('icon/32.png');
      const existingIcons = head.querySelectorAll<HTMLLinkElement>('link[rel*="icon" i]');
      if (existingIcons.length > 0) {
        for (const link of existingIcons) {
          if (link.href !== matineerIconUrl) {
            if (!originalIconHrefs.has(link)) {
              originalIconHrefs.set(link, link.href);
            }
            link.href = matineerIconUrl;
          }
        }
        return;
      }

      const iconLink = document.createElement('link');
      iconLink.id = MATINEER_FAVICON_ID;
      iconLink.rel = 'icon';
      iconLink.type = 'image/png';
      iconLink.href = matineerIconUrl;
      head.appendChild(iconLink);
    }

    function startTabBrandingGuard() {
      applyMatineerTabBranding();
      const observeHead = () => {
        if (!isOverlayOpen || !document.head || headObserver) return;
        applyMatineerTabBranding();
        headObserver = new MutationObserver(() => {
          applyMatineerTabBranding();
        });
        headObserver.observe(document.head, {
          childList: true,
          subtree: true,
          characterData: true,
        });
      };

      if (document.head) {
        observeHead();
      } else {
        document.addEventListener('DOMContentLoaded', observeHead, { once: true });
      }
    }

    function stopTabBrandingGuard() {
      if (headObserver) {
        headObserver.disconnect();
        headObserver = null;
      }
      document.getElementById(MATINEER_FAVICON_ID)?.remove();
      for (const [link, origHref] of originalIconHrefs) {
        if (link.isConnected && link.href !== origHref) {
          link.href = origHref;
        }
      }
      originalIconHrefs.clear();
      if (originalTitle !== null && document.title === MATINEER_TAB_TITLE) {
        document.title = originalTitle;
      }
      originalTitle = null;
    }

    function openOverlay(options: { applyBranding?: boolean } = {}) {
      const { applyBranding = true } = options;
      if (isOverlayOpen) {
        if (applyBranding) {
          startTabBrandingGuard();
        }
        return;
      }
      isOverlayOpen = true;
      lockHostScroll();
      installOverlaySuppressStyle();
      if (applyBranding) {
        startTabBrandingGuard();
      }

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
          if (revealIframeTimer) clearTimeout(revealIframeTimer);
          revealIframeTimer = setTimeout(() => {
            revealIframeTimer = null;
            revealIframe();
          }, 400);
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
      if (revealIframeTimer) {
        clearTimeout(revealIframeTimer);
        revealIframeTimer = null;
      }
      removeEarlyMask();
      removeOverlaySuppressStyle();
      stopTabBrandingGuard();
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
      syncSeq += 1;
      void setTabOverlayOpen(false);
      closeOverlay();
      if (domObserver) {
        domObserver.disconnect();
        domObserver = null;
      }
      clearFastPathTimer();
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      if (loadingFallbackTimer) {
        clearTimeout(loadingFallbackTimer);
        loadingFallbackTimer = null;
      }
      lastFingerprint = '';
      lastState = null;
    }

    async function syncShowtimes(options: { force?: boolean; ignoreLoading?: boolean } = {}) {
      const { force = false, ignoreLoading = false } = options;

      if (!isOverlayOpen) return;

      if (!isAmcShowtimesPath(window.location.pathname)) {
        cleanupOnRouteExit();
        return;
      }

      const ctx = extractAmcPageContext(document, window.location);

      if (!ignoreLoading && isAmcResultsLoading(document)) {
        clearFastPathTimer();
        if (!loadingFallbackTimer) {
          loadingFallbackTimer = setTimeout(() => {
            loadingFallbackTimer = null;
            void syncShowtimes({ force: true, ignoreLoading: true });
          }, LOADING_FALLBACK_MS);
        }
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
      const seq = ++syncSeq;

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

        if (!isOverlayOpen || seq !== syncSeq) return;

        if (response?.error) {
          throw new Error(response.error);
        }

        lastState = {
          ...ctx,
          isLoading: false,
          showtimes: response,
          error: null,
        };
        postStateToIframe();
      } catch (err: any) {
        if (!isOverlayOpen || seq !== syncSeq) return;
        lastFingerprint = '';
        lastState = {
          ...ctx,
          isLoading: false,
          showtimes: null,
          error: err?.message || 'Failed to ingest AMC showtimes.',
        };
        postStateToIframe();
      }
    }

    function scheduleSync(force = false) {
      if (!isOverlayOpen) return;

      if (!isAmcShowtimesPath(window.location.pathname)) {
        cleanupOnRouteExit();
        return;
      }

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

      if (!isOverlayOpen) return;

      syncSeq += 1;
      lastFingerprint = '';
      const ctx = extractAmcPageContext(document, window.location);
      lastState = {
        ...ctx,
        isLoading: true,
        showtimes: null,
        error: null,
      };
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
      if (typeof url !== 'string') return;
      try {
        const parsed = new URL(url);
        if (parsed.origin !== 'https://www.amctheatres.com' || !isAmcShowtimesPath(parsed.pathname)) {
          return;
        }
      } catch {
        return;
      }

      const currentCtx = extractAmcPageContext(document, window.location);
      if (
        theaterId &&
        theaterId === currentCtx.theaterId &&
        (!dateStr || dateStr === currentCtx.dateStr)
      ) {
        void syncShowtimes({ force: true, ignoreLoading: false });
        return;
      }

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
        postStateToIframe();

        fastPathFallbackTimer = setTimeout(() => {
          fastPathFallbackTimer = null;
          isAwaitingFastPathSwap = false;
          const latestUrl = new URL(window.location.href);
          const urlDateParam = latestUrl.searchParams.get('date');
          const alreadyUpdated =
            window.location.href !== urlBeforeSwitch ||
            isAmcResultsLoading(document) ||
            (isDateOnlySwitch
              ? Boolean(urlDateParam && urlDateParam === dateStr)
              : extractAmcPageContext(document, window.location).theaterId === theaterId);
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
        case 'MATINEER_REQUEST_RESYNC':
          void syncShowtimes({ force: true, ignoreLoading: false });
          break;
        case 'MATINEER_RELOAD_AMC':
          void setTabOverlayOpen(true).finally(() => {
            window.location.reload();
          });
          break;
        case 'MATINEER_NAVIGATE_AMC':
          if (data.payload) {
            void handleNavigateAmc(data.payload);
          }
          break;
      }
    });

    (window as any).navigation?.addEventListener('navigatesuccess', handleRouteChange);
    window.addEventListener('popstate', handleRouteChange);
    window.addEventListener('hashchange', handleRouteChange);

    function startDomObservation() {
      if (!isOverlayOpen || !document.body || domObserver) return;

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
        openOverlay({ applyBranding: false });
      }

      chrome.runtime
        .sendMessage({ action: 'GET_TAB_OVERLAY_STATE' })
        .then((res: IpcResponse<'GET_TAB_OVERLAY_STATE'> | undefined) => {
          if (res?.open && isAmcShowtimesPath(window.location.pathname)) {
            setSessionOverlayFlag(true);
            openOverlay({ applyBranding: true });
            if (document.body) {
              startDomObservation();
            } else {
              document.addEventListener('DOMContentLoaded', startDomObservation, { once: true });
            }
          } else {
            setSessionOverlayFlag(false);
            closeOverlay();
          }
        })
        .catch(() => {
          setSessionOverlayFlag(false);
          closeOverlay();
        });
    }
  },
});
