export function isClipboardPasteShortcut(event, editingText = false) {
  return event.code === 'KeyV'
    && (event.ctrlKey || event.metaKey)
    && !event.shiftKey
    && !event.altKey
    && !event.repeat
    && !editingText;
}

export function acquireLibraryOperation(lock) {
  if (lock.current) return false;
  lock.current = true;
  return true;
}

export function releaseLibraryOperation(lock) {
  lock.current = false;
}

export function remapFavoritesByPath(tracks, favorites, nextTracks) {
  const favoritePaths = new Set(
    tracks.filter((track, index) => favorites.has(index)).map(track => track.path),
  );
  return new Set(
    nextTracks.flatMap((track, index) => favoritePaths.has(track.path) ? [index] : []),
  );
}

export function activeTrackAfterRefresh(tracks, currentIndex, nextTracks) {
  if (currentIndex == null) return { path: null, index: null, missing: false };
  const path = tracks[currentIndex]?.path ?? null;
  if (!path) return { path: null, index: null, missing: true };
  const index = nextTracks.findIndex(track => track.path === path);
  return { path, index: index < 0 ? null : index, missing: index < 0 };
}
