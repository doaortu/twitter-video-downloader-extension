// Runs in the extension's isolated world. content.js runs in the page's main
// world (see manifest.json), so this relays download requests to the
// background worker using the extension's own runtime instead of a hardcoded
// extension ID.
import { debug } from "./content/debug";

function applyDebugSetting(value) {
  try {
    if (value) {
      localStorage.setItem("tvd-debug", "1");
    } else {
      localStorage.removeItem("tvd-debug");
    }
  } catch (e) {
    // localStorage can be unavailable in some contexts.
  }
  window.postMessage(
    {
      source: "twitter-video-downloader",
      action: "debug-changed",
      enabled: !!value,
    },
    "*"
  );
}

chrome.storage.local.get({ debug: false }, (result) => {
  applyDebugSetting(!!result.debug);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.debug) {
    applyDebugSetting(!!changes.debug.newValue);
  }
});

debug("isolated content script loaded");

const MESSAGE_SOURCE = "twitter-video-downloader";

window.addEventListener("message", function (event) {
  if (event.source !== window) {
    return;
  }
  const message = event.data;
  if (
    !message ||
    message.source !== MESSAGE_SOURCE ||
    message.action !== "download"
  ) {
    return;
  }
  chrome.runtime.sendMessage({
    action: "download",
    payload: message.payload,
  });
});
