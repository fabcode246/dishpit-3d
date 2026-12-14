// tools/drag-shot.mjs -- press a dish, drag it over a slot, shoot the bubble.
const list = await fetch("http://127.0.0.1:9222/json/list").then(r => r.json());
const page = list.find(t => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pend = new Map();
const send = (method, params={}) => new Promise((res, rej) => { const i=++id; pend.set(i,{res,rej}); ws.send(JSON.stringify({id:i,method,params})); });
ws.addEventListener("message", e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } });
await new Promise(r => ws.addEventListener("open", r, {once:true}));
const shot = async (path) => {
  const s = await send("Page.captureScreenshot", { format: "png" });
  (await import("node:fs")).writeFileSync(path, Buffer.from(s.data, "base64"));
};
await send("Page.navigate", { url: "http://127.0.0.1:8123/?start=play&demo=1" });
await new Promise(r => setTimeout(r, 3500));
await send("Runtime.evaluate", { awaitPromise: true, expression: `(async () => {
  const m = await import('/src/main.js');
  const S = await import('/src/scene.js');
  const dev = m.dev;
  dev.start('shift');
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const canvas = document.getElementById('view');
  const rect = canvas.getBoundingClientRect();
  const pt = (w) => { const [x, y] = dev.project(w.x, w.y ?? 0.5, w.z); return { clientX: rect.left + x, clientY: rect.top + y }; };
  const fire = (type, p) => canvas.dispatchEvent(new PointerEvent(type, { ...p, bubbles: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1 }));
  const s = dev.state.run;
  const cell = S.tubCell(0);
  fire('pointerdown', pt({ x: cell.x, y: 0.45, z: cell.z }));
  await new Promise(r => requestAnimationFrame(r));
  const slot = S.rackSlot(0);
  fire('pointermove', pt({ x: slot.x + 0.35, y: 0.5, z: slot.z + 0.3 }));
  await new Promise(r => requestAnimationFrame(r));
  return 'dragging ' + !!s.hand;
})()` , returnByValue: true });
await new Promise(r => setTimeout(r, 400));
await shot("shots/drag.png");
ws.close();
console.log("shot shots/drag.png");
