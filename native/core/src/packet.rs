use crate::error::{Error, Result};
use crate::time::NtpTimestamp;

/// SNTP のパケット長。
pub const PACKET_LEN: usize = 48;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LeapIndicator {
    NoWarning,
    LastMinute61,
    LastMinute59,
    Alarm,
}

impl LeapIndicator {
    pub fn from_bits(bits: u8) -> Self {
        match bits & 0b11 {
            0 => LeapIndicator::NoWarning,
            1 => LeapIndicator::LastMinute61,
            2 => LeapIndicator::LastMinute59,
            _ => LeapIndicator::Alarm,
        }
    }

    pub fn bits(self) -> u8 {
        match self {
            LeapIndicator::NoWarning => 0,
            LeapIndicator::LastMinute61 => 1,
            LeapIndicator::LastMinute59 => 2,
            LeapIndicator::Alarm => 3,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            LeapIndicator::NoWarning => "正常",
            LeapIndicator::LastMinute61 => "うるう秒 +1",
            LeapIndicator::LastMinute59 => "うるう秒 -1",
            LeapIndicator::Alarm => "未同期",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mode {
    Reserved,
    SymmetricActive,
    SymmetricPassive,
    Client,
    Server,
    Broadcast,
    Control,
    Private,
}

impl Mode {
    pub fn from_bits(bits: u8) -> Self {
        match bits & 0b111 {
            0 => Mode::Reserved,
            1 => Mode::SymmetricActive,
            2 => Mode::SymmetricPassive,
            3 => Mode::Client,
            4 => Mode::Server,
            5 => Mode::Broadcast,
            6 => Mode::Control,
            _ => Mode::Private,
        }
    }

    pub fn bits(self) -> u8 {
        match self {
            Mode::Reserved => 0,
            Mode::SymmetricActive => 1,
            Mode::SymmetricPassive => 2,
            Mode::Client => 3,
            Mode::Server => 4,
            Mode::Broadcast => 5,
            Mode::Control => 6,
            Mode::Private => 7,
        }
    }
}

/// 48 バイトの SNTP パケット。root delay / dispersion は 16.16 固定小数点の生値で持つ。
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Packet {
    pub leap: LeapIndicator,
    pub version: u8,
    pub mode: Mode,
    pub stratum: u8,
    pub poll: i8,
    pub precision: i8,
    pub root_delay: i32,
    pub root_dispersion: u32,
    pub reference_id: [u8; 4],
    pub reference_time: NtpTimestamp,
    pub originate_time: NtpTimestamp,
    pub receive_time: NtpTimestamp,
    pub transmit_time: NtpTimestamp,
}

impl Packet {
    /// クライアントからの問い合わせパケット。
    pub fn request(version: u8, transmit: NtpTimestamp) -> Self {
        Self {
            leap: LeapIndicator::NoWarning,
            version,
            mode: Mode::Client,
            stratum: 0,
            poll: 0,
            precision: 0,
            root_delay: 0,
            root_dispersion: 0,
            reference_id: [0; 4],
            reference_time: NtpTimestamp::default(),
            originate_time: NtpTimestamp::default(),
            receive_time: NtpTimestamp::default(),
            transmit_time: transmit,
        }
    }

    pub fn encode(&self) -> [u8; PACKET_LEN] {
        let mut buf = [0u8; PACKET_LEN];
        buf[0] = (self.leap.bits() << 6) | ((self.version & 0b111) << 3) | self.mode.bits();
        buf[1] = self.stratum;
        buf[2] = self.poll as u8;
        buf[3] = self.precision as u8;
        buf[4..8].copy_from_slice(&self.root_delay.to_be_bytes());
        buf[8..12].copy_from_slice(&self.root_dispersion.to_be_bytes());
        buf[12..16].copy_from_slice(&self.reference_id);
        buf[16..24].copy_from_slice(&ts_bytes(self.reference_time));
        buf[24..32].copy_from_slice(&ts_bytes(self.originate_time));
        buf[32..40].copy_from_slice(&ts_bytes(self.receive_time));
        buf[40..48].copy_from_slice(&ts_bytes(self.transmit_time));
        buf
    }

    pub fn decode(buf: &[u8]) -> Result<Self> {
        if buf.len() < PACKET_LEN {
            return Err(Error::InvalidPacket("48 バイト未満"));
        }
        let b0 = buf[0];
        Ok(Self {
            leap: LeapIndicator::from_bits(b0 >> 6),
            version: (b0 >> 3) & 0b111,
            mode: Mode::from_bits(b0 & 0b111),
            stratum: buf[1],
            poll: buf[2] as i8,
            precision: buf[3] as i8,
            root_delay: i32::from_be_bytes([buf[4], buf[5], buf[6], buf[7]]),
            root_dispersion: u32::from_be_bytes([buf[8], buf[9], buf[10], buf[11]]),
            reference_id: [buf[12], buf[13], buf[14], buf[15]],
            reference_time: ts_from(&buf[16..24]),
            originate_time: ts_from(&buf[24..32]),
            receive_time: ts_from(&buf[32..40]),
            transmit_time: ts_from(&buf[40..48]),
        })
    }

    pub fn root_delay_micros(&self) -> i64 {
        ((self.root_delay as i64) * 1_000_000) >> 16
    }

    pub fn root_dispersion_micros(&self) -> u32 {
        (((self.root_dispersion as u64) * 1_000_000) >> 16) as u32
    }

    /// stratum 1 は ASCII の参照時計名、stratum 2 以上は IPv4 表記。
    pub fn reference_id_label(&self) -> String {
        reference_id_label(self.stratum, self.reference_id)
    }
}

/// stratum 1 は ASCII の参照時計名、stratum 2 以上は IPv4 表記。
pub fn reference_id_label(stratum: u8, id: [u8; 4]) -> String {
    if stratum <= 1 {
        let text: String = id
            .iter()
            .map(|&c| if c.is_ascii_graphic() { c as char } else { '.' })
            .collect();
        text.trim_end_matches('.').to_string()
    } else {
        format!("{}.{}.{}.{}", id[0], id[1], id[2], id[3])
    }
}

fn ts_bytes(ts: NtpTimestamp) -> [u8; 8] {
    let mut buf = [0u8; 8];
    buf[0..4].copy_from_slice(&ts.seconds.to_be_bytes());
    buf[4..8].copy_from_slice(&ts.fraction.to_be_bytes());
    buf
}

fn ts_from(buf: &[u8]) -> NtpTimestamp {
    NtpTimestamp {
        seconds: u32::from_be_bytes([buf[0], buf[1], buf[2], buf[3]]),
        fraction: u32::from_be_bytes([buf[4], buf[5], buf[6], buf[7]]),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_packet() -> Packet {
        Packet {
            leap: LeapIndicator::LastMinute61,
            version: 4,
            mode: Mode::Server,
            stratum: 2,
            poll: 6,
            precision: -23,
            root_delay: 0x0000_8000,
            root_dispersion: 0x0001_0000,
            reference_id: [192, 0, 2, 1],
            reference_time: NtpTimestamp {
                seconds: 1,
                fraction: 2,
            },
            originate_time: NtpTimestamp {
                seconds: 3,
                fraction: 4,
            },
            receive_time: NtpTimestamp {
                seconds: 5,
                fraction: 6,
            },
            transmit_time: NtpTimestamp {
                seconds: 7,
                fraction: 8,
            },
        }
    }

    #[test]
    fn roundtrip() {
        let packet = sample_packet();
        assert_eq!(Packet::decode(&packet.encode()).unwrap(), packet);
    }

    #[test]
    fn rejects_short_packet() {
        assert!(matches!(
            Packet::decode(&[0u8; 47]),
            Err(Error::InvalidPacket(_))
        ));
    }

    #[test]
    fn decodes_header_bits() {
        let packet = Packet::decode(&sample_packet().encode()).unwrap();
        assert_eq!(packet.leap, LeapIndicator::LastMinute61);
        assert_eq!(packet.version, 4);
        assert_eq!(packet.mode, Mode::Server);
        assert_eq!(packet.stratum, 2);
        assert_eq!(packet.precision, -23);
    }

    #[test]
    fn reference_id_is_ascii_for_stratum_one() {
        let mut packet = sample_packet();
        packet.stratum = 1;
        packet.reference_id = *b"GPS\0";
        assert_eq!(packet.reference_id_label(), "GPS");
    }

    #[test]
    fn reference_id_is_ipv4_for_stratum_two() {
        assert_eq!(sample_packet().reference_id_label(), "192.0.2.1");
    }

    #[test]
    fn root_fields_are_16_16() {
        let packet = sample_packet();
        assert_eq!(packet.root_delay_micros(), 500_000);
        assert_eq!(packet.root_dispersion_micros(), 1_000_000);
    }

    #[test]
    fn request_is_client_mode() {
        let packet = Packet::request(4, NtpTimestamp::default());
        assert_eq!(packet.mode, Mode::Client);
        assert_eq!(packet.version, 4);
        assert_eq!(packet.stratum, 0);
    }
}
