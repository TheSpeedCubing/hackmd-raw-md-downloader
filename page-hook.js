(() => {
  const DEBUG = true;

  let latestMarkdown = "";

  function log(...args) {
    if (DEBUG) console.log("[HackMD MD Copier MAIN]", ...args);
  }

  // minLength filters out unrelated short strings from console.log;
  // publishProps is authoritative, so it passes 1.
  function emitMarkdown(markdown, source, minLength = 50) {
    if (typeof markdown !== "string") return;
    if (!markdown.trim()) return;
    if (markdown.length < minLength) return;

    latestMarkdown = markdown;

    log("captured markdown from", source, markdown.length, "chars");

    window.dispatchEvent(
      new CustomEvent("hackmd-md-copier:doc", {
        detail: {
          markdown,
          source
        }
      })
    );

    window.postMessage(
      {
        source: "hackmd-md-copier",
        type: "doc",
        markdown,
        captureSource: source
      },
      "*"
    );
  }

  window.__hackmdMdCopierGet = () => latestMarkdown;

  function patchConsoleLog() {
    const originalLog = console.log;

    if (originalLog.__hackmdMdCopierWrapped) {
      log("console.log already patched");
      return;
    }

    function patchedConsoleLog(...args) {
      try {
        for (const arg of args) {
          if (
            arg &&
            typeof arg === "object" &&
            typeof arg.markdownText === "string" &&
            arg.markdownText.length > 50
          ) {
            emitMarkdown(arg.markdownText, "console.log options");
          }
        }
      } catch (err) {
        // 不影響原本 console.log 行為
      }

      return originalLog.apply(this, args);
    }

    Object.defineProperty(patchedConsoleLog, "__hackmdMdCopierWrapped", {
      value: true
    });

    console.log = patchedConsoleLog;

    log("console.log patched");
  }

  // View / published mode (e.g. https://hackmd.io/@user/noteId):
  // the page sets `window.publishProps = JSON.parse(...)` with a `markdown` field.
  function emitFromPublishProps(props, source) {
    if (props && typeof props.markdown === "string") {
      emitMarkdown(props.markdown, source, 1);
    }
  }

  function hookPublishProps() {
    const existing = Object.getOwnPropertyDescriptor(window, "publishProps");

    if (existing && !existing.configurable) {
      log("publishProps not configurable, relying on DOMContentLoaded check");
      return;
    }

    let value = existing ? existing.value : undefined;

    Object.defineProperty(window, "publishProps", {
      configurable: true,
      enumerable: true,
      get() {
        return value;
      },
      set(next) {
        value = next;
        try {
          emitFromPublishProps(next, "publishProps");
        } catch (err) {
          // 不影響頁面原本行為
        }
      }
    });

    if (value) emitFromPublishProps(value, "publishProps");
  }

  patchConsoleLog();
  hookPublishProps();

  // Fallback in case the setter was bypassed or the content script
  // was not listening yet when publishProps was assigned.
  document.addEventListener("DOMContentLoaded", () => {
    emitFromPublishProps(window.publishProps, "publishProps (DOMContentLoaded)");
  });

  log("installed");
})();