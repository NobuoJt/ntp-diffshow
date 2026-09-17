import express from 'express';
import cors from 'cors';
import { NTPClient } from 'ntpclient';
import http from 'http';
import fs from 'fs';

const app = express();

// 1. 完全一致で許可するドメイン
const allowedOrigins = [
  'https://ogaserve.pgw.jp',
  'http://localhost:5173'
];

// 2. 正規表現で許可するパターン（Cloudflare Pagesのサブドメイン全般）
// https://*.ntp-diffshow.pages.dev にマッチします
const pagesDevPattern = /^https:\/\/.*\.ntp-diffshow\.pages\.dev$/;

const corsOptions = {
  origin: (origin, callback) => {
    // curlやサーバー間通信など Origin ヘッダーがない場合、
    // または完全一致リストに含まれる場合、
    // または Cloudflare Pages のサブドメインパターンにマッチする場合を許可
    if (
      !origin ||
      allowedOrigins.includes(origin) ||
      pagesDevPattern.test(origin)
    ) {
      callback(null, true);
    } else {
      callback(new Error('CORSエラー: このドメインからのアクセスは許可されていません。'));
    }
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true
};

app.use(cors(corsOptions));

app.get('/v2', async (req, res) => {
  const host = req.query.host;
  if (!host) return res.status(400).json({ error: 'host required' });
  try {
    const client = new NTPClient(host, 123);
    const time = await client.getNetworkTime();
    res.json({ time: time.toISOString(), host });
  } catch (e) {
    res.status(500).json({ error: e.message || String(e) });
  }
});

const port = 3001;

http.createServer(app).listen(port, '0.0.0.0', () => {
  console.log(`NTP API server running at http://localhost:${port}`);
});
