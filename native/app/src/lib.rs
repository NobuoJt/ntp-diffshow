use std::time::{Duration, SystemTime, UNIX_EPOCH};

use ntp_diffshow_core::{compute_stats, format_utc, resolve, Client, Sample};
use serde::{Deserialize, Serialize};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_dialog::DialogExt;

/// Web 版と同じサーバー一覧をビルド時に埋め込む。
const SERVERS_JSON: &str = include_str!("../../../public/ntp_servers.json");

/// Rust 依存クレートのライセンス一覧（`native/licenses.sh` で生成）。
const THIRD_PARTY_LICENSES: &str = include_str!("../../third-party-licenses.txt");

#[derive(Clone, Debug, Deserialize, Serialize)]
struct ServerEntry {
    name: String,
    host: String,
}

#[derive(Clone, Debug, Serialize)]
struct SampleDto {
    offset_ms: f64,
    delay_ms: f64,
    delay_micros: u64,
    stratum: u8,
    version: u8,
    leap: String,
    precision: i8,
    reference_id: String,
    server_time_ms: i64,
    ntp_time: String,
}

#[derive(Debug, Serialize)]
struct HostResult {
    name: String,
    host: String,
    ok: bool,
    error: Option<String>,
    best: Option<SampleDto>,
    samples: Vec<SampleDto>,
}

#[derive(Debug, Serialize)]
struct StatsDto {
    count: usize,
    avg_ms: f64,
    sigma_ms: f64,
    filtered_avg_ms: f64,
    filtered_sigma_ms: f64,
    fastest_ms: f64,
    slowest_ms: f64,
    width_ms: f64,
}

#[derive(Debug, Serialize)]
struct QueryResponse {
    hosts: Vec<HostResult>,
    stats: Option<StatsDto>,
    csv: String,
}

#[tauri::command]
fn platform() -> &'static str {
    std::env::consts::OS
}

#[tauri::command]
fn version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

#[tauri::command]
fn third_party_licenses() -> &'static str {
    THIRD_PARTY_LICENSES
}

#[tauri::command]
fn default_servers() -> Vec<ServerEntry> {
    parse_servers(SERVERS_JSON)
}

/// サーバーごとに別スレッドで問い合わせる。UI を止めないため blocking pool で動かす。
#[tauri::command]
async fn query_servers(hosts: Vec<ServerEntry>, samples: usize, timeout_ms: u64) -> QueryResponse {
    tauri::async_runtime::spawn_blocking(move || run_queries(hosts, samples, timeout_ms))
        .await
        .unwrap_or_else(|_| QueryResponse {
            hosts: Vec::new(),
            stats: None,
            csv: String::new(),
        })
}

fn run_queries(servers: Vec<ServerEntry>, samples: usize, timeout_ms: u64) -> QueryResponse {
    let client = Client::new().timeout(Duration::from_millis(timeout_ms.max(1)));
    let handles: Vec<_> = servers
        .into_iter()
        .map(|server| {
            let client = client.clone();
            std::thread::spawn(move || query_one(client, server, samples))
        })
        .collect();
    let hosts: Vec<HostResult> = handles
        .into_iter()
        .map(|handle| {
            handle.join().unwrap_or_else(|_| HostResult {
                name: "?".into(),
                host: "?".into(),
                ok: false,
                error: Some("問い合わせスレッドが落ちました".into()),
                best: None,
                samples: Vec::new(),
            })
        })
        .collect();
    let offsets: Vec<f64> = hosts
        .iter()
        .filter_map(|host| host.best.as_ref().map(|sample| sample.offset_ms))
        .collect();
    let stats = compute_stats(&offsets).map(|stats| StatsDto {
        count: offsets.len(),
        avg_ms: round3(stats.avg_ms),
        sigma_ms: round3(stats.sigma_ms),
        filtered_avg_ms: round3(stats.filtered_avg_ms),
        filtered_sigma_ms: round3(stats.filtered_sigma_ms),
        fastest_ms: round3(stats.fastest_ms),
        slowest_ms: round3(stats.slowest_ms),
        width_ms: round3(stats.width_ms),
    });
    let csv = build_csv(&hosts, stats.as_ref());
    QueryResponse { hosts, stats, csv }
}

fn query_one(client: Client, server: ServerEntry, samples: usize) -> HostResult {
    let mut result = HostResult {
        name: server.name,
        host: server.host.clone(),
        ok: false,
        error: None,
        best: None,
        samples: Vec::new(),
    };
    let addr = match resolve(&server.host, 123) {
        Ok(addr) => addr,
        Err(error) => {
            result.error = Some(error.to_string());
            return result;
        }
    };
    for index in 0..samples.max(1) {
        if index > 0 {
            std::thread::sleep(Duration::from_millis(150));
        }
        match client.query(addr) {
            Ok(sample) => result.samples.push(sample_dto(&sample)),
            Err(error) => {
                result.error = Some(error.to_string());
                break;
            }
        }
    }
    result.best = result
        .samples
        .iter()
        .min_by_key(|sample| sample.delay_micros)
        .cloned();
    result.ok = result.best.is_some();
    result
}

fn sample_dto(sample: &Sample) -> SampleDto {
    SampleDto {
        offset_ms: round3(sample.offset_ms()),
        delay_ms: round3(sample.delay_ms()),
        delay_micros: sample.delay_micros,
        stratum: sample.stratum,
        version: sample.version,
        leap: sample.leap.label().to_string(),
        precision: sample.precision,
        reference_id: sample.reference_id_label(),
        server_time_ms: unix_ms(sample.server_time),
        ntp_time: format_utc(sample.server_time),
    }
}

/// Web 版の CSV に、native で取れる遅延・stratum などを足したもの。
fn build_csv(hosts: &[HostResult], stats: Option<&StatsDto>) -> String {
    let mut out = String::from(
        "name,host,ntp_time,offset_ms,delay_ms,stratum,version,leap,precision,reference_id,dev_ms,sigma,filtered_dev_ms,filtered_sigma,error\n",
    );
    for host in hosts {
        let mut fields = vec![host.name.clone(), host.host.clone()];
        if let Some(sample) = &host.best {
            let (dev, sigma, filtered_dev, filtered_sigma) = match stats {
                Some(stats) => {
                    let dev = sample.offset_ms - stats.avg_ms;
                    let filtered_dev = sample.offset_ms - stats.filtered_avg_ms;
                    (
                        dev,
                        if stats.sigma_ms > 0.0 {
                            dev / stats.sigma_ms
                        } else {
                            0.0
                        },
                        filtered_dev,
                        if stats.filtered_sigma_ms > 0.0 {
                            filtered_dev / stats.filtered_sigma_ms
                        } else {
                            0.0
                        },
                    )
                }
                None => (0.0, 0.0, 0.0, 0.0),
            };
            fields.push(sample.ntp_time.clone());
            fields.push(format!("{:.3}", sample.offset_ms));
            fields.push(format!("{:.3}", sample.delay_ms));
            fields.push(sample.stratum.to_string());
            fields.push(sample.version.to_string());
            fields.push(sample.leap.clone());
            fields.push(sample.precision.to_string());
            fields.push(sample.reference_id.clone());
            fields.push(format!("{dev:.3}"));
            fields.push(format!("{sigma:.3}"));
            fields.push(format!("{filtered_dev:.3}"));
            fields.push(format!("{filtered_sigma:.3}"));
        } else {
            fields.extend(vec![String::new(); 12]);
        }
        fields.push(host.error.clone().unwrap_or_default());
        let line: Vec<String> = fields.iter().map(|field| csv_field(field)).collect();
        out.push_str(&line.join(","));
        out.push('\n');
    }
    out
}

fn csv_field(value: &str) -> String {
    if value.contains(',') || value.contains('"') || value.contains('\n') || value.contains('\r') {
        format!("\"{}\"", value.replace('"', "\"\""))
    } else {
        value.to_string()
    }
}

/// CSV をクリップボードへ入れ、読み戻して一致を確認する。戻り値は文字数。
#[tauri::command]
fn copy_csv(app: tauri::AppHandle, contents: String) -> Result<usize, String> {
    let clipboard = app.clipboard();
    clipboard
        .write_text(contents.clone())
        .map_err(|error| error.to_string())?;
    let read = clipboard.read_text().map_err(|error| error.to_string())?;
    if read != contents {
        return Err("クリップボードの読み戻しが一致しません".to_string());
    }
    Ok(contents.chars().count())
}

/// 保存ダイアログを出して CSV を書き出す。キャンセル時は `None`。
#[tauri::command]
async fn save_csv(app: tauri::AppHandle, contents: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let chosen = app
            .dialog()
            .file()
            .add_filter("CSV", &["csv"])
            .set_file_name("ntp-diffshow.csv")
            .blocking_save_file();
        let Some(file_path) = chosen else {
            return Ok(None);
        };
        let Some(path) = file_path.as_path() else {
            return Err("保存先をパスとして解釈できません".to_string());
        };
        std::fs::write(path, contents).map_err(|error| error.to_string())?;
        Ok(Some(path.display().to_string()))
    })
    .await
    .map_err(|error| error.to_string())?
}

fn parse_servers(json: &str) -> Vec<ServerEntry> {
    serde_json::from_str(json).unwrap_or_default()
}

fn round3(value: f64) -> f64 {
    (value * 1_000.0).round() / 1_000.0
}

fn unix_ms(time: SystemTime) -> i64 {
    time.duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

/// デスクトップと Android の共通エントリポイント。
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .invoke_handler(tauri::generate_handler![
            platform,
            version,
            third_party_licenses,
            default_servers,
            query_servers,
            save_csv,
            copy_csv
        ])
        .run(tauri::generate_context!())
        .expect("Tauri の起動に失敗しました");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bundled_server_list_is_readable() {
        let servers = parse_servers(SERVERS_JSON);
        assert!(servers.len() >= 10, "servers={}", servers.len());
        assert!(servers.iter().all(|server| !server.host.is_empty()));
    }

    #[test]
    fn rounds_to_milliseconds() {
        assert_eq!(round3(1.234_56), 1.235);
        assert_eq!(round3(-1.234_44), -1.234);
    }

    fn sample(offset_ms: f64) -> SampleDto {
        SampleDto {
            offset_ms,
            delay_ms: 1.5,
            delay_micros: 1_500,
            stratum: 2,
            version: 4,
            leap: "正常".into(),
            precision: -20,
            reference_id: "192.0.2.1".into(),
            server_time_ms: 1_797_120_000_000,
            ntp_time: "2026-12-13T00:00:00.000Z".into(),
        }
    }

    #[test]
    fn csv_has_header_and_row() {
        let hosts = vec![HostResult {
            name: "A".into(),
            host: "a.example".into(),
            ok: true,
            error: None,
            best: Some(sample(1.234)),
            samples: Vec::new(),
        }];
        let csv = build_csv(&hosts, None);
        let lines: Vec<&str> = csv.lines().collect();
        assert_eq!(lines.len(), 2);
        assert!(lines[0].starts_with("name,host,ntp_time,offset_ms,delay_ms"));
        assert!(lines[1].starts_with("A,a.example,2026-12-13T00:00:00.000Z,1.234,1.500,2,4,"));
    }

    #[test]
    fn csv_quotes_commas_and_quotes() {
        let hosts = vec![HostResult {
            name: "a,b".into(),
            host: "h".into(),
            ok: false,
            error: Some("err,\"x\"".into()),
            best: None,
            samples: Vec::new(),
        }];
        let csv = build_csv(&hosts, None);
        assert!(csv.contains("\"a,b\""));
        assert!(csv.contains("\"err,\"\"x\"\"\""));
    }

    #[test]
    fn csv_uses_stats_for_deviation() {
        let hosts = vec![HostResult {
            name: "A".into(),
            host: "h".into(),
            ok: true,
            error: None,
            best: Some(sample(2.0)),
            samples: Vec::new(),
        }];
        let stats = StatsDto {
            count: 1,
            avg_ms: 1.0,
            sigma_ms: 1.0,
            filtered_avg_ms: 1.0,
            filtered_sigma_ms: 1.0,
            fastest_ms: 2.0,
            slowest_ms: 2.0,
            width_ms: 0.0,
        };
        let csv = build_csv(&hosts, Some(&stats));
        assert!(csv.contains(",192.0.2.1,1.000,1.000,1.000,1.000,"), "{csv}");
    }
}
