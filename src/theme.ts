/**
 * 主题定义与切换
 * - dark  玄夜（默认）：深蓝夜色
 * - warm  暖色系：朱炉（深褐底 + 琥珀/朱砂）
 * - light 明亮系：素瓷（浅色清透）
 */
export type ThemeKey = 'dark' | 'warm' | 'light'

export interface ThemeMeta {
  key: ThemeKey
  label: string
  hint: string
  /** 主题预览用的三色（底 / 主色 / 辅色） */
  swatch: [string, string, string]
  /** 窗口底色（Electron BrowserWindow backgroundColor），避免明亮系下闪黑 */
  windowBg: string
}

export const THEMES: ThemeMeta[] = [
  {
    key: 'dark',
    label: '玄夜',
    hint: '深蓝夜色',
    swatch: ['#151c2c', '#5b8cff', '#8b5cf6'],
    windowBg: '#0f1420',
  },
  {
    key: 'warm',
    label: '暖色系',
    hint: '朱炉暖调',
    swatch: ['#28201a', '#e08a3c', '#c2553c'],
    windowBg: '#1d1611',
  },
  {
    key: 'light',
    label: '明亮系',
    hint: '素瓷浅色',
    swatch: ['#ffffff', '#4f6ff0', '#8b5cf6'],
    windowBg: '#f3f6fc',
  },
]

export const DEFAULT_THEME: ThemeKey = 'dark'

const STORAGE_KEY = 'shanhai-qiming.theme'

export function isThemeKey(v: unknown): v is ThemeKey {
  return v === 'dark' || v === 'warm' || v === 'light'
}

/** 读取已保存的主题 */
export function loadTheme(): ThemeKey {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    return isThemeKey(v) ? v : DEFAULT_THEME
  } catch {
    return DEFAULT_THEME
  }
}

export function saveTheme(key: ThemeKey): void {
  try {
    localStorage.setItem(STORAGE_KEY, key)
  } catch {
    /* 忽略存储失败 */
  }
}

/** 把主题应用到 documentElement（CSS 用 [data-theme] 选择器） */
export function applyTheme(key: ThemeKey): void {
  document.documentElement.dataset.theme = key
  const meta = THEMES.find((t) => t.key === key)
  if (meta) {
    // 同步浏览器原生控件（滚动条、表单）的配色
    document.documentElement.style.colorScheme = key === 'light' ? 'light' : 'dark'
  }
}
