import dgram from 'node:dgram';

const NTP_UNIX_OFFSET = 2_208_988_800;
const PACKET_LEN = 48;
const ERA = 2 ** 32;
const HALF_ERA = 2 ** 31;

/** ミリ秒を NTP の 64 ビットタイムスタンプ（秒 32 + 小数 32）へ。 */
function toTimestamp(milliseconds) {
  const seconds = Math.floor(milliseconds / 1000) + NTP_UNIX_OFFSET;
  const fraction = Math.floor(((milliseconds % 1000) / 1000) * ERA);
  return { seconds: seconds >>> 0, fraction: fraction >>> 0 };
}

/** NTP のタイムスタンプをミリ秒へ。2036 年のラップ（era）を補正する。 */
function fromTimestamp(seconds, fraction, referenceMs) {
  const reference = Math.floor(referenceMs / 1000);
  let unixSeconds = seconds - NTP_UNIX_OFFSET;
  if (unixSeconds < reference - HALF_ERA) unixSeconds += ERA;
  else if (unixSeconds > reference + HALF_ERA) unixSeconds -= ERA;
  return unixSeconds * 1000 + Math.round((fraction / ERA) * 1000);
}

function readTimestamp(buffer, offset) {
  return {
    seconds: buffer.readUInt32BE(offset),
    fraction: buffer.readUInt32BE(offset + 4),
  };
}

function writeTimestamp(buffer, offset, milliseconds) {
  const timestamp = toTimestamp(milliseconds);
  buffer.writeUInt32BE(timestamp.seconds, offset);
  buffer.writeUInt32BE(timestamp.fraction, offset + 4);
}

/**
 * SNTP (RFC 4330) でサーバー時刻を取得する。
 * 応答の origin timestamp が送信値と一致するものだけを採用する。
 *
 * @param {string} host
 * @param {{ port?: number, timeoutMs?: number }} [options]
 * @returns {Promise<Date>}
 */
export function queryNtp(host, { port = 123, timeoutMs = 5_000 } = {}) {
  return new Promise((resolve, reject) => {
    const socket = dgram.createSocket('udp4');
    let settled = false;
    let timer;

    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.close();
      if (error) reject(error);
      else resolve(value);
    };

    timer = setTimeout(() => finish(new Error('NTP timeout')), timeoutMs);

    socket.on('error', (error) => finish(error));
    socket.on('message', (message) => {
      if (message.length < PACKET_LEN) return;
      if ((message[0] & 0b111) !== 4) return;

      const leap = message[0] >> 6;
      const stratum = message[1];
      const originate = readTimestamp(message, 24);
      const transmit = readTimestamp(message, 40);

      if (
        originate.seconds !== request.seconds ||
        originate.fraction !== request.fraction
      ) {
        return;
      }
      if (leap === 3) {
        finish(new Error('NTP server is not synchronized'));
        return;
      }
      if (stratum === 0) {
        const code = message
          .subarray(12, 16)
          .toString('ascii')
          .replace(/\0.*$/, '');
        finish(new Error(`NTP Kiss-o'-Death: ${code}`));
        return;
      }
      if (stratum > 15) {
        finish(new Error('NTP invalid stratum'));
        return;
      }
      if (transmit.seconds === 0 && transmit.fraction === 0) return;

      const now = Date.now();
      finish(
        null,
        new Date(fromTimestamp(transmit.seconds, transmit.fraction, now)),
      );
    });

    const request = toTimestamp(Date.now());
    const packet = Buffer.alloc(PACKET_LEN);
    packet[0] = (0 << 6) | (4 << 3) | 3; // LI=0, VN=4, mode=client
    packet.writeUInt32BE(request.seconds, 40);
    packet.writeUInt32BE(request.fraction, 44);

    socket.send(packet, port, host, (error) => {
      if (error) finish(error);
    });
  });
}
