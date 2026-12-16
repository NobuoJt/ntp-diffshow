import test from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../server.js';

function listen() {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function close(server) {
  return new Promise((resolve) => server.close(resolve));
}

test('GET / は 404 JSON を返す', async () => {
  const server = await listen();
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/`);
    const body = await res.json();
    assert.equal(res.status, 404);
    assert.ok(typeof body.error === 'string');
    assert.ok(typeof body.api_version === 'string');
  } finally {
    await close(server);
  }
});

test('GET /healthz は 200 で状態を返す', async () => {
  const server = await listen();
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/healthz`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.ok, true);
    assert.ok(typeof body.api_version === 'string');
    assert.ok(Number.isFinite(body.uptime_s));
    assert.equal(res.headers.get('cache-control'), 'no-store');
  } finally {
    await close(server);
  }
});

test('GET /v2 は host 無しで 400 を返す', async () => {
  const server = await listen();
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/v2`);
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.error, 'Host required');
  } finally {
    await close(server);
  }
});

test('未知パスは 404 を返す（API 専用）', async () => {
  const server = await listen();
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/unknown`);
    assert.equal(res.status, 404);
  } finally {
    await close(server);
  }
});

test('nobuo / ogaserve のサブドメイン Origin を許可する', async () => {
  const server = await listen();
  try {
    for (const origin of [
      'https://ntp.nobuo.pgw.jp',
      'https://ntp.ogaserve.pgw.jp',
    ]) {
      const res = await fetch(`http://127.0.0.1:${server.address().port}/healthz`, {
        headers: { Origin: origin },
      });
      assert.equal(res.status, 200, origin);
      assert.equal(res.headers.get('access-control-allow-origin'), origin);
    }
  } finally {
    await close(server);
  }
});

test('許可しない Origin は 403 JSON で拒否する', async () => {
  const server = await listen();
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/healthz`, {
      headers: { Origin: 'https://evil.example' },
    });
    const body = await res.json();
    assert.equal(res.status, 403);
    assert.equal(res.headers.get('access-control-allow-origin'), null);
    assert.match(body.error, /^CORSエラー:/);
    assert.ok(typeof body.api_version === 'string');
  } finally {
    await close(server);
  }
});
