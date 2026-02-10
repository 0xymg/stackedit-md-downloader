# StackEdit Menubar Downloader

Chrome extension for StackEdit.io that adds quick export actions in the file tree menu:
- **Download .md** for a single file
- **Download .zip** for a folder (includes nested Markdown files)

## Features

- Works directly inside `https://stackedit.io/app`
- Uses StackEdit's own file tree context menu
- Exports file content as UTF-8 Markdown
- Builds ZIP archives for folders with nested structure preserved

## Installation (Developer Mode)

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select this folder: `stackedit-md-downloader`

## Usage

1. Open `https://stackedit.io/app`
2. Right-click an item in the file tree
3. Select:
   - **Download .md** for files
   - **Download .zip** for folders

## Notes

- The extension targets StackEdit's current DOM structure.
- If StackEdit updates internal class names, selectors in `content.js` may require a small update.
