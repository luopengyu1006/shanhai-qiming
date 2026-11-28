export type TriggerType =
  | 'logon' // 登录时启动（HKCU Run）
  | 'boot' // 开机启动（HKLM Run，需管理员）
  | 'startup-folder' // 启动文件夹快捷方式
  | 'scheduled' // 计划任务（登录后延迟 N 分钟）

export type Scope = 'user' | 'all'

export interface AutoTask {
  id: string
  name: string
  /** 目标可执行文件 / 脚本路径 */
  target: string
  /** 附加参数 */
  args: string
  /** 工作目录，空表示用目标所在目录 */
  workDir: string
  /** .py 脚本使用的 Python 解释器，空表示自动探测 */
  pythonPath: string
  trigger: TriggerType
  scope: Scope
  /** scheduled 时的延迟分钟数 */
  delayMin: number
  /** 延迟启动（仅 scheduled 生效） */
  delayed: boolean
  enabled: boolean
  /** 创建时间 */
  createdAt: number
  /** 降级/异常说明，供 UI 展示 */
  note?: string
}

export interface SystemEntry {
  /** 来源标识 */
  origin: 'hkcu' | 'hklm' | 'startup-folder' | 'scheduled' | 'app-self'
  name: string
  command: string
  enabled: boolean
  /** 系统自带项为 true，不允许本工具修改 */
  managed: boolean
  location?: string
}

/** 任务运行状态 */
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

export interface TaskFileInfo {
  exists: boolean
  isDir: boolean
  size?: number
}
