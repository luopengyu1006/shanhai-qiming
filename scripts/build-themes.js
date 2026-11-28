// 生成三套主题（玄夜 / 暖色系 / 明亮系）并写入 src/styles.css
// 同时校验：CSS 里用到的每个 var(--x) 都必须在三套主题中都有定义
// 用法：node scripts/build-themes.js
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const FILE = path.join(ROOT, 'src', 'styles.css')

/* --------------------------- 颜色工具 --------------------------- */

function hexToRgb(hex) {
  const h = hex.replace('#', '')
  const full =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ]
}

/** 由十六进制色 + 透明度生成 rgba() */
function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex)
  return `rgba(${r}, ${g}, ${b}, ${a})`
}

/* --------------------------- 主题定义 --------------------------- */

/**
 * 每套主题给出「基色」，alpha 变体由脚本统一派生，
 * 保证三套主题的层次关系一致，不会出现某处漏改。
 */
const THEMES = {
  // 玄夜：原有深蓝夜色
  dark: {
    label: '玄夜',
    base: {
      bg: '#0a0e18',
      'bg-2': '#0d1220',
      sidebar: '#0f1524',
      panel: '#151c2c',
      'panel-2': '#1c2537',
      line: '#232d42',
      'line-soft': '#1b2436',
      text: '#e9eefb',
      'text-2': '#b6c1d8',
      muted: '#7c88a6',
      accent: '#5b8cff',
      'accent-2': '#8b5cf6',
      ok: '#34d399',
      warn: '#fbbf24',
      err: '#f87171',
      radius: '14px',
      'titlebar-1': '#121a2c',
      'titlebar-2': '#0e1421',
      'panel-deep': '#111827',
      'modal-1': '#151d2e',
      'modal-2': '#101724',
      'input-focus-bg': '#0f1726',
      'log-bg': '#0a0e18',
      track: '#29334a',
      'scroll-thumb-hover': '#38455f',
      'line-hover': '#34415f',
      'line-dim': '#39435c',
      'accent-deep': '#4f6ff0',
      'text-3': '#8b97b5',
      placeholder: '#4d5771',
      'muted-dim': '#8b97b5',
      'muted-text': '#9aa6c4',
      'accent-text': '#9db9ff',
      'accent-text-strong': '#cfe0ff',
      'accent-text-strong-2': '#dfe9ff',
      'accent2-text': '#c4a6ff',
      link: '#93c5fd',
      'link-hover': '#bfdbfe',
      'cyan-text': '#7dd3fc',
      'ok-text': '#6ee7b7',
      'ok-text-strong': '#4ade80',
      'ok-deep': '#10b981',
      'ok-deep-2': '#059669',
      'warn-text': '#fcd34d',
      'err-text': '#fca5a5',
      'err-text-soft': '#fecaca',
      'err-deep': '#dc2626',
      'code-text': '#cbd5e1',
      'on-accent': '#ffffff',
      // 选中态菜单项前景色（背景是半透明渐变，亮色主题不能用白字）
      'nav-active-fg': '#ffffff',
    },
    // 派生规则参数
    wash: { hex: '#ffffff', alphas: [0.02, 0.05, 0.06, 0.07, 0.08] },
    shadow: { hex: '#000000', alphas: [0.3, 0.35, 0.4, 0.45, 0.55] },
    overlay: 'rgba(4, 7, 13, 0.72)',
    'modal-foot-bg': 'rgba(8, 12, 20, 0.5)',
    'empty-bg': 'rgba(21, 28, 44, 0.45)',
  },

  // 暖色系：朱炉 —— 深褐底 + 琥珀/朱砂强调
  warm: {
    label: '暖色系',
    base: {
      bg: '#17120e',
      'bg-2': '#1d1611',
      sidebar: '#211913',
      panel: '#28201a',
      'panel-2': '#33281f',
      line: '#43342a',
      'line-soft': '#392c22',
      text: '#f6ece0',
      'text-2': '#dcc6b0',
      muted: '#a98c74',
      accent: '#e08a3c',
      'accent-2': '#c2553c',
      ok: '#4fae7d',
      warn: '#e0a93c',
      err: '#e0574a',
      radius: '14px',
      'titlebar-1': '#2c2019',
      'titlebar-2': '#221a13',
      'panel-deep': '#2b211a',
      'modal-1': '#2e231b',
      'modal-2': '#241b15',
      'input-focus-bg': '#33271f',
      'log-bg': '#1a1410',
      track: '#43342a',
      'scroll-thumb-hover': '#55432f',
      'line-hover': '#574535',
      'line-dim': '#4a3a2d',
      'accent-deep': '#c9762e',
      'text-3': '#a98c74',
      placeholder: '#7d6854',
      'muted-dim': '#a08a72',
      'muted-text': '#c2a68c',
      'accent-text': '#f0b571',
      'accent-text-strong': '#f7d9b0',
      'accent-text-strong-2': '#fbe6cd',
      'accent2-text': '#e8a189',
      link: '#f0b571',
      'link-hover': '#f7d9b0',
      'cyan-text': '#8fd4d8',
      'ok-text': '#8fd9ae',
      'ok-text-strong': '#6ee7a8',
      'ok-deep': '#3f9c6d',
      'ok-deep-2': '#2f7d55',
      'warn-text': '#f5cd7a',
      'err-text': '#f0a49b',
      'err-text-soft': '#f8ccc6',
      'err-deep': '#c0392e',
      'code-text': '#e2d3c2',
      'on-accent': '#fff8f0',
      'nav-active-fg': '#fff8f0',
    },
    wash: { hex: '#ffeedd', alphas: [0.03, 0.05, 0.06, 0.07, 0.09] },
    shadow: { hex: '#1c0e04', alphas: [0.32, 0.36, 0.42, 0.48, 0.58] },
    overlay: 'rgba(24, 14, 8, 0.68)',
    'modal-foot-bg': 'rgba(34, 24, 16, 0.55)',
    'empty-bg': 'rgba(70, 46, 30, 0.35)',
  },

  // 明亮系：素瓷 —— 浅色清透
  light: {
    label: '明亮系',
    base: {
      bg: '#f3f6fc',
      'bg-2': '#eef2fa',
      sidebar: '#ffffff',
      panel: '#ffffff',
      'panel-2': '#f6f8fd',
      line: '#dce3f0',
      'line-soft': '#e9eef7',
      text: '#16202f',
      'text-2': '#475467',
      muted: '#5f6d85',
      accent: '#4f6ff0',
      'accent-2': '#8b5cf6',
      ok: '#047857',
      warn: '#b45309',
      err: '#dc2626',
      radius: '14px',
      'titlebar-1': '#ffffff',
      'titlebar-2': '#f5f8fd',
      'panel-deep': '#fbfcfe',
      'modal-1': '#ffffff',
      'modal-2': '#f8fafe',
      'input-focus-bg': '#ffffff',
      'log-bg': '#f7f9fd',
      track: '#dde3ef',
      'scroll-thumb-hover': '#c3cddf',
      'line-hover': '#b9c6de',
      'line-dim': '#ccd5e6',
      'accent-deep': '#3f5cd8',
      'text-3': '#64748b',
      placeholder: '#6b7889',
      'muted-dim': '#5f6c80',
      'muted-text': '#475467',
      'accent-text': '#3f5cd8',
      'accent-text-strong': '#1e3a8a',
      'accent-text-strong-2': '#1e3a8a',
      'accent2-text': '#6d3fd4',
      link: '#2563eb',
      'link-hover': '#1d4ed8',
      'cyan-text': '#0369a1',
      'ok-text': '#047857',
      'ok-text-strong': '#059669',
      'ok-deep': '#10b981',
      'ok-deep-2': '#059669',
      'warn-text': '#b45309',
      'err-text': '#b91c1c',
      'err-text-soft': '#fee2e2',
      'err-deep': '#b91c1c',
      'code-text': '#334155',
      'on-accent': '#ffffff',
      // 明亮系：选中态是浅蓝底，必须用深色字，否则白字隐形
      'nav-active-fg': '#1e3a8a',
    },
    wash: { hex: '#0f172a', alphas: [0.02, 0.03, 0.04, 0.05, 0.06] },
    shadow: { hex: '#172554', alphas: [0.08, 0.1, 0.12, 0.14, 0.18] },
    overlay: 'rgba(23, 32, 51, 0.42)',
    'modal-foot-bg': 'rgba(247, 249, 253, 0.85)',
    'empty-bg': 'rgba(255, 255, 255, 0.72)',
  },
}

/* --------------------------- 派生 alpha 变体 --------------------------- */

const ACCENT_ALPHAS = [
  [0.07, 'accent-07'],
  [0.08, 'accent-08'],
  [0.12, 'accent-12'],
  [0.14, 'accent-14'],
  [0.15, 'accent-15'],
  [0.2, 'accent-20'],
  [0.22, 'accent-22'],
  [0.24, 'accent-24'],
  [0.28, 'accent-28'],
  [0.3, 'accent-30'],
  [0.35, 'accent-35'],
]
const ACCENT2_ALPHAS = [
  [0.06, 'accent2-06'],
  [0.15, 'accent2-15'],
  [0.32, 'accent2-32'],
]
const CYAN_ALPHAS = [
  [0.13, 'cyan-13'],
  [0.32, 'cyan-32'],
]
const OK_ALPHAS = [
  [0.12, 'ok-12'],
  [0.13, 'ok-13'],
  [0.16, 'ok-16'],
  [0.3, 'ok-30'],
  [0.35, 'ok-35'],
  [0.42, 'ok-42'],
  [0.45, 'ok-45'],
]
const WARN_ALPHAS = [
  [0.08, 'warn-08'],
  [0.1, 'warn-10'],
  [0.13, 'warn-13'],
  [0.22, 'warn-22'],
  [0.3, 'warn-30'],
]
const ERR_ALPHAS = [
  [0.1, 'err-10'],
  [0.12, 'err-12'],
  [0.16, 'err-16'],
  [0.18, 'err-18'],
  [0.3, 'err-30'],
  [0.32, 'err-32'],
  [0.35, 'err-35'],
  [0.5, 'err-50'],
  [0.55, 'err-55'],
  [0.6, 'err-60'],
]
const MUTED_ALPHAS = [
  [0.08, 'muted-08'],
  [0.12, 'muted-12'],
  [0.22, 'muted-22'],
  [0.3, 'muted-30'],
]
const WASH_NAMES = ['wash-02', 'wash-05', 'wash-06', 'wash-07', 'wash-08']
const SHADOW_NAMES = ['shadow-03', 'shadow-035', 'shadow-04', 'shadow-045', 'shadow-055']

function buildVars(theme) {
  const v = { ...theme.base }
  for (const [a, name] of ACCENT_ALPHAS) v[name] = rgba(v.accent, a)
  for (const [a, name] of ACCENT2_ALPHAS) v[name] = rgba(v['accent-2'], a)
  for (const [a, name] of CYAN_ALPHAS) v[name] = rgba('#38bdf8', a)
  for (const [a, name] of OK_ALPHAS) v[name] = rgba(v.ok, a)
  for (const [a, name] of WARN_ALPHAS) v[name] = rgba(v.warn, a)
  for (const [a, name] of ERR_ALPHAS) v[name] = rgba(v.err, a)
  for (const [a, name] of MUTED_ALPHAS) v[name] = rgba(v.muted, a)
  WASH_NAMES.forEach((name, i) => (v[name] = rgba(theme.wash.hex, theme.wash.alphas[i])))
  SHADOW_NAMES.forEach((name, i) => (v[name] = rgba(theme.shadow.hex, theme.shadow.alphas[i])))
  v['ok-glow'] = rgba(v['ok-text-strong'], 0.5)
  v['ok-glow-0'] = rgba(v['ok-text-strong'], 0)
  v.overlay = theme.overlay
  v['modal-foot-bg'] = theme['modal-foot-bg']
  v['empty-bg'] = theme['empty-bg']
  v['brand-shadow'] = 'rgba(226, 59, 43, 0.38)'
  v['shadow-lg'] = rgba(theme.shadow.hex, 0.55)
  return v
}

/* --------------------------- 生成 CSS --------------------------- */

function block(selector, vars, indent = '  ') {
  const lines = Object.entries(vars).map(
    ([k, val]) => `${indent}--${k}: ${val};`,
  )
  return `${selector} {\n${lines.join('\n')}\n}`
}

const themeVars = {}
for (const [key, theme] of Object.entries(THEMES)) themeVars[key] = buildVars(theme)

const css = [
  '/* ================= 主题 =================',
  ' *   玄夜（默认）/ 暖色系 / 明亮系',
  ' *   切换方式：document.documentElement.dataset.theme = warm | light | dark',
  ' *   —— 本文件由 scripts/build-themes.js 生成主题块，请勿手工编辑',
  ' * ============================================ */',
  '',
  block(':root', themeVars.dark),
  '',
  block('[data-theme="warm"]', themeVars.warm),
  '',
  block('[data-theme="light"]', themeVars.light),
].join('\n')

/* --------------------------- 校验 --------------------------- */

let source = fs.readFileSync(FILE, 'utf8')

if (source.includes('__ROOT_PLACEHOLDER__')) {
  // 首次生成：由 extract-vars.js 留下的占位符
  source = source.replace('__ROOT_PLACEHOLDER__', css)
} else {
  // 幂等重生成：替换掉上一次写入的主题块
  const THEME_BLOCK_RE =
    /\/\* ================= 主题 =================[\s\S]*?\[data-theme="light"\]\s*\{[^}]*\}/
  if (!THEME_BLOCK_RE.test(source)) {
    throw new Error(
      'styles.css 中既没有 __ROOT_PLACEHOLDER__，也找不到已有主题块，无法安全重生成',
    )
  }
  source = source.replace(THEME_BLOCK_RE, css)
}

const used = new Set()
for (const m of source.matchAll(/var\(--([a-zA-Z0-9_-]+)\)/g)) used.add(m[1])

let missing = 0
for (const [key, vars] of Object.entries(themeVars)) {
  for (const name of used) {
    if (!(name in vars)) {
      console.error(`✗ 主题 ${key} 缺少变量 --${name}`)
      missing++
    }
  }
}
if (missing > 0) {
  console.error(`\n共缺失 ${missing} 处，未写入文件`)
  process.exit(1)
}

// 检查主题之间变量集合是否一致
const sets = Object.entries(themeVars).map(([k, v]) => [k, new Set(Object.keys(v))])
for (let i = 1; i < sets.length; i++) {
  for (const name of sets[0][1]) {
    if (!sets[i][1].has(name)) {
      console.error(`✗ 主题 ${sets[i][0]} 缺少变量 --${name}`)
      process.exit(1)
    }
  }
}

fs.writeFileSync(FILE, source, 'utf8')
console.log(`✓ 已写入 ${Object.keys(themeVars).length} 套主题，共 ${used.size} 个变量被引用，全部覆盖`)
for (const [k, t] of Object.entries(THEMES)) {
  console.log(`  - ${k} (${t.label})：${Object.keys(themeVars[k]).length} 个变量`)
}
