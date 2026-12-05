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

  let rawButton = null;
  let base64Button = null;
  let status = null;

  const HACKMD_UPLOAD_URL_RE =
    /https:\/\/hackmd\.io\/_uploads\/[^\s)\]"'<]+/g;

  function ensureDownloadButtons() {
    if (rawButton && base64Button) return;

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

    rawButton = createButton("Download Raw MD");
    base64Button = createButton("Download MD with Base64 Images");

    rawButton.disabled = true;
    base64Button.disabled = true;

    rawButton.addEventListener("click", () => {
      const current = getCurrent();

      if (!current) {
        status.textContent = "HackMD MD: no markdown captured yet";
        return;
      }

      downloadMarkdown(current, current.doc.markdown, "Raw MD downloaded");
    });

    base64Button.addEventListener("click", async () => {
      const current = getCurrent();

      if (!current) {
        status.textContent = "HackMD MD: no markdown captured yet";
        return;
      }

      busy = true;
      setButtonsDisabled(true);

      const oldText = base64Button.textContent;
      base64Button.textContent = "Processing images...";

      try {
        const finalMarkdown = await inlineHackmdImagesAsBase64(current.doc.markdown);
        downloadMarkdown(current, finalMarkdown, "Base64 MD downloaded");
      } catch (err) {
        console.error("[HackMD MD Downloader] base64 download failed:", err);
        status.textContent = "Base64 download failed. See console.";
      } finally {
        busy = false;
        setButtonsDisabled(false);
        base64Button.textContent = oldText;
      }
    });

    wrapper.appendChild(status);
    wrapper.appendChild(rawButton);
    wrapper.appendChild(base64Button);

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
    if (rawButton) rawButton.disabled = disabled;
    if (base64Button) base64Button.disabled = disabled;
  }

  function downloadMarkdown(current, markdown, label) {
    const filename = getMarkdownFilename(current.title);

    const blob = new Blob([markdown], {
      type: "text/markdown;charset=utf-8"
    });

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");

    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = "none";

    document.body.appendChild(anchor);
    anchor.click();

    setTimeout(() => {
      URL.revokeObjectURL(url);
      anchor.remove();
    }, 0);

    const { source, revision } = current.doc;

    status.textContent =
      `${label}: ${filename}, ${markdown.length} chars` +
      (source ? ` from ${source}` : "") +
      (revision !== null ? `, revision ${revision}` : "");

    shownDoc = current.doc;
  }

  function getMarkdownFilename(title) {
    const rawTitle = title || document.title || "";

    const titleWithoutHackMD = rawTitle
      .replace(/\s*-\s*HackMD\s*$/i, "")
      .trim();

    const safeTitle = sanitizeFilename(titleWithoutHackMD || "hackmd");

    return `${safeTitle}.md`;
  }

  function sanitizeFilename(filename) {
    return filename
      .replace(/[\\/:*?"<>|]/g, "_")
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .replace(/\s+/g, " ")
      .replace(/[. ]+$/g, "")
      .trim()
      .slice(0, 180) || "hackmd";
  }

  async function inlineHackmdImagesAsBase64(markdown) {
    const urls = [...new Set(markdown.match(HACKMD_UPLOAD_URL_RE) || [])];

    if (urls.length === 0) {
      status.textContent = "No HackMD uploaded images found. Downloading raw markdown.";
      return markdown;
    }

    status.textContent = `Found ${urls.length} HackMD image(s). Converting...`;

    let result = markdown;
    let success = 0;
    let failed = 0;

    for (let i = 0; i < urls.length; i++) {
      const url = urls[i];

      status.textContent =
        `Converting image ${i + 1}/${urls.length}: ${shortenUrl(url)}`;

      try {
        const dataUrl = await fetchImageAsDataUrl(url);

        // 避免 regex escape 問題，用 split/join 替換所有相同 URL
        result = result.split(url).join(dataUrl);
        success++;
      } catch (err) {
        console.warn("[HackMD MD Downloader] image inline failed:", url, err);
        failed++;
      }
    }

    status.textContent =
      `Images converted: ${success}` +
      (failed ? `, failed: ${failed}. Failed URLs kept.` : "");

    return result;
  }

  async function fetchImageAsDataUrl(url) {
    const response = await chrome.runtime.sendMessage({
      type: "fetch-image-as-data-url",
      url
    });

    if (!response || !response.ok) {
      throw new Error(response?.error || "background fetch failed");
    }

    return response.dataUrl;
  }

  function shortenUrl(url) {
    if (url.length <= 56) return url;
    return url.slice(0, 42) + "..." + url.slice(-10);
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
    return new Set(markdown.match(HACKMD_UPLOAD_URL_RE) || []).size;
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

  ensureDownloadButtons();
})();
