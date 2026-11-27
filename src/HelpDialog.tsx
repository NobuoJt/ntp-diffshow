import { Modal } from './Modal'
import { version, license } from '../package.json' with { type: 'json' }
import licensesByLicense from './generated/licenses.json' with { type: 'json' }

interface HelpDialogProps {
  onClose: () => void
}

const licenseItems = Object.entries(licensesByLicense)
  .flatMap(([licenseName, entries]) =>
    entries.map(entry => ({
      name: entry.name,
      version: entry.versions.join(', '),
      license: licenseName,
    })),
  )
  .sort((a, b) => a.name.localeCompare(b.name))

export function HelpDialog({ onClose }: HelpDialogProps) {
  return (
    <Modal title="ヘルプ" onClose={onClose}>
      <section className="help-section">
        <h3>使い方</h3>
        <ul>
          <li>画面を開くと <code>ntp_servers.json</code> の NTP サーバーへ問い合わせ、ローカル時刻との差を表示します。</li>
          <li>各サーバーの diff・偏差・σ を表で確認でき、1σ 外を除いた統計も併記します。</li>
          <li>下部のグラフでばらつきを可視化し、CSV 欄から全データをコピーできます。</li>
          <li>取得は 1 回限りです。再取得するにはページを再読み込みしてください。</li>
        </ul>
      </section>

      <section className="help-section">
        <h3>バージョン</h3>
        <p>NTP Diff Show <strong>v{version}</strong></p>
        <p>Service Worker: なし</p>
      </section>

      <section className="help-section">
        <h3>著作権・ライセンス</h3>
        <p>© 2026 NobuoJt</p>
        <p>本体ライセンス: {license} License</p>
        <details className="license-details">
          <summary>使用 OSS ライブラリ（{licenseItems.length} 件）</summary>
          <ul className="license-list">
            {licenseItems.map(item => (
              <li key={`${item.name}-${item.version}`}>
                {item.name} {item.version} — {item.license}
              </li>
            ))}
          </ul>
        </details>
      </section>
    </Modal>
  )
}
