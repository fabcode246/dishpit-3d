// main.js -- the mouse, the HUD and the two modes.  Same loop as the loom build:
// pick a dish, wash it, rack it, send the rack.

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
  send: document.getElementById("send"),
  hint: document.getElementById("hint"),
  rackTag: document.getElementById("rack"),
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

const state = {
  screen: "title",
  run: null,
  best: loadBest(),
  hover: null,
};

const meshes = new Map();      // dish.id -> Group
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.62);
const cursor = new THREE.Vector3(0, 0.6, 2);
const cursorPx = { x: 0, y: 0 };

let stroke = null;   // {dish, last:{x,z}}
const puffs = [];
let dragging = false;

// ---------------------------------------------------------------------------
// storage
// ---------------------------------------------------------------------------

function loadBest() {
  try {
    return JSON.parse(localStorage.getItem("dishpit.best") || '{"shift":0,"endless":0}');
  } catch {
    return { shift: 0, endless: 0 };
  }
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
  cursorPx.x = e.clientX - r.left;
  cursorPx.y = e.clientY - r.top;
  raycaster.setFromCamera(ndc, world.camera);
  raycaster.ray.intersectPlane(dragPlane, cursor);
}

function dishUnderPointer() {
  const groups = [...meshes.values()];
  const hits = raycaster.intersectObjects(groups, true);
  for (const h of hits) {
    let o = h.object;
    while (o && !o.userData.dishId) o = o.parent;
    if (o) return meshes.get(o.userData.dishId)?.userData.dish;
  }
  // forgiving second pass: the nearest dish in the tub to where the cursor landed
  const run = state.run;
  let best = null;
  let bestD = 0.85;
  run.pile.forEach((d, i) => {
    const p = S.tubCell(i);
    const dd = Math.hypot(cursor.x - p.x, cursor.z - p.z);
    if (dd < bestD) { bestD = dd; best = d; }
  });
  if (best) return best;
  if (run.sink && Math.hypot(cursor.x - S.BOUNDS.sink.x, cursor.z - S.BOUNDS.sink.z) < S.BOUNDS.sink.r) return run.sink;
  return null;
}

const overSink = (x, z, slack = 1) => {
  const dx = x - S.BOUNDS.sink.x;
  const dz = z - S.BOUNDS.sink.z;
  return Math.hypot(dx, dz) <= S.BOUNDS.sink.r * slack;
};

canvas.addEventListener("pointerdown", (e) => {
  if (state.screen !== "play") return;
  setPointer(e);
  const run = state.run;
  const d = dishUnderPointer();

  if (d && run.pile.includes(d)) {
    R.pick(run, d);
    dragging = true;
    return;
  }
  if (d && run.sink === d) {
    stroke = { dish: d, last: { x: cursor.x, z: cursor.z } };
    return;
  }
  if (!run.hand && run.sink && overSink(cursor.x, cursor.z, 1.1)) {
    stroke = { dish: run.sink, last: { x: cursor.x, z: cursor.z } };
  }
});

canvas.addEventListener("pointermove", (e) => {
  if (state.screen !== "play") return;
  setPointer(e);
  const run = state.run;

  if (stroke && run.sink === stroke.dish) {
    const dx = cursor.x - stroke.last.x;
    const dz = cursor.z - stroke.last.z;
    const dist = Math.hypot(dx, dz) * 110;   // world units -> "pixels" for the rules
    stroke.last.x = cursor.x;
    stroke.last.z = cursor.z;
    if (dist > 0.5) {
      R.scrub(run, dist);
      if (Math.random() < 0.45) puff(S.BOUNDS.sink.x, 0.25, S.BOUNDS.sink.z);
    }
    if (!overSink(cursor.x, cursor.z, 1.3)) {
      R.pick(run, stroke.dish);
      stroke = null;
      dragging = true;
    }
    return;
  }

  if (!dragging) {
    const d = dishUnderPointer();
    state.hover = d && run.pile.includes(d) ? d : null;
  }
});

canvas.addEventListener("pointerup", (e) => {
  if (state.screen !== "play") return;
  setPointer(e);
  const run = state.run;
  stroke = null;
  if (!dragging || !run.hand) {
    dragging = false;
    return;
  }
  dragging = false;
  dropHand(run, cursor.x, cursor.z);
});

function dropHand(run, x, z) {
  const rack = run.racks[0];
  let best = -1;
  let bestD = 0.95;
  S.rackSlot(0);
  for (let i = 0; i < D.RACK_SLOTS; i++) {
    const p = slotPos(run, i);
    const dd = Math.hypot(x - p.x, z - p.z);
    if (dd < bestD) { bestD = dd; best = i; }
  }
  if (best >= 0) {
    const res = R.place(run, rack, best);
    if (res.result === "ok") {
      float(`+${res.points}`, ...project(...slotWorld(run, best)), "good");
      if (res.mult >= 1.6) float(`x${res.mult.toFixed(1)}`, ...project(...slotWorld(run, best)), "");
    } else if (res.result === "wrong") {
      float(`-${D.WRONG_PENALTY}`, ...project(x, 0.6, z), "bad");
    } else if (res.result === "dirty") {
      float("scrub it first", ...project(x, 0.6, z), "bad");
    } else if (res.result === "taken") {
      float("slot taken", ...project(x, 0.6, z), "");
    }
    if (run.hand) R.drop(run);
    return;
  }
  if (overSink(x, z, 1.15) && R.putSink(run)) return;
  R.drop(run);
}

function slotPos(run, i) {
  const p = S.rackSlot(i);
  const rack = run.racks[0];
  const off = rackOff(run, rack);
  return { x: p.x + off, z: p.z };
}
function slotWorld(run, i) {
  const p = slotPos(run, i);
  return [p.x, 0.55, p.z];
}
function rackOff(run, rack) {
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

function puff(x, y, z) {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(0.045 + Math.random() * 0.05, 6, 6),
    new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, roughness: 0.4 })
  );
  m.position.set(x + (Math.random() - 0.5) * 1.1, y, z + (Math.random() - 0.5) * 1.1);
  world.scene.add(m);
  puffs.push({ m, t: 0 });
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
  g.position.x += (x - g.position.x) * k;
  g.position.y += (y - g.position.y) * k;
  g.position.z += (z - g.position.z) * k;
  const s = g.scale.x + (scale - g.scale.x) * k;
  g.scale.setScalar(s);
  S.setGrime(g, d.grime);
  g.visible = true;
}

function layout() {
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
    placeDish(run.hand, cursor.x, 0.72, cursor.z, 1.12, 0.6);
  }

  const rack = run.racks[0];
  const off = rackOff(run, rack);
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
  const off = rackOff(run, rack);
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
      ring.scale.setScalar(fits ? 1.08 + Math.sin(t * 8) * 0.05 : 1);
    }
    const flash = slot.flash || 0;
    p.material.emissive = p.material.emissive || new THREE.Color();
    p.material.emissive.setHex(flash > 0 ? 0xf2b23c : 0x000000);
    p.material.emissiveIntensity = flash > 0 ? flash * 2.2 : 0;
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
  for (const [, g] of meshes) world.scene.remove(g);
  meshes.clear();
  el.title.classList.add("hidden");
  el.result.classList.add("hidden");
  document.body.classList.add("playing");
  el.hint.style.display = "block";
  el.pile.style.display = mode === "endless" ? "block" : "none";
  el.mode.textContent = mode === "shift" ? "SHIFT" : "ENDLESS";
}

function finish() {
  const s = state.run;
  state.screen = "result";
  state.best[s.mode] = Math.max(state.best[s.mode] || 0, s.score);
  saveBest();

  el.kicker.textContent = s.mode === "shift" ? "SHIFT CLOSED" : "YOU ARE DONE";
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
  state.run = R.newRun("shift");   // a quiet kitchen behind the menu
  state.run.t = 0;
  el.result.classList.add("hidden");
  el.title.classList.remove("hidden");
  document.body.classList.remove("playing");
  el.bestLine.textContent = `best  shift ${state.best.shift || 0}   endless ${state.best.endless || 0}`;
}

// ---------------------------------------------------------------------------
// hud
// ---------------------------------------------------------------------------

function updateHud() {
  const s = state.run;
  if (!s) return;
  el.score.textContent = s.score.toLocaleString();
  el.racked.textContent = "RACKED " + s.served;
  el.clock.textContent = s.mode === "shift" ? R.clock(s) : `${Math.floor(s.t / 60)}:${String(Math.floor(s.t % 60)).padStart(2, "0")}`;
  el.pile.textContent = s.mode === "endless" ? `PILE ${s.pile.length}/${D.PILE_CAP}` : "";
  el.pile.style.color = s.pile.length >= D.PILE_CAP - 1 ? "var(--rust)" : "var(--dim)";
  el.rackTag.textContent = `RACK ${R.rackFilled(s.racks[0])}/${D.RACK_SLOTS}`;

  const mult = R.streakMult(s.streak);
  if (mult > 1.05) {
    el.streak.classList.remove("hidden");
    el.streak.textContent = `STREAK x${mult.toFixed(1)}`;
  } else {
    el.streak.classList.add("hidden");
  }

  const n = s.pile.length;
  el.dirty.textContent = `DIRTY ${n}/${D.PILE_CAP}`;
  el.dirty.classList.toggle("full", n >= D.PILE_CAP);
  const [tx, ty] = project(S.BOUNDS.tub.x, 1.35, S.BOUNDS.tub.z - 1.5);
  el.dirty.style.left = tx + "px";
  el.dirty.style.top = ty + "px";

  const filled = R.rackFilled(s.racks[0]);
  el.send.textContent = filled > 0 ? `SEND ${filled}/${D.RACK_SLOTS}` : "SEND";
  el.send.classList.toggle("full", filled >= D.RACK_SLOTS);
  el.send.classList.toggle("off", filled === 0);
  const [rx, ry] = project(S.BOUNDS.rack.x, 1.1, S.BOUNDS.rack.z - 1.5);
  el.rackTag.style.left = rx + "px";
  el.rackTag.style.top = ry + "px";
  const [sx, sy] = project(S.BOUNDS.rack.x, 0.3, S.BOUNDS.rack.z + 1.7);
  el.send.style.left = sx + "px";
  el.send.style.top = sy + 18 + "px";

  if (state.screen !== "play") {
    el.hint.style.display = "none";
  } else if (s.hand) {
    el.hint.style.display = "block";
    el.hint.textContent = "drop it in a gold slot";
  } else if (s.sink && s.sink.grime > 0) {
    el.hint.style.display = "block";
    el.hint.textContent = `hold on the plate and scribble  -  ${Math.round((1 - s.sink.grime) * 100)}% clean`;
  } else if (s.served === 0 && s.t < 12) {
    el.hint.style.display = "block";
    el.hint.textContent = "pick a dish you have a slot for";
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

  if (state.screen === "play") {
    const s = state.run;
    R.update(s, dt);
    for (const e of s.events) {
      if (e.kind === "clean") {
        float("clean", ...project(S.BOUNDS.sink.x, 1.2, S.BOUNDS.sink.z), "good");
        for (let i = 0; i < 6; i++) puff(S.BOUNDS.sink.x, 0.3, S.BOUNDS.sink.z);
      }
      if (e.kind === "sent") float(`+${e.points}`, ...project(S.BOUNDS.rack.x, 1.2, S.BOUNDS.rack.z + 1), "good");
      if (e.kind === "over") setTimeout(finish, 260);
    }
    s.events.length = 0;
  } else if (state.screen === "title" && state.run) {
    state.run.t += dt;   // the lamp flickers a little life into the room
  }

  if (state.run) {
    layout();
    layoutRack(performance.now() * 0.001);
  }
  updateHud();

  for (let i = puffs.length - 1; i >= 0; i--) {
    const p = puffs[i];
    p.t += dt;
    p.m.position.y += dt * 0.7;
    p.m.material.opacity = Math.max(0, 0.9 - p.t * 1.6);
    p.m.scale.setScalar(1 + p.t * 1.2);
    if (p.t > 0.6) {
      world.scene.remove(p.m);
      puffs.splice(i, 1);
    }
  }

  const t = performance.now() * 0.001;
  world.water.position.y = 0.13 + Math.sin(t * 1.6) * 0.006;
  if (state.run) {
    const load = Math.min(1, state.run.waterLoad || 0);
    world.water.material.color.setHex(0x59bfe0).lerp(new THREE.Color(0x3f7d6c), load * 0.55);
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
  const res = R.send(state.run, state.run.racks[0]);
  if (res) float(`+${res.points}`, ...project(S.BOUNDS.rack.x, 1.2, S.BOUNDS.rack.z + 1), "good");
});
addEventListener("keydown", (e) => {
  if (e.key === "1" && state.screen === "title") start("shift");
  if (e.key === "2" && state.screen === "title") start("endless");
  if (e.key === "r" && state.screen === "result") start(state.run.mode);
  if (e.key === "Escape") {
    if (state.screen === "play" || state.screen === "result") toTitle();
  }
});

export const dev = { state, start, project, meshes, world, cursor };

// boot: title screen with a quiet kitchen behind it
state.run = R.newRun("shift");
toTitle();
el.bestLine.textContent = `best  shift ${state.best.shift || 0}   endless ${state.best.endless || 0}`;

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
  s.pile = ["bowl", "mug", "plate", "cutlery"].map((k) => R.newDish(k));
  s.pile[0].grime = 0.7;
  R.pick(s, s.pile[2]);
  R.putSink(s);
  s.sink.grime = 0.45;
}

// ?start=play&mode=shift&demo=1 -- for screenshots and for poking at a mid-shift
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
