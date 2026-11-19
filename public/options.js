const checkbox = document.getElementById("debug");
const status = document.getElementById("status");

chrome.storage.local.get({ debug: false }, (result) => {
  checkbox.checked = !!result.debug;
});

checkbox.addEventListener("change", () => {
  chrome.storage.local.set({ debug: checkbox.checked }, () => {
    status.textContent = checkbox.checked
      ? "Debug logging enabled."
      : "Debug logging disabled.";
  });
});
