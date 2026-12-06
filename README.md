# hackmd-raw-md-downloader

A Chrome extension (Manifest V3) that downloads the raw Markdown of a HackMD note as a `.md` file, with uploaded images embedded as Base64.

## Features

- **Download MD (with images)**: saves the note's Markdown source, replacing every `https://hackmd.io/_uploads/...` image URL with a Base64 data URL so the file works offline without broken images. If the note has no HackMD-uploaded images, the source is saved unchanged.
- **On note pages** the button is a download icon in HackMD's own top-right header: left of **Share** in the editor, after the theme (brush) icon on published and book-mode pages.
- The file is named after the page title, with the `- HackMD` suffix removed and illegal filename characters replaced.
- **Workspace lists** (`https://hackmd.io/?nav=overview`): every note gets its own download icon, shown on hover (next to `⋯` in grid view, next to the note icon in list view). It downloads that note without opening it.

## Installation

1. Clone or download this repository.
2. Open `chrome://extensions` in Chrome (or any Chromium-based browser).
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the repository folder.

## Usage

1. Open a note on `https://hackmd.io/`: edit mode, view mode (`https://hackmd.io/@user/noteId`) or book mode (`https://hackmd.io/@user/book/<chapter>`). In book mode each chapter has its own icon, which downloads that chapter.
2. Click the download icon in the top-right header (tooltip: **Download MD (with images)**). A message in the bottom-right corner shows progress.

The icon appears once the Markdown has been captured. If it doesn't, reload the page: the extension must be active before the note loads. If HackMD's header can't be found, a floating **Download MD (with images)** button appears in the bottom-right corner instead.

In your workspace, hover a note and click its download icon instead.

## How it works

| File | Role |
| --- | --- |
| `manifest.json` | Declares the extension, its content scripts and host permissions (`hackmd.io` only). |
| `page-hook.js` | Runs in the page's own JavaScript context (`world: "MAIN"`) at `document_start`. In edit/both mode it wraps `console.log` and captures any logged object with a `markdownText` string. In view (published) mode, such as `https://hackmd.io/@user/noteId`, it hooks `window.publishProps` and reads its `markdown` field. Either way it passes the Markdown to the content script with `postMessage`. |
| `common.js` | Shared helpers for the two scripts below: embedding HackMD-uploaded images as Base64 (through the background script), building filenames, saving the file and showing progress messages. |
| `content.js` | Runs in every frame, so each book-mode chapter iframe handles its own note. Once Markdown is captured, it puts a download icon into each copy of HackMD's header (the editor navbar, or the published-view icon bar) and puts it back if HackMD re-renders the header. Falls back to a floating button if no header is found. Not used on workspace pages. |
| `workspace.js` | On workspace pages (`/` and `/team/...`) it adds a download icon to each note card or row, and keeps adding them as HackMD re-renders the list. A click fetches `https://hackmd.io/<note>/download` with your cookies, embeds the images and saves the file named after the note's title. |
| `background.js` | Service worker that fetches images with the user's cookies and returns them as data URLs. Only URLs under `https://hackmd.io/_uploads/` are allowed. |

## Limitations

- Capturing depends on HackMD internals: in edit mode, its frontend logging an object that contains `markdownText`; in view mode, the page's `window.publishProps.markdown`. If HackMD changes either, capturing for that mode will stop working.
- Only images uploaded to HackMD (`hackmd.io/_uploads/`) are embedded. Images hosted elsewhere keep their original URLs.
- Images that fail to download keep their original URLs. The progress message shows how many failed.
- The header icon depends on HackMD's header markup (the editor's **Share** item, the published view's theme button). If HackMD redesigns it, you get the floating button instead.
- Workspace buttons depend on HackMD's list markup (the card's `⋯` button in grid view, the icon cell in list view). If HackMD redesigns the list, the icons may stop appearing.
- `page-hook.js` has `DEBUG = true`, so it logs to the browser console. Set it to `false` to silence it.

## Privacy

The extension sends no data anywhere. The Markdown and images stay in your browser, and the only network requests go to `hackmd.io` (note downloads and images).

## Disclaimer

Only download notes you have permission to copy. Respect the note author's rights and HackMD's terms of service.
