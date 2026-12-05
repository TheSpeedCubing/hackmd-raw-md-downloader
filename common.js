// Shared helpers for content.js and workspace.js.
// Content scripts of this extension share one isolated world per frame,
// so this sets a global that the later scripts read.
globalThis.HackmdMd = globalThis.HackmdMd || (() => {
  const UPLOAD_URL_RE = /https:\/\/hackmd\.io\/_uploads\/[^\s)\]"'<]+/g;

  function findUploadUrls(markdown) {
    return [...new Set(markdown.match(UPLOAD_URL_RE) || [])];
  }

  // Workspace / note-list pages (no single note on the page).
  function isWorkspacePage() {
    return location.pathname === "/" || location.pathname.startsWith("/team/");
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

  // Replaces HackMD-uploaded image URLs with Base64 data URLs.
  // onProgress(i, total, url) is called before each image.
  async function inlineImages(markdown, onProgress = () => {}) {
    const urls = findUploadUrls(markdown);

    let result = markdown;
    let success = 0;
    let failed = 0;

    for (let i = 0; i < urls.length; i++) {
      const url = urls[i];
      onProgress(i, urls.length, url);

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

    return { markdown: result, total: urls.length, success, failed };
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

  function titleToFilename(title) {
    const clean = (title || "").replace(/\s*-\s*HackMD\s*$/i, "").trim();
    return `${sanitizeFilename(clean || "hackmd")}.md`;
  }

  function saveMarkdown(markdown, filename) {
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
  }

  function shortenUrl(url) {
    if (url.length <= 56) return url;
    return url.slice(0, 42) + "..." + url.slice(-10);
  }

  return {
    findUploadUrls,
    isWorkspacePage,
    inlineImages,
    titleToFilename,
    saveMarkdown,
    shortenUrl
  };
})();
