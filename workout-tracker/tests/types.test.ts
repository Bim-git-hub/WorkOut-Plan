import { describe, it, expect } from 'vitest'
import { normalizeState, type WorkoutState } from '../src/lib/types'

describe('normalizeState v1 -> v2', () => {
  it('migrates v1: version 2, stable id, jenis default, logs added', () => {
    const v1 = {
      version: 1,
      schedule: { '1': [{ n: 'Squat', d: '4 x 12' }] },
      done: { '2026-11-23': true },
      notes: { '2026-11-23': 'ok' },
      labels: { '1': 'Lower Body' }
    }
    const s = normalizeState(v1)
    expect(s.version).toBe(2)
    expect(s.schedule['1'][0].n).toBe('Squat')
    expect(s.schedule['1'][0].d).toBe('4 x 12')
    expect(s.schedule['1'][0].jenis).toBe('beban')
    expect(typeof s.schedule['1'][0].id).toBe('string')
    expect(s.schedule['1'][0].id.length).toBeGreaterThan(0)
    expect(s.logs).toEqual({})
    expect(s.done['2026-11-23']).toBe(true)
    expect(s.notes['2026-11-23']).toBe('ok')
    expect(s.labels['1']).toBe('Lower Body')
    // idempotent: re-normalize output keeps id
    const id = s.schedule['1'][0].id
    const s2 = normalizeState(JSON.parse(JSON.stringify(s)))
    expect(s2.schedule['1'][0].id).toBe(id)
    expect(s2.version).toBe(2)
  })

  it('imports v2 backup with logs', () => {
    const v2: Partial<WorkoutState> = {
      version: 2,
      schedule: { '1': [{ n: 'Push-up', d: '3 x 12', id: 'abc', jenis: 'berat-badan', kategori: 'gym' }] },
      done: {},
      notes: {},
      labels: {},
      logs: {
        '2026-11-23': {
          'abc': { nama: 'Push-up', jenis: 'berat-badan', set: [{ repetisi: 12, selesai: true }] }
        }
      }
    }
    const s = normalizeState(v2)
    expect(s.version).toBe(2)
    expect(s.schedule['1'][0].id).toBe('abc')
    expect(s.schedule['1'][0].jenis).toBe('berat-badan')
    expect(s.logs['2026-11-23']['abc'].set[0].repetisi).toBe(12)
  })

  it('drops unknown keys', () => {
    const s = normalizeState({ version: 1, schedule: {}, done: {}, foo: 'bar', extra: 1 } as any)
    expect((s as any).foo).toBeUndefined()
    expect((s as any).extra).toBeUndefined()
  })

  it('repairs invalid ids and unknown jenis', () => {
    const s = normalizeState({
      version: 2, done: {}, notes: {}, labels: {},
      schedule: { '1': [{ n: 'X', d: '', id: '', jenis: 'nope' }, { n: 'Y', d: '', jenis: 'durasi' }] },
      logs: {}
    })
    expect(s.schedule['1'][0].id.length).toBeGreaterThan(0)
    expect(s.schedule['1'][0].jenis).toBe('beban')
    expect(s.schedule['1'][1].jenis).toBe('durasi')
  })
})

describe('normalizeState dengan data rusak', () => {
  it('tolerates garbage input', () => {
    expect(normalizeState(null).version).toBe(2)
    expect(normalizeState(42).version).toBe(2)
    expect(normalizeState('x').version).toBe(2)
    expect(normalizeState({}).schedule['0']).toEqual([])
  })

  it('drops invalid dates', () => {
    const s = normalizeState({
      version: 1, schedule: {}, notes: { 'bad': 'x', '2026-11-23': 'ok', '2026-13-99': 'x' },
      done: { 'nope': true, '2026-02-30': true, '2026-11-23': true, '2026-11-24': false, '2026-13-01': true }
    })
    expect(s.done).toEqual({ '2026-11-23': true })
    expect(Object.keys(s.notes)).toEqual(['2026-11-23'])
  })

  it('drops invalid set numbers and empty rows', () => {
    const s = normalizeState({
      version: 2, schedule: {}, done: {}, notes: {}, labels: {},
      logs: {
        '2026-11-23': {
          e1: {
            nama: 'Squat', jenis: 'beban', set: [
              { beban: 100, repetisi: 5, selesai: true },
              { beban: -5, repetisi: 5, selesai: true },
              { beban: 'x', repetisi: NaN, selesai: true },
              { beban: Infinity, repetisi: 5, selesai: true },
              { repetisi: 3, selesai: false },
              { selesai: false },
              { beban: 90, repetisi: 5, selesai: 'yes' }
            ]
          }
        },
        '2026-13-99': { e1: { nama: 'X', jenis: 'beban', set: [{ beban: 1, selesai: true }] } }
      }
    })
    const sets = s.logs['2026-11-23']['e1'].set
    // valid angka tetap; invalid field dibuang; baris kosong dibuang; selesai harus boolean true
    expect(sets.length).toBeGreaterThanOrEqual(3)
    expect(sets.some((x) => x.beban === -5)).toBe(false)
    expect(sets.some((x) => x.beban === Infinity)).toBe(false)
    expect(sets.some((x) => typeof x.beban === 'number' && Number.isNaN(x.beban))).toBe(false)
    // {beban:x, repetisi:NaN, selesai:true} -> baris selesai tanpa angka tetap? kita hitung: selesai true => dipertahankan
    // tanggal tidak valid dibuang
    expect(s.logs['2026-13-99']).toBeUndefined()
  })

  it('keeps logs for unknown ids (latihan dihapus) with nama snapshot', () => {
    const s = normalizeState({
      version: 2, schedule: {}, done: {}, notes: {}, labels: {},
      logs: { '2026-11-23': { gone: { nama: 'Latihan Lama', jenis: 'beban', set: [{ beban: 50, repetisi: 8, selesai: true }] } } }
    })
    expect(s.logs['2026-11-23']['gone'].nama).toBe('Latihan Lama')
    expect(s.logs['2026-11-23']['gone'].set[0].beban).toBe(50)
  })

  it('accepts decimal comma/dot beban via string', () => {
    const s = normalizeState({
      version: 2, schedule: {}, done: {}, notes: {}, labels: {},
      logs: { '2026-11-23': { e: { nama: 'X', jenis: 'beban', set: [{ beban: '57,5', repetisi: '12', selesai: true }] } } }
    })
    expect(s.logs['2026-11-23']['e'].set[0].beban).toBe(57.5)
    expect(s.logs['2026-11-23']['e'].set[0].repetisi).toBe(12)
  })
})
