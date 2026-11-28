// 用 Electron 自带 Chromium 把 SVG 栅格化成指定尺寸的 PNG
// 用法：npx electron scripts/render-icons.js
// 产出：
//   build/icon.png       1024×1024 —— 打包用（electron-builder 自动转 ico）
//   build/tray.png       128×128  —— 托盘图标源
//   electron/tray-icon.ts           —— 内嵌托盘图标 data URL
const { app, BrowserWindow, nativeImage } = require('electron')
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const BUILD = path.join(ROOT, 'build')
const ASSETS = path.join(ROOT, 'src', 'assets')

/**
 * 在页面里用 canvas 精确绘制到目标尺寸再导出。
 * （capturePage 会返回整页尺寸且受设备像素比影响，不能保证 1:1）
 */
const PAGE = `
<!doctype html><meta charset="utf-8">
<body style="margin:0;background:transparent">
<script>
  window.renderSvg = (svgText, size) => new Promise((resolve, reject) => {
    const blob = new Blob([svgText], { type: 'image/svg+xml' })
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = size
      c.height = size
      const ctx = c.getContext('2d')
      ctx.clearRect(0, 0, size, size)
      ctx.drawImage(img, 0, 0, size, size)
      URL.revokeObjectURL(url)
      resolve(c.toDataURL('image/png'))
    }
    img.onerror = () => reject(new Error('SVG 加载失败'))
    img.src = url
  })
</script>
</body>`

async function renderAll(items) {
  const win = new BrowserWindow({
    width: 800,
    height: 600,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    webPreferences: { backgroundThrottling: false },
  })

  const htmlFile = path.join(BUILD, '_render.html')
  fs.writeFileSync(htmlFile, PAGE, 'utf8')
  await win.loadFile(htmlFile)
  await new Promise((r) => setTimeout(r, 800))

  const results = []
  for (const it of items) {
    const svg = fs.readFileSync(it.svg, 'utf8')
    const dataUrl = await win.webContents.executeJavaScript(
      `window.renderSvg(${JSON.stringify(svg)}, ${it.size})`,
    )
    const png = Buffer.from(dataUrl.split(',')[1], 'base64')
    fs.writeFileSync(it.out, png)
    console.log('OK', path.relative(ROOT, it.out), `${it.size}x${it.size}`, png.length, 'bytes')
    results.push(png)
  }

  await win.destroy()
  fs.rmSync(htmlFile, { force: true })
  return results
}

app.whenReady().then(async () => {
  try {
    const [, trayPng] = await renderAll([
      {
        svg: path.join(BUILD, 'icon-source.svg'),
        out: path.join(BUILD, 'icon.png'),
        size: 1024,
      },
      {
        svg: path.join(BUILD, 'tray-source.svg'),
        out: path.join(BUILD, 'tray.png'),
        size: 128,
      },
    ])

    // 同步一份到渲染层资源目录（界面侧边栏显示用）
    fs.mkdirSync(ASSETS, { recursive: true })
    fs.copyFileSync(path.join(BUILD, 'icon.png'), path.join(ASSETS, 'logo.png'))
    console.log('OK', path.relative(ROOT, path.join(ASSETS, 'logo.png')))

    // 界面里 logo 只显示 40px，再生成一份 96px 的小图给界面用
    // （1024px 的 PNG 有 650KB，界面用纯属浪费内存）
    const uiSize = 96
    const resized = nativeImage
      .createFromPath(path.join(BUILD, 'icon.png'))
      .resize({ width: uiSize, height: uiSize, quality: 'best' })
    fs.writeFileSync(path.join(ASSETS, 'logo-ui.png'), resized.toPNG())
    console.log('OK', path.relative(ROOT, path.join(ASSETS, 'logo-ui.png')))
    const out = `// 该文件由 scripts/render-icons.js 生成，请勿手工编辑
export const TRAY_ICON_DATA_URL =
  'data:image/png;base64,${trayPng.toString('base64')}'
`
    const target = path.join(ROOT, 'electron', 'tray-icon.ts')
    fs.writeFileSync(target, out, 'utf8')
    console.log('OK', path.relative(ROOT, target))
    app.exit(0)
  } catch (e) {
    console.error('渲染失败：', e)
    app.exit(1)
  }
})
