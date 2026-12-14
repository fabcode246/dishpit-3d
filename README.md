# dish pit -- 3D

The same dish pit, in three.js.  Same rules, same numbers, one rack, a six-deep
tub you can pick any dish out of.  The loom build in `../dishpit` stays as it is;
this one is the 3D take.

    ./serve.sh                 http://127.0.0.1:8123
    ./check.sh                 rules test (node, no browser)

    ?start=play&mode=shift     skip the title
    ?start=result              jump to the results card
    ?selftest=1                drive the real pointer pipeline, print the result

## The loop

Pick any dish out of the tub (3x2, six pockets).  Drop it in the basin, hold the
left button on it and scribble until the grime is off -- the hint shows the
percentage.  Pull it out, drop it in a slot whose rim colour and shape match.
Slots that fit the dish in your hand glow gold while you drag.  SEND empties the
rack and pays for every slot.

- **SHIFT** is two minutes.
- **ENDLESS** ends when the tub is full and the next dish walks in.

Numbers are lifted straight from the loom build: base 10/12/8/15/30, speed x1.5
under 4s, streak +10% to x3, wrong slot -25 and a re-scrub, rack 6/slot +40 for
a full six, tub holds six, arrivals every 7s tightening to 4.2s.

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

It picks a dish out of the tub, drops it in the basin, scribbles it clean
(1.00 -> 0.00 grime), pulls it out, racks it, scores, and sends the rack:
`SELFTEST 7/7`.

## Notes

- WebGL in headless Chromium needs `--enable-unsafe-swiftshader`; the software
  renderer is slow enough that the virtual-time screenshot flag can cut a test
  short, which is why the self-test is driven over CDP instead.
- Solid `CylinderGeometry` caps are how you accidentally hide a sink: the rim
  and the basin are open-ended cylinders with `DoubleSide`.
- A `new THREE.Mesh(null, material)` throws deep inside the renderer with a
  `morphAttributes` error rather than at the call site -- test materials, not
  throwaway meshes.
