/// サーバー間の差分（ms）の統計。Web 版の `calcStats` と同じ定義。
///
/// - `sigma` は母標準偏差（n で割る）。
/// - `filtered_*` は平均から 1σ 以内だけを再計算したもの。
/// - 該当が無い場合は 0。
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stats {
    pub avg_ms: f64,
    pub sigma_ms: f64,
    pub filtered_avg_ms: f64,
    pub filtered_sigma_ms: f64,
    pub fastest_ms: f64,
    pub slowest_ms: f64,
    pub width_ms: f64,
}

pub fn compute_stats(values: &[f64]) -> Option<Stats> {
    if values.is_empty() {
        return None;
    }
    let n = values.len() as f64;
    let avg = values.iter().sum::<f64>() / n;
    let sigma = variance(values, avg).sqrt();

    let filtered: Vec<f64> = values
        .iter()
        .copied()
        .filter(|v| (v - avg).abs() <= sigma)
        .collect();
    let (filtered_avg, filtered_sigma) = if filtered.is_empty() {
        (0.0, 0.0)
    } else {
        let m = filtered.len() as f64;
        let a = filtered.iter().sum::<f64>() / m;
        (a, variance(&filtered, a).sqrt())
    };

    let fastest = values.iter().copied().fold(f64::INFINITY, f64::min);
    let slowest = values.iter().copied().fold(f64::NEG_INFINITY, f64::max);
    Some(Stats {
        avg_ms: avg,
        sigma_ms: sigma,
        filtered_avg_ms: filtered_avg,
        filtered_sigma_ms: filtered_sigma,
        fastest_ms: fastest,
        slowest_ms: slowest,
        width_ms: slowest - fastest,
    })
}

fn variance(values: &[f64], mean: f64) -> f64 {
    values.iter().map(|v| (v - mean).powi(2)).sum::<f64>() / values.len() as f64
}

#[cfg(test)]
mod tests {
    use super::*;

    fn close(a: f64, b: f64) {
        assert!((a - b).abs() < 1e-9, "{a} != {b}");
    }

    #[test]
    fn empty_is_none() {
        assert!(compute_stats(&[]).is_none());
    }

    #[test]
    fn single_value() {
        let s = compute_stats(&[1.5]).unwrap();
        close(s.avg_ms, 1.5);
        close(s.sigma_ms, 0.0);
        close(s.fastest_ms, 1.5);
        close(s.slowest_ms, 1.5);
        close(s.width_ms, 0.0);
    }

    #[test]
    fn excludes_outlier_from_filtered() {
        let s = compute_stats(&[0.0, 10.0, 10.0]).unwrap();
        close(s.avg_ms, 20.0 / 3.0);
        close(s.sigma_ms, 4.714_045_207_910_317);
        close(s.filtered_avg_ms, 10.0);
        close(s.filtered_sigma_ms, 0.0);
        close(s.width_ms, 10.0);
    }

    #[test]
    fn keeps_values_within_one_sigma() {
        let s = compute_stats(&[-2.0, -2.0, 2.0, 2.0]).unwrap();
        close(s.avg_ms, 0.0);
        close(s.sigma_ms, 2.0);
        close(s.filtered_avg_ms, 0.0);
        close(s.filtered_sigma_ms, 2.0);
    }
}
