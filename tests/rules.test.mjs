// tests/rules.test.mjs -- the simulation, without a browser.
//   node tests/rules.test.mjs
import * as D from "../src/data.js";
import * as R from "../src/rules.js";

let pass = 0, fail = 0;
const ok = (cond, label, detail = "") => {
  if (cond) { pass++; console.log("PASS " + label); }
  else { fail++; console.log("FAIL " + label + "  " + detail); }
};
const near = (a, b, eps = 0.001) => Math.abs(a - b) <= eps;

function cleanDish(s, kind) {
  const d = R.newDish(kind);
  d.grime = 0;
  d.pickedAt = s.t;
  s.hand = d;
  return d;
}

function fillRack(s, rack) {
  rack.slots.forEach((slot, i) => {
    if (!slot.dish) {
      cleanDish(s, slot.kind);
      s.hand.pickedAt = s.t;
      R.place(s, rack, i);
    }
  });
}

// --- a run ---------------------------------------------------------------
{
  const s = R.newRun("shift");
  ok(s.pile.length === 3, "run: three dishes waiting", s.pile.length);
  ok(s.racks.length === 1, "run: one rack", s.racks.length);
  ok(s.racks[0].slots.length === D.RACK_SLOTS, "run: six slots", s.racks[0].slots.length);
  ok(s.racks[0].slots.every((sl) => D.KINDS[sl.kind]), "run: every slot has a kind");
  ok(s.dur === 120, "run: a shift is 120s", s.dur);
}

// --- pick and put --------------------------------------------------------
{
  const s = R.newRun("shift");
  const d = s.pile[s.pile.length - 1];
  ok(R.pick(s, d) === true, "pick: the dish leaves the tub");
  ok(s.hand === d && s.pile.length === 2, "pick: it is in hand");
  ok(d.pickedAt === 0, "pick: the speed clock starts");
  ok(R.putSink(s) === true && s.sink === d && s.hand === null, "sink: the dish goes in the basin");
  ok(R.putSink(s) === false, "sink: one dish at a time");
  ok(R.pick(s, d) === true && s.sink === null, "sink: it can be lifted back out");
}

// --- scrubbing -----------------------------------------------------------
{
  const s = R.newRun("shift");
  const d = s.pile[s.pile.length - 1];
  R.pick(s, d);
  R.putSink(s);
  const g0 = d.grime;
  R.scrub(s, 100);
  ok(d.grime < g0, "scrub: movement takes grime off", d.grime);
  const need = D.KINDS[d.kind].grime / D.SCRUB_RATE;
  ok(R.scrub(s, need) === true, "scrub: enough movement makes it clean");
  ok(d.grime === 0, "scrub: grime bottoms out at zero");
  ok(R.scrub(s, 100) === false, "scrub: a clean dish stays clean");
}

// --- placing -------------------------------------------------------------
{
  const s = R.newRun("shift");
  const d = s.pile[s.pile.length - 1];
  R.pick(s, d);
  const i = R.emptySlot(s.racks[0], d.kind);
  const res = R.place(s, s.racks[0], i);
  ok(res.result === "dirty", "place: an unwashed dish is refused", res.result);
  ok(s.score === 0 && s.hand === d, "place: no points, and it stays in hand");
}
{
  const s = R.newRun("shift");
  s.t = 3;
  const d = cleanDish(s, "plate");
  const rack = s.racks[0];
  const i = R.emptySlot(rack, "plate");
  const res = R.place(s, rack, i);
  ok(res.result === "ok", "place: the right slot takes it", res.result);
  ok(res.points === 15, "place: a plate in 3s scores 15", res.points);
  ok(s.score === 15 && s.served === 1, "place: score and served move together");
  ok(rack.slots[i].dish === d && s.hand === null, "place: the dish is in the slot");
  ok(s.streak === 1, "place: the streak starts", s.streak);
}

// --- speed and streak ----------------------------------------------------
{
  const trial = (elapsed) => {
    const s = R.newRun("shift");
    const d = cleanDish(s, "plate");
    d.pickedAt = s.t - elapsed;
    return R.place(s, s.racks[0], R.emptySlot(s.racks[0], "plate")).points;
  };
  ok(trial(3.9) === 15, "speed: under 4s is 1.5x", trial(3.9));
  ok(trial(6.9) === 13, "speed: under 7s is 1.25x", trial(6.9));
  ok(trial(9) === 10, "speed: slow is 1x", trial(9));
}
{
  const s = R.newRun("shift");
  const rack = R.newRack(1, 1);
  rack.slots.forEach((sl) => { sl.kind = "plate"; });
  s.racks[0] = rack;
  const pts = [];
  for (let i = 0; i < 4; i++) {
    const d = cleanDish(s, "plate");
    d.pickedAt = s.t - 10;
    pts.push(R.place(s, rack, R.emptySlot(rack, "plate")).points);
  }
  ok(pts[0] === 10 && pts[1] === 11 && pts[2] === 12, "streak: +10% a dish", pts.join(","));
  ok(R.streakMult(40) === 3, "streak: caps at 3x", R.streakMult(40));
}

// --- wrong slot ----------------------------------------------------------
{
  const s = R.newRun("shift");
  const d = cleanDish(s, "mug");
  const rack = s.racks[0];
  const i = R.emptySlot(rack, "plate");
  const res = R.place(s, rack, i);
  ok(res.result === "wrong", "wrong: a mug cannot go in a plate slot", res.result);
  ok(s.score === -D.WRONG_PENALTY, "wrong: it costs 25", s.score);
  ok(s.mistakes === 1 && s.streak === 0, "wrong: counted, streak dead");
  ok(d.grime > 0 && s.hand === d, "wrong: the dish needs a re-scrub");
}

// --- sending -------------------------------------------------------------
{
  const s = R.newRun("shift");
  const rack = s.racks[0];
  ok(R.send(s, rack) === null, "send: an empty rack cannot be sent");
  fillRack(s, rack);
  ok(R.rackFilled(rack) === 6, "send: six dishes fill it");
  const before = s.score;
  const res = R.send(s, rack);
  ok(res && res.points === 76, "send: a full rack pays 40 + 6x6", res && res.points);
  ok(s.score === before + 76, "send: the score moves by exactly that");
  ok(rack.state === "out" && R.send(s, rack) === null, "send: it leaves and cannot be resent");
  for (let i = 0; i < 80; i++) R.update(s, 1 / 60);
  ok(s.racks[0].state === "in" && s.racks[0].serial !== rack.serial, "send: a fresh rack arrives");
  ok(R.rackFilled(s.racks[0]) === 0, "send: the fresh rack is empty");
}
{
  const s = R.newRun("shift");
  cleanDish(s, s.racks[0].slots[0].kind);
  R.place(s, s.racks[0], 0);
  const res = R.send(s, s.racks[0]);
  ok(res && res.points === 6, "send: one dish pays 6", res && res.points);
}

// --- pacing --------------------------------------------------------------
{
  const s = R.newRun("shift");
  s.t = 0;
  ok(near(R.spawnEvery(s), 7), "spawn: 7s apart at the start", R.spawnEvery(s));
  s.t = 40;
  ok(near(R.spawnEvery(s), 5.6, 0.01), "spawn: halfway down the ramp", R.spawnEvery(s));
  s.t = 80;
  ok(near(R.spawnEvery(s), 4.2, 0.01), "spawn: 4.2s once the rush is on", R.spawnEvery(s));
}
{
  const s = R.newRun("shift");
  s.t = D.SHIFT_LEN - 0.01;
  R.update(s, 1 / 60);
  ok(s.over && s.win && s.reason === "shift", "shift: 120s and the bell rings");
  ok(s.events.filter((e) => e.kind === "over").length === 1, "shift: exactly one end event");
}
{
  const s = R.newRun("endless");
  while (s.pile.length < D.PILE_CAP) R.arrive(s);
  ok(R.arrive(s) === false, "endless: a dish with no room is refused");
  ok(s.over && s.reason === "overflow", "endless: the tub overflowing ends the run");
}
{
  const s = R.newRun("shift");
  ok(D.KINDS.pan.grime > D.KINDS.plate.grime * 2.5, "pan: three times the scrubbing");
  ok(R.familyOf("pan") === "plate", "pan: it fits a plate slot");
  ok(D.KINDS.pan.points === 30, "pan: worth 30");
}
{
  const s = R.newRun("shift");
  s.served = 3;
  s.mistakes = 1;
  ok(near(R.accuracy(s), 0.75), "accuracy: 3 of 4", R.accuracy(s));
  ok(R.rank(0) === "TRAINEE" && R.rank(5000) === "DISH PIT LEGEND", "rank: the ladder climbs");
  ok(R.clock(s) === "2:00", "clock: starts at 2:00", R.clock(s));
}

// --- recycling and determinism ------------------------------------------
{
  const s = R.newRun("shift");
  const serial0 = s.racks[0].serial;
  fillRack(s, s.racks[0]);
  R.send(s, s.racks[0]);
  for (let i = 0; i < 100; i++) R.update(s, 1 / 60);
  ok(s.racks[0].serial === serial0 + 1, "racks: the serial advances", s.racks[0].serial);
  ok(s.racks[0].state === "in" && R.rackFilled(s.racks[0]) === 0, "racks: a fresh empty rack is back");
}
{
  const scripted = () => {
    const s = R.newRun("shift");
    const dt = 1 / 60;
    for (let i = 0; i < 60 * 40; i++) {
      R.update(s, dt);
      if (s.hand) {
        const slot = R.emptySlot(s.racks[0], s.hand.kind);
        if (slot >= 0) R.place(s, s.racks[0], slot);
      } else if (s.sink && s.sink.grime > 0) {
        R.scrub(s, 900 * dt);
      } else if (s.sink) {
        R.pick(s, s.sink);
      } else if (s.pile.length) {
        R.pick(s, s.pile[s.pile.length - 1]);
        R.putSink(s);
      }
    }
    return [s.score, s.served, s.racks[0].serial];
  };
  const a = scripted();
  const b = scripted();
  ok(a.join() === b.join(), "determinism: the same shift scores the same", a + " vs " + b);
}

// --- auto-player ---------------------------------------------------------
function autoPlay(mode, opts = {}) {
  const s = R.newRun(mode);
  const dt = 1 / 60;
  const scrubSpeed = opts.scrub ?? 800;
  const wrongRate = opts.wrong ?? 0;
  const travel = opts.travel ?? 0.85;
  let rng = 12345;
  const rand = () => { rng = (1103515245 * rng + 12345) % 2147483648; return rng / 2147483648; };

  const findSlot = (kind, wantWrong) => {
    for (const r of s.racks) {
      if (r.state !== "in") continue;
      for (let i = 0; i < r.slots.length; i++) {
        const sl = r.slots[i];
        if (sl.dish) continue;
        if ((sl.kind === R.familyOf(kind)) !== wantWrong) return [r, i];
      }
    }
    return null;
  };

  let hold = 0, t = 0;
  while (!s.over && t < 900) {
    R.update(s, dt);
    t += dt;
    if (s.hand) {
      hold += dt;
      if (hold >= travel) {
        let found = findSlot(s.hand.kind, false);
        if (found && wrongRate > 0 && rand() < wrongRate) found = findSlot(s.hand.kind, true) || found;
        if (found) {
          R.place(s, found[0], found[1]);
          if (s.hand) R.putSink(s);
        } else {
          let best = null, bestN = -1;
          for (const r of s.racks) {
            const n = R.rackFilled(r);
            if (r.state === "in" && n > bestN) { best = r; bestN = n; }
          }
          if (best && bestN > 0) R.send(s, best);
        }
        hold = 0;
      }
    } else if (s.sink && s.sink.grime > 0) {
      R.scrub(s, scrubSpeed * dt);
    } else if (s.sink) {
      R.pick(s, s.sink);
    } else if (s.pile.length) {
      R.pick(s, s.pile[s.pile.length - 1]);
      R.putSink(s);
    }
  }
  return {
    score: s.score, served: s.served, mistakes: s.mistakes,
    rate: s.served / (t / 60), mins: t / 60, over: s.over, reason: s.reason, racks: s.racksSent,
  };
}

const rows = [
  ["shift/perfect", autoPlay("shift", { scrub: 900 })],
  ["shift/sloppy", autoPlay("shift", { scrub: 380, wrong: 0.12 })],
  ["endless/perfect", autoPlay("endless", { scrub: 900 })],
  ["endless/slow", autoPlay("endless", { scrub: 300, wrong: 0.18 })],
];
console.log("\nbalance: mode             score  served  mistakes  dishes/min  racks  end");
for (const [name, r] of rows) {
  console.log(
    `balance: ${name.padEnd(16)} ${String(r.score).padStart(5)}  ${String(r.served).padStart(5)}  ${String(r.mistakes).padStart(8)}  ` +
    `${r.rate.toFixed(1).padStart(10)}  ${String(r.racks).padStart(5)}  ${r.reason}`
  );
}
ok(rows[0][1].served >= 12, "balance: perfect play clears at least 12 dishes a shift", rows[0][1].served);
ok(rows[0][1].score > rows[1][1].score, "balance: playing well beats playing badly");
ok(rows[3][1].over && rows[3][1].reason === "overflow", "balance: a slow run drowns in endless");

console.log(`\nTESTS ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
