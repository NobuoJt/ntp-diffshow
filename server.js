import express from 'express';
import cors from 'cors';
import { queryNtp } from './lib/ntp.js';
import http from 'http';
import fs from 'fs';
import { fileURLToPath } from 'url';

const app = express();

const majorVersion = 'v2'
const packageVersion = JSON.parse(fs.readFileSync('package.json', 'utf8'))["version"];

console.log(`Starting NTP API server version ${packageVersion}...`);

// 1. 完全一致で許可するドメイン
const allowedOrigins = [
  'https://ogaserve.pgw.jp',
  'http://localhost:5173',
  'https://ntp-diffshow.pages.dev',
  'https://ntp.nobuo.pgw.jp'
];

// 2. 正規表現で許可するパターン（Cloudflare Pagesのサブドメイン全般、および nobuo.pgw.jp 配下の全サブドメイン）
// https://*.ntp-diffshow.pages.dev にマッチします
const pagesDevPattern = /^https:\/\/.*\.ntp-diffshow\.pages\.dev$/;
// https://<sub>.nobuo.pgw.jp（Pages カスタムドメイン・nginx 終端）にマッチします
const nobuoPattern = /^https:\/\/[a-z0-9-]+\.nobuo\.pgw\.jp$/;
// https://<sub>.ogaserve.pgw.jp（nginx の互換エイリアス）にマッチします
const ogaservePattern = /^https:\/\/[a-z0-9-]+\.ogaserve\.pgw\.jp$/;

const corsOptions = {
  origin: (origin, callback) => {
    // curlやサーバー間通信など Origin ヘッダーがない場合、
    // または完全一致リストに含まれる場合、
    // または Cloudflare Pages のサブドメインパターンにマッチする場合を許可
    if (
      !origin ||
      allowedOrigins.includes(origin) ||
      pagesDevPattern.test(origin) ||
      nobuoPattern.test(origin) ||
      ogaservePattern.test(origin)
    ) {
      callback(null, true);
    } else {
      const error = new Error(`CORSエラー: このドメインからのアクセスは許可されていません。(${origin})`);
      error.status = 403;
      callback(error);
    }
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true
};

app.use(cors(corsOptions));

// CORS 拒否を Express 既定の 500 ではなく 403 JSON で返す。
app.use((err, _req, res, next) => {
  if (err && err.status === 403) {
    res.status(403).json({ error: err.message, api_version: packageVersion });
    return;
  }
  next(err);
});

app.get('/healthz', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ ok: true, api_version: packageVersion, uptime_s: Math.round(process.uptime()) });
});

app.get('/'+majorVersion, async (req, res) => {
  const host = req.query.host;
  if (!host) return res.status(400).json({ error: 'Host required', api_version: packageVersion });
  try {
    const time = await queryNtp(host);
    res.json({ time: time.toISOString(), host, api_version: packageVersion });
  } catch (e) {
    res.status(500).json({ error: e.message || String(e), api_version: packageVersion });
  }
});

app.get('/',async (req, res)=>{
  res.status(404).json({ error: 'Query required', api_version: packageVersion });
});

const port = 3001;

export { app };

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  http.createServer(app).listen(port, '127.0.0.1', () => {
    console.log(`NTP API server running at http://localhost:${port}`);
  });
}
