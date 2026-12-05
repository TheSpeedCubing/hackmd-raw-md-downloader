chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.type !== "fetch-image-as-data-url") {
    return;
  }

  fetchImageAsDataUrl(message.url)
    .then((dataUrl) => {
      sendResponse({
        ok: true,
        dataUrl
      });
    })
    .catch((err) => {
      sendResponse({
        ok: false,
        error: String(err && err.message ? err.message : err)
      });
    });

  return true;
});

async function fetchImageAsDataUrl(url) {
  assertAllowedImageUrl(url);

  const response = await fetch(url, {
    credentials: "include",
    cache: "force-cache",
    redirect: "follow"
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const blob = await response.blob();

  if (!blob.type.startsWith("image/")) {
    throw new Error(`Not an image: ${blob.type || "unknown type"}`);
  }

  return blobToDataUrl(blob);
}

function assertAllowedImageUrl(urlString) {
  const url = new URL(urlString);

  const allowed =
    url.origin === "https://hackmd.io" &&
    url.pathname.startsWith("/_uploads/");

  if (!allowed) {
    throw new Error(`Blocked URL: ${urlString}`);
  }
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("FileReader result is not string"));
      }
    };

    reader.onerror = () => {
      reject(reader.error || new Error("FileReader failed"));
    };

    reader.readAsDataURL(blob);
  });
}