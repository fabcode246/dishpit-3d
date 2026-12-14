// scene.js -- the room, the dishes and the props, in three.js.
//
// One perspective camera standing at the counter.  Everything gameplay-facing
// is a real mesh: dishes are lathed profiles, the basin is a recessed ring with
// a water disc, the rack has printed pocket plates, the tub has six pockets.
//
// The scene owns looks only.  Positions come from `layout(state)` so the rules
// stay the single source of truth for where a dish is.

import * as THREE from "../vendor/three.module.js";
import * as D from "./data.js";

export const BOUNDS = {
  counter: { w: 26, d: 11 },
  tub: { x: -7.4, z: 0.5, w: 5.3, d: 2.9, cell: 1.3 },
  sink: { x: -1.7, z: 0.9, r: 1.62 },
  rack: { x: 5.8, z: 0.0, w: 4.8, d: 2.9 },
};

const COL = {
  wall: 0xf7e7c9,
  wallTile: 0xefd9b6,
  grout: 0xd3b78f,
  wood: 0xd8a972,
  woodDark: 0xa87c4a,
  outline: 0x3e2b1f,
  steel: 0xd9dfe1,
  steelDark: 0x87949a,
  water: 0x59bfe0,
  white: 0xfdfaf2,
  grime: 0x6a5233,
  tub: 0x4f97a8,
  tubIn: 0x3f7d8c,
  rack: 0xc9d3d6,
  cream: 0xfff4e0,
  gold: 0xf2b23c,
  leaf: 0x6fae5f,
};

const bandColor = (kind) => new THREE.Color(D.BANDS[kind] || 0x888888);

// ---------------------------------------------------------------------------
// procedural textures
// ---------------------------------------------------------------------------

function radialTexture(inner, outer, size = 256) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(size / 2, size / 2, size * 0.05, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const shadowTex = radialTexture("rgba(58,38,22,0.55)", "rgba(58,38,22,0)");
const poolTex = radialTexture("rgba(255,226,168,0.85)", "rgba(255,226,168,0)");

function groundShadow(scene, x, z, w, d, opacity = 1) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshBasicMaterial({
      map: shadowTex, transparent: true, opacity, depthWrite: false,
    })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.012, z);
  scene.add(m);
  return m;
}

function tileTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d");
  g.fillStyle = "#d3b78f";
  g.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      g.fillStyle = (row + col) % 2 ? "#efd9b6" : "#e9d1aa";
      g.fillRect(col * 64 + 2, row * 64 + 2, 60, 60);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 2.2);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function woodTexture() {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#cf9a60";
  g.fillRect(0, 0, 1024, 256);
  for (let i = 0; i < 90; i++) {
    const y = Math.random() * 256;
    g.strokeStyle = `rgba(112,74,38,${0.07 + Math.random() * 0.18})`;
    g.lineWidth = 1 + Math.random() * 2;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= 1024; x += 64) g.lineTo(x, y + Math.sin(x * 0.01 + i) * 3);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------------------
// dish meshes
// ---------------------------------------------------------------------------

const mat = {
  ceramic: new THREE.MeshStandardMaterial({ color: COL.white, roughness: 0.42, metalness: 0.02 }),
  ceramicDim: new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.5 }),
  grime: new THREE.MeshStandardMaterial({ color: COL.grime, roughness: 1, metalness: 0, transparent: true, opacity: 0 }),
  steel: new THREE.MeshStandardMaterial({ color: 0xcfd8db, roughness: 0.28, metalness: 0.85 }),
  steelDim: new THREE.MeshStandardMaterial({ color: 0x9aa6aa, roughness: 0.4, metalness: 0.7 }),
  water: new THREE.MeshStandardMaterial({ color: 0x6ccbe8, roughness: 0.45, metalness: 0.0, transparent: true, opacity: 0.95, emissive: 0x0d2f3a, emissiveIntensity: 0.6 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x141210, roughness: 0.9 }),
  tub: new THREE.MeshStandardMaterial({ color: COL.tub, roughness: 0.6 }),
  outline: new THREE.MeshStandardMaterial({ color: COL.outline, roughness: 0.8 }),
};

function bandMaterial(kind) {
  return new THREE.MeshStandardMaterial({ color: bandColor(kind), roughness: 0.5, metalness: 0.05 });
}

function plateGroup(kind) {
  const g = new THREE.Group();
  const profile = [
    [0.0, 0.0], [0.38, 0.0], [0.47, 0.02], [0.55, 0.055], [0.56, 0.085],
    [0.53, 0.09], [0.46, 0.055], [0.34, 0.04], [0.0, 0.038],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const geo = new THREE.LatheGeometry(profile, 48);
  const body = new THREE.Mesh(geo, mat.ceramic);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.018, 8, 48), bandMaterial(kind));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.078;
  g.add(ring);

  const grime = new THREE.Mesh(geo, mat.grime.clone());
  grime.scale.setScalar(1.035);
  g.add(grime);
  g.userData.grimeMesh = grime;
  return g;
}

function bowlGroup(kind) {
  const g = new THREE.Group();
  const profile = [
    [0.0, 0.0], [0.26, 0.0], [0.4, 0.05], [0.46, 0.16], [0.47, 0.24],
    [0.43, 0.25], [0.38, 0.22], [0.3, 0.1], [0.0, 0.075],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const geo = new THREE.LatheGeometry(profile, 48);
  const body = new THREE.Mesh(geo, mat.ceramic);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.455, 0.028, 8, 40), bandMaterial(kind));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.235;
  g.add(ring);

  const grime = new THREE.Mesh(geo, mat.grime.clone());
  grime.scale.setScalar(1.04);
  g.add(grime);
  g.userData.grimeMesh = grime;
  return g;
}

function mugGroup(kind) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.24, 0.5, 28), mat.ceramic);
  body.position.y = 0.25;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 28), mat.ceramicDim);
  inner.position.y = 0.48;
  g.add(inner);

  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.245, 0.14, 28), bandMaterial(kind));
  band.position.y = 0.1;
  g.add(band);

  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.035, 8, 20), mat.ceramic);
  handle.position.set(0.27, 0.26, 0);
  handle.rotation.y = Math.PI / 2;
  handle.castShadow = true;
  g.add(handle);

  const grime = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.25, 0.52, 28), mat.grime.clone());
  grime.position.y = 0.26;
  g.add(grime);
  g.userData.grimeMesh = grime;
  return g;
}

function cutleryGroup(kind) {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0xc8ced2, roughness: 0.3, metalness: 0.8 });
  for (let i = -1; i <= 1; i++) {
    const a = i * 0.18;
    const piece = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.035, 0.62), metal);
    handle.castShadow = true;
    piece.add(handle);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.045, 0.16), metal);
    head.position.z = -0.34;
    piece.add(head);
    piece.rotation.y = a;
    piece.position.x = i * 0.07;
    g.add(piece);
  }
  const bandRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.02, 6, 24), bandMaterial(kind));
  bandRing.rotation.x = Math.PI / 2;
  bandRing.position.y = 0.03;
  g.add(bandRing);

  const grime = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.66), mat.grime.clone());
  g.add(grime);
  g.userData.grimeMesh = grime;
  return g;
}

function panGroup(kind) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.46, 0.16, 32), new THREE.MeshStandardMaterial({
    color: 0x3a3632, roughness: 0.55, metalness: 0.5,
  }));
  body.position.y = 0.08;
  body.castShadow = true;
  g.add(body);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.07, 0.14), mat.steelDim);
  handle.position.set(0.74, 0.14, 0);
  handle.castShadow = true;
  g.add(handle);

  const grime = new THREE.Mesh(new THREE.CylinderGeometry(0.51, 0.47, 0.17, 32), mat.grime.clone());
  grime.position.y = 0.08;
  g.add(grime);
  g.userData.grimeMesh = grime;
  return g;
}

const BUILDERS = {
  plate: plateGroup,
  bowl: bowlGroup,
  mug: mugGroup,
  cutlery: cutleryGroup,
  pan: panGroup,
};

function hash(v) {
  return (v * 1103515245 + 12345) % 2147483648;
}

/** A dish group: body + band + grime overlay + grime specks. */
export function makeDish(kind, seed) {
  const g = BUILDERS[kind](kind);
  g.userData.kind = kind;
  g.userData.seed = seed;

  const specks = [];
  let v = seed + 17;
  const n = kind === "cutlery" || kind === "mug" ? 5 : 7;
  for (let i = 0; i < n; i++) {
    v = hash(v);
    const a = (v % 997) / 997;
    v = hash(v);
    const b = (v % 991) / 991;
    const r = Math.sqrt(a) * 0.34;
    const ang = b * Math.PI * 2;
    const speck = new THREE.Mesh(
      new THREE.SphereGeometry(0.035 + (v % 3) * 0.008, 8, 8),
      mat.grime.clone()
    );
    speck.position.set(Math.cos(ang) * r, 0.06 + Math.random() * 0.02, Math.sin(ang) * r);
    speck.userData.threshold = 0.12 + (i / n) * 0.66;
    g.add(speck);
    specks.push(speck);
  }
  g.userData.specks = specks;

  // grease: a shiny yellow-brown slick water alone will not shift
  const slick = new THREE.Mesh(
    new THREE.CircleGeometry(kind === "cutlery" ? 0.3 : 0.42, 24),
    new THREE.MeshStandardMaterial({ color: 0xb98a2e, roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.85 })
  );
  slick.rotation.x = -Math.PI / 2;
  slick.position.y = kind === "mug" ? 0.5 : 0.1;
  slick.visible = false;
  g.add(slick);
  g.userData.slick = slick;

  // foam: the same dish, frothed
  const foam = new THREE.Mesh(
    new THREE.SphereGeometry(kind === "cutlery" ? 0.34 : 0.46, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, transparent: true, opacity: 0.5 })
  );
  foam.scale.y = 0.34;
  foam.position.y = kind === "mug" ? 0.5 : 0.12;
  foam.visible = false;
  g.add(foam);
  g.userData.foam = foam;
  return g;
}

export function setDishLook(group, dish) {
  const g = group;
  if (g.userData.slick) g.userData.slick.visible = !!dish.greasy && !dish.soaped && dish.grime > 0.02;
  if (g.userData.foam) g.userData.foam.visible = !!dish.soaped;
}

export function setGrime(group, grime) {
  const gm = group.userData.grimeMesh;
  if (gm) {
    gm.material.opacity = Math.min(0.82, grime * 0.82);
    gm.material.transparent = true;
    gm.visible = grime > 0.02;
  }
  for (const sp of group.userData.specks || []) {
    sp.visible = grime > sp.userData.threshold;
  }
}

// ---------------------------------------------------------------------------
// the room
// ---------------------------------------------------------------------------

function addBox(parent, w, h, d, x, y, z, material, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function createWorld(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf3e2c4);

  const camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.1, 60);
  camera.position.set(0.6, 8.4, 12.4);
  camera.lookAt(-0.7, 0.2, -0.4);

  // lights: one warm pendant over the basin, plus a soft sky bounce
  scene.add(new THREE.HemisphereLight(0xfff4e2, 0x7a5c3c, 0.6));
  const key = new THREE.DirectionalLight(0xffe6bf, 1.6);
  key.position.set(-4, 11, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 3;
  key.shadow.camera.left = -14;
  key.shadow.camera.right = 14;
  key.shadow.camera.top = 12;
  key.shadow.camera.bottom = -10;
  key.shadow.bias = -0.0006;
  scene.add(key);

  const rimLight = new THREE.DirectionalLight(0xcfe6ff, 0.35);
  rimLight.position.set(8, 6, -6);
  scene.add(rimLight);

  const lamp = new THREE.PointLight(0xffd9a0, 30, 20, 2);
  lamp.position.set(BOUNDS.sink.x, 4.6, BOUNDS.sink.z);
  scene.add(lamp);

  // wall
  const wallTex = tileTexture();
  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 14),
    new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9 })
  );
  wall.position.set(0, 5.6, -4.2);
  wall.receiveShadow = true;
  scene.add(wall);

  // counter
  const counterMat = new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.58, metalness: 0.05 });
  const counter = addBox(scene, BOUNDS.counter.w, 0.5, BOUNDS.counter.d, 0, -0.25, 0.6, counterMat);
  counter.receiveShadow = true;
  addBox(scene, BOUNDS.counter.w, 0.34, 0.3, 0, -0.62, -4.0, new THREE.MeshStandardMaterial({ color: COL.woodDark, roughness: 0.8 }));

  // splashback
  addBox(scene, BOUNDS.counter.w, 0.7, 0.18, 0, 0.35, -4.05, mat.steelDim);

  // window with a plant
  addBox(scene, 6.2, 4.4, 0.2, -8.6, 4.0, -4.15, mat.steelDim);
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 3.8),
    new THREE.MeshStandardMaterial({ color: 0xbfe6f2, roughness: 1 })
  );
  sky.position.set(-8.6, 4.0, -4.02);
  scene.add(sky);
  addBox(scene, 0.16, 3.8, 0.1, -8.6, 4.0, -4.0, new THREE.MeshStandardMaterial({ color: 0xf7e7c9 }));
  addBox(scene, 5.6, 0.16, 0.1, -8.6, 4.0, -4.0, new THREE.MeshStandardMaterial({ color: 0xf7e7c9 }));
  // the sill board the plant stands on
  addBox(scene, 7.0, 0.22, 1.0, -8.6, 1.74, -3.9, new THREE.MeshStandardMaterial({ color: COL.woodDark, roughness: 0.8 }));
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.26, 0.5, 16), new THREE.MeshStandardMaterial({ color: 0xd4763f, roughness: 0.8 }));
  pot.position.set(-6.4, 2.0, -3.55);
  pot.castShadow = true;
  scene.add(pot);
  for (let i = 0; i < 4; i++) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), new THREE.MeshStandardMaterial({ color: COL.leaf, roughness: 0.85 }));
    leaf.position.set(-6.4 + Math.cos(i * 1.7) * 0.22, 2.35 + (i % 2) * 0.16, -3.55 + Math.sin(i * 1.7) * 0.16);
    leaf.scale.y = 0.8;
    scene.add(leaf);
  }

  // shelf and jars
  addBox(scene, 5.4, 0.16, 1.0, 7.6, 2.6, -4.0, new THREE.MeshStandardMaterial({ color: COL.woodDark, roughness: 0.8 }));
  const jar1 = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.9, 14), new THREE.MeshStandardMaterial({ color: 0xf3d7a3, roughness: 0.5 }));
  jar1.position.set(6.2, 3.15, -4.0);
  jar1.castShadow = true;
  scene.add(jar1);
  const jar2 = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.7, 14), new THREE.MeshStandardMaterial({ color: 0xc9dbe0, roughness: 0.4 }));
  jar2.position.set(7.4, 3.05, -3.95);
  jar2.castShadow = true;
  scene.add(jar2);

  // pendant lamp
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 3.2, 8), mat.dark);
  cord.position.set(BOUNDS.sink.x, 7.2, BOUNDS.sink.z);
  scene.add(cord);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(1.05, 0.9, 24, 1, true), new THREE.MeshStandardMaterial({ color: COL.gold, roughness: 0.55, side: THREE.DoubleSide }));
  shade.position.set(BOUNDS.sink.x, 5.5, BOUNDS.sink.z);
  shade.castShadow = true;
  scene.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), new THREE.MeshStandardMaterial({ color: 0xfff3d0, emissive: 0xffd9a0, emissiveIntensity: 2.2 }));
  bulb.position.set(BOUNDS.sink.x, 5.1, BOUNDS.sink.z);
  scene.add(bulb);

  // the lamp's pool of light on the counter, and grounding shadows
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(13, 9),
    new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, opacity: 0.5, depthWrite: false })
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(BOUNDS.sink.x + 0.4, 0.014, BOUNDS.sink.z + 0.4);
  scene.add(pool);

  groundShadow(scene, BOUNDS.tub.x, BOUNDS.tub.z + 0.25, 6.4, 5.0, 0.9);
  groundShadow(scene, BOUNDS.rack.x, BOUNDS.rack.z + 0.2, 6.0, 4.4, 0.85);

  // ---- basin ------------------------------------------------------------
  const sink = BOUNDS.sink;
  // open-ended: a solid cylinder would cap the basin and hide the water
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcfd8db, roughness: 0.28, metalness: 0.85, side: THREE.DoubleSide });
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(sink.r + 0.22, sink.r + 0.26, 0.26, 48, 1, true), rimMat);
  rim.position.set(sink.x, 0.06, sink.z);
  rim.receiveShadow = true;
  rim.castShadow = true;
  scene.add(rim);

  // open-ended basin so you can see the water sitting inside it
  const basin = new THREE.Mesh(
    new THREE.CylinderGeometry(sink.r, sink.r - 0.16, 0.36, 48, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x2f2a22, roughness: 0.92, side: THREE.DoubleSide })
  );
  basin.position.set(sink.x, 0.0, sink.z);
  basin.receiveShadow = true;
  scene.add(basin);

  const floorDisc = new THREE.Mesh(new THREE.CircleGeometry(sink.r - 0.05, 48), new THREE.MeshStandardMaterial({ color: 0x241f19, roughness: 1 }));
  floorDisc.rotation.x = -Math.PI / 2;
  floorDisc.position.set(sink.x, -0.16, sink.z);
  scene.add(floorDisc);

  const water = new THREE.Mesh(new THREE.CircleGeometry(sink.r - 0.1, 48), mat.water.clone());
  water.rotation.x = -Math.PI / 2;
  water.position.set(sink.x, 0.07, sink.z);
  scene.add(water);

  // chrome lip on the rim
  const lip = new THREE.Mesh(new THREE.TorusGeometry(sink.r + 0.02, 0.05, 8, 48), mat.steel);
  lip.rotation.x = -Math.PI / 2;
  lip.position.set(sink.x, 0.16, sink.z);
  scene.add(lip);

  // tap
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.24, 20), mat.steelDim);
  base.position.set(sink.x - 1.1, 0.12, sink.z - 1.1);
  base.castShadow = true;
  scene.add(base);
  const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 1.9, 18), mat.steel);
  riser.position.set(sink.x - 1.1, 1.1, sink.z - 1.1);
  riser.castShadow = true;
  scene.add(riser);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 1.5, 18), mat.steel);
  arm.rotation.z = Math.PI / 2;
  arm.position.set(sink.x - 0.42, 2.0, sink.z - 1.1);
  arm.castShadow = true;
  scene.add(arm);
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.6, 18), mat.steel);
  spout.position.set(sink.x + 0.28, 1.72, sink.z - 1.1);
  spout.castShadow = true;
  scene.add(spout);
  const knob = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.05, 8, 18), mat.steelDim);
  knob.position.set(sink.x - 1.1, 0.5, sink.z - 0.82);
  knob.rotation.y = Math.PI / 2;
  scene.add(knob);

  // ---- tub --------------------------------------------------------------
  const tub = BOUNDS.tub;
  const tray = addBox(scene, tub.w, 0.34, tub.d, tub.x, 0.17, tub.z, mat.tub);
  tray.castShadow = true;
  const trayIn = addBox(scene, tub.w - 0.36, 0.1, tub.d - 0.36, tub.x, 0.34, tub.z, new THREE.MeshStandardMaterial({ color: COL.tubIn, roughness: 0.7 }));
  trayIn.receiveShadow = true;

  // ---- rack -------------------------------------------------------------
  const rack = BOUNDS.rack;
  const frame = new THREE.Group();
  const railMat = new THREE.MeshStandardMaterial({ color: COL.rack, roughness: 0.45, metalness: 0.25 });
  const rail = 0.16;
  addBox(frame, rack.w, rail, rack.d, 0, 0, 0, railMat);
  addBox(frame, rack.w, rail, rack.d, 0, 0.02, 0, railMat);
  for (const [x, z] of [[-rack.w / 2, -rack.d / 2], [rack.w / 2, -rack.d / 2], [-rack.w / 2, rack.d / 2], [rack.w / 2, rack.d / 2]]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 10), railMat);
    post.position.set(x, 0.22, z);
    post.castShadow = true;
    frame.add(post);
  }
  frame.position.set(rack.x, 0.05, rack.z);
  scene.add(frame);

  const pockets = [];
  const pocketGeo = new THREE.CylinderGeometry(0.5, 0.47, 0.07, 24);
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const px = rack.x - 1.4 + col * 1.4;
      const pz = rack.z - 0.6 + row * 1.2;
      const p = new THREE.Mesh(pocketGeo, new THREE.MeshStandardMaterial({ color: 0x77848a, roughness: 0.75, metalness: 0.1 }));
      p.position.set(px, 0.12, pz);
      p.receiveShadow = true;
      scene.add(p);
      pockets.push(p);
    }
  }

  // guide glyph per pocket, recoloured when the rack changes
  const guides = pockets.map(() => {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.31, 0.038, 6, 28),
      new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.4, emissive: 0x000000, emissiveIntensity: 0 })
    );
    ring.rotation.x = -Math.PI / 2;
    scene.add(ring);
    return ring;
  });

  // ---- soap bottle ------------------------------------------------------
  const bottle = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.62, 18), new THREE.MeshStandardMaterial({ color: 0x7fb7c9, roughness: 0.35, metalness: 0.1 }));
  body.position.y = 0.31;
  body.castShadow = true;
  bottle.add(body);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.16, 12), mat.steelDim);
  neck.position.y = 0.7;
  bottle.add(neck);
  const pump = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.1), mat.steelDim);
  pump.position.set(0.12, 0.78, 0);
  bottle.add(pump);
  const bottleHome = { x: 0.95, y: 0, z: 1.75 };
  bottle.position.set(bottleHome.x, bottleHome.y, bottleHome.z);
  scene.add(bottle);

  const pips = [];
  for (let i = 0; i < 3; i++) {
    const pip = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x6ccbe8, emissive: 0x2a7f96, emissiveIntensity: 0.9, roughness: 0.3 })
    );
    pip.position.set(bottleHome.x - 0.22 + i * 0.22, 0.78, bottleHome.z + 0.34);
    scene.add(pip);
    pips.push(pip);
  }

  // ---- drop bubble: the hit area a slot shows while you carry a dish -----
  const bubble = new THREE.Mesh(
    new THREE.TorusGeometry(0.78, 0.05, 6, 36),
    new THREE.MeshBasicMaterial({ color: 0xf2b23c, transparent: true, opacity: 0.85 })
  );
  bubble.rotation.x = -Math.PI / 2;
  bubble.position.set(0, 0.04, 0);
  bubble.visible = false;
  scene.add(bubble);

  // ---- sponge -----------------------------------------------------------
  const sponge = new THREE.Group();
  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.16, 0.34), new THREE.MeshStandardMaterial({ color: 0xf2c94c, roughness: 0.95 }));
  pad.castShadow = true;
  sponge.add(pad);
  const scour = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.32), new THREE.MeshStandardMaterial({ color: 0x6f8f5a, roughness: 1 }));
  scour.position.y = -0.11;
  sponge.add(scour);
  const spongeHome = { x: 0.5, y: 0.12, z: 2.65 };
  sponge.position.set(spongeHome.x, spongeHome.y, spongeHome.z);
  scene.add(sponge);

  // ---- tray props -------------------------------------------------------
  const brush = addBox(scene, 1.1, 0.14, 0.34, -10.4, 0.1, 3.4, new THREE.MeshStandardMaterial({ color: 0x8a6b45, roughness: 0.8 }));
  brush.castShadow = true;
  const towel = addBox(scene, 1.3, 0.08, 0.8, -8.4, 0.06, 4.5, new THREE.MeshStandardMaterial({ color: 0x7d755c, roughness: 0.95 }));
  towel.receiveShadow = true;

  return {
    renderer, scene, camera, water, sink, pockets, guides, tub, rack, frame, bottle, pips, bubble, sponge, bottleHome, spongeHome,
    resize() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    },
  };
}

// ---------------------------------------------------------------------------
// where things sit
// ---------------------------------------------------------------------------

export function tubCell(i) {
  const t = BOUNDS.tub;
  const col = i % 4, row = Math.floor(i / 4);
  return { x: t.x - 1.725 + col * 1.15, z: t.z - 0.55 + row * 1.1, y: 0.42 };
}

export function rackSlot(i) {
  const r = BOUNDS.rack;
  const col = i % 3, row = Math.floor(i / 3);
  return { x: r.x - 1.4 + col * 1.4, z: r.z - 0.6 + row * 1.2, y: 0.22 };
}

export function sinkPoint() {
  return { x: BOUNDS.sink.x, z: BOUNDS.sink.z, y: 0.16 };
}
