import { describe, it, expect } from 'vitest'
import {
  parseTargetSets, sessionWeight, sessionVolume, epley1RM, session1RM,
  lastSession, previousBest, seriesFor, listExercisesWithHistory, personalBests,
  referenceSets, pbMetricFor
} from '../src/lib/progress'
import { normalizeState, type Logs, type WorkoutState } from '../src/lib/types'

describe('parseTargetSets', () => {
  it('reads set count from target text', () => {
    expect(parseTargetSets('4 x 12')).toBe(4)
    expect(parseTargetSets('3 x 12')).toBe(3)
    expect(parseTargetSets('3x45 detik')).toBe(3)
    expect(parseTargetSets('3 X 10 per kaki')).toBe(3)
    expect(parseTargetSets('4 × 12')).toBe(4)
  })
  it('defaults to 3 when not parseable', () => {
    expect(parseTargetSets('15 menit')).toBe(3)
    expect(parseTargetSets('30 menit')).toBe(3)
    expect(parseTargetSets('')).toBe(3)
    expect(parseTargetSets('x 12')).toBe(3)
    expect(parseTargetSets('0 x 12')).toBe(3)
  })
})

const logs: Logs = {
  '2026-11-16': {
    squat: { nama: 'Squat', jenis: 'beban', set: [
      { beban: 100, repetisi: 5, selesai: true },
      { beban: 100, repetisi: 5, selesai: true },
      { beban: 110, repetisi: 3, selesai: false }
    ] }
  },
  '2026-11-23': {
    squat: { nama: 'Squat', jenis: 'beban', set: [
      { beban: 105, repetisi: 5, selesai: true },
      { beban: 105, repetisi: 4, selesai: true }
    ] }
  },
  '2026-11-24': {
    push: { nama: 'Push-up', jenis: 'berat-badan', set: [{ repetisi: 20, selesai: true }] }
  }
}

describe('beban terberat', () => {
  it('takes max weight among completed sets', () => {
    expect(sessionWeight(logs['2026-11-16']['squat'])).toBe(100) // 110 not selesai
    expect(sessionWeight(logs['2026-11-23']['squat'])).toBe(105)
    expect(sessionWeight(logs['2026-11-24']['push'])).toBeNull()
  })
})

describe('volume', () => {
  it('sums beban x repetisi for completed sets', () => {
    expect(sessionVolume(logs['2026-11-16']['squat'])).toBe(100 * 5 + 100 * 5) // 110 skipped
    expect(sessionVolume(logs['2026-11-23']['squat'])).toBe(105 * 5 + 105 * 4)
    expect(sessionVolume(logs['2026-11-24']['push'])).toBe(0)
  })
})

describe('estimasi 1RM (Epley)', () => {
  it('w x (1 + reps/30), reps 1..12 only', () => {
    expect(epley1RM(100, 1)).toBeCloseTo(100 + 100 / 30, 8)
    expect(epley1RM(100, 10)).toBeCloseTo(133.333, 2)
    expect(epley1RM(100, 12)).toBe(140)
    expect(epley1RM(100, 13)).toBeNull()
    expect(epley1RM(100, 0)).toBeNull()
    expect(epley1RM(100, 2.5)).toBeNull()
    expect(epley1RM(0, 5)).toBeNull()
    expect(epley1RM(-10, 5)).toBeNull()
  })
  it('session best 1RM', () => {
    expect(session1RM(logs['2026-11-16']['squat'])).toBeCloseTo(100 * (1 + 5 / 30), 5) // 110 not selesai
    expect(session1RM(logs['2026-11-24']['push'])).toBeNull()
  })
})

describe('rekor (previousBest)', () => {
  it('best from sessions strictly before date', () => {
    expect(previousBest(logs, 'squat', 'beban', '2026-11-23')).toBe(100)
    expect(previousBest(logs, 'squat', 'beban', '2026-11-24')).toBe(105)
    expect(previousBest(logs, 'squat', 'beban', '2026-11-16')).toBeNull()
    expect(previousBest(logs, 'push', 'repetisi', '2026-11-25')).toBe(20)
  })
})

describe('sesi terakhir (lastSession)', () => {
  it('latest session strictly before date', () => {
    const r = lastSession(logs, 'squat', '2026-11-30')
    expect(r?.date).toBe('2026-11-23')
    expect(r?.log.set[0].beban).toBe(105)
    expect(lastSession(logs, 'squat', '2026-11-23')?.date).toBe('2026-11-16') // strictly before
    expect(lastSession(logs, 'squat', '2026-11-16')).toBeNull()
    expect(lastSession(logs, 'nope', '2026-11-30')).toBeNull()
    expect(lastSession(undefined, 'squat', '2026-11-30')).toBeNull()
  })
  it('referenceSets prefers completed', () => {
    expect(referenceSets(lastSession(logs, 'squat', '2026-11-30')).length).toBe(2)
  })
})

describe('seriesFor', () => {
  it('per-session values sorted, range filter', () => {
    const all = seriesFor(logs, 'squat', 'weight', 'all', new Date(2026, 11, 1))
    expect(all.map((p) => p.value)).toEqual([100, 105])
    expect(all.map((p) => p.date)).toEqual(['2026-11-16', '2026-11-23'])
    const vol = seriesFor(logs, 'squat', 'volume', 'all', new Date(2026, 11, 1))
    expect(vol.map((p) => p.value)).toEqual([1000, 945])
    const orm = seriesFor(logs, 'squat', 'orm', 'all', new Date(2026, 11, 1))
    expect(orm.length).toBe(2)
    const recent = seriesFor(logs, 'squat', 'weight', '1m', new Date(2026, 11, 20))
    expect(recent.length).toBe(1)
    expect(recent[0].date).toBe('2026-11-23')
  })
})

describe('listExercisesWithHistory + personalBests', () => {
  const state = normalizeState({
    version: 2, schedule: {}, done: {}, notes: {}, labels: {}, logs
  }) as WorkoutState

  it('lists exercises with history incl deleted, prefers scheduled name', () => {
    const list = listExercisesWithHistory(state)
    const ids = list.map((e) => e.id)
    expect(ids).toContain('squat')
    expect(ids).toContain('push')
    const sq = list.find((e) => e.id === 'squat')!
    expect(sq.sessions).toBe(2)
    expect(sq.nama).toBe('Squat')
  })

  it('personal bests with dates', () => {
    const pb = personalBests(logs, 'squat')
    expect(pb.beban).toBe(105)
    expect(pb.bebanDate).toBe('2026-11-23')
    expect(pb.orm).toBeCloseTo(105 * (1 + 5 / 30), 5)
    expect(pb.sessions).toBe(2)
  })
})

describe('pbMetricFor', () => {
  it('maps jenis', () => {
    expect(pbMetricFor('beban')).toBe('beban')
    expect(pbMetricFor('berat-badan')).toBe('repetisi')
    expect(pbMetricFor('durasi')).toBe('durasi')
  })
})
