import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  clearPastSavedSchedules,
  deleteSavedSchedule,
  fetchSavedSchedules,
  saveSchedule,
} from "../api/client";
import type { SavedSchedule, Schedule } from "../types/api";
import {
  dehydrateScheduleToRecord,
  getSavedScheduleCutoffDateStr,
  getScheduleFingerprint,
  hydrateSavedSchedule,
} from "../../../shared/utils/savedSchedules";

export function useSavedSchedules() {
  const [savedSchedules, setSavedSchedules] = useState<SavedSchedule[]>([]);
  const savedSchedulesRef = useRef<SavedSchedule[]>(savedSchedules);
  savedSchedulesRef.current = savedSchedules;

  const prunePastSchedules = useCallback((items: SavedSchedule[]): SavedSchedule[] => {
    const cutoff = getSavedScheduleCutoffDateStr();
    const hasExpired = items.some((s) => s.date_str < cutoff);
    if (!hasExpired) return items;

    clearPastSavedSchedules(cutoff).catch((err) => {
      console.warn("[useSavedSchedules] Failed to prune past schedules:", err);
    });
    return items.filter((s) => s.date_str >= cutoff);
  }, []);

  useEffect(() => {
    let active = true;
    fetchSavedSchedules()
      .then((items) => {
        if (active && Array.isArray(items)) {
          setSavedSchedules(prunePastSchedules(items));
        }
      })
      .catch((err) => {
        console.warn("[useSavedSchedules] Failed to load saved schedules:", err);
      });
    return () => {
      active = false;
    };
  }, [prunePastSchedules]);

  useEffect(() => {
    const syncPrune = () => {
      const cutoff = getSavedScheduleCutoffDateStr();
      if (savedSchedulesRef.current.some((s) => s.date_str < cutoff)) {
        setSavedSchedules((prev) => prunePastSchedules(prev));
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        syncPrune();
      }
    };

    const now = new Date();
    const next6Am = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getHours() < 6 ? now.getDate() : now.getDate() + 1,
      6,
      0,
      0,
      500
    );
    const timer = window.setTimeout(syncPrune, Math.max(1000, next6Am.getTime() - now.getTime()));

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", syncPrune);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", syncPrune);
    };
  }, [prunePastSchedules]);

  const savedIds = useMemo(
    () => new Set(savedSchedules.map((s) => s.id)),
    [savedSchedules]
  );

  const isScheduleSaved = useCallback(
    (theaterId: string, dateStr: string, schedule: Schedule): boolean => {
      if (!theaterId || !dateStr) return false;
      return savedIds.has(getScheduleFingerprint(theaterId, dateStr, schedule));
    },
    [savedIds]
  );

  const handleRemoveSavedSchedule = useCallback(async (id: string): Promise<void> => {
    const removedItem = savedSchedulesRef.current.find((s) => s.id === id);
    setSavedSchedules((prev) => prev.filter((s) => s.id !== id));
    try {
      await deleteSavedSchedule(id);
    } catch (err) {
      console.error("[useSavedSchedules] Failed to remove saved schedule:", err);
      if (removedItem) {
        setSavedSchedules((prev) =>
          prev.some((s) => s.id === id) ? prev : [...prev, removedItem]
        );
      }
    }
  }, []);

  const handleToggleSaveSchedule = useCallback(
    async (
      theaterId: string,
      theaterName: string,
      dateStr: string,
      schedule: Schedule
    ): Promise<void> => {
      if (!theaterId || !dateStr) return;
      const id = getScheduleFingerprint(theaterId, dateStr, schedule);

      if (savedIds.has(id)) {
        await handleRemoveSavedSchedule(id);
        return;
      }

      const req = {
        theater_id: theaterId,
        theater_name: theaterName || theaterId,
        date_str: dateStr,
        schedule,
      };
      const optimistic = hydrateSavedSchedule(dehydrateScheduleToRecord(req));
      setSavedSchedules((prev) =>
        prev.some((s) => s.id === optimistic.id) ? prev : [...prev, optimistic]
      );
      try {
        const persisted = await saveSchedule(req);
        setSavedSchedules((prev) =>
          prev.map((s) => (s.id === persisted.id ? persisted : s))
        );
      } catch (err) {
        console.error("[useSavedSchedules] Failed to save schedule:", err);
        setSavedSchedules((prev) => prev.filter((s) => s.id !== optimistic.id));
      }
    },
    [savedIds, handleRemoveSavedSchedule]
  );

  return {
    savedSchedules,
    isScheduleSaved,
    handleToggleSaveSchedule,
    handleRemoveSavedSchedule,
  };
}
