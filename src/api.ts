import type { AutoTask, SystemEntry, TaskStatus } from './types'

export interface Api {
  listTasks(): Promise<AutoTask[]>
  saveTasks(tasks: AutoTask[]): Promise<boolean>
  createTask(draft: Partial<AutoTask>): Promise<AutoTask>
  updateTask(task: AutoTask): Promise<AutoTask>
  deleteTask(id: string): Promise<boolean>
  toggleTask(id: string): Promise<AutoTask>
  statuses(): Promise<TaskStatus[]>
  status(id: string): Promise<TaskStatus>
  runTask(id: string): Promise<TaskStatus>
  stopTask(id: string): Promise<boolean>
  taskLog(id: string): Promise<{ text: string; path: string; status: TaskStatus }>
  openLogDir(): Promise<boolean>
  inspect(
    draft: Partial<AutoTask>,
  ): Promise<{ exists: boolean; isPython: boolean; python: string | null; plan: string }>
  scanSystem(fresh?: boolean): Promise<SystemEntry[]>
  selfStatus(): Promise<boolean>
  selfToggle(on: boolean): Promise<boolean>
  appInfo(): Promise<{ version: string; exePath: string; startupFolder: string }>
  themeGet(): Promise<string>
  themeSet(key: string): Promise<string>
  pickFile(): Promise<string | null>
  pickDir(): Promise<string | null>
  fileExists(p: string): Promise<{ exists: boolean; isDir: boolean; size?: number }>
  exportJson(content: string): Promise<string | null>
  importJson(): Promise<string | null>
  openPath(p: string): Promise<boolean>
  minimize(): Promise<boolean>
  close(): Promise<boolean>
}

/** 浏览器预览用的假实现；Electron 运行时使用 preload 注入的真实实现 */
function mockApi(): Api {
  let tasks: AutoTask[] = [
    {
      id: 'a',
      name: '启动本地开发服务',
      target: 'D:\\projects\\api\\start-dev.bat',
      args: '--port 8080',
      workDir: 'D:\\projects\\api',
      pythonPath: '',
      trigger: 'logon',
      scope: 'user',
      delayMin: 0,
      delayed: false,
      enabled: true,
      createdAt: Date.now(),
    },
    {
      id: 'b',
      name: '同步网盘',
      target: 'C:\\Program Files\\Cloud\\sync.exe',
      args: '',
      workDir: '',
      pythonPath: '',
      trigger: 'scheduled',
      scope: 'user',
      delayMin: 5,
      delayed: true,
      enabled: true,
      createdAt: Date.now(),
      note: '计划任务被系统策略拒绝，已降级为「登录时」运行',
    },
    {
      id: 'c',
      name: '旧版 VPN 客户端',
      target: 'C:\\Tools\\vpn.exe',
      args: '',
      workDir: '',
      pythonPath: '',
      trigger: 'boot',
      scope: 'all',
      delayMin: 0,
      delayed: false,
      enabled: false,
      createdAt: Date.now(),
    },
  ]
  return {
    async listTasks() {
      return tasks
    },
    async saveTasks(t: AutoTask[]) {
      tasks = t
      return true
    },
    async createTask(draft) {
      const t = { ...(draft as AutoTask), id: String(Date.now()) }
      tasks = [t, ...tasks]
      return t
    },
    async updateTask(task) {
      tasks = tasks.map((t) => (t.id === task.id ? task : t))
      return task
    },
    async deleteTask(id) {
      tasks = tasks.filter((t) => t.id !== id)
      return true
    },
    async toggleTask(id) {
      tasks = tasks.map((t) => (t.id === id ? { ...t, enabled: !t.enabled } : t))
      return tasks.find((t) => t.id === id)!
    },
    async statuses() {
      return tasks.map((t) => ({ id: t.id, state: 'idle' as const })) as TaskStatus[]
    },
    async status(id) {
      return { id, state: 'idle' as const } as TaskStatus
    },
    async runTask(id) {
      return { id, state: 'running' as const, pid: 1234 } as TaskStatus
    },
    async stopTask() {
      return true
    },
    async taskLog() {
      return { text: '', path: 'C:\\logs\\task.log', status: { id: 'a', state: 'idle' as const } }
    },
    async openLogDir() {
      return true
    },
    async themeGet() {
      return 'dark'
    },
    async themeSet(key) {
      return key
    },
    async inspect() {
      return { exists: true, isPython: false, python: null, plan: 'cmd /c start-dev.bat' }
    },
    async scanSystem() {
      return [
        {
          origin: 'hklm',
          name: 'SecurityHealth',
          command: '%windir%\\system32\\SecurityHealthSystray.exe',
          enabled: true,
          managed: false,
          location: 'HKEY_LOCAL_MACHINE\\...\\Run',
        },
        {
          origin: 'hkcu',
          name: 'OneDrive',
          command: '"C:\\Users\\me\\AppData\\Local\\Microsoft\\OneDrive\\OneDrive.exe" /background',
          enabled: true,
          managed: false,
          location: 'HKEY_CURRENT_USER\\...\\Run',
        },
        {
          origin: 'startup-folder',
          name: 'StartVoiceHub',
          command: 'C:\\Users\\me\\...\\Startup\\StartVoiceHub.vbs',
          enabled: true,
          managed: false,
          location: '启动文件夹',
        },
      ] as SystemEntry[]
    },
    async selfStatus() {
      return false
    },
    async selfToggle(on) {
      return on
    },
    async appInfo() {
      return {
        version: '1.1.0',
        exePath: 'D:\\Apps\\ShanhaiQiming\\山海启明.exe',
        startupFolder:
          'C:\\Users\\me\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup',
      }
    },
    async pickFile() {
      return 'D:\\projects\\api\\start-dev.bat'
    },
    async pickDir() {
      return 'D:\\projects\\api'
    },
    async fileExists() {
      return { exists: true, isDir: false }
    },
    async exportJson() {
      return 'D:\\tasks.json'
    },
    async importJson() {
      return null
    },
    async openPath() {
      return true
    },
    async minimize() {
      return true
    },
    async close() {
      return true
    },
  }
}

let instance: Api | null = null

export function getApi(): Api {
  if (instance) return instance
  const w = window as any
  instance = w.api ?? mockApi()
  return instance
}
