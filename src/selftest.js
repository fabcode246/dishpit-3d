// selftest.js -- drives the real pointer pipeline in a real browser.
//   open /?selftest=1 and read the #err box (or the page title)
//
// The browser equivalent of the loom build's fake-mouse test: pick a dish out
// of the tub, drop it in the basin, scrub it clean, pull it out, rack it, send.

import { dev } from "./main.js";
import { tubCell, rackSlot, sinkPoint, BOUNDS } from "./scene.js";
import * as R from "./rules.js";

const out = document.getElementById("err");
const results = [];
const log = (ok, label, detail = "") => {
  results.push({ ok, label });
  out.style.display = "block";
  out.textContent += `${ok ? "PASS" : "FAIL"} ${label} ${detail}\n`;
};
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
    clientX: p.clientX, clientY: p.clientY, bubbles: true, button: 0,
    buttons: type === "pointerup" ? 0 : 1, pointerId: 1, pointerType: "mouse",
  }));
}
const down = (p) => fire("pointerdown", p);
const move = (p) => fire("pointermove", p);
const up = (p) => fire("pointerup", p);

const sinkPt = () => sinkPoint();

async function dragTo(dishIndex, target) {
  const c = tubCell(dishIndex);
  down(screenAt(c.x, 0.42, c.z));
  await frame();
  move(screenAt(target.x, 0.4, target.z));
  await frame();
  up(screenAt(target.x, 0.4, target.z));
  await frame();
}

async function run() {
  dev.world.renderer.shadowMap.enabled = false;
  dev.world.renderer.setPixelRatio(1);
  dev.start("shift");
  await frame();
  await frame();
  const s = dev.state.run;
  const sp = sinkPt();

  log(s.pile.length === 8, "the tub starts with eight dishes", s.pile.length);

  // find a greasy dish and take it to the basin
  let gi = s.pile.findIndex((d) => d.greasy);
  if (gi < 0) { s.pile[0].greasy = true; gi = 0; }
  const greasy = s.pile[gi];
  await dragTo(gi, sp);
  log(s.sink === greasy, "a greasy dish drops into the basin", s.sink ? s.sink.kind : "empty");

  // scrubbing grease without soap must not move the grime
  down(screenAt(sp.x, 0.2, sp.z));
  await frame();
  const g0 = s.sink.grime;
  for (let i = 0; i < 6; i++) {
    const a = i * 0.9;
    move(screenAt(sp.x + Math.cos(a) * 0.8, 0.2, sp.z + Math.sin(a) * 0.8));
    await frame();
  }
  log(s.sink.grime === g0, "scrubbing grease without soap does nothing", s.sink.grime.toFixed(2));

  // soap it, then scrub it clean
  document.getElementById("soap").click();
  await frame();
  log(s.sink.soaped === true && s.soap === 2, "SOAP spends a charge and soaps the dish", `${s.soap}`);
  for (let i = 0; i < 10; i++) {
    const a = i * 0.9;
    move(screenAt(sp.x + Math.cos(a) * 0.8, 0.2, sp.z + Math.sin(a) * 0.8));
    await frame();
  }
  log(s.sink && s.sink.grime < 0.2, "soaped, the scrubbing works", s.sink ? s.sink.grime.toFixed(2) : "gone");

  // pull it out and rack it -- dropped near the rack, not exactly on a slot
  move(screenAt(sp.x + 4.5, 0.3, sp.z + 0.4));
  await frame();
  const lifted = !!s.hand;
  log(lifted, "leaving the basin lifts the dish", s.hand ? s.hand.kind : "nothing");

  if (lifted) {
    const carried = s.hand;
    const fam = R.familyOf(s.hand.kind);
    let slot = -1;
    s.racks[0].slots.forEach((sl, i) => { if (slot < 0 && !sl.dish && sl.kind === fam) slot = i; });
    if (slot >= 0) {
      const p = rackSlot(slot);
      move(screenAt(p.x + 0.55, 0.4, p.z + 0.4));   // deliberately off-centre
      await frame();
      up(screenAt(p.x + 0.55, 0.4, p.z + 0.4));
      await frame();
      const seated = s.racks[0].slots.findIndex((sl) => sl.dish === carried);
      log(seated >= 0, "a near-miss drop snaps into a slot that fits", `aimed ${slot}, landed ${seated}`);
      log(s.score > 0, "and the score moves", String(s.score));
    }
  }

  // rack management: a loaded rack refuses to swap, an empty one trades
  document.getElementById("shuffle").click();
  await frame();
  log(R.rackFilled(s.racks[0]) === 0 || s.racks[0].serial === 1, "NEXT RACK refuses while the rack has dishes", String(s.racks[0].serial));

  const filled = R.rackFilled(s.racks[0]);
  document.getElementById("send").click();
  await frame();
  log(filled === 0 || s.racks[0].state === "out", "SEND takes the rack away", String(s.racks[0].state));

  for (let i = 0; i < 90; i++) await frame();   // let the fresh rack slide in
  const serial = s.racks[0].serial;
  document.getElementById("shuffle").click();
  await frame();
  log(s.racks[0].serial > serial, "NEXT RACK trades an empty rack", `${serial} -> ${s.racks[0].serial}`);

  s.pile.splice(0, 3);
  await frame();
  document.getElementById("call").click();
  await frame();
  log(s.pile.length === 8, "CALL IN tops the tub back up", String(s.pile.length));

  const passed = results.filter((r) => r.ok).length;
  out.textContent += `\nSELFTEST ${passed}/${results.length}\n`;
  document.title = `SELFTEST ${passed}/${results.length}`;
}

if (new URLSearchParams(location.search).get("selftest") === "1") {
  run().catch((e) => {
    out.style.display = "block";
    out.textContent += "SELFTEST CRASH " + (e && e.stack ? e.stack : e) + "\n";
    document.title = "SELFTEST CRASH";
  });
}
