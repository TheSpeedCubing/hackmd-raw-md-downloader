// Adds a download button to every note in workspace lists
// (e.g. https://hackmd.io/?nav=overview), in both grid and list views.
(() => {
  if (window !== window.top) return;

  const { isWorkspacePage, inlineImages, titleToFilename, saveMarkdown } =
    globalThis.HackmdMd;

  // https://hackmd.io/<noteId> or https://hackmd.io/@user/<slug>
  const NOTE_URL_RE =
    /^https:\/\/hackmd\.io\/(?:[A-Za-z0-9_-]{20,}|@[^/?#]+\/[^/?#]+)\/?$/;

  const MARK = "hackmdMdDl";

  const DOWNLOAD_ICON =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="16" height="16" fill="currentColor" aria-hidden="true">' +
    '<path d="M224 144v64a8 8 0 0 1-8 8H40a8 8 0 0 1-8-8v-64a8 8 0 0 1 16 0v56h160v-56a8 8 0 0 1 16 0Zm-101.66 5.66a8 8 0 0 0 11.32 0l40-40a8 8 0 0 0-11.32-11.32L136 124.69V32a8 8 0 0 0-16 0v92.69L93.66 98.34a8 8 0 0 0-11.32 11.32Z"/>' +
    "</svg>";

  // Where to put the button, next to HackMD's own hover actions.
  function findSlot(anchor) {
    // Grid view: the whole card is the link; actions sit in its header.
    const dotsIcon = anchor.querySelector(".ph-dots-three-outline");
    if (dotsIcon && anchor.querySelector("article")) {
      const dots = dotsIcon.closest("button");
      if (dots) return { parent: dots.parentElement, before: dots, template: dots };
    }

    // List view: the link is only the title, next to a cell with the note's
    // icons. HackMD's own hover actions only show on wide screens, so the
    // button goes into that icon cell instead.
    const iconCell = anchor.previousElementSibling;
    if (anchor.closest("li") && anchor.closest(".group") && iconCell && iconCell.tagName === "SPAN") {
      return { parent: iconCell, before: null, template: null };
    }

    return null;
  }

  function noteTitle(anchor) {
    const article = anchor.querySelector("article");
    return (article ? article.textContent : anchor.textContent).trim();
  }

  function swallow(event) {
    event.stopPropagation();
  }

  function createButton(anchor, template) {
    const button = document.createElement("button");
    button.type = "button";

    if (template) {
      // Same look (and hover-only visibility) as HackMD's own card actions.
      button.className = template.className;
    } else {
      // Shown on row hover, like HackMD's own row actions.
      button.className = "invisible group-hover:visible group-focus:visible";
      Object.assign(button.style, {
        display: "inline-flex",
        alignItems: "center",
        padding: "4px",
        margin: "-4px 0 -4px 2px",
        border: "none",
        borderRadius: "4px",
        background: "transparent",
        color: "inherit",
        cursor: "pointer"
      });
    }

    button.title = "Download MD (with images)";
    button.setAttribute("aria-label", "Download MD (with images)");
    button.dataset[MARK] = "button";
    button.innerHTML = DOWNLOAD_ICON;

    // The button lives inside the note link (grid) or row (list):
    // keep HackMD from opening the note or selecting the row.
    for (const type of ["pointerdown", "mousedown", "mouseup", "pointerup"]) {
      button.addEventListener(type, swallow);
    }

    button.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();

      if (button.disabled) return;

      const noteUrl = anchor.href.replace(/\/$/, "");
      const title = noteTitle(anchor);

      button.disabled = true;
      button.style.opacity = "0.5";
      toast(`Downloading "${title || noteUrl}"...`);

      try {
        const response = await fetch(`${noteUrl}/download`, { credentials: "include" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const markdown = await response.text();
        const result = await inlineImages(markdown, (i, total) => {
          toast(`"${title}": image ${i + 1}/${total}...`);
        });

        const filename = titleToFilename(title);
        saveMarkdown(result.markdown, filename);

        toast(
          `Downloaded ${filename}` +
            (result.total ? `, images ${result.success}/${result.total}` : "")
        );
      } catch (err) {
        console.error("[HackMD MD Downloader] note download failed:", noteUrl, err);
        toast(`Download failed: ${err.message}`);
      } finally {
        button.disabled = false;
        button.style.opacity = "";
      }
    });

    return button;
  }

  function scan() {
    if (!isWorkspacePage()) return;

    for (const anchor of document.querySelectorAll("a[href]")) {
      if (!NOTE_URL_RE.test(anchor.href)) continue;

      const slot = findSlot(anchor);
      if (!slot) continue; // not a note row/card (e.g. a plain link)

      // Checked on every scan (not by marking the link), so a button that
      // React removed on re-render is added back, and never twice.
      if (slot.parent.querySelector('[data-hackmd-md-dl="button"]')) continue;

      slot.parent.insertBefore(createButton(anchor, slot.template), slot.before);
    }
  }

  let toastEl = null;
  let toastTimer = null;

  function toast(text) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      Object.assign(toastEl.style, {
        position: "fixed",
        right: "16px",
        bottom: "16px",
        zIndex: "2147483647",
        padding: "6px 10px",
        borderRadius: "8px",
        background: "rgba(0, 0, 0, 0.8)",
        color: "white",
        fontSize: "12px",
        fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
        maxWidth: "460px",
        wordBreak: "break-word",
        pointerEvents: "none"
      });
      document.body.appendChild(toastEl);
    }

    toastEl.textContent = text;
    toastEl.style.display = "block";

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.style.display = "none";
    }, 4000);
  }

  let scheduled = false;

  function scheduleScan() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      scan();
    });
  }

  const start = () => {
    new MutationObserver(scheduleScan).observe(document.body, {
      childList: true,
      subtree: true
    });
    scan();
  };

  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start);
})();
