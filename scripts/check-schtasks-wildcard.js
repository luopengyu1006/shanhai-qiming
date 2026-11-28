// 验证：schtasks /query /tn 是否支持通配符（决定能否用按名查询替代全量查询）
const { execFile, execFileSync } = require('child_process')

function q(args) {
  return new Promise((resolve) => {
    const t0 = Date.now()
    execFile('schtasks', args, { encoding: 'buffer' }, (err, stdout) => {
      resolve({
        code: err ? err.code : 0,
        ms: Date.now() - t0,
        stdout: stdout ? stdout.toString('utf8') : '',
        stderr: err ? String(err.stderr || '') : '',
      })
    })
  })
}

async function main() {
  // 先看看系统里有哪些任务名，取一个前缀做通配测试
  const all = await q(['/query', '/fo', 'csv'])
  const names = all.stdout
    .split(/\r?\n/)
    .slice(1)
    .map((l) => l.split(',')[0])
    .filter(Boolean)
  console.log(`系统任务总数: ${names.length}`)
  console.log('前 10 个任务名:')
  names.slice(0, 10).forEach((n) => console.log('  ', n))

  // 取一个共同前缀
  const prefix = names
    .filter((n) => /^[A-Za-z]/.test(n))
    .map((n) => n.slice(0, 3))
    .find((p) => names.filter((n) => n.startsWith(p)).length >= 2)

  console.log('\n=== 测试1：通配符 /tn <前缀>* ===')
  if (prefix) {
    const r = await q(['/query', '/tn', `${prefix}*`, '/fo', 'csv'])
    const hit = r.stdout.split(/\r?\n/).filter((l) => l.includes(prefix))
    console.log(`  模式 ${prefix}*  exit=${r.code}  耗时=${r.ms}ms  命中 ${hit.length} 行`)
    console.log(`  预期命中 ${names.filter((n) => n.startsWith(prefix)).length} 个`)
    console.log('  结论:', hit.length > 0 ? '✓ 通配符有效' : '✗ 通配符无效')
  } else {
    console.log('  找不到合适前缀，跳过')
  }

  console.log('\n=== 测试2：精确名查询（对照）===')
  if (names.length) {
    const r = await q(['/query', '/tn', names[0], '/fo', 'csv'])
    console.log(`  ${names[0]}  exit=${r.code}  耗时=${r.ms}ms  命中=${r.stdout.includes(names[0]) ? '是' : '否'}`)
  }

  console.log('\n=== 测试3：不存在的名字 ===')
  const r = await q(['/query', '/tn', '__绝对不存在的名字__', '/fo', 'csv'])
  console.log(`  exit=${r.code}  耗时=${r.ms}ms  stdout长度=${r.stdout.length}`)

  console.log('\n=== 测试4：全量查询耗时（对照）===')
  const r4 = await q(['/query', '/fo', 'csv', '/v'])
  console.log(`  exit=${r4.code}  耗时=${r4.ms}ms  输出 ${(r4.stdout.length / 1024).toFixed(0)}KB`)
}

main()
