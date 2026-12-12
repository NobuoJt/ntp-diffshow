//! ローカルの UDP サーバーを立てて、SNTP の往復計算を検証する。
//! 実ネットワークには出ない。

use std::net::{SocketAddr, UdpSocket};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, SystemTime};

use ntp_diffshow_core::{resolve, Client, Error, LeapIndicator, Mode, NtpTimestamp, Packet};

#[derive(Clone, Copy)]
struct Behavior {
    offset_ms: i64,
    stratum: u8,
    leap: LeapIndicator,
    mode: Mode,
    echo_origin: bool,
    reference_id: [u8; 4],
}

impl Behavior {
    fn normal(offset_ms: i64) -> Self {
        Self {
            offset_ms,
            stratum: 1,
            leap: LeapIndicator::NoWarning,
            mode: Mode::Server,
            echo_origin: true,
            reference_id: *b"GPS\0",
        }
    }
}

/// 応答を返すスレッドを立て、(アドレス, 応答回数) を返す。
fn spawn(behavior: Behavior) -> (SocketAddr, Arc<AtomicUsize>) {
    let socket = UdpSocket::bind("127.0.0.1:0").unwrap();
    let addr = socket.local_addr().unwrap();
    let served = Arc::new(AtomicUsize::new(0));
    let counter = Arc::clone(&served);
    thread::spawn(move || {
        socket
            .set_read_timeout(Some(Duration::from_millis(500)))
            .unwrap();
        let mut buf = [0u8; 512];
        while let Ok((len, peer)) = socket.recv_from(&mut buf) {
            let request = match Packet::decode(&buf[..len]) {
                Ok(packet) => packet,
                Err(_) => continue,
            };
            let t1 = match request.transmit_time.to_system_time(SystemTime::now()) {
                Ok(t) => t,
                Err(_) => continue,
            };
            // サーバーの時計は θ だけ進んでいるとみなす。処理時間は 0。
            let t2 = shift(t1, behavior.offset_ms);
            let t3 = t2;
            let reply = Packet {
                leap: behavior.leap,
                version: 4,
                mode: behavior.mode,
                stratum: behavior.stratum,
                poll: 0,
                precision: -20,
                root_delay: 0,
                root_dispersion: 0,
                reference_id: behavior.reference_id,
                reference_time: NtpTimestamp::from_system_time(t2),
                originate_time: if behavior.echo_origin {
                    request.transmit_time
                } else {
                    NtpTimestamp {
                        seconds: 1,
                        fraction: 1,
                    }
                },
                receive_time: NtpTimestamp::from_system_time(t2),
                transmit_time: NtpTimestamp::from_system_time(t3),
            };
            let _ = socket.send_to(&reply.encode(), peer);
            counter.fetch_add(1, Ordering::SeqCst);
        }
    });
    (addr, served)
}

fn shift(t: SystemTime, ms: i64) -> SystemTime {
    let delta = Duration::from_millis(ms.unsigned_abs());
    if ms >= 0 {
        t + delta
    } else {
        t - delta
    }
}

#[test]
fn reports_positive_offset() {
    let (addr, _) = spawn(Behavior::normal(1_234));
    let sample = Client::new()
        .timeout(Duration::from_secs(2))
        .query(addr)
        .unwrap();
    assert!(
        (sample.offset_ms() - 1_234.0).abs() < 10.0,
        "offset={}",
        sample.offset_ms()
    );
    assert!(sample.delay_ms() < 50.0, "delay={}", sample.delay_ms());
    assert_eq!(sample.stratum, 1);
    assert_eq!(sample.reference_id_label(), "GPS");
}

#[test]
fn reports_negative_offset() {
    let (addr, _) = spawn(Behavior::normal(-500));
    let sample = Client::new()
        .timeout(Duration::from_secs(2))
        .query(addr)
        .unwrap();
    assert!(
        (sample.offset_ms() + 500.0).abs() < 10.0,
        "offset={}",
        sample.offset_ms()
    );
}

#[test]
fn reports_kiss_of_death() {
    let mut behavior = Behavior::normal(0);
    behavior.stratum = 0;
    behavior.reference_id = *b"RATE";
    let (addr, _) = spawn(behavior);
    let error = Client::new()
        .timeout(Duration::from_secs(2))
        .query(addr)
        .unwrap_err();
    assert!(
        matches!(error, Error::KissOfDeath(ref code) if code == "RATE"),
        "{error}"
    );
}

#[test]
fn reports_unsynchronized() {
    let mut behavior = Behavior::normal(0);
    behavior.leap = LeapIndicator::Alarm;
    let (addr, _) = spawn(behavior);
    let error = Client::new()
        .timeout(Duration::from_secs(2))
        .query(addr)
        .unwrap_err();
    assert!(matches!(error, Error::Unsynchronized), "{error}");
}

#[test]
fn rejects_stratum_sixteen() {
    let mut behavior = Behavior::normal(0);
    behavior.stratum = 16;
    let (addr, _) = spawn(behavior);
    let error = Client::new()
        .timeout(Duration::from_secs(2))
        .query(addr)
        .unwrap_err();
    assert!(matches!(error, Error::InvalidPacket(_)), "{error}");
}

#[test]
fn ignores_response_with_wrong_origin() {
    let mut behavior = Behavior::normal(0);
    behavior.echo_origin = false;
    let (addr, _) = spawn(behavior);
    let error = Client::new()
        .timeout(Duration::from_millis(300))
        .query(addr)
        .unwrap_err();
    assert!(matches!(error, Error::Timeout), "{error}");
}

#[test]
fn takes_multiple_samples() {
    let (addr, served) = spawn(Behavior::normal(100));
    let samples = Client::new()
        .samples(3)
        .interval(Duration::from_millis(10))
        .timeout(Duration::from_secs(2))
        .query_host("127.0.0.1", addr.port())
        .unwrap();
    assert_eq!(samples.len(), 3);
    assert!(served.load(Ordering::SeqCst) >= 3);
}

#[test]
fn resolves_ipv4_loopback() {
    let addr = resolve("127.0.0.1", 123).unwrap();
    assert!(addr.is_ipv4());
}
