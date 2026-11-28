// 逐元素测量侧边栏文字与实际渲染背景的对比度，定位「看不清」的元素
// 用法：npx electron scripts/check-sidebar-contrast.js
const { app, BrowserWindow } = require('electron')
const fs = require('fs')
const path = require('path')
const { decodePng } = require('./lib/png.js')

const ROOT = path.join(__dirname, '..')

function luminance(r, g, b) {
  const f = (c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

function contrast(a, b) {
  const l1 = luminance(a[0], a[1], a[2])
  const l2 = luminance(b[0], b[1], b[2])
  const hi = Math.max(l1, l2)
  const lo = Math.min(l1, l2)
  return (hi + 0.05) / (lo + 0.05)
}

function parseColor(str) {
  const s = String(str).trim()
  if (!s) return null
  if (s.startsWith('#')) {
    const h = s.slice(1)
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
    return [
      parseInt(full.slice(0, 2), 16),
      parseInt(full.slice(2, 4), 16),
      parseInt(full.slice(4, 6), 16),
    ]
  }
  const m = s.match(/rgba?\(([^)]+)\)/)
  if (!m) return null
  const p = m[1].split(',').map((x) => parseFloat(x.trim()))
  return [p[0], p[1], p[2]]
}

const TARGETS = [
  { sel: '.brand-title', label: '品牌名', min: 4.5 },
  { sel: '.brand-sub', label: '品牌副标题', min: 4.5 },
  { sel: '.nav-item:not(.active)', label: '菜单项(未选中)', min: 4.5 },
  { sel: '.nav-item.active', label: '菜单项(选中)', min: 4.5 },
  { sel: '.nav-item.active .nav-ico', label: '菜单图标(选中)', min: 3 },
  { sel: '.nav-item:not(.active) .nav-ico', label: '菜单图标(未选中)', min: 3 },
  { sel: '.nav-item em', label: '菜单计数徽章', min: 4.5 },
  { sel: '.stat-num', label: '统计数字', min: 4.5 },
  { sel: '.stat-num.dim', label: '统计数字(暗)', min: 4.5 },
  { sel: '.stat-label', label: '统计标签', min: 4.5 },
  { sel: '.self-title', label: '自启标题', min: 4.5 },
  { sel: '.self-hint', label: '自启说明', min: 4.5 },
  { sel: '.theme-picker-title', label: '配色标题', min: 4.5 },
  { sel: '.theme-item:not(.active)', label: '配色项', min: 4.5 },
  { sel: '.theme-item.active', label: '配色项(选中)', min: 4.5 },
  { sel: '.theme-label', label: '配色文字', min: 4.5 },
  { sel: '.link-btn', label: '导入导出按钮', min: 4.5 },
  // 主内容区
  { sel: '.panel-head h2', label: '主区标题', min: 4.5 },
  { sel: '.panel-head p', label: '主区副标题', min: 4.5 },
  { sel: '.card-name', label: '卡片标题', min: 4.5 },
  { sel: '.card-cmd', label: '卡片命令', min: 4.5 },
  { sel: '.card-args', label: '卡片参数', min: 4.5 },
  { sel: '.tag', label: '触发标签', min: 4.5 },
  { sel: '.status-badge', label: '状态徽标', min: 4.5 },
  { sel: '.status-idle', label: '状态徽标(未运行)', min: 4.5 },
  { sel: '.status-off', label: '状态徽标(已停用)', min: 4.5 },
  { sel: '.field-label', label: '表单标签', min: 4.5 },
  { sel: '.field-hint', label: '表单提示', min: 4.5 },
  { sel: '.preview-cmd', label: '预检命令', min: 4.5 },
  { sel: '.empty h3', label: '空态标题', min: 4.5 },
  { sel: '.empty p', label: '空态说明', min: 4.5 },
]

const THEMES = ['dark', 'warm', 'light']
const LABEL = { dark: '玄夜', warm: '暖色系', light: '明亮系' }

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1180,
    height: 760,
    show: false,
    frame: false,
    backgroundColor: '#0f1420',
    webPreferences: { backgroundThrottling: false },
  })

  await win.loadFile(path.join(ROOT, 'dist', 'index.html'))
  await new Promise((r) => setTimeout(r, 1800))

  let bad = 0

  for (const theme of THEMES) {
    await win.webContents.executeJavaScript(
      `document.documentElement.dataset.theme = ${JSON.stringify(theme)}`,
    )
    await new Promise((r) => setTimeout(r, 600))

    const img = await win.webContents.capturePage()
    const dec = decodePng(img.toPNG())

    // 收集元素几何信息与前景色
    const infos = await win.webContents.executeJavaScript(`
      (() => {
        const out = []
        const list = ${JSON.stringify(TARGETS.map((t) => t.sel))}
        for (const sel of list) {
          const el = document.querySelector(sel)
          if (!el) { out.push({ sel, missing: true }); continue }
          const r = el.getBoundingClientRect()
          const cs = getComputedStyle(el)
          out.push({
            sel,
            missing: false,
            x: r.x, y: r.y, w: r.width, h: r.height,
            color: cs.color,
            fontSize: parseFloat(cs.fontSize),
            fontWeight: cs.fontWeight,
          })
        }
        return out
      })()
    `)

    console.log(`\n=== ${LABEL[theme]} (${theme}) ===`)
    for (const t of TARGETS) {
      const info = infos.find((i) => i.sel === t.sel)
      if (!info || info.missing) {
        console.log(`  ?  ${t.label} (${t.sel}) —— 元素不存在`)
        continue
      }
      if (info.w < 2 || info.h < 2) {
        console.log(`  ?  ${t.label} —— 尺寸过小，跳过`)
        continue
      }

      // 背景采样：取元素左上角内侧 2px（避开文字与边框）
      const sx = Math.round((info.x + 1) * (dec.width / 1180))
      const sy = Math.round((info.y + 1) * (dec.height / 760))
      const i = (sy * dec.width + sx) * dec.channels
      const bg = [dec.data[i], dec.data[i + 1], dec.data[i + 2]]
      const fg = parseColor(info.color)

      if (!fg) {
        console.log(`  ?  ${t.label} —— 无法解析前景色 ${info.color}`)
        continue
      }

      const c = contrast(fg, bg)
      const large = info.fontSize >= 18 || (info.fontSize >= 14 && Number(info.fontWeight) >= 700)
      const need = large ? 3 : t.min
      const ok = c >= need
      if (!ok) bad++
      console.log(
        `  ${ok ? 'PASS' : 'FAIL'}  ${t.label.padEnd(14)} ${c.toFixed(2)}:1 (需≥${need})  ` +
          `fg=${info.color} bg=rgb(${bg.join(',')}) ${info.fontSize}px`,
      )
    }
  }

  await win.destroy()
  console.log(bad === 0 ? '\n全部达标' : `\n${bad} 项不达标`)
  app.exit(bad === 0 ? 0 : 1)
})
