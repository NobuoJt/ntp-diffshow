// テーマ定義の唯一の正。CSS は :root[data-theme][data-color-mode] で切り替える。
export const UI_THEMES = ['original', 'material', 'digital', 'smarthr'] as const

export type UiTheme = (typeof UI_THEMES)[number]

export const COLOR_MODES = ['auto', 'light', 'dark'] as const

export type ColorMode = (typeof COLOR_MODES)[number]

export type ResolvedColorMode = 'light' | 'dark'

export interface UiThemeMeta {
  label: string
  description: string
  themeColor: Record<ResolvedColorMode, string>
}

export const UI_THEME_META: Record<UiTheme, UiThemeMeta> = {
  original: {
    label: 'オリジナル',
    description: '現行の NTP Diff Show 配色',
    themeColor: { light: '#ffffff', dark: '#242424' },
  },
  material: {
    label: 'マテリアルデザイン',
    description: 'Material Design 3 の紫と面の階層',
    themeColor: { light: '#fef7ff', dark: '#141218' },
  },
  digital: {
    label: 'デジタル庁',
    description: 'デジタル庁デザインシステムの青とフラットな面',
    themeColor: { light: '#ffffff', dark: '#1a1a1a' },
  },
  smarthr: {
    label: 'smartHR',
    description: 'SmartHR の青と温かいストーン背景',
    themeColor: { light: '#f8f7f6', dark: '#1c1c1c' },
  },
}

export const COLOR_MODE_LABELS: Record<ColorMode, string> = {
  auto: '自動（OS 設定に合わせる）',
  light: 'ライト',
  dark: 'ダーク',
}

export const THEME_STORAGE_KEY = 'ntp-diffshow.theme'
export const COLOR_MODE_STORAGE_KEY = 'ntp-diffshow.color-mode'

export interface ThemeSettings {
  theme: UiTheme
  colorMode: ColorMode
}

export function normalizeUiTheme(value: unknown): UiTheme {
  return typeof value === 'string' && (UI_THEMES as readonly string[]).includes(value)
    ? (value as UiTheme)
    : 'original'
}

export function normalizeColorMode(value: unknown): ColorMode {
  return typeof value === 'string' && (COLOR_MODES as readonly string[]).includes(value)
    ? (value as ColorMode)
    : 'auto'
}

function systemPrefersDark(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-color-scheme: dark)').matches
}

export function resolveColorMode(colorMode: ColorMode): ResolvedColorMode {
  if (colorMode === 'auto') return systemPrefersDark() ? 'dark' : 'light'
  return colorMode
}

export function readThemeSettings(): ThemeSettings {
  try {
    return {
      theme: normalizeUiTheme(window.localStorage.getItem(THEME_STORAGE_KEY)),
      colorMode: normalizeColorMode(window.localStorage.getItem(COLOR_MODE_STORAGE_KEY)),
    }
  } catch {
    return { theme: 'original', colorMode: 'auto' }
  }
}

export function saveThemeSettings(settings: ThemeSettings): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, settings.theme)
    window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, settings.colorMode)
  } catch {
    // プライベートモードなど保存できない環境でも表示は継続する。
  }
}

export function applyTheme(settings: ThemeSettings): void {
  const resolved = resolveColorMode(settings.colorMode)
  const root = document.documentElement

  root.dataset.theme = settings.theme
  root.dataset.colorMode = resolved
  root.style.colorScheme = resolved

  const themeColor = UI_THEME_META[settings.theme].themeColor[resolved]
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeColor)
}

export function initTheme(): void {
  applyTheme(readThemeSettings())
}
