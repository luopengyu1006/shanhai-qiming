import { promises as fs } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import type { AutoTask } from './types'

/** 应用数据根目录（%APPDATA%\ShanhaiQiming） */
export function dataDir(): string {
  const base = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')
  return path.join(base, 'ShanhaiQiming')
}

/** 旧版本数据目录（改名前的 AutostartManager），用于一次性迁移 */
function legacyDataDir(): string {
  const base = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')
  return path.join(base, 'AutostartManager')
}

function dataFile(): string {
  return path.join(dataDir(), 'tasks.json')
}

/**
 * 任务列表内存缓存。
 * 状态轮询每 2.5 秒调一次 loadTasks，每次读盘 + JSON.parse 纯属浪费
 * （实测 2ms，但会持续制造短命对象、加重 GC）。这里缓存住，写盘时同步更新。
 */
let cache: AutoTask[] | null = null

export async function loadTasks(): Promise<AutoTask[]> {
  if (cache) return cache
  try {
    const raw = await fs.readFile(dataFile(), 'utf8')
    const arr = JSON.parse(raw)
    cache = Array.isArray(arr) ? arr : []
  } catch {
    /* 新目录还没有数据 → 尝试从旧目录迁移 */
    cache = await migrateLegacy()
  }
  return cache
}

/** 让下次 loadTasks 重新读盘（供外部改动后调用） */
export function invalidateTasksCache(): void {
  cache = null
}

/** 从旧目录（AutostartManager）迁移任务配置到新目录 */
async function migrateLegacy(): Promise<AutoTask[]> {
  const legacy = path.join(legacyDataDir(), 'tasks.json')
  try {
    const raw = await fs.readFile(legacy, 'utf8')
    const arr = JSON.parse(raw)
    if (!Array.isArray(arr)) return []
    await saveTasks(arr)
    return arr
  } catch {
    return []
  }
}

export async function saveTasks(tasks: AutoTask[]): Promise<void> {
  const file = dataFile()
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, JSON.stringify(tasks, null, 2), 'utf8')
  cache = tasks
}
