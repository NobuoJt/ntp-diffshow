import { Modal } from './Modal'
import {
  COLOR_MODES,
  COLOR_MODE_LABELS,
  UI_THEMES,
  UI_THEME_META,
  type ColorMode,
  type ThemeSettings,
  type UiTheme,
} from './theme'

interface SettingsDialogProps {
  settings: ThemeSettings
  onChange: (settings: ThemeSettings) => void
  onClose: () => void
}

export function SettingsDialog({ settings, onChange, onClose }: SettingsDialogProps) {
  return (
    <Modal title="設定" onClose={onClose}>
      <label className="field">
        <span>UI テーマ</span>
        <select
          value={settings.theme}
          onChange={event => onChange({ ...settings, theme: event.target.value as UiTheme })}
        >
          {UI_THEMES.map(theme => (
            <option key={theme} value={theme}>{UI_THEME_META[theme].label}</option>
          ))}
        </select>
        <p className="hint">{UI_THEME_META[settings.theme].description}</p>
      </label>

      <label className="field">
        <span>カラーモード</span>
        <select
          value={settings.colorMode}
          onChange={event => onChange({ ...settings, colorMode: event.target.value as ColorMode })}
        >
          {COLOR_MODES.map(mode => (
            <option key={mode} value={mode}>{COLOR_MODE_LABELS[mode]}</option>
          ))}
        </select>
        <p className="hint">
          「自動」は OS の外観設定に追従します。選択内容はこのブラウザに保存され、秘密情報は含みません。
        </p>
      </label>
    </Modal>
  )
}
