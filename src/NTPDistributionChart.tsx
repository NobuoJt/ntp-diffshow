import React from 'react';

// 型定義
interface GraphDataItem {
  name: string;
  diff: number | null;
  sigma: number; // NTPサーバー個別のσ
}

interface Stats {
  avg: number;
  sigma: number;
  filteredAvg: number;
  filteredSigma: number;
  fastest: number;
  slowest: number;
  width: number;
}

interface DistributionChartProps {
  graphData: GraphDataItem[];
  stats: Stats;
  toColorSigma: (val: number) => string;
  withSign: (val: number | null|string, digits: number) => string|number;
}

const LOCAL_ORIGIN: GraphDataItem = { name: 'Local', diff: 0, sigma: 0 };

export const NTPDistributionChart: React.FC<DistributionChartProps> = ({
  graphData,
  stats,
  toColorSigma,
  withSign,
}) =>{
const containerRef = React.useRef<HTMLDivElement>(null);

  // 1. 表示枠の固定高さ (px)
  const VIEWPORT_HEIGHT = 320;

  const LAVEL_HEIGHT = 60; // 下部ラベルの高さ（px）

  // 2. データ実効範囲の min/max（5ms刻みに丸める）
  const dataMin = Math.floor(Math.min(stats.fastest, stats.slowest) / 5) * 5;
  const dataMax = Math.ceil(Math.max(stats.fastest, stats.slowest) / 5) * 5;
  const dataRange = dataMax - dataMin || 5; // 差が0の場合のフォールバック

  // 3. 全体範囲 (0ms を含む) の min/max
  const minVal = Math.floor(Math.min(stats.fastest, stats.slowest, 0) / 5) * 5;
  const maxVal = Math.ceil(Math.max(stats.fastest, stats.slowest, 0) / 5) * 5;
  const totalRange = maxVal - minVal || 5;

  // 4. データ範囲 (dataRange) が VIEWPORT_HEIGHT にぴったり収まる pixelsPerStep を算出
  const step = 5;
  const pixelsPerStep = (VIEWPORT_HEIGHT / (dataRange / step));

  // 5. 全体範囲を描画するための総高さ (chartHeight) を決定
  const tickCount = Math.round(totalRange / step);
  const chartHeight = tickCount * pixelsPerStep;

  // 全体範囲における%計算ヘルパー
  const getPercent = React.useCallback((val: number) => ((val - minVal) / totalRange) * 100, [minVal, totalRange]);

// 5ms刻みの目盛り配列を生成
  const yTicks = Array.from({ length: tickCount + 1 }, (_, i) => minVal + i * step);

  // 3. 初期表示時に「データが存在する位置」へ自動スクロール
  React.useLayoutEffect(() => {
    if (!containerRef.current) return;

    // データの実効的な中心値（fastestとslowestの中間）
    const dataCenter = (stats.fastest + stats.slowest) / 2;
    const centerPct = getPercent(dataCenter);

    // 全体の高さから表示領域の中央に来るように scrollTop を設定
    const container = containerRef.current;
    const targetScrollTop = 
      chartHeight * (1 - centerPct / 100) - container.clientHeight / 2 + LAVEL_HEIGHT;

    container.scrollTop = Math.max(0, targetScrollTop);
  }, [stats.fastest, stats.slowest, chartHeight,getPercent]);

  const sortedData = React.useMemo(() => 
    [...graphData]
      .concat(LOCAL_ORIGIN)
      .sort((a, b) => 
        (a.diff ?? 0) - (b.diff ?? 0)),[graphData]);
  const COLUMN_MIN_WIDTH = 75;
  const totalMinWidth = sortedData.length * COLUMN_MIN_WIDTH;

  return (
    <div
      id="error-chart"
      ref={containerRef}
      style={{
        background: 'var(--chart-bg)',
        padding: 20,
        borderRadius: 12,
        overflowY: 'auto', // Y軸方向のスクロールを有効化
        maxHeight: 380,   // 表示枠の固定高（必要に応じて調整）
        width: '80vw',
        minWidth: '480px',
        boxSizing: 'border-box',
        position: 'relative',
      }}
    >
      {/* グラフヘッダー */}
      <div id="error-chart-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 ,position: 'sticky', top: 0, background: 'var(--chart-bg)', zIndex: 10, paddingBottom: 8}}>
        <h3 style={{ color: 'var(--chart-text)', margin: 0, fontSize: 16, fontWeight: 600 }}>ばらつき・誤差分布グラフ</h3>
        <div style={{ fontSize: 11, color: 'var(--chart-muted)', display: 'flex', gap: 12 }}>
          <span style={{ color: 'var(--chart-positive)' }}>▲ 上/右: 進んでいる (+ms)</span>
          <span style={{ color: 'var(--chart-negative)' }}>▼ 下/左: 遅れている (-ms)</span>
        </div>
      </div>

      {/* グラフ本体（目盛り全体に応じた動的な高さ） */}
      <div
        id="error-chart-body"
        style={{
          position: 'relative',
          height: chartHeight, // 目盛り全体の総高さ
          marginTop: 20,
          paddingLeft: 55,
          paddingRight: 40,
          marginBottom: -60, // 下部ラベルのための余白
          boxSizing: 'border-box',
          minWidth: totalMinWidth + 95,
        }}
      >
        {/* Y軸目盛り & 水平グリッド線 */}
        <div id="error-chart-y-axis" style={{ position: 'absolute', left: 0, top: 0, bottom: 0, right: 0, pointerEvents: 'none' }}>
          {yTicks.map((tickVal, idx) => {
            const pct = getPercent(tickVal);
            return (
              <React.Fragment key={idx}>
                {/* グリッド線 */}
                <div
                  style={{
                    position: 'absolute',
                    left: 55,
                    right: 40,
                    bottom: `calc(${pct}% + ${LAVEL_HEIGHT}px)`,
                    borderTop: tickVal === 0 
                      ? '1px dashed var(--chart-grid-strong)' // 0msの線を強調
                      : '1px solid var(--chart-grid)',
                  }}
                />
                {/* 目盛りテキスト */}
                <span
                  style={{
                    position: 'absolute',
                    left: 0,
                    width: 48,
                    textAlign: 'right',
                    bottom: `calc(${pct}% + ${LAVEL_HEIGHT}px)`,
                    transform: 'translateY(50%)',
                    fontSize: 10,
                    color: tickVal === 0 ? 'var(--chart-axis-strong)' : 'var(--chart-axis)',
                    fontFamily: 'monospace',
                    fontWeight: tickVal === 0 ? 'bold' : 'normal',
                  }}
                >
                  {withSign(tickVal, 0)}ms
                </span>
              </React.Fragment>
            );
          })}
        </div>

        {/* --- 背景レイヤー：統計ガイドライン & 1σエリア --- */}
        {/* 1σ 信頼区間バンド (filteredSigma) */}
        <div
          style={{
            position: 'absolute',
            left: 55, // 左側の目盛り幅に合わせる
            right: 40, // ★ 0 から 40 に変更（右端のはみ出し防止）
            bottom: `calc(${getPercent(stats.filteredAvg - stats.filteredSigma)}% + ${LAVEL_HEIGHT}px)`,
            height: `${((stats.filteredSigma * 2) / totalRange) * 100}%`,
            background: 'var(--chart-band-bg)',
            borderTop: '1px dashed var(--chart-band-border)',
            borderBottom: '1px dashed var(--chart-band-border)',
            pointerEvents: 'none',
            zIndex: 1,
          }}
        >
          <span style={{ position: 'absolute', right: 8, top: 2, fontSize: 10, color: 'var(--chart-good)', opacity: 0.8 }}>
            Filtered 1σ
          </span>
        </div>

        {/* 1σ 信頼区間バンド (sigma) */}
        <div
          style={{
            position: 'absolute',
            left: 55, // 左側の目盛り幅に合わせる
            right: 40, // ★ 0 から 40 に変更（右端のはみ出し防止）
            bottom: `calc(${getPercent(stats.filteredAvg - stats.sigma)}% + ${LAVEL_HEIGHT}px)`,
            height: `${((stats.sigma * 2) / totalRange) * 100}%`,
            background: 'var(--chart-band-bg)',
            borderTop: '1px dashed var(--chart-band-border)',
            borderBottom: '1px dashed var(--chart-band-border)',
            pointerEvents: 'none',
            zIndex: 1,
          }}
        >
          <span style={{ position: 'absolute', right: 'calc(8px + 6em)', top: 2, fontSize: 10, color: 'var(--chart-good)', opacity: 0.8 }}>
            1σ
          </span>
        </div>

        {/* 全体平均線 (filteredAvg) */}
        <div
          style={{
            position: 'absolute',
            left: 55, // 左側の目盛り幅に合わせる
            right: 40, // ★ 0 から 40 に変更（右端のはみ出し防止）
            bottom: `calc(${getPercent(stats.filteredAvg)}% + ${LAVEL_HEIGHT}px)`,
            borderTop: '1.5px solid var(--chart-positive)',
            pointerEvents: 'none',
            zIndex: 2,
          }}
        >
          <span style={{ position: 'absolute', left: 8, bottom: 2, fontSize: 10, color: 'var(--chart-positive)', fontWeight: 'bold' }}>
            Filtered AVG: {withSign(stats.filteredAvg, 1)}ms
          </span>
        </div>

        {/* 全体平均線 (avg) */}
        <div
          style={{
            position: 'absolute',
            left: 55, // 左側の目盛り幅に合わせる
            right: 40, // ★ 0 から 40 に変更（右端のはみ出し防止）
            bottom: `calc(${getPercent(stats.avg)}% + ${LAVEL_HEIGHT}px)`,
            borderTop: '1.5px solid var(--chart-good)',
            pointerEvents: 'none',
            zIndex: 2,
            opacity: 0.8,
            
          }}
        >
          <span style={{ position: 'absolute', left: 'calc(8px + 11em)', bottom: 2, fontSize: 10, opacity: 0.8, color: 'var(--chart-good)', fontWeight: 'bold' }}>
            AVG: {withSign(stats.avg, 1)}ms
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            height: '100%',
            width: '100%',
            minWidth: totalMinWidth, // 項目数に応じた最小幅を確保！
            alignItems: 'stretch',
            gap: 12,
            position: 'relative',
            zIndex: 3,
          }}
        >
          {sortedData.map((d,idx) => {
            if (d.diff === null) return null;

            const diffCenterPct = getPercent(d.diff);
            const sigmaHeightPct = ((d.sigma * 2) / totalRange) * 100;
            const diffFromAvg = d.diff - stats.avg;
            const sigmaColor = toColorSigma(Math.abs(diffFromAvg) / (stats.sigma || 1));

            return (
              <div
                key={`${d.name}-${idx}`}
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'flex-end',
                  alignItems: 'center',
                  position: 'relative',
                  height: '100%',
                  overflow: 'visible',
                  whiteSpace: 'nowrap',
                }}
              >
                {/* 個別プロット（エラーバー ＋ 中央ドット） */}
                <div
                  style={{
                    position: 'absolute',
                    bottom: `calc(${diffCenterPct}% + ${LAVEL_HEIGHT}px)`,
                    width: '100%',
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    transform: 'translateY(50%)',
                    transition: 'bottom 0.4s ease',
                  }}
                >
                  {/* エラーバー（d.sigma の幅） */}
                  <div
                    style={{
                      position: 'absolute',
                      height: `${Math.max(sigmaHeightPct, 0.5)}%`,
                      width: 4,
                      background: sigmaColor,
                      opacity: 0.2,
                      borderRadius: 2,
                    }}
                  />

                  {/* 中央値ポイント */}
                  <div
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: '50%',
                      background: sigmaColor,
                      border: '2px solid var(--chart-point-border)',
                      boxShadow: `0 0 8px ${sigmaColor}`,
                      zIndex: 2,
                    }}
                  />
                </div>

                {/* 下部ラベル情報 */}
                <div
                  id={`label-${d.name}-${idx}`}
                  style={{
                    position: 'sticky',
                    marginTop: 60,
                    marginBottom: -60,
                    paddingTop:60,
                    bottom: 0,
                    zIndex: 4,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--chart-axis-strong)' }} title={d.name}>
                    {d.name}
                  </span>
                  
                  {/* 時間差のラベル付け（例: "+12ms (進み)" / "-5ms (遅れ)"） */}
                  <span style={{ fontSize: 10, color: (diffFromAvg ?? 0) >= 0 ? 'var(--chart-positive)' : 'var(--chart-negative)', marginTop: 2, fontWeight: 500 }}>
                    {withSign(diffFromAvg, 0)}ms
                  </span>
                  <span style={{ fontSize: 9, color: (diffFromAvg ?? 0) >= 0 ? 'var(--chart-positive)' : 'var(--chart-negative)' }}>
                    {(diffFromAvg ?? 0) > 0 ? '進み' : (diffFromAvg ?? 0) < 0 ? '遅れ' : '一致'}
                  </span>

                  {/* 平均からの乖離率 */}
                  <span style={{ fontSize: 9, color: 'var(--chart-negative)', opacity: 0.8 }}>
                    ({withSign(d.diff, 0)}ms)
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 下部スペーサー（ラベル食い込み防止） */}
      {/* <div id="error-chart-footer" style={{ height: 60 }} /> */}
    </div>
  );
};