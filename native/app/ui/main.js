const { invoke } = window.__TAURI__.core;

const el = (id) => document.getElementById(id);

const CHART = { rowHeight: 22, top: 10, axisHeight: 28, left: 100, right: 78 };

let servers = [];
let busy = false;
let lastResponse = null;
let android = false;

function pad(value, width = 2) {
  return String(value).padStart(width, "0");
}

function timeText(ms) {
  if (!ms) return "-";
  const date = new Date(ms);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

function signed(value, digits = 3) {
  if (value === null || value === undefined) return "-";
  return `${value > 0 ? "+" : ""}${value.toFixed(digits)}`;
}

function tickClock() {
  const now = new Date();
  el("clock").textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}.${pad(now.getMilliseconds(), 3)}`;
}

function buildHosts() {
  const list = servers.slice();
  const extra = el("extra")
    .value.split(/[,\s]+/)
    .map((host) => host.trim())
    .filter(Boolean);
  for (const host of extra) {
    if (!list.some((server) => server.host === host)) {
      list.push({ name: host, host });
    }
  }
  return list;
}

async function refresh() {
  if (busy) return;
  busy = true;
  el("run").disabled = true;
  el("csv").disabled = true;
  el("status").textContent = "取得中…";
  try {
    const response = await invoke("query_servers", {
      hosts: buildHosts(),
      samples: Number(el("samples").value),
      timeoutMs: Number(el("timeout").value),
    });
    render(response);
    const ok = response.hosts.filter((host) => host.ok).length;
    const now = new Date();
    el("status").textContent = `${ok} / ${response.hosts.length} 台から取得（${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}）`;
    el("csv").disabled = !response.csv;
  } catch (error) {
    el("status").textContent = `失敗: ${error}`;
  } finally {
    busy = false;
    el("run").disabled = false;
  }
}

async function saveCsv() {
  if (!lastResponse || !lastResponse.csv) return;
  el("csv").disabled = true;
  try {
    if (android) {
      const count = await invoke("copy_csv", { contents: lastResponse.csv });
      el("status").textContent = `CSV をクリップボードにコピーしました（${count} 文字）`;
    } else {
      const path = await invoke("save_csv", { contents: lastResponse.csv });
      el("status").textContent = path ? `CSV を保存しました: ${path}` : "CSV の保存をキャンセルしました";
    }
  } catch (error) {
    el("status").textContent = `CSV の出力に失敗: ${error}`;
  } finally {
    el("csv").disabled = false;
  }
}

function cell(text, className = "") {
  const td = document.createElement("td");
  td.textContent = text;
  if (className) td.className = className;
  return td;
}

function offsetClass(offset) {
  if (offset > 0) return "num pos";
  if (offset < 0) return "num neg";
  return "num";
}

function render(response) {
  const tbody = el("rows");
  tbody.replaceChildren();
  for (const host of response.hosts) {
    const tr = document.createElement("tr");
    tr.append(cell(host.name), cell(host.host));
    const best = host.best;
    if (best) {
      tr.append(
        cell(signed(best.offset_ms), offsetClass(best.offset_ms)),
        cell(best.delay_ms.toFixed(3), "num"),
        cell(String(best.stratum), "num"),
        cell(String(best.version), "num"),
        cell(best.reference_id),
        cell(timeText(best.server_time_ms), "num"),
      );
      if (host.samples.length > 1) {
        tr.title = `${host.samples.length} サンプルのうち遅延最小を表示`;
      }
    } else {
      tr.append(
        cell("-", "num"),
        cell("-", "num"),
        cell("-", "num"),
        cell("-", "num"),
        cell(host.error ?? "エラー", "error"),
        cell("-"),
      );
    }
    tbody.append(tr);
  }
  lastResponse = response;
  renderStats(response.stats);
  drawChart();
}

function renderStats(stats) {
  const box = el("stats");
  if (!stats) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  const items = [
    ["平均", signed(stats.avg_ms)],
    ["σ", stats.sigma_ms.toFixed(3)],
    ["1σ内 平均", signed(stats.filtered_avg_ms)],
    ["1σ内 σ", stats.filtered_sigma_ms.toFixed(3)],
    ["最速", signed(stats.fastest_ms)],
    ["最遅", signed(stats.slowest_ms)],
    ["幅", `${stats.width_ms.toFixed(3)} ms`],
  ];
  const grid = el("stats-grid");
  grid.replaceChildren();
  for (const [label, value] of items) {
    const card = document.createElement("div");
    card.className = "card";
    const labelEl = document.createElement("span");
    labelEl.className = "label";
    labelEl.textContent = label;
    const valueEl = document.createElement("span");
    valueEl.className = "value mono";
    valueEl.textContent = value;
    card.append(labelEl, valueEl);
    grid.append(card);
  }
}

function drawBand(ctx, x, from, to, top, bottom, color) {
  const left = Math.min(x(from), x(to));
  const right = Math.max(x(from), x(to));
  ctx.fillStyle = color;
  ctx.fillRect(left, top, Math.max(right - left, 1), bottom - top);
}

function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let value = text;
  while (value.length > 1 && ctx.measureText(`${value}…`).width > maxWidth) {
    value = value.slice(0, -1);
  }
  return `${value}…`;
}

function drawChart() {
  const canvas = el("chart");
  if (!canvas || !lastResponse) return;
  const box = el("chart-box");
  const width = Math.max(320, Math.floor(box.clientWidth));
  const hosts = lastResponse.hosts;
  const height = CHART.top + hosts.length * CHART.rowHeight + CHART.axisHeight;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const style = getComputedStyle(document.documentElement);
  const color = (name) => style.getPropertyValue(name).trim();
  const text = color("--text");
  const muted = color("--muted");
  const line = color("--line");
  const accent = color("--accent");
  const good = color("--good");
  const warn = color("--warn");
  const bad = color("--bad");
  const band = color("--band");

  const stats = lastResponse.stats;
  const offsets = hosts.filter((host) => host.best).map((host) => host.best.offset_ms);
  let lo = Math.min(0, ...offsets);
  let hi = Math.max(0, ...offsets);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    lo = -5;
    hi = 5;
  }
  const span = Math.max(hi - lo, 1);
  const narrow = width < 480;
  const plotLeft = narrow ? 80 : CHART.left;
  const plotRight = width - (narrow ? 62 : CHART.right);
  const plotWidth = Math.max(plotRight - plotLeft, 1);
  const maxTicks = Math.max(2, Math.floor(plotWidth / 52));
  const step = [5, 10, 20, 50, 100, 200, 500, 1000].find((candidate) => span / candidate <= maxTicks) ?? 1000;
  lo = Math.floor(lo / step) * step;
  hi = Math.ceil(hi / step) * step;
  if (lo === hi) hi = lo + step;

  const x = (value) => plotLeft + ((value - lo) / (hi - lo)) * (plotRight - plotLeft);
  const rowsTop = CHART.top;
  const rowsBottom = rowsTop + hosts.length * CHART.rowHeight;

  if (stats && stats.sigma_ms > 0) {
    drawBand(ctx, x, stats.avg_ms - stats.sigma_ms, stats.avg_ms + stats.sigma_ms, rowsTop, rowsBottom, band);
  }
  if (stats && stats.filtered_sigma_ms > 0) {
    drawBand(
      ctx,
      x,
      stats.filtered_avg_ms - stats.filtered_sigma_ms,
      stats.filtered_avg_ms + stats.filtered_sigma_ms,
      rowsTop,
      rowsBottom,
      band,
    );
  }

  ctx.font = "11px ui-monospace, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (let tick = lo; tick <= hi + 1e-9; tick += step) {
    const px = x(tick);
    ctx.strokeStyle = line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px, rowsTop);
    ctx.lineTo(px, rowsBottom);
    ctx.stroke();
    ctx.fillStyle = tick === 0 ? text : muted;
    ctx.fillText(`${tick > 0 ? "+" : ""}${tick}`, px, rowsBottom + 6);
  }

  ctx.strokeStyle = accent;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(x(0), rowsTop);
  ctx.lineTo(x(0), rowsBottom);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.textBaseline = "middle";
  hosts.forEach((host, index) => {
    const cy = rowsTop + index * CHART.rowHeight + CHART.rowHeight / 2;
    ctx.font = "12px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillStyle = host.best ? text : muted;
    ctx.fillText(fitText(ctx, host.name, plotLeft - 14), 4, cy);
    ctx.textAlign = "right";
    if (!host.best) {
      ctx.fillStyle = muted;
      ctx.fillText("—", width - 8, cy);
      return;
    }
    const value = host.best.offset_ms;
    const z =
      stats && stats.filtered_sigma_ms > 0
        ? (value - stats.filtered_avg_ms) / stats.filtered_sigma_ms
        : 0;
    const dot = Math.abs(z) >= 2 ? bad : Math.abs(z) >= 1 ? warn : good;
    ctx.beginPath();
    ctx.arc(x(value), cy, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = dot;
    ctx.fill();
    ctx.font = "12px ui-monospace, monospace";
    ctx.fillStyle = text;
    ctx.fillText(signed(value), width - 8, cy);
  });
}

async function init() {
  tickClock();
  setInterval(tickClock, 100);
  el("run").addEventListener("click", refresh);
  el("csv").addEventListener("click", saveCsv);
  el("extra").addEventListener("keydown", (event) => {
    if (event.key === "Enter") refresh();
  });
  new ResizeObserver(() => drawChart()).observe(el("chart-box"));
  window
    .matchMedia("(prefers-color-scheme: dark)")
    .addEventListener("change", () => drawChart());
  try {
    const os = await invoke("platform");
    if (os === "android") {
      android = true;
      el("csv").textContent = "CSV コピー";
    }
  } catch {
    // 取得できなくても CSV ボタンは残す。
  }
  try {
    servers = await invoke("default_servers");
  } catch (error) {
    el("status").textContent = `サーバー一覧の読み込みに失敗: ${error}`;
    return;
  }
  await refresh();
}

init();
