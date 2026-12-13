use crate::supported;
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

static TEMP_FILE_ID: AtomicU64 = AtomicU64::new(0);

#[derive(Debug, Default)]
pub(crate) struct ImportSummary {
  pub imported_paths: Vec<PathBuf>,
  pub already_present: usize,
  pub skipped: usize,
  pub first_error: Option<String>,
}

#[derive(Debug, PartialEq, Eq)]
enum CopyOutcome {
  Copied(PathBuf),
  AlreadyPresent(PathBuf),
}

/// Copies supported audio files from an explicit file list without moving or modifying originals.
pub(crate) fn import_audio_paths(paths: &[PathBuf], library: &Path) -> Result<ImportSummary, String> {
  fs::create_dir_all(library).map_err(|error| format!("تعذر تجهيز مجلد مكتبة الصوت: {error}"))?;
  let library = library.canonicalize().map_err(|error| format!("تعذر فتح مجلد مكتبة الصوت: {error}"))?;
  let mut summary = ImportSummary::default();

  for source in paths {
    match copy_audio_file(source, &library) {
      Ok(CopyOutcome::Copied(path)) => summary.imported_paths.push(path),
      Ok(CopyOutcome::AlreadyPresent(_)) => summary.already_present += 1,
      Err(error) => {
        summary.skipped += 1;
        if summary.first_error.is_none() { summary.first_error = Some(error); }
      }
    }
  }
  Ok(summary)
}

fn copy_audio_file(source: &Path, library: &Path) -> Result<CopyOutcome, String> {
  let source = source.canonicalize().map_err(|error| format!("تعذر الوصول إلى الملف المنسوخ: {error}"))?;
  if !source.is_file() { return Err("العنصر المنسوخ ليس ملفًا.".into()); }
  if !supported(&source) { return Err("صيغة الملف المنسوخ غير مدعومة.".into()); }
  if source.starts_with(library) { return Ok(CopyOutcome::AlreadyPresent(source)); }

  let file_name = source.file_name().ok_or_else(|| "اسم الملف المنسوخ غير صالح.".to_string())?;
  let first_destination = library.join(file_name);
  if path_occupied(&first_destination) && files_have_same_bytes(&source, &first_destination).unwrap_or(false) {
    return Ok(CopyOutcome::AlreadyPresent(first_destination));
  }

  let (stem, extension) = split_file_name(file_name);
  for suffix in 1..=100_000u32 {
    let destination = if suffix == 1 {
      first_destination.clone()
    } else {
      let name = match extension {
        Some(ref extension) => format!("{stem} ({suffix}).{extension}"),
        None => format!("{stem} ({suffix})"),
      };
      library.join(name)
    };
    if path_occupied(&destination) {
      if files_have_same_bytes(&source, &destination).unwrap_or(false) {
        return Ok(CopyOutcome::AlreadyPresent(destination));
      }
      continue;
    }

    let temporary = temporary_path(library);
    let copied = copy_to_temporary(&source, &temporary);
    if let Err(error) = copied {
      return Err(format!("تعذر نسخ الملف الصوتي إلى المكتبة: {error}"));
    }
    match move_file_no_replace(&temporary, &destination) {
      Ok(()) => return Ok(CopyOutcome::Copied(destination)),
      Err(error) => {
        let _ = fs::remove_file(&temporary);
        if path_occupied(&destination) {
          if files_have_same_bytes(&source, &destination).unwrap_or(false) {
            return Ok(CopyOutcome::AlreadyPresent(destination));
          }
          continue;
        }
        return Err(format!("تعذر تثبيت الملف المنسوخ في المكتبة: {error}"));
      }
    }
  }
  Err("تعذر إنشاء اسم آمن للنسخة داخل المكتبة.".into())
}

fn split_file_name(file_name: &std::ffi::OsStr) -> (String, Option<String>) {
  let path = Path::new(file_name);
  let stem = path.file_stem().unwrap_or(file_name).to_string_lossy().into_owned();
  let extension = path.extension().map(|value| value.to_string_lossy().into_owned());
  (stem, extension)
}

fn temporary_path(library: &Path) -> PathBuf {
  let id = TEMP_FILE_ID.fetch_add(1, Ordering::Relaxed);
  let timestamp = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos();
  library.join(format!(".tarteel-import-{}-{timestamp}-{id}.tmp", std::process::id()))
}

fn copy_to_temporary(source: &Path, temporary: &Path) -> io::Result<()> {
  let mut input = File::open(source)?;
  let mut output = OpenOptions::new().write(true).create_new(true).open(temporary)?;
  let result = (|| {
    io::copy(&mut input, &mut output)?;
    output.flush()?;
    output.sync_all()
  })();
  if let Err(error) = result {
    drop(output);
    let _ = fs::remove_file(temporary);
    return Err(error);
  }
  Ok(())
}

fn files_have_same_bytes(left: &Path, right: &Path) -> io::Result<bool> {
  let left_metadata = fs::symlink_metadata(left)?;
  let right_metadata = fs::symlink_metadata(right)?;
  if !left_metadata.file_type().is_file() || !right_metadata.file_type().is_file() || left_metadata.len() != right_metadata.len() {
    return Ok(false);
  }

  let mut left_file = File::open(left)?;
  let mut right_file = File::open(right)?;
  let mut left_buffer = [0u8; 16 * 1024];
  let mut right_buffer = [0u8; 16 * 1024];
  loop {
    let left_count = left_file.read(&mut left_buffer)?;
    let right_count = right_file.read(&mut right_buffer)?;
    if left_count != right_count || left_buffer[..left_count] != right_buffer[..right_count] { return Ok(false); }
    if left_count == 0 { return Ok(true); }
  }
}

fn path_occupied(path: &Path) -> bool { fs::symlink_metadata(path).is_ok() }

#[cfg(windows)]
fn move_file_no_replace(source: &Path, destination: &Path) -> io::Result<()> {
  use std::os::windows::ffi::OsStrExt;
  use windows::core::PCWSTR;
  use windows::Win32::Storage::FileSystem::MoveFileW;

  let source: Vec<u16> = source.as_os_str().encode_wide().chain(std::iter::once(0)).collect();
  let destination: Vec<u16> = destination.as_os_str().encode_wide().chain(std::iter::once(0)).collect();
  // SAFETY: Both paths are valid, null-terminated UTF-16 buffers kept alive for the call.
  unsafe { MoveFileW(PCWSTR(source.as_ptr()), PCWSTR(destination.as_ptr())) }
    .map_err(|error| io::Error::new(io::ErrorKind::Other, error.to_string()))
}

#[cfg(not(windows))]
fn move_file_no_replace(source: &Path, destination: &Path) -> io::Result<()> {
  // Hard-link creation is atomic and fails if another importer already created this name.
  fs::hard_link(source, destination)?;
  fs::remove_file(source)
}

#[cfg(windows)]
pub(crate) fn read_clipboard_file_paths() -> Result<Vec<PathBuf>, String> {
  use std::ffi::OsString;
  use std::os::windows::ffi::OsStringExt;
  use windows::Win32::System::DataExchange::{CloseClipboard, GetClipboardData, OpenClipboard};
  use windows::Win32::System::Ole::CF_HDROP;
  use windows::Win32::UI::Shell::{DragQueryFileW, HDROP};

  // SAFETY: The clipboard is opened only for this synchronous read and is always closed before return.
  unsafe {
    let mut opened = false;
    let mut last_error = String::new();
    for attempt in 0..4 {
      match OpenClipboard(None) {
        Ok(()) => { opened = true; break; }
        Err(error) => last_error = error.to_string(),
      }
      if attempt < 3 { std::thread::sleep(std::time::Duration::from_millis(20)); }
    }
    if !opened { return Err(format!("تعذر فتح حافظة Windows: {last_error}")); }
    let result = (|| {
      let handle = GetClipboardData(CF_HDROP.0 as u32)
        .map_err(|_| "لا تحتوي الحافظة على ملفات منسوخة. انسخ ملفًا من مستكشف الملفات ثم الصقه.".to_string())?;
      let drop_handle = HDROP(handle.0);
      let count = DragQueryFileW(drop_handle, u32::MAX, None);
      if count == 0 { return Err("لا تحتوي الحافظة على ملفات منسوخة. انسخ ملفًا من مستكشف الملفات ثم الصقه.".into()); }
      if count > 1_024 { return Err("تحتوي الحافظة على عدد كبير جدًا من الملفات؛ الصق عددًا أقل في كل مرة.".into()); }

      let mut paths = Vec::with_capacity(count as usize);
      for index in 0..count {
        let length = DragQueryFileW(drop_handle, index, None) as usize;
        if length == 0 { continue; }
        let mut buffer = vec![0u16; length + 1];
        let written = DragQueryFileW(drop_handle, index, Some(&mut buffer)) as usize;
        if written != length { return Err("تعذر قراءة مسار أحد الملفات المنسوخة بالكامل.".into()); }
        buffer.truncate(written);
        paths.push(PathBuf::from(OsString::from_wide(&buffer)));
      }
      if paths.is_empty() { Err("تعذر قراءة مسارات الملفات المنسوخة من الحافظة.".into()) } else { Ok(paths) }
    })();
    match (result, CloseClipboard()) {
      (Err(error), _) => Err(error),
      (Ok(_), Err(error)) => Err(format!("تعذر إغلاق حافظة Windows: {error}")),
      (Ok(paths), Ok(())) => Ok(paths),
    }
  }
}

#[cfg(not(windows))]
pub(crate) fn read_clipboard_file_paths() -> Result<Vec<PathBuf>, String> {
  Err("لصق الملفات من الحافظة متاح في إصدار Windows من تَرتيل.".into())
}

#[cfg(test)]
mod tests {
  use super::*;
  use std::time::{SystemTime, UNIX_EPOCH};

  fn test_directory(label: &str) -> PathBuf {
    let nonce = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
    let path = std::env::temp_dir().join(format!("tarteel-clipboard-{label}-{}-{nonce}", std::process::id()));
    fs::create_dir_all(&path).unwrap();
    path
  }

  #[test]
  fn import_copies_exact_bytes_and_leaves_the_original_untouched() {
    let root = test_directory("bytes");
    let source_dir = root.join("source");
    let library = root.join("library");
    fs::create_dir_all(&source_dir).unwrap();
    fs::create_dir_all(&library).unwrap();
    let source = source_dir.join("recitation.wav");
    let bytes = [0u8, 1, 2, 255, 128, 13, 10, 0, 42];
    fs::write(&source, bytes).unwrap();

    let result = import_audio_paths(&[source.clone()], &library).unwrap();
    assert_eq!(result.imported_paths.len(), 1);
    assert_eq!(fs::read(&result.imported_paths[0]).unwrap(), bytes);
    assert_eq!(fs::read(&source).unwrap(), bytes);
    let _ = fs::remove_dir_all(root);
  }

  #[test]
  fn repeated_paste_does_not_create_duplicate_files() {
    let root = test_directory("repeat");
    let source = root.join("recitation.mp3");
    let library = root.join("library");
    fs::create_dir_all(&library).unwrap();
    fs::write(&source, b"same bytes").unwrap();

    assert_eq!(import_audio_paths(&[source.clone()], &library).unwrap().imported_paths.len(), 1);
    let repeated = import_audio_paths(&[source], &library).unwrap();
    assert!(repeated.imported_paths.is_empty());
    assert_eq!(repeated.already_present, 1);
    assert_eq!(fs::read_dir(&library).unwrap().count(), 1);
    let _ = fs::remove_dir_all(root);
  }

  #[test]
  fn concurrent_imports_of_the_same_file_do_not_create_duplicates() {
    let root = test_directory("concurrent");
    let source = root.join("recitation.mp3");
    let library = root.join("library");
    fs::create_dir_all(&library).unwrap();
    fs::write(&source, b"one stable audio file").unwrap();
    let barrier = std::sync::Arc::new(std::sync::Barrier::new(8));
    let workers: Vec<_> = (0..8).map(|_| {
      let source = source.clone();
      let library = library.clone();
      let barrier = std::sync::Arc::clone(&barrier);
      std::thread::spawn(move || {
        barrier.wait();
        import_audio_paths(&[source], &library).unwrap()
      })
    }).collect();
    let summaries: Vec<_> = workers.into_iter().map(|worker| worker.join().unwrap()).collect();
    assert_eq!(summaries.iter().map(|summary| summary.imported_paths.len()).sum::<usize>(), 1);
    assert_eq!(summaries.iter().map(|summary| summary.already_present).sum::<usize>(), 7);
    assert_eq!(fs::read_dir(&library).unwrap().count(), 1);
    let _ = fs::remove_dir_all(root);
  }

  #[test]
  fn failed_temporary_create_does_not_delete_an_existing_file() {
    let root = test_directory("temp-collision");
    let source = root.join("source.mp3");
    let temporary = root.join("already-there.tmp");
    fs::write(&source, b"audio bytes").unwrap();
    fs::write(&temporary, b"keep this file").unwrap();

    assert!(copy_to_temporary(&source, &temporary).is_err());
    assert_eq!(fs::read(&temporary).unwrap(), b"keep this file");
    let _ = fs::remove_dir_all(root);
  }

  #[test]
  fn name_collision_preserves_both_different_files() {
    let root = test_directory("collision");
    let source_one = root.join("one");
    let source_two = root.join("two");
    let library = root.join("library");
    fs::create_dir_all(&source_one).unwrap();
    fs::create_dir_all(&source_two).unwrap();
    fs::create_dir_all(&library).unwrap();
    let first = source_one.join("recitation.ogg");
    let second = source_two.join("recitation.ogg");
    fs::write(&first, b"original recording").unwrap();
    fs::write(&second, b"different recording").unwrap();

    let initial = import_audio_paths(&[first], &library).unwrap();
    let collision = import_audio_paths(&[second.clone()], &library).unwrap();
    assert_eq!(initial.imported_paths.len(), 1);
    assert_eq!(collision.imported_paths[0].file_name().unwrap(), "recitation (2).ogg");
    assert_eq!(fs::read(library.join("recitation.ogg")).unwrap(), b"original recording");
    assert_eq!(fs::read(collision.imported_paths[0].clone()).unwrap(), b"different recording");
    assert_eq!(fs::read(second).unwrap(), b"different recording");
    let _ = fs::remove_dir_all(root);
  }

  #[test]
  fn directories_and_unsupported_files_are_rejected_without_creating_library_entries() {
    let root = test_directory("invalid");
    let library = root.join("library");
    fs::create_dir_all(&library).unwrap();
    let directory = root.join("a-folder");
    let text = root.join("notes.txt");
    fs::create_dir_all(&directory).unwrap();
    fs::write(&text, b"not audio").unwrap();

    let summary = import_audio_paths(&[directory, text], &library).unwrap();
    assert_eq!(summary.skipped, 2);
    assert!(summary.first_error.is_some());
    assert_eq!(fs::read_dir(&library).unwrap().count(), 0);
    let _ = fs::remove_dir_all(root);
  }
}
