use std::fmt;
use std::io;

/// コアクレートのエラー。UI 側でそのまま表示できる日本語の `Display` を持つ。
#[derive(Debug)]
pub enum Error {
    /// ソケットの作成・送受信に失敗した。
    Io(io::Error),
    /// 応答が期限内に届かなかった。
    Timeout,
    /// 48 バイト未満、mode 違いなど、応答として解釈できない。
    InvalidPacket(&'static str),
    /// stratum 0 の Kiss-o'-Death。
    KissOfDeath(String),
    /// leap indicator が 3（サーバーが未同期）。
    Unsynchronized,
    /// ホスト名を解決できなかった。
    Resolve(String),
    /// タイムスタンプをシステム時刻へ変換できなかった。
    InvalidTimestamp,
}

pub type Result<T> = std::result::Result<T, Error>;

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Error::Io(e) => write!(f, "I/O エラー: {e}"),
            Error::Timeout => write!(f, "タイムアウト"),
            Error::InvalidPacket(reason) => write!(f, "不正なパケット: {reason}"),
            Error::KissOfDeath(code) => write!(f, "Kiss-o'-Death: {code}"),
            Error::Unsynchronized => write!(f, "サーバーが同期していません (LI=3)"),
            Error::Resolve(host) => write!(f, "名前解決に失敗しました: {host}"),
            Error::InvalidTimestamp => write!(f, "時刻の変換に失敗しました"),
        }
    }
}

impl std::error::Error for Error {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Error::Io(e) => Some(e),
            _ => None,
        }
    }
}

impl From<io::Error> for Error {
    fn from(e: io::Error) -> Self {
        match e.kind() {
            io::ErrorKind::WouldBlock | io::ErrorKind::TimedOut => Error::Timeout,
            _ => Error::Io(e),
        }
    }
}
