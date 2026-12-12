use std::net::{Ipv4Addr, Ipv6Addr, SocketAddr, SocketAddrV6, ToSocketAddrs, UdpSocket};
use std::time::{Duration, Instant, SystemTime};

use crate::error::{Error, Result};
use crate::packet::{LeapIndicator, Mode, Packet, PACKET_LEN};
use crate::time::NtpTimestamp;

/// 1 回の問い合わせ結果。
#[derive(Clone, Copy, Debug)]
pub struct Sample {
    /// サーバー時刻 − ローカル時刻（マイクロ秒）。正ならローカルが遅れている。
    pub offset_micros: i64,
    /// 往復遅延（マイクロ秒）。
    pub delay_micros: u64,
    /// サーバーが応答を送った時刻（T3）。
    pub server_time: SystemTime,
    pub originate_time: SystemTime,
    pub receive_time: SystemTime,
    pub transmit_time: SystemTime,
    pub reference_time: Option<SystemTime>,
    pub stratum: u8,
    pub leap: LeapIndicator,
    pub version: u8,
    pub precision: i8,
    pub root_delay_micros: i64,
    pub root_dispersion_micros: u32,
    pub reference_id: [u8; 4],
}

impl Sample {
    pub fn offset_ms(&self) -> f64 {
        self.offset_micros as f64 / 1_000.0
    }

    pub fn delay_ms(&self) -> f64 {
        self.delay_micros as f64 / 1_000.0
    }

    pub fn reference_id_label(&self) -> String {
        crate::packet::reference_id_label(self.stratum, self.reference_id)
    }
}

/// SNTP クライアント。既定は 3 秒タイムアウト・1 サンプル。
#[derive(Clone, Debug)]
pub struct Client {
    timeout: Duration,
    samples: usize,
    interval: Duration,
    version: u8,
}

impl Default for Client {
    fn default() -> Self {
        Self {
            timeout: Duration::from_secs(3),
            samples: 1,
            interval: Duration::from_millis(200),
            version: 4,
        }
    }
}

impl Client {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn timeout(mut self, timeout: Duration) -> Self {
        self.timeout = timeout;
        self
    }

    pub fn samples(mut self, samples: usize) -> Self {
        self.samples = samples.max(1);
        self
    }

    pub fn interval(mut self, interval: Duration) -> Self {
        self.interval = interval;
        self
    }

    pub fn version(mut self, version: u8) -> Self {
        self.version = version.clamp(1, 4);
        self
    }

    pub fn sample_count(&self) -> usize {
        self.samples
    }

    /// 1 回だけ問い合わせる。応答が壊れている / origin が違う場合は、
    /// タイムアウトまで読み捨てる（オフパス攻撃対策）。
    pub fn query(&self, addr: SocketAddr) -> Result<Sample> {
        let bind: SocketAddr = if addr.is_ipv4() {
            SocketAddr::from((Ipv4Addr::UNSPECIFIED, 0))
        } else {
            SocketAddr::V6(SocketAddrV6::new(Ipv6Addr::UNSPECIFIED, 0, 0, 0))
        };
        let socket = UdpSocket::bind(bind)?;
        socket.connect(addr)?;

        let t1 = SystemTime::now();
        let request = Packet::request(self.version, NtpTimestamp::from_system_time(t1));
        socket.send(&request.encode())?;

        let deadline = Instant::now() + self.timeout;
        let mut buf = [0u8; PACKET_LEN * 2];
        loop {
            let now = Instant::now();
            if now >= deadline {
                return Err(Error::Timeout);
            }
            socket.set_read_timeout(Some(deadline - now))?;
            let len = match socket.recv(&mut buf) {
                Ok(len) => len,
                Err(e) => return Err(Error::from(e)),
            };
            let t4 = SystemTime::now();
            let packet = match Packet::decode(&buf[..len]) {
                Ok(packet) => packet,
                // 48 バイト未満・壊れたパケットは読み捨てる。
                Err(_) => continue,
            };
            if packet.mode != Mode::Server || packet.originate_time != request.transmit_time {
                // なりすまし・別クライアント宛の応答は捨てて待ち続ける。
                continue;
            }
            return self.evaluate(packet, t1, t4);
        }
    }

    /// ホスト名を解決し、指定回数だけ問い合わせる。途中で失敗したらそのエラーを返す。
    pub fn query_host(&self, host: &str, port: u16) -> Result<Vec<Sample>> {
        let addr = resolve(host, port)?;
        let mut out = Vec::with_capacity(self.samples);
        for i in 0..self.samples {
            if i > 0 && !self.interval.is_zero() {
                std::thread::sleep(self.interval);
            }
            out.push(self.query(addr)?);
        }
        Ok(out)
    }

    fn evaluate(&self, packet: Packet, t1: SystemTime, t4: SystemTime) -> Result<Sample> {
        if packet.version == 0 || packet.version > 4 {
            return Err(Error::InvalidPacket("version が 1..4 の範囲外"));
        }
        if packet.leap == LeapIndicator::Alarm {
            return Err(Error::Unsynchronized);
        }
        if packet.stratum == 0 {
            return Err(Error::KissOfDeath(packet.reference_id_label()));
        }
        if packet.stratum > 15 {
            return Err(Error::InvalidPacket("stratum が 16 以上"));
        }
        if packet.receive_time.is_zero() || packet.transmit_time.is_zero() {
            return Err(Error::InvalidPacket("サーバーのタイムスタンプが 0"));
        }

        let t2 = packet.receive_time.to_system_time(t4)?;
        let t3 = packet.transmit_time.to_system_time(t4)?;
        let offset_micros = (diff_micros(t2, t1) + diff_micros(t3, t4)) / 2;
        let delay_micros = (diff_micros(t4, t1) - diff_micros(t3, t2)).max(0) as u64;

        Ok(Sample {
            offset_micros,
            delay_micros,
            server_time: t3,
            originate_time: t1,
            receive_time: t2,
            transmit_time: t3,
            reference_time: if packet.reference_time.is_zero() {
                None
            } else {
                packet.reference_time.to_system_time(t4).ok()
            },
            stratum: packet.stratum,
            leap: packet.leap,
            version: packet.version,
            precision: packet.precision,
            root_delay_micros: packet.root_delay_micros(),
            root_dispersion_micros: packet.root_dispersion_micros(),
            reference_id: packet.reference_id,
        })
    }
}

/// ホスト名を解決する。IPv6 のグローバルアドレスを持たない環境向けに、
/// A レコードがあれば IPv4 を優先する。
pub fn resolve(host: &str, port: u16) -> Result<SocketAddr> {
    let addrs: Vec<SocketAddr> = (host, port)
        .to_socket_addrs()
        .map_err(|_| Error::Resolve(host.to_string()))?
        .collect();
    addrs
        .iter()
        .find(|addr| addr.is_ipv4())
        .or_else(|| addrs.first())
        .copied()
        .ok_or_else(|| Error::Resolve(host.to_string()))
}

fn diff_micros(a: SystemTime, b: SystemTime) -> i64 {
    let micros = |d: Duration| d.as_micros().min(i64::MAX as u128) as i64;
    match a.duration_since(b) {
        Ok(d) => micros(d),
        Err(e) => -micros(e.duration()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::UNIX_EPOCH;

    #[test]
    fn diff_micros_is_signed() {
        let base = UNIX_EPOCH + Duration::from_secs(10);
        let later = base + Duration::from_micros(1_500);
        assert_eq!(diff_micros(later, base), 1_500);
        assert_eq!(diff_micros(base, later), -1_500);
    }

    #[test]
    fn resolve_prefers_ipv4() {
        let addr = resolve("localhost", 123).unwrap();
        assert!(addr.is_ipv4(), "localhost は IPv4 を優先する: {addr}");
    }
}
