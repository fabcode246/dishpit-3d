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

function cleanDish(s, kind, greasy = false) {
  const d = R.newDish(kind, greasy);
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
  ok(s.pile.length === D.PILE_CAP, "run: the tub starts full (eight)", s.pile.length);
  ok(s.racks.length === 1, "run: one rack", s.racks.length);
  ok(s.racks[0].slots.length === D.RACK_SLOTS, "run: six slots", s.racks[0].slots.length);
  ok(s.soap === D.SOAP_MAX, "run: three soap charges", s.soap);
  ok(s.batchT == null, "run: a shift has no batch deadline", String(s.batchT));
}

// --- call in -------------------------------------------------------------
{
  const s = R.newRun("shift");
  s.pile.splice(0, 3);
  ok(s.pile.length === 5, "call: three dishes left", s.pile.length);
  const added = R.callIn(s);
  ok(added === 3 && s.pile.length === D.PILE_CAP, "call: tops the tub back up", `${added}`);
  ok(R.callIn(s) === 0, "call: a full tub has nothing to call");
  s.pile.pop();
  s.callT = 0.5;
  ok(R.callIn(s) === 0, "call: there is a cooldown", "called during cooldown");
  s.callT = 0;
  ok(R.callIn(s) === 1, "call: after the cooldown it works again");
}
{
  const s = R.newRun("rush");
  s.pile.splice(0, 4);
  R.callIn(s);
  ok(s.batchT > 0 && s.batchT <= D.BATCH_TIME, "call: rush starts a batch clock", s.batchT);
}

// --- pick, put, drop -----------------------------------------------------
{
  const s = R.newRun("shift");
  const d = s.pile[0];
  ok(R.pick(s, d) === true && s.hand === d && s.pile.length === D.PILE_CAP - 1, "pick: the dish leaves the tub");
  ok(d.pickedAt === 0, "pick: the speed clock starts");
  ok(R.putSink(s) === true && s.sink === d && s.hand === null, "sink: the dish goes in the basin");
  ok(R.putSink(s) === false, "sink: one dish at a time");
  ok(R.pick(s, d) === true && s.sink === null, "sink: it can be lifted back out");
}

// --- scrubbing -----------------------------------------------------------
{
  const s = R.newRun("shift");
  const d = s.pile[0];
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

// --- grease needs soap ---------------------------------------------------
{
  const s = R.newRun("shift");
  const d = R.newDish("plate", true);
  d.grime = 1;
  s.hand = d;
  R.putSink(s);
  ok(R.scrub(s, 400) === "soap", "grease: scrubbing without soap does nothing", R.scrub(s, 400));
  ok(d.grime === 1, "grease: the grime did not move", d.grime);

  const res = R.applySoap(s);
  ok(res.result === "ok" && d.soaped === true, "soap: a charge soaps the dish", res.result);
  ok(s.soap === D.SOAP_MAX - 1, "soap: the charge is spent", s.soap);
  ok(R.scrub(s, 400) !== "soap" && d.grime < 1, "soap: now it scrubs", d.grime);
}
{
  const s = R.newRun("shift");
  ok(R.applySoap(s).result === "none", "soap: nothing in the basin, nothing to soap");
  const d = R.newDish("plate", false);
  d.grime = 0;
  s.hand = d;
  R.putSink(s);
  const before = s.soap;
  ok(R.applySoap(s).result === "clean" && s.soap === before, "soap: a clean dish is not soaped (no charge spent)");
}
{
  const s = R.newRun("shift");
  s.soap = 0;
  const d = R.newDish("plate", true);
  s.hand = d;
  R.putSink(s);
  ok(R.applySoap(s).result === "empty", "soap: an empty bottle refuses");
  for (let i = 0; i < D.SOAP_REFILL * 60 + 2; i++) R.update(s, 1 / 60);
  ok(s.soap === 1, "soap: it refills on its own", s.soap);
}
{
  const s = R.newRun("shift");
  const d = R.newDish("plate", true);
  s.hand = d;
  R.putSink(s);
  R.applySoap(s);
  R.pick(s, d);
  ok(d.soaped === false, "soap: it does not travel out of the basin");
}

// --- placing -------------------------------------------------------------
{
  const s = R.newRun("shift");
  const d = s.pile[0];
  R.pick(s, d);
  const i = R.emptySlot(s.racks[0], d.kind);
  ok(R.place(s, s.racks[0], i).result === "dirty", "place: an unwashed dish is refused");
  ok(s.score === 0 && s.hand === d, "place: no points, and it stays in hand");
}
{
  const s = R.newRun("shift");
  s.t = 3;
  const d = cleanDish(s, "plate");
  const rack = s.racks[0];
  const i = R.emptySlot(rack, "plate");
  const res = R.place(s, rack, i);
  ok(res.result === "ok" && res.points === 15, "place: a plate in 3s scores 15", res.points);
  ok(s.served === 1 && s.streak === 1, "place: served and streak move");
  ok(rack.slots[i].dish === d && s.hand === null, "place: the dish is seated");
}
{
  const s = R.newRun("shift");
  const d = cleanDish(s, "plate", true);
  const i = R.emptySlot(s.racks[0], "plate");
  const res = R.place(s, s.racks[0], i);
  ok(res.points === 21, "grease: a greasy plate pays 10 x 1.4 x 1.5 = 21", res.points);
}
{
  const s = R.newRun("shift");
  const d = cleanDish(s, "mug");
  const rack = s.racks[0];
  const i = rack.slots.findIndex((sl) => sl.kind === "plate");
  ok(R.place(s, rack, i).result === "wrongKind", "place: a mug is refused by a plate slot");
  ok(s.hand === d && s.score === 0, "place: refused drops are free");
}

// --- speed, streak -------------------------------------------------------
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

// --- racks ---------------------------------------------------------------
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
}
{
  const s = R.newRun("shift");
  const serial0 = s.racks[0].serial;
  const nr = R.shuffleRack(s);
  ok(!!nr && nr.serial === serial0 + 1, "shuffle: an empty rack can be traded for another", s.racks[0].serial);
  cleanDish(s, s.racks[0].slots[0].kind);
  R.place(s, s.racks[0], 0);
  ok(R.shuffleRack(s) === null, "shuffle: a rack with a dish in it cannot be shuffled");
}
{
  const s = R.newRun("shift");
  cleanDish(s, s.racks[0].slots[0].kind);
  R.place(s, s.racks[0], 0);
  const res = R.send(s, s.racks[0]);
  ok(res && res.points === 6, "send: one dish pays 6", res && res.points);
}

// --- modes ---------------------------------------------------------------
{
  const s = R.newRun("shift");
  s.t = D.SHIFT_LEN - 0.01;
  R.update(s, 1 / 60);
  ok(s.over && s.win && s.reason === "shift", "shift: 120s and the bell rings");
}
{
  const s = R.newRun("rush");
  s.batchT = 0.01;
  R.update(s, 1 / 60);
  ok(s.over && s.reason === "late", "rush: a missed batch ends the run", s.reason);
  ok(!s.win, "rush: and it is not a win");
}
{
  const s = R.newRun("shift");
  s.served = 3;
  s.mistakes = 1;
  ok(near(R.accuracy(s), 0.75), "accuracy: 3 of 4", R.accuracy(s));
  ok(R.rank(0) === "TRAINEE" && R.rank(5000) === "DISH PIT LEGEND", "rank: the ladder climbs");
  ok(R.clock(s) === "2:00", "clock: starts at 2:00", R.clock(s));
}
{
  const s = R.newRun("shift");
  const g = D.GREASE_START;
  ok(near(R.greaseShare(s), g), "grease: a quarter of the tub early on", R.greaseShare(s));
  s.t = D.SHIFT_LEN;
  ok(near(R.greaseShare(s), D.GREASE_END), "grease: more of it late", R.greaseShare(s));
  const pans = R.newRun("shift").pile.filter((d) => d.kind === "pan");
  ok(pans.every((d) => d.greasy), "grease: every pan is greasy", pans.length);
}

// --- determinism ---------------------------------------------------------
{
  const scripted = () => {
    const s = R.newRun("shift");
    const dt = 1 / 60;
    for (let i = 0; i < 60 * 40; i++) {
      R.update(s, dt);
      if (s.hand) {
        const slot = R.emptySlot(s.racks[0], s.hand.kind);
        if (slot >= 0) R.place(s, s.racks[0], slot);
        else R.drop(s);
      } else if (s.sink && s.sink.grime > 0) {
        if (s.sink.greasy && !s.sink.soaped) R.applySoap(s);
        else R.scrub(s, 900 * dt);
      } else if (s.sink) {
        R.pick(s, s.sink);
      } else if (s.pile.length) {
        R.pick(s, s.pile[0]);
        R.putSink(s);
      } else {
        R.callIn(s);
      }
    }
    return [s.score, s.served, s.racks[0].serial, s.soap];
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
  const travel = opts.travel ?? 0.85;
  const useSoap = opts.soap !== false;
  let hold = 0, t = 0;

  const matchingSlot = (kind) => {
    for (const r of s.racks) {
      if (r.state !== "in") continue;
      for (let i = 0; i < r.slots.length; i++) {
        const sl = r.slots[i];
        if (!sl.dish && sl.kind === R.familyOf(kind)) return [r, i];
      }
    }
    return null;
  };
  const fullestRack = () => {
    let best = null, bestN = -1;
    for (const r of s.racks) {
      const n = R.rackFilled(r);
      if (r.state === "in" && n > bestN) { best = r; bestN = n; }
    }
    return bestN > 0 ? best : null;
  };

  while (!s.over && t < 900) {
    R.update(s, dt);
    t += dt;

    if (s.hand) {
      hold += dt;
      if (hold >= travel) {
        const found = matchingSlot(s.hand.kind);
        if (found) R.place(s, found[0], found[1]);
        else {
          const r = fullestRack();
          if (r) R.send(s, r);
          else R.drop(s);      // nothing fits: put it back rather than stall
        }
        hold = 0;
      }
    } else if (s.sink) {
      const d = s.sink;
      if (d.grime <= 0) R.pick(s, d);
      else if (d.greasy && !d.soaped) {
        if (useSoap) {
          if (s.soap <= 0) { /* wait for a charge */ } else R.applySoap(s);
        } else {
          R.pick(s, d);
          R.drop(s);          // a no-soap player puts greasy dishes back
        }
      } else R.scrub(s, scrubSpeed * dt);
    } else if (s.pile.length) {
      const candidates = useSoap ? s.pile : s.pile.filter((d) => !d.greasy);
      const pick = candidates[0] || null;
      if (pick) { R.pick(s, pick); R.putSink(s); }
      else { R.callIn(s); }
    } else {
      R.callIn(s);
    }
  }
  return {
    score: s.score, served: s.served, mistakes: s.mistakes,
    rate: s.served / (t / 60), mins: t / 60, over: s.over, reason: s.reason,
    racks: s.racksSent, left: s.pile.length,
  };
}

const rows = [
  ["shift/soaps", autoPlay("shift", { scrub: 800 })],
  ["shift/no-soap", autoPlay("shift", { scrub: 800, soap: false })],
  ["rush/soaps", autoPlay("rush", { scrub: 800 })],
  ["rush/no-soap", autoPlay("rush", { scrub: 800, soap: false })],
];
console.log("\nbalance: mode             score  served  mistakes  dishes/min  racks  end");
for (const [name, r] of rows) {
  console.log(
    `balance: ${name.padEnd(16)} ${String(r.score).padStart(5)}  ${String(r.served).padStart(5)}  ${String(r.mistakes).padStart(8)}  ` +
    `${r.rate.toFixed(1).padStart(10)}  ${String(r.racks).padStart(5)}  ${r.reason} @${r.mins.toFixed(1)}m`
  );
}
ok(rows[0][1].served >= 14, "balance: a soap-using shift clears at least 14 dishes", rows[0][1].served);
ok(rows[0][1].score > rows[1][1].score * 1.5, "balance: ignoring grease costs a lot of score", `${rows[0][1].score} vs ${rows[1][1].score}`);
ok(rows[2][1].over && rows[2][1].reason === "late", "balance: rush ends only by the batch clock", String(rows[2][1].reason));
ok(rows[3][1].served < rows[2][1].served, "balance: no-soap dies sooner in rush", `${rows[3][1].served} vs ${rows[2][1].served}`);

console.log(`\nTESTS ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
