import { MONTHS_ID, DAYS_ID } from '../lib/constants'
import { parse } from '../lib/dates'
import { esc } from '../lib/utils'
import {
  listExercisesWithHistory, seriesFor, personalBests,
  METRIC_LABEL, RANGE_LABEL, type Metric, type Range, type SeriesPoint
} from '../lib/progress'
import { TYPE_LABEL, type WorkoutState } from '../lib/types'

let selExercise = ''
let selMetric: Metric = 'weight'
let selRange: Range = 'all'

function fmtNum(n: number): string {
  return String(Math.round(n * 100) / 100).replace('.', ',')
}

function fmtDate(k: string): string {
  const d = parse(k)
  return `${d.getDate()} ${MONTHS_ID[d.getMonth()]} ${d.getFullYear()}`
}

function fmtDateShort(k: string): string {
  const d = parse(k)
  return `${d.getDate()} ${MONTHS_ID[d.getMonth()].slice(0, 3)}`
}

export function renderProgress(state: WorkoutState, _opts?: { enter?: boolean }): void {
  const root = document.getElementById('progressRoot')
  if (!root) return

  const exercises = listExercisesWithHistory(state)
  if (!exercises.length) {
    root.innerHTML = `<div class="empty-state">Catat set pertama di lembar harian untuk melihat progres.</div>`
    return
  }
  if (!exercises.some((e) => e.id === selExercise)) selExercise = exercises[0].id

  const ex = exercises.find((e) => e.id === selExercise)!
  const pts = seriesFor(state.logs, selExercise, selMetric, selRange)
  const pb = personalBests(state.logs, selExercise)

  const metricOptions = (Object.keys(METRIC_LABEL) as Metric[])
    .map((m) => `<option value="${m}"${m === selMetric ? ' selected' : ''}>${METRIC_LABEL[m]}</option>`).join('')
  const rangeOptions = (Object.keys(RANGE_LABEL) as Range[])
    .map((r) => `<option value="${r}"${r === selRange ? ' selected' : ''}>${RANGE_LABEL[r]}</option>`).join('')
  const exerciseOptions = exercises
    .map((e) => `<option value="${esc(e.id)}"${e.id === selExercise ? ' selected' : ''}>${esc(e.nama)}</option>`).join('')

  const unit = selMetric === 'weight' || selMetric === 'orm' ? 'kg' : ''
  const chartLabel = `${METRIC_LABEL[selMetric]} — ${ex.nama}`

  root.innerHTML = `
    <div class="prog-controls">
      <label class="field-label" for="progExercise">Latihan</label>
      <select class="field-input" id="progExercise">${exerciseOptions}</select>
      <label class="field-label" for="progMetric">Ukuran</label>
      <select class="field-input" id="progMetric">${metricOptions}</select>
      <label class="field-label" for="progRange">Rentang</label>
      <select class="field-input" id="progRange">${rangeOptions}</select>
      <span class="prog-type">${TYPE_LABEL[ex.jenis]}</span>
    </div>
    <section class="pane">
      <div class="pane-head"><h2>${esc(chartLabel)}</h2></div>
      <div id="progChart">${lineChartSvg(pts, chartLabel, unit)}</div>
      <div id="progTable">${pointsTable(pts, unit)}</div>
    </section>
    <section class="pane">
      <div class="pane-head"><h2>Ringkasan</h2></div>
      <div class="prog-summary">
        <div><span class="k">Rekor beban</span><span class="v">${pb.beban !== null ? fmtNum(pb.beban) + ' kg' : '—'}</span><span class="d">${pb.bebanDate ? esc(fmtDate(pb.bebanDate)) : ''}</span></div>
        <div><span class="k">Rekor estimasi 1RM</span><span class="v">${pb.orm !== null ? fmtNum(pb.orm) + ' kg' : '—'}</span><span class="d">${pb.ormDate ? esc(fmtDate(pb.ormDate)) : ''}</span></div>
        <div><span class="k">Jumlah sesi tercatat</span><span class="v">${pb.sessions}</span><span class="d"></span></div>
      </div>
    </section>`

  root.querySelector<HTMLSelectElement>('#progExercise')!.addEventListener('change', (e) => { selExercise = (e.target as HTMLSelectElement).value; renderProgress(state) })
  root.querySelector<HTMLSelectElement>('#progMetric')!.addEventListener('change', (e) => { selMetric = (e.target as HTMLSelectElement).value as Metric; renderProgress(state) })
  root.querySelector<HTMLSelectElement>('#progRange')!.addEventListener('change', (e) => { selRange = (e.target as HTMLSelectElement).value as Range; renderProgress(state) })
}

function pointsTable(pts: SeriesPoint[], unit: string): string {
  if (!pts.length) return `<div class="empty-state" style="padding:12px">Belum ada data untuk ukuran ini pada rentang terpilih.</div>`
  const u = unit ? ` ${unit}` : ''
  return `<details class="prog-data"><summary>Tabel data</summary>
    <table class="prog-table"><caption class="sr-only">Data grafik</caption>
    <thead><tr><th scope="col">Tanggal</th><th scope="col">Nilai</th></tr></thead>
    <tbody>${pts.map((p) => `<tr><td>${esc(fmtDate(p.date))} <span class="dim">${DAYS_ID[parse(p.date).getDay()]}</span></td><td>${fmtNum(p.value)}${esc(u)}</td></tr>`).join('')}</tbody>
    </table></details>`
}

/** Grafik garis SVG biasa tanpa pustaka. */
function lineChartSvg(pts: SeriesPoint[], label: string, unit: string): string {
  if (!pts.length) return `<div class="empty-state" style="padding:24px 12px">Belum ada data. Catat set untuk melihat progres.</div>`
  const W = 640, H = 220, padL = 44, padR = 16, padT = 16, padB = 28
  const iw = W - padL - padR, ih = H - padT - padB
  const vals = pts.map((p) => p.value)
  let min = Math.min(...vals), max = Math.max(...vals)
  if (min === max) { min = min - 1; max = max + 1 }
  const padY = (max - min) * 0.08; min -= padY; max += padY
  const n = pts.length
  const x = (i: number): number => padL + (n === 1 ? iw / 2 : (i / (n - 1)) * iw)
  const y = (v: number): number => padT + ih - ((v - min) / (max - min)) * ih
  const line = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')
  const dots = pts.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="3" fill="var(--accent)"><title>${esc(fmtDate(p.date))}: ${fmtNum(p.value)}${unit ? ' ' + esc(unit) : ''}</title></circle>`).join('')
  // gridlines horizontal
  const grid = [0, 0.5, 1].map((t) => {
    const gy = padT + ih - t * ih
    const val = min + t * (max - min)
    return `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}" stroke="var(--rule)" stroke-width="1"/>
      <text x="${padL - 6}" y="${(gy + 3).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--muted)" font-family="var(--mono)">${fmtNum(val)}</text>`
  }).join('')
  const first = pts[0], last = pts[n - 1]
  const srTable = `<title>${esc(label)}</title><desc>${n} sesi; dari ${esc(fmtDate(first.date))} nilai ${fmtNum(first.value)} ke ${esc(fmtDate(last.date))} nilai ${fmtNum(last.value)}${unit ? ' ' + esc(unit) : ''}</desc>`
  return `<svg class="prog-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">
    ${srTable}${grid}
    <line x1="${padL}" y1="${padT + ih}" x2="${W - padR}" y2="${padT + ih}" stroke="var(--rule)" stroke-width="1"/>
    <polyline points="${line}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    ${dots}
    <text x="${padL}" y="${H - 8}" font-size="10" fill="var(--muted)" font-family="var(--mono)">${esc(fmtDateShort(first.date))}</text>
    <text x="${W - padR}" y="${H - 8}" text-anchor="end" font-size="10" fill="var(--muted)" font-family="var(--mono)">${esc(fmtDateShort(last.date))}</text>
  </svg>`
}
