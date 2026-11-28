// 提取 styles.css 中所有颜色字面量及其出现次数（用于换肤改造时建立映射表）
const fs = require('fs')
const path = require('path')

const file = path.join(__dirname, '..', 'src', 'styles.css')
const css = fs.readFileSync(file, 'utf8')

// 排除三套主题块本身（那里的色值是主题定义，不是硬编码残留）
const body = css
  .replace(/:root\s*\{[^}]*\}/, '')
  .replace(/\[data-theme="[a-z]+"\]\s*\{[^}]*\}/g, '')

const re = /rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}\b/g
const counts = new Map()
for (const m of body.match(re) || []) {
  counts.set(m, (counts.get(m) || 0) + 1)
}

const sorted = [...counts.entries()].sort(
  (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
)

console.log(`共 ${sorted.length} 种颜色字面量：\n`)
for (const [c, n] of sorted) {
  console.log(`${String(n).padStart(3)}  ${c}`)
}
