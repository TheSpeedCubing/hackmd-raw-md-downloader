(() => {
  const IS_TOP = window === window.top;

  // Book mode (https://hackmd.io/@user/book/<chapter-url>) shows each chapter
  // in a same-origin iframe. Inside such a frame we build no UI and only
  // forward the captured markdown to the top frame.
  if (!IS_TOP) {
    const forward = (payload) => {
      if (!payload || typeof payload.markdown !== "string") return;

      try {
        window.top.postMessage(
          {
            source: "hackmd-md-copier-frame",
            type: "doc",
            markdown: payload.markdown,
            revision: payload.revision ?? null,
            captureSource: payload.captureSource || payload.source || "",
            title: document.title
          },
          location.origin
        );
      } catch (err) {
        // top frame is not reachable; nothing to do
      }
    };

    window.addEventListener("message", (event) => {
      if (event.source !== window) return;

      const data = event.data;
      if (data && data.source === "hackmd-md-copier" && data.type === "doc") {
        forward(data);
      }
    });

    return;
  }

  // Markdown captured in this (top) frame.
  let ownDoc = null;
  // Markdown captured in book-mode chapter iframes, keyed by frame window.
  const frameDocs = new WeakMap();
  // The doc the status line currently describes.
  let shownDoc = null;
  let busy = false;

  let downloadButton = null;
  let status = null;

  const { findUploadUrls, inlineImages, titleToFilename, saveMarkdown, shortenUrl } =
    globalThis.HackmdMd;

  function ensureDownloadButtons() {
    if (downloadButton) return;

    const wrapper = document.createElement("div");
    wrapper.style.position = "fixed";
    wrapper.style.right = "16px";
    wrapper.style.bottom = "16px";
    wrapper.style.zIndex = "2147483647";
    wrapper.style.display = "flex";
    wrapper.style.flexDirection = "column";
    wrapper.style.gap = "6px";
    wrapper.style.alignItems = "flex-end";
    wrapper.style.fontFamily =
      "system-ui, -apple-system, BlinkMacSystemFont, sans-serif";

    status = document.createElement("div");
    status.textContent = "HackMD MD: waiting";
    status.style.padding = "6px 10px";
    status.style.borderRadius = "8px";
    status.style.background = "rgba(0, 0, 0, 0.75)";
    status.style.color = "white";
    status.style.fontSize = "12px";
    status.style.maxWidth = "460px";
    status.style.wordBreak = "break-word";

    // HackMD-uploaded images are embedded as Base64 so the file works offline.
    downloadButton = createButton("Download MD (with images)");
    downloadButton.disabled = true;

    downloadButton.addEventListener("click", async () => {
      const current = getCurrent();

      if (!current) {
        status.textContent = "HackMD MD: no markdown captured yet";
        return;
      }

      busy = true;
      setButtonsDisabled(true);

      const oldText = downloadButton.textContent;
      downloadButton.textContent = "Processing images...";

      try {
        const finalMarkdown = await inlineHackmdImagesAsBase64(current.doc.markdown);
        downloadMarkdown(current, finalMarkdown, "MD downloaded");
      } catch (err) {
        console.error("[HackMD MD Downloader] download failed:", err);
        status.textContent = "Download failed. See console.";
      } finally {
        busy = false;
        setButtonsDisabled(false);
        downloadButton.textContent = oldText;
      }
    });

    wrapper.appendChild(status);
    wrapper.appendChild(downloadButton);

    const mount = () => {
      if (document.body) {
        document.body.appendChild(wrapper);
      } else {
        requestAnimationFrame(mount);
      }
    };

    mount();
  }

  function createButton(text) {
    const button = document.createElement("button");

    button.textContent = text;
    button.style.padding = "8px 12px";
    button.style.borderRadius = "8px";
    button.style.border = "1px solid #999";
    button.style.background = "#fff";
    button.style.color = "#111";
    button.style.cursor = "pointer";
    button.style.fontSize = "13px";
    button.style.boxShadow = "0 2px 8px rgba(0,0,0,0.2)";
    button.style.minWidth = "260px";
    button.style.textAlign = "center";

    return button;
  }

  function setButtonsDisabled(disabled) {
    if (downloadButton) downloadButton.disabled = disabled;
  }

  function downloadMarkdown(current, markdown, label) {
    const filename = titleToFilename(current.title || document.title);

    saveMarkdown(markdown, filename);

    const { source, revision } = current.doc;

    status.textContent =
      `${label}: ${filename}, ${markdown.length} chars` +
      (source ? ` from ${source}` : "") +
      (revision !== null ? `, revision ${revision}` : "");

    shownDoc = current.doc;
  }

  async function inlineHackmdImagesAsBase64(markdown) {
    const result = await inlineImages(markdown, (i, total, url) => {
      status.textContent = `Converting image ${i + 1}/${total}: ${shortenUrl(url)}`;
    });

    if (result.failed) {
      console.warn(
        `[HackMD MD Downloader] ${result.failed}/${result.total} image(s) kept as URLs`
      );
    }

    return result.markdown;
  }

  function toDoc(payload) {
    if (!payload || typeof payload.markdown !== "string") return null;

    return {
      markdown: payload.markdown,
      revision: payload.revision ?? null,
      source: payload.captureSource || payload.source || "",
      title: payload.title || ""
    };
  }

  // The visible chapter iframe wins (book mode); otherwise this frame's own doc.
  function getCurrent() {
    for (const iframe of document.querySelectorAll("iframe")) {
      if (iframe.offsetParent === null) continue; // hidden chapter

      const doc = frameDocs.get(iframe.contentWindow);
      if (!doc) continue;

      let title = doc.title;
      try {
        title = iframe.contentDocument.title || title;
      } catch (err) {
        // keep the title sent with the doc
      }

      return { doc, title };
    }

    return ownDoc ? { doc: ownDoc, title: document.title } : null;
  }

  function refreshStatus() {
    ensureDownloadButtons();

    const current = getCurrent();
    shownDoc = current ? current.doc : null;

    if (!current) {
      setButtonsDisabled(true);
      status.textContent = "HackMD MD: waiting";
      return;
    }

    setButtonsDisabled(false);

    const { markdown, source, revision } = current.doc;
    const imageCount = countHackmdImages(markdown);

    status.textContent =
      `HackMD MD captured: ${markdown.length} chars` +
      (imageCount ? `, ${imageCount} image URL(s)` : "") +
      (source ? ` from ${source}` : "") +
      (revision !== null ? `, revision ${revision}` : "");
  }

  function receiveMarkdown(payload) {
    const doc = toDoc(payload);
    if (!doc) return;

    ownDoc = doc;
    if (!busy) refreshStatus();
  }

  function countHackmdImages(markdown) {
    return findUploadUrls(markdown).length;
  }

  window.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.type !== "doc") return;

    if (event.source === window && data.source === "hackmd-md-copier") {
      receiveMarkdown(data);
      return;
    }

    if (
      data.source === "hackmd-md-copier-frame" &&
      event.origin === location.origin &&
      event.source &&
      event.source !== window
    ) {
      const doc = toDoc(data);
      if (!doc) return;

      frameDocs.set(event.source, doc);
      if (!busy) refreshStatus();
    }
  });

  window.addEventListener("hackmd-md-copier:doc", (event) => {
    receiveMarkdown(event.detail);
  });

  // Book mode switches chapters by showing another iframe without reloading,
  // so keep the status line in sync with the visible chapter.
  setInterval(() => {
    if (busy || !status) return;

    const current = getCurrent();
    if ((current ? current.doc : null) !== shownDoc) refreshStatus();
  }, 1000);

  // Workspace lists get per-note buttons from workspace.js instead.
  if (!globalThis.HackmdMd.isWorkspacePage()) ensureDownloadButtons();
})();
