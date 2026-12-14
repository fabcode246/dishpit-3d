// data.js -- every number the game feels like.  Same table as the loom build.

export const KINDS = {
  plate:   { points: 10, grime: 700,  label: "PLATE" },
  bowl:    { points: 12, grime: 820,  label: "BOWL" },
  mug:     { points: 8,  grime: 560,  label: "MUG" },
  cutlery: { points: 15, grime: 900,  label: "CUTLERY" },
  pan:     { points: 30, grime: 2100, label: "PAN" },
};

export const FAMILY = { pan: "plate" };

export const RACK_SLOTS = 6;
export const RACK_COMPS = [
  ["plate", "bowl", "mug", "plate", "bowl", "cutlery"],
  ["plate", "plate", "mug", "bowl", "plate", "cutlery"],
  ["bowl", "bowl", "plate", "bowl", "mug", "cutlery"],
  ["plate", "bowl", "cutlery", "plate", "bowl", "cutlery"],
];

// what comes in on a call.  One pan every eight dishes.
export const SPAWN_ORDER = [
  "plate", "bowl", "mug", "plate", "cutlery", "bowl", "pan", "plate",
  "bowl", "mug", "cutlery", "bowl", "plate", "plate", "bowl", "mug",
];

export const SCRUB_RATE = 2.0;                 // grime units per pixel of travel
export const SPEED_TIERS = [[4, 1.5], [7, 1.25]];
export const STREAK_STEP = 0.1;
export const STREAK_CAP = 3.0;
export const WRONG_PENALTY = 25;
export const WRONG_REGRIME = 0.35;

export const SEND_PER_SLOT = 6;
export const FULL_RACK_BONUS = 40;
export const SEND_TIME = 1.2;
export const RACK_IN_TIME = 0.3;

// the tub: eight slots, refilled by hand, never by a timer
export const PILE_CAP = 8;
export const CALL_COOLDOWN = 0.6;
export const CALL_TIME = 0.45;

// soap: charges that come back on their own, so grease costs planning not waiting
export const SOAP_MAX = 3;
export const SOAP_REFILL = 9;
export const GREASE_START = 0.25;
export const GREASE_END = 0.45;
export const GREASE_BONUS = 1.4;

export const SHIFT_LEN = 120;
export const BATCH_TIME = 30;   // endless: each call starts this deadline

export const RANKS = [
  { min: 1200, name: "DISH PIT LEGEND" },
  { min: 850, name: "SINK SERGEANT" },
  { min: 550, name: "SCRUB HAND" },
  { min: 280, name: "BUS BOY" },
  { min: 0, name: "TRAINEE" },
];

export const BANDS = {
  plate: 0xe8604f,
  bowl: 0x4fa3c7,
  mug: 0xf0b23c,
  cutlery: 0x76b86a,
  pan: 0x8f9498,
};
