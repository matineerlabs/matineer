import { useCallback, useEffect, useMemo, useState } from "react";
import {
  clearPastSavedSchedules,
  deleteSavedSchedule,
  fetchSavedSchedules,
  saveSchedule,
} from "../api/client";
import type { SavedSchedule, Schedule } from "../types/api";
import {
  dehydrateScheduleToRecord,
  getScheduleFingerprint,
  hydrateSavedSchedule,
} from "../../../shared/utils/savedSchedules";

export function useSavedSchedules() {
  const [savedSchedules, setSavedSchedules] = useState<SavedSchedule[]>([]);

  useEffect(() => {
    let active = true;
    fetchSavedSchedules()
      .then((items) => {
        if (active && Array.isArray(items)) {
          setSavedSchedules(items);
        }
      })
      .catch((err) => {
        console.warn("[useSavedSchedules] Failed to load saved schedules:", err);
      });
    return () => {
      active = false;
    };
  }, []);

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

  const handleToggleSaveSchedule = useCallback(
    async (
      theaterId: string,
      theaterName: string,
      dateStr: string,
      schedule: Schedule
    ): Promise<void> => {
      if (!theaterId || !dateStr) return;
      const id = getScheduleFingerprint(theaterId, dateStr, schedule);
      const alreadySaved = savedIds.has(id);

      if (alreadySaved) {
        let removedItem: SavedSchedule | undefined;
        setSavedSchedules((prev) => {
          removedItem = prev.find((s) => s.id === id);
          return prev.filter((s) => s.id !== id);
        });
        try {
          await deleteSavedSchedule(id);
        } catch (err) {
          console.error("[useSavedSchedules] Failed to delete saved schedule:", err);
          if (removedItem) {
            setSavedSchedules((prev) =>
              prev.some((s) => s.id === id) ? prev : [...prev, removedItem!]
            );
          }
        }
      } else {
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
      }
    },
    [savedIds]
  );

  const handleRemoveSavedSchedule = useCallback(async (id: string): Promise<void> => {
    let removedItem: SavedSchedule | undefined;
    setSavedSchedules((prev) => {
      removedItem = prev.find((s) => s.id === id);
      return prev.filter((s) => s.id !== id);
    });
    try {
      await deleteSavedSchedule(id);
    } catch (err) {
      console.error("[useSavedSchedules] Failed to remove saved schedule:", err);
      if (removedItem) {
        setSavedSchedules((prev) =>
          prev.some((s) => s.id === id) ? prev : [...prev, removedItem!]
        );
      }
    }
  }, []);

  const handleClearPastSchedules = useCallback(async (todayStr: string): Promise<void> => {
    if (!todayStr) return;
    let previous: SavedSchedule[] = [];
    setSavedSchedules((prev) => {
      previous = prev;
      return prev.filter((s) => s.date_str >= todayStr);
    });
    try {
      await clearPastSavedSchedules(todayStr);
    } catch (err) {
      console.error("[useSavedSchedules] Failed to clear past schedules:", err);
      setSavedSchedules(previous);
    }
  }, []);

  return {
    savedSchedules,
    isScheduleSaved,
    handleToggleSaveSchedule,
    handleRemoveSavedSchedule,
    handleClearPastSchedules,
  };
}
