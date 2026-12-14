# dish pit -- 3D

The same dish pit, in three.js.  Same rules, same numbers, one rack, a six-deep
tub you can pick any dish out of.  The loom build in `../dishpit` stays as it is;
this one is the 3D take.

    ./serve.sh                 http://127.0.0.1:8123
    ./check.sh                 rules test (node, no browser)

Controls: mouse only.  S soap, C call in, X send, N next rack, ESC quit.

    ?start=play&mode=shift     skip the title
    ?start=result              jump to the results card
    ?selftest=1                drive the real pointer pipeline, print the result

## The loop

The tub holds **eight** dishes, 4x2, and nothing arrives on a timer.  You fill
it: **CALL IN** tops it back up (short cooldown, so you can't spam it).

Pick any dish out of the tub.  Drag it into the basin and rub -- either press
the dish and scribble, or pick up the **sponge** and drag it over the dish.
Greasy dishes are the exception: the slick will not move until you press
**SOAP**, which spends one of three charges that refill every 9s.

Then drop it in a slot.  Each slot has a **bubble** -- drag into it and it
snaps in.  The bubble ring under the cursor goes green when that slot takes the
dish and red when it doesn't, so a near miss costs nothing but the second look.

- **SHIFT** is two minutes: score chase, no fail state.
- **RUSH** has no clock until you call in, then each batch has 30s.  Clear the
  tub inside the window or the batch is missed and the run ends.
- **NEXT RACK** trades an empty rack for the next layout.  A loaded rack won't
  swap, so it isn't a free reroll.

| | |
|---|---|
| base | plate 10, bowl 12, mug 8, cutlery 15, pan 30 |
| grease | ~25% of dishes early, ~45% late; pans always; needs soap; pays x1.4 |
| speed | racked within 4s: x1.5, within 7s: x1.25 |
| streak | +10% a dish, caps at x3 |
| rack | 6 a slot, +40 for a full six |
| soap | 3 charges, one back every 9s, spent per dish, washes off if you lift it |

## Hosting

This is a static site: `index.html`, `style.css`, `src/`, `vendor/`. No server
code, no build step, no npm install, no runtime `fetch` -- every import is
relative, so it runs at any path on any static host.  `serve.sh` is only a local
convenience.

    ./deploy.sh                 Cloudflare Pages (stages .deploy/, then wrangler)

`deploy.sh` publishes exactly those four things and skips `tests/`, `tools/` and
`shots/`.  Cache rules live in `_headers`.  `deploy.sh` needs a Cloudflare
account once: `npx wrangler login`.

For a git-based host instead (Vercel, Netlify, GitHub Pages), point it at the
repo root, build command empty, output directory `.` -- nothing else to
configure.  Set the publish directory to `.deploy/` if you'd rather build it
first.  Keep `shots/*.png` out; they are 2.4MB of test screenshots.

## Files

    index.html, style.css      the page, the HUD cards and the menus
    src/data.js                every tunable number
    src/rules.js               the simulation, no three.js in it
    src/scene.js               the room, the dish meshes, the pockets
    src/main.js                pointer, layout, HUD, modes
    src/boot.js                entry point (main, then the self-test if asked)
    src/selftest.js            drives real PointerEvents through the game
    tests/rules.test.mjs       58 rules checks + the balance table
    tools/browser-check.mjs    CDP: navigate, wait, read #err, screenshot

three.js is vendored (`vendor/three.module.js`, r160) so it runs offline with no
build step and no npm install.

## Checks

    ./check.sh
    node tests/rules.test.mjs        -> TESTS 58/58 + balance table

The balance table is the same shape as the loom build's: a perfect shift clears
28 dishes, a sloppy one scores roughly 25% less, and a slow endless run drowns
in the tub.

The browser self-test is the part that matters for a 3D build, because the mouse
path is real math now:

    python3 -m http.server 8123 &
    msedge --headless=new --enable-unsafe-swiftshader --remote-debugging-port=9222 about:blank &
    node tools/browser-check.mjs "http://127.0.0.1:8123/?selftest=1" 12000

It picks a greasy dish out of the tub, shows scrubbing does nothing without
soap, soaps it, scrubs it clean, racks it off-centre (the bubble catches it),
shuffles a rack, sends one and calls in a fresh tub: `SELFTEST 12/12`.

## Notes

- WebGL in headless Chromium needs `--enable-unsafe-swiftshader`; the software
  renderer is slow enough that the virtual-time screenshot flag can cut a test
  short, which is why the self-test is driven over CDP instead.
- Solid `CylinderGeometry` caps are how you accidentally hide a sink: the rim
  and the basin are open-ended cylinders with `DoubleSide`.
- A `new THREE.Mesh(null, material)` throws deep inside the renderer with a
  `morphAttributes` error rather than at the call site -- test materials, not
  throwaway meshes.
