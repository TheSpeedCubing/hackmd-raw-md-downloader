(() => {
  let latestMarkdown = "";
  let latestRevision = null;
  let latestSource = "";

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
      if (!latestMarkdown) {
        status.textContent = "HackMD MD: no markdown captured yet";
        return;
      }

      downloadMarkdown(latestMarkdown, "Raw MD downloaded");
    });

    base64Button.addEventListener("click", async () => {
      if (!latestMarkdown) {
        status.textContent = "HackMD MD: no markdown captured yet";
        return;
      }

      setButtonsDisabled(true);

      const oldText = base64Button.textContent;
      base64Button.textContent = "Processing images...";

      try {
        const finalMarkdown = await inlineHackmdImagesAsBase64(latestMarkdown);
        downloadMarkdown(finalMarkdown, "Base64 MD downloaded");
      } catch (err) {
        console.error("[HackMD MD Downloader] base64 download failed:", err);
        status.textContent = "Base64 download failed. See console.";
      } finally {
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

  function downloadMarkdown(markdown, label) {
    const filename = getMarkdownFilename();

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

    status.textContent =
      `${label}: ${filename}, ${markdown.length} chars` +
      (latestSource ? ` from ${latestSource}` : "") +
      (latestRevision !== null ? `, revision ${latestRevision}` : "");
  }

  function getMarkdownFilename() {
    const rawTitle = document.title || "";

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

  function receiveMarkdown(payload) {
    if (!payload || typeof payload.markdown !== "string") return;

    latestMarkdown = payload.markdown;
    latestRevision = payload.revision ?? null;
    latestSource = payload.captureSource || payload.source || "";

    ensureDownloadButtons();

    rawButton.disabled = false;
    base64Button.disabled = false;

    const imageCount = countHackmdImages(latestMarkdown);

    status.textContent =
      `HackMD MD captured: ${latestMarkdown.length} chars` +
      (imageCount ? `, ${imageCount} image URL(s)` : "") +
      (latestSource ? ` from ${latestSource}` : "") +
      (latestRevision !== null ? `, revision ${latestRevision}` : "");
  }

  function countHackmdImages(markdown) {
    return new Set(markdown.match(HACKMD_UPLOAD_URL_RE) || []).size;
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;

    const data = event.data;
    if (!data || data.source !== "hackmd-md-copier") return;

    if (data.type === "doc") {
      receiveMarkdown(data);
    }
  });

  window.addEventListener("hackmd-md-copier:doc", (event) => {
    receiveMarkdown(event.detail);
  });

  ensureDownloadButtons();
})();