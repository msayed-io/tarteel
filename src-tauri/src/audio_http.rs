use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::{Arc, RwLock};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

#[derive(Clone)]
pub struct AudioLibrary {
  pub root: Arc<RwLock<Option<PathBuf>>>,
  token: String,
  port: u16,
}

fn supported(path: &Path) -> bool {
  matches!(path.extension().and_then(|value| value.to_str()).map(|value| value.to_ascii_lowercase()).as_deref(),
    Some("mp3" | "m4a" | "mp4" | "flac" | "ogg" | "oga" | "opus" | "wav" | "webm"))
}

fn mime_for(path: &Path) -> &'static str {
  match path.extension().and_then(|value| value.to_str()).unwrap_or_default().to_ascii_lowercase().as_str() {
    "mp3" => "audio/mpeg", "wav" => "audio/wav", "ogg" | "oga" | "opus" => "audio/ogg",
    "webm" => "audio/webm", "flac" => "audio/flac", "m4a" | "mp4" => "audio/mp4",
    _ => "application/octet-stream",
  }
}

pub fn start_audio_server() -> Result<AudioLibrary, String> {
  let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(|error| format!("تعذر تشغيل خادم الصوت المحلي: {error}"))?;
  let port = listener.local_addr().map_err(|error| error.to_string())?.port();
  listener.set_nonblocking(true).map_err(|error| error.to_string())?;
  let root = Arc::new(RwLock::new(None));
  let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos();
  let token = format!("{:032x}", nanos ^ (std::process::id() as u128));
  let state = AudioLibrary { root: root.clone(), token: token.clone(), port };
  thread::Builder::new().name("tarteel-audio-server".into()).spawn(move || loop {
    match listener.accept() {
      Ok((stream, _)) => {
        let root = root.clone();
        let token = token.clone();
        thread::spawn(move || handle_request(stream, root, token));
      }
      Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => thread::sleep(Duration::from_millis(10)),
      Err(_) => break,
    }
  }).map_err(|error| error.to_string())?;
  Ok(state)
}

impl AudioLibrary {
  pub fn audio_url(&self, path: &str) -> Result<String, String> {
    let candidate = PathBuf::from(path).canonicalize().map_err(|error| format!("تعذر فتح الملف: {error}"))?;
    let allowed = self.root.read().map_err(|_| "تعذر قراءة حالة خادم الصوت".to_string())?
      .as_ref().is_some_and(|root| candidate.starts_with(root));
    if !allowed || !candidate.is_file() || !supported(&candidate) {
      return Err("الملف خارج مجلد الصوت أو صيغته غير مدعومة".into());
    }
    let encoded = URL_SAFE_NO_PAD.encode(candidate.to_string_lossy().as_bytes());
    Ok(format!("http://127.0.0.1:{}/audio/{}/{encoded}", self.port, self.token))
  }
}

fn write_response(stream: &mut TcpStream, status: &str, headers: &[(&str, String)]) -> std::io::Result<()> {
  write!(stream, "HTTP/1.1 {status}\r\nConnection: close\r\nAccess-Control-Allow-Origin: *\r\n")?;
  for (key, value) in headers { write!(stream, "{key}: {value}\r\n")?; }
  write!(stream, "\r\n")
}

fn handle_request(mut stream: TcpStream, root: Arc<RwLock<Option<PathBuf>>>, token: String) {
  let mut request = [0u8; 8192];
  let Ok(size) = stream.read(&mut request) else { return };
  let text = String::from_utf8_lossy(&request[..size]);
  let mut lines = text.lines();
  let Some(first) = lines.next() else { return };
  let mut parts = first.split_whitespace();
  let method = parts.next().unwrap_or("");
  let target = parts.next().unwrap_or("");
  let range_header = lines.find_map(|line| {
    let (key, value) = line.split_once(':')?;
    key.eq_ignore_ascii_case("range").then(|| value.trim().to_string())
  });
  if method != "GET" && method != "HEAD" { let _ = write_response(&mut stream, "405 Method Not Allowed", &[]); return; }
  let prefix = format!("/audio/{token}/");
  if !target.starts_with(&prefix) { let _ = write_response(&mut stream, "404 Not Found", &[]); return; }
  let encoded = target[prefix.len()..].split('?').next().unwrap_or("");
  let Ok(bytes) = URL_SAFE_NO_PAD.decode(encoded) else { let _ = write_response(&mut stream, "400 Bad Request", &[]); return; };
  let Ok(path_string) = String::from_utf8(bytes) else { let _ = write_response(&mut stream, "400 Bad Request", &[]); return; };
  let Ok(file_path) = PathBuf::from(path_string).canonicalize() else { let _ = write_response(&mut stream, "404 Not Found", &[]); return; };
  let allowed = root.read().ok().and_then(|guard| guard.clone()).is_some_and(|base| file_path.starts_with(base) && file_path.is_file());
  if !allowed || !supported(&file_path) { let _ = write_response(&mut stream, "403 Forbidden", &[]); return; }
  let Ok(mut file) = File::open(&file_path) else { let _ = write_response(&mut stream, "404 Not Found", &[]); return; };
  let Ok(total) = file.metadata().map(|metadata| metadata.len()) else { let _ = write_response(&mut stream, "404 Not Found", &[]); return; };
  if total == 0 { let _ = write_response(&mut stream, "416 Range Not Satisfiable", &[("Content-Range", "bytes */0".into())]); return; }
  let (start, end, status) = match range_header.as_deref().and_then(parse_range) {
    Some((start, end)) if start < total => (start, end.min(total - 1), "206 Partial Content"),
    Some(_) => { let _ = write_response(&mut stream, "416 Range Not Satisfiable", &[("Content-Range", format!("bytes */{total}"))]); return; }
    None => (0, total - 1, "200 OK"),
  };
  let length = end - start + 1;
  let mut headers = vec![("Content-Type", mime_for(&file_path).into()), ("Content-Length", length.to_string()), ("Accept-Ranges", "bytes".into())];
  if status.starts_with("206") { headers.push(("Content-Range", format!("bytes {start}-{end}/{total}"))); }
  if write_response(&mut stream, status, &headers).is_err() || method == "HEAD" { return; }
  if file.seek(SeekFrom::Start(start)).is_err() { return; }
  let mut remaining = length;
  let mut buffer = [0u8; 64 * 1024];
  while remaining > 0 {
    let count = remaining.min(buffer.len() as u64) as usize;
    let Ok(read) = file.read(&mut buffer[..count]) else { break; };
    if read == 0 || stream.write_all(&buffer[..read]).is_err() { break; }
    remaining -= read as u64;
  }
}

fn parse_range(value: &str) -> Option<(u64, u64)> {
  let range = value.strip_prefix("bytes=")?.split(',').next()?.trim();
  let (start, end) = range.split_once('-')?;
  if start.is_empty() { return None; }
  Some((start.parse().ok()?, end.parse().ok().unwrap_or(u64::MAX)))
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn streams_exact_ranges_and_rejects_paths_outside_the_library() {
    let server = start_audio_server().expect("تشغيل خادم الصوت المحلي");
    let library = Path::new(env!("CARGO_MANIFEST_DIR")).join("../test/fixtures/audio-formats").canonicalize().unwrap();
    *server.root.write().unwrap() = Some(library.clone());
    let track = library.join("recitation-short.wav");
    let expected = std::fs::read(&track).unwrap();
    let url = server.audio_url(track.to_str().unwrap()).unwrap();
    let target = url.split("127.0.0.1:").nth(1).unwrap().split_once('/').unwrap().1;
    let mut stream = TcpStream::connect(("127.0.0.1", server.port)).unwrap();
    write!(stream, "GET /{target} HTTP/1.1\r\nHost: 127.0.0.1\r\nRange: bytes=2-6\r\n\r\n").unwrap();
    let mut response = Vec::new();
    stream.read_to_end(&mut response).unwrap();
    let header_end = response.windows(4).position(|window| window == b"\r\n\r\n").unwrap() + 4;
    let headers = String::from_utf8_lossy(&response[..header_end]);
    assert!(headers.starts_with("HTTP/1.1 206 Partial Content"));
    assert!(headers.contains("Content-Range: bytes 2-6/"));
    assert!(headers.contains("Accept-Ranges: bytes"));
    assert_eq!(&response[header_end..], &expected[2..7], "HTTP ranges preserve the original file bytes");

    let outside = Path::new(env!("CARGO_MANIFEST_DIR")).join("Cargo.toml").canonicalize().unwrap();
    assert!(server.audio_url(outside.to_str().unwrap()).is_err());
    let encoded = URL_SAFE_NO_PAD.encode(outside.to_string_lossy().as_bytes());
    let mut blocked = TcpStream::connect(("127.0.0.1", server.port)).unwrap();
    write!(blocked, "GET /audio/{}/{encoded} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n", server.token).unwrap();
    let mut blocked_response = Vec::new();
    blocked.read_to_end(&mut blocked_response).unwrap();
    assert!(String::from_utf8_lossy(&blocked_response).starts_with("HTTP/1.1 403 Forbidden"));
  }

  #[test]
  fn parses_open_ended_ranges_and_rejects_invalid_units() {
    assert_eq!(parse_range("bytes=12-"), Some((12, u64::MAX)));
    assert_eq!(parse_range("bytes=4-9"), Some((4, 9)));
    assert_eq!(parse_range("items=4-9"), None);
    assert_eq!(parse_range("bytes=-9"), None);
  }
}
