// selftest.js -- drives the real pointer pipeline in a real browser.
//   open /?selftest=1  and read the #err box (or the console)
//
// It is the browser equivalent of the loom build's fake-mouse test: pick a dish
// out of the tub, drop it in the basin, scribble it clean, pull it out, rack it.

import { dev } from "./main.js";
import { BOUNDS, tubCell, rackSlot, sinkPoint } from "./scene.js";
import * as D from "./data.js";
import * as R from "./rules.js";

const out = document.getElementById("err");
const results = [];
const log = (ok, label, detail = "") => {
  results.push({ ok, label, detail });
  out.style.display = "block";
  out.textContent += `${ok ? "PASS" : "FAIL"} ${label} ${detail}\n`;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise((r) => requestAnimationFrame(() => r()));

const canvas = document.getElementById("view");
const rect = () => canvas.getBoundingClientRect();

function screenAt(x, y, z) {
  const [sx, sy] = dev.project(x, y, z);
  const r = rect();
  return { clientX: r.left + sx, clientY: r.top + sy };
}
function fire(type, p) {
  canvas.dispatchEvent(new PointerEvent(type, {
    clientX: p.clientX, clientY: p.clientY, bubbles: true, button: 0, buttons: type === "pointerup" ? 0 : 1, pointerId: 1, pointerType: "mouse",
  }));
}
const down = (p) => fire("pointerdown", p);
const move = (p) => fire("pointermove", p);
const up = (p) => fire("pointerup", p);

async function run() {
  // software rendering is slow; the checks do not need shadows
  dev.world.renderer.shadowMap.enabled = false;
  dev.world.renderer.setPixelRatio(1);
  dev.start("shift");
  await frame();
  await frame();
  const s = dev.state.run;

  // 1. pick the first dirty dish out of the tub
  const c0 = tubCell(0);
  const dish = s.pile[0];
  down(screenAt(c0.x, 0.42, c0.z));
  await frame();
  log(!!s.hand && s.hand === dish, "pick up the first dish from the tub", s.hand ? s.hand.kind : "nothing in hand");

  // 2. drop it in the basin
  const sp = sinkPoint();
  move(screenAt(sp.x, 0.3, sp.z));
  await frame();
  up(screenAt(sp.x, 0.3, sp.z));
  await frame();
  log(!!s.sink && !s.hand, "dropping it over the basin puts it in the basin", s.sink ? s.sink.kind : "empty");

  // 3. scrub: hold on the dish and scribble in circles
  down(screenAt(sp.x, 0.2, sp.z));
  await frame();
  const before = s.sink ? s.sink.grime : 1;
  for (let i = 0; i < 6; i++) {
    const a = i * 0.6;
    move(screenAt(sp.x + Math.cos(a) * 0.9, 0.2, sp.z + Math.sin(a) * 0.9));
    await frame();
  }
  const after = s.sink ? s.sink.grime : 1;
  log(after < before, "scribbling takes grime off", `${before.toFixed(2)} -> ${after.toFixed(2)}`);

  // 4. pull it out of the basin
  move(screenAt(sp.x + 4.5, 0.3, sp.z + 0.5));
  await frame();
  const lifted = !!s.hand;
  log(lifted, "leaving the basin lifts the dish", s.hand ? s.hand.kind : "nothing in hand");

  // 5. drop it in a slot it fits
  if (lifted) {
    const kind = R.familyOf(s.hand.kind);
    let slot = -1;
    s.racks[0].slots.forEach((sl, i) => { if (slot < 0 && !sl.dish && sl.kind === kind) slot = i; });
    if (slot >= 0) {
      const p = rackSlot(slot);
      move(screenAt(p.x, 0.4, p.z));
      await frame();
      up(screenAt(p.x, 0.4, p.z));
      await frame();
      const seated = !!s.racks[0].slots[slot].dish;
      log(seated, "dropping it in a matching slot seats it", s.racks[0].slots[slot].kind);
      log(s.score > 0, "and the score moves", String(s.score));
    } else {
      log(false, "a matching slot exists", "none");
    }
  }

  // 6. the SEND button routes through the same rules
  const filledBefore = R.rackFilled(s.racks[0]);
  if (filledBefore > 0) {
    const scoreBefore = s.score;
    document.getElementById("send").click();
    await frame();
    log(s.racks[0].state === "out" && s.score > scoreBefore, "SEND empties the rack and pays", String(s.score - scoreBefore));
  }

  const passed = results.filter((r) => r.ok).length;
  out.textContent += `\nSELFTEST ${passed}/${results.length}\n`;
  document.title = `SELFTEST ${passed}/${results.length}`;
  console.log(`SELFTEST ${passed}/${results.length}`);
}

if (new URLSearchParams(location.search).get("selftest") === "1") {
  run().catch((e) => {
    out.style.display = "block";
    out.textContent += "SELFTEST CRASH " + (e && e.stack ? e.stack : e) + "\n";
    document.title = "SELFTEST CRASH";
  });
}
