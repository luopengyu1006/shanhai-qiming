// 验证三套主题：实际渲染截图 + 颜色是否生效 + 文字对比度是否达标
// 用法：npx electron scripts/verify-themes.js
const { app, BrowserWindow } = require('electron')
const fs = require('fs')
const path = require('path')
const { decodePng } = require('./lib/png.js')

const ROOT = path.join(__dirname, '..')
const OUT = path.join(ROOT, 'build', 'theme-preview')

/** 相对亮度（WCAG） */
function luminance(r, g, b) {
  const f = (c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

function contrast(r1, g1, b1, r2, g2, b2) {
  const l1 = luminance(r1, g1, b1)
  const l2 = luminance(r2, g2, b2)
  const hi = Math.max(l1, l2)
  const lo = Math.min(l1, l2)
  return (hi + 0.05) / (lo + 0.05)
}

function hexToRgb(hex) {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ]
}

/** 把 rgb()/rgba()/#hex 字符串解析成 [r,g,b] */
function parseColor(str) {
  const s = String(str).trim()
  if (!s) return null
  if (s.startsWith('#')) return hexToRgb(s)
  const m = s.match(/rgba?\(([^)]+)\)/)
  if (!m) return null
  const p = m[1].split(',').map((x) => parseFloat(x.trim()))
  return [p[0], p[1], p[2]]
}

function near(a, b, tol = 6) {
  if (!a || !b) return false
  return (
    Math.abs(a[0] - b[0]) <= tol &&
    Math.abs(a[1] - b[1]) <= tol &&
    Math.abs(a[2] - b[2]) <= tol
  )
}

const THEMES = [
  {
    key: 'dark',
    label: '玄夜',
    bg: '#0a0e18',
    text: '#e9eefb',
    muted: '#7c88a6',
    panel: '#151c2c',
    sidebar: '#0f1524',
    accent: '#5b8cff',
  },
  {
    key: 'warm',
    label: '暖色系',
    bg: '#17120e',
    text: '#f6ece0',
    muted: '#a98c74',
    panel: '#28201a',
    sidebar: '#211913',
    accent: '#e08a3c',
  },
  {
    key: 'light',
    label: '明亮系',
    bg: '#f3f6fc',
    text: '#16202f',
    muted: '#5f6d85',
    panel: '#ffffff',
    sidebar: '#ffffff',
    accent: '#4f6ff0',
  },
]

let failed = 0
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' :: ' + extra : ''}`)
  if (!ok) failed++
}

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true })

  const win = new BrowserWindow({
    width: 1180,
    height: 760,
    show: false,
    frame: false,
    backgroundColor: '#0f1420',
    webPreferences: { backgroundThrottling: false },
  })

  const indexHtml = path.join(ROOT, 'dist', 'index.html')
  await win.loadFile(indexHtml)
  await new Promise((r) => setTimeout(r, 1800))

  for (const t of THEMES) {
    await win.webContents.executeJavaScript(
      `document.documentElement.dataset.theme = ${JSON.stringify(t.key)}`,
    )
    await new Promise((r) => setTimeout(r, 700))

    const img = await win.webContents.capturePage()
    const png = img.toPNG()
    const file = path.join(OUT, `${t.key}.png`)
    fs.writeFileSync(file, png)

    const decoded = decodePng(png)

    // 1) 关键元素的「计算样式」是否真的换成了目标主题色
    //    （比像素采样可靠：直接反映 CSS 变量解析结果）
    const computed = await win.webContents.executeJavaScript(`
      (() => {
        const cs = (sel, prop) => {
          const el = document.querySelector(sel)
          return el ? getComputedStyle(el)[prop] : ''
        }
        return {
          bodyBg: getComputedStyle(document.body).backgroundColor,
          bodyColor: getComputedStyle(document.body).color,
          sidebarBg: cs('.sidebar', 'backgroundColor'),
          cardBg: cs('.card', 'backgroundImage'),
          varBg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(),
          varText: getComputedStyle(document.documentElement).getPropertyValue('--text').trim(),
          varAccent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
          varMuted: getComputedStyle(document.documentElement).getPropertyValue('--muted').trim(),
          varPanel: getComputedStyle(document.documentElement).getPropertyValue('--panel').trim(),
        }
      })()
    `)

    check(
      `[${t.label}] --bg 变量已切换`,
      near(parseColor(computed.varBg), hexToRgb(t.bg), 2),
      `变量=${computed.varBg}`,
    )
    check(
      `[${t.label}] --text 变量已切换`,
      near(parseColor(computed.varText), hexToRgb(t.text), 2),
      `变量=${computed.varText}`,
    )
    check(
      `[${t.label}] --accent 变量已切换`,
      near(parseColor(computed.varAccent), hexToRgb(t.accent), 2),
      `变量=${computed.varAccent}`,
    )
    check(
      `[${t.label}] 页面实际背景色已生效`,
      near(parseColor(computed.bodyBg), hexToRgb(t.bg), 2),
      `期望 ${t.bg}，实际 ${computed.bodyBg}`,
    )
    check(
      `[${t.label}] 侧边栏背景色已生效`,
      near(parseColor(computed.sidebarBg), hexToRgb(t.sidebar), 2),
      `期望 ${t.sidebar}，实际 ${computed.sidebarBg}`,
    )
    check(
      `[${t.label}] 截图尺寸正常`,
      decoded.width > 600 && decoded.height > 400,
      `${decoded.width}x${decoded.height}`,
    )

    // 3) 文字对比度（WCAG AA：正文 ≥ 4.5，大字/次要文字 ≥ 3）
    const cText = contrast(...hexToRgb(t.text), ...hexToRgb(t.bg))
    const cMuted = contrast(...hexToRgb(t.muted), ...hexToRgb(t.bg))
    const cTextPanel = contrast(...hexToRgb(t.text), ...hexToRgb(t.panel))
    check(
      `[${t.label}] 正文对比度 ≥ 4.5`,
      cText >= 4.5,
      `对比度 ${cText.toFixed(2)}:1`,
    )
    check(
      `[${t.label}] 次要文字对比度 ≥ 3`,
      cMuted >= 3,
      `对比度 ${cMuted.toFixed(2)}:1`,
    )
    check(
      `[${t.label}] 卡片内文字对比度 ≥ 4.5`,
      cTextPanel >= 4.5,
      `对比度 ${cTextPanel.toFixed(2)}:1`,
    )

    console.log(`      截图: ${path.relative(ROOT, file)}`)
  }

  await win.destroy()
  console.log(failed === 0 ? '\n全部通过' : `\n${failed} 项失败`)
  app.exit(failed === 0 ? 0 : 1)
})
