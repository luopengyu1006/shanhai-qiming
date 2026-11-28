import { app, BrowserWindow, ipcMain, dialog, shell, Tray, Menu, nativeImage } from 'electron'
import path from 'node:path'
import { promises as fs } from 'node:fs'
import { randomUUID } from 'node:crypto'
import type { AutoTask, SystemEntry, TriggerType } from './types'
import { loadTasks, saveTasks, dataDir } from './store'
import { TRAY_ICON_DATA_URL } from './tray-icon'
import {
  applyTask,
  applyWithFallback,
  removeTask,
  scanSystemEntries,
  isSelfAutoStart,
  setSelfAutoStart,
  selfExePath,
  startupFolder,
  triggerLabel,
} from './autostart'
import {
  runTask,
  statusOf,
  readLog,
  stopTask,
  logDir,
  buildLaunchPlan,
  detectPython,
} from './runner'

let win: BrowserWindow | null = null
let tray: Tray | null = null

/** 开机自启（--hidden）时静默驻留托盘；正常启动时点 X 即彻底退出 */
const launchedHidden = process.argv.includes('--hidden')
let keepInTray = launchedHidden

/** 启动时读取上次选中的主题（同步，供 BrowserWindow backgroundColor 使用） */
let launchedTheme = 'dark'
try {
  const raw = require('node:fs')
    .readFileSync(path.join(dataDir(), 'theme.txt'), 'utf8')
    .trim()
  if (raw === 'warm' || raw === 'light' || raw === 'dark') launchedTheme = raw
} catch {
  /* 首次启动或读不到 → 用默认 */
}

/* ------------------------------ 运行器模式 ------------------------------ */

/**
 * `--run-task <taskId>`：由注册表 / 启动文件夹 / 计划任务触发。
 * 该进程不显示任何窗口，只负责在后台拉起目标并记录状态与日志。
 */
const runnerIndex = process.argv.indexOf('--run-task')
const runnerTaskId = runnerIndex >= 0 ? process.argv[runnerIndex + 1] : ''

async function runAsRunner(taskId: string): Promise<void> {
  const tasks = await loadTasks()
  const task = tasks.find((t) => t.id === taskId)
  if (!task) {
    // 任务已被删除，直接退出，不留下窗口
    app.exit(0)
    return
  }
  try {
    const r = await runTask(task)
    // 等待子进程结束，确保状态与日志写完后再退出（否则管道关闭会让 Python 子进程崩溃）
    await r.done
  } catch {
    /* runTask 内部已记录失败状态 */
  }
  app.exit(0)
}

if (runnerTaskId) {
  // 运行器模式：不申请单实例锁、不创建窗口与托盘，只在后台拉起目标并记录状态
  app.whenReady().then(() => runAsRunner(runnerTaskId))
  app.on('window-all-closed', () => {
    /* 运行器模式没有窗口 */
  })
} else {
  /* ------------------------------ 单实例 ------------------------------ */

  const gotLock = app.requestSingleInstanceLock()
  if (!gotLock) {
    // 已有实例在运行，直接退出，由首个实例负责显示窗口
    app.quit()
  } else {
    app.on('second-instance', () => {
      showWindow()
    })
  }
}

function showWindow() {
  if (!win || win.isDestroyed()) {
    createWindow(true)
    return
  }
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

function createWindow(show = true) {
  win = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 900,
    minHeight: 600,
    show: false,
    frame: false,
    backgroundColor: THEME_WINDOW_BG[launchedTheme],
    title: '山海启明',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      // 关闭拼写检查（Electron 会加载 hunspell 词典，白占内存）
      spellcheck: false,
      // 窗口不可见时降频渲染，节省 CPU
      backgroundThrottling: true,
    },
  })

  win.once('ready-to-show', () => {
    if (show) win?.show()
  })

  win.on('closed', () => {
    win = null
  })

  const devUrl = process.env.VITE_DEV_SERVER_URL
  if (devUrl) {
    win.loadURL(devUrl)
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'))
  }
}

/* ------------------------------ 托盘 ------------------------------ */

function createTray() {
  const icon = nativeImage.createFromDataURL(TRAY_ICON_DATA_URL)
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon)
  tray.setToolTip('山海启明 · 开机自启动管理器')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: '打开主界面', click: () => showWindow() },
      { type: 'separator' },
      {
        label: '退出',
        click: () => {
          keepInTray = false
          app.quit()
        },
      },
    ]),
  )
  tray.on('click', () => showWindow())
}

app.whenReady().then(() => {
  // 运行器模式（--run-task）不创建托盘与窗口，保持完全后台静默
  if (runnerTaskId) return
  createTray()
  if (!launchedHidden) createWindow(true)
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow(true)
  })
})

app.on('window-all-closed', () => {
  // 托盘驻留模式下不退出；否则点 X 即彻底退出
  if (runnerTaskId) return
  if (!keepInTray && process.platform !== 'darwin') app.quit()
})

/* ------------------------------ IPC ------------------------------ */

ipcMain.handle('tasks:list', async () => loadTasks())

ipcMain.handle('tasks:save', async (_e, tasks: AutoTask[]) => {
  await saveTasks(tasks)
  return true
})

ipcMain.handle('task:create', async (_e, draft: Partial<AutoTask>) => {
  const task: AutoTask = {
    id: randomUUID(),
    name: draft.name || '未命名任务',
    target: draft.target || '',
    args: draft.args || '',
    workDir: draft.workDir || '',
    pythonPath: draft.pythonPath || '',
    trigger: (draft.trigger as TriggerType) || 'logon',
    scope: draft.scope || 'user',
    delayMin: draft.delayMin ?? 0,
    delayed: draft.delayed ?? false,
    enabled: draft.enabled ?? true,
    createdAt: Date.now(),
  }
  if (!task.target) throw new Error('目标路径不能为空')
  if (task.trigger === 'scheduled' && task.delayed) {
    task.delayMin = Math.max(1, task.delayMin || 1)
  }
  if (task.enabled) {
    const applied = await applyWithFallback(task)
    Object.assign(task, applied)
  }
  const tasks = await loadTasks()
  tasks.unshift(task)
  await saveTasks(tasks)
  return task
})

ipcMain.handle('task:update', async (_e, task: AutoTask) => {
  const tasks = await loadTasks()
  const idx = tasks.findIndex((t) => t.id === task.id)
  if (idx < 0) throw new Error('任务不存在')
  const old = tasks[idx]
  if (old.trigger !== task.trigger) await removeTask(old)
  if (task.enabled) {
    const applied = await applyWithFallback(task)
    Object.assign(task, applied)
  } else await removeTask(task)
  tasks[idx] = task
  await saveTasks(tasks)
  return task
})

ipcMain.handle('task:delete', async (_e, id: string) => {
  const tasks = await loadTasks()
  const task = tasks.find((t) => t.id === id)
  if (task) await removeTask(task)
  await saveTasks(tasks.filter((t) => t.id !== id))
  return true
})

ipcMain.handle('task:toggle', async (_e, id: string) => {
  const tasks = await loadTasks()
  const task = tasks.find((t) => t.id === id)
  if (!task) throw new Error('任务不存在')
  task.enabled = !task.enabled
  if (task.enabled) {
    const applied = await applyWithFallback(task)
    Object.assign(task, applied)
  } else await removeTask(task)
  await saveTasks(tasks)
  return task
})

ipcMain.handle('system:scan', async (_e, fresh?: boolean) =>
  scanSystemEntries(!!fresh),
)

/* ------------------------------ 运行状态与日志 ------------------------------ */

/** 批量读取所有任务状态（界面轮询） */
ipcMain.handle('task:statuses', async () => {
  const tasks = await loadTasks()
  const list = await Promise.all(tasks.map((t) => statusOf(t)))
  return list
})

ipcMain.handle('task:status', async (_e, id: string) => statusOf({ id }))

/** 立即在后台运行一次任务（不改变自启动配置） */
ipcMain.handle('task:run', async (_e, id: string) => {
  const tasks = await loadTasks()
  const task = tasks.find((t) => t.id === id)
  if (!task) throw new Error('任务不存在')
  const r = await runTask(task)
  // 立即返回「运行中」，界面随后轮询到最终结果
  if (!r.started) return r.status
  r.done.catch(() => {})
  return r.status
})

ipcMain.handle('task:stop', async (_e, id: string) => stopTask(id))

/** 读取任务日志内容 */
ipcMain.handle('task:log', async (_e, id: string) => {
  const text = await readLog(id)
  const st = await statusOf({ id })
  return { text, path: st.logPath || '', status: st }
})

ipcMain.handle('task:openLogDir', async () => {
  await shell.openPath(logDir())
  return true
})

/** 预检：目标是否存在、Python 解释器是否可用、最终执行命令 */
ipcMain.handle('task:inspect', async (_e, draft: Partial<AutoTask>) => {
  const t = {
    id: draft.id || 'preview',
    name: draft.name || '',
    target: draft.target || '',
    args: draft.args || '',
    workDir: draft.workDir || '',
    pythonPath: draft.pythonPath || '',
    trigger: (draft.trigger as TriggerType) || 'logon',
    scope: draft.scope || 'user',
    delayMin: draft.delayMin ?? 0,
    delayed: draft.delayed ?? false,
    enabled: draft.enabled ?? true,
    createdAt: Date.now(),
  } as AutoTask
  const ext = path.extname(t.target).toLowerCase()
  const exists = t.target ? await fs.stat(t.target).then(() => true).catch(() => false) : false
  const plan = buildLaunchPlan(t)
  const py = ext === '.py' ? detectPython(t) : null
  return {
    exists,
    isPython: ext === '.py',
    python: py ? py.label : null,
    plan: plan.display,
  }
})

ipcMain.handle('self:status', async () => isSelfAutoStart())

ipcMain.handle('self:toggle', async (_e, on: boolean) => {
  await setSelfAutoStart(on)
  return isSelfAutoStart()
})

ipcMain.handle('app:info', async () => ({
  version: app.getVersion(),
  exePath: selfExePath(),
  startupFolder: startupFolder(),
}))

/* ------------------------------ 主题 ------------------------------ */

/** 主题与其对应的窗口底色（明亮系下不闪黑） */
const THEME_WINDOW_BG: Record<string, string> = {
  dark: '#0f1420',
  warm: '#1d1611',
  light: '#f3f6fc',
}

function themeFile(): string {
  return path.join(dataDir(), 'theme.txt')
}

async function readTheme(): Promise<string> {
  try {
    const raw = (await fs.readFile(themeFile(), 'utf8')).trim()
    return THEME_WINDOW_BG[raw] ? raw : 'dark'
  } catch {
    return 'dark'
  }
}

ipcMain.handle('theme:get', async () => readTheme())

ipcMain.handle('theme:set', async (_e, key: string) => {
  const k = THEME_WINDOW_BG[key] ? key : 'dark'
  await fs.mkdir(dataDir(), { recursive: true })
  await fs.writeFile(themeFile(), k, 'utf8')
  // 立即刷新窗口底色，避免切主题后残留旧色
  if (win && !win.isDestroyed()) {
    win.setBackgroundColor(THEME_WINDOW_BG[k])
  }
  return k
})

ipcMain.handle('dialog:pickFile', async () => {
  const r = await dialog.showOpenDialog(win!, {
    properties: ['openFile'],
    filters: [
      {
        name: '脚本与程序',
        extensions: ['py', 'bat', 'cmd', 'ps1', 'vbs', 'js', 'mjs', 'exe', 'lnk'],
      },
      { name: 'Python 脚本', extensions: ['py'] },
      { name: '所有文件', extensions: ['*'] },
    ],
  })
  if (r.canceled || !r.filePaths[0]) return null
  return r.filePaths[0]
})

ipcMain.handle('dialog:pickDir', async () => {
  const r = await dialog.showOpenDialog(win!, { properties: ['openDirectory'] })
  if (r.canceled || !r.filePaths[0]) return null
  return r.filePaths[0]
})

ipcMain.handle('file:exists', async (_e, p: string) => {
  try {
    const st = await fs.stat(p)
    return { exists: true, isDir: st.isDirectory(), size: st.size }
  } catch {
    return { exists: false, isDir: false }
  }
})

ipcMain.handle('dialog:export', async (_e, content: string) => {
  const r = await dialog.showSaveDialog(win!, {
    defaultPath: 'autostart-tasks.json',
    filters: [{ name: 'JSON', extensions: ['json'] }],
  })
  if (r.canceled || !r.filePath) return null
  await fs.writeFile(r.filePath, content, 'utf8')
  return r.filePath
})

ipcMain.handle('dialog:import', async () => {
  const r = await dialog.showOpenDialog(win!, {
    properties: ['openFile'],
    filters: [{ name: 'JSON', extensions: ['json'] }],
  })
  if (r.canceled || !r.filePaths[0]) return null
  const raw = await fs.readFile(r.filePaths[0], 'utf8')
  return raw
})

ipcMain.handle('shell:openPath', async (_e, p: string) => {
  shell.openPath(p)
  return true
})

ipcMain.handle('trigger:label', async (_e, t: TriggerType) => triggerLabel(t))

ipcMain.handle('win:minimize', async () => {
  win?.minimize()
  return true
})

ipcMain.handle('win:close', async () => {
  win?.close()
  return true
})
