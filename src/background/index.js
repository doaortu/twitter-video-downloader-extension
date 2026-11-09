import browser from "webextension-polyfill";

browser.runtime.onInstalled.addListener(function() {
  chrome.contextMenus.create({
    id: "start-session",
    title: "Start Native Session",
    contexts: ["page"],
    targetUrlPatterns: ["*://twitter.com/*", "*://x.com/*"],
  });
  chrome.contextMenus.create({
    id: "stop-session",
    title: "Stop Native Session",
    contexts: ["all"],
  });
  browser.tabs
    .query({ url: ["*://twitter.com/*", "*://x.com/*"], currentWindow: true })
    .then(function(tabs) {
      tabs.forEach(function(tab) {
        browser.tabs.reload(tab.id);
      });
    });
});

function keepAlive() {
  // used to prevent background.js to sleep. we need it to keep listening to firebase connection
  return setInterval(chrome.runtime.getPlatformInfo, 20e3);
}

let nativePort = undefined;
let totalJob = 0, successJob = 0;

chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId == "start-session") {
    nativePort = connectNative();
    let keepAliveRef = keepAlive();
    console.log("setting keepAliveRef", keepAliveRef);
    chrome.storage.local.set({ keepAliveRef });
  } else if (info.menuItemId == "stop-session") {
    nativePort?.disconnect();
    chrome.storage.local.get("keepAliveRef", function(res) {
      console.log("getting keepAliveRef", res.keepAliveRef);
      clearInterval(res.keepAliveRef);
    });
    chrome.storage.local.set({ keepAliveRef: null });
  }
});

function handleMessage(message) {
  if (message?.action !== "download") {
    console.log("unknown command");
    return;
  }
  if (!nativePort) {
    nativePort = connectNative();
  }
  if (!nativePort) {
    showNotif("Download Failed", "Native messaging host is not installed");
    return;
  }
  try {
    nativePort.postMessage({
      action: "download",
      payload: message.payload,
    });
    totalJob += 1;
    showNotif("Download Progress", "adding 1 job, total job: " + totalJob);
  } catch (e) {
    console.error("failed to send message to native host", e);
    nativePort = undefined;
    showNotif("Download Failed", String(e?.message ?? e));
  }
}

// Requests are relayed by inject.js (isolated content script). Keep the
// external listener as well so older injected builds keep working.
chrome.runtime.onMessage.addListener(handleMessage);
chrome.runtime.onMessageExternal.addListener(handleMessage);

function onNativeMessage(message) {
  console.log(message);
  if(message.success) successJob += 1;
  showNotif('Download Progress', 'done: ' + successJob + ', out of: ' + totalJob)
}

/**
 * @param {string} title
 * @param {string} message
 */
function showNotif(title, message) {
  // console.log(title, message);
  chrome.notifications.create("progress-toast", {
    type: "basic",
    iconUrl: chrome.runtime.getURL("icons/icon-32.png"),
    title: title ?? '', message: message ?? '',
    isClickable: false,
  });
}

function onDisconnected() {
  const lastError = chrome.runtime.lastError;
  console.error("native disconnected", lastError?.message ?? lastError);
  nativePort = undefined;
  if (lastError) {
    showNotif("Native host disconnected", lastError.message);
  }
}

function connectNative() {
  const hostName = "com.sample.native_msg_golang";
  try {
    const port = chrome.runtime.connectNative(hostName);
    port.onMessage.addListener(onNativeMessage);
    port.onDisconnect.addListener(onDisconnected);
    return port;
  } catch (e) {
    console.error("failed to connect to native host", e);
    return undefined;
  }
}
