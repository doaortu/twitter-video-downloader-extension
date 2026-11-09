// Runs in the extension's isolated world. content.js runs in the page's main
// world (see manifest.json), so this relays download requests to the
// background worker using the extension's own runtime instead of a hardcoded
// extension ID.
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
