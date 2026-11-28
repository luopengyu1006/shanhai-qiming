// 冒烟测试：验证 HKCU Run / 启动文件夹 / 计划任务 的写入与清理
const path = require('path')
const fs = require('fs')
const {
  applyTask,
  applyWithFallback,
  removeTask,
  scanSystemEntries,
} = require('../dist-electron/autostart.js')

const RUN_KEY = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run'
const { execFileSync } = require('child_process')

function regQueryVal(name) {
  try {
    const out = execFileSync('reg', ['query', `HKCU\\${RUN_KEY}`, '/v', name], {
      encoding: 'utf8',
    })
    const m = out.match(/REG_SZ\s+(.*)/)
    return m ? m[1].trim() : null
  } catch {
    return null
  }
}

const TEST = '__smoke_test__'

async function main() {
  let failed = 0
  const check = (name, ok, extra = '') => {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' :: ' + extra : ''}`)
    if (!ok) failed++
  }

  // 1) HKCU Run
  const t1 = {
    id: 'smoke-1',
    name: TEST,
    target: 'C:\\Windows\\System32\\cmd.exe',
    args: '/c echo hi',
    workDir: '',
    trigger: 'logon',
    scope: 'user',
    delayMin: 0,
    delayed: false,
    enabled: true,
    createdAt: Date.now(),
  }
  await applyTask(t1)
  const v = regQueryVal(TEST)
  check(
    'HKCU Run 写入（指向运行器）',
    !!v && v.includes('--run-task smoke-1'),
    String(v),
  )

  const entries = await scanSystemEntries()
  check('系统扫描包含测试项', entries.some((e) => e.name === TEST))

  await removeTask(t1)
  check('HKCU Run 清理', regQueryVal(TEST) === null)

  // 2) 启动文件夹快捷方式
  const t2 = { ...t1, id: 'smoke-2', name: '__smoke_lnk__', trigger: 'startup-folder' }
  await applyTask(t2)
  const startup = path.join(
    process.env.APPDATA,
    'Microsoft',
    'Windows',
    'Start Menu',
    'Programs',
    'Startup',
  )
  const lnk = path.join(startup, '__smoke_lnk__.lnk')
  check('启动文件夹 .lnk 生成', fs.existsSync(lnk), lnk)
  await removeTask(t2)
  check('启动文件夹 .lnk 清理', !fs.existsSync(lnk))

  // 3) 计划任务（本机策略可能拒绝 onlogon，预期降级）
  const t3 = { ...t1, id: 'smoke-3', name: '__smoke_task__', trigger: 'scheduled', delayed: true, delayMin: 3 }
  const applied = await applyWithFallback(t3)
  if (applied.note) {
    console.log(`NOTE  计划任务被策略拒绝，已降级为 HKCU Run`)
    const dv = regQueryVal('__smoke_task__')
    check('降级后 HKCU Run 已写入', !!dv && dv.includes('--run-task smoke-3'), String(dv))
  } else {
    let q = ''
    try {
      q = execFileSync('schtasks', ['/query', '/tn', 'ShanhaiQiming_smoke-3'], {
        encoding: 'utf8',
      })
    } catch (e) {
      q = String(e.stdout || '')
    }
    check('计划任务创建', q.includes('ShanhaiQiming_smoke-3'), q.split('\n')[0])
  }
  await removeTask(applied)
  check('计划任务/降级项清理', regQueryVal('__smoke_task__') === null)

  console.log(failed === 0 ? '\nALL PASS' : `\n${failed} FAILED`)
  process.exit(failed === 0 ? 0 : 1)
}

main().catch((e) => {
  console.error('ERROR', e)
  process.exit(1)
})
