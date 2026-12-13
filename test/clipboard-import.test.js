import { describe, it, expect } from 'vitest';
import { readFile } from 'node:fs/promises';
import {
  acquireLibraryOperation,
  activeTrackAfterRefresh,
  isClipboardPasteShortcut,
  releaseLibraryOperation,
  remapFavoritesByPath,
} from '../src/lib/clipboard-import.js';

const read = path => readFile(path, 'utf8');
const keyEvent = overrides => ({
  code: 'KeyV', ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, repeat: false,
  ...overrides,
});
const track = path => ({ path, file_name: path.split('/').at(-1) });

describe('clipboard audio import', () => {
  it('accepts Ctrl+V and Meta+V only outside text editing and without extra modifiers', () => {
    expect(isClipboardPasteShortcut(keyEvent())).toBe(true);
    expect(isClipboardPasteShortcut(keyEvent({ ctrlKey: false, metaKey: true }))).toBe(true);
    expect(isClipboardPasteShortcut(keyEvent({ shiftKey: true }))).toBe(false);
    expect(isClipboardPasteShortcut(keyEvent({ altKey: true }))).toBe(false);
    expect(isClipboardPasteShortcut(keyEvent({ repeat: true }))).toBe(false);
    expect(isClipboardPasteShortcut(keyEvent({ code: 'KeyC' }))).toBe(false);
    expect(isClipboardPasteShortcut(keyEvent(), true)).toBe(false);
  });

  it('keeps audio import on the keyboard shortcut and removes the paste button', async () => {
    const app = await read('src/main.jsx');
    expect(app).not.toContain('aria-label="لصق ملف صوتي من الحافظة"');
    expect(app).not.toContain('title="لصق ملف صوتي من الحافظة (Ctrl+V)"');
    expect(app).toContain('isClipboardPasteShortcut(event, Boolean(editingText))');
    expect(app).toContain('[contenteditable="true"]');
    expect(app).toContain('pasteAudioHandlerRef.current();');
    expect(app).toContain("invoke('paste_audio_files_from_clipboard')");
    const smoke = await read('scripts/windows-island-smoke.ps1');
    expect(smoke).toContain('اختر مجلد الصوت لبدء مكتبتك');
    expect(smoke).toContain('اختر مجلد التلاوات أو الصق ملفًا صوتيًا (Ctrl+V)');
  });

  it('opens a full-width animated search with a close control and hides scrollbars without disabling scrolling', async () => {
    const app = await read('src/main.jsx');
    const css = await read('src/search-bar.css');
    expect(app).toContain("const [searchOpen, setSearchOpen] = useState(false)");
    expect(app).toContain('aria-label="فتح البحث"');
    expect(app).toContain('aria-label="إغلاق البحث"');
    expect(app).toContain('aria-expanded={searchOpen}');
    expect(app).toContain("event.key === 'Escape' && searchOpen");
    expect(css).toContain('.bar.search-open .tools');
    expect(css).toContain('grid-column: 1 / -1');
    expect(css).toContain('.bar.search-open .search');
    expect(css).toContain('flex-grow 460ms');
    expect(css).toContain('scrollbar-width: none');
    expect(css).toContain('*::-webkit-scrollbar');
    expect(css).not.toContain('html {\n  overflow: hidden');
  });

  it('allows only one folder scan or paste operation at a time', async () => {
    const lock = { current: false };
    expect(acquireLibraryOperation(lock)).toBe(true);
    expect(acquireLibraryOperation(lock)).toBe(false);
    releaseLibraryOperation(lock);
    expect(acquireLibraryOperation(lock)).toBe(true);
    releaseLibraryOperation(lock);

    const app = await read('src/main.jsx');
    const folder = app.slice(app.indexOf('const selectFolder = async () => {'), app.indexOf('const pasteAudioFiles = async () => {'));
    const paste = app.slice(app.indexOf('const pasteAudioFiles = async () => {'), app.indexOf('const renameTrack = async track => {'));
    expect(folder).toContain('acquireLibraryOperation(libraryOperationBusyRef)');
    expect(folder).toContain('releaseLibraryOperation(libraryOperationBusyRef)');
    expect(paste).toContain('acquireLibraryOperation(libraryOperationBusyRef)');
    expect(paste).toContain('releaseLibraryOperation(libraryOperationBusyRef)');
  });

  it('preserves favorites by file path when the track list changes', () => {
    const previous = [track('/library/a.mp3'), track('/library/b.mp3'), track('/library/c.mp3')];
    const next = [track('/library/c.mp3'), track('/library/new.mp3'), track('/library/b.mp3')];
    expect([...remapFavoritesByPath(previous, new Set([1, 2]), next)]).toEqual([0, 2]);
  });

  it('retains the active file at its new index, and reports when it disappeared', () => {
    const previous = [track('/library/a.mp3'), track('/library/b.mp3')];
    const refreshed = [track('/library/b.mp3'), track('/library/a.mp3')];
    expect(activeTrackAfterRefresh(previous, 1, refreshed)).toEqual({ path: '/library/b.mp3', index: 0, missing: false });
    expect(activeTrackAfterRefresh(previous, 1, [track('/library/a.mp3')])).toEqual({ path: '/library/b.mp3', index: null, missing: true });
    expect(activeTrackAfterRefresh(previous, null, refreshed)).toEqual({ path: null, index: null, missing: false });
  });

  it('does not silently fall back when the saved library path is unavailable', async () => {
    const app = await read('src/main.jsx');
    const rust = await read('src-tauri/src/lib.rs');
    const start = app.indexOf('const pasteAudioFiles = async () => {');
    const end = app.indexOf('const renameTrack = async track => {', start);
    const handler = app.slice(start, end);
    expect(handler).toContain("if (savedFolder) await invoke('set_audio_root', { path: savedFolder });");
    expect(handler).not.toContain('use its local library');
    expect(rust).toContain('if !root.is_dir()');
    expect(rust).toContain('مجلد مكتبة الصوت المحفوظ لم يعد متاحًا');
  });

  it('clears playback state if refreshing the library removes its active track', async () => {
    const app = await read('src/main.jsx');
    const start = app.indexOf('const pasteAudioFiles = async () => {');
    const end = app.indexOf('const renameTrack = async track => {', start);
    const handler = app.slice(start, end);
    expect(handler).toContain('activeTrack.missing');
    expect(handler).toContain('setCurrent(null); currentRef.current = null;');
    expect(handler).toContain('setPlaying(false); playingRef.current = false;');
    expect(handler).toContain("localStorage.removeItem('tarteel.player.last-playback')");
    expect(handler).toContain('result.firstError');
    expect(handler).not.toContain("invoke('start_audio_playback'");
  });

  it('copies original bytes, avoids duplicates and temporary-file collisions, and rejects unsupported items', async () => {
    const clipboard = await read('src-tauri/src/clipboard.rs');
    const rust = await read('src-tauri/src/lib.rs');
    expect(clipboard).toContain('io::copy(&mut input, &mut output)');
    expect(clipboard).toContain('files_have_same_bytes');
    expect(clipboard).toContain('create_new(true)');
    expect(clipboard).toContain('fn concurrent_imports_of_the_same_file_do_not_create_duplicates()');
    expect(clipboard).toContain('fn failed_temporary_create_does_not_delete_an_existing_file()');
    expect(clipboard).toContain('fn directories_and_unsupported_files_are_rejected_without_creating_library_entries()');
    expect(rust).toContain('mod clipboard;');
    expect(rust).toContain('fn paste_audio_files_from_clipboard');
    expect(rust).toContain('paste_audio_files_from_clipboard,');
    expect(rust).toContain('first_error: imported.first_error');
  });
});
