//! NTP Diffshow のコア。SNTP (RFC 4330) の問い合わせと差分統計だけを持つ。
//!
//! UI には依存しない。PC (Tauri) と Android (Kotlin/JNI) の両方から使う前提。
//! 依存クレートはゼロ。

mod client;
mod error;
mod packet;
mod stats;
mod time;

pub use client::{resolve, Client, Sample};
pub use error::{Error, Result};
pub use packet::{reference_id_label, LeapIndicator, Mode, Packet, PACKET_LEN};
pub use stats::{compute_stats, Stats};
pub use time::{format_utc, NtpTimestamp, NTP_UNIX_OFFSET};
