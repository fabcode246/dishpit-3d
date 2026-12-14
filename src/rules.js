// rules.js -- the whole simulation.  No pixels, no mouse, no three.js.
// Direct port of the loom build's rules.lua: same numbers, same events.

import * as D from "./data.js";

let seq = 0;

export function newDish(kind) {
  seq += 1;
  return {
    id: seq,
    kind,
    grime: 1.0,
    from: "pile",
    seed: (seq * 7919) % 10007,
    pickedAt: null,
  };
}

export const familyOf = (kind) => D.FAMILY[kind] || kind;

export function newRack(idx, serial) {
  const comp = D.RACK_COMPS[(serial - 1) % D.RACK_COMPS.length];
  const slots = [];
  for (let i = 0; i < D.RACK_SLOTS; i++) {
    slots.push({ kind: comp[i], dish: null, flash: 0 });
  }
  return { id: idx, serial, slots, state: "in", t: 0, slide: 0, enter: 0, pts: 0 };
}

export function newRun(mode = "shift") {
  seq = 0;
  const s = {
    mode,
    t: 0,
    dur: D.SHIFT_LEN,
    score: 0,
    streak: 0,
    bestStreak: 0,
    served: 0,
    mistakes: 0,
    racksSent: 0,
    spawned: 0,
    serial: 0,
    pile: [],
    hand: null,
    sink: null,
    waterLoad: 0,
    racks: [],
    spawnT: 0,
    nextPan: mode === "shift" ? D.PAN_AT : D.PAN_EVERY,
    over: false,
    win: false,
    reason: null,
    events: [],
  };
  s.racks.push(newRack(1, 1));
  s.serial = 1;
  for (const k of D.FIRST_PILE) s.pile.push(newDish(k));
  return s;
}

function emit(s, kind, data = {}) {
  s.events.push({ ...data, kind });
}

// ---------------------------------------------------------------------------
// arrivals
// ---------------------------------------------------------------------------

export function spawnEvery(s) {
  if (s.mode === "shift") {
    const k = Math.min(1, s.t / D.SPAWN_RAMP);
    return D.SPAWN_START + (D.SPAWN_END - D.SPAWN_START) * k;
  }
  if (s.t <= D.SPAWN_RAMP) {
    const k = s.t / D.SPAWN_RAMP;
    return D.SPAWN_START + (D.SPAWN_END - D.SPAWN_START) * k;
  }
  return Math.max(D.SPAWN_FLOOR, D.SPAWN_END - (s.t - D.SPAWN_RAMP) * D.SPAWN_DECAY);
}

export function arrive(s, kind) {
  if (s.pile.length >= D.PILE_CAP) {
    if (s.mode === "endless") {
      s.over = true;
      s.win = false;
      s.reason = "overflow";
      emit(s, "over", { reason: "overflow" });
    }
    return false;
  }
  const k = kind || D.SPAWN_ORDER[s.spawned % D.SPAWN_ORDER.length];
  s.spawned += 1;
  const d = newDish(k);
  s.pile.push(d);
  emit(s, "arrive", { dish: d });
  return true;
}

// ---------------------------------------------------------------------------
// moving dishes
// ---------------------------------------------------------------------------

export function pick(s, dish) {
  if (!dish) return false;
  if (dish.pickedAt == null) dish.pickedAt = s.t;
  const i = s.pile.indexOf(dish);
  if (i >= 0) {
    s.pile.splice(i, 1);
    dish.from = "pile";
    s.hand = dish;
    return true;
  }
  if (s.sink === dish) {
    s.sink = null;
    dish.from = "sink";
    s.hand = dish;
    return true;
  }
  return false;
}

export function putSink(s) {
  if (!s.hand || s.sink) return false;
  s.sink = s.hand;
  s.sink.from = "sink";
  s.hand = null;
  emit(s, "sink", { dish: s.sink });
  return true;
}

export function drop(s) {
  if (!s.hand) return false;
  const d = s.hand;
  s.hand = null;
  if (d.from === "sink" && !s.sink) s.sink = d;
  else s.pile.push(d);
  return true;
}

// ---------------------------------------------------------------------------
// washing
// ---------------------------------------------------------------------------

export function scrub(s, dist) {
  const d = s.sink;
  if (!d || dist <= 0) return false;
  const k = D.KINDS[d.kind];
  if (d.grime <= 0) return false;
  d.grime = Math.max(0, d.grime - (dist * D.SCRUB_RATE) / k.grime);
  s.waterLoad = Math.min(1.2, s.waterLoad + dist * 0.00035);
  if (d.grime <= 0) {
    emit(s, "clean", { dish: d });
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// racks and scoring
// ---------------------------------------------------------------------------

export function speedMult(elapsed) {
  for (const [within, mult] of D.SPEED_TIERS) if (elapsed <= within) return mult;
  return 1;
}

export function streakMult(streak) {
  return Math.min(D.STREAK_CAP, 1 + D.STREAK_STEP * streak);
}

export function emptySlot(rack, kind) {
  if (!rack || rack.state !== "in") return -1;
  return rack.slots.findIndex((sl) => !sl.dish && sl.kind === familyOf(kind));
}

export function place(s, rack, slotIndex) {
  const d = s.hand;
  if (!d) return { result: "none" };
  const slot = rack && rack.slots[slotIndex];
  if (!slot) return { result: "none" };
  if (rack.state !== "in") return { result: "busy" };
  if (slot.dish) return { result: "taken" };
  if (d.grime > 0.001) return { result: "dirty" };

  if (slot.kind !== familyOf(d.kind)) {
    s.score -= D.WRONG_PENALTY;
    s.mistakes += 1;
    s.streak = 0;
    d.grime = Math.max(d.grime, D.WRONG_REGRIME);
    emit(s, "wrong", { dish: d, points: -D.WRONG_PENALTY });
    return { result: "wrong", points: -D.WRONG_PENALTY };
  }

  const took = d.pickedAt != null ? s.t - d.pickedAt : 99;
  const sp = speedMult(took);
  const mult = streakMult(s.streak);
  const base = D.KINDS[d.kind].points;
  const pts = Math.floor(base * sp * mult + 0.5);

  s.score += pts;
  s.served += 1;
  s.streak += 1;
  if (s.streak > s.bestStreak) s.bestStreak = s.streak;
  slot.dish = d;
  slot.flash = 0.35;
  s.hand = null;
  emit(s, "placed", { dish: d, points: pts, speed: sp, mult, rack: rack.id, slot: slotIndex });
  return { result: "ok", points: pts, speed: sp, mult };
}

export function rackFilled(rack) {
  return rack.slots.reduce((n, sl) => n + (sl.dish ? 1 : 0), 0);
}

export function send(s, rack) {
  if (!rack || rack.state !== "in") return null;
  const filled = rackFilled(rack);
  if (filled === 0) return null;
  let pts = filled * D.SEND_PER_SLOT;
  if (filled >= D.RACK_SLOTS) pts += D.FULL_RACK_BONUS;
  s.score += pts;
  s.racksSent += 1;
  rack.state = "out";
  rack.t = D.SEND_TIME;
  rack.slide = 0;
  rack.pts = pts;
  emit(s, "sent", { points: pts, filled, rack: rack.id, full: filled >= D.RACK_SLOTS });
  return { points: pts, filled };
}

// ---------------------------------------------------------------------------
// tick
// ---------------------------------------------------------------------------

export function update(s, dt) {
  if (s.over) return;
  s.t += dt;

  s.spawnT += dt;
  const every = spawnEvery(s);
  let guard = 0;
  while (s.spawnT >= every && guard < 8) {
    s.spawnT -= every;
    arrive(s);
    guard += 1;
  }

  if (s.nextPan != null && s.t >= s.nextPan) {
    arrive(s, "pan");
    s.nextPan = s.mode === "shift" ? null : s.nextPan + D.PAN_EVERY;
  }

  for (let i = 0; i < s.racks.length; i++) {
    const r = s.racks[i];
    if (r.state === "out") {
      r.t -= dt;
      r.slide = Math.min(1, r.slide + dt / D.SEND_TIME);
      if (r.t <= 0) {
        s.serial += 1;
        const nr = newRack(i, s.serial);
        nr.enter = D.RACK_IN_TIME;
        s.racks[i] = nr;
        emit(s, "rackIn", { rack: i });
      }
    } else if (r.enter > 0) {
      r.enter = Math.max(0, r.enter - dt);
      r.slide = r.enter / D.RACK_IN_TIME;
    }
    for (const slot of r.slots) if (slot.flash > 0) slot.flash = Math.max(0, slot.flash - dt);
  }

  if (s.mode === "shift" && s.t >= s.dur) {
    s.over = true;
    s.win = true;
    s.reason = "shift";
    emit(s, "over", { reason: "shift" });
  }
}

// ---------------------------------------------------------------------------
// readouts
// ---------------------------------------------------------------------------

export function accuracy(s) {
  const n = s.served + s.mistakes;
  return n === 0 ? 0 : s.served / n;
}

export function rank(score) {
  for (const r of D.RANKS) if (score >= r.min) return r.name;
  return D.RANKS[D.RANKS.length - 1].name;
}

export function clock(s) {
  const left = Math.max(0, s.dur - s.t);
  const m = Math.floor(left / 60);
  const sec = Math.floor(left % 60);
  return `${m}:${String(sec).padStart(2, "0")}`;
}
