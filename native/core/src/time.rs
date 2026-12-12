use std::time::{Duration, SystemTime, UNIX_EPOCH};

use crate::error::{Error, Result};

/// 1900-01-01 と 1970-01-01 の差（秒）。NTP の時刻は 1900 年起点。
pub const NTP_UNIX_OFFSET: u64 = 2_208_988_800;

const ERA: i64 = 1 << 32;
/// NTP の 32 ビット秒は 2036-02-07 に一周する。基準時刻から ±68 年で era を選ぶ。
const HALF_ERA: i64 = 1 << 31;

/// NTP の 64 ビットタイムスタンプ（秒 32 + 小数 32）。
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct NtpTimestamp {
    pub seconds: u32,
    pub fraction: u32,
}

impl NtpTimestamp {
    pub fn now() -> Self {
        Self::from_system_time(SystemTime::now())
    }

    pub fn from_system_time(t: SystemTime) -> Self {
        let d = t.duration_since(UNIX_EPOCH).unwrap_or(Duration::ZERO);
        let seconds = d.as_secs().wrapping_add(NTP_UNIX_OFFSET) as u32;
        let fraction = (((d.subsec_nanos() as u64) << 32) / 1_000_000_000) as u32;
        Self { seconds, fraction }
    }

    /// `reference` に最も近い era を選んでシステム時刻へ戻す。
    pub fn to_system_time(self, reference: SystemTime) -> Result<SystemTime> {
        let ref_unix = reference
            .duration_since(UNIX_EPOCH)
            .unwrap_or(Duration::ZERO)
            .as_secs() as i64;
        let mut unix = self.seconds as i64 - NTP_UNIX_OFFSET as i64;
        if unix < ref_unix - HALF_ERA {
            unix += ERA;
        } else if unix > ref_unix + HALF_ERA {
            unix -= ERA;
        }
        if unix < 0 {
            return Err(Error::InvalidTimestamp);
        }
        let nanos = ((self.fraction as u64 * 1_000_000_000) >> 32) as u32;
        Ok(UNIX_EPOCH + Duration::new(unix as u64, nanos))
    }

    pub fn is_zero(&self) -> bool {
        self.seconds == 0 && self.fraction == 0
    }
}

/// UTC の ISO 8601 表記（ミリ秒まで）。`chrono` を足さないための最小実装。
pub fn format_utc(time: SystemTime) -> String {
    let duration = time.duration_since(UNIX_EPOCH).unwrap_or_default();
    let secs = duration.as_secs() as i64;
    let millis = duration.subsec_millis();
    let days = secs.div_euclid(86_400);
    let second_of_day = secs.rem_euclid(86_400);
    let (year, month, day) = civil_from_days(days);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}.{millis:03}Z",
        second_of_day / 3_600,
        (second_of_day % 3_600) / 60,
        second_of_day % 60
    )
}

/// Howard Hinnant の civil_from_days。1970-01-01 を 0 とする日数から年月日へ。
fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let day_of_era = (z - era * 146_097) as u64;
    let year_of_era =
        (day_of_era - day_of_era / 1_460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let year = year_of_era as i64 + era * 400;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let month_prime = (5 * day_of_year + 2) / 153;
    let day = (day_of_year - (153 * month_prime + 2) / 5 + 1) as u32;
    let month = if month_prime < 10 {
        month_prime + 3
    } else {
        month_prime - 9
    } as u32;
    (if month <= 2 { year + 1 } else { year }, month, day)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn unix(secs: u64, nanos: u32) -> SystemTime {
        UNIX_EPOCH + Duration::new(secs, nanos)
    }

    #[test]
    fn roundtrip_keeps_microseconds() {
        let t = unix(1_700_000_000, 123_456_789);
        let back = NtpTimestamp::from_system_time(t).to_system_time(t).unwrap();
        let diff = back.duration_since(t).unwrap_or_else(|e| e.duration());
        assert!(diff < Duration::from_micros(1), "diff={diff:?}");
    }

    #[test]
    fn era_handles_2036_rollover() {
        // 2036-02-07T06:28:16Z。NTP の秒は 0 に戻る。
        let ts = NtpTimestamp {
            seconds: 0,
            fraction: 0,
        };
        let reference = unix(1_800_000_000, 0); // 2027 年ごろ
        let t = ts.to_system_time(reference).unwrap();
        assert_eq!(t, unix(2_085_978_496, 0));
    }

    #[test]
    fn era_roundtrip_after_2036() {
        let t = unix(2_200_000_000, 500_000_000);
        let ts = NtpTimestamp::from_system_time(t);
        assert!(ts.seconds < NTP_UNIX_OFFSET as u32);
        let back = ts.to_system_time(t).unwrap();
        let diff = back.duration_since(t).unwrap_or_else(|e| e.duration());
        assert!(diff < Duration::from_micros(1), "diff={diff:?}");
    }

    #[test]
    fn half_second_fraction() {
        let ts = NtpTimestamp {
            seconds: 3_900_000_000,
            fraction: 1 << 31,
        };
        let t = ts.to_system_time(unix(1_700_000_000, 0)).unwrap();
        assert_eq!(t, unix(1_691_011_200, 500_000_000));
    }

    #[test]
    fn formats_epoch() {
        assert_eq!(format_utc(UNIX_EPOCH), "1970-01-01T00:00:00.000Z");
    }

    #[test]
    fn formats_2026_12_13() {
        assert_eq!(
            format_utc(unix(1_797_120_000, 0)),
            "2026-12-13T00:00:00.000Z"
        );
    }

    #[test]
    fn formats_leap_day() {
        assert_eq!(
            format_utc(unix(1_709_210_096, 0)),
            "2024-02-29T12:34:56.000Z"
        );
    }

    #[test]
    fn formats_milliseconds() {
        assert_eq!(
            format_utc(unix(1_797_120_000, 123_000_000)),
            "2026-12-13T00:00:00.123Z"
        );
    }
}
