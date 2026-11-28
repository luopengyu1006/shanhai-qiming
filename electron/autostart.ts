import { execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import type { AutoTask, SystemEntry, TriggerType } from './types'
import { decodeSystem } from './sysenc'
import { loadTasks } from './store'

const exec = promisify(execFile)

/**
 * 执行系统命令并按系统 ANSI 代码页解码输出。
 * reg.exe / schtasks.exe 的输出是 GBK（代码页 936），用默认 utf8 解码会乱码。
 */
async function execSys(file: string, args: string[]): Promise<string> {
  const { stdout } = await exec(file, args, { encoding: 'buffer' })
  return decodeSystem(stdout as unknown as Buffer)
}

const RUN_KEY = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run'
/** 本工具自身的自启标识（注册表 Run 值名 / 快捷方式名） */
const SELF_NAME = 'ShanhaiQiming'
/** 本工具创建的计划任务名前缀（扫描时只查这个前缀，避免遍历全系统任务） */
const TASK_PREFIX = 'ShanhaiQiming_'

export function startupFolder(): string {
  return path.join(
    os.homedir(),
    'AppData',
    'Roaming',
    'Microsoft',
    'Windows',
    'Start Menu',
    'Programs',
    'Startup',
  )
}

export function quote(s: string): string {
  return `"${s.replace(/"/g, '\\"')}"`
}

export function buildCommand(t: Pick<AutoTask, 'target' | 'args'>): string {
  const base = quote(t.target)
  return t.args ? `${base} ${t.args}` : base
}

/* ------------------------------ 运行器入口 ------------------------------ */

/**
 * 所有自启动项统一指向本工具的运行器模式：
 *   "<山海启明.exe>" --run-task <taskId>
 *
 * 好处：
 *  - 无论触发方式（注册表 / 启动文件夹 / 计划任务）都不会弹出 cmd / powershell 窗口；
 *  - 运行器负责拉起子进程并记录状态与日志，界面能显示是否启动成功。
 */
/**
 * 运行器的启动参数（含 dev 模式下的应用目录）
 */
export function runnerArgs(taskId: string): string {
  // 开发模式（electron . 启动）下必须带上应用目录，否则 electron 会把
  // --run-task 当成应用路径而报错
  if (process.defaultApp && process.argv[1]) {
    return `${quote(process.argv[1])} --run-task ${taskId}`
  }
  return `--run-task ${taskId}`
}

export function runnerCommand(taskId: string): string {
  return `${quote(process.execPath)} ${runnerArgs(taskId)}`
}

/* ------------------------------ 注册表操作 ------------------------------ */

/**
 * 注册表查询结果短 TTL 缓存。
 *
 * 界面启动时 refresh() 会并发调 scanSystem() 与 selfStatus()，
 * 两者都要查 HKCU\...\Run —— 重复查一次 ~32ms。加 2 秒 TTL 即可合并。
 */
const regCache = new Map<string, { at: number; value: Record<string, string> }>()
const REG_TTL = 2000

async function regQuery(key: string): Promise<Record<string, string>> {
  const hit = regCache.get(key)
  if (hit && Date.now() - hit.at < REG_TTL) return hit.value

  const out: Record<string, string> = {}
  try {
    const stdout = await execSys('reg', ['query', key])
    const lines = stdout.split(/\r?\n/)
    for (const line of lines) {
      const m = line.match(/^\s{4}(.+?)\s+REG_(?:SZ|EXPAND_SZ)\s+(.*)$/)
      if (m) out[m[1].trim()] = m[2].trim()
    }
  } catch {
    /* 键不存在 */
  }
  regCache.set(key, { at: Date.now(), value: out })
  return out
}

/** 注册表项变动后清缓存（写入/删除后调用） */
export function invalidateRegCache(): void {
  regCache.clear()
}

async function regDelete(key: string, name: string): Promise<void> {
  await exec('reg', ['delete', key, '/v', name, '/f'])
  invalidateRegCache()
}

async function regAdd(key: string, name: string, value: string): Promise<void> {
  await exec('reg', ['add', key, '/v', name, '/t', 'REG_SZ', '/d', value, '/f'])
  invalidateRegCache()
}

/** HKLM 需要管理员权限，通过 PowerShell 提权执行 reg add */
async function regAddElevated(key: string, name: string, value: string): Promise<void> {
  const ps =
    `$ErrorActionPreference='Stop';` +
    `New-Item -Path 'Registry::HKEY_LOCAL_MACHINE\\${key}' -Force | Out-Null;` +
    `Set-ItemProperty -Path 'Registry::HKEY_LOCAL_MACHINE\\${key}' -Name '${name.replace(/'/g, "''")}' -Value '${value.replace(/'/g, "''")}' -Type String`
  await exec('powershell', [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    `Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-NonInteractive','-Command',"${ps.replace(/"/g, '\\"')}"`,
  ])
  invalidateRegCache()
}

/* ------------------------------ 启动文件夹 ------------------------------ */

function shortcutName(task: AutoTask): string {
  return `${task.name}.lnk`
}

async function createShortcut(task: AutoTask): Promise<string> {
  const dir = startupFolder()
  await fs.mkdir(dir, { recursive: true })
  const lnk = path.join(dir, shortcutName(task))
  // 快捷方式指向本工具运行器，保证无窗口启动
  const target = process.execPath
  const args = runnerArgs(task.id)
  const workDir = task.workDir || path.dirname(task.target)
  const ps =
    `$s=(New-Object -ComObject WScript.Shell).CreateShortcut('${lnk.replace(/'/g, "''")}');` +
    `$s.TargetPath='${target.replace(/'/g, "''")}';` +
    `$s.Arguments='${args.replace(/'/g, "''")}';` +
    `$s.WorkingDirectory='${workDir.replace(/'/g, "''")}';` +
    `$s.WindowStyle=7;` +
    `$s.Save()`
  await exec('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps])
  return lnk
}

async function removeShortcut(name: string): Promise<void> {
  const lnk = path.join(startupFolder(), `${name}.lnk`)
  await fs.rm(lnk, { force: true })
}

/* ------------------------------ 计划任务 ------------------------------ */

function taskSchedulerName(t: AutoTask): string {
  return `${TASK_PREFIX}${t.id}`
}

async function schtasksCreate(t: AutoTask): Promise<void> {
  const tn = taskSchedulerName(t)
  // /tr 内部引号需整体包裹，否则带空格的路径会被 schtasks 拆开
  const tr = runnerCommand(t.id)
  const args = ['/create', '/tn', tn, '/tr', tr, '/sc', 'onlogon', '/f']
  if (t.delayed) {
    args.push('/delay', `000${String(Math.max(1, t.delayMin)).padStart(2, '0')}:00`)
  }
  await exec('schtasks', args)
}

/** 计划任务在部分受管控的机器上不可用，降级为 HKCU Run */
export async function applyWithFallback(t: AutoTask): Promise<AutoTask> {
  if (t.trigger !== 'scheduled') {
    await applyTask(t)
    return t
  }
  try {
    await schtasksCreate(t)
    return t
  } catch (e) {
    const msg = String((e as any)?.stderr || (e as any)?.message || e)
    await regAdd(`HKCU\\${RUN_KEY}`, t.name, runnerCommand(t.id))
    return {
      ...t,
      note: `计划任务被系统策略拒绝（${msg.trim().split(/\r?\n/)[0]}），已降级为「登录时」运行`,
    }
  }
}

async function schtasksDelete(t: AutoTask): Promise<void> {
  await exec('schtasks', ['/delete', '/tn', taskSchedulerName(t), '/f'])
}

/* ------------------------------ 任务落地 ------------------------------ */

export async function applyTask(t: AutoTask): Promise<void> {
  const cmd = runnerCommand(t.id)
  switch (t.trigger) {
    case 'logon':
      await regAdd(`HKCU\\${RUN_KEY}`, t.name, cmd)
      break
    case 'boot':
      if (t.scope === 'all') {
        await regAddElevated(`HKLM\\${RUN_KEY}`, t.name, cmd)
      } else {
        await regAdd(`HKCU\\${RUN_KEY}`, t.name, cmd)
      }
      break
    case 'startup-folder':
      await createShortcut(t)
      break
    case 'scheduled':
      await schtasksCreate(t)
      break
  }
}

export async function removeTask(t: AutoTask): Promise<void> {
  switch (t.trigger) {
    case 'logon':
      await regDelete(`HKCU\\${RUN_KEY}`, t.name).catch(() => {})
      break
    case 'boot':
      if (t.scope === 'all') {
        await exec('powershell', [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          `Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-Command',"Remove-ItemProperty -Path 'Registry::HKEY_LOCAL_MACHINE\\${RUN_KEY}' -Name '${t.name.replace(/'/g, "''")}' -ErrorAction SilentlyContinue"`,
        ]).catch(() => {})
      } else {
        await regDelete(`HKCU\\${RUN_KEY}`, t.name).catch(() => {})
      }
      break
    case 'startup-folder':
      await removeShortcut(t.name).catch(() => {})
      break
    case 'scheduled':
      await schtasksDelete(t).catch(() => {})
      // 降级场景下任务实际写在 HKCU Run，需一并清理
      await regDelete(`HKCU\\${RUN_KEY}`, t.name).catch(() => {})
      break
  }
}

/* ------------------------------ 系统条目扫描 ------------------------------ */

/**
 * 扫描计划任务。
 *
 * 性能关键：`schtasks /query` 不带 /tn 时会遍历系统**全部**任务（本机 404 个），
 * 实测耗时 4.6~25.6 秒 —— 而本工具的计划任务名固定为 `ShanhaiQiming_<id>`，
 * 所以只按名字查即可（实测 ~150ms，快 60~160 倍）。
 *
 * 策略：
 *  1) 先用通配符 `/tn ShanhaiQiming_*` 一次查完（也能发现不在任务列表里的残留）；
 *  2) 若该机器的 schtasks 不支持通配符（返回非 0），退化为按已知任务名逐个精确查询。
 */
async function scheduledEntries(): Promise<SystemEntry[]> {
  const entries: SystemEntry[] = []
  const seen = new Set<string>()

  const pushFromCsv = (stdout: string) => {
    const lines = stdout.split(/\r?\n/).filter(Boolean)
    for (const line of lines.slice(1)) {
      const cells = line.split('","').map((c) => c.replace(/^"|"$/g, ''))
      const name = cells[0]
      if (!name || !name.startsWith('ShanhaiQiming_')) continue
      if (seen.has(name)) continue
      seen.add(name)
      const toRun = cells.find((c) => c.includes('\\') || c.includes('.exe')) || ''
      entries.push({
        origin: 'scheduled',
        name,
        command: toRun,
        enabled: true,
        managed: false,
        location: '任务计划程序',
      })
    }
  }

  // 1) 通配符一次查完
  try {
    const stdout = await execSys('schtasks', [
      '/query',
      '/tn',
      `${TASK_PREFIX}*`,
      '/fo',
      'csv',
      '/v',
    ])
    pushFromCsv(stdout)
    return entries
  } catch {
    /* 该机器不支持通配符 → 走下面的逐个查询 */
  }

  // 2) 退化为按已知任务名逐个精确查询
  try {
    const tasks = await loadTasks()
    const results = await Promise.all(
      tasks.map(async (t) => {
        try {
          return await execSys('schtasks', [
            '/query',
            '/tn',
            taskSchedulerName(t),
            '/fo',
            'csv',
            '/v',
          ])
        } catch {
          return ''
        }
      }),
    )
    for (const stdout of results) pushFromCsv(stdout)
  } catch {
    /* 读取任务列表失败 */
  }

  return entries
}

export async function scanSystemEntries(fresh = false): Promise<SystemEntry[]> {
  // fresh=true 时绕过注册表缓存（用户手动点「刷新」时用，保证看到最新值）
  if (fresh) invalidateRegCache()
  const entries: SystemEntry[] = []

  const hkcu = await regQuery(`HKCU\\${RUN_KEY}`)
  for (const [name, command] of Object.entries(hkcu)) {
    entries.push({
      origin: name === SELF_NAME ? 'app-self' : 'hkcu',
      name,
      command,
      enabled: true,
      managed: false,
      location: 'HKEY_CURRENT_USER\\...\\Run',
    })
  }

  const hklm = await regQuery(`HKLM\\${RUN_KEY}`)
  for (const [name, command] of Object.entries(hklm)) {
    entries.push({
      origin: 'hklm',
      name,
      command,
      enabled: true,
      managed: false,
      location: 'HKEY_LOCAL_MACHINE\\...\\Run',
    })
  }

  try {
    const files = await fs.readdir(startupFolder())
    for (const f of files) {
      if (!f.toLowerCase().endsWith('.lnk')) continue
      entries.push({
        origin: 'startup-folder',
        name: f.replace(/\.lnk$/i, ''),
        command: path.join(startupFolder(), f),
        enabled: true,
        managed: false,
        location: '启动文件夹',
      })
    }
  } catch {
    /* 无启动文件夹 */
  }

  // 计划任务：只按本工具的任务名前缀查（避免遍历全系统任务，实测快 60~160 倍）
  entries.push(...(await scheduledEntries()))

  return entries
}

/* ------------------------------ 本工具自身自启 ------------------------------ */

export function selfExePath(): string {
  return process.execPath
}

export async function isSelfAutoStart(): Promise<boolean> {
  const hkcu = await regQuery(`HKCU\\${RUN_KEY}`)
  if (hkcu[SELF_NAME]) return true
  try {
    const files = await fs.readdir(startupFolder())
    return files.some((f) => f.toLowerCase() === `${SELF_NAME}.lnk`.toLowerCase())
  } catch {
    return false
  }
}

export async function setSelfAutoStart(on: boolean): Promise<void> {
  if (on) {
    // 只写 HKCU Run 一处；带 --hidden 以便开机时静默驻留托盘
    await regAdd(`HKCU\\${RUN_KEY}`, SELF_NAME, `${quote(selfExePath())} --hidden`)
    // 清理旧版本可能残留的启动文件夹快捷方式，避免重复启动
    await removeShortcut(SELF_NAME).catch(() => {})
  } else {
    await removeShortcut(SELF_NAME).catch(() => {})
    await regDelete(`HKCU\\${RUN_KEY}`, SELF_NAME).catch(() => {})
  }
}

export function triggerLabel(t: TriggerType): string {
  switch (t) {
    case 'logon':
      return '登录时'
    case 'boot':
      return '开机'
    case 'startup-folder':
      return '启动文件夹'
    case 'scheduled':
      return '计划任务'
  }
}
