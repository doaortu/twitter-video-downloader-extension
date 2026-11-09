import browser, { runtime } from "webextension-polyfill";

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

chrome.contextMenus.onClicked.addListener((info, tab) => {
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

chrome.runtime.onMessageExternal.addListener((message, _sender, sendResponse) => {
  switch (message.action) {
    case "download":
      if(!nativePort) nativePort = connectNative()
      nativePort.postMessage({
        action: "download",
        payload: message.payload,
      });
      totalJob += 1;
      showNotif('Download Progress', 'adding 1 job, total job: ' + totalJob)
      break;
    default:
      console.log("unknown command");
      break;
  }
});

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
  console.log("native disconnected", runtime.lastError);
}

function connectNative() {
  var hostName = "com.sample.native_msg_golang";
  let port = chrome.runtime.connectNative(hostName);
  port.onMessage.addListener(onNativeMessage);
  port.onDisconnect.addListener(onDisconnected);
  return port;
}
