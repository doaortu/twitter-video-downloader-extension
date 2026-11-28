#!/usr/bin/env node
// Usage: node scripts/cdp-eval.mjs <port> <url-substring> '<expression>'
const [portArg, targetArg, expression] = process.argv.slice(2);
if (!expression) {
  console.error(
    "usage: node scripts/cdp-eval.mjs <port> <url-substring> '<expression>'"
  );
  process.exit(1);
}

const port = portArg || "9222";
const target = targetArg || "x.com";
const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) =>
  r.json()
);
const page = list.find(
  (item) => item.type === "page" && (item.url || "").includes(target)
);
if (!page) {
  console.error("target not found. pages:", list.map((item) => item.url));
  process.exit(1);
}

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener("open", resolve);
  ws.addEventListener("error", reject);
});

const id = 1;
ws.send(
  JSON.stringify({
    id,
    method: "Runtime.evaluate",
    params: { expression, returnByValue: true, awaitPromise: true },
  })
);

const message = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("CDP timeout")), 15000);
  ws.addEventListener("message", (event) => {
    const data = JSON.parse(event.data);
    if (data.id === id) {
      clearTimeout(timer);
      resolve(data);
    }
  });
  ws.addEventListener("error", reject);
});
ws.close();

const exception = message.result?.exceptionDetails;
if (exception) {
  console.error(JSON.stringify(exception, null, 2));
  process.exit(1);
}

const value = message.result?.result?.value;
console.log(typeof value === "string" ? value : JSON.stringify(value, null, 2));
