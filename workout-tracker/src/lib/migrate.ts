import { STORAGE_KEY, isExerciseType, isExerciseCategory, normalizeState, type WorkoutState } from './types';

export function readLegacyLocalStorage(storage: Pick<Storage, 'getItem'> | null | undefined): WorkoutState | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    // Must look like a backup/state
    if (!('schedule' in parsed) || !('done' in parsed)) return null;
    return normalizeState(parsed);
  } catch {
    return null;
  }
}

/** Perlu migrasi sekali ke versi 2 + id/jenis stabil + logs? */
export function needsMigration(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Record<string, unknown>;
  if (s.version !== 2) return true;
  if (!s.logs || typeof s.logs !== 'object') return true;
  const schedule = s.schedule && typeof s.schedule === 'object' ? s.schedule as Record<string, unknown> : {};
  for (const v of Object.values(schedule)) {
    if (!Array.isArray(v)) continue;
    for (const e of v) {
      if (!e || typeof e !== 'object') continue;
      const ex = e as Record<string, unknown>;
      if (typeof ex.id !== 'string' || !ex.id.trim()) return true;
      if (!isExerciseType(ex.jenis)) return true;
      if (!isExerciseCategory(ex.kategori)) return true;
    }
  }
  return false;
}
