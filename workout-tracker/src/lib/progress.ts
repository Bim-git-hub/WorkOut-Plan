import { fmt } from './dates'
import type { Exercise, ExerciseCategory, ExerciseLog, ExerciseType, Logs, SetEntry, WorkoutState } from './types'

export type Metric = 'weight' | 'volume' | 'orm'
export type Range = '1m' | '3m' | 'all'
export type PbMetric = 'beban' | 'repetisi' | 'durasi' | 'orm'

export const METRIC_LABEL: Record<Metric, string> = {
  weight: 'Beban terberat per sesi',
  volume: 'Volume per sesi',
  orm: 'Estimasi 1RM per sesi'
}

export const RANGE_LABEL: Record<Range, string> = { '1m': '1 bulan', '3m': '3 bulan', 'all': 'Semua' }

/** Jumlah baris awal dari teks target: "4 x 12" -> 4; tak terbaca -> 3. */
export function parseTargetSets(d: string): number {
  const m = /^\s*(\d+)\s*[xX×]/.exec(d || '')
  if (!m) return 3
  const n = parseInt(m[1], 10)
  return Number.isFinite(n) && n > 0 ? n : 3
}

export function completedSets(log: ExerciseLog): SetEntry[] {
  return log.set.filter((s) => s.selesai)
}

export interface SessionRef { date: string; log: ExerciseLog }

/** Sesi terakhir latihan `id` pada tanggal sebelum `beforeDate` (strictly <). */
export function lastSession(logs: Logs | undefined, id: string, beforeDate: string): SessionRef | null {
  if (!logs) return null
  let best: SessionRef | null = null
  for (const [date, sess] of Object.entries(logs)) {
    if (date >= beforeDate) continue
    const log = sess[id]
    if (!log || !log.set.length) continue
    if (!best || date > best.date) best = { date, log }
  }
  return best
}

/** Angka acuan untuk prefill: set selesai sesi terakhir; bila tak ada, semua set. */
export function referenceSets(last: SessionRef | null): SetEntry[] {
  if (!last) return []
  const done = completedSets(last.log)
  return done.length ? done : last.log.set
}

/** Beban terberat per sesi (kg), null bila tak ada. */
export function sessionWeight(log: ExerciseLog): number | null {
  let max: number | null = null
  for (const s of completedSets(log)) {
    if (typeof s.beban === 'number' && s.beban > 0 && (max === null || s.beban > max)) max = s.beban
  }
  return max
}

/** Volume per sesi = jumlah beban x repetisi (set selesai). */
export function sessionVolume(log: ExerciseLog): number {
  let v = 0
  for (const s of completedSets(log)) {
    if (typeof s.beban === 'number' && typeof s.repetisi === 'number') v += s.beban * s.repetisi
  }
  return v
}

/** Estimasi 1RM Epley: w x (1 + reps/30). Hanya beban > 0 & reps bulat 1..12. */
export function epley1RM(weight: number, reps: number): number | null {
  if (!Number.isFinite(weight) || weight <= 0) return null
  if (!Number.isInteger(reps) || reps < 1 || reps > 12) return null
  return weight * (1 + reps / 30)
}

/** Estimasi 1RM terbaik per sesi. */
export function session1RM(log: ExerciseLog): number | null {
  let max: number | null = null
  for (const s of completedSets(log)) {
    if (typeof s.beban !== 'number' || typeof s.repetisi !== 'number') continue
    const orm = epley1RM(s.beban, s.repetisi)
    if (orm !== null && (max === null || orm > max)) max = orm
  }
  return max
}

export function sessionValue(log: ExerciseLog, metric: Metric): number | null {
  if (metric === 'weight') return sessionWeight(log)
  if (metric === 'orm') return session1RM(log)
  const v = sessionVolume(log)
  return v > 0 ? v : null
}

export interface SeriesPoint { date: string; value: number }

function rangeStart(range: Range, now: Date): string | null {
  if (range === 'all') return null
  const d = new Date(now)
  d.setDate(d.getDate() - (range === '1m' ? 31 : 93))
  return fmt(d)
}

export function seriesFor(logs: Logs | undefined, id: string, metric: Metric, range: Range, now: Date = new Date()): SeriesPoint[] {
  if (!logs) return []
  const start = rangeStart(range, now)
  const end = fmt(now)
  const pts: SeriesPoint[] = []
  for (const [date, sess] of Object.entries(logs)) {
    const log = sess[id]
    if (!log) continue
    if (start && date < start) continue
    if (date > end) continue
    const value = sessionValue(log, metric)
    if (value === null || !Number.isFinite(value)) continue
    pts.push({ date, value })
  }
  pts.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  return pts
}

/** Rekor sebelumnya untuk satu metrik dari sesi sebelum `beforeDate`. */
export function previousBest(logs: Logs | undefined, id: string, metric: PbMetric, beforeDate: string): number | null {
  if (!logs) return null
  let best: number | null = null
  for (const [date, sess] of Object.entries(logs)) {
    if (date >= beforeDate) continue
    const log = sess[id]
    if (!log) continue
    for (const s of completedSets(log)) {
      let v: number | null = null
      if (metric === 'beban') v = typeof s.beban === 'number' && s.beban > 0 ? s.beban : null
      else if (metric === 'repetisi') v = typeof s.repetisi === 'number' ? s.repetisi : null
      else if (metric === 'durasi') v = typeof s.durasi === 'number' ? s.durasi : null
      else if (metric === 'orm') v = typeof s.beban === 'number' && typeof s.repetisi === 'number' ? epley1RM(s.beban, s.repetisi) : null
      if (v !== null && (best === null || v > best)) best = v
    }
  }
  return best
}

export function pbMetricFor(jenis: ExerciseType, kategori?: ExerciseCategory): PbMetric {
  // Calisthenic tidak pakai beban kg -> rekor dinilai dari repetisi
  if (kategori === 'calisthenic' && jenis === 'beban') return 'repetisi'
  return jenis === 'berat-badan' ? 'repetisi' : jenis === 'durasi' ? 'durasi' : 'beban'
}

export function findExercise(state: WorkoutState, id: string): Exercise | null {
  for (let i = 0; i <= 6; i++) {
    const list = state.schedule[String(i)] || []
    for (const e of list) if (e.id === id) return e
  }
  return null
}

export interface HistoryExercise { id: string; nama: string; jenis: ExerciseType; sessions: number }

/** Daftar latihan yang punya riwayat (termasuk latihan yang sudah dihapus dari jadwal). */
export function listExercisesWithHistory(state: WorkoutState): HistoryExercise[] {
  const map = new Map<string, { nama: string; jenis: ExerciseType; dates: Set<string> }>()
  const logs = state.logs || {}
  for (const [date, sess] of Object.entries(logs)) {
    for (const [id, log] of Object.entries(sess)) {
      let entry = map.get(id)
      if (!entry) { entry = { nama: log.nama, jenis: log.jenis, dates: new Set() }; map.set(id, entry) }
      entry.dates.add(date)
      entry.nama = log.nama || entry.nama
    }
  }
  const out: HistoryExercise[] = []
  for (const [id, v] of map) {
    const sched = findExercise(state, id)
    out.push({
      id,
      nama: sched?.n || v.nama || '(tanpa nama)',
      jenis: sched?.jenis ?? v.jenis,
      sessions: v.dates.size
    })
  }
  out.sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
  return out
}

export interface PersonalBests {
  beban: number | null; bebanDate: string | null
  orm: number | null; ormDate: string | null
  sessions: number
}

export function personalBests(logs: Logs | undefined, id: string): PersonalBests {
  const res: PersonalBests = { beban: null, bebanDate: null, orm: null, ormDate: null, sessions: 0 }
  if (!logs) return res
  const dates = new Set<string>()
  for (const [date, sess] of Object.entries(logs)) {
    const log = sess[id]
    if (!log) continue
    const has = completedSets(log).length > 0
    if (has) dates.add(date)
    for (const s of completedSets(log)) {
      if (typeof s.beban === 'number' && s.beban > 0 && (res.beban === null || s.beban > res.beban)) { res.beban = s.beban; res.bebanDate = date }
      if (typeof s.beban === 'number' && typeof s.repetisi === 'number') {
        const orm = epley1RM(s.beban, s.repetisi)
        if (orm !== null && (res.orm === null || orm > res.orm)) { res.orm = orm; res.ormDate = date }
      }
    }
  }
  res.sessions = dates.size
  return res
}
