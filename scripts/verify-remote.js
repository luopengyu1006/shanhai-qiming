// 核验远程仓库内容（避免 cmd 管道编码问题）
const { execFileSync } = require('child_process')

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 })
}

const files = git(['ls-tree', '-r', '--name-only', 'origin/main'])
  .split(/\r?\n/)
  .filter(Boolean)

console.log(`远程文件数: ${files.length}`)

const readme = git(['show', 'origin/main:README.md'])
const license = git(['show', 'origin/main:LICENSE'])
const pkg = git(['show', 'origin/main:package.json'])
const contrib = git(['show', 'origin/main:CONTRIBUTING.md'])
const gi = git(['show', 'origin/main:.gitignore'])

const checks = [
  ['README 含 Releases 下载引导', readme.includes('Releases')],
  ['README 含 MIT 徽章', readme.includes('shields.io')],
  ['README 含贡献章节', readme.includes('贡献')],
  ['README 含致谢章节', readme.includes('致谢')],
  ['LICENSE 为 MIT', license.startsWith('MIT License')],
  ['LICENSE 含作者', license.includes('luopengyu1006')],
  ['package.json license=MIT', /"license":\s*"MIT"/.test(pkg)],
  ['package.json 含 predist 钩子', pkg.includes('predist')],
  ['CONTRIBUTING 存在且非空', contrib.length > 500],
  ['.gitignore 排除 node_modules', gi.includes('node_modules/')],
  ['.gitignore 排除 release/', gi.includes('release/')],
  ['无 node_modules 被跟踪', !files.some((f) => f.startsWith('node_modules/'))],
  ['无 release 产物被跟踪', !files.some((f) => f.startsWith('release/'))],
  ['无 dist 产物被跟踪', !files.some((f) => f.startsWith('dist/'))],
  ['含 electron 源码', files.includes('electron/main.ts')],
  ['含 src 源码', files.includes('src/App.tsx')],
  ['含图标 SVG 源文件', files.includes('build/icon-source.svg')],
  ['含验证脚本', files.includes('scripts/smoke.js')],
]

let bad = 0
for (const [name, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`)
  if (!ok) bad++
}

// 敏感信息扫描（git grep 无匹配时退出码为 1，属正常）
let scan = ''
try {
  scan = execFileSync(
    'git',
    ['grep', '-In', '-E', '69551|bonc\\.com|password|secret|api[_-]?key', 'origin/main'],
    { encoding: 'utf8' },
  )
} catch (e) {
  scan = e.stdout || ''
}
console.log('\n=== 敏感信息扫描 ===')
if (scan.trim()) {
  console.log(scan.trim())
  bad++
} else {
  console.log('PASS  未发现个人路径 / 密钥残留')
}

console.log(bad === 0 ? '\n全部通过' : `\n${bad} 项失败`)
process.exit(bad === 0 ? 0 : 1)
