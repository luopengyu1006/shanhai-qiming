// 基准测试：定位「加载启动项 / 启动任务慢」的具体瓶颈
// 用法：node scripts/bench.js
const path = require('path')
const { execFile } = require('child_process')

const ROOT = path.join(__dirname, '..')
const A = require(path.join(ROOT, 'dist-electron', 'autostart.js'))
const S = require(path.join(ROOT, 'dist-electron', 'store.js'))
const R = require(path.join(ROOT, 'dist-electron', 'runner.js'))
const E = require(path.join(ROOT, 'dist-electron', 'sysenc.js'))

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function time(label, fn, repeat = 1) {
  const t0 = Date.now()
  let last
  for (let i = 0; i < repeat; i++) last = await fn()
  const dt = Date.now() - t0
  console.log(`${String(dt).padStart(6)} ms  ${label}${repeat > 1 ? `  (×${repeat}，均 ${(dt / repeat).toFixed(0)}ms)` : ''}`)
  return { dt, last }
}

function timeSync(label, fn) {
  const t0 = Date.now()
  const r = fn()
  const dt = Date.now() - t0
  console.log(`${String(dt).padStart(6)} ms  ${label}`)
  return { dt, r }
}

async function main() {
  console.log('=== 单项耗时 ===\n')

  // 1) 系统编码探测（首次会启动 PowerShell）
  await time('systemEncoding() 首次（含启动 PowerShell）', () => {
    E.systemEncoding()
    return null
  })
  console.log('   当前编码:', E.systemEncoding())

  // 2) reg query（HKCU / HKLM）
  const KEY = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run'
  await time('reg query HKCU\\Run', () => {
    return new Promise((res) => {
      execFile('reg', ['query', `HKCU\\${KEY}`], { encoding: 'buffer' }, (e, so) => {
        E.decodeSystem(so)
        res(null)
      })
    })
  }, 5)

  // 3) schtasks 查询全部计划任务（重点嫌疑）
  await time('schtasks /query /fo csv /v（全量）', () => {
    return new Promise((res) => {
      execFile('schtasks', ['/query', '/fo', 'csv', '/v'], { encoding: 'buffer' }, (e, so) => {
        E.decodeSystem(so)
        res(null)
      })
    })
  }, 3)

  // 4) 只查本工具的计划任务（按名字过滤）
  await time('schtasks /query /tn ShanhaiQiming_*（按名查）', () => {
    return new Promise((res) => {
      execFile('schtasks', ['/query', '/tn', 'ShanhaiQiming_*'], { encoding: 'buffer' }, (e, so) => {
        E.decodeSystem(so)
        res(null)
      })
    })
  }, 3)

  // 5) PowerShell 查注册表（备选方案）
  await time('PowerShell Get-ItemProperty 查 HKCU Run', () => {
    return new Promise((res) => {
      const ps =
        `$OutputEncoding=[Console]::OutputEncoding=[Text.Encoding]::UTF8;` +
        `(Get-ItemProperty -Path 'Registry::HKCU\\${KEY}').PSObject.Properties |` +
        `Where-Object { $_.Name -notlike 'PS*' } | ForEach-Object { "$($_.Name)|$($_.Value)" }`
      execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8' }, () =>
        res(null),
      )
    })
  }, 3)

  // 6) 读任务文件
  await time('loadTasks() 读 tasks.json', () => S.loadTasks(), 20)

  // 7) 状态轮询
  const tasks = await S.loadTasks()
  await time(`statusOf() × ${tasks.length} 个任务`, async () => {
    await Promise.all(tasks.map((t) => R.statusOf(t)))
  }, 10)

  // 8) 整体扫描
  await time('scanSystemEntries() 整体扫描', () => A.scanSystemEntries(), 3)

  // 9) 自启状态
  await time('isSelfAutoStart()', () => A.isSelfAutoStart(), 3)

  console.log('\n=== 内存 ===\n')
  const mem = process.memoryUsage()
  console.log(`rss        ${(mem.rss / 1024 / 1024).toFixed(1)} MB`)
  console.log(`heapUsed   ${(mem.heapUsed / 1024 / 1024).toFixed(1)} MB`)
  console.log(`external   ${(mem.external / 1024 / 1024).toFixed(1)} MB`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
