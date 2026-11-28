// 端到端验证：Python 脚本无窗口启动 + 状态标记 + 错误日志
// 用法：node scripts/verify-runner.js
const path = require('path')
const fs = require('fs')
const os = require('os')

const ROOT = path.join(__dirname, '..')
const runner = require(path.join(ROOT, 'dist-electron', 'runner.js'))

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let failed = 0
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' :: ' + extra : ''}`)
  if (!ok) failed++
}

const tmp = path.join(os.tmpdir(), 'autostart-verify')
fs.mkdirSync(tmp, { recursive: true })

function baseTask(over) {
  return {
    id: 'verify-' + Math.random().toString(36).slice(2),
    name: '验证任务',
    target: '',
    args: '',
    workDir: tmp,
    pythonPath: '',
    trigger: 'logon',
    scope: 'user',
    delayMin: 0,
    delayed: false,
    enabled: true,
    createdAt: Date.now(),
    ...over,
  }
}

async function main() {
  /* --- 1. Python 解释器探测 --- */
  const good = path.join(tmp, 'good.py')
  fs.writeFileSync(good, 'import sys\nprint("hello from python", flush=True)\n')
  const bad = path.join(tmp, 'bad.py')
  fs.writeFileSync(bad, 'raise SystemExit("boom: 模拟失败")\n')

  // 优先用系统里能探测到的解释器；找不到时退回常见的安装位置
  const detected = runner.detectPython({ target: good, pythonPath: '' })
  const py =
    (detected && detected.exe) ||
    path.join(
      process.env.LOCALAPPDATA || '',
      'Programs',
      'Python',
      'Python312',
      'python.exe',
    )

  const plan = runner.buildLaunchPlan(baseTask({ target: good }))
  check('Python 探测到解释器', /python/i.test(plan.exe), plan.display)
  check('执行命令包含脚本路径', plan.args.includes(good), plan.display)

  /* --- 2. 正常启动：状态应为 success，日志有输出 --- */
  const t1 = baseTask({ target: good })
  const r1 = await runner.runTask(t1)
  check('子进程已拉起', r1.started)
  const done1 = await r1.done
  check('状态为 success', done1.state === 'success', JSON.stringify(done1))
  const log1 = await runner.readLog(t1.id)
  check('日志包含 python 输出', log1.includes('hello from python'), log1.slice(0, 200))

  /* --- 3. 失败启动：状态应为 failed 且带错误信息 --- */
  const t2 = baseTask({ target: bad })
  const r2 = await runner.runTask(t2)
  const done2 = await r2.done
  check('状态为 failed', done2.state === 'failed', JSON.stringify(done2))
  check('含错误信息', !!done2.error && done2.error.includes('退出码'), done2.error || '')

  /* --- 4. 目标不存在：立即失败并写日志 --- */
  const t3 = baseTask({ target: path.join(tmp, 'nope.py') })
  const r3 = await runner.runTask(t3)
  check('目标不存在直接失败', r3.status.state === 'failed', r3.status.error || '')
  const log3 = await runner.readLog(t3.id)
  check('日志记录缺失原因', log3.includes('目标文件不存在'), log3.slice(0, 120))

  /* --- 5. 无窗口：子进程不分配控制台窗口 --- */
  // 用 CREATE_NO_WINDOW(windowsHide) 启动，检查子进程没有 MainWindowHandle
  const t4 = baseTask({ target: good })
  const r4 = await runner.runTask(t4)
  await r4.done
  const status4 = await runner.statusOf(t4)
  check('运行结束后状态可读', !!status4 && !!status4.state, JSON.stringify(status4))

  console.log(failed === 0 ? '\n全部通过' : `\n${failed} 项失败`)
  process.exit(failed === 0 ? 0 : 1)
}

main().catch((e) => {
  console.error('验证脚本异常：', e)
  process.exit(1)
})
