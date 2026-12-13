import { useCallback, useEffect, useState,useMemo } from 'react'
import './App.css'
import { NTPDistributionChart } from './NTPDistributionChart';
import { HelpDialog } from './HelpDialog';
import { SettingsDialog } from './SettingsDialog';
import { applyTheme, readThemeSettings, saveThemeSettings, type ThemeSettings } from './theme';
import { version, license } from '../package.json' with { type: 'json' } 

// NTPサーバーリスト型
interface NtpServer {
  name: string
  host: string
}

// NTP応答データ型
interface NtpResult {
  name: string
  host: string
  time: Date | null
  diffMs: number | null
  meta: Record<string, unknown>
  error?: string
}

// 統計データ型
interface Stats {
  avg: number
  sigma: number
  filteredAvg: number
  filteredSigma: number
  fastest: number
  slowest: number
  width: number
}

function calcStats(results: NtpResult[]): Stats {
  const diffs = results.map(r => r.diffMs).filter((v): v is number => v !== null)
  if (diffs.length === 0) return { avg: 0, sigma: 0, filteredAvg: 0, filteredSigma: 0, fastest: 0, slowest: 0 ,width: 0}
  const avg = diffs.reduce((a, b) => a + b, 0) / diffs.length
  const sigma = Math.sqrt(diffs.reduce((a, b) => a + (b - avg) ** 2, 0) / diffs.length)
  // 1σ外を除外
  const filtered = diffs.filter(d => Math.abs(d - avg) <= sigma)
  const filteredAvg = filtered.length ? filtered.reduce((a, b) => a + b, 0) / filtered.length : 0
  const filteredSigma = filtered.length ? Math.sqrt(filtered.reduce((a, b) => a + (b - filteredAvg) ** 2, 0) / filtered.length) : 0
  const fastest = Math.min(...diffs)
  const slowest = Math.max(...diffs)
  const width = slowest - fastest
  return { avg, sigma, filteredAvg, filteredSigma,fastest,slowest ,width}
}

function toColorSigma(sigma: number) {
  if (sigma >= 2) return 'var(--sigma-bad)'
  if (sigma >= 1) return 'var(--sigma-warn)'
  return 'var(--sigma-good)'
}

function toColorPogNeg(pogneg: number) {
  if (pogneg === 0) return 'var(--diff-neutral)'
  if (pogneg > 0) return 'var(--diff-positive)'
  if (pogneg < 0) return 'var(--diff-negative)'
  return 'var(--diff-negative)'
}

// プラス記号付きで数値を表示する関数
function withSign(val: number | string | null, digits = 1) {
  if (val === null || val === undefined || val === '-') return '-'
  const num = typeof val === 'string' ? parseFloat(val) : val
  if (isNaN(num)) return val
  return (num > 0 ? '+' : '') + num.toFixed(digits)
}

// 100msまで表示するtoLocaleTimeStringラッパー
function toTimeStringWithMs(date: Date | null,digits: number = 3): string {
  if (!date) return '-'
  // 一部環境でfractionalSecondDigits未対応のため手動で整形
  const h = date.getHours().toString().padStart(2, '0')
  const m = date.getMinutes().toString().padStart(2, '0')
  const s = date.getSeconds().toString().padStart(2, '0')
  const ms = (Math.floor(date.getMilliseconds() / 10 ** (digits-1))).toString().padStart(4-digits, '0')
  return `${h}:${m}:${s}.${ms}`
}

function App() {
  const [servers, setServers] = useState<NtpServer[]>([])
  const [results, setResults] = useState<NtpResult[]>([])
  const [now, setNow] = useState<Date>(new Date())
  const [meta, setMeta] = useState<Record<string, unknown>[]>([])
  const [themeSettings, setThemeSettings] = useState<ThemeSettings>(() => readThemeSettings())
  const [activeDialog, setActiveDialog] = useState<'settings' | 'help' | null>(null)
  const closeDialog = useCallback(() => setActiveDialog(null), [])

  // テーマを適用して保存する（初回も含む）
  useEffect(() => {
    applyTheme(themeSettings)
    saveThemeSettings(themeSettings)
  }, [themeSettings])

  // 「自動」のときは OS の外観変更に追従する
  useEffect(() => {
    if (themeSettings.colorMode !== 'auto') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const handleChange = () => applyTheme(themeSettings)
    media.addEventListener('change', handleChange)
    return () => media.removeEventListener('change', handleChange)
  }, [themeSettings])

  // サーバーリスト取得
  useEffect(() => {
    fetch('ntp_servers.json')
      .then(res => res.json())
      .then(setServers)
  }, [])

  // NTP時刻取得（タイムアウト処理 & まとめて状態更新）
  useEffect(() => {
    if (servers.length === 0) return

    let isMounted = true
    const buffer: NtpResult[] = []    // 結果をバッファに溜める
    let timerId: number | null = null // デバウンス用タイマーID

    // バッファに溜まった結果をまとめて state に反映する関数
    const flushResults = () => {
      if (!isMounted) return
      setResults([...buffer])
      setMeta(buffer.map(r => ({ name: r.name, ...r.meta })))
    }

    // 通信処理
    const fetchPromises = servers.map(async (s) => {
      // API呼び出しに5秒のタイムアウトを設定
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 5000)

      let resItem: NtpResult
      try {
        const res = await fetch(
          `https://ntp.nobuo.pgw.jp/v2?host=${encodeURIComponent(s.host)}`,
          { signal: controller.signal }
        )
        clearTimeout(timeoutId)

        if (!res.ok) throw new Error('API error')
        const data = await res.json()
        const time = new Date(data.time)

        resItem = {
          name: s.name,
          host: s.host,
          time,
          diffMs: time.getTime() - Date.now(),
          meta: { host: s.host },
        }
      } catch (e) {
        clearTimeout(timeoutId)
        const err = e instanceof Error ? e : new Error(String(e))
        const isTimeout = err.name === 'AbortError'
        resItem = {
          name: s.name,
          host: s.host,
          time: null,
          diffMs: null,
          meta: {},
          error: isTimeout ? 'Timeout (5s)' : err.message,
        }
      }

      // 取得できたものから順次バッファへ追加
      buffer.push(resItem)

      // 200ms デバウンス：連続応答時は画面更新をまとめ、最後に届いたタイミングで反映
      if (timerId) clearTimeout(timerId)
      timerId = window.setTimeout(flushResults, 200)
    })

    // 全件完了時にも最終確定として flush
    Promise.allSettled(fetchPromises).then(() => {
      if (timerId) clearTimeout(timerId)
      flushResults()
    })

    return () => {
      isMounted = false
      if (timerId) clearTimeout(timerId)
    }
  }, [servers])

  // 統計計算
  const stats = useMemo(() => {
    return calcStats(results)
  }, [results])

  // ローカル時刻を画面のリフレッシュに合わせて更新する
  useEffect(() => {
    let raf = 0
    const loop = () => {
      if (!document.hidden) setNow(new Date())
      raf = window.requestAnimationFrame(loop)
    }
    const onVisible = () => {
      if (!document.hidden) setNow(new Date())
    }
    raf = window.requestAnimationFrame(loop)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  // CSV出力
  const csv = useMemo(() => {
    const header = ['name', 'host', 'ntp_time', 'diff_ms', 'dev.', 'sigma', 'filtered_dev.', 'filtered_sigma', 'error']

    const rows = results.map(r => [
      r.name,
      r.host,
      r.time ? r.time.toISOString() : '',
      r.diffMs ?? '',
      (r.diffMs ?? 0) - stats.avg,
      stats.sigma ? (((r.diffMs ?? 0) - stats.avg) / stats.sigma) : 0,
      (r.diffMs ?? 0) - stats.filteredAvg,
      stats.filteredSigma ? (((r.diffMs ?? 0) - stats.filteredAvg) / stats.filteredSigma) : 0,
      r.error ?? '',
    ])

    return [header, ...rows].map(row => row.join(',')).join('\n')
  }, [results, stats])
/*
                  <td>{(r.diffMs) ?? '-'}</td>
                  <td style={{ color: toColorPogNeg((r.diffMs ?? 0) - stats.avg) }}>
                    {r.diffMs !== null ? withSign(r.diffMs - stats.avg, 1) : '-'}
                  </td>
                  <td style={{ color: toColorSigma(Math.abs(sigmaVal)) }}>{withSign(sigmaVal, 2)}</td>
                  <td style={{ color: toColorPogNeg((r.diffMs ?? 0) - stats.filteredAvg) }}>
                    {r.diffMs !== null ? withSign(r.diffMs - stats.filteredAvg, 1) : '-'}
                  </td>
                  <td style={{ color: toColorSigma(Math.abs(filteredSigmaVal)) }}>{withSign(filteredSigmaVal, 2)}</td>
*/
  // グラフ用データ
  const graphData = results.map(r => ({
    name: r.name,
    diff: r.diffMs ?? 0,
    sigma: stats.sigma ? ((r.diffMs ?? 0 - stats.avg) / stats.sigma) : 0,
  }))

  return (
    <div>
      <div className="app-toolbar">
        <button type="button" onClick={() => setActiveDialog('settings')}>設定</button>
        <button type="button" onClick={() => setActiveDialog('help')}>ヘルプ</button>
      </div>
      <h1>NTP Diff Show</h1>
      <h2 style={{ fontSize: '3em', margin: '0.5em 0', fontFamily: 'monospace', letterSpacing: '0.05em' }}>
        {toTimeStringWithMs(new Date(now.getTime() + stats.filteredAvg),1)}<br />
        <span style={{ fontSize: '0.5em', color: 'var(--muted)', fontFamily: 'sans-serif' ,overflowWrap: 'anywhere', wordBreak: 'keep-all'}}>
          推定現在時刻: <wbr /> <span style={{ display: 'inline-block' }}>ローカル+フィルタ後平均diff</span>
        </span>
      </h2>
      <div style={{ fontSize: '1.5em', marginBottom: 16, fontFamily: 'monospace', letterSpacing: '0.05em' ,maxWidth : '650px', margin: '0 auto'}}>
        <table style={{ width: '100%' }}>
          <tbody>
            <tr>
              <td>ローカル時刻: </td>
              <td>{toTimeStringWithMs(now,1)}</td>
            </tr>
            <tr>
              <td>平均diff: </td>
              <td>{stats.avg.toFixed(1)}ms</td>
              <td>  (σ: {stats.sigma.toFixed(1)}ms)</td>
            </tr>
            <tr>
              <td>フィルタ後平均diff: </td>
              <td>{stats.filteredAvg.toFixed(1)}ms</td>
              <td> (σ: {stats.filteredSigma.toFixed(1)}ms)</td>
            </tr>
          </tbody>
        </table>
      </div>
      <table style={{ width: '100%', marginBottom: 24, borderCollapse: 'collapse' ,maxWidth : '650px', margin: '0 auto'}}>
        <thead>
          <tr>
            <th>サーバー名</th>
            <th>時刻</th>
            <th>diff(ms)</th>
            <th>偏差</th>
            <th>σ</th>
            <th>1σ/内偏差</th>
            <th>1σ内σ</th>
            <th>エラー</th>
          </tr>
        </thead>
        <tbody>
          {results
            .slice()
            .sort((a, b) =>- (a.diffMs ?? 0) + (b.diffMs ?? 0))
            .map((r) => {
              const sigmaVal = stats.sigma ? (((r.diffMs ?? 0) - stats.avg) / stats.sigma) : 0

              const filteredSigmaVal = stats.filteredSigma ? (((r.diffMs ?? 0) - stats.filteredAvg) / stats.filteredSigma) : 0
              return (
                <tr key={r.name} style={{ background: r.error ? 'var(--row-error-bg)' : '' }}>
                  <td>{r.name}</td>
                  <td style={{ fontFamily: 'monospace', fontSize: '1.1em', letterSpacing: '0.05em' }}>{r.diffMs ? toTimeStringWithMs(new Date(now.getTime() + r.diffMs)) : '-'}</td>
                  <td>{(r.diffMs) ?? '-'}</td>
                  <td style={{ color: toColorPogNeg((r.diffMs ?? 0) - stats.avg) }}>
                    {r.diffMs !== null ? withSign(r.diffMs - stats.avg, 1) : '-'}
                  </td>
                  <td style={{ color: toColorSigma(Math.abs(sigmaVal)) }}>{withSign(sigmaVal, 2)}</td>
                  <td style={{ color: toColorPogNeg((r.diffMs ?? 0) - stats.filteredAvg) }}>
                    {r.diffMs !== null ? withSign(r.diffMs - stats.filteredAvg, 1) : '-'}
                  </td>
                  <td style={{ color: toColorSigma(Math.abs(filteredSigmaVal)) }}>{withSign(filteredSigmaVal, 2)}</td>
                  <td>{r.error ?? ''}</td>
                </tr>
              )
            })}
        </tbody>
      </table>
      <h3>ばらつきグラフ</h3>
        <NTPDistributionChart
                graphData={graphData}
                stats={stats}
                toColorSigma={toColorSigma}
                withSign={withSign}
              />
      <div style={{ height: 32 }} />
      <h3>取得時メタデータ</h3>
      <table style={{ width: '100%',maxWidth : '650px', margin: '0 auto', marginBottom: 24, borderCollapse: 'collapse', fontSize: '0.9em' }}>
        <thead>
          <tr>
            {meta[0] && Object.keys(meta[0]).map(k => <th key={k}>{k}</th>)}
            <th>取得時刻</th>
          </tr>
        </thead>
        <tbody>
          {meta.map((m, i) => (
            <tr key={i}>
              {Object.values(m).map((v, j) => <td key={j}>{typeof v === 'object' ? JSON.stringify(v) : String(v)}</td>)}
              <td style={{ fontFamily: 'monospace', fontSize: '1.1em', letterSpacing: '0.05em' }}>{results[i].time ? toTimeStringWithMs(results[i].time,1) : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>CSV出力</h3>
      <textarea style={{ width: '100%', height: 120, fontFamily: 'monospace', fontSize: '1.1em', letterSpacing: '0.05em' }} value={csv} readOnly />
      <footer className="app-footer">
        <p>NTP Diff Show <span className="app-version">Ver.{version}</span></p>
        <p>
          © 2026 NobuoJt / {license} License
          <span className="footer-sep">·</span>
          <button type="button" className="link-button" onClick={() => setActiveDialog('settings')}>設定</button>
          <span className="footer-sep">·</span>
          <button type="button" className="link-button" onClick={() => setActiveDialog('help')}>ヘルプ</button>
          <span className="footer-sep">·</span>
          <a className="footer-link" href="https://github.com/NobuoJt/ntp-diffshow/releases" target="_blank" rel="noreferrer">リリース</a>
          <span className="footer-sep">·</span>
          <a className="footer-link" href="https://github.com/NobuoJt/ntp-diffshow" target="_blank" rel="noreferrer">GitHub</a>
        </p>
      </footer>
      {activeDialog === 'settings' && (
        <SettingsDialog
          settings={themeSettings}
          onChange={setThemeSettings}
          onClose={closeDialog}
        />
      )}
      {activeDialog === 'help' && <HelpDialog onClose={closeDialog} />}
    </div>
  )
}

export default App
