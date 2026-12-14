// rules.js -- the whole simulation.  No pixels, no mouse, no three.js.
//
// The tub is eight slots filled by hand (CALL IN), not by a timer.  Dishes can
// carry grease, which water alone will not touch: soap is a charge from a
// bottle that refills on its own, so grease costs planning, not waiting.

import * as D from "./data.js";

let seq = 0;

export function newDish(kind, greasy) {
  seq += 1;
  return {
    id: seq,
    kind,
    greasy: !!greasy,
    soaped: false,
    grime: 1.0,
    from: "pile",
    seed: (seq * 7919) % 10007,
    pickedAt: null,
    bornAt: 0,
  };
}

export const familyOf = (kind) => D.FAMILY[kind] || kind;

export function newRack(idx, serial) {
  const comp = D.RACK_COMPS[(serial - 1) % D.RACK_COMPS.length];
  const slots = [];
  for (let i = 0; i < D.RACK_SLOTS; i++) slots.push({ kind: comp[i], dish: null, flash: 0 });
  return { id: idx, serial, slots, state: "in", t: 0, slide: 0, enter: 0, pts: 0 };
}

export function greaseShare(s) {
  const k = Math.min(1, s.t / D.SHIFT_LEN);
  return D.GREASE_START + (D.GREASE_END - D.GREASE_START) * k;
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
    waste: 0,
    racksSent: 0,
    shuffled: 0,
    spawned: 0,
    serial: 0,
    pile: [],
    hand: null,
    sink: null,
    waterLoad: 0,
    racks: [],
    soap: D.SOAP_MAX,
    soapT: 0,
    callT: 0,
    calling: 0,
    batchT: null,
    over: false,
    win: false,
    reason: null,
    events: [],
  };
  s.racks.push(newRack(1, 1));
  s.serial = 1;
  fillTub(s);
  return s;
}

function emit(s, kind, data = {}) {
  s.events.push({ ...data, kind });
}

// ---------------------------------------------------------------------------
// the tub: eight slots, filled by hand
// ---------------------------------------------------------------------------

function nextKind(s) {
  return D.SPAWN_ORDER[s.spawned % D.SPAWN_ORDER.length];
}

/** Top the tub up to eight.  Returns how many dishes walked in. */
export function fillTub(s) {
  let added = 0;
  while (s.pile.length < D.PILE_CAP) {
    s.spawned += 1;
    const kind = nextKind(s);
    const greasy = kind === "pan" || (s.spawned * 37) % 100 < greaseShare(s) * 100;
    const d = newDish(kind, greasy);
    d.bornAt = s.t;
    s.pile.push(d);
    added += 1;
  }
  return added;
}

export function callIn(s) {
  if (s.over) return 0;
  if (s.callT > 0) return 0;
  if (s.pile.length >= D.PILE_CAP) return 0;
  const added = fillTub(s);
  s.callT = D.CALL_COOLDOWN;
  s.calling = D.CALL_TIME;
  // a fresh batch only starts the clock when the tub was empty; topping up
  // mid-batch does not buy more time
  if (s.mode === "rush" && s.batchT == null) s.batchT = D.BATCH_TIME;
  emit(s, "call", { added });
  return added;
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
    dish.soaped = false;      // soap does not travel
    s.hand = dish;
    return true;
  }
  if (s.sink === dish) {
    s.sink = null;
    dish.from = "sink";
    dish.soaped = false;
    s.hand = dish;
    return true;
  }
  return false;
}

export function putSink(s) {
  if (!s.hand || s.sink) return false;
  s.sink = s.hand;
  s.sink.from = "sink";
  s.sink.soaped = false;
  s.hand = null;
  emit(s, "sink", { dish: s.sink });
  return true;
}

export function drop(s) {
  if (!s.hand) return false;
  const d = s.hand;
  s.hand = null;
  d.soaped = false;
  if (d.from === "sink" && !s.sink) s.sink = d;
  else s.pile.push(d);
  return true;
}

// ---------------------------------------------------------------------------
// soap
// ---------------------------------------------------------------------------

export function applySoap(s) {
  if (!s.sink) return { result: "none" };
  if (s.soap <= 0) return { result: "empty" };
  if (s.sink.soaped) return { result: "soaped" };
  if (s.sink.grime <= 0) return { result: "clean" };
  s.soap -= 1;
  s.sink.soaped = true;
  emit(s, "soap", { dish: s.sink });
  return { result: "ok" };
}

// ---------------------------------------------------------------------------
// washing
// ---------------------------------------------------------------------------

/** Returns "soap" when the dish needs soap first, true when it comes clean. */
export function scrub(s, dist) {
  const d = s.sink;
  if (!d || dist <= 0) return false;
  if (d.grime <= 0) return false;
  if (d.greasy && !d.soaped) return "soap";

  const k = D.KINDS[d.kind];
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

export function rackFilled(rack) {
  return rack.slots.reduce((n, sl) => n + (sl.dish ? 1 : 0), 0);
}

export function place(s, rack, slotIndex) {
  const d = s.hand;
  if (!d) return { result: "none" };
  const slot = rack && rack.slots[slotIndex];
  if (!slot) return { result: "none" };
  if (rack.state !== "in") return { result: "busy" };
  if (slot.dish) return { result: "taken" };
  if (d.grime > 0.001) return { result: "dirty" };
  if (slot.kind !== familyOf(d.kind)) return { result: "wrongKind" };

  const took = d.pickedAt != null ? s.t - d.pickedAt : 99;
  const sp = speedMult(took);
  const mult = streakMult(s.streak);
  const base = D.KINDS[d.kind].points * (d.greasy ? D.GREASE_BONUS : 1);
  const pts = Math.floor(base * sp * mult + 0.5);

  s.score += pts;
  s.served += 1;
  s.streak += 1;
  if (s.streak > s.bestStreak) s.bestStreak = s.streak;
  slot.dish = d;
  slot.flash = 0.35;
  s.hand = null;
  d.soaped = false;
  emit(s, "placed", { dish: d, points: pts, speed: sp, mult, rack: rack.id, slot: slotIndex });
  return { result: "ok", points: pts, speed: sp, mult };
}

/** The one that actually costs something: a slot you had to force. */
export function forcePlace(s, rack, slotIndex) {
  const d = s.hand;
  if (!d) return { result: "none" };
  const slot = rack && rack.slots[slotIndex];
  if (!slot || slot.dish || rack.state !== "in" || d.grime > 0.001) return { result: "none" };
  s.score -= D.WRONG_PENALTY;
  s.mistakes += 1;
  s.streak = 0;
  d.grime = Math.max(d.grime, D.WRONG_REGRIME);
  emit(s, "wrong", { dish: d, points: -D.WRONG_PENALTY });
  return { result: "wrong", points: -D.WRONG_PENALTY };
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

/** Trade an empty rack for the next layout: the rack answer to a bad draw. */
export function shuffleRack(s) {
  const rack = s.racks[0];
  if (!rack || rack.state !== "in" || rackFilled(rack) > 0) return null;
  s.serial += 1;
  const nr = newRack(0, s.serial);
  nr.enter = D.RACK_IN_TIME;
  s.racks[0] = nr;
  s.shuffled += 1;
  emit(s, "shuffled", { serial: s.serial });
  return nr;
}

// ---------------------------------------------------------------------------
// tick
// ---------------------------------------------------------------------------

export function update(s, dt) {
  if (s.over) return;
  s.t += dt;
  s.callT = Math.max(0, s.callT - dt);
  s.calling = Math.max(0, s.calling - dt);

  // soap refills on its own, up to the cap
  if (s.soap < D.SOAP_MAX) {
    s.soapT += dt;
    if (s.soapT >= D.SOAP_REFILL) {
      s.soapT -= D.SOAP_REFILL;
      s.soap += 1;
      emit(s, "soapRefill", { soap: s.soap });
    }
  } else {
    s.soapT = 0;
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

  if (s.mode === "shift") {
    if (s.t >= s.dur) {
      s.over = true;
      s.win = true;
      s.reason = "shift";
      emit(s, "over", { reason: "shift" });
    }
  } else if (s.mode === "rush" && s.batchT != null) {
    // a cleared tub clears the batch clock
    if (s.pile.length === 0 && !s.hand && !s.sink) {
      s.batchT = null;
      emit(s, "batchCleared", {});
    } else {
      s.batchT -= dt;
    }
    if (s.batchT != null && s.batchT <= 0) {
      s.over = true;
      s.win = false;
      s.reason = "late";
      emit(s, "over", { reason: "late" });
    }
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

export function batchClock(s) {
  if (s.batchT == null) return "--";
  const left = Math.max(0, s.batchT);
  return `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, "0")}`;
}
