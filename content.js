let lastRightClickedFileName = null;
let lastRightClickedIsFile = false;
let lastRightClickedNode = null;

// Capture right-clicked file item in StackEdit's file tree.
document.addEventListener(
  'contextmenu',
  (event) => {
    const fileNode = event.target.closest('.explorer-node');

    if (!fileNode) {
      lastRightClickedNode = null;
      lastRightClickedFileName = null;
      lastRightClickedIsFile = false;
      return;
    }

    lastRightClickedNode = fileNode;
    const explicitItem = fileNode.querySelector(':scope > .explorer-node__item');
    const text = extractCandidateName((explicitItem || fileNode).textContent || '');
    if (text) {
      lastRightClickedFileName = stripMdExtension(text);
    }
    lastRightClickedIsFile = !fileNode.classList?.contains('explorer-node--folder');
  },
  true
);

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type !== 'STACKEDIT_EXPORT_MD') {
    return;
  }

  const content = getMarkdownContent();
  if (!content) {
    console.warn('StackEdit exporter: Markdown content not found.');
    return;
  }

  const filename =
    lastRightClickedFileName ||
    getActiveFileName() ||
    getDocumentTitleFallback() ||
    'stackedit-note';

  triggerDownload(filename, content);
});

initStackEditContextMenuInjection();

function initStackEditContextMenuInjection() {
  const observer = new MutationObserver(() => {
    injectMenuItemIfNeeded();
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true
  });

  injectMenuItemIfNeeded();
}

function injectMenuItemIfNeeded() {
  const menuInner = document.querySelector('.context-menu .context-menu__inner');
  if (!menuInner) {
    return;
  }

  if (menuInner.querySelector('[data-stackedit-download-md="1"]')) {
    return;
  }

  const separator = document.createElement('div');
  separator.className = 'context-menu__separator';
  separator.setAttribute('data-stackedit-download-md', '1');

  const item = document.createElement('a');
  item.className = 'context-menu__item';
  item.href = 'javascript:void(0)';
  item.textContent = lastRightClickedIsFile ? 'Download .md' : 'Download .zip';
  item.setAttribute('data-stackedit-download-md', '1');

  item.addEventListener('click', async (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (lastRightClickedIsFile) {
      exportCurrentMarkdown();
    } else {
      await exportFolderAsZip();
    }

    // Close StackEdit custom menu.
    const menuOverlay = document.querySelector('.context-menu');
    if (menuOverlay) {
      menuOverlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }
  });

  menuInner.appendChild(separator);
  menuInner.appendChild(item);
}

function exportCurrentMarkdown() {
  const content = getMarkdownContent();
  if (!content) {
    return;
  }

  const filename =
    lastRightClickedFileName ||
    getActiveFileName() ||
    getDocumentTitleFallback() ||
    'stackedit-note';

  triggerMarkdownDownload(filename, content);
}

async function exportFolderAsZip() {
  if (!lastRightClickedNode || !isFolderNode(lastRightClickedNode)) {
    return;
  }
  if (!window.JSZip) {
    console.error('JSZip is not available.');
    return;
  }

  await expandAllFolders(lastRightClickedNode);
  const entries = [];
  collectFolderFiles(lastRightClickedNode, [], entries);
  if (!entries.length) {
    console.warn('No files found in folder.');
    return;
  }

  const zip = new window.JSZip();
  const usedPaths = new Set();
  let previousContent = getMarkdownContent() || '';

  for (const entry of entries) {
    const content = await readFileNodeContent(entry.node, previousContent);
    previousContent = content || previousContent;
    const zipPath = ensureUniquePath(usedPaths, entry.relativePath);
    zip.file(zipPath, content || '');
  }

  const folderName = sanitizePathSegment(lastRightClickedFileName || 'stackedit-folder');
  const base64 = await zip.generateAsync({ type: 'base64' });
  triggerZipDownload(folderName, base64);
}

function triggerMarkdownDownload(filename, content) {
  chrome.runtime.sendMessage({
    type: 'STACKEDIT_DOWNLOAD_MD',
    filename,
    content
  });
}

function triggerZipDownload(filename, base64) {
  chrome.runtime.sendMessage({
    type: 'STACKEDIT_DOWNLOAD_ZIP',
    filename,
    base64
  });
}

async function readFileNodeContent(fileNode, previousContent) {
  const item = fileNode.querySelector(':scope > .explorer-node__item') || fileNode;
  item.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  return waitForEditorContent(previousContent);
}

async function waitForEditorContent(previousContent) {
  for (let i = 0; i < 35; i += 1) {
    await sleep(80);
    const content = getMarkdownContent();
    if (!content) {
      continue;
    }
    if (content !== previousContent || i > 6) {
      return content;
    }
  }
  return getMarkdownContent() || '';
}

async function expandAllFolders(folderNode) {
  await openFolderIfNeeded(folderNode);
  const children = getDirectChildExplorerNodes(folderNode).filter(isFolderNode);
  for (const child of children) {
    await expandAllFolders(child);
  }
}

async function openFolderIfNeeded(folderNode) {
  if (folderNode.classList.contains('explorer-node--open')) {
    return;
  }
  const item = folderNode.querySelector(':scope > .explorer-node__item');
  if (!item) {
    return;
  }
  item.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  await sleep(120);
}

function collectFolderFiles(folderNode, pathParts, entries) {
  const children = getDirectChildExplorerNodes(folderNode);

  for (const child of children) {
    if (isFolderNode(child)) {
      const folderName = sanitizePathSegment(getExplorerNodeName(child) || 'folder');
      collectFolderFiles(child, pathParts.concat(folderName), entries);
      continue;
    }
    const fileName = sanitizePathSegment(ensureMdFileName(getExplorerNodeName(child)));
    const relativePath = pathParts.concat(fileName).join('/');
    entries.push({ node: child, relativePath });
  }
}

function getDirectChildExplorerNodes(folderNode) {
  const childrenContainer = folderNode.querySelector(':scope > .explorer-node__children');
  if (!childrenContainer) {
    return [];
  }
  return Array.from(childrenContainer.children).filter(
    (el) => el.classList && el.classList.contains('explorer-node')
  );
}

function getExplorerNodeName(node) {
  const item = node.querySelector(':scope > .explorer-node__item');
  return extractCandidateName((item || node).textContent || '');
}

function isFolderNode(node) {
  return !!node.classList?.contains('explorer-node--folder');
}

function ensureMdFileName(name) {
  const baseName = stripMdExtension((name || '').trim()) || 'untitled';
  return `${baseName}.md`;
}

function sanitizePathSegment(name) {
  return (name || 'untitled')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || 'untitled';
}

function ensureUniquePath(usedPaths, path) {
  if (!usedPaths.has(path)) {
    usedPaths.add(path);
    return path;
  }
  let index = 2;
  const dotIndex = path.lastIndexOf('.');
  const stem = dotIndex > -1 ? path.slice(0, dotIndex) : path;
  const ext = dotIndex > -1 ? path.slice(dotIndex) : '';
  let candidate = `${stem} (${index})${ext}`;
  while (usedPaths.has(candidate)) {
    index += 1;
    candidate = `${stem} (${index})${ext}`;
  }
  usedPaths.add(candidate);
  return candidate;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getMarkdownContent() {
  // StackEdit (current OSS codebase) editor root.
  const editorInner = document.querySelector('.editor__inner');
  if (editorInner?.textContent) {
    return normalizeMarkdownText(editorInner.textContent);
  }

  // CodeMirror v5
  const cmRoot = document.querySelector('.CodeMirror');
  if (cmRoot?.CodeMirror?.getValue) {
    return normalizeMarkdownText(cmRoot.CodeMirror.getValue());
  }

  // Monaco
  const monacoValue = tryGetMonacoValue();
  if (monacoValue) {
    return normalizeMarkdownText(monacoValue);
  }

  // Generic textarea fallback
  const textareas = Array.from(document.querySelectorAll('textarea'));
  const bestTextarea = textareas
    .map((el) => ({ el, len: (el.value || '').length }))
    .sort((a, b) => b.len - a.len)[0]?.el;

  if (bestTextarea?.value) {
    return normalizeMarkdownText(bestTextarea.value);
  }

  return null;
}

function tryGetMonacoValue() {
  try {
    const monaco = window.monaco;
    if (!monaco?.editor?.getModels) {
      return null;
    }

    const models = monaco.editor.getModels();
    if (!models?.length) {
      return null;
    }

    // Prefer the largest text model (usually main editor).
    const candidate = models
      .map((m) => ({ m, len: (m.getValue() || '').length }))
      .sort((a, b) => b.len - a.len)[0];

    return candidate?.m?.getValue?.() || null;
  } catch {
    return null;
  }
}

function getActiveFileName() {
  const activeSelectors = [
    '.explorer-node--selected > .explorer-node__item',
    '[role="treeitem"][aria-selected="true"]',
    '.file-item--active',
    '.explorer__item--active',
    '.sidebar__item--active',
    '.active'
  ];

  for (const selector of activeSelectors) {
    const node = document.querySelector(selector);
    if (!node) {
      continue;
    }
    const text = extractCandidateName(node.textContent || '');
    if (text) {
      return stripMdExtension(text);
    }
  }

  return null;
}

function getDocumentTitleFallback() {
  const title = document.title || '';
  const cleaned = title.replace(/\s*[—\-]\s*StackEdit\s*$/i, '').trim();
  return stripMdExtension(cleaned);
}

function extractCandidateName(raw) {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)[0] || null;
}

function stripMdExtension(name) {
  return name.replace(/\.md$/i, '').trim();
}

function normalizeMarkdownText(value) {
  if (typeof value !== 'string') {
    return '';
  }
  const normalized = value.replace(/\r\n?/g, '\n');
  return normalized.endsWith('\n') ? normalized : `${normalized}\n`;
}
