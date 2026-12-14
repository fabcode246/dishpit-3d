// main.js -- the mouse, the HUD and the modes.
//
// Loop: CALL IN fills the tub with eight, pick any of them, wash it (greasy
// ones need soap first), rack it by rim colour, SEND the rack.  NEXT RACK trades
// an empty rack for a different layout.  Drops snap to a slot that fits, so a
// near miss is never a punishment.

import * as THREE from "../vendor/three.module.js";
import * as D from "./data.js";
import * as R from "./rules.js";
import * as S from "./scene.js";

const canvas = document.getElementById("view");
const world = S.createWorld(canvas);
world.resize();
addEventListener("resize", () => world.resize());

const el = {
  score: document.getElementById("score"),
  racked: document.getElementById("racked"),
  clock: document.getElementById("clock"),
  mode: document.getElementById("mode"),
  pile: document.getElementById("pile"),
  streak: document.getElementById("streak"),
  dirty: document.getElementById("dirty"),
  rackTag: document.getElementById("rack"),
  send: document.getElementById("send"),
  call: document.getElementById("call"),
  soap: document.getElementById("soap"),
  pips: [...document.querySelectorAll("#soap .pip")],
  shuffle: document.getElementById("shuffle"),
  hint: document.getElementById("hint"),
  floaters: document.getElementById("floaters"),
  title: document.getElementById("title"),
  result: document.getElementById("result"),
  rank: document.getElementById("rank"),
  stats: document.getElementById("stats"),
  bestLine: document.getElementById("bestLine"),
  bestNote: document.getElementById("bestNote"),
  kicker: document.getElementById("resultKicker"),
  again: document.getElementById("again"),
  menu: document.getElementById("menu"),
};

const state = { screen: "title", run: null, best: loadBest(), hover: null };
const meshes = new Map();
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.62);
const cursor = new THREE.Vector3(0, 0.6, 2);

let stroke = null;
let dragging = false;
let snapSlot = -1;
let tool = null;            // "sponge" while it is in hand
let spongeLast = { x: 0, z: 0 };
const puffs = [];

// ---------------------------------------------------------------------------
// storage
// ---------------------------------------------------------------------------

function loadBest() {
  try { return JSON.parse(localStorage.getItem("dishpit.best") || '{"shift":0,"rush":0}'); }
  catch { return { shift: 0, rush: 0 }; }
}
function saveBest() {
  try { localStorage.setItem("dishpit.best", JSON.stringify(state.best)); } catch { /* private mode */ }
}

// ---------------------------------------------------------------------------
// pointer
// ---------------------------------------------------------------------------

function setPointer(e) {
  const r = canvas.getBoundingClientRect();
  ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
  ndc.y = -((e.clientY - r.top) / r.height) * 2 + 1;
  raycaster.setFromCamera(ndc, world.camera);
  raycaster.ray.intersectPlane(dragPlane, cursor);
}

function dishUnderPointer() {
  const hits = raycaster.intersectObjects([...meshes.values()], true);
  for (const h of hits) {
    let o = h.object;
    while (o && !o.userData.dishId) o = o.parent;
    if (o) return meshes.get(o.userData.dishId)?.userData.dish;
  }
  const run = state.run;
  let best = null, bestD = 0.9;
  run.pile.forEach((d, i) => {
    const p = S.tubCell(i);
    const dd = Math.hypot(cursor.x - p.x, cursor.z - p.z);
    if (dd < bestD) { bestD = dd; best = d; }
  });
  if (best) return best;
  if (run.sink && Math.hypot(cursor.x - S.BOUNDS.sink.x, cursor.z - S.BOUNDS.sink.z) < S.BOUNDS.sink.r) return run.sink;
  return null;
}

const overSink = (x, z, slack = 1) =>
  Math.hypot(x - S.BOUNDS.sink.x, z - S.BOUNDS.sink.z) <= S.BOUNDS.sink.r * slack;

const overRack = (x, z) => {
  const r = S.BOUNDS.rack;
  return Math.abs(x - r.x) < r.w / 2 + 0.8 && Math.abs(z - r.z) < r.d / 2 + 1.0;
};

const BUBBLE = 0.8;   // the hit bubble around one slot

/** The slot whose bubble the cursor is in -- nearest bubble wins. */
function slotBubbleAt(x, z) {
  const rack = state.run.racks[0];
  if (rack.state !== "in") return -1;
  let best = -1, bestD = BUBBLE;
  for (let i = 0; i < D.RACK_SLOTS; i++) {
    const sl = rack.slots[i];
    if (sl.dish) continue;
    const p = slotPos(rack, i);
    const dd = Math.hypot(x - p.x, z - p.z);
    if (dd <= bestD) { bestD = dd; best = i; }
  }
  return best;
}

canvas.addEventListener("pointerdown", (e) => {
  if (state.screen !== "play") return;
  setPointer(e);
  const run = state.run;

  const spongeHit = raycaster.intersectObject(world.sponge, true).length > 0;
  if (spongeHit && !run.hand) {
    tool = "sponge";
    spongeLast.x = cursor.x;
    spongeLast.z = cursor.z;
    return;
  }

  // already carrying something (a refused drop leaves it in hand): re-arm the drag
  // so the next release can place it, instead of the dish being stuck to the cursor
  if (run.hand) { dragging = true; return; }

  const d = dishUnderPointer();
  if (d && run.pile.includes(d)) { R.pick(run, d); dragging = true; return; }
  if (d && run.sink === d) { stroke = { dish: d, lx: cursor.x, lz: cursor.z }; return; }
  if (!run.hand && run.sink && overSink(cursor.x, cursor.z, 1.1)) {
    stroke = { dish: run.sink, lx: cursor.x, lz: cursor.z };
  }
});

canvas.addEventListener("pointermove", (e) => {
  if (state.screen !== "play") return;
  setPointer(e);
  const run = state.run;

  if (tool === "sponge") {
    const dist = Math.hypot(cursor.x - spongeLast.x, cursor.z - spongeLast.z) * 110;
    spongeLast.x = cursor.x;
    spongeLast.z = cursor.z;
    const overDish = overSink(cursor.x, cursor.z, 0.75);
    if (overDish && run.sink && dist > 0.4) {
      const res = R.scrub(run, dist);
      if (res === "soap") say("needs soap", S.BOUNDS.sink.x, 0.9, S.BOUNDS.sink.z, "bad");
      else if (Math.random() < 0.5) puff(S.BOUNDS.sink.x, 0.25, S.BOUNDS.sink.z);
      world.sponge.scale.set(1 + Math.min(0.35, dist * 0.01), 0.75, 1);
    }
    return;
  }

  if (stroke && run.sink === stroke.dish) {
    const dist = Math.hypot(cursor.x - stroke.lx, cursor.z - stroke.lz) * 110;
    stroke.lx = cursor.x;
    stroke.lz = cursor.z;
    if (dist > 0.5) {
      const res = R.scrub(run, dist);
      if (res === "soap") say("needs soap", S.BOUNDS.sink.x, 0.9, S.BOUNDS.sink.z, "bad");
      else if (Math.random() < 0.4) puff(S.BOUNDS.sink.x, 0.25, S.BOUNDS.sink.z);
    }
    if (!overSink(cursor.x, cursor.z, 1.3)) { R.pick(run, stroke.dish); stroke = null; dragging = true; }
    return;
  }

  if (dragging && run.hand) {
    snapSlot = slotBubbleAt(cursor.x, cursor.z);
  } else if (!dragging) {
    const d = dishUnderPointer();
    state.hover = d && run.pile.includes(d) ? d : null;
  }
});

canvas.addEventListener("pointerup", (e) => {
  if (state.screen !== "play") return;
  setPointer(e);
  const run = state.run;
  stroke = null;
  if (tool === "sponge") { tool = null; world.sponge.scale.set(1, 1, 1); return; }
  if (!dragging || !run.hand) { dragging = false; snapSlot = -1; return; }
  dragging = false;
  dropHand(run, cursor.x, cursor.z);
  snapSlot = -1;
});

function dropHand(run, x, z) {
  const rack = run.racks[0];
  const kind = run.hand.kind;

  const slot = slotBubbleAt(x, z);
  if (slot >= 0) {
    const res = R.place(run, rack, slot);
    if (res.result === "ok") {
      punch(run.racks[0].slots[slot].dish);
      float(`+${res.points}`, ...project(...slotWorld(run, slot)), "good");
      if (res.mult >= 1.6) float(`x${res.mult.toFixed(1)}`, ...project(...slotWorld(run, slot)), "");
    } else if (res.result === "dirty") {
      float("scrub it first", ...project(x, 0.6, z), "bad");
    } else if (res.result === "wrongKind") {
      float(`needs a ${R.familyOf(kind)} slot`, ...project(x, 0.6, z), "bad");
    }
    return;
  }
  if (overRack(x, z)) { float("aim at a slot", ...project(x, 0.6, z), ""); return; }

  if (overSink(x, z, 1.15) && R.putSink(run)) { puff(S.BOUNDS.sink.x, 0.25, S.BOUNDS.sink.z); return; }
  R.drop(run);
}

function slotPos(rack, i) {
  const p = S.rackSlot(i);
  return { x: p.x + rackOff(rack), z: p.z };
}
function slotWorld(run, i) {
  const p = slotPos(run.racks[0], i);
  return [p.x, 0.55, p.z];
}
function rackOff(rack) {
  if (rack.state === "out") return rack.slide * 7;
  if (rack.enter > 0) return (rack.enter / D.RACK_IN_TIME) * 7;
  return 0;
}

// ---------------------------------------------------------------------------
// screen space helpers
// ---------------------------------------------------------------------------

function project(x, y, z) {
  const v = new THREE.Vector3(x, y, z).project(world.camera);
  return [(v.x * 0.5 + 0.5) * canvas.clientWidth, (-v.y * 0.5 + 0.5) * canvas.clientHeight];
}

function float(text, x, y, cls) {
  const div = document.createElement("div");
  div.className = "floater " + (cls || "");
  div.textContent = text;
  div.style.left = x + "px";
  div.style.top = y + "px";
  el.floaters.appendChild(div);
  setTimeout(() => div.remove(), 950);
}

function say(text, x, y, z, cls) {
  float(text, ...project(x, y, z), cls);
}

function puff(x, y, z) {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(0.045 + Math.random() * 0.05, 6, 6),
    new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, roughness: 0.4 })
  );
  m.position.set(x + (Math.random() - 0.5) * 1.1, y, z + (Math.random() - 0.5) * 1.1);
  world.scene.add(m);
  puffs.push({ m, t: 0 });
}

function punch(dish) {
  const g = dish && meshes.get(dish.id);
  if (g) g.userData.punch = 0.3;
}

// ---------------------------------------------------------------------------
// meshes
// ---------------------------------------------------------------------------

function ensureMesh(d) {
  let g = meshes.get(d.id);
  if (!g) {
    g = S.makeDish(d.kind, d.seed);
    g.userData.dishId = d.id;
    g.userData.dish = d;
    g.userData.fresh = true;
    g.userData.spawnT = 0;
    world.scene.add(g);
    meshes.set(d.id, g);
  }
  return g;
}

const live = new Set();
function placeDish(d, x, y, z, scale = 1, lerp = 0.35) {
  const g = ensureMesh(d);
  live.add(d.id);
  const k = g.userData.fresh ? 1 : (state.screen === "play" ? lerp : 1);
  g.userData.fresh = false;

  // a dish that just walked in pops out of its pocket
  g.userData.spawnT = Math.min(1, (g.userData.spawnT ?? 1) + 0.08);
  const grow = 0.35 + 0.65 * g.userData.spawnT;

  g.position.x += (x - g.position.x) * k;
  g.position.y += (y - g.position.y) * k;
  g.position.z += (z - g.position.z) * k;

  if (g.userData.punch) g.userData.punch = Math.max(0, g.userData.punch - 0.03);
  const pop = 1 + (g.userData.punch || 0) * 0.5;
  g.scale.setScalar(scale * grow * pop);

  // scrubbing wobbles the dish sitting in the basin
  const target = (stroke && stroke.dish === d) ? Math.sin(performance.now() * 0.04) * 0.09 : 0;
  g.rotation.z += (target - g.rotation.z) * 0.35;

  S.setGrime(g, d.grime);
  S.setDishLook(g, d);
  g.visible = true;
}

function layout(t) {
  live.clear();
  const run = state.run;

  run.pile.forEach((d, i) => {
    const p = S.tubCell(i);
    const hovered = state.hover === d;
    placeDish(d, p.x, p.y + (hovered ? 0.12 : 0), p.z, hovered ? 1.06 : 1);
  });

  if (run.sink) {
    const p = S.sinkPoint();
    placeDish(run.sink, p.x, p.y + 0.06, p.z, 1.24);
  }

  if (run.hand) {
    placeDish(run.hand, cursor.x, 0.72, cursor.z, 1.12, 0.55);
  }

  const home = S.spongeHome || { x: 0.5, y: 0.12, z: 2.65 };
  const spongeTarget = tool === "sponge" ? { x: cursor.x, y: 0.3, z: cursor.z } : home;
  world.sponge.position.x += (spongeTarget.x - world.sponge.position.x) * 0.5;
  world.sponge.position.y += (spongeTarget.y - world.sponge.position.y) * 0.5;
  world.sponge.position.z += (spongeTarget.z - world.sponge.position.z) * 0.5;
  world.sponge.rotation.z = tool === "sponge" ? Math.sin(performance.now() * 0.03) * 0.25 : 0;
  world.sponge.scale.y += (1 - world.sponge.scale.y) * 0.2;

  const rack = run.racks[0];
  const off = rackOff(rack);
  rack.slots.forEach((slot, i) => {
    const p = S.rackSlot(i);
    if (slot.dish) placeDish(slot.dish, p.x + off, p.y, p.z, 0.82);
  });

  for (const [id, g] of meshes) {
    if (!live.has(id)) {
      world.scene.remove(g);
      meshes.delete(id);
    }
  }
}

function layoutRack(t) {
  const run = state.run;
  const rack = run.racks[0];
  const off = rackOff(rack);
  const draggingKind = run.hand ? R.familyOf(run.hand.kind) : null;

  world.frame.position.x = S.BOUNDS.rack.x + off;
  world.pockets.forEach((p, i) => {
    const slot = rack.slots[i];
    const base = S.rackSlot(i);
    p.position.x = base.x + off;
    const ring = world.guides[i];
    ring.position.set(base.x + off, 0.2, base.z);
    const filled = !!slot.dish;
    ring.visible = !filled && rack.state === "in";
    const fits = draggingKind && R.familyOf(slot.kind) === draggingKind;
    if (!filled) {
      ring.material.color.setHex(fits ? 0xf2b23c : D.BANDS[slot.kind]);
      ring.material.emissive.setHex(fits ? 0xf2b23c : 0x000000);
      ring.material.emissiveIntensity = fits ? 0.55 + Math.sin(t * 8) * 0.25 : 0;
      const s = fits ? 1.08 + Math.sin(t * 8) * 0.05 : 1;
      ring.scale.setScalar(s);
    }
    const flash = slot.flash || 0;
    p.material.emissive.setHex(flash > 0 ? 0xf2b23c : 0x000000);
    p.material.emissiveIntensity = flash > 0 ? flash * 2.2 : 0;
  });

  const showBubble = dragging && snapSlot >= 0 && rack.state === "in";
  world.bubble.visible = showBubble;
  if (showBubble) {
    const p = slotPos(rack, snapSlot);
    world.bubble.position.set(p.x, 0.04, p.z);
    const fits = run.hand && rack.slots[snapSlot].kind === R.familyOf(run.hand.kind);
    world.bubble.material.color.setHex(fits ? 0x8fd18a : 0xd9543f);
  }

  world.pips.forEach((pip, i) => {
    const on = i < run.soap;
    pip.material.emissiveIntensity = on ? 0.9 : 0.05;
    pip.material.color.setHex(on ? 0x6ccbe8 : 0x5a6a6e);
  });
}

// ---------------------------------------------------------------------------
// run control
// ---------------------------------------------------------------------------

function start(mode) {
  state.run = R.newRun(mode);
  state.screen = "play";
  state.hover = null;
  stroke = null;
  dragging = false;
  snapSlot = -1;
  for (const [, g] of meshes) world.scene.remove(g);
  meshes.clear();
  el.title.classList.add("hidden");
  el.result.classList.add("hidden");
  document.body.classList.add("playing");
  el.pile.style.display = mode === "rush" ? "block" : "none";
  el.mode.textContent = mode === "shift" ? "SHIFT" : "RUSH";
}

function finish() {
  const s = state.run;
  state.screen = "result";
  state.best[s.mode] = Math.max(state.best[s.mode] || 0, s.score);
  saveBest();
  el.kicker.textContent = s.mode === "shift" ? "SHIFT CLOSED" : (s.reason === "late" ? "BATCH MISSED" : "YOU ARE DONE");
  el.rank.textContent = R.rank(s.score);
  el.stats.innerHTML = [
    ["DISHES RACKED", s.served],
    ["ACCURACY", Math.round(R.accuracy(s) * 100) + "%"],
    ["BEST STREAK", s.bestStreak],
    ["RACKS SENT", s.racksSent],
    ["SCORE", s.score.toLocaleString()],
  ].map(([k, v]) => `<div><span>${k}</span><span>${v}</span></div>`).join("");
  el.bestNote.textContent = (state.best[s.mode] || 0).toLocaleString() + " best";
  el.result.classList.remove("hidden");
  document.body.classList.remove("playing");
}

function toTitle() {
  state.screen = "title";
  state.run = R.newRun("shift");
  el.result.classList.add("hidden");
  el.title.classList.remove("hidden");
  document.body.classList.remove("playing");
  el.bestLine.textContent = `best  shift ${state.best.shift || 0}   rush ${state.best.rush || 0}`;
}

// ---------------------------------------------------------------------------
// hud
// ---------------------------------------------------------------------------

function updateHud() {
  const s = state.run;
  if (!s) return;
  el.score.textContent = s.score.toLocaleString();
  el.racked.textContent = "RACKED " + s.served;

  if (s.mode === "rush") {
    el.clock.textContent = s.batchT == null ? "--:--" : R.batchClock(s);
    el.clock.style.color = s.batchT != null && s.batchT < 8 ? "var(--rust)" : "var(--ink)";
  } else {
    el.clock.textContent = R.clock(s);
    el.clock.style.color = s.dur - s.t < 15 ? "var(--rust)" : "var(--ink)";
  }
  el.pile.textContent = s.mode === "rush" ? (s.batchT == null ? "TUB CLEAR - CALL IN" : "BATCH") : "";

  const mult = R.streakMult(s.streak);
  el.streak.classList.toggle("hidden", mult <= 1.05);
  if (mult > 1.05) el.streak.textContent = `STREAK x${mult.toFixed(1)}`;

  const n = s.pile.length;
  el.dirty.textContent = `DIRTY ${n}/${D.PILE_CAP}`;
  el.dirty.classList.toggle("full", n >= D.PILE_CAP);
  el.dirty.style.left = project(S.BOUNDS.tub.x, 1.35, S.BOUNDS.tub.z - 1.6)[0] + "px";
  el.dirty.style.top = project(S.BOUNDS.tub.x, 1.35, S.BOUNDS.tub.z - 1.6)[1] + "px";

  const filled = R.rackFilled(s.racks[0]);
  el.rackTag.textContent = `RACK ${filled}/${D.RACK_SLOTS}`;
  const [rx, ry] = project(S.BOUNDS.rack.x, 1.1, S.BOUNDS.rack.z - 1.7);
  el.rackTag.style.left = rx + "px";
  el.rackTag.style.top = ry + "px";

  el.send.textContent = filled > 0 ? `SEND ${filled}/${D.RACK_SLOTS}` : "SEND";
  el.send.classList.toggle("full", filled >= D.RACK_SLOTS);
  el.send.classList.toggle("off", filled === 0);
  const [cx, cy] = project(S.BOUNDS.tub.x, 0.4, S.BOUNDS.tub.z + 2.6);
  el.call.style.left = cx + "px";
  el.call.style.top = cy + "px";
  const [px, py] = project(S.BOUNDS.sink.x, 0.4, S.BOUNDS.sink.z + 1.9);
  el.soap.style.left = px + "px";
  el.soap.style.top = py + "px";
  const [hx, hy] = project(S.BOUNDS.rack.x - 2.0, 0.4, S.BOUNDS.rack.z + 2.2);
  el.shuffle.style.left = hx + "px";
  el.shuffle.style.top = hy + "px";

  const [sx, sy] = project(S.BOUNDS.rack.x, 0.3, S.BOUNDS.rack.z + 2.0);
  el.send.style.left = sx + "px";
  el.send.style.top = sy + 16 + "px";

  el.pips.forEach((p, i) => p.classList.toggle("on", i < s.soap));
  el.soap.classList.toggle("off", s.soap === 0 || !s.sink);
  el.soap.classList.toggle("hot", !!(s.sink && s.sink.greasy && !s.sink.soaped && s.soap > 0));

  const canCall = n < D.PILE_CAP && s.callT <= 0;
  el.call.classList.toggle("off", !canCall);
  el.call.textContent = canCall ? `CALL IN ${D.PILE_CAP - n}` : (n >= D.PILE_CAP ? "TUB FULL" : "CALLING");
  el.shuffle.classList.toggle("off", filled > 0 || s.racks[0].state !== "in");

  if (state.screen !== "play") {
    el.hint.style.display = "none";
  } else if (s.hand) {
    el.hint.style.display = "block";
    el.hint.textContent = snapSlot >= 0 ? "let go to drop it in" : "drag it into a slot";
  } else if (s.sink && s.sink.grime > 0 && tool === "sponge") {
    el.hint.style.display = "block";
    el.hint.textContent = "rub the sponge over it";
  } else if (s.sink && s.sink.greasy && !s.sink.soaped) {
    el.hint.style.display = "block";
    el.hint.textContent = "greasy - press SOAP, then scrub";
  } else if (s.sink && s.sink.grime > 0) {
    el.hint.style.display = "block";
    el.hint.textContent = `scrub over it  -  ${Math.round((1 - s.sink.grime) * 100)}% clean`;
  } else if (s.served === 0 && s.t < 12) {
    el.hint.style.display = "block";
    el.hint.textContent = "pick a dish, wash it, rack it by rim colour";
  } else {
    el.hint.style.display = "none";
  }
}

// ---------------------------------------------------------------------------
// loop
// ---------------------------------------------------------------------------

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const t = now * 0.001;

  if (state.screen === "play") {
    const s = state.run;
    R.update(s, dt);
    for (const e of s.events) {
      if (e.kind === "clean") {
        say("clean", S.BOUNDS.sink.x, 0.95, S.BOUNDS.sink.z, "good");
        for (let i = 0; i < 6; i++) puff(S.BOUNDS.sink.x, 0.3, S.BOUNDS.sink.z);
      }
      if (e.kind === "soap") for (let i = 0; i < 5; i++) puff(S.BOUNDS.sink.x, 0.4, S.BOUNDS.sink.z);
      if (e.kind === "soapRefill") say("soap +1", S.BOUNDS.sink.x + 1.2, 1.1, S.BOUNDS.sink.z + 1.2, "good");
      if (e.kind === "sent") {
        for (let i = 0; i < 8; i++) puff(S.BOUNDS.rack.x, 0.5, S.BOUNDS.rack.z);
        say(`+${e.points}`, S.BOUNDS.rack.x, 1.2, S.BOUNDS.rack.z + 1, "good");
      }
      if (e.kind === "shuffled") say("new rack", S.BOUNDS.rack.x, 1.2, S.BOUNDS.rack.z, "");
      if (e.kind === "batchCleared") say("batch clear", S.BOUNDS.tub.x, 1.2, S.BOUNDS.tub.z, "good");
      if (e.kind === "over") setTimeout(finish, e.reason === "late" ? 500 : 260);
    }
    s.events.length = 0;
  } else if (state.screen === "title" && state.run) {
    state.run.t += dt;
  }

  if (state.run) {
    layout(t);
    layoutRack(t);
  }
  updateHud();

  for (let i = puffs.length - 1; i >= 0; i--) {
    const p = puffs[i];
    p.t += dt;
    p.m.position.y += dt * 0.7;
    p.m.material.opacity = Math.max(0, 0.9 - p.t * 1.6);
    p.m.scale.setScalar(1 + p.t * 1.2);
    if (p.t > 0.6) { world.scene.remove(p.m); puffs.splice(i, 1); }
  }

  world.water.position.y = 0.07 + Math.sin(t * 1.6) * 0.005;
  if (state.run) {
    const load = Math.min(1, state.run.waterLoad || 0);
    world.water.material.color.setHex(0x6ccbe8).lerp(new THREE.Color(0x4f8f6f), load * 0.55);
  }

  world.renderer.render(world.scene, world.camera);
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------
// wiring
// ---------------------------------------------------------------------------

document.querySelectorAll("#title .row").forEach((b) => {
  b.addEventListener("click", () => start(b.dataset.mode));
});
el.again.addEventListener("click", () => start(state.run.mode));
el.menu.addEventListener("click", toTitle);

el.send.addEventListener("click", () => {
  if (state.screen !== "play") return;
  R.send(state.run, state.run.racks[0]);
});
el.call.addEventListener("click", () => {
  if (state.screen !== "play") return;
  if (R.callIn(state.run) > 0) for (let i = 0; i < 4; i++) puff(S.BOUNDS.tub.x, 0.6, S.BOUNDS.tub.z);
});
el.soap.addEventListener("click", () => {
  if (state.screen !== "play") return;
  const run = state.run;
  const res = R.applySoap(run);
  const p = S.BOUNDS.sink;
  if (res.result === "ok") say("soap", p.x, 0.9, p.z, "good");
  else if (res.result === "empty") say("bottle empty", p.x, 0.9, p.z, "bad");
  else if (res.result === "clean") say("already clean", p.x, 0.9, p.z, "");
});
el.shuffle.addEventListener("click", () => {
  if (state.screen !== "play") return;
  R.shuffleRack(state.run);
});

addEventListener("keydown", (e) => {
  if (state.screen === "title") {
    if (e.key === "1") start("shift");
    if (e.key === "2") start("rush");
  }
  if (state.screen === "result") {
    if (e.key === "r") start(state.run.mode);
  }
  if (e.key === "Escape" && (state.screen === "play" || state.screen === "result")) toTitle();
  if (state.screen === "play") {
    if (e.key === "s" || e.key === "S") el.soap.click();
    if (e.key === "c" || e.key === "C") el.call.click();
    if (e.key === "x" || e.key === "X") el.send.click();
    if (e.key === "n" || e.key === "N") el.shuffle.click();
  }
});

export const dev = { state, start, project, meshes, world, cursor, slotPos, rackOff, snap: () => snapSlot };

// boot
state.run = R.newRun("shift");
toTitle();
el.bestLine.textContent = `best  shift ${state.best.shift || 0}   rush ${state.best.rush || 0}`;

function seedDemo() {
  const s = state.run;
  s.t = 34;
  s.score = 186; s.streak = 3; s.bestStreak = 5; s.served = 8;
  for (const kind of ["plate", "plate", "bowl"]) {
    const d = R.newDish(kind);
    d.grime = 0;
    d.pickedAt = s.t - 1;
    s.hand = d;
    const i = R.emptySlot(s.racks[0], kind);
    if (i >= 0) R.place(s, s.racks[0], i);
  }
  s.hand = null;
  s.pile = ["bowl", "mug", "plate", "cutlery", "pan", "plate"].map((k, i) => {
    const d = R.newDish(k, k === "pan" || i === 2);
    return d;
  });
  s.pile[0].grime = 0.7;
  R.pick(s, s.pile[2]);
  R.putSink(s);
  s.sink.grime = 0.45;
  s.soap = 2;
}

const params = new URLSearchParams(location.search);
if (params.get("start") === "play") {
  start(params.get("mode") || "shift");
  if (params.get("demo") === "1") seedDemo();
} else if (params.get("start") === "result") {
  start("shift");
  state.run.t = state.run.dur - 0.01;
  state.run.served = 26; state.run.mistakes = 2; state.run.bestStreak = 14; state.run.score = 1180;
  R.update(state.run, 0.02);
  finish();
}

requestAnimationFrame(frame);
