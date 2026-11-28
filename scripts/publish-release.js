// 把 release-new 中的打包产物归位到 release/（处理被占用的情况）
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const SRC = path.join(ROOT, 'release-new')
const DST = path.join(ROOT, 'release')

const files = fs
  .readdirSync(SRC)
  .filter((f) => f.endsWith('.exe') || f.endsWith('.blockmap'))
if (files.length === 0) {
  console.log('release-new 中没有可归位的产物')
  process.exit(1)
}

fs.mkdirSync(DST, { recursive: true })

let ok = 0
let fail = 0
for (const f of files) {
  const src = path.join(SRC, f)
  const dst = path.join(DST, f)
  try {
    // 先删除目标（若被占用会抛错），再复制
    if (fs.existsSync(dst)) {
      try {
        fs.rmSync(dst, { force: true })
      } catch (e) {
        console.log(`SKIP  ${f}  目标被占用：${e.code}`)
        fail++
        continue
      }
    }
    fs.copyFileSync(src, dst)
    const mb = (fs.statSync(dst).size / 1024 / 1024).toFixed(1)
    console.log(`OK    ${f}  ${mb} MB`)
    ok++
  } catch (e) {
    console.log(`FAIL  ${f}  ${e.code || ''} ${e.message}`)
    fail++
  }
}

console.log(`\n归位完成：成功 ${ok}，失败 ${fail}`)
console.log('\nrelease/ 目录：')
for (const f of fs.readdirSync(DST)) {
  const st = fs.statSync(path.join(DST, f))
  if (st.isDirectory()) continue
  console.log(`  ${f}  ${(st.size / 1024 / 1024).toFixed(1)} MB`)
}
process.exit(fail > 0 ? 1 : 0)
