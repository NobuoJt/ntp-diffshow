use std::env;
use std::fs;
use std::path::PathBuf;
use std::process::ExitCode;
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use ntp_diffshow_core::{compute_stats, resolve, Client, Sample};

const USAGE: &str = "\
ntp-diffshow — NTP サーバーとの時刻差分を表示する (native)

使い方:
  ntp-diffshow [オプション] [HOST...]

オプション:
  --servers <PATH>   サーバーリスト JSON（既定: public/ntp_servers.json を探す）
  --samples <N>      サーバーごとの問い合わせ回数（既定: 1）
  --timeout <SECS>   1 回のタイムアウト秒（既定: 3、小数可）
  --interval <MS>    サンプル間の待ち時間 ms（既定: 200）
  --json             JSON で出力する
  -h, --help         このヘルプ
  -V, --version      バージョン

HOST を省略した場合は --servers の一覧を使う。
終了コード: 0 = 1 台以上成功 / 1 = 全滅 / 2 = 引数エラー
";

fn main() -> ExitCode {
    let parsed = match parse_args(env::args().skip(1)) {
        Ok(parsed) => parsed,
        Err(message) => {
            eprintln!("{message}\n\n{USAGE}");
            return ExitCode::from(2);
        }
    };
    match parsed {
        Parsed::Help => {
            print!("{USAGE}");
            ExitCode::SUCCESS
        }
        Parsed::Version => {
            println!("ntp-diffshow {}", env!("CARGO_PKG_VERSION"));
            ExitCode::SUCCESS
        }
        Parsed::Run(options) => run(options),
    }
}

enum Parsed {
    Help,
    Version,
    Run(Options),
}

struct Options {
    hosts: Vec<String>,
    servers: Option<PathBuf>,
    samples: usize,
    timeout: Duration,
    interval: Duration,
    json: bool,
}

fn parse_args(mut args: impl Iterator<Item = String>) -> Result<Parsed, String> {
    let mut options = Options {
        hosts: Vec::new(),
        servers: None,
        samples: 1,
        timeout: Duration::from_secs(3),
        interval: Duration::from_millis(200),
        json: false,
    };
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "-h" | "--help" => return Ok(Parsed::Help),
            "-V" | "--version" => return Ok(Parsed::Version),
            "--json" => options.json = true,
            "--servers" => {
                let value = args.next().ok_or("--servers に値がありません")?;
                options.servers = Some(PathBuf::from(value));
            }
            "--samples" => {
                let value = args.next().ok_or("--samples に値がありません")?;
                let parsed: usize = value
                    .parse()
                    .map_err(|_| "--samples は 1 以上の整数で指定してください")?;
                if parsed == 0 {
                    return Err("--samples は 1 以上で指定してください".into());
                }
                options.samples = parsed;
            }
            "--timeout" => {
                let value = args.next().ok_or("--timeout に値がありません")?;
                let secs: f64 = value
                    .parse()
                    .map_err(|_| "--timeout は秒（小数可）で指定してください")?;
                if !secs.is_finite() || secs <= 0.0 {
                    return Err("--timeout は 0 より大きい値で指定してください".into());
                }
                options.timeout = Duration::from_secs_f64(secs);
            }
            "--interval" => {
                let value = args.next().ok_or("--interval に値がありません")?;
                let millis: u64 = value
                    .parse()
                    .map_err(|_| "--interval は 0 以上の整数 ms で指定してください")?;
                options.interval = Duration::from_millis(millis);
            }
            other if other.starts_with('-') => {
                return Err(format!("不明なオプション: {other}"));
            }
            host => options.hosts.push(host.to_string()),
        }
    }
    Ok(Parsed::Run(options))
}

struct ServerEntry {
    name: String,
    host: String,
}

struct HostResult {
    name: String,
    host: String,
    samples: Vec<Sample>,
    error: Option<String>,
}

impl HostResult {
    /// 遅延が最小のサンプルを代表値にする（RFC 5905 の最小遅延フィルタ）。
    fn best(&self) -> Option<&Sample> {
        self.samples.iter().min_by_key(|sample| sample.delay_micros)
    }

    fn offset_ms(&self) -> Option<f64> {
        self.best().map(Sample::offset_ms)
    }
}

fn run(options: Options) -> ExitCode {
    let servers = match load_servers(&options) {
        Ok(servers) => servers,
        Err(message) => {
            eprintln!("{message}");
            return ExitCode::from(2);
        }
    };
    if servers.is_empty() {
        eprintln!("サーバーがありません。");
        return ExitCode::from(2);
    }

    let client = Client::new().timeout(options.timeout);
    let handles: Vec<_> = servers
        .into_iter()
        .map(|server| {
            let client = client.clone();
            let samples = options.samples;
            let interval = options.interval;
            thread::spawn(move || query_server(client, server, samples, interval))
        })
        .collect();
    let results: Vec<HostResult> = handles
        .into_iter()
        .map(|handle| handle.join().expect("問い合わせスレッドが落ちました"))
        .collect();

    if options.json {
        print_json(&results, &options);
    } else {
        print_table(&results, &options);
    }

    if results.iter().any(|result| result.offset_ms().is_some()) {
        ExitCode::SUCCESS
    } else {
        ExitCode::from(1)
    }
}

fn query_server(
    client: Client,
    server: ServerEntry,
    samples: usize,
    interval: Duration,
) -> HostResult {
    let mut result = HostResult {
        name: server.name,
        host: server.host.clone(),
        samples: Vec::new(),
        error: None,
    };
    let addr = match resolve(&server.host, 123) {
        Ok(addr) => addr,
        Err(error) => {
            result.error = Some(error.to_string());
            return result;
        }
    };
    for index in 0..samples {
        if index > 0 && !interval.is_zero() {
            thread::sleep(interval);
        }
        match client.query(addr) {
            Ok(sample) => result.samples.push(sample),
            Err(error) => {
                result.error = Some(error.to_string());
                break;
            }
        }
    }
    result
}

fn load_servers(options: &Options) -> Result<Vec<ServerEntry>, String> {
    if !options.hosts.is_empty() {
        return Ok(options
            .hosts
            .iter()
            .map(|host| ServerEntry {
                name: host.clone(),
                host: host.clone(),
            })
            .collect());
    }
    let path = match &options.servers {
        Some(path) => Some(path.clone()),
        None => [
            "public/ntp_servers.json",
            "../public/ntp_servers.json",
            "../../public/ntp_servers.json",
        ]
        .iter()
        .map(PathBuf::from)
        .find(|path| path.exists()),
    }
    .ok_or("サーバーリストが見つかりません。HOST か --servers を指定してください。")?;

    let text = fs::read_to_string(&path)
        .map_err(|error| format!("{} を読めません: {error}", path.display()))?;
    let value: serde_json::Value = serde_json::from_str(&text)
        .map_err(|error| format!("{} の JSON が不正です: {error}", path.display()))?;
    let items = value
        .as_array()
        .ok_or_else(|| format!("{} は配列である必要があります", path.display()))?;
    let mut servers = Vec::with_capacity(items.len());
    for item in items {
        let host = item
            .get("host")
            .and_then(|value| value.as_str())
            .ok_or_else(|| format!("{} に host が無い要素があります", path.display()))?;
        let name = item
            .get("name")
            .and_then(|value| value.as_str())
            .unwrap_or(host);
        servers.push(ServerEntry {
            name: name.to_string(),
            host: host.to_string(),
        });
    }
    Ok(servers)
}

fn print_table(results: &[HostResult], options: &Options) {
    println!(
        "{:<12} {:<28} {:>12} {:>11} {:>7} {:>4}  REF",
        "NAME", "HOST", "OFFSET(ms)", "DELAY(ms)", "STRATUM", "VN"
    );
    let mut offsets = Vec::new();
    for result in results {
        match result.best() {
            Some(sample) => {
                offsets.push(sample.offset_ms());
                println!(
                    "{:<12} {:<28} {:>+12.3} {:>11.3} {:>7} {:>4}  {}",
                    result.name,
                    result.host,
                    sample.offset_ms(),
                    sample.delay_ms(),
                    sample.stratum,
                    sample.version,
                    sample.reference_id_label()
                );
            }
            None => println!(
                "{:<12} {:<28} {:>12} {:>11} {:>7} {:>4}  -",
                result.name, result.host, "-", "-", "-", "-"
            ),
        }
    }
    for result in results.iter().filter(|result| result.error.is_some()) {
        println!(
            "! {} ({}): {}",
            result.name,
            result.host,
            result.error.as_deref().unwrap_or("")
        );
    }
    if let Some(stats) = compute_stats(&offsets) {
        println!();
        println!(
            "統計 (n={}): avg {:+.3} / σ {:.3} / 1σ内 avg {:+.3} / σ {:.3} / 最速 {:+.3} / 最遅 {:+.3} / 幅 {:.3} ms",
            offsets.len(),
            stats.avg_ms,
            stats.sigma_ms,
            stats.filtered_avg_ms,
            stats.filtered_sigma_ms,
            stats.fastest_ms,
            stats.slowest_ms,
            stats.width_ms
        );
    }
    if options.samples > 1 {
        println!("（各サーバー {} 回のうち遅延最小を採用）", options.samples);
    }
}

fn print_json(results: &[HostResult], options: &Options) {
    let offsets: Vec<f64> = results
        .iter()
        .filter_map(|result| result.offset_ms())
        .collect();
    let hosts: Vec<serde_json::Value> = results
        .iter()
        .map(|result| {
            let samples: Vec<serde_json::Value> = result.samples.iter().map(sample_json).collect();
            serde_json::json!({
                "name": result.name,
                "host": result.host,
                "ok": !result.samples.is_empty(),
                "error": result.error,
                "best": result.best().map(sample_json),
                "samples": samples,
            })
        })
        .collect();
    let stats = compute_stats(&offsets).map(|stats| {
        serde_json::json!({
            "count": offsets.len(),
            "avg_ms": round3(stats.avg_ms),
            "sigma_ms": round3(stats.sigma_ms),
            "filtered_avg_ms": round3(stats.filtered_avg_ms),
            "filtered_sigma_ms": round3(stats.filtered_sigma_ms),
            "fastest_ms": round3(stats.fastest_ms),
            "slowest_ms": round3(stats.slowest_ms),
            "width_ms": round3(stats.width_ms),
        })
    });
    let document = serde_json::json!({
        "tool": "ntp-diffshow",
        "version": env!("CARGO_PKG_VERSION"),
        "generated_at": format_utc(SystemTime::now()),
        "samples": options.samples,
        "timeout_ms": options.timeout.as_millis() as u64,
        "hosts": hosts,
        "stats": stats,
    });
    match serde_json::to_string_pretty(&document) {
        Ok(text) => println!("{text}"),
        Err(error) => eprintln!("JSON の生成に失敗しました: {error}"),
    }
}

fn sample_json(sample: &Sample) -> serde_json::Value {
    serde_json::json!({
        "offset_ms": round3(sample.offset_ms()),
        "delay_ms": round3(sample.delay_ms()),
        "stratum": sample.stratum,
        "leap": sample.leap.label(),
        "version": sample.version,
        "precision": sample.precision,
        "root_delay_ms": round3(sample.root_delay_micros as f64 / 1_000.0),
        "root_dispersion_ms": round3(sample.root_dispersion_micros as f64 / 1_000.0),
        "reference_id": sample.reference_id_label(),
        "server_time": format_utc(sample.server_time),
        "receive_time": format_utc(sample.receive_time),
        "transmit_time": format_utc(sample.transmit_time),
        "reference_time": sample.reference_time.map(format_utc),
    })
}

fn round3(value: f64) -> f64 {
    (value * 1_000.0).round() / 1_000.0
}

/// UTC の ISO 8601 表記。`chrono` を足さないための最小実装。
fn format_utc(time: SystemTime) -> String {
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

    fn unix(secs: u64) -> SystemTime {
        UNIX_EPOCH + Duration::from_secs(secs)
    }

    #[test]
    fn formats_epoch() {
        assert_eq!(format_utc(UNIX_EPOCH), "1970-01-01T00:00:00.000Z");
    }

    #[test]
    fn formats_2026_12_13() {
        assert_eq!(format_utc(unix(1_797_120_000)), "2026-12-13T00:00:00.000Z");
    }

    #[test]
    fn formats_leap_day() {
        assert_eq!(format_utc(unix(1_709_210_096)), "2024-02-29T12:34:56.000Z");
    }

    #[test]
    fn parses_defaults() {
        let parsed = parse_args(std::iter::empty::<String>()).unwrap();
        match parsed {
            Parsed::Run(options) => {
                assert_eq!(options.samples, 1);
                assert_eq!(options.timeout, Duration::from_secs(3));
                assert!(!options.json);
            }
            _ => panic!("Run を期待した"),
        }
    }

    #[test]
    fn rejects_unknown_option() {
        assert!(parse_args(["--nope".to_string()].into_iter()).is_err());
    }

    #[test]
    fn rejects_zero_samples() {
        assert!(parse_args(["--samples".to_string(), "0".to_string()].into_iter()).is_err());
    }
}
