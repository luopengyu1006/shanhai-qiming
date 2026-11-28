// 验证：注册表 / 计划任务中的中文不再乱码
// 做法：真写一个含中文的 HKCU Run 项 → 扫描 → 检查是否出现乱码字符
// 用法：node scripts/verify-reg-encoding.js
const path = require('path')
const { execFileSync } = require('child_process')
const {
  scanSystemEntries,
  removeTask,
} = require('../dist-electron/autostart.js')

const RUN_KEY = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run'
const TEST_NAME = '__编码验证测试__'
const TEST_VALUE = 'D:\\测试目录\\中文程序.exe --参数'

let failed = 0
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' :: ' + extra : ''}`)
  if (!ok) failed++
}

/** 是否含有乱码（UTF-8 误解码 GBK 的典型特征） */
function hasMojibake(s) {
  // 替换字符
  if (s.includes('\uFFFD')) return true
  // UTF-8 解码 GBK 会出现这些典型字符
  return /[锟斤拷閿馃]|Ã|Â|ä¸|å[\x80-\xbf]/.test(s)
}

function regAdd(name, value) {
  execFileSync('reg', ['add', `HKCU\\${RUN_KEY}`, '/v', name, '/t', 'REG_SZ', '/d', value, '/f'], {
    encoding: 'utf8',
  })
}

function regDelete(name) {
  try {
    execFileSync('reg', ['delete', `HKCU\\${RUN_KEY}`, '/v', name, '/f'], {
      encoding: 'utf8',
    })
  } catch {
    /* 已不存在 */
  }
}

async function main() {
  console.log('=== 注册表中文编码验证 ===\n')

  // 1) 写入含中文的测试项
  regAdd(TEST_NAME, TEST_VALUE)
  console.log(`已写入测试项：${TEST_NAME} = ${TEST_VALUE}\n`)

  try {
    // 2) 扫描系统启动项（fresh=true 绕过注册表缓存，确保看到刚写入的项）
    const entries = await scanSystemEntries(true)
    const hkcu = entries.filter((e) => e.origin === 'hkcu')
    const hit = hkcu.find((e) => e.name === TEST_NAME)

    check('扫描到刚写入的中文项', !!hit, hit ? `找到 ${hit.name}` : '未找到')

    if (hit) {
      console.log(`  名称: ${JSON.stringify(hit.name)}`)
      console.log(`  命令: ${JSON.stringify(hit.command)}`)

      check('名称无乱码', !hasMojibake(hit.name))
      check('命令无乱码', !hasMojibake(hit.command))
      check(
        '中文路径正确还原',
        hit.command.includes('测试目录') && hit.command.includes('中文程序.exe'),
        hit.command,
      )
      check('参数正确还原', hit.command.includes('--参数'), hit.command)
    }

    // 3) 全量检查：所有扫描到的项都不能有乱码
    const allBad = entries.filter(
      (e) => hasMojibake(e.name) || hasMojibake(e.command),
    )
    check(
      '所有系统启动项均无乱码',
      allBad.length === 0,
      allBad.length === 0
        ? `共检查 ${entries.length} 项`
        : `乱码项: ${allBad.map((e) => e.name).join(', ')}`,
    )
  } finally {
    // 4) 清理
    regDelete(TEST_NAME)
    const still = await scanSystemEntries(true)
    check('测试项已清理', !still.some((e) => e.name === TEST_NAME))
  }

  console.log(failed === 0 ? '\n全部通过' : `\n${failed} 项失败`)
  process.exit(failed === 0 ? 0 : 1)
}

main().catch((e) => {
  console.error('验证异常：', e)
  process.exit(1)
})
