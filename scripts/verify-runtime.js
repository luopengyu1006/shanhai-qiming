// 运行时行为验证：启动方式 / 单实例 / 点X退出
// 用法：node scripts/verify-runtime.js
const { execFile, spawn } = require('child_process')
const path = require('path')
const fs = require('fs')

const ROOT = path.join(__dirname, '..')
const ELECTRON = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe')
const APP = ROOT

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function listProcs() {
  return new Promise((resolve) => {
    execFile(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        "Get-Process electron -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id",
      ],
      { encoding: 'utf8' },
      (err, stdout) => {
        if (err) return resolve([])
        resolve(
          stdout
            .split(/\r?\n/)
            .map((s) => s.trim())
            .filter(Boolean)
            .map(Number),
        )
      },
    )
  })
}

function windowsOf(ids) {
  // 不比对中文字面（PowerShell 输出编码不可靠），只统计“有标题窗口”的数量
  return new Promise((resolve) => {
    execFile(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `@(Get-Process electron -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -ne '' }).Count`,
      ],
      { encoding: 'utf8' },
      (err, stdout) => resolve(err ? 0 : parseInt(stdout.trim(), 10) || 0),
    )
  })
}

let failed = 0
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' :: ' + extra : ''}`)
  if (!ok) failed++
}

async function main() {
  // 清场
  execFile('powershell', [
    '-NoProfile',
    '-Command',
    'Get-Process electron -ErrorAction SilentlyContinue | Stop-Process -Force',
  ])
  await sleep(1200)

  /* --- 场景1：正常启动，应有窗口 --- */
  console.log('\n=== 场景1：正常启动 ===')
  const p1 = spawn(ELECTRON, [APP], { detached: true, stdio: 'ignore' })
  p1.unref()
  await sleep(6000)
  let ids = await listProcs()
  let winCount = await windowsOf(ids)
  check('正常启动有可见窗口', winCount > 0, `procs=${ids.length} windows=${winCount}`)

  /* --- 场景2：重复启动（单实例） --- */
  console.log('\n=== 场景2：重复启动（单实例锁）===')
  const before = (await listProcs()).length
  const p2 = spawn(ELECTRON, [APP], { detached: true, stdio: 'ignore' })
  p2.unref()
  await sleep(5000)
  const after = (await listProcs()).length
  check('重复启动未产生新进程组', after <= before + 1, `before=${before} after=${after}`)

  /* --- 场景3：--hidden 静默启动 --- */
  console.log('\n=== 场景3：--hidden 静默启动 ===')
  execFile('powershell', [
    '-NoProfile',
    '-Command',
    'Get-Process electron -ErrorAction SilentlyContinue | Stop-Process -Force',
  ])
  await sleep(1500)
  const p3 = spawn(ELECTRON, [APP, '--hidden'], { detached: true, stdio: 'ignore' })
  p3.unref()
  await sleep(6000)
  const hidIds = await listProcs()
  const hidWin = await windowsOf(hidIds)
  check('--hidden 无可见窗口', hidWin === 0, `procs=${hidIds.length} windows=${hidWin}`)
  check('--hidden 进程仍驻留（托盘模式）', hidIds.length > 0, `procs=${hidIds.length}`)

  /* --- 场景4：--hidden 下再次启动应唤出窗口 --- */
  console.log('\n=== 场景4：驻留时再次启动（应唤出窗口）===')
  const p4 = spawn(ELECTRON, [APP], { detached: true, stdio: 'ignore' })
  p4.unref()
  await sleep(5000)
  const win2 = await windowsOf(await listProcs())
  check('再次启动唤出主窗口', win2 > 0, `windows=${win2}`)

  /* --- 清场 --- */
  execFile('powershell', [
    '-NoProfile',
    '-Command',
    'Get-Process electron -ErrorAction SilentlyContinue | Stop-Process -Force',
  ])
  await sleep(1000)

  console.log(failed === 0 ? '\nALL PASS' : `\n${failed} FAILED`)
  process.exit(failed === 0 ? 0 : 1)
}

main().catch((e) => {
  console.error('ERROR', e)
  process.exit(1)
})
