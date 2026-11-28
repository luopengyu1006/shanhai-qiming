// 确保打包所需的图标存在
// 用法：node scripts/ensure-icons.js
//
// 背景：build/icon.png 是 electron-builder 的 win.icon 依赖，必须存在。
// 但它由 SVG + 系统字体渲染而来 —— 在没装中文字体的机器上，
// 「启」字会渲染成空白，把图标覆盖成坏图。
//
// 策略：
//   1) build/icon.png 已存在 → 直接用，不重新渲染（仓库里已提交渲染好的成品）
//   2) 不存在 → 渲染生成（此时用户环境应有中文字体，否则会得到空白字形）
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const ROOT = path.join(__dirname, '..')
const ICON = path.join(ROOT, 'build', 'icon.png')
const TRAY = path.join(ROOT, 'build', 'tray.png')
const UI_LOGO = path.join(ROOT, 'src', 'assets', 'logo-ui.png')

const need = [ICON, TRAY, UI_LOGO].filter((f) => !fs.existsSync(f))

if (need.length === 0) {
  console.log('图标已就绪，跳过渲染')
  process.exit(0)
}

console.log(`缺少 ${need.length} 个图标文件，开始渲染...`)
try {
  execFileSync(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['electron', 'scripts/render-icons.js'],
    { cwd: ROOT, stdio: 'inherit' },
  )
} catch (e) {
  console.error('图标渲染失败：', e.message)
  process.exit(1)
}

// 渲染后校验：字形必须有实际像素，否则说明系统缺中文字体
try {
  const { decodePng } = require('./lib/png.js')
  const img = decodePng(fs.readFileSync(ICON))
  const cx = Math.floor(img.width / 2)
  const cy = Math.floor(img.height / 2)
  // 采样中心 200x200 区域，统计与背景不同的像素
  let ink = 0
  for (let y = cy - 100; y < cy + 100; y++) {
    for (let x = cx - 100; x < cx + 100; x++) {
      const i = (y * img.width + x) * img.channels
      // 宣纸白笔画（高亮度）
      if (img.data[i] > 200 && img.data[i + 1] > 200 && img.data[i + 2] > 200) ink++
    }
  }
  if (ink < 500) {
    console.error(
      `✗ 渲染出的图标几乎没有字形（白色像素 ${ink}）—— ` +
        `当前系统可能缺少中文字体（需 Source Han Serif SC / 宋体 等）。` +
        `请安装中文字体后重试，或手动从 Releases 下载预编译图标。`,
    )
    process.exit(1)
  }
  console.log(`✓ 图标渲染正常（字形像素 ${ink}）`)
} catch (e) {
  console.warn('（未做像素校验：' + e.message + '）')
}
