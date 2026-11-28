/**
 * 任务运行器
 * ------------------------------------------------------------
 * 所有自启动项最终都指向本工具的可执行文件，并带上 `--run-task <id>`：
 *   "<山海启明.exe>" --run-task <taskId>
 *
 * 这样做的目的：
 *  1. 统一入口：无论触发方式是注册表 / 启动文件夹 / 计划任务，都由本进程拉起子进程，
 *     子进程一律带 windowsHide（CREATE_NO_WINDOW），因此不会出现 cmd / powershell 黑窗；
 *  2. 统一状态：运行器把「运行中 / 成功 / 失败」写进状态文件，界面随时可读；
 *  3. 统一日志：子进程的 stdout / stderr 全部落到日志文件，失败时可直接查看错误原因。
 */
import { spawn, spawnSync } from 'node:child_process'
import { promises as fs, createWriteStream } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import type { AutoTask } from './types'
import { dataDir } from './store'
import { decodeSystem } from './sysenc'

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
  /** 实际执行的命令行，便于排查 */
  cmd?: string
}

/* ------------------------------ 目录 ------------------------------ */

export function logDir(): string {
  return path.join(dataDir(), 'logs')
}

export function logFile(id: string): string {
  return path.join(logDir(), `${safeId(id)}.log`)
}

export function statusFile(id: string): string {
  return path.join(dataDir(), `status-${safeId(id)}.json`)
}

function safeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_.-]/g, '_')
}

async function ensureDirs(): Promise<void> {
  await fs.mkdir(dataDir(), { recursive: true })
  await fs.mkdir(logDir(), { recursive: true })
}

/* ------------------------------ 状态读写 ------------------------------ */

export async function writeStatus(s: TaskStatus): Promise<void> {
  await ensureDirs()
  const file = statusFile(s.id)
  const tmp = `${file}.tmp`
  await fs.writeFile(tmp, JSON.stringify(s, null, 2), 'utf8')
  await fs.rename(tmp, file).catch(async () => {
    await fs.writeFile(file, JSON.stringify(s, null, 2), 'utf8')
  })
}

export async function readStatus(id: string): Promise<TaskStatus | null> {
  try {
    const raw = await fs.readFile(statusFile(id), 'utf8')
    return JSON.parse(raw) as TaskStatus
  } catch {
    return null
  }
}

/** 进程是否还活着 */
function pidAlive(pid?: number): boolean {
  if (!pid || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (e: any) {
    // EPERM：进程存在但无权限访问 → 视为存活
    return e?.code === 'EPERM'
  }
}

/**
 * 读取任务当前状态。若状态文件显示 running，但进程实际已消失（崩溃 / 被杀），
 * 则修正为 failed 并给出原因，避免界面一直显示「运行中」。
 */
export async function statusOf(t: Pick<AutoTask, 'id'>): Promise<TaskStatus> {
  const st = await readStatus(t.id)
  if (!st) {
    return { id: t.id, state: 'idle', logPath: logFile(t.id) }
  }
  if (st.state === 'running' && !pidAlive(st.pid)) {
    const fixed: TaskStatus = {
      ...st,
      state: 'failed',
      endedAt: st.endedAt ?? Date.now(),
      error: st.error || '进程已退出（可能被手动结束或异常终止）',
    }
    await writeStatus(fixed)
    return fixed
  }
  return st
}

export async function readLog(id: string, maxBytes = 64 * 1024): Promise<string> {
  const file = logFile(id)
  try {
    const stat = await fs.stat(file)
    const start = Math.max(0, stat.size - maxBytes)
    const fd = await fs.open(file, 'r')
    try {
      const buf = Buffer.alloc(stat.size - start)
      await fd.read(buf, 0, buf.length, start)
      return buf.toString('utf8')
    } finally {
      await fd.close()
    }
  } catch {
    return ''
  }
}

/* ------------------------------ Python 探测 ------------------------------ */

function whichSync(exe: string): string | null {
  try {
    // 系统命令输出为 ANSI 代码页（GBK），需按系统编码解码，否则中文路径会乱码
    const r = spawnSync('where', [exe], { encoding: 'buffer', windowsHide: true })
    if (r.status !== 0) return null
    const stdout = Buffer.isBuffer(r.stdout)
      ? decodeSystem(r.stdout)
      : String(r.stdout || '')
    const first = stdout
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)[0]
    return first || null
  } catch {
    return null
  }
}

function existsSyncSafe(p: string): boolean {
  try {
    return require('node:fs').existsSync(p)
  } catch {
    return false
  }
}

export interface PythonRuntime {
  /** 可执行文件；为空表示用 py 启动器 */
  exe: string
  /** exe 之前的额外参数，例如 ['-3'] */
  prefixArgs: string[]
  label: string
}

/**
 * 为 .py 脚本寻找可用的 Python 解释器。
 * 优先级：任务指定 → 脚本同目录 pythonw/python → 虚拟环境 → PATH 中的 pythonw/python → py 启动器
 */
export function detectPython(t: Pick<AutoTask, 'target' | 'pythonPath'>): PythonRuntime | null {
  if (t.pythonPath && existsSyncSafe(t.pythonPath)) {
    return { exe: t.pythonPath, prefixArgs: [], label: t.pythonPath }
  }
  const dir = path.dirname(t.target)
  const candidates: string[] = [
    path.join(dir, 'pythonw.exe'),
    path.join(dir, 'python.exe'),
    path.join(dir, '.venv', 'Scripts', 'pythonw.exe'),
    path.join(dir, '.venv', 'Scripts', 'python.exe'),
    path.join(dir, 'venv', 'Scripts', 'pythonw.exe'),
    path.join(dir, 'venv', 'Scripts', 'python.exe'),
  ]
  for (const c of candidates) {
    if (existsSyncSafe(c)) return { exe: c, prefixArgs: [], label: c }
  }
  const pyw = whichSync('pythonw')
  if (pyw) return { exe: pyw, prefixArgs: [], label: pyw }
  const py = whichSync('python')
  if (py) return { exe: py, prefixArgs: [], label: py }
  const launcher = whichSync('py')
  if (launcher) return { exe: launcher, prefixArgs: ['-3'], label: `${launcher} -3` }
  return null
}

/* ------------------------------ 启动命令构造 ------------------------------ */

export interface LaunchPlan {
  exe: string
  args: string[]
  cwd: string
  /** 展示用的命令行 */
  display: string
}

function extOf(p: string): string {
  return path.extname(p).toLowerCase()
}

export function buildLaunchPlan(t: AutoTask): LaunchPlan {
  const cwd = t.workDir && existsSyncSafe(t.workDir) ? t.workDir : path.dirname(t.target)
  const ext = extOf(t.target)
  const userArgs = t.args ? t.args.trim() : ''

  switch (ext) {
    case '.py': {
      const py = detectPython(t)
      if (!py) {
        return {
          exe: t.target,
          args: [],
          cwd,
          display: `python "${t.target}" ${userArgs}`.trim(),
        }
      }
      const args = [...py.prefixArgs, t.target]
      if (userArgs) args.push(...splitArgs(userArgs))
      return { exe: py.exe, args, cwd, display: `"${py.exe}" ${args.join(' ')}` }
    }
    case '.bat':
    case '.cmd': {
      const args = ['/c', t.target]
      if (userArgs) args.push(...splitArgs(userArgs))
      return {
        exe: 'cmd.exe',
        args,
        cwd,
        display: `cmd /c "${t.target}" ${userArgs}`.trim(),
      }
    }
    case '.ps1':
    case '.psm1': {
      const args = [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-WindowStyle',
        'Hidden',
        '-File',
        t.target,
      ]
      if (userArgs) args.push(...splitArgs(userArgs))
      return { exe: 'powershell.exe', args, cwd, display: `powershell -File "${t.target}"` }
    }
    case '.vbs': {
      const args = [t.target]
      if (userArgs) args.push(...splitArgs(userArgs))
      return { exe: 'wscript.exe', args, cwd, display: `wscript "${t.target}"` }
    }
    case '.js':
    case '.mjs':
    case '.cjs': {
      const args = [t.target]
      if (userArgs) args.push(...splitArgs(userArgs))
      return { exe: 'node.exe', args, cwd, display: `node "${t.target}"` }
    }
    default: {
      const args: string[] = []
      if (userArgs) args.push(...splitArgs(userArgs))
      return { exe: t.target, args, cwd, display: `"${t.target}" ${userArgs}`.trim() }
    }
  }
}

/** 把参数字符串拆成数组（支持引号） */
export function splitArgs(s: string): string[] {
  const out: string[] = []
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(s))) out.push(m[1] ?? m[2] ?? m[3])
  return out
}

/* ------------------------------ 运行 ------------------------------ */

export interface RunResult {
  status: TaskStatus
  /** true 表示进程已成功拉起（无论之后成功或失败） */
  started: boolean
  /** 子进程结束后的最终状态 */
  done: Promise<TaskStatus>
}

/**
 * 以「无窗口」方式启动任务，并记录状态与日志。
 * - windowsHide: true → 子进程不分配控制台窗口，不会出现黑窗
 * - detached: true  → 父进程退出后子进程继续存活
 */
export async function runTask(t: AutoTask): Promise<RunResult> {
  await ensureDirs()
  const log = logFile(t.id)
  const started = Date.now()

  if (!existsSyncSafe(t.target)) {
    const status: TaskStatus = {
      id: t.id,
      state: 'failed',
      startedAt: started,
      endedAt: Date.now(),
      error: `目标文件不存在：${t.target}`,
      logPath: log,
    }
    await appendLog(log, `[${new Date().toISOString()}] 目标文件不存在：${t.target}\n`)
    await writeStatus(status)
    return { status, started: false, done: Promise.resolve(status) }
  }

  const plan = buildLaunchPlan(t)

  const header =
    `\n===== [${new Date().toISOString()}] 启动任务「${t.name}」 =====\n` +
    `命令: ${plan.display}\n` +
    `目录: ${plan.cwd}\n` +
    `--------------------------------------------------\n`
  await appendLog(log, header)

  let child: ReturnType<typeof spawn>
  try {
    child = spawn(plan.exe, plan.args, {
      cwd: plan.cwd,
      windowsHide: true, // 不显示 cmd / 控制台窗口
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch (e: any) {
    const msg = e?.message || String(e)
    const status: TaskStatus = {
      id: t.id,
      state: 'failed',
      startedAt: started,
      endedAt: Date.now(),
      error: `启动失败：${msg}`,
      logPath: log,
      cmd: plan.display,
    }
    await appendLog(log, `启动失败：${msg}\n`)
    await writeStatus(status)
    return { status, started: false, done: Promise.resolve(status) }
  }

  const pid = child.pid
  const status: TaskStatus = {
    id: t.id,
    state: 'running',
    pid,
    startedAt: started,
    logPath: log,
    cmd: plan.display,
  }
  await writeStatus(status)

  let settle: (s: TaskStatus) => void = () => {}
  const done = new Promise<TaskStatus>((resolve) => {
    settle = resolve
  })

  const out = createWriteStream(log, { flags: 'a' })
  const write = (buf: Buffer | string) => {
    try {
      out.write(buf)
    } catch {
      /* ignore */
    }
  }
  child.stdout?.on('data', write)
  child.stderr?.on('data', write)

  child.on('error', async (e: any) => {
    const msg = e?.message || String(e)
    write(`\n[运行器错误] ${msg}\n`)
    out.end()
    const s: TaskStatus = {
      ...status,
      state: 'failed',
      endedAt: Date.now(),
      error: `启动失败：${msg}`,
    }
    await writeStatus(s)
    settle(s)
  })

  child.on('exit', async (code, signal) => {
    out.end()
    const ok = code === 0
    const tail = (await readLog(t.id, 4096)).trim().split(/\r?\n/).slice(-12).join('\n')
    const s: TaskStatus = {
      ...status,
      state: ok ? 'success' : 'failed',
      exitCode: code,
      endedAt: Date.now(),
      error: ok
        ? undefined
        : `退出码 ${code ?? 'null'}${signal ? `（信号 ${signal}）` : ''}${tail ? `\n${tail}` : ''}`,
    }
    await writeStatus(s)
    settle(s)
  })

  // 不 unref：保持父进程存活直到子进程结束，
  // 否则管道提前关闭会让 Python 子进程因 BrokenPipeError 崩溃
  return { status, started: true, done }
}

/** 追加日志 */
export async function appendLog(file: string, text: string): Promise<void> {
  try {
    await ensureDirs()
    await fs.appendFile(file, text, 'utf8')
  } catch {
    /* ignore */
  }
}

/** 停止正在运行的任务 */
export async function stopTask(id: string): Promise<boolean> {
  const st = await readStatus(id)
  if (!st?.pid || st.state !== 'running') return false
  try {
    process.kill(st.pid)
    await writeStatus({
      ...st,
      state: 'failed',
      endedAt: Date.now(),
      error: st.error || '任务已被手动停止',
    })
    return true
  } catch {
    return false
  }
}
