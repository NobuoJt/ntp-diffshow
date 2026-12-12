#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::time::{Duration, SystemTime, UNIX_EPOCH};

use ntp_diffshow_core::{compute_stats, resolve, Client, Sample};
use serde::{Deserialize, Serialize};

/// Web 版と同じサーバー一覧をビルド時に埋め込む。
const SERVERS_JSON: &str = include_str!("../../../public/ntp_servers.json");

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
    QueryResponse { hosts, stats }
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
    }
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

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![default_servers, query_servers])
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
}
