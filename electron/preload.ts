import { contextBridge, ipcRenderer } from 'electron'
import type { AutoTask, SystemEntry, TriggerType, TaskStatus } from './types'

const api = {
  listTasks: (): Promise<AutoTask[]> => ipcRenderer.invoke('tasks:list'),
  saveTasks: (tasks: AutoTask[]): Promise<boolean> => ipcRenderer.invoke('tasks:save', tasks),
  createTask: (draft: Partial<AutoTask>): Promise<AutoTask> =>
    ipcRenderer.invoke('task:create', draft),
  updateTask: (task: AutoTask): Promise<AutoTask> => ipcRenderer.invoke('task:update', task),
  deleteTask: (id: string): Promise<boolean> => ipcRenderer.invoke('task:delete', id),
  toggleTask: (id: string): Promise<AutoTask> => ipcRenderer.invoke('task:toggle', id),
  scanSystem: (fresh?: boolean): Promise<SystemEntry[]> =>
    ipcRenderer.invoke('system:scan', fresh),
  statuses: (): Promise<TaskStatus[]> => ipcRenderer.invoke('task:statuses'),
  status: (id: string): Promise<TaskStatus> => ipcRenderer.invoke('task:status', id),
  runTask: (id: string): Promise<TaskStatus> => ipcRenderer.invoke('task:run', id),
  stopTask: (id: string): Promise<boolean> => ipcRenderer.invoke('task:stop', id),
  taskLog: (id: string): Promise<{ text: string; path: string; status: TaskStatus }> =>
    ipcRenderer.invoke('task:log', id),
  openLogDir: (): Promise<boolean> => ipcRenderer.invoke('task:openLogDir'),
  inspect: (
    draft: Partial<AutoTask>,
  ): Promise<{ exists: boolean; isPython: boolean; python: string | null; plan: string }> =>
    ipcRenderer.invoke('task:inspect', draft),
  selfStatus: (): Promise<boolean> => ipcRenderer.invoke('self:status'),
  selfToggle: (on: boolean): Promise<boolean> => ipcRenderer.invoke('self:toggle', on),
  appInfo: (): Promise<{ version: string; exePath: string; startupFolder: string }> =>
    ipcRenderer.invoke('app:info'),
  themeGet: (): Promise<string> => ipcRenderer.invoke('theme:get'),
  themeSet: (key: string): Promise<string> => ipcRenderer.invoke('theme:set', key),
  pickFile: (): Promise<string | null> => ipcRenderer.invoke('dialog:pickFile'),
  pickDir: (): Promise<string | null> => ipcRenderer.invoke('dialog:pickDir'),
  fileExists: (p: string): Promise<{ exists: boolean; isDir: boolean; size?: number }> =>
    ipcRenderer.invoke('file:exists', p),
  exportJson: (content: string): Promise<string | null> =>
    ipcRenderer.invoke('dialog:export', content),
  importJson: (): Promise<string | null> => ipcRenderer.invoke('dialog:import'),
  openPath: (p: string): Promise<boolean> => ipcRenderer.invoke('shell:openPath', p),
  minimize: (): Promise<boolean> => ipcRenderer.invoke('win:minimize'),
  close: (): Promise<boolean> => ipcRenderer.invoke('win:close'),
}

contextBridge.exposeInMainWorld('api', api)

export type Api = typeof api
export type { AutoTask, SystemEntry, TriggerType, TaskStatus }
