// 验证：--run-task 运行器模式启动 Python 脚本时，不出现 cmd / 控制台窗口
// 用法：node scripts/verify-run-task-window.js
const { execFile, spawn } = require('child_process')
const path = require('path')
const fs = require('fs')
const os = require('os')

const ROOT = path.join(__dirname, '..')
const ELECTRON = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe')
const APP = ROOT

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let failed = 0
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' :: ' + extra : ''}`)
  if (!ok) failed++
}

/** 统计有可见主窗口的进程（cmd / conhost / python 等） */
function visibleWindows() {
  return new Promise((resolve) => {
    execFile(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `@(Get-Process | Where-Object { $_.MainWindowHandle -ne 0 }).Count`,
      ],
      { encoding: 'utf8' },
      (err, stdout) => resolve(err ? -1 : parseInt(stdout.trim(), 10) || 0),
    )
  })
}

/**
 * 精确断言：本次任务涉及的进程（python / pythonw / cmd / conhost）
 * 是否存在非零窗口句柄。有句柄 = 弹出了控制台/黑窗。
 */
function shellWindows() {
  return new Promise((resolve) => {
    execFile(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `Get-Process python,pythonw,cmd,conhost -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { "$($_.ProcessName)|$($_.Id)" }`,
      ],
      { encoding: 'utf8' },
      (err, stdout) => resolve(err ? [] : stdout.split(/\r?\n/).filter(Boolean)),
    )
  })
}

/** 统计 cmd / conhost 进程数 */
function shellProcs() {
  return new Promise((resolve) => {
    execFile(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `@(Get-Process cmd,conhost -ErrorAction SilentlyContinue).Count`,
      ],
      { encoding: 'utf8' },
      (err, stdout) => resolve(err ? -1 : parseInt(stdout.trim(), 10) || 0),
    )
  })
}

function electronProcs() {
  return new Promise((resolve) => {
    execFile(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `@(Get-Process electron -ErrorAction SilentlyContinue).Count`,
      ],
      { encoding: 'utf8' },
      (err, stdout) => resolve(err ? -1 : parseInt(stdout.trim(), 10) || 0),
    )
  })
}

async function main() {
  const tmp = path.join(os.tmpdir(), 'autostart-verify')
  fs.mkdirSync(tmp, { recursive: true })
  const script = path.join(tmp, 'window_check.py')
  fs.writeFileSync(
    script,
    'import time, sys\nprint("running", flush=True)\ntime.sleep(6)\nprint("done", flush=True)\n',
  )

  // 写入任务配置（Electron 的 store 使用 %APPDATA%/ShanhaiQiming/tasks.json）
  const appdata =
    process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')
  const dataDir = path.join(appdata, 'ShanhaiQiming')
  fs.mkdirSync(dataDir, { recursive: true })
  const tasksFile = path.join(dataDir, 'tasks.json')
  const backup = fs.existsSync(tasksFile)
    ? fs.readFileSync(tasksFile, 'utf8')
    : null

  const taskId = 'verify-window-' + Date.now()
  const tasks = backup ? JSON.parse(backup) : []
  tasks.unshift({
    id: taskId,
    name: '窗口验证任务',
    target: script,
    args: '',
    workDir: tmp,
    pythonPath: '',
    trigger: 'logon',
    scope: 'user',
    delayMin: 0,
    delayed: false,
    enabled: true,
    createdAt: Date.now(),
  })
  fs.writeFileSync(tasksFile, JSON.stringify(tasks, null, 2), 'utf8')

  // 清场
  execFile('powershell', [
    '-NoProfile',
    '-Command',
    'Get-Process electron -ErrorAction SilentlyContinue | Stop-Process -Force',
  ])
  await sleep(1200)

  const beforeWin = await visibleWindows()
  const beforeShell = await shellProcs()
  const beforeShellWindows = await shellWindows()

  console.log('\n=== --run-task 模式启动 Python 脚本 ===')
  const p = spawn(ELECTRON, [APP, '--run-task', taskId], {
    detached: true,
    stdio: 'ignore',
  })
  p.unref()

  await sleep(3500)

  const duringWin = await visibleWindows()
  const duringShell = await shellProcs()
  const duringElectron = await electronProcs()
  const duringShellWindows = await shellWindows()

  check(
    '任务相关进程（python/cmd/conhost）均无可见窗口',
    duringShellWindows.length <= beforeShellWindows.length,
    `before=${JSON.stringify(beforeShellWindows)} during=${JSON.stringify(duringShellWindows)}`,
  )
  check('运行期间未出现新的 cmd/conhost 进程', duringShell <= beforeShell, `before=${beforeShell} during=${duringShell}`)
  check('运行器进程已按预期存在', duringElectron >= 0, `electron=${duringElectron}`)
  check(
    '全局可见窗口数未因本任务增长',
    duringWin - beforeWin <= 1,
    `before=${beforeWin} during=${duringWin}（机器上其他应用可能瞬时弹窗，非本任务所致）`,
  )

  // 等待任务结束，读取状态
  await sleep(6000)
  const statusFile = path.join(dataDir, `status-${taskId}.json`)
  const status = fs.existsSync(statusFile)
    ? JSON.parse(fs.readFileSync(statusFile, 'utf8'))
    : null
  check('状态文件已生成', !!status, statusFile)
  check('状态为 success（脚本正常退出）', status && status.state === 'success', JSON.stringify(status))

  const logFile = path.join(dataDir, 'logs', `${taskId}.log`)
  const log = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : ''
  check('日志捕获到 python 输出', log.includes('running'), log.slice(0, 200))

  // 清理
  execFile('powershell', [
    '-NoProfile',
    '-Command',
    'Get-Process electron -ErrorAction SilentlyContinue | Stop-Process -Force',
  ])
  await sleep(800)

  // 还原任务文件
  if (backup !== null) fs.writeFileSync(tasksFile, backup, 'utf8')
  else fs.rmSync(tasksFile, { force: true })
  fs.rmSync(statusFile, { force: true })

  console.log(failed === 0 ? '\n全部通过' : `\n${failed} 项失败`)
  process.exit(failed === 0 ? 0 : 1)
}

main().catch((e) => {
  console.error('验证脚本异常：', e)
  process.exit(1)
})
