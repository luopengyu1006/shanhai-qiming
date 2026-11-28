// 收尾检查：确认冒烟测试未在系统中残留任何条目
const { execFileSync } = require('child_process')
const path = require('path')
const fs = require('fs')

function regList() {
  try {
    return execFileSync(
      'reg',
      ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'],
      { encoding: 'utf8' },
    )
  } catch {
    return ''
  }
}

const startup = path.join(
  process.env.APPDATA,
  'Microsoft',
  'Windows',
  'Start Menu',
  'Programs',
  'Startup',
)
const files = fs.existsSync(startup) ? fs.readdirSync(startup) : []

let bad = 0
const reg = regList()
if (/smoke/i.test(reg)) {
  console.log('FAIL 注册表残留 smoke 条目:\n' + reg)
  bad++
} else {
  console.log('PASS 注册表无 smoke 残留')
}

const leftovers = files.filter((f) => /smoke/i.test(f))
if (leftovers.length) {
  console.log('FAIL 启动文件夹残留:', leftovers)
  bad++
} else {
  console.log('PASS 启动文件夹无 smoke 残留 (当前内容:', files.join(', ') || '空', ')')
}

let taskOut = ''
try {
  taskOut = execFileSync('schtasks', ['/query', '/fo', 'csv', '/nh'], { encoding: 'utf8' })
} catch {}
if (/smoke/i.test(taskOut)) {
  console.log('FAIL 计划任务残留 smoke 条目')
  bad++
} else {
  console.log('PASS 计划任务无 smoke 残留')
}

console.log(bad === 0 ? '\nCLEAN' : `\n${bad} 项残留`)
process.exit(bad === 0 ? 0 : 1)
