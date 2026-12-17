const videoFile = /\.(mp4|webm|mov|m4v)$/i;

export function mountVideoLibrary($, signal) {
  const choose = $('library-choose');
  const refresh = $('library-refresh');
  const list = $('library-videos');
  const player = $('library-preview');
  const status = $('library-status');
  let folder;
  let previewUrl;
  let listing = 0;
  let previewing = 0;

  function closePreview() {
    previewing++;
    player.pause();
    player.removeAttribute('src');
    player.hidden = true;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = undefined;
  }

  function showError(error) {
    if (!signal.aborted && error.name !== 'AbortError') status.textContent = error.message;
  }

  function button(label, className, action) {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = className;
    element.textContent = label;
    element.onclick = () => action().catch(showError);
    return element;
  }

  function videoRow(directory, handle, file, path) {
    const row = document.createElement('li');
    row.className = 'workspace-card';
    const name = document.createElement('p');
    name.textContent = path;
    const actions = document.createElement('div');
    actions.className = 'scene-tools';
    const preview = button('Play', 'button secondary', async () => {
      closePreview();
      const request = previewing;
      const source = await handle.getFile();
      if (request !== previewing || signal.aborted) return;
      previewUrl = URL.createObjectURL(source);
      player.src = previewUrl;
      player.hidden = false;
      player.play().catch(() => {});
    });
    const download = button('Download', 'button secondary', async () => {
      const url = URL.createObjectURL(await handle.getFile());
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    });
    const remove = button('Delete file', 'text-button', async () => {
      if (!window.confirm('Delete “' + path + '” from disk?')) return;
      await directory.removeEntry(handle.name);
      closePreview();
      await load();
    });
    actions.append(preview, download, remove);
    row.append(name, actions);
    return row;
  }

  async function load() {
    if (!folder || signal.aborted) return;
    const request = ++listing;
    const selected = folder;
    const videos = [];
    async function read(directory, prefix = '') {
      for await (const entry of directory.values()) {
        if (entry.kind === 'directory' && !prefix) {
          await read(entry, entry.name + '/');
        } else if (entry.kind === 'file' && videoFile.test(entry.name)) {
          const file = await entry.getFile().catch(error => {
            if (error.name !== 'NotFoundError') throw error;
          });
          if (file) videos.push({ directory, entry, file, path: prefix + file.name });
        }
      }
    }

    await read(selected);
    if (request !== listing || signal.aborted) return;
    videos.sort((a, b) => b.file.lastModified - a.file.lastModified || a.path.localeCompare(b.path));
    list.replaceChildren(...videos.map(({ directory, entry, file, path }) => videoRow(directory, entry, file, path)));
    status.textContent = videos.length
      ? selected.name + ' · ' + videos.length + (videos.length === 1 ? ' video' : ' videos')
      : 'No videos in ' + selected.name + '.';
  }

  if (!window.showDirectoryPicker) {
    choose.disabled = true;
    status.textContent = 'Use Chrome or Edge on desktop to connect a folder.';
  }
  choose.onclick = async () => {
    try {
      const selected = await window.showDirectoryPicker({ id: 'framecraft-video-library', mode: 'readwrite' });
      if (signal.aborted) return;
      folder = selected;
      closePreview();
      list.replaceChildren();
      refresh.disabled = false;
      await load();
    } catch (error) {
      showError(error);
    }
  };
  refresh.onclick = () => load().catch(showError);
  signal.addEventListener('abort', closePreview, { once: true });

  return {
    open: () => load().catch(showError),
    close: closePreview,
    async save({ name, blob, extension }) {
      const selected = folder;
      if (!selected) return false;
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const filename = name + '-' + timestamp + '-' + crypto.randomUUID().slice(0, 8) + '.' + extension;
      const handle = await selected.getFileHandle(filename, { create: true });
      try {
        await blob.stream().pipeTo(await handle.createWritable(), { signal });
      } catch (error) {
        await selected.removeEntry(filename).catch(() => {});
        throw error;
      }
      return true;
    }
  };
}
