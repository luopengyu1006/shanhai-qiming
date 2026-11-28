// 验证打包产物：win-unpacked 的 exe 走 --run-task 能否正常跑 Python 脚本
// 用法：node scripts/verify-packaged.js
const { execFile, spawn } = require('child_process')
const path = require('path')
const fs = require('fs')
const os = require('os')

const ROOT = path.join(__dirname, '..')
const EXE = path.join(ROOT, 'release-new', 'win-unpacked', '山海启明.exe')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let failed = 0
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' :: ' + extra : ''}`)
  if (!ok) failed++
}

async function main() {
  check('打包产物 exe 存在', fs.existsSync(EXE), EXE)

  // 1) 确认 asar 内含新模块 runner.js
  const asar = path.join(
    ROOT,
    'release-new',
    'win-unpacked',
    'resources',
    'app.asar',
  )
  check('app.asar 存在', fs.existsSync(asar), asar)
  const buf = fs.readFileSync(asar)
  const hasRunner = buf.includes(Buffer.from('runner.js'))
  const hasRunTask = buf.includes(Buffer.from('--run-task'))
  const hasPython = buf.includes(Buffer.from('pythonw'))
  check('asar 内含 runner.js', hasRunner)
  check('asar 内含 --run-task 运行器逻辑', hasRunTask)
  check('asar 内含 Python 探测逻辑', hasPython)

  // 2) 前端产物含状态徽标
  const distDir = path.join(ROOT, 'dist', 'assets')
  let uiOk = false
  for (const f of fs.readdirSync(distDir)) {
    if (!f.endsWith('.js')) continue
    const txt = fs.readFileSync(path.join(distDir, f), 'utf8')
    if (txt.includes('启动失败') && txt.includes('查看日志')) uiOk = true
  }
  check('前端产物含状态徽标与日志入口', uiOk)

  // 3) 用打包后的 exe 实跑一个 Python 脚本
  const tmp = path.join(os.tmpdir(), 'autostart-verify')
  fs.mkdirSync(tmp, { recursive: true })
  const script = path.join(tmp, 'packaged_check.py')
  fs.writeFileSync(script, 'import sys\nprint("packaged-ok", flush=True)\n')

  const appdata = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')
  const dataDir = path.join(appdata, 'ShanhaiQiming')
  fs.mkdirSync(dataDir, { recursive: true })
  const tasksFile = path.join(dataDir, 'tasks.json')
  const backup = fs.existsSync(tasksFile) ? fs.readFileSync(tasksFile, 'utf8') : null

  const taskId = 'verify-packaged-' + Date.now()
  const tasks = backup ? JSON.parse(backup) : []
  tasks.unshift({
    id: taskId,
    name: '打包产物验证',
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

  const p = spawn(EXE, ['--run-task', taskId], { detached: true, stdio: 'ignore' })
  p.unref()
  await sleep(6000)

  const statusFile = path.join(dataDir, `status-${taskId}.json`)
  const status = fs.existsSync(statusFile)
    ? JSON.parse(fs.readFileSync(statusFile, 'utf8'))
    : null
  check('打包后的 exe 写出了状态文件', !!status, statusFile)
  check('状态为 success', status && status.state === 'success', JSON.stringify(status))

  const logFile = path.join(dataDir, 'logs', `${taskId}.log`)
  const log = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : ''
  check('日志捕获到 Python 输出', log.includes('packaged-ok'), log.slice(0, 200))

  // 4) 确认没有残留窗口进程
  const winCount = await new Promise((resolve) => {
    execFile(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `@(Get-Process python,pythonw,cmd,conhost -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 }).Count`,
      ],
      { encoding: 'utf8' },
      (err, stdout) => resolve(err ? -1 : parseInt(stdout.trim(), 10) || 0),
    )
  })
  check('未弹出控制台窗口', winCount === 0, `windows=${winCount}`)

  // 清理
  fs.rmSync(statusFile, { force: true })
  if (backup !== null) fs.writeFileSync(tasksFile, backup, 'utf8')
  else fs.rmSync(tasksFile, { force: true })

  console.log(failed === 0 ? '\n全部通过' : `\n${failed} 项失败`)
  process.exit(failed === 0 ? 0 : 1)
}

main().catch((e) => {
  console.error('验证异常：', e)
  process.exit(1)
})
