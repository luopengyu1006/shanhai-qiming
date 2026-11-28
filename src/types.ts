export interface AutoTask {
  note?: string
  id: string
  name: string
  target: string
  args: string
  workDir: string
  /** .py 脚本使用的 Python 解释器，空表示自动探测 */
  pythonPath: string
  trigger: 'logon' | 'boot' | 'startup-folder' | 'scheduled'
  scope: 'user' | 'all'
  delayMin: number
  delayed: boolean
  enabled: boolean
  createdAt: number
}

export interface SystemEntry {
  origin: 'hkcu' | 'hklm' | 'startup-folder' | 'scheduled' | 'app-self'
  name: string
  command: string
  enabled: boolean
  managed: boolean
  location?: string
}

export type TaskState = 'idle' | 'running' | 'success' | 'failed'

export interface TaskStatus {
  id: string
  state: TaskState
  pid?: number
  exitCode?: number | null
  startedAt?: number
  endedAt?: number
  error?: string
  logPath?: string
  cmd?: string
}

export const TRIGGER_LABEL: Record<AutoTask['trigger'], string> = {
  logon: '登录时',
  boot: '开机',
  'startup-folder': '启动文件夹',
  scheduled: '计划任务',
}

export const ORIGIN_LABEL: Record<SystemEntry['origin'], string> = {
  hkcu: '注册表 HKCU',
  hklm: '注册表 HKLM',
  'startup-folder': '启动文件夹',
  scheduled: '任务计划',
  'app-self': '本工具',
}
