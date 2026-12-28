import { contextBridge, ipcRenderer } from 'electron'

type ExerciseType = 'beban' | 'berat-badan' | 'durasi'
type ExerciseCategory = 'calisthenic' | 'gym'
type Exercise = { n: string; d: string; id: string; jenis: ExerciseType; kategori: ExerciseCategory }
type SetEntry = { beban?: number; repetisi?: number; durasi?: number; selesai: boolean }
type ExerciseLog = { nama: string; jenis: ExerciseType; kategori?: ExerciseCategory; set: SetEntry[] }
type WorkoutState = {
  version: 2
  schedule: Record<string, Exercise[]>
  done: Record<string, boolean>
  notes: Record<string, string>
  labels?: Record<string, string>
  logs?: Record<string, Record<string, ExerciseLog>>
}

const api = {
  load: (): Promise<WorkoutState | null> => ipcRenderer.invoke('storage:load'),
  save: (state: WorkoutState): Promise<void> => ipcRenderer.invoke('storage:save', state),
  exportJson: (state: WorkoutState): Promise<void> => ipcRenderer.invoke('storage:export', state).then(() => undefined),
  importJson: (): Promise<WorkoutState | null> => ipcRenderer.invoke('storage:import')
}

contextBridge.exposeInMainWorld('api', api)
