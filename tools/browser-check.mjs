// tools/browser-check.mjs -- drive a real browser over CDP.
//   node tools/browser-check.mjs "http://127.0.0.1:8123/?selftest=1" [waitMs]
//
// Launches nothing: point it at an already-running headless Edge/Chrome with
// --remote-debugging-port=9222.  Waits, then prints the page's #err text and
// writes a screenshot next to it.

import fs from "node:fs";

const url = process.argv[2] || "http://127.0.0.1:8123/?selftest=1";
const waitMs = Number(process.argv[3] || 12000);
const outPng = process.argv[4] || "shots/cdp.png";

const list = await fetch("http://127.0.0.1:9222/json/list").then((r) => r.json());
const page = list.find((t) => t.type === "page");
if (!page) {
  console.error("no page target");
  process.exit(1);
}

const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const msgId = ++id;
    pending.set(msgId, { resolve, reject });
    ws.send(JSON.stringify({ id: msgId, method, params }));
  });

ws.addEventListener("message", (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(msg.error.message));
    else resolve(msg.result);
  }
});

await new Promise((r) => ws.addEventListener("open", r, { once: true }));
await send("Page.enable");
await send("Runtime.enable");
await send("Page.navigate", { url });
await new Promise((r) => setTimeout(r, waitMs));

const errText = await send("Runtime.evaluate", {
  expression: "document.getElementById('err').textContent",
  returnByValue: true,
});
const title = await send("Runtime.evaluate", { expression: "document.title", returnByValue: true });
const probe = await send("Runtime.evaluate", {
  expression: `(() => {
    const s = document.querySelector('#score')?.textContent;
    const r = document.querySelector('#racked')?.textContent;
    return s + ' ' + r;
  })()`,
  returnByValue: true,
});

console.log("BANNER:");
console.log(errText.result.value || "(empty)");
console.log("TITLE:", title.result.value);
console.log("HUD:", probe.result.value);

const shot = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(outPng, Buffer.from(shot.data, "base64"));
console.log("screenshot:", outPng);
ws.close();
