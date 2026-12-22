// The Underground scene: a schematic three.js model of the subway below street level.
// Tunnels follow the GTFS route shapes at an assumed depth; stations are generic halls at the
// GTFS station positions; trains are simulated from GTFS trips/day and the replay year's
// service level, slow zones and projects. None of it is survey, schedule or live data.
// Materials and textures: ./look.ts and docs/3d-assets.md.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BloomEffect, EffectComposer, EffectPass, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode } from "postprocessing";
import { N8AOPostPass } from "n8ao";
import { headway, locate, measure, motion, pointAt, positionAt, profile, projector, reverse, simplify, slowRanges, trainsAt } from "@/lib/underground.js";
import type { XY } from "@/lib/map-engine";
import { between, cabFace, carSide, FONT, loadFont, loadKit, nameDecal, ribbon, scaleUV, stationScheme, tactile, trimStrip, wallStrip, worldUV, type Kit, type Quality } from "./look";

export type { Quality } from "./look";
export type UGLine = {
  line: number;
  colour: string;
  path: XY[];
  stops: { key: string; name: string; xy: XY; uses?: number }[];
  trips: number;
  service: number;
  track?: { condition: number }[];
  sections?: { keys: string[] }[];
  event?: string | null;
  // Assumed track depth below street level, metres.
  depth: number;
};
export type UGData = {
  origin: XY;
  home: string;
  lines: UGLine[];
  projects: { id: string; name: string; stage: string; colour: string; path: XY[] }[];
  ontario: { path: XY[]; open: boolean } | null;
  thresholds: { slow: number; severe: number };
};
export type Mode = "walk" | "ride" | "overview";
export type Status = { mode: Mode; line?: number; next?: string; at?: string; towards?: string; terminal?: boolean };
// Riders waiting at a moment: boardings arrive evenly over a ~19 h service day and wait half a
// headway on average. A display estimate from simulated uses, not a count.
export function waiting(uses: number, headwaySeconds: number) {
  return Math.round(Math.max(2, Math.min(140, (uses / 2 / (19 * 3600)) * (headwaySeconds / 2))));
}
export type Underground = {
  setData: (d: UGData) => void;
  setFocus: (xy: XY | null) => void;
  setMode: (m: Mode) => void;
  setRide: (dir: 1 | -1) => void;
  // The station Walk stands at and Ride leaves from.
  setPlace: (line: number, key: string) => void;
  setQuality: (q: Quality) => void;
  move: (key: "forward" | "back" | "left" | "right", on: boolean) => void;
  dispose: () => void;
};

type Measured = ReturnType<typeof measure>;
type Prof = ReturnType<typeof profile>;
type Built = {
  data: UGLine;
  geo: Measured;
  y: number;
  stops: number[];
  names: string[];
  keys: string[];
  fwd: Prof;
  back: Prof;
  gap: number;
  cars: { front: THREE.InstancedMesh; middle: THREE.InstancedMesh; rear: THREE.InstancedMesh };
  lamps: THREE.InstancedMesh;
  lampD: number[];
  signals: { lamps: THREE.InstancedMesh; d: number[]; dir: (1 | -1)[]; red: boolean[] };
  trims: Map<string, THREE.MeshStandardMaterial>;
  stationM: Map<string, THREE.Matrix4>;
  people: { bodies: THREE.InstancedMesh; heads: THREE.InstancedMesh };
};

const BG_IN = 0x0b0d10;
const BG_OUT = 0x07090d;
const TUNNEL_R = 4.2;
const TUNNEL_Y = 2.0;
const TRACK_OFFSET = 1.9;
// Half of the TTC's 1,495 mm track gauge.
const GAUGE = 0.7475;
const PLATFORM = { len: 150, width: 3.4, height: 1.05, offset: 5.4 };
const HALL = { half: 7.1, len: 160, ceiling: 6.2, tiles: 5.3, trim: 0.6 };
const CAR = { w: 3.14, h: 3.65, len: 22.6, gap: 0.4, floor: 0.32 };
const CARS = 6;
const TRAIN_HALF = (CARS * (CAR.len + CAR.gap)) / 2;
const EYE = 1.7;
const MAX_TRAINS = 96;
const SIGNAL_EVERY = 350;
const SLEEPER = { step: 0.75, reach: 600 };
const PROJECT_DEPTH = 24;
const ONTARIO_DEPTH = 28;
const HDR = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
const LAMP = HDR(2.4, 2.15, 1.75);
const LAMP_SLOW = HDR(2.6, 1.1, 0.25);
const LAMP_SEVERE = HDR(2.8, 0.28, 0.22);
const SIGNAL_RED = HDR(3.2, 0.12, 0.08);
const SIGNAL_GREEN = HDR(0.15, 2.8, 0.7);
const CLOTHES = [0x2b3442, 0x4a3b33, 0x1f2a2e, 0x6b2f2f, 0x3e4a2e, 0x2f3d5c, 0x55504a, 0x7a6a55, 0x8a8f96, 0x1c1c1f, 0x5c3d5e, 0x9a7b4f];
const SKIN = [0xf1c9a5, 0xe0ac8a, 0xc68863, 0x8d5a3b, 0x5c3a24, 0xd9b38c];
// Small seeded random numbers so each station keeps the same crowd from year to year.
function rng(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

// Text on a sprite. `fixed` keeps a constant on-screen size (overview labels).
function label(text: string, opts: { colour?: string; bg?: string; height?: number; fixed?: boolean } = {}) {
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  const font = `600 44px ${FONT}`;
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 44;
  c.width = w;
  c.height = 72;
  ctx.font = font;
  ctx.fillStyle = opts.bg ?? "rgba(10,12,18,0.82)";
  ctx.beginPath();
  ctx.roundRect(0, 0, w, 72, 14);
  ctx.fill();
  ctx.fillStyle = opts.colour ?? "#ffffff";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 22, 38);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, sizeAttenuation: !opts.fixed }));
  const h = opts.height ?? 3;
  s.scale.set((h * w) / 72, h, 1);
  s.renderOrder = 10;
  return s;
}

// A hanging direction board: a line roundel and "Towards …". Generic design.
function directionBoard(line: number, colour: string, towards: string) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 144;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#111418";
  ctx.fillRect(0, 0, 1024, 144);
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(72, 72, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#111418";
  ctx.font = `700 56px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(line), 72, 76);
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "left";
  ctx.font = `600 58px ${FONT}`;
  ctx.fillText(`Towards ${towards}`, 140, 76, 860);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// A tube geometry through points (scene coordinates), `perMetre` segments along.
function tubeGeo(points: THREE.Vector3[], radius: number, radial: number, perMetre = 1 / 12) {
  const curve = new THREE.CatmullRomCurve3(points, false, "centripetal");
  const segs = Math.min(8000, Math.max(8, Math.round(curve.getLength() * perMetre)));
  return new THREE.TubeGeometry(curve, segs, radius, radial, false);
}
const tube = (points: THREE.Vector3[], radius: number, radial: number, material: THREE.Material) => new THREE.Mesh(tubeGeo(points, radius, radial), material);

// Points along a measured line from d0 to d1, every `step` metres, at height y and lateral offset.
function along(geo: Measured, d0: number, d1: number, y: number, step = 30, side = 0) {
  const out: THREE.Vector3[] = [];
  const n = Math.max(1, Math.ceil(Math.abs(d1 - d0) / step));
  for (let i = 0; i <= n; i++) {
    const p = pointAt(geo, d0 + ((d1 - d0) * i) / n);
    out.push(v3(p.x - Math.sin(p.heading) * side, y, p.z + Math.cos(p.heading) * side));
  }
  return out;
}

function merged(parts: THREE.BufferGeometry[], material: THREE.Material | THREE.Material[]) {
  const geo = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  return new THREE.Mesh(geo, material);
}

function disposeTree(o: THREE.Object3D) {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    m.geometry?.dispose();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of mats) {
      for (const key of ["map", "emissiveMap"] as const) {
        const t = (mat as THREE.MeshStandardMaterial)[key];
        // Shared photo textures stay; drawn canvases go.
        if (t && (t as THREE.CanvasTexture).isCanvasTexture) t.dispose();
      }
      mat.dispose();
    }
  });
}

export async function createUnderground(host: HTMLElement, opts: { onStatus: (s: Status) => void; reduced: boolean; quality: Quality }): Promise<Underground> {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setSize(host.clientWidth, host.clientHeight);
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute("aria-label", "Schematic underground subway scene");
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG_IN);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  scene.environmentIntensity = 0.45;
  const camera = new THREE.PerspectiveCamera(68, host.clientWidth / Math.max(1, host.clientHeight), 0.15, 1400);
  scene.add(camera);
  scene.add(new THREE.HemisphereLight(0xdfe7ff, 0x202328, 0.75));
  const lamp = new THREE.PointLight(0xfff1d6, 24, 90, 1.3);
  camera.add(lamp);
  // Ride: the driver's cab around the camera, with a next-station display on the desk.
  const cab = new THREE.Group();
  const cabMat = new THREE.MeshStandardMaterial({ color: 0x23272d, roughness: 0.6, metalness: 0.3 });
  const display = document.createElement("canvas");
  display.width = 512;
  display.height = 96;
  const displayTex = new THREE.CanvasTexture(display);
  displayTex.colorSpace = THREE.SRGBColorSpace;
  const drawDisplay = (text: string) => {
    const ctx = display.getContext("2d")!;
    ctx.fillStyle = "#0b0d0f";
    ctx.fillRect(0, 0, 512, 96);
    ctx.fillStyle = "#ffb547";
    ctx.font = `600 40px ${FONT}`;
    ctx.textBaseline = "middle";
    ctx.fillText(text, 18, 50, 476);
    displayTex.needsUpdate = true;
  };
  for (const [w, h, d, x, y, z] of [
    [2.2, 0.5, 0.7, 0, -0.66, -1.0],
    [0.09, 1.8, 0.09, -0.98, 0, -1.15],
    [0.09, 1.8, 0.09, 0.98, 0, -1.15],
    [2.2, 0.16, 0.12, 0, 0.66, -1.15],
  ] as const)
    cab.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), cabMat).translateX(x).translateY(y).translateZ(z));
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.075), new THREE.MeshBasicMaterial({ map: displayTex, color: HDR(1.4, 1.4, 1.4) }));
  // Raised so the replay timeline over the bottom of the view never hides it.
  panel.position.set(0.08, -0.36, -0.95);
  panel.rotation.x = -0.45;
  cab.add(panel);
  cab.visible = false;
  camera.add(cab);

  // Street level overhead: a faint grid and plane, seen in the overview.
  const ground = new THREE.Group();
  const grid = new THREE.GridHelper(80000, 400, 0x4f8dff, 0x2a3240);
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = 0.22;
  ground.add(grid);
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(80000, 80000),
    new THREE.MeshBasicMaterial({ color: 0x9fb3c8, transparent: true, opacity: 0.04, side: THREE.DoubleSide, depthWrite: false }),
  );
  plane.rotation.x = -Math.PI / 2;
  ground.add(plane);
  scene.add(ground);

  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = true;
  orbit.minDistance = 30;
  orbit.maxDistance = 70000;
  orbit.enabled = false;

  // ---------- assets and shared materials ----------
  const [kit] = await Promise.all([loadKit(renderer), loadFont()]);
  let quality: Quality = opts.quality;
  const normals: [THREE.MeshStandardMaterial, THREE.Texture][] = [];
  const std = (o: THREE.MeshStandardMaterialParameters, set?: keyof Kit) => {
    const maps = set && kit ? kit[set] : null;
    const m = new THREE.MeshStandardMaterial({ ...o, ...(maps ? { map: maps.map, roughnessMap: maps.roughnessMap, normalMap: quality === "high" ? maps.normalMap : null } : {}) });
    if (maps) normals.push([m, maps.normalMap]);
    return m;
  };
  const mats = {
    tunnel: std({ color: 0x8a8f96, roughness: 1, side: THREE.DoubleSide, transparent: true }, "tunnel"),
    ballast: std({ color: 0x9c9c9c, roughness: 1, side: THREE.DoubleSide }, "ballast"),
    concrete: std({ color: 0x8d9095, roughness: 1 }, "tunnel"),
    floor: std({ color: 0xc8cbd0, roughness: 0.85 }, "floor"),
    column: std({ color: 0xdad5c6, roughness: 0.4 }, "wall"),
    sleeper: std({ color: 0x6f6b65, roughness: 0.95 }, "tunnel"),
    rail: new THREE.MeshStandardMaterial({ color: 0xc6cbd1, metalness: 0.95, roughness: 0.26, side: THREE.DoubleSide }),
    thirdRail: new THREE.MeshStandardMaterial({ color: 0x5a4f43, roughness: 0.8, side: THREE.DoubleSide }),
    ceiling: new THREE.MeshStandardMaterial({ color: 0x2a2e35, roughness: 0.95 }),
    tactile: new THREE.MeshStandardMaterial({ map: tactile(), roughness: 0.7 }),
    bench: new THREE.MeshStandardMaterial({ color: 0x7b5a3a, roughness: 0.55 }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    cable: new THREE.MeshStandardMaterial({ color: 0x1b1e22, roughness: 0.55 }),
    signalHead: new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.6 }),
    roof: new THREE.MeshStandardMaterial({ color: 0x9aa0a7, metalness: 0.6, roughness: 0.42 }),
    under: new THREE.MeshStandardMaterial({ color: 0x1b1e22, roughness: 0.9 }),
    gangway: new THREE.MeshStandardMaterial({ color: 0x24282d, roughness: 0.8 }),
  };
  const sharedMats = new Set<THREE.Material>(Object.values(mats));
  const people = {
    body: new THREE.MeshStandardMaterial({ roughness: 0.85 }),
    head: new THREE.MeshStandardMaterial({ roughness: 0.7 }),
  };
  sharedMats.add(people.body).add(people.head);
  const tileGeo = {
    column: worldUV(new THREE.BoxGeometry(0.5, HALL.ceiling + 0.6, 0.5), 1.2),
    bench: mergeGeometries([
      new THREE.BoxGeometry(0.48, 0.06, 2.2).translate(0, 0.2, 0),
      new THREE.BoxGeometry(0.06, 0.42, 2.2).translate(0.21, 0.44, 0),
      new THREE.BoxGeometry(0.42, 0.42, 0.08).translate(0, -0.02, -0.9),
      new THREE.BoxGeometry(0.42, 0.42, 0.08).translate(0, -0.02, 0.9),
    ])!,
    light: new THREE.BoxGeometry(0.28, 0.06, PLATFORM.len - 8),
    sleeper: worldUV(new THREE.BoxGeometry(2.6, 0.16, 0.26), 1),
    lamp: new THREE.BoxGeometry(0.22, 0.28, 1.2),
    signalHead: new THREE.BoxGeometry(0.34, 0.85, 0.24),
    signalLamp: new THREE.SphereGeometry(0.09, 10, 8),
    car: new RoundedBoxGeometry(CAR.w, CAR.h, CAR.len, 2, 0.22),
    shell: new THREE.BoxGeometry(HALL.half * 2, HALL.ceiling + 0.5, HALL.len),
    body: new THREE.CapsuleGeometry(0.2, 0.92, 4, 10).translate(0, 0.66, 0),
    head: new THREE.SphereGeometry(0.115, 12, 10).translate(0, 1.47, 0),
    board: new THREE.PlaneGeometry(4.4, 0.62),
    // A flight of 30 steps rising 5.15 m over 9 m towards +z, 2.2 m wide.
    stair: worldUV(
      mergeGeometries(Array.from({ length: 30 }, (_, i) => new THREE.BoxGeometry(2.2, 0.172 * (i + 1), 0.3).translate(0, (0.172 * (i + 1)) / 2, i * 0.3))),
      1.6,
    ),
  };

  // ---------- post-processing (High quality only, built on first use) ----------
  let composer: EffectComposer | null = null;
  let ao: InstanceType<typeof N8AOPostPass> | null = null;
  function ensureComposer() {
    if (composer) return composer;
    composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType });
    composer.addPass(new RenderPass(scene, camera));
    ao = new N8AOPostPass(scene, camera, host.clientWidth, host.clientHeight);
    Object.assign(ao.configuration, { aoRadius: 1.4, distanceFalloff: 0.6, intensity: 2.4, halfRes: true, gammaCorrection: false });
    composer.addPass(ao);
    const bloom = new BloomEffect({ intensity: 0.9, luminanceThreshold: 0.92, luminanceSmoothing: 0.15, mipmapBlur: true, radius: 0.55 });
    composer.addPass(new EffectPass(camera, bloom, new ToneMappingEffect({ mode: ToneMappingMode.AGX })));
    composer.addPass(new EffectPass(camera, new SMAAEffect()));
    composer.setSize(host.clientWidth, host.clientHeight);
    return composer;
  }
  function applyQuality(q: Quality) {
    quality = q;
    const high = q === "high";
    renderer.setPixelRatio(high ? Math.min(devicePixelRatio, 1.75) : 1);
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.toneMapping = high ? THREE.NoToneMapping : THREE.AgXToneMapping;
    renderer.toneMappingExposure = 1.1;
    for (const [m, n] of normals) {
      m.normalMap = high ? n : null;
      m.needsUpdate = true;
    }
    if (high) ensureComposer().setSize(host.clientWidth, host.clientHeight);
    if (ao) ao.enabled = high && mode !== "overview";
  }

  let inner = new THREE.Group(); // detail seen walking and riding
  let outer = new THREE.Group(); // simplified shapes for the overview
  let staticGroup = new THREE.Group();
  let dynamicGroup = new THREE.Group();
  let dynamicOuter = new THREE.Group();
  scene.add(staticGroup, dynamicGroup);
  let staticKey = "";
  let built: Built[] = [];
  let to = projector([0, 0]);
  let data: UGData | null = null;

  // Sleepers are laid only near the camera, from a fixed pool.
  const sleeperCount = Math.ceil((2 * SLEEPER.reach) / SLEEPER.step) * 2;
  const sleepers = new THREE.InstancedMesh(tileGeo.sleeper, mats.sleeper, sleeperCount);
  sleepers.count = 0;
  sleepers.frustumCulled = false;
  let laidAt: { x: number; z: number } | null = null;

  const focus = new THREE.Group();
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(6, 6, 90, 24, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x4f8dff, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }),
  );
  beam.position.y = -10;
  focus.add(beam);
  focus.visible = false;
  scene.add(focus);

  let mode: Mode = "walk";
  const walk = { pos: v3(0, -15 + EYE, 0), yaw: 0, pitch: 0, keys: new Set<string>() };
  // −1 runs against the GTFS path order (Finch → Vaughan), so from Union towards Finch via King.
  const ride = { line: 0, dir: -1 as 1 | -1, elapsed: 0 };
  let lastStatus = "";
  const status = (s: Status) => {
    const key = JSON.stringify(s);
    if (key === lastStatus) return;
    lastStatus = key;
    opts.onStatus(s);
  };

  const dummy = new THREE.Object3D();
  const place = (m: THREE.InstancedMesh, i: number, parent: THREE.Matrix4, x: number, y: number, z: number, ry = 0) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, ry, 0);
    dummy.updateMatrix();
    m.setMatrixAt(i, dummy.matrix.premultiply(parent));
  };

  // ---------- stations ----------
  function buildStation(b: { geo: Measured; y: number; data: UGLine }, key: string, name: string, at: number, trims: Map<string, THREE.MeshStandardMaterial>) {
    const p = pointAt(b.geo, at);
    const g = new THREE.Group();
    g.position.set(p.x, b.y, p.z);
    // Local +z runs along the track, local +x is the left side of travel.
    g.rotation.y = Math.PI / 2 - p.heading;
    const scheme = stationScheme(key);
    const L = HALL.len;
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, scale = 1.2) => worldUV(new THREE.BoxGeometry(w, h, d).translate(x, y, z), scale);

    // Glazed tile walls behind the platforms, tinted per station.
    const wallH = HALL.tiles - PLATFORM.height;
    const wallMat = std({ color: scheme.tile, roughness: 0.32, metalness: 0 }, "wall");
    g.add(merged([-1, 1].map((sx) => box(0.1, wallH, L, sx * (HALL.half + 0.05), PLATFORM.height + wallH / 2, 0, 1.2)), wallMat));

    // Trim strip near the ceiling with the name repeated, and the ceiling above.
    const trimTex = trimStrip(name, scheme.trim, scheme.tile);
    trimTex.repeat.x = L / 9.6;
    const trimMat = new THREE.MeshStandardMaterial({ map: trimTex, roughness: 0.5, emissive: 0x000000 });
    trims.set(key, trimMat);
    const trimParts = [-1, 1].map((sx) => {
      const q = new THREE.PlaneGeometry(L, HALL.trim);
      q.rotateY(sx > 0 ? -Math.PI / 2 : Math.PI / 2);
      return q.translate(sx * (HALL.half - 0.01), HALL.tiles + HALL.trim / 2, 0);
    });
    g.add(merged(trimParts, trimMat));
    g.add(
      merged(
        [
          box(HALL.half * 2, 0.1, L, 0, HALL.ceiling + 0.05, 0, 2),
          ...[-1, 1].map((sx) => box(0.1, HALL.ceiling - HALL.tiles - HALL.trim + 0.05, L, sx * (HALL.half + 0.05), (HALL.ceiling + HALL.tiles + HALL.trim) / 2, 0, 2)),
        ],
        mats.ceiling,
      ),
    );

    // The name painted across the tiles, three times per wall, in the trim colour.
    const decal = nameDecal(name, scheme.trim);
    const decalMat = new THREE.MeshStandardMaterial({ map: decal.texture, transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false });
    const dh = 1.25;
    const decals: THREE.BufferGeometry[] = [];
    for (const sx of [-1, 1])
      for (const z of [-60, -36, -12, 12, 36, 60]) {
        const q = new THREE.PlaneGeometry(Math.min(14, dh * decal.aspect), dh);
        q.rotateY(sx > 0 ? -Math.PI / 2 : Math.PI / 2);
        decals.push(q.translate(sx * (HALL.half - 0.02), 3.2, z));
      }
    g.add(merged(decals, decalMat));

    // Granite platforms with a tactile strip at the edge.
    g.add(merged([-1, 1].map((sx) => box(PLATFORM.width, PLATFORM.height, PLATFORM.len, sx * PLATFORM.offset, PLATFORM.height / 2, 0, 2.2)), mats.floor));
    const edgeX = PLATFORM.offset - PLATFORM.width / 2 + 0.45;
    g.add(merged([-1, 1].map((sx) => box(0.6, 0.012, PLATFORM.len, sx * edgeX, PLATFORM.height + 0.006, 0, 0.6)), mats.tactile));

    // Concrete track bed and end walls; the tunnel mouths stay open.
    const endW = HALL.half - TUNNEL_R;
    g.add(
      merged(
        [
          box((PLATFORM.offset - PLATFORM.width / 2) * 2, 0.3, L, 0, -0.14, 0, 3),
          ...[-1, 1].flatMap((sz) => [-1, 1].map((sx) => box(endW, HALL.ceiling + 0.6, 0.3, sx * (TUNNEL_R + endW / 2), (HALL.ceiling - 0.6) / 2, (sz * L) / 2, 3))),
        ],
        mats.concrete,
      ),
    );
    return g;
  }

  // ---------- building ----------
  function buildStatic(d: UGData) {
    disposeTree(staticGroup);
    scene.remove(staticGroup);
    staticGroup = new THREE.Group();
    inner = new THREE.Group();
    outer = new THREE.Group();
    staticGroup.add(inner, outer);
    inner.add(sleepers);
    scene.add(staticGroup);
    to = projector(d.origin);
    built = [];
    laidAt = null;
    const shafts: number[] = [];
    const overviewNames = new Map<string, number>();
    for (const l of d.lines) for (const s of l.stops) overviewNames.set(s.key, (overviewNames.get(s.key) ?? 0) + 1);

    for (const l of d.lines) {
      const y = -l.depth;
      const colour = new THREE.Color(l.colour);
      const geo = measure(simplify(l.path.map(to), 20));
      const located = l.stops.map((s) => ({ s, d: locate(geo, to(s.xy)).d })).sort((a, b) => a.d - b.d);
      const stops = located.map((x) => x.d);
      const names = located.map((x) => x.s.name);
      const keys = located.map((x) => x.s.key);
      const gaps = between(stops, geo.length, HALL.len / 2);
      const whole: [number, number][] = [[0, geo.length]];

      // Tunnel lining, ballast, running rails, third rail and cable runs.
      const lining = gaps.filter(([a, b]) => b - a > 5).map(([a, b]) => scaleUV(tubeGeo(along(geo, a, b, y + TUNNEL_Y, 8), TUNNEL_R, 20, 1 / 4), (b - a) / 3, (2 * Math.PI * TUNNEL_R) / 3));
      if (lining.length) staticGroup.add(merged(lining, mats.tunnel));
      inner.add(new THREE.Mesh(ribbon(geo, gaps, y - 0.05, -3.7, 3.7, 6, 2), mats.ballast));
      // Rail heads with sides, standing 15 cm on the sleepers.
      const rails = [-1, 1].flatMap((t) =>
        [-1, 1].flatMap((g) => {
          const c = t * TRACK_OFFSET + g * GAUGE;
          return [ribbon(geo, whole, y + 0.16, c - 0.036, c + 0.036, 5, 1), wallStrip(geo, whole, c - 0.036, y + 0.01, y + 0.16, 5), wallStrip(geo, whole, c + 0.036, y + 0.01, y + 0.16, 5)];
        }),
      );
      inner.add(merged(rails, mats.rail));
      inner.add(merged([-1, 1].map((t) => ribbon(geo, gaps, y + 0.3, t * (TRACK_OFFSET + 1.05), t * (TRACK_OFFSET + 1.25), 6, 1)), mats.thirdRail));
      const cables = gaps.filter(([a, b]) => b - a > 5).flatMap(([a, b]) => [-1, 1].map((sx) => tubeGeo(along(geo, a, b, y + TUNNEL_Y + 0.9, 10, sx * 3.9), 0.07, 4, 1 / 10)));
      if (cables.length) inner.add(merged(cables, mats.cable));

      // Wall lamps every 25 m, alternating sides; tinted later in slow zones.
      const lampD: number[] = [];
      const lampSide: number[] = [];
      for (const [a, b] of gaps)
        for (let dd = a + 12; dd < b - 6; dd += 25) {
          lampD.push(dd);
          lampSide.push(lampD.length % 2 ? 1 : -1);
        }
      const lamps = new THREE.InstancedMesh(tileGeo.lamp, mats.lamp, Math.max(1, lampD.length));
      lamps.count = lampD.length;
      const id = new THREE.Matrix4();
      lampD.forEach((dd, i) => {
        const p = pointAt(geo, dd);
        const off = lampSide[i] * 3.78;
        place(lamps, i, id, p.x - Math.sin(p.heading) * off, y + TUNNEL_Y + 1.4, p.z + Math.cos(p.heading) * off, Math.PI / 2 - p.heading);
        lamps.setColorAt(i, LAMP);
      });
      inner.add(lamps);

      // Signals on the right of each direction: every 350 m and just past each platform.
      const sigD: number[] = [];
      const sigDir: (1 | -1)[] = [];
      for (const dir of [1, -1] as const) {
        for (const [a, b] of gaps) for (let dd = a + 60; dd < b - 60; dd += SIGNAL_EVERY) (sigD.push(dd), sigDir.push(dir));
        for (const s of stops) {
          const dd = s + dir * (HALL.len / 2 + 6);
          if (dd > 0 && dd < geo.length) (sigD.push(dd), sigDir.push(dir));
        }
      }
      const heads = new THREE.InstancedMesh(tileGeo.signalHead, mats.signalHead, Math.max(1, sigD.length));
      const sigLamps = new THREE.InstancedMesh(tileGeo.signalLamp, mats.lamp, Math.max(1, sigD.length));
      heads.count = sigLamps.count = sigD.length;
      sigD.forEach((dd, i) => {
        const p = pointAt(geo, dd);
        const side = sigDir[i] * (TRACK_OFFSET + 1.5);
        const x = p.x - Math.sin(p.heading) * side,
          z = p.z + Math.cos(p.heading) * side;
        place(heads, i, id, x, y + 2.2, z, Math.PI / 2 - p.heading);
        // The lamp faces trains approaching from behind the signal.
        const back = -sigDir[i] * 0.14;
        place(sigLamps, i, id, x + Math.cos(p.heading) * back, y + 2.45, z + Math.sin(p.heading) * back);
        sigLamps.setColorAt(i, SIGNAL_GREEN);
      });
      inner.add(heads, sigLamps);

      // Stations, then their instanced columns, benches and ceiling lights.
      const trims = new Map<string, THREE.MeshStandardMaterial>();
      const stationM = new Map<string, THREE.Matrix4>();
      // Platform on the right of travel (local −x) serves trains towards the last stop.
      const boardTo = (towards: string) =>
        new THREE.InstancedMesh(tileGeo.board, new THREE.MeshBasicMaterial({ map: directionBoard(l.line, l.colour, towards), color: HDR(1.15, 1.15, 1.15) }), located.length * 4);
      const boards = { up: boardTo(names[names.length - 1]), down: boardTo(names[0]) };
      const stairs = new THREE.InstancedMesh(tileGeo.stair, mats.floor, located.length * 2);
      const cap = located.length * 140;
      const bodies = new THREE.InstancedMesh(tileGeo.body, people.body, cap);
      const crowdHeads = new THREE.InstancedMesh(tileGeo.head, people.head, cap);
      bodies.count = crowdHeads.count = 0;
      let nup = 0,
        ndown = 0,
        ns = 0;
      const columns = new THREE.InstancedMesh(tileGeo.column, mats.column, located.length * 15);
      const benches = new THREE.InstancedMesh(tileGeo.bench, mats.bench, located.length * 8);
      const lights = new THREE.InstancedMesh(tileGeo.light, mats.lamp, located.length * 2);
      const shells = new THREE.InstancedMesh(
        tileGeo.shell,
        new THREE.MeshStandardMaterial({ color: colour, emissive: colour, emissiveIntensity: 0.3, transparent: true, opacity: 0.16, depthWrite: false }),
        located.length,
      );
      let nc = 0,
        nb = 0,
        nl = 0;
      located.forEach(({ s, d: at }, i) => {
        const st = buildStation({ geo, y, data: l }, s.key, s.name, at, trims);
        inner.add(st);
        st.updateMatrix();
        const m = st.matrix;
        stationM.set(s.key, m.clone());
        // Direction boards over each platform, readable from both ends; stairs up at one end.
        for (const z of [-34, 34])
          for (const flip of [0, Math.PI]) {
            place(boards.up, nup++, m, -PLATFORM.offset, HALL.ceiling - 0.95, z + (flip ? -0.02 : 0.02), flip);
            place(boards.down, ndown++, m, PLATFORM.offset, HALL.ceiling - 0.95, z + (flip ? -0.02 : 0.02), flip);
          }
        for (const sx of [-1, 1]) place(stairs, ns++, m, sx * (HALL.half - 1.35), PLATFORM.height, 50);
        for (let z = -63; z <= 63; z += 9) place(columns, nc++, m, 0, (HALL.ceiling - 0.6) / 2, z);
        for (const sx of [-1, 1]) {
          // Backrest against the wall on either side.
          for (const z of [-45, -15, 15, 45]) place(benches, nb++, m, sx * (HALL.half - 0.5), PLATFORM.height + 0.23, z, sx > 0 ? 0 : Math.PI);
          place(lights, nl, m, sx * PLATFORM.offset, HALL.ceiling - 0.05, 0);
          lights.setColorAt(nl++, LAMP);
        }
        place(shells, i, m, 0, (HALL.ceiling + 0.5) / 2 - 0.5, 0);
        const p = pointAt(geo, at);
        shafts.push(p.x, y + HALL.ceiling + 0.5, p.z, p.x, 0, p.z);
        // Overview labels: terminals and interchanges at a constant screen size.
        const ends = s.key === keys[0] || s.key === keys[keys.length - 1];
        if (s.key !== d.home && (ends || (overviewNames.get(s.key) ?? 0) > 1)) {
          const tag = label(s.name, { colour: l.colour, height: 0.032, fixed: true });
          tag.position.set(p.x, 30, p.z);
          outer.add(tag);
        }
      });
      inner.add(columns, benches, lights, boards.up, boards.down, stairs, bodies, crowdHeads);
      outer.add(shells);
      // A line-colour core so each line reads from above.
      outer.add(tube(along(geo, 0, geo.length, y + TUNNEL_Y, 25), 1.1, 6, new THREE.MeshBasicMaterial({ color: colour })));

      // Six-car trains: cab cars at each end, four middle cars.
      const side = carSide(l.colour);
      const sideMat = new THREE.MeshStandardMaterial({ map: side.map, emissiveMap: side.glow, emissive: 0xffffff, emissiveIntensity: 1.6, metalness: 0.45, roughness: 0.35 });
      const cab = (front: boolean) => {
        const c = cabFace(l.colour, front);
        return new THREE.MeshStandardMaterial({ map: c.map, emissiveMap: c.glow, emissive: 0xffffff, emissiveIntensity: 2.2, metalness: 0.4, roughness: 0.35 });
      };
      const car = (end: THREE.Material | null, count: number) => {
        const m = new THREE.InstancedMesh(tileGeo.car, [sideMat, sideMat, mats.roof, mats.under, end ?? mats.gangway, mats.gangway], count);
        m.count = 0;
        m.frustumCulled = false;
        staticGroup.add(m);
        return m;
      };
      const cars = { front: car(cab(true), MAX_TRAINS), middle: car(null, MAX_TRAINS * (CARS - 2)), rear: car(cab(false), MAX_TRAINS) };
      built.push({
        data: l,
        geo,
        y,
        stops,
        names,
        keys,
        fwd: profile(stops),
        back: profile(stops),
        gap: 300,
        cars,
        lamps,
        lampD,
        signals: { lamps: sigLamps, d: sigD, dir: sigDir, red: sigD.map(() => false) },
        trims,
        stationM,
        people: { bodies, heads: crowdHeads },
      });
    }
    const shaftGeo = new THREE.BufferGeometry();
    shaftGeo.setAttribute("position", new THREE.Float32BufferAttribute(shafts, 3));
    outer.add(new THREE.LineSegments(shaftGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18 })));
    const home = label("Street level · Union Station", { colour: "#ffffff", bg: "rgba(79,141,255,0.85)", height: 0.034, fixed: true });
    home.position.set(0, 12, 0);
    outer.add(home);
    showFor(mode);
  }

  // Per-year state: train frequency and speed, slow-zone lamps and sleeves, disruptions, projects.
  function buildDynamic(d: UGData) {
    disposeTree(dynamicGroup);
    scene.remove(dynamicGroup);
    dynamicGroup = new THREE.Group();
    dynamicOuter = new THREE.Group();
    dynamicGroup.add(dynamicOuter);
    scene.add(dynamicGroup);
    for (const b of built) {
      const l = d.lines.find((x) => x.line === b.data.line) ?? b.data;
      b.data = l;
      const stopMap = new Map(b.keys.map((k, i) => [k, b.stops[i]]));
      const ranges = slowRanges(stopMap, l.sections, l.track, d.thresholds);
      b.fwd = profile(b.stops, ranges, motion);
      const rev = reverse(b.stops, ranges, b.geo.length);
      b.back = profile(rev.stops, rev.ranges, motion);
      b.gap = headway(l.trips, l.service);
      // Inside: tunnel lamps in slow sections burn orange, severe ones red.
      b.lampD.forEach((dd, i) => {
        const r = ranges.find((x) => dd >= x.from && dd <= x.to);
        b.lamps.setColorAt(i, !r ? LAMP : r.level === "severe" ? LAMP_SEVERE : LAMP_SLOW);
      });
      if (b.lamps.instanceColor) b.lamps.instanceColor.needsUpdate = true;
      layPeople(b);
      // Overview: a sleeve around each slow section.
      for (const r of ranges) {
        const colour = r.level === "severe" ? 0xe5484d : 0xf97316;
        const sleeve = new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
        dynamicOuter.add(tube(along(b.geo, r.from, r.to, b.y + TUNNEL_Y, 25), TUNNEL_R + 0.4, 14, sleeve));
      }
    }
    for (const p of d.projects) {
      if (p.path.length < 2) continue;
      const pts = p.path.map((xy) => {
        const [x, z] = to(xy);
        return v3(x, -PROJECT_DEPTH + TUNNEL_Y, z);
      });
      const open = p.stage === "opened";
      const mat = open
        ? new THREE.MeshStandardMaterial({ color: p.colour, emissive: p.colour, emissiveIntensity: 0.3, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false })
        : new THREE.MeshBasicMaterial({ color: p.colour, wireframe: true, transparent: true, opacity: 0.45 });
      dynamicGroup.add(tube(pts, TUNNEL_R, 10, mat));
      const mid = pts[Math.floor(pts.length / 2)];
      const tag = label(`${p.name} · ${p.stage} · conceptual`, { colour: p.colour, height: 0.028, fixed: true });
      tag.position.set(mid.x, 24, mid.z);
      dynamicOuter.add(tag);
    }
    if (d.ontario && d.ontario.path.length > 1) {
      const pts = d.ontario.path.map((xy) => {
        const [x, z] = to(xy);
        return v3(x, -ONTARIO_DEPTH + TUNNEL_Y, z);
      });
      const mat = d.ontario.open
        ? new THREE.MeshStandardMaterial({ color: 0x22b8e6, emissive: 0x22b8e6, emissiveIntensity: 0.3, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false })
        : new THREE.MeshBasicMaterial({ color: 0x22b8e6, wireframe: true, transparent: true, opacity: 0.4 });
      dynamicGroup.add(tube(pts, TUNNEL_R, 10, mat));
      const tag = label(`Ontario Line · ${d.ontario.open ? "open in this run" : "under construction"} · approximate`, { colour: "#22b8e6", height: 0.028, fixed: true });
      const mid = pts[Math.floor(pts.length / 2)];
      tag.position.set(mid.x, 24, mid.z);
      dynamicOuter.add(tag);
    }
    showFor(mode);
  }

  // People waiting on both platforms, scaled by the station's simulated uses this year.
  function layPeople(b: Built) {
    const { bodies, heads } = b.people;
    let n = 0;
    const colour = new THREE.Color();
    for (const stop of b.data.stops) {
      const m = b.stationM.get(stop.key);
      if (!m) continue;
      const count = waiting(stop.uses ?? 0, b.gap);
      const r = rng(stop.key);
      for (let i = 0; i < count && n < bodies.instanceMatrix.count; i++) {
        const side = r() < 0.5 ? -1 : 1;
        const x = side * (PLATFORM.offset - PLATFORM.width / 2 + 1.0 + r() * (PLATFORM.width - 1.4));
        let z = -66 + r() * 132;
        // Keep the spot where Walk starts (platform centre) clear.
        if (Math.abs(z) < 4) z += z < 0 ? -4 : 4;
        // Most face the track; a few turn along the platform.
        const ry = (side > 0 ? -Math.PI / 2 : Math.PI / 2) + (r() - 0.5) * (r() < 0.25 ? 3 : 0.8);
        const s = 0.9 + r() * 0.18;
        dummy.position.set(x, PLATFORM.height, z);
        dummy.rotation.set(0, ry, 0);
        dummy.scale.set(1, s, 1);
        dummy.updateMatrix();
        const mm = dummy.matrix.premultiply(m);
        bodies.setMatrixAt(n, mm);
        heads.setMatrixAt(n, mm);
        bodies.setColorAt(n, colour.setHex(CLOTHES[Math.floor(r() * CLOTHES.length)]));
        heads.setColorAt(n, colour.setHex(SKIN[Math.floor(r() * SKIN.length)]));
        n++;
      }
    }
    dummy.scale.set(1, 1, 1);
    bodies.count = heads.count = n;
    for (const mesh of [bodies, heads]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  function showFor(m: Mode) {
    const over = m === "overview";
    inner.visible = !over;
    outer.visible = over;
    dynamicOuter.visible = over;
  }

  // ---------- cameras ----------
  let where = { line: 1, key: "" };
  const lineOf = (n: number) => built.find((b) => b.data.line === n) ?? built[0];
  const here = () => lineOf(where.line);
  const homeIndex = (b: Built) => {
    const i = b.keys.indexOf(where.key || data?.home || "");
    return i >= 0 ? i : Math.floor(b.keys.length / 2);
  };

  function startWalk() {
    const b = here();
    if (!b) return;
    const p = pointAt(b.geo, b.stops[homeIndex(b)]);
    // Near the platform edge, turned across the tracks towards the far wall and its name.
    const edge = PLATFORM.offset - PLATFORM.width / 2 + 1.5;
    walk.pos.set(p.x - Math.sin(p.heading) * edge, b.y + PLATFORM.height + EYE, p.z + Math.cos(p.heading) * edge);
    walk.yaw = p.heading - 0.75;
    walk.pitch = -0.06;
  }
  function startRide(dir: 1 | -1) {
    const b = here();
    if (!b) return;
    ride.line = b.data.line;
    ride.dir = dir;
    const i = homeIndex(b);
    const prof = dir === 1 ? b.fwd : b.back;
    const stopIndex = dir === 1 ? i : b.stops.length - 1 - i;
    const dwell = prof.legs.find((l) => l.stop === stopIndex);
    ride.elapsed = dwell ? dwell.t0 : 0;
  }
  function startOverview() {
    const b = lineOf(1);
    orbit.target.set(0, b ? b.y : -15, 0);
    camera.position.set(-380, 420, 620);
    orbit.update();
  }

  function setMode(m: Mode) {
    mode = m;
    const over = m === "overview";
    orbit.enabled = over;
    // Inside, the lining is solid concrete; from above it is glass so the network shows.
    mats.tunnel.opacity = over ? 0.14 : 1;
    mats.tunnel.depthWrite = !over;
    mats.tunnel.needsUpdate = true;
    scene.background = new THREE.Color(over ? BG_OUT : BG_IN);
    scene.fog = over ? null : new THREE.Fog(BG_IN, 40, 1000);
    camera.far = over ? 150000 : 1400;
    camera.updateProjectionMatrix();
    lamp.intensity = over ? 0 : 24;
    cab.visible = m === "ride";
    if (ao) ao.enabled = quality === "high" && !over;
    if (m === "walk") startWalk();
    if (m === "ride") startRide(ride.dir);
    if (over) startOverview();
    showFor(m);
    focus.visible = over && focus.userData.on;
    laidAt = null;
    if (m === "walk") renderer.domElement.focus({ preventScroll: true });
  }

  // Walking stays on a station's side platforms: never onto the tracks, where trains run.
  const inside = PLATFORM.offset - PLATFORM.width / 2 + 0.35;
  const outside = HALL.half - 0.35;
  function canStand(x: number, z: number) {
    for (const b of built) {
      const hit = locate(b.geo, [x, z]);
      const onPlatform = b.stops.some((s) => Math.abs(s - hit.d) <= PLATFORM.len / 2 - 1);
      if (onPlatform && hit.off >= inside && hit.off <= outside) return { y: b.y + PLATFORM.height + EYE };
    }
    return null;
  }

  // Lays sleepers along whichever line the camera is in, ±600 m, outside stations.
  function layTrack() {
    const at = camera.position;
    if (laidAt && Math.hypot(at.x - laidAt.x, at.z - laidAt.z) < 40) return;
    laidAt = { x: at.x, z: at.z };
    let best: { b: Built; d: number; off: number } | null = null;
    for (const b of built) {
      const hit = locate(b.geo, [at.x, at.z]);
      if (!best || hit.off < best.off) best = { b, d: hit.d, off: hit.off };
    }
    let n = 0;
    if (best && best.off < 80) {
      const { b } = best;
      const id = new THREE.Matrix4();
      const from = Math.max(0, best.d - SLEEPER.reach);
      const end = Math.min(b.geo.length, best.d + SLEEPER.reach);
      for (let dd = from; dd <= end && n < sleeperCount - 1; dd += SLEEPER.step) {
        if (b.stops.some((s) => Math.abs(s - dd) < HALL.len / 2)) continue;
        const p = pointAt(b.geo, dd);
        for (const t of [-1, 1]) {
          const off = t * TRACK_OFFSET;
          place(sleepers, n++, id, p.x - Math.sin(p.heading) * off, b.y - 0.07, p.z + Math.cos(p.heading) * off, Math.PI / 2 - p.heading);
        }
      }
    }
    sleepers.count = n;
    sleepers.instanceMatrix.needsUpdate = true;
  }

  // ---------- input ----------
  const keymap: Record<string, string> = { KeyW: "forward", ArrowUp: "forward", KeyS: "back", ArrowDown: "back", KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right" };
  const typing = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    return !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
  };
  const onKey = (e: KeyboardEvent, on: boolean) => {
    if (mode !== "walk" || typing(e)) return;
    const k = keymap[e.code];
    if (!k) return;
    if (document.activeElement !== renderer.domElement && document.activeElement !== document.body) return;
    e.preventDefault();
    if (on) walk.keys.add(k);
    else walk.keys.delete(k);
  };
  const down = (e: KeyboardEvent) => onKey(e, true);
  const up = (e: KeyboardEvent) => onKey(e, false);
  addEventListener("keydown", down);
  addEventListener("keyup", up);
  let drag: { x: number; y: number } | null = null;
  const el = renderer.domElement;
  const pdown = (e: PointerEvent) => {
    if (mode !== "walk") return;
    drag = { x: e.clientX, y: e.clientY };
    el.setPointerCapture(e.pointerId);
  };
  const pmove = (e: PointerEvent) => {
    if (!drag || mode !== "walk") return;
    walk.yaw += (e.clientX - drag.x) * 0.0042;
    walk.pitch = Math.max(-1.2, Math.min(1.2, walk.pitch - (e.clientY - drag.y) * 0.0042));
    drag = { x: e.clientX, y: e.clientY };
  };
  const pup = () => (drag = null);
  el.addEventListener("pointerdown", pdown);
  el.addEventListener("pointermove", pmove);
  el.addEventListener("pointerup", pup);
  el.addEventListener("pointercancel", pup);
  el.style.touchAction = "none";

  const ro = new ResizeObserver(() => {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    composer?.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  });
  ro.observe(host);

  // ---------- frame loop ----------
  let last = performance.now();
  let t = 0;
  let raf = 0;
  let glide: { from: THREE.Vector3; to: THREE.Vector3; t0: number } | null = null;
  const centres: Record<string, number[]> = {};

  function placeTrains() {
    const id = new THREE.Matrix4();
    for (const b of built) {
      const n = { front: 0, middle: 0, rear: 0 };
      const fwdC: number[] = [];
      const backC: number[] = [];
      for (const [prof, dir] of [
        [b.fwd, 1],
        [b.back, -1],
      ] as const) {
        for (const e of trainsAt(prof, b.gap, t)) {
          if (n.front >= MAX_TRAINS) break;
          const raw = positionAt(prof, e);
          const c = dir === 1 ? raw : b.geo.length - raw;
          (dir === 1 ? fwdC : backC).push(c);
          const side = dir * TRACK_OFFSET;
          for (let k = 0; k < CARS; k++) {
            const off = (CARS / 2 - 0.5 - k) * (CAR.len + CAR.gap);
            const pf = pointAt(b.geo, c + dir * (off + CAR.len / 2));
            const pb = pointAt(b.geo, c + dir * (off - CAR.len / 2));
            const fx = pf.x - Math.sin(pf.heading) * side,
              fz = pf.z + Math.cos(pf.heading) * side;
            const bx = pb.x - Math.sin(pb.heading) * side,
              bz = pb.z + Math.cos(pb.heading) * side;
            let ry = Math.PI / 2 - Math.atan2(fz - bz, fx - bx);
            const which = k === 0 ? "front" : k === CARS - 1 ? "rear" : "middle";
            // The rear cab faces backwards so its tail lights face the following train.
            if (which === "rear") ry += Math.PI;
            place(b.cars[which], n[which]++, id, (fx + bx) / 2, b.y + CAR.floor + CAR.h / 2, (fz + bz) / 2, ry);
          }
        }
      }
      for (const k of ["front", "middle", "rear"] as const) {
        b.cars[k].count = n[k];
        b.cars[k].instanceMatrix.needsUpdate = true;
      }
      centres[b.data.line + ":1"] = fwdC;
      centres[b.data.line + ":-1"] = backC;
      // Signals: red while a train of that direction occupies the block ahead.
      const s = b.signals;
      let changed = false;
      for (let i = 0; i < s.d.length; i++) {
        const dir = s.dir[i];
        const lo = dir === 1 ? s.d[i] : s.d[i] - SIGNAL_EVERY;
        const hi = dir === 1 ? s.d[i] + SIGNAL_EVERY : s.d[i];
        const red = (dir === 1 ? fwdC : backC).some((c) => c + TRAIN_HALF > lo && c - TRAIN_HALF < hi);
        if (red !== s.red[i]) {
          s.red[i] = red;
          s.lamps.setColorAt(i, red ? SIGNAL_RED : SIGNAL_GREEN);
          changed = true;
        }
      }
      if (changed && s.lamps.instanceColor) s.lamps.instanceColor.needsUpdate = true;
      // A disrupted station's name trim pulses red.
      for (const [key, m] of b.trims) {
        if (key === b.data.event) m.emissive.setRGB(0.6 + 0.4 * Math.sin(t * 4), 0.05, 0.05);
        else if (m.emissive.r) m.emissive.setRGB(0, 0, 0);
      }
    }
  }

  function stepWalk(dt: number) {
    const k = walk.keys;
    const f = (k.has("forward") ? 1 : 0) - (k.has("back") ? 1 : 0);
    const s = (k.has("right") ? 1 : 0) - (k.has("left") ? 1 : 0);
    if (f || s) {
      const speed = 5 * dt;
      const fx = Math.cos(walk.yaw),
        fz = Math.sin(walk.yaw);
      const nx = walk.pos.x + (fx * f - fz * s) * speed;
      const nz = walk.pos.z + (fz * f + fx * s) * speed;
      const ok = canStand(nx, nz);
      if (ok) {
        walk.pos.x = nx;
        walk.pos.z = nz;
        walk.pos.y += (ok.y - walk.pos.y) * Math.min(1, dt * 8);
      }
    }
    camera.position.copy(walk.pos);
    const cp = Math.cos(walk.pitch);
    camera.lookAt(walk.pos.x + Math.cos(walk.yaw) * cp, walk.pos.y + Math.sin(walk.pitch), walk.pos.z + Math.sin(walk.yaw) * cp);
    const b = here();
    status({ mode: "walk", line: b?.data.line, at: b ? b.names[homeIndex(b)] : undefined });
  }

  function stepRide(dt: number) {
    const b = lineOf(ride.line);
    if (!b) return;
    const prof = ride.dir === 1 ? b.fwd : b.back;
    ride.elapsed = Math.min(prof.duration, ride.elapsed + dt);
    const raw = positionAt(prof, ride.elapsed);
    const d = ride.dir === 1 ? raw : b.geo.length - raw;
    const side = ride.dir * TRACK_OFFSET;
    const eye = pointAt(b.geo, d + ride.dir * (TRAIN_HALF - 1.5));
    const ahead = pointAt(b.geo, d + ride.dir * (TRAIN_HALF + 45));
    camera.position.set(eye.x - Math.sin(eye.heading) * side, b.y + 2.55, eye.z + Math.cos(eye.heading) * side);
    camera.lookAt(ahead.x - Math.sin(ahead.heading) * side, b.y + 2.2, ahead.z + Math.cos(ahead.heading) * side);
    const order = ride.dir === 1 ? b.stops.map((s, i) => [s, i] as const) : b.stops.map((s, i) => [s, i] as const).reverse();
    const atStop = order.find(([s]) => Math.abs(s - d) < 1);
    const next = order.find(([s]) => (ride.dir === 1 ? s > d + 1 : s < d - 1));
    const towards = b.names[ride.dir === 1 ? b.names.length - 1 : 0];
    const shown = atStop ? b.names[atStop[1]] : next ? "Next: " + b.names[next[1]] : "Terminal";
    if (cab.userData.shown !== shown) {
      cab.userData.shown = shown;
      drawDisplay(shown);
    }
    status({
      mode: "ride",
      line: b.data.line,
      towards,
      at: atStop ? b.names[atStop[1]] : undefined,
      next: next ? b.names[next[1]] : undefined,
      terminal: ride.elapsed >= prof.duration,
    });
  }

  function frame() {
    raf = requestAnimationFrame(frame);
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    t += dt;
    if (built.length) placeTrains();
    if (mode === "walk") stepWalk(dt);
    else if (mode === "ride") stepRide(dt);
    else {
      if (glide) {
        const k = Math.min(1, (performance.now() - glide.t0) / 800);
        const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        const next = glide.from.clone().lerp(glide.to, e);
        camera.position.add(next.clone().sub(orbit.target));
        orbit.target.copy(next);
        if (k === 1) glide = null;
      }
      orbit.update();
      status({ mode: "overview" });
    }
    if (mode !== "overview" && built.length) layTrack();
    if (quality === "high" && composer) composer.render(dt);
    else renderer.render(scene, camera);
  }

  applyQuality(quality);
  raf = requestAnimationFrame(frame);

  return {
    setData(d) {
      data = d;
      const key = JSON.stringify([d.origin, d.lines.map((l) => [l.line, l.path.length, l.stops.length])]);
      if (key !== staticKey) {
        staticKey = key;
        buildStatic(d);
        setMode(mode);
      }
      buildDynamic(d);
    },
    setFocus(xy) {
      focus.userData.on = !!xy;
      if (!xy) {
        focus.visible = false;
        return;
      }
      const [x, z] = to(xy);
      focus.position.set(x, 0, z);
      focus.visible = mode === "overview";
      if (mode !== "overview") return;
      const target = v3(x, orbit.target.y, z);
      if (opts.reduced) {
        camera.position.add(target.clone().sub(orbit.target));
        orbit.target.copy(target);
      } else glide = { from: orbit.target.clone(), to: target, t0: performance.now() };
    },
    setMode,
    setRide(dir) {
      ride.dir = dir;
      if (mode === "ride") startRide(dir);
    },
    setQuality: applyQuality,
    setPlace(line, key) {
      where = { line, key };
      if (mode === "walk") startWalk();
      if (mode === "ride") startRide(ride.dir);
      laidAt = null;
    },
    move(key, on) {
      if (on) walk.keys.add(key);
      else walk.keys.delete(key);
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      removeEventListener("keydown", down);
      removeEventListener("keyup", up);
      el.removeEventListener("pointerdown", pdown);
      el.removeEventListener("pointermove", pmove);
      el.removeEventListener("pointerup", pup);
      el.removeEventListener("pointercancel", pup);
      orbit.dispose();
      disposeTree(scene);
      for (const m of sharedMats) m.dispose();
      Object.values(tileGeo).forEach((g) => g.dispose());
      if (kit) for (const set of Object.values(kit)) for (const tex of Object.values(set)) tex.dispose();
      composer?.dispose();
      displayTex.dispose();
      cab.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      cabMat.dispose();
      scene.environment?.dispose();
      pmrem.dispose();
      renderer.dispose();
      el.remove();
    },
  };
}
