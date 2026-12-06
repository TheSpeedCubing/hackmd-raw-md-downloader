// Note pages: puts a "Download MD (with images)" button in HackMD's own
// top-right header. Runs in every frame: in book mode each chapter is an
// iframe with its own header, so each chapter gets its own button.
(() => {
  const { downloadWithImages, isWorkspacePage, toast } = globalThis.HackmdMd;

  // Workspace lists get per-note buttons from workspace.js instead.
  if (isWorkspacePage()) return;

  const LABEL = "Download MD (with images)";
  const MARK_ATTR = "data-hackmd-md-dl";
  // If no header slot shows up by then, fall back to a floating button.
  const FALLBACK_DELAY_MS = 3000;

  let latestMarkdown = "";
  let busy = false;
  let floatingButton = null;
  let fallbackTimer = null;

  async function onDownloadClick(event) {
    event.preventDefault();
    event.stopPropagation();

    if (busy) return;

    if (!latestMarkdown) {
      toast("HackMD MD: no markdown captured yet. Try reloading the page.");
      return;
    }

    busy = true;
    setDisabled(true);

    try {
      await downloadWithImages(latestMarkdown, document.title);
    } catch (err) {
      console.error("[HackMD MD Downloader] download failed:", err);
      toast(`Download failed: ${err.message}`);
    } finally {
      busy = false;
      setDisabled(false);
    }
  }

  function setDisabled(disabled) {
    for (const button of document.querySelectorAll(`[${MARK_ATTR}]`)) {
      button.disabled = disabled;
      button.style.opacity = disabled ? "0.5" : "";
    }
  }

  function decorate(button) {
    button.type = "button";
    button.title = LABEL;
    button.setAttribute("aria-label", LABEL);
    button.setAttribute(MARK_ATTR, "header");
    button.addEventListener("click", onDownloadClick);
    return button;
  }

  function icon(extraClass = "") {
    const i = document.createElement("i");
    i.className = `ph ph-download-simple ${extraClass}`.trim();
    i.setAttribute("aria-hidden", "true");
    return i;
  }

  // Classes that make HackMD's own scripts treat an element as one of theirs.
  function withoutHackmdHooks(className) {
    return className
      .split(/\s+/)
      .filter((c) => c && !/^(ui-|community-button$)/.test(c))
      .join(" ");
  }

  // Headers can exist in more than one copy (e.g. a full header and a compact
  // one that takes over on scroll), so every copy gets a button.

  // Edit / Both / View tabs of the editor: icons left of "Share".
  function mountInEditorNavbars() {
    let mounted = 0;

    for (const shareItem of document.querySelectorAll("ul.navbar-right > li.ui-share-button")) {
      const list = shareItem.parentElement;
      mounted++;
      if (list.querySelector(`[${MARK_ATTR}]`)) continue;

      const template = list.querySelector("button.ui-extra-revision");

      const button = decorate(document.createElement("button"));
      button.className = template
        ? withoutHackmdHooks(template.className)
        : "m-[6px] px-[10px] py-[10px] rounded border-0 bg-transparent flex items-center";
      button.appendChild(icon());

      const item = document.createElement("li");
      item.appendChild(button);
      list.insertBefore(item, shareItem);
    }

    return mounted;
  }

  // Published view (/@user/note) and book chapters: like / bookmark /
  // notification / theme icons.
  function mountInViewHeaders() {
    let mounted = 0;

    for (const themeIcon of document.querySelectorAll(".ph-paint-brush")) {
      const themeButton = themeIcon.closest("button");
      if (!themeButton) continue;

      const group = themeButton.parentElement;
      mounted++;
      if (group.querySelector(`[${MARK_ATTR}]`)) continue;

      const button = decorate(document.createElement("button"));
      button.setAttribute(MARK_ATTR, "view");
      button.className = withoutHackmdHooks(themeButton.className);
      button.appendChild(icon("text-normal leading-[14px]"));

      group.appendChild(button);
    }

    return mounted;
  }

  function mountFloating() {
    if (floatingButton || !document.body) return;

    floatingButton = decorate(document.createElement("button"));
    floatingButton.setAttribute(MARK_ATTR, "floating");
    floatingButton.textContent = LABEL;
    Object.assign(floatingButton.style, {
      position: "fixed",
      right: "16px",
      bottom: "16px",
      zIndex: "2147483647",
      padding: "8px 12px",
      borderRadius: "8px",
      border: "1px solid #999",
      background: "#fff",
      color: "#111",
      cursor: "pointer",
      fontSize: "13px",
      fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
      boxShadow: "0 2px 8px rgba(0,0,0,0.2)"
    });

    document.body.appendChild(floatingButton);
  }

  // The editor page also shows a like / theme bar above the rendered note;
  // when the editor navbar is there, one button in it is enough.
  function hasHeaderSlot() {
    if (mountInEditorNavbars() > 0) {
      for (const extra of document.querySelectorAll(`[${MARK_ATTR}="view"]`)) extra.remove();
      return true;
    }

    return mountInViewHeaders() > 0;
  }

  // Called on every DOM change while we have markdown: HackMD re-renders its
  // header, which can drop our button, so put it back when that happens.
  function ensureButton() {
    if (!latestMarkdown) return;

    if (hasHeaderSlot()) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
      if (floatingButton) {
        floatingButton.remove();
        floatingButton = null;
      }
      return;
    }

    if (!fallbackTimer && !floatingButton) {
      fallbackTimer = setTimeout(() => {
        fallbackTimer = null;
        if (!hasHeaderSlot()) mountFloating();
      }, FALLBACK_DELAY_MS);
    }
  }

  function receiveMarkdown(payload) {
    if (!payload || typeof payload.markdown !== "string") return;

    latestMarkdown = payload.markdown;
    ensureButton();
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;

    const data = event.data;
    if (data && data.source === "hackmd-md-copier" && data.type === "doc") {
      receiveMarkdown(data);
    }
  });

  let scheduled = false;
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      ensureButton();
    });
  });

  const start = () => {
    observer.observe(document.body, { childList: true, subtree: true });
    ensureButton();
  };

  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start);
})();
