function enabled() {
  try {
    return window.localStorage.getItem("tvd-debug") === "1";
  } catch (e) {
    return false;
  }
}

export function debug(...args) {
  if (enabled()) {
    console.log("[TVD]", ...args);
  }
}

export function warn(...args) {
  if (enabled()) {
    console.warn("[TVD]", ...args);
  }
}
