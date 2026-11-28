import { db } from '../db';
import type { SaveScheduleRequest, SavedScheduleResponse } from '../../types/schemas';
import {
  dehydrateScheduleToRecord,
  hydrateSavedSchedule,
  migrateSavedScheduleRecord,
} from '../../utils/savedSchedules';

export class SavedSchedulesRepository {
  /**
   * Returns all valid saved schedules hydrated into UI-ready responses,
   * sorted chronologically by date, start time, and save timestamp.
   */
  async getAllSavedSchedules(): Promise<SavedScheduleResponse[]> {
    const rawRecords = await db.savedSchedules.toArray();
    const results: SavedScheduleResponse[] = [];

    for (const raw of rawRecords) {
      try {
        const migrated = migrateSavedScheduleRecord(raw);
        if (!migrated) {
          console.warn('[savedSchedulesRepo] Skipping malformed saved schedule record:', raw);
          continue;
        }
        results.push(hydrateSavedSchedule(migrated));
      } catch (err) {
        console.warn('[savedSchedulesRepo] Failed to hydrate saved schedule record:', err);
      }
    }

    results.sort((a, b) => {
      if (a.date_str !== b.date_str) return a.date_str.localeCompare(b.date_str);
      if (a.schedule.start_min !== b.schedule.start_min) {
        return a.schedule.start_min - b.schedule.start_min;
      }
      return a.saved_at - b.saved_at;
    });

    return results;
  }

  /**
   * Dehydrates and persists a schedule snapshot, deduplicating by deterministic fingerprint.
   */
  async saveSchedule(req: SaveScheduleRequest): Promise<SavedScheduleResponse> {
    const record = dehydrateScheduleToRecord(req);
    await db.savedSchedules.put(record);
    return hydrateSavedSchedule(record);
  }

  /**
   * Deletes a saved schedule by its deterministic ID.
   */
  async deleteSavedSchedule(id: string): Promise<void> {
    await db.savedSchedules.delete(id);
  }

  /**
   * Deletes all saved schedules whose date_str is strictly before `beforeDateStr`.
   */
  async clearPastSavedSchedules(beforeDateStr: string): Promise<number> {
    const keys = await db.savedSchedules.where('date_str').below(beforeDateStr).primaryKeys();
    if (keys.length === 0) return 0;
    await db.savedSchedules.bulkDelete(keys);
    return keys.length;
  }
}

export const savedSchedulesRepo = new SavedSchedulesRepository();
