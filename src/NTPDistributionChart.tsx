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
  toColorPogNeg: (val: number) => string;
  toColorSigma: (val: number) => string;
  withSign: (val: number | null|string, digits: number) => string|number;
}

export const NTPDistributionChart: React.FC<DistributionChartProps> = ({
  graphData,
  stats,
  toColorSigma,
  withSign,
}) => {
  // 描画範囲の算出（最小値〜最大値にゆとりを持たせる）
  const padding = (stats.width || 100) * 0.15;
  const minY = stats.fastest - padding;
  const maxY = stats.slowest + padding;
  const rangeY = maxY - minY || 1;

  // 値をY軸のパーセンテージ位置（下からの%）に変換するヘルパー
  const getPercent = (val: number) => ((val - minY) / rangeY) * 100;

  // ローカル時間の基準点を追加（diff=0, sigma=0）
  const local_origin: GraphDataItem[] = [
      { name: 'Local', diff: 0, sigma: 0 },
    ];

  // 昇降順ソート：遅れている(-ms) → 進んでいる(+ms)
  const sortedData = [...graphData].concat(local_origin).sort((a, b) => (a.diff ?? 0) - (b.diff ?? 0));

  // --- 【追加】Y軸目盛り（Ticks）の動的計算 ---
  // 5等分の目盛り値を生成 (例: +30ms, +15ms, 0ms, -15ms, -30ms) (min,0,maxを含むように調整)
// 1. 真の最小値と最大値を算出（0を必ず含める）
const minVal = Math.floor(Math.min(stats.fastest, stats.slowest, 0));
const maxVal = Math.ceil(Math.max(stats.fastest, stats.slowest, 0));


const step = 5

// 3. minVal から maxVal までの目盛り配列を生成
const yTicks = Array.from({ length: 2+(maxVal - minVal)/5}).map((_, i) => {
  return Math.round(minVal + step * i);
});

  const COLUMN_MIN_WIDTH = 75;
  const totalMinWidth = sortedData.length * COLUMN_MIN_WIDTH;

  return (
    <div style={{ background: '#1e1e2e', padding: 20, borderRadius: 12, overflow: 'scroll' , width: '80vw',minWidth: '480px', boxSizing: 'border-box'}}>

      {/* グラフタイトルの横に「時間の向き」の凡例を追加 */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 ,width: 'fitContent'}}>
        <h3 style={{color: '#e0e0e0', margin: 0, fontSize: 16, fontWeight: 600 }}>ばらつき・誤差分布グラフ</h3>
        <div style={{ fontSize: 11, color: '#a6adc8', display: 'flex', gap: 12 }}>
          <span style={{ color: '#f38ba8' }}>▲ 上/右: 進んでいる (+ms)</span>
          <span style={{ color: '#89b4fa' }}>▼ 下/左: 遅れている (-ms)</span>
        </div>
      </div>

    <div style={{ position: 'relative', height: 320, width: 'fitContent', marginTop: 20, paddingLeft: 55, paddingRight: 40, boxSizing: 'border-box',minWidth: totalMinWidth+95 }}>
        
        {/* --- 【追加】Y軸目盛り & 水平グリッド線 --- */}
        <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, right: 0, pointerEvents: 'none' , width: 'fitContent'}}>
          {yTicks.map((tickVal, idx) => {
            const pct = getPercent(tickVal);
            return (
              <React.Fragment key={idx}>
                {/* グリッド線 */}
                <div
                  style={{
                    position: 'absolute',
                    left: 55,
                    right: 40, // ★ 0 から 40 に変更
                    bottom: `${pct}%`,
                    borderTop: '1px solid rgba(255, 255, 255, 0.05)',
                    width: '',
                  }}
                />
                {/* 目盛りテキスト */}
                <span
                  style={{
                    position: 'absolute',
                    left: 0,
                    width: 48,
                    textAlign: 'right',
                    bottom: `${pct}%`,
                    transform: 'translateY(50%)',
                    fontSize: 10,
                    color: '#6c7086',
                    fontFamily: 'monospace',
                    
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
            bottom: `${getPercent(stats.filteredAvg - stats.filteredSigma)}%`,
            height: `${((stats.filteredSigma * 2) / rangeY) * 100}%`,
            background: 'rgba(166, 227, 161, 0.08)',
            borderTop: '1px dashed rgba(166, 227, 161, 0.3)',
            borderBottom: '1px dashed rgba(166, 227, 161, 0.3)',
            pointerEvents: 'none',
            zIndex: 1,
          }}
        >
          <span style={{ position: 'absolute', right: 8, top: 2, fontSize: 10, color: '#a6e3a1', opacity: 0.8 }}>
            Filtered 1σ
          </span>
        </div>

        {/* 1σ 信頼区間バンド (sigma) */}
        <div
          style={{
            position: 'absolute',
            left: 55, // 左側の目盛り幅に合わせる
            right: 40, // ★ 0 から 40 に変更（右端のはみ出し防止）
            bottom: `${getPercent(stats.filteredAvg - stats.sigma)}%`,
            height: `${((stats.sigma * 2) / rangeY) * 100}%`,
            background: 'rgba(166, 227, 161, 0.08)',
            borderTop: '1px dashed rgba(166, 227, 161, 0.3)',
            borderBottom: '1px dashed rgba(166, 227, 161, 0.3)',
            pointerEvents: 'none',
            zIndex: 1,
          }}
        >
          <span style={{ position: 'absolute', right: 'calc(8px + 6em)', top: 2, fontSize: 10, color: '#a6e3a1', opacity: 0.8 }}>
            1σ
          </span>
        </div>

        {/* 全体平均線 (filteredAvg) */}
        <div
          style={{
            position: 'absolute',
            left: 55, // 左側の目盛り幅に合わせる
            right: 40, // ★ 0 から 40 に変更（右端のはみ出し防止）
            bottom: `${getPercent(stats.filteredAvg)}%`,
            borderTop: '1.5px solid #f38ba8',
            pointerEvents: 'none',
            zIndex: 2,
          }}
        >
          <span style={{ position: 'absolute', left: 8, bottom: 2, fontSize: 10, color: '#f38ba8', fontWeight: 'bold' }}>
            Filtered AVG: {withSign(stats.filteredAvg, 1)}ms
          </span>
        </div>

        {/* 全体平均線 (avg) */}
        <div
          style={{
            position: 'absolute',
            left: 55, // 左側の目盛り幅に合わせる
            right: 40, // ★ 0 から 40 に変更（右端のはみ出し防止）
            bottom: `${getPercent(stats.avg)}%`,
            borderTop: '1.5px solid #a6e3a1',
            pointerEvents: 'none',
            zIndex: 2,
            opacity: 0.8,
            
          }}
        >
          <span style={{ position: 'absolute', left: 'calc(8px + 11em)', bottom: 2, fontSize: 10, opacity: 0.8, color: '#a6e3a1', fontWeight: 'bold' }}>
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
          {sortedData.map((d) => {
            if (d.diff === null) return null;

            const diffCenterPct = getPercent(d.diff);
            const sigmaHeightPct = ((d.sigma * 2) / rangeY) * 100;
            const diffFromAvg = d.diff - stats.avg;
            const sigmaColor = toColorSigma(Math.abs(diffFromAvg) / (stats.sigma || 1));

            return (
              <div
                key={d.name}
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
                    bottom: `${diffCenterPct}%`,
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
                      border: '2px solid #1e1e2e',
                      boxShadow: `0 0 8px ${sigmaColor}`,
                      zIndex: 2,
                    }}
                  />
                </div>

                {/* 下部ラベル情報 */}
                <div
                  style={{
                    position: 'absolute',
                    top: '100%',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    paddingTop: 8,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 600, color: '#cdd6f4' }} title={d.name}>
                    {d.name}
                  </span>
                  
                  {/* 時間差のラベル付け（例: "+12ms (進み)" / "-5ms (遅れ)"） */}
                  <span style={{ fontSize: 10, color: (diffFromAvg ?? 0) >= 0 ? '#f38ba8' : '#89b4fa', marginTop: 2, fontWeight: 500 }}>
                    {withSign(diffFromAvg, 0)}ms
                  </span>
                  <span style={{ fontSize: 9, color: (diffFromAvg ?? 0) >= 0 ? '#f38ba8' : '#89b4fa' }}>
                    {(diffFromAvg ?? 0) > 0 ? '進み' : (diffFromAvg ?? 0) < 0 ? '遅れ' : '一致'}
                  </span>

                  {/* 平均からの乖離率 */}
                  <span style={{ fontSize: 9, color: '#89b4fa', opacity: 0.8 }}>
                    ({withSign(d.diff, 0)}ms)
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 下部スペーサー（ラベル食い込み防止） */}
      <div style={{ height: 60 }} />
    </div>
  );
};