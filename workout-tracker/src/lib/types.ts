export type ExerciseType = 'beban' | 'berat-badan' | 'durasi'
export type ExerciseCategory = 'calisthenic' | 'gym'

export const EXERCISE_TYPES: ExerciseType[] = ['beban', 'berat-badan', 'durasi']
export const EXERCISE_CATEGORIES: ExerciseCategory[] = ['gym', 'calisthenic']

export const CATEGORY_LABEL: Record<ExerciseCategory, string> = {
  'calisthenic': 'Calisthenic',
  'gym': 'GYM'
}

export const TYPE_LABEL: Record<ExerciseType, string> = {
  'beban': 'Beban',
  'berat-badan': 'Berat badan',
  'durasi': 'Durasi'
}

export interface Exercise {
  n: string;
  d: string;
  id: string;
  jenis: ExerciseType;
  kategori: ExerciseCategory;
}

export interface SetEntry {
  beban?: number;
  repetisi?: number;
  durasi?: number; // detik
  selesai: boolean;
}

export interface ExerciseLog {
  nama: string; // salinan nama saat pencatatan
  jenis: ExerciseType;
  kategori?: ExerciseCategory; // salinan kategori saat pencatatan
  set: SetEntry[];
}

/** logs[tanggal][id latihan] */
export type SessionLog = Record<string, ExerciseLog>;
export type Logs = Record<string, SessionLog>;

export interface WorkoutState {
  version: 2;
  schedule: Record<string, Exercise[]>;
  done: Record<string, boolean>;
  notes: Record<string, string>;
  labels: Record<string, string>;
  logs: Logs;
}

export const STORAGE_KEY = 'workout-tracker-v1';

let idCounter = 0
export function genId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto
  if (c?.randomUUID) { try { return c.randomUUID() } catch {} }
  idCounter += 1
  return `id-${Date.now().toString(36)}-${idCounter.toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function isExerciseType(v: unknown): v is ExerciseType {
  return v === 'beban' || v === 'berat-badan' || v === 'durasi'
}

export function isExerciseCategory(v: unknown): v is ExerciseCategory {
  return v === 'calisthenic' || v === 'gym'
}

export function defaultState(): WorkoutState {
  const mk = (n: string, d: string): Exercise => ({ n, d, id: genId(), jenis: 'beban', kategori: 'gym' })
  return {
    version: 2,
    schedule: {
      '0': [],
      '1': [
        mk('Push-up', '3 x 12'),
        mk('Dumbbell press', '3 x 10'),
        { ...mk('Plank', '3 x 45 detik'), jenis: 'durasi' }
      ],
      '2': [
        mk('Squat', '4 x 12'),
        mk('Lunge', '3 x 10 per kaki')
      ],
      '3': [],
      '4': [
        { ...mk('Pull-up / Row', '3 x 8'), jenis: 'berat-badan' },
        mk('Bicep curl', '3 x 12')
      ],
      '5': [
        mk('Deadlift', '4 x 8'),
        { ...mk('Core circuit', '15 menit'), jenis: 'durasi' }
      ],
      '6': [{ ...mk('Cardio ringan', '30 menit'), jenis: 'durasi' }]
    },
    done: {},
    notes: {},
    labels: {
      '0': 'Rest',
      '1': 'Upper Body',
      '2': 'Lower Body',
      '3': 'Rest',
      '4': 'Upper Body',
      '5': 'Lower Body',
      '6': 'Cardio'
    },
    logs: {}
  }
}

export const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/

/** Tanggal lokal YYYY-MM-DD yang benar-benar ada di kalender. */
export function isValidDateKey(k: string): boolean {
  if (!DATE_KEY.test(k)) return false
  const [y, m, d] = k.split('-').map(Number)
  if (m < 1 || m > 12 || d < 1 || d > 31) return false
  const dt = new Date(y, m - 1, d)
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d
}

function nonNegFinite(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v.replace(',', '.')) : NaN
  if (!Number.isFinite(n) || n < 0) return null
  return n
}

function normSet(raw: unknown): SetEntry | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const out: SetEntry = { selesai: r.selesai === true }
  const beban = nonNegFinite(r.beban); if (beban !== null) out.beban = beban
  const repsRaw = nonNegFinite(r.repetisi); if (repsRaw !== null) out.repetisi = Math.round(repsRaw)
  const dur = nonNegFinite(r.durasi); if (dur !== null) out.durasi = dur
  // baris kosong (tanpa angka & tidak selesai) dibuang
  if (out.beban === undefined && out.repetisi === undefined && out.durasi === undefined && !out.selesai) return null
  return out
}

function normLog(raw: unknown): ExerciseLog | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const set = Array.isArray(r.set) ? r.set.map(normSet).filter((s): s is SetEntry => s !== null) : []
  if (!set.length) return null
  return {
    nama: typeof r.nama === 'string' ? r.nama : '',
    jenis: isExerciseType(r.jenis) ? r.jenis : 'beban',
    ...(isExerciseCategory(r.kategori) ? { kategori: r.kategori } : {}),
    set
  }
}

export function normalizeState(input: unknown): WorkoutState {
  const d = defaultState()
  if (!input || typeof input !== 'object') return d
  const s = input as Record<string, unknown>
  const scheduleRaw = s.schedule && typeof s.schedule === 'object' ? s.schedule as Record<string, unknown> : {}
  const doneRaw = s.done && typeof s.done === 'object' ? s.done as Record<string, unknown> : {}
  const notesRaw = s.notes && typeof s.notes === 'object' ? s.notes as Record<string, unknown> : {}

  const normSchedule: Record<string, Exercise[]> = { ...d.schedule }
  for (let i = 0; i <= 6; i++) {
    const k = String(i)
    const v = scheduleRaw[k]
    if (Array.isArray(v)) {
      normSchedule[k] = v
        .filter((e) => e && typeof e === 'object')
        .map((e: Record<string, unknown>) => ({
          n: String(e.n ?? '').trim(),
          d: String(e.d ?? '').trim(),
          id: typeof e.id === 'string' && e.id.trim() ? e.id.trim() : genId(),
          jenis: isExerciseType(e.jenis) ? e.jenis : 'beban',
          kategori: isExerciseCategory(e.kategori) ? e.kategori : 'gym'
        }))
        .filter((e) => e.n.length > 0)
    }
  }

  const normDone: Record<string, boolean> = {}
  for (const [k, v] of Object.entries(doneRaw)) {
    if (v === true && isValidDateKey(k)) normDone[k] = true
  }

  const normNotes: Record<string, string> = {}
  for (const [k, v] of Object.entries(notesRaw)) {
    if (typeof v === 'string' && v.trim() && isValidDateKey(k)) normNotes[k] = v
  }

  const labelsRaw = s.labels && typeof s.labels === 'object' ? s.labels as Record<string, unknown> : {}
  const normLabels: Record<string, string> = { ...d.labels }
  for (let i = 0; i <= 6; i++) {
    const k = String(i)
    const v = labelsRaw[k]
    if (typeof v === 'string') normLabels[k] = v.trim().slice(0, 40)
  }

  // logs: tanggal -> id latihan -> { nama, jenis, set }
  const logsRaw = s.logs && typeof s.logs === 'object' ? s.logs as Record<string, unknown> : {}
  const normLogs: Logs = {}
  for (const [date, sessionRaw] of Object.entries(logsRaw)) {
    if (!isValidDateKey(date) || !sessionRaw || typeof sessionRaw !== 'object') continue
    const session: SessionLog = {}
    for (const [id, logRaw] of Object.entries(sessionRaw as Record<string, unknown>)) {
      if (!id) continue
      // id tak dikenal (latihan dihapus) TETAP disimpan; nama snapshot menjaga keterbacaan
      const log = normLog(logRaw)
      if (log) session[id] = log
    }
    if (Object.keys(session).length) normLogs[date] = session
  }

  return {
    version: 2,
    schedule: normSchedule,
    done: normDone,
    notes: normNotes,
    labels: normLabels,
    logs: normLogs
  }
}
