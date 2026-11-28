const MAX_LOGS = 1000;
const MAX_RESPONSES = 2;

let logs = [];
let responses = [];
let videoMapSnapshot = null;
let installed = false;

function enabled() {
  try {
    return window.localStorage.getItem("tvd-debug") === "1";
  } catch (e) {
    return false;
  }
}

function safe(value) {
  if (value instanceof Error) {
    return value.stack || value.message;
  }
  try {
    return JSON.parse(JSON.stringify(value));
  } catch (e) {
    return String(value);
  }
}

function record(level, args) {
  if (!enabled()) return;
  logs.push({
    time: new Date().toISOString(),
    level,
    args: args.map(safe),
  });
  if (logs.length > MAX_LOGS) {
    logs.shift();
  }
}

export function debug(...args) {
  if (!enabled()) return;
  record("log", args);
  console.log("[TVD]", ...args);
}

export function warn(...args) {
  if (!enabled()) return;
  record("warn", args);
  console.warn("[TVD]", ...args);
}

export function setVideoMap(map) {
  videoMapSnapshot = map;
}

export function recordResponse(url, response) {
  // Keep the latest timeline responses even when debug is off, so enabling
  // debug after a problem still produces a useful report.
  responses.push({
    url,
    capturedAt: new Date().toISOString(),
    response,
  });
  if (responses.length > MAX_RESPONSES) {
    responses.shift();
  }
}

export function installDebugUi() {
  if (installed) return;
  installed = true;

  window.addEventListener("error", (event) => {
    record("error", [
      event.message,
      event.filename,
      event.lineno,
      event.colno,
      event.error,
    ]);
  });
  window.addEventListener("unhandledrejection", (event) => {
    record("error", ["unhandledrejection", event.reason]);
  });

  const button = document.createElement("button");
  button.id = "tvd-debug-download";
  button.type = "button";
  button.textContent = "TVD debug ⭳";
  button.title = "Download TVD debug report";
  button.style.position = "fixed";
  button.style.right = "16px";
  button.style.bottom = "16px";
  button.style.zIndex = "2147483647";
  button.style.padding = "8px 12px";
  button.style.border = "1px solid #2f3336";
  button.style.borderRadius = "9999px";
  button.style.background = "#16181c";
  button.style.color = "#77ba99";
  button.style.font = "600 12px system-ui, sans-serif";
  button.style.cursor = "pointer";
  button.style.boxShadow = "0 4px 12px rgba(0, 0, 0, 0.4)";
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    downloadDebugReport();
  });

  (document.body || document.documentElement).appendChild(button);
  updateDebugUi();

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const message = event.data;
    if (
      message &&
      message.source === "twitter-video-downloader" &&
      message.action === "debug-changed"
    ) {
      updateDebugUi();
    }
  });
}

function updateDebugUi() {
  const button = document.getElementById("tvd-debug-download");
  if (button) {
    button.style.display = enabled() ? "block" : "none";
  }
}

function cleanedHtml() {
  const clone = document.documentElement.cloneNode(true);
  clone.querySelectorAll("script, style").forEach((element) => element.remove());
  const debugButton = clone.querySelector("#tvd-debug-download");
  if (debugButton) {
    debugButton.remove();
  }
  return clone.outerHTML;
}

function buildReport() {
  const buttons = Array.from(document.querySelectorAll(".extension-button"));
  const html = cleanedHtml();

  return {
    generatedAt: new Date().toISOString(),
    url: window.location.href,
    title: document.title,
    userAgent: navigator.userAgent,
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio,
    },
    debugEnabled: enabled(),
    counts: {
      articles: document.querySelectorAll("article").length,
      groups: document.querySelectorAll("[role='group']").length,
      extensionButtons: buttons.length,
      htmlLength: html.length,
    },
    videoMap: videoMapSnapshot,
    logs: logs.slice(),
    responses: responses.map((entry) => ({
      url: entry.url,
      capturedAt: entry.capturedAt,
      response: entry.response,
    })),
    dom: {
      html,
      extensionButtons: buttons.map((button) => {
        const rect = button.getBoundingClientRect();
        const style = window.getComputedStyle(button);
        return {
          rect: {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
          },
          style: {
            display: style.display,
            visibility: style.visibility,
            opacity: style.opacity,
            color: style.color,
          },
          html: button.outerHTML,
        };
      }),
    },
  };
}

export function downloadDebugReport() {
  const report = buildReport();
  const blob = new Blob([JSON.stringify(report, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download =
    "tvd-debug-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
