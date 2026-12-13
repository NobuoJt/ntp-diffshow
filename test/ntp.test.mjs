import test from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';

import { queryNtp } from '../lib/ntp.js';

const NTP_UNIX_OFFSET = 2_208_988_800;

function writeTimestamp(buffer, offset, milliseconds) {
  const seconds = Math.floor(milliseconds / 1000) + NTP_UNIX_OFFSET;
  const fraction = Math.floor(((milliseconds % 1000) / 1000) * 2 ** 32);
  buffer.writeUInt32BE(seconds >>> 0, offset);
  buffer.writeUInt32BE(fraction >>> 0, offset + 4);
}

function startMock({
  offsetMs = 0,
  stratum = 1,
  leap = 0,
  echoOrigin = true,
  silent = false,
  referenceId = 'GPS',
} = {}) {
  return new Promise((resolve) => {
    const socket = dgram.createSocket('udp4');
    socket.on('message', (message, rinfo) => {
      if (silent) return;
      const reply = Buffer.alloc(48);
      reply[0] = (leap << 6) | (4 << 3) | 4;
      reply[1] = stratum;
      reply.write(referenceId.padEnd(4, '\0').slice(0, 4), 12, 'ascii');
      if (echoOrigin) message.copy(reply, 24, 40, 48);
      const now = Date.now() + offsetMs;
      writeTimestamp(reply, 32, now);
      writeTimestamp(reply, 40, now);
      socket.send(reply, rinfo.port, rinfo.address);
    });
    socket.bind(0, '127.0.0.1', () =>
      resolve({ socket, port: socket.address().port }),
    );
  });
}

test('サーバー時刻を返す', async () => {
  const { socket, port } = await startMock({ offsetMs: 1234 });
  try {
    const before = Date.now();
    const time = await queryNtp('127.0.0.1', { port, timeoutMs: 2000 });
    const expected = before + 1234;
    assert.ok(
      Math.abs(time.getTime() - expected) < 2000,
      `${time.getTime()} vs ${expected}`,
    );
  } finally {
    socket.close();
  }
});

test('応答が無ければタイムアウトする', async () => {
  const { socket, port } = await startMock({ silent: true });
  try {
    await assert.rejects(
      queryNtp('127.0.0.1', { port, timeoutMs: 200 }),
      /timeout/,
    );
  } finally {
    socket.close();
  }
});

test('origin が一致しない応答は無視する', async () => {
  const { socket, port } = await startMock({ echoOrigin: false });
  try {
    await assert.rejects(
      queryNtp('127.0.0.1', { port, timeoutMs: 200 }),
      /timeout/,
    );
  } finally {
    socket.close();
  }
});

test("Kiss-o'-Death をエラーにする", async () => {
  const { socket, port } = await startMock({
    stratum: 0,
    referenceId: 'RATE',
  });
  try {
    await assert.rejects(
      queryNtp('127.0.0.1', { port, timeoutMs: 2000 }),
      /Kiss-o'-Death: RATE/,
    );
  } finally {
    socket.close();
  }
});

test('未同期（LI=3）をエラーにする', async () => {
  const { socket, port } = await startMock({ leap: 3 });
  try {
    await assert.rejects(
      queryNtp('127.0.0.1', { port, timeoutMs: 2000 }),
      /not synchronized/,
    );
  } finally {
    socket.close();
  }
});
