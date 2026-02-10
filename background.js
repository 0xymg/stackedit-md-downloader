chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type === 'STACKEDIT_DOWNLOAD_MD') {
    const filename = sanitizeFilename(message.filename || 'stackedit-note') + '.md';
    const content = typeof message.content === 'string' ? message.content : '';
    const dataUrl = `data:text/markdown;charset=utf-8,${encodeURIComponent(content)}`;
    return triggerDownload(dataUrl, filename);
  }

  if (message?.type === 'STACKEDIT_DOWNLOAD_ZIP') {
    const filename = sanitizeFilename(message.filename || 'stackedit-folder') + '.zip';
    const base64 = typeof message.base64 === 'string' ? message.base64 : '';
    const dataUrl = `data:application/zip;base64,${base64}`;
    return triggerDownload(dataUrl, filename);
  }
});

function sanitizeFilename(name) {
  return name
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || 'stackedit-note';
}

function triggerDownload(url, filename) {
  chrome.downloads.download(
    {
      url,
      filename,
      saveAs: true
    },
    (downloadId) => {
      if (chrome.runtime.lastError) {
        console.error('Download failed:', chrome.runtime.lastError.message);
        return;
      }
      if (typeof downloadId !== 'number') {
        console.error('Download failed: no downloadId returned.');
      }
    }
  );
}
