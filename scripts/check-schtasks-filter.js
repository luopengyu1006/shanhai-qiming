// 验证：schtasks 按名通配查询 + chcp 探测代码页的速度
const { execFile, execFileSync } = require('child_process')

function q(args) {
  return new Promise((resolve) => {
    execFile('schtasks', args, { encoding: 'buffer' }, (err, stdout) => {
      resolve({ code: err ? err.code : 0, stdout: stdout ? stdout.toString('utf8') : '' })
    })
  })
}

function timeit(label, fn) {
  const t0 = Date.now()
  return fn().then((r) => {
    console.log(`${String(Date.now() - t0).padStart(6)} ms  ${label}`)
    return r
  })
}

async function main() {
  const TN = 'ShanhaiQiming_BenchTest'

  console.log('=== 1) 建一个真实任务 ===')
  try {
    execFileSync(
      'schtasks',
      [
        '/create',
        '/tn',
        TN,
        '/tr',
        'cmd /c echo hi',
        '/sc',
        'onlogon',
        '/f',
      ],
      { encoding: 'utf8' },
    )
    console.log('  已创建:', TN)
  } catch (e) {
    console.log('  创建失败:', String(e.stderr || e.message).slice(0, 200))
  }

  console.log('\n=== 2) 通配查询 /tn ShanhaiQiming_* ===')
  const r = await timeit('通配查询', () => q(['/query', '/tn', 'ShanhaiQiming_*', '/fo', 'csv', '/v']))
  console.log('  exit:', r.code)
  const firstLine = r.stdout.split(/\r?\n/).find((l) => l.includes('ShanhaiQiming'))
  console.log('  命中行:', firstLine ? firstLine.slice(0, 160) : '(无)')

  console.log('\n=== 3) 精确查询 /tn <全名> ===')
  const r2 = await timeit('精确查询', () => q(['/query', '/tn', TN, '/fo', 'csv', '/v']))
  console.log('  exit:', r2.code)
  console.log('  命中:', r2.stdout.includes(TN) ? '是' : '否')

  console.log('\n=== 4) 全量查询（对照）===')
  const r3 = await timeit('全量查询 /query /fo csv /v', () =>
    q(['/query', '/fo', 'csv', '/v']),
  )
  console.log('  输出大小:', (r3.stdout.length / 1024 / 1024).toFixed(2), 'MB')

  console.log('\n=== 5) chcp 探测代码页（替代 PowerShell）===')
  const r4 = await timeit('chcp', () =>
    Promise.resolve(
      execFileSync('chcp', { encoding: 'buffer' }).toString('latin1'),
    ),
  )
  console.log('  原始输出:', JSON.stringify(r4))
  const cp = r4.match(/(\d{3,5})/)
  console.log('  解析出代码页:', cp ? cp[1] : '(失败)')

  const r5 = await timeit('chcp 第二次（缓存后应为 0）', () =>
    Promise.resolve(
      execFileSync('chcp', { encoding: 'buffer' }).toString('latin1'),
    ),
  )

  console.log('\n=== 6) PowerShell 探测（对照）===')
  const r6 = await timeit(
    'PowerShell [Text.Encoding]::Default.CodePage',
    () =>
      Promise.resolve(
        execFileSync(
          'powershell',
          ['-NoProfile', '-NonInteractive', '-Command', '[Text.Encoding]::Default.CodePage'],
          { encoding: 'utf8' },
        ),
      ),
  )
  console.log('  输出:', r6.trim())

  // 清理
  try {
    execFileSync('schtasks', ['/delete', '/tn', TN, '/f'], { encoding: 'utf8' })
    console.log('\n已清理测试任务')
  } catch {
    console.log('\n清理失败（任务可能已被拒绝创建）')
  }
}

main()
