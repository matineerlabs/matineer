import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ShowtimesResponse } from "../../../shared/types/schemas";
import type {
  MatineerHostToIframeMessage,
  MatineerIframeToHostMessage,
} from "../../../shared/types/overlay";
import { fetchCachedShowtimes, setTabOverlayState } from "../api/client";
import type { Theater } from "../types/api";
import { setStorageItem, STORAGE_KEYS } from "../../../shared/utils/storage";
import { resolveTheaterId } from "../../../shared/utils/theaterAliases";

const AMC_HOST_ORIGIN = "https://www.amctheatres.com";

export interface OverlayState {
  isLoading: boolean;
  showtimes: ShowtimesResponse | null;
  error: string | null;
  amcFiltersActive: boolean;
  theaterName: string;
}

interface UseOverlayBridgeParams {
  isOverlayMode: boolean;
  theaters: Theater[];
  theaterId: string;
  selectedDate: string;
  currentTheater: Theater | undefined;
  setTheaterId: React.Dispatch<React.SetStateAction<string>>;
  setSelectedDate: React.Dispatch<React.SetStateAction<string>>;
  onUnpinShowing: () => void;
}

export function useOverlayBridge({
  isOverlayMode,
  theaters,
  theaterId,
  selectedDate,
  currentTheater,
  setTheaterId,
  setSelectedDate,
  onUnpinShowing,
}: UseOverlayBridgeParams) {
  const [overlayState, setOverlayState] = useState<OverlayState>({
    isLoading: isOverlayMode,
    showtimes: null,
    error: null,
    amcFiltersActive: false,
    theaterName: "",
  });

  const hostPageContextRef = useRef<{ theaterId: string; dateStr: string }>({
    theaterId: "",
    dateStr: "",
  });
  const cachedViewTargetRef = useRef<{ theaterId: string; dateStr: string } | null>(null);
  const cacheLookupSeqRef = useRef<number>(0);
  const prevOverlayTheaterIdRef = useRef<string>("");
  const prevOverlayDateRef = useRef<string>("");

  const postToHost = useCallback(
    (msg: MatineerIframeToHostMessage) => {
      if (!isOverlayMode || window.parent === window) return;
      window.parent.postMessage(msg, AMC_HOST_ORIGIN);
    },
    [isOverlayMode]
  );

  const buildAmcShowtimesUrl = useCallback(
    (targetTheaterId: string, targetDateStr?: string): string => {
      const resolvedId = resolveTheaterId(targetTheaterId);
      const targetTheater = theaters.find((t) => t.id === resolvedId);
      let baseUrl =
        targetTheater?.showtimes_url ||
        (targetTheater?.city_slug
          ? `${AMC_HOST_ORIGIN}/movie-theatres/${targetTheater.city_slug}/${targetTheater.id}/showtimes`
          : "");
      if (
        !baseUrl &&
        resolvedId &&
        resolvedId === resolveTheaterId(theaterId) &&
        overlayState.showtimes?.theater_id &&
        resolveTheaterId(overlayState.showtimes.theater_id) === resolvedId
      ) {
        baseUrl = overlayState.showtimes.showtimes_url || "";
      }
      if (!baseUrl) return "";
      const cleanBase = baseUrl.split("?")[0] ?? baseUrl;
      return targetDateStr ? `${cleanBase}?date=${targetDateStr}` : cleanBase;
    },
    [theaters, theaterId, overlayState.showtimes?.showtimes_url, overlayState.showtimes?.theater_id]
  );

  const launcherTargetUrl = useMemo(() => {
    if (isOverlayMode || !theaterId || !selectedDate) return "";
    return buildAmcShowtimesUrl(theaterId, selectedDate);
  }, [isOverlayMode, theaterId, selectedDate, buildAmcShowtimesUrl]);

  // Overlay mode: listen for MATINEER_SYNC_STATE from content script & notify readiness
  useEffect(() => {
    if (!isOverlayMode) return;

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== AMC_HOST_ORIGIN) return;
      if (event.source !== window.parent) return;

      const msg = event.data as MatineerHostToIframeMessage | undefined;
      if (!msg || msg.type !== "MATINEER_SYNC_STATE" || !msg.payload) return;

      const {
        theaterId: nextTheaterId,
        theaterName: nextTheaterName,
        dateStr: nextDateStr,
        isLoading,
        amcFiltersActive,
        showtimes,
        error,
      } = msg.payload;

      const prevHost = hostPageContextRef.current;
      const hostContextChanged =
        Boolean(prevHost.theaterId || prevHost.dateStr) &&
        (nextTheaterId !== prevHost.theaterId || nextDateStr !== prevHost.dateStr);
      hostPageContextRef.current = { theaterId: nextTheaterId, dateStr: nextDateStr };

      const cachedTarget = cachedViewTargetRef.current;
      if (
        cachedTarget &&
        !hostContextChanged &&
        (nextTheaterId !== cachedTarget.theaterId || nextDateStr !== cachedTarget.dateStr)
      ) {
        return;
      }
      cachedViewTargetRef.current = null;

      const theaterChanged =
        Boolean(prevOverlayTheaterIdRef.current) &&
        Boolean(nextTheaterId) &&
        prevOverlayTheaterIdRef.current !== nextTheaterId;
      const dateChanged =
        Boolean(prevOverlayDateRef.current) &&
        Boolean(nextDateStr) &&
        prevOverlayDateRef.current !== nextDateStr;

      if (theaterChanged || dateChanged) {
        onUnpinShowing();
      }

      prevOverlayTheaterIdRef.current = nextTheaterId;
      prevOverlayDateRef.current = nextDateStr;

      setTheaterId(nextTheaterId);
      setSelectedDate(nextDateStr);
      setOverlayState({
        isLoading,
        showtimes,
        error: error ?? null,
        amcFiltersActive,
        theaterName: nextTheaterName,
      });
    };

    window.addEventListener("message", handleMessage);
    postToHost({ type: "MATINEER_IFRAME_READY" });
    return () => window.removeEventListener("message", handleMessage);
  }, [isOverlayMode, onUnpinShowing, postToHost, setTheaterId, setSelectedDate]);

  // Launcher mode: serve 1h cached showtimes immediately if available; otherwise enable tab overlay and redirect to AMC
  useEffect(() => {
    if (isOverlayMode || !theaterId || !selectedDate || !launcherTargetUrl) return;
    let cancelled = false;
    setOverlayState({
      isLoading: true,
      showtimes: null,
      error: null,
      amcFiltersActive: false,
      theaterName: currentTheater?.name || "",
    });
    (async () => {
      const cached = await fetchCachedShowtimes(theaterId, selectedDate).catch(() => null);
      if (cancelled) return;
      if (cached && cached.movies && cached.movies.length > 0) {
        setOverlayState({
          isLoading: false,
          showtimes: cached,
          error: null,
          amcFiltersActive: false,
          theaterName: cached.theater_name || currentTheater?.name || "",
        });
        return;
      }
      await setStorageItem(STORAGE_KEYS.THEATER_ID, theaterId).catch(() => {});
      await setTabOverlayState(true).catch(() => {});
      if (!cancelled) {
        window.location.href = launcherTargetUrl;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOverlayMode, theaterId, selectedDate, launcherTargetUrl]);

  const navigateOrLoadCachedOverlay = useCallback(
    (targetTheaterId: string, targetDateStr: string) => {
      const seq = ++cacheLookupSeqRef.current;
      void (async () => {
        const cached = await fetchCachedShowtimes(targetTheaterId, targetDateStr).catch(() => null);
        if (seq !== cacheLookupSeqRef.current) return;
        if (cached && cached.movies && cached.movies.length > 0) {
          cachedViewTargetRef.current = { theaterId: targetTheaterId, dateStr: targetDateStr };
          prevOverlayTheaterIdRef.current = targetTheaterId;
          prevOverlayDateRef.current = targetDateStr;
          onUnpinShowing();
          setTheaterId(targetTheaterId);
          setSelectedDate(targetDateStr);
          setOverlayState({
            isLoading: false,
            showtimes: cached,
            error: null,
            amcFiltersActive: false,
            theaterName: cached.theater_name || "",
          });
          return;
        }

        cachedViewTargetRef.current = null;
        const url = buildAmcShowtimesUrl(targetTheaterId, targetDateStr);
        if (url) {
          const targetTheaterName = theaters.find((t) => t.id === targetTheaterId)?.name || "";
          onUnpinShowing();
          setTheaterId(targetTheaterId);
          setSelectedDate(targetDateStr);
          setOverlayState((prev) => ({
            ...prev,
            isLoading: true,
            error: null,
            theaterName: targetTheaterName || prev.theaterName,
          }));
          postToHost({
            type: "MATINEER_NAVIGATE_AMC",
            payload: { theaterId: targetTheaterId, dateStr: targetDateStr, url },
          });
        }
      })();
    },
    [buildAmcShowtimesUrl, onUnpinShowing, postToHost, setSelectedDate, setTheaterId, theaters]
  );

  const externalSync = useMemo(() => {
    if (isOverlayMode) {
      return {
        enabled: true,
        isLoading: overlayState.isLoading,
        showtimes: overlayState.showtimes,
        error: overlayState.error,
        onRequestResync: () => {
          cacheLookupSeqRef.current += 1;
          if (!theaterId || !selectedDate) {
            postToHost({ type: "MATINEER_REQUEST_RESYNC" });
            return;
          }
          cachedViewTargetRef.current = null;
          const host = hostPageContextRef.current;
          if (host.theaterId === theaterId && host.dateStr === selectedDate) {
            setOverlayState((prev) => ({ ...prev, isLoading: true, error: null }));
            postToHost({ type: "MATINEER_RELOAD_AMC" });
            return;
          }
          const url = buildAmcShowtimesUrl(theaterId, selectedDate);
          if (url) {
            setOverlayState((prev) => ({ ...prev, isLoading: true, error: null }));
            postToHost({
              type: "MATINEER_NAVIGATE_AMC",
              payload: { theaterId, dateStr: selectedDate, url },
            });
          }
        },
      };
    }

    if (launcherTargetUrl) {
      return {
        enabled: true,
        isLoading: overlayState.isLoading,
        showtimes: overlayState.showtimes,
        error: overlayState.error,
        onRequestResync: () => {
          void (async () => {
            await setStorageItem(STORAGE_KEYS.THEATER_ID, theaterId).catch(() => {});
            await setTabOverlayState(true).catch(() => {});
            window.location.href = launcherTargetUrl;
          })();
        },
      };
    }

    return undefined;
  }, [
    isOverlayMode,
    overlayState.isLoading,
    overlayState.showtimes,
    overlayState.error,
    theaterId,
    selectedDate,
    launcherTargetUrl,
    buildAmcShowtimesUrl,
    postToHost,
  ]);

  const invalidateCacheLookup = useCallback(() => {
    cacheLookupSeqRef.current += 1;
    cachedViewTargetRef.current = null;
  }, []);

  return {
    overlayState,
    setOverlayState,
    postToHost,
    buildAmcShowtimesUrl,
    navigateOrLoadCachedOverlay,
    invalidateCacheLookup,
    externalSync,
  };
}
