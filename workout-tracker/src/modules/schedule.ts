import { DAYS_ID } from '../lib/constants'
import { esc } from '../lib/utils'
import { genId, TYPE_LABEL, EXERCISE_TYPES, CATEGORY_LABEL, EXERCISE_CATEGORIES, type WorkoutState, type Exercise, type ExerciseType, type ExerciseCategory } from '../lib/types'

const TYPE_OPTIONS = (sel: ExerciseType): string =>
  EXERCISE_TYPES.map((t) => `<option value="${t}"${t === sel ? ' selected' : ''}>${TYPE_LABEL[t]}</option>`).join('')

const CATEGORY_OPTIONS = (sel: ExerciseCategory): string =>
  EXERCISE_CATEGORIES.map((c) => `<option value="${c}"${c === sel ? ' selected' : ''}>${CATEGORY_LABEL[c]}</option>`).join('')

let editingDay: number | null = null

const ORDER = [1, 2, 3, 4, 5, 6, 0] // Senin..Minggu

function reducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
    || document.documentElement.getAttribute('data-motion') === 'off'
}

export function renderSchedule(state: WorkoutState, persist: () => Promise<void>, renderAll: () => void, reloadState: () => Promise<void>, opts?: { enter?: boolean }): void {
  const enter = !!opts?.enter
  const grid = document.getElementById('scheduleGrid')
  if (!grid) return

  const anim = enter && !reducedMotion()
  grid.innerHTML = ORDER.map((wd, i) => {
    const key = String(wd)
    const list = state.schedule[key] || []
    const label = (state.labels?.[key] || '').trim()
    const isEditing = editingDay === wd
    const dayName = DAYS_ID[wd]
    const isToday = wd === new Date().getDay()
    const cardCls = `${anim ? ' card-enter' : ''}${isToday ? ' today' : ''}`
    const cardStyle = anim ? ` style="--card-delay:${Math.min(i * 45, 350)}ms"` : ''

    if (isEditing) {
      return `<div class="schedule-day${cardCls}" data-day="${wd}"${cardStyle}>
        <div class="schedule-day-head"><h3>${dayName}</h3><span>Mengedit</span></div>
        <div class="schedule-edit" id="sched-edit-${wd}">
          <div class="label-row">
            <label class="field-label" for="label-${wd}">Judul sesi</label>
            <input class="field-input" id="label-${wd}" type="text" value="${esc(label)}" placeholder="Contoh: Upper Body, Lower Body, Cardio">
          </div>
          <div class="field-label" style="margin:10px 0 8px">Daftar latihan</div>
          ${list.map((e, i) => `<div class="erow" data-id="${esc(e.id)}">
            <div class="erow-line">
              <input class="einput" type="text" value="${esc(e.n)}" placeholder="Nama latihan">
              <input class="einput" type="text" value="${esc(e.d)}" placeholder="3 x 12">
              <button class="x" data-del="${i}" title="Hapus">×</button>
            </div>
            <div class="erow-line erow-opts">
              <select class="einput eselect jen-sel" aria-label="Jenis latihan">${TYPE_OPTIONS(e.jenis)}</select>
              <select class="einput eselect kat-sel" aria-label="Kategori latihan">${CATEGORY_OPTIONS(e.kategori)}</select>
            </div>
          </div>`).join('')}
        </div>
        <div class="row">
          <button class="tbtn" data-action="add" data-day="${wd}">+ Latihan</button>
          <button class="tbtn fill" data-action="save" data-day="${wd}">Simpan</button>
          <button class="tbtn" data-action="cancel" data-day="${wd}">Batal</button>
        </div>
      </div>`
    }

    return `<div class="schedule-day${cardCls}" data-day="${wd}"${cardStyle}>
      <div class="schedule-day-head">
        <div>
          <h3>${dayName}</h3>
          <div class="schedule-title">${esc(label || (list.length ? 'Latihan' : 'Rest'))}</div>
        </div>
        <span>${list.length} latihan</span>
      </div>
      <div class="schedule-exercises">
        ${list.length
          ? list.map((e) => `<div class="schedule-exercise"><span>${esc(e.n)}</span><i>${esc(e.d)} · ${TYPE_LABEL[e.jenis]} · ${CATEGORY_LABEL[e.kategori]}</i></div>`).join('')
          : `<div class="empty-state" style="padding:12px">Hari istirahat</div>`}
      </div>
      <div class="row"><button class="tbtn" data-action="edit" data-day="${wd}">Edit jadwal</button></div>
    </div>`
  }).join('')

  const collect = (wd: number): Exercise[] => {
    const container = document.getElementById(`sched-edit-${wd}`)
    if (!container) return []
    return [...container.querySelectorAll('.erow')].map((r) => {
      const inputs = r.querySelectorAll('input')
      const jen = r.querySelector<HTMLSelectElement>('.jen-sel')
      const kat = r.querySelector<HTMLSelectElement>('.kat-sel')
      return {
        n: inputs[0].value.trim(),
        d: inputs[1].value.trim(),
        id: (r as HTMLElement).dataset.id || genId(),
        jenis: (jen?.value as ExerciseType) || 'beban',
        kategori: (kat?.value as ExerciseCategory) || 'gym'
      }
    })
  }

  grid.querySelectorAll<HTMLElement>('[data-action="edit"]').forEach((btn) => {
    btn.onclick = async () => { await reloadState(); editingDay = Number(btn.dataset.day); renderSchedule(state, persist, renderAll, reloadState) }
  })
  grid.querySelectorAll<HTMLElement>('[data-action="add"]').forEach((btn) => {
    btn.onclick = () => {
      const wd = Number(btn.dataset.day)
      state.schedule[String(wd)] = collect(wd).concat([{ n: '', d: '', id: genId(), jenis: 'beban', kategori: 'gym' }])
      renderSchedule(state, persist, renderAll, reloadState)
    }
  })
  grid.querySelectorAll<HTMLElement>('[data-action="save"]').forEach((btn) => {
    btn.onclick = async () => {
      const wd = Number(btn.dataset.day)
      const key = String(wd)
      const labelInput = document.getElementById(`label-${wd}`) as HTMLInputElement | null
      state.schedule[key] = collect(wd).filter((e) => e.n)
      state.labels = state.labels || {}
      state.labels[key] = (labelInput?.value || '').trim().slice(0, 40)
      editingDay = null
      await persist()
      renderAll()
    }
  })
  grid.querySelectorAll<HTMLElement>('[data-action="cancel"]').forEach((btn) => {
    btn.onclick = async () => { await reloadState(); editingDay = null; renderAll() }
  })
  grid.querySelectorAll<HTMLElement>('[data-del]').forEach((btn) => {
    btn.onclick = () => {
      const dayEl = btn.closest<HTMLElement>('[data-day]')
      if (!dayEl) return
      const wd = Number(dayEl.dataset.day)
      const c = collect(wd)
      c.splice(Number(btn.dataset.del), 1)
      state.schedule[String(wd)] = c
      renderSchedule(state, persist, renderAll, reloadState)
    }
  })
}
