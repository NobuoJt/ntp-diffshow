const { invoke } = window.__TAURI__.core;

const el = (id) => document.getElementById(id);

let servers = [];
let busy = false;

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
  } catch (error) {
    el("status").textContent = `失敗: ${error}`;
  } finally {
    busy = false;
    el("run").disabled = false;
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
  renderStats(response.stats);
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

async function init() {
  tickClock();
  setInterval(tickClock, 100);
  el("run").addEventListener("click", refresh);
  el("extra").addEventListener("keydown", (event) => {
    if (event.key === "Enter") refresh();
  });
  try {
    servers = await invoke("default_servers");
  } catch (error) {
    el("status").textContent = `サーバー一覧の読み込みに失敗: ${error}`;
    return;
  }
  await refresh();
}

init();
